<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import * as paperApi from '../api/papers'
import * as questionApi from '../api/questions'
import * as subjectApi from '../api/subjects'
import { getQuestionTypeLabel, getQuestionTypeTagType } from '../domain/questionTypes'

const statusLabels = { DRAFT: '草稿', PUBLISHED: '已发布', CLOSED: '已关闭' }
const statusTagTypes = { DRAFT: 'info', PUBLISHED: 'success', CLOSED: 'danger' }

const loading = ref(false)
const saving = ref(false)
const questionLoading = ref(false)
const rows = ref([])
const total = ref(0)
const subjects = ref([])
const availableQuestions = ref([])
const selectedQuestions = ref([])
const dialogVisible = ref(false)
const dialogMode = ref('create')
const editingId = ref(null)
const formRef = ref()
const detailVisible = ref(false)
const detailData = ref(null)

const query = reactive({
  page: 1,
  size: 10,
  subjectId: null,
  keyword: '',
  status: ''
})

const form = reactive({
  subjectId: null,
  title: '',
  description: '',
  durationMinutes: 60
})

const rules = {
  subjectId: [{ required: true, message: '请选择所属课程', trigger: 'change' }],
  title: [{ required: true, message: '请输入试卷标题', trigger: 'blur' }],
  durationMinutes: [{ required: true, message: '请填写考试时长', trigger: 'blur' }]
}

const totalScore = computed(() => selectedQuestions.value.reduce((sum, item) => sum + (Number(item.score) || 0), 0))

function resetForm() {
  form.subjectId = null
  form.title = ''
  form.description = ''
  form.durationMinutes = 60
  selectedQuestions.value = []
  availableQuestions.value = []
  editingId.value = null
  formRef.value?.clearValidate()
}

async function loadSubjects() {
  try {
    const body = await subjectApi.listSubjects({ page: 1, size: 100 })
    subjects.value = body.data.records
  } catch (error) {
    ElMessage.error(`课程列表加载失败：${error.message}`)
  }
}

async function load() {
  loading.value = true
  try {
    const body = await paperApi.listPapers({
      page: query.page,
      size: query.size,
      subjectId: query.subjectId ?? undefined,
      keyword: query.keyword || undefined,
      status: query.status || undefined
    })
    rows.value = body.data.records
    total.value = body.data.total
  } catch (error) {
    ElMessage.error(error.message)
  } finally {
    loading.value = false
  }
}

function search() {
  query.page = 1
  load()
}

function resetQuery() {
  query.page = 1
  query.subjectId = null
  query.keyword = ''
  query.status = ''
  load()
}

function handlePage(page) {
  query.page = page
  load()
}

function handleSize(size) {
  query.size = size
  query.page = 1
  load()
}

async function loadAvailableQuestions() {
  if (!form.subjectId) {
    availableQuestions.value = []
    return
  }
  questionLoading.value = true
  try {
    const body = await questionApi.listQuestions({ page: 1, size: 100, subjectId: form.subjectId })
    availableQuestions.value = body.data.records
  } catch (error) {
    ElMessage.error(`题目加载失败：${error.message}`)
  } finally {
    questionLoading.value = false
  }
}

function handleSubjectChange() {
  selectedQuestions.value = []
  loadAvailableQuestions()
}

async function openCreate() {
  dialogMode.value = 'create'
  resetForm()
  const querySubject = subjects.value.find((item) => item.id === query.subjectId && item.status !== 0)
  form.subjectId = querySubject?.id || subjects.value.find((item) => item.status !== 0)?.id || null
  await loadAvailableQuestions()
  dialogVisible.value = true
}

async function openEdit(row) {
  try {
    const body = await paperApi.getPaper(row.id)
    const data = body.data
    dialogMode.value = 'edit'
    resetForm()
    editingId.value = row.id
    form.subjectId = data.subjectId
    form.title = data.title
    form.description = data.description || ''
    form.durationMinutes = data.durationMinutes
    selectedQuestions.value = (data.questions || []).map((question) => ({
      questionId: question.questionId,
      score: Number(question.score),
      content: question.content,
      type: question.type
    }))
    await loadAvailableQuestions()
    dialogVisible.value = true
  } catch (error) {
    ElMessage.error(error.message)
  }
}

async function openDetail(row) {
  try {
    const body = await paperApi.getPaper(row.id)
    detailData.value = body.data
    detailVisible.value = true
  } catch (error) {
    ElMessage.error(error.message)
  }
}

function isSelected(questionId) {
  return selectedQuestions.value.some((item) => item.questionId === questionId)
}

function toggleQuestion(question, checked) {
  if (checked) {
    if (!isSelected(question.id)) {
      selectedQuestions.value.push({
        questionId: question.id,
        score: Number(question.defaultScore) || 5,
        content: question.content,
        type: question.type
      })
    }
    return
  }
  selectedQuestions.value = selectedQuestions.value.filter((item) => item.questionId !== question.id)
}

function removeSelected(question) {
  selectedQuestions.value = selectedQuestions.value.filter((item) => item.questionId !== question.questionId)
}

async function save() {
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid) {
    return
  }
  if (selectedQuestions.value.length === 0) {
    ElMessage.warning('请至少选择一道题目')
    return
  }
  if (selectedQuestions.value.some((item) => !item.score || Number(item.score) <= 0)) {
    ElMessage.warning('每道题的分值必须大于 0')
    return
  }

  saving.value = true
  try {
    const payload = {
      subjectId: form.subjectId,
      title: form.title.trim(),
      description: form.description.trim(),
      durationMinutes: form.durationMinutes,
      questions: selectedQuestions.value.map((item) => ({
        questionId: item.questionId,
        score: Number(item.score)
      }))
    }
    if (dialogMode.value === 'create') {
      await paperApi.createPaper(payload)
      ElMessage.success('试卷已创建')
    } else {
      await paperApi.updatePaper(editingId.value, payload)
      ElMessage.success('试卷已更新')
    }
    dialogVisible.value = false
    await load()
  } catch (error) {
    ElMessage.error(error.message)
  } finally {
    saving.value = false
  }
}

async function remove(row) {
  try {
    await ElMessageBox.confirm(`确定删除试卷“${row.title}”吗？`, '删除试卷', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消'
    })
  } catch {
    return
  }
  try {
    await paperApi.deletePaper(row.id)
    ElMessage.success('试卷已删除')
    if (rows.value.length === 1 && query.page > 1) {
      query.page -= 1
    }
    await load()
  } catch (error) {
    ElMessage.error(error.message)
  }
}

function formatScore(value) {
  return Number(value || 0).toFixed(2)
}

onMounted(async () => {
  await loadSubjects()
  await load()
})
</script>

<template>
  <section>
    <div class="page-heading">
      <div>
        <h1>试卷管理</h1>
        <p>从课程题库手动选题组卷，试卷总分与题目数量由后端计算。</p>
      </div>
      <el-button type="primary" :disabled="subjects.length === 0" @click="openCreate">新建试卷</el-button>
    </div>

    <el-card class="page-card" shadow="never">
      <div class="toolbar">
        <div class="toolbar-left question-toolbar">
          <el-select v-model="query.subjectId" placeholder="全部课程" clearable class="toolbar-select" @change="search">
            <el-option v-for="subject in subjects" :key="subject.id" :label="subject.name" :value="subject.id" />
          </el-select>
          <el-select v-model="query.status" placeholder="全部状态" clearable class="toolbar-select" @change="search">
            <el-option label="草稿" value="DRAFT" />
            <el-option label="已发布" value="PUBLISHED" />
            <el-option label="已关闭" value="CLOSED" />
          </el-select>
          <el-input
            v-model="query.keyword"
            placeholder="搜索试卷标题"
            clearable
            class="toolbar-search"
            @keyup.enter="search"
            @clear="search"
          />
          <el-button @click="search">查询</el-button>
          <el-button @click="resetQuery">重置</el-button>
        </div>
        <el-tag type="info" effect="plain">共 {{ total }} 套试卷</el-tag>
      </div>

      <el-table v-loading="loading" :data="rows" row-key="id" stripe>
        <el-table-column prop="title" label="试卷标题" min-width="240" show-overflow-tooltip />
        <el-table-column prop="subjectName" label="所属课程" width="130" show-overflow-tooltip>
          <template #default="{ row }">{{ row.subjectName || '-' }}</template>
        </el-table-column>
        <el-table-column label="总分" width="80">
          <template #default="{ row }">{{ formatScore(row.totalScore) }}</template>
        </el-table-column>
        <el-table-column prop="questionCount" label="题数" width="72" />
        <el-table-column prop="durationMinutes" label="时长" width="80">
          <template #default="{ row }">{{ row.durationMinutes }} 分钟</template>
        </el-table-column>
        <el-table-column label="状态" width="92">
          <template #default="{ row }">
            <el-tag :type="statusTagTypes[row.status]" effect="plain">{{ statusLabels[row.status] || row.status }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="createdAt" label="创建时间" width="170" />
        <el-table-column label="操作" width="170" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" @click="openDetail(row)">查看</el-button>
            <el-button link type="primary" :disabled="row.status !== 'DRAFT'" @click="openEdit(row)">编辑</el-button>
            <el-button link type="danger" :disabled="row.status !== 'DRAFT'" @click="remove(row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>

      <div class="pagination-row">
        <el-pagination
          v-model:current-page="query.page"
          v-model:page-size="query.size"
          :total="total"
          :page-sizes="[10, 20, 50]"
          layout="total, sizes, prev, pager, next"
          @current-change="handlePage"
          @size-change="handleSize"
        />
      </div>
    </el-card>

    <el-dialog
      v-model="dialogVisible"
      :title="dialogMode === 'create' ? '新建试卷' : '编辑试卷'"
      width="980px"
      class="paper-dialog"
      destroy-on-close
      :close-on-click-modal="false"
      @closed="resetForm"
    >
      <el-form ref="formRef" :model="form" :rules="rules" label-width="92px">
        <el-form-item label="所属课程" prop="subjectId">
          <el-select v-model="form.subjectId" placeholder="请选择课程" style="width: 100%" @change="handleSubjectChange">
            <el-option
              v-for="subject in subjects"
              :key="subject.id"
              :label="subject.status === 0 ? `${subject.name}（已停用）` : subject.name"
              :value="subject.id"
              :disabled="subject.status === 0"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="试卷标题" prop="title">
          <el-input v-model="form.title" maxlength="200" show-word-limit placeholder="例如：Vue 与小程序期末考试卷" />
        </el-form-item>
        <el-form-item label="试卷说明">
          <el-input v-model="form.description" type="textarea" :rows="2" maxlength="500" show-word-limit placeholder="考试范围、注意事项等" />
        </el-form-item>
        <el-form-item label="考试时长" prop="durationMinutes">
          <el-input-number v-model="form.durationMinutes" :min="1" :max="600" />
          <span class="form-hint">分钟</span>
        </el-form-item>

        <el-divider content-position="left">手动选题</el-divider>

        <div class="paper-summary">
          <span>已选 <strong>{{ selectedQuestions.length }}</strong> 道题</span>
          <span>试卷总分 <strong>{{ formatScore(totalScore) }}</strong> 分</span>
        </div>

        <div class="pool-block">
          <div class="pool-title">
            <span>课程题库</span>
            <span class="pool-hint">勾选题目加入试卷，可在下方调整每题分值</span>
          </div>
          <el-table
            v-loading="questionLoading"
            :data="availableQuestions"
            row-key="id"
            size="small"
            max-height="240"
            empty-text="该课程暂无题目"
          >
            <el-table-column label="选择" width="58">
              <template #default="{ row }">
                <el-checkbox
                  :model-value="isSelected(row.id)"
                  @change="(value) => toggleQuestion(row, value)"
                />
              </template>
            </el-table-column>
            <el-table-column label="题型" width="82">
              <template #default="{ row }">
                <el-tag :type="getQuestionTypeTagType(row.type)" effect="plain" size="small">{{ getQuestionTypeLabel(row.type) }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="content" label="题干" min-width="360" show-overflow-tooltip />
            <el-table-column prop="defaultScore" label="默认分值" width="90" />
          </el-table>
        </div>

        <div class="pool-block selected-block">
          <div class="pool-title">
            <span>已选题目</span>
            <span class="pool-hint">按选择顺序排序，可逐题设置本卷分值</span>
          </div>
          <el-table :data="selectedQuestions" row-key="questionId" size="small" max-height="220" empty-text="尚未选择题目">
            <el-table-column label="题型" width="82">
              <template #default="{ row }">
                <el-tag :type="getQuestionTypeTagType(row.type)" effect="plain" size="small">{{ getQuestionTypeLabel(row.type) }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="content" label="题干" min-width="360" show-overflow-tooltip />
            <el-table-column label="本卷分值" width="150">
              <template #default="{ row }">
                <el-input-number v-model="row.score" :min="0.01" :max="999.99" :precision="2" :step="1" size="small" />
              </template>
            </el-table-column>
            <el-table-column label="操作" width="80">
              <template #default="{ row }">
                <el-button link type="danger" @click="removeSelected(row)">移除</el-button>
              </template>
            </el-table-column>
          </el-table>
        </div>
      </el-form>

      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">保存试卷</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="detailVisible" title="试卷详情" width="860px">
      <template v-if="detailData">
        <div class="detail-head">
          <h3>{{ detailData.title }}</h3>
          <el-tag :type="statusTagTypes[detailData.status]" effect="plain">{{ statusLabels[detailData.status] || detailData.status }}</el-tag>
        </div>
        <p class="detail-desc">{{ detailData.description || '暂无说明' }}</p>
        <div class="detail-meta">
          <span>课程：{{ detailData.subjectName || '-' }}</span>
          <span>总分：{{ formatScore(detailData.totalScore) }}</span>
          <span>题数：{{ detailData.questionCount }}</span>
          <span>时长：{{ detailData.durationMinutes }} 分钟</span>
        </div>
        <el-table :data="detailData.questions || []" row-key="questionId" size="small" max-height="420">
          <el-table-column label="题型" width="82">
            <template #default="{ row }">
              <el-tag :type="getQuestionTypeTagType(row.type)" effect="plain" size="small">{{ getQuestionTypeLabel(row.type) }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="content" label="题干" min-width="300" show-overflow-tooltip />
          <el-table-column prop="answer" label="答案" width="80" />
          <el-table-column prop="score" label="分值" width="80" />
        </el-table>
      </template>
    </el-dialog>
  </section>
</template>

<style scoped>
.question-toolbar {
  flex-wrap: wrap;
}

.paper-dialog :deep(.el-dialog__body) {
  max-height: 68vh;
  overflow-y: auto;
}

.paper-summary {
  display: flex;
  gap: 28px;
  margin: 0 0 12px 92px;
  color: #526078;
  font-size: 13px;
}

.paper-summary strong {
  color: #1d4ed8;
  font-size: 16px;
}

.pool-block {
  margin-left: 92px;
  margin-bottom: 18px;
}

.pool-title {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 8px;
  color: #1f2d3d;
  font-size: 13px;
  font-weight: 600;
}

.pool-hint {
  color: #7a8599;
  font-weight: 400;
}

.selected-block {
  padding-top: 4px;
}

.form-hint {
  margin-left: 10px;
  color: #7a8599;
  font-size: 12px;
}

.detail-head {
  display: flex;
  align-items: center;
  gap: 12px;
}

.detail-head h3 {
  margin: 0;
  font-size: 18px;
}

.detail-desc {
  margin: 10px 0;
  color: #526078;
}

.detail-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 22px;
  margin-bottom: 14px;
  color: #526078;
  font-size: 13px;
}
</style>

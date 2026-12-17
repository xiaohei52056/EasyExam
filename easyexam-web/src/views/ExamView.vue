<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useRouter } from 'vue-router'
import * as examApi from '../api/exams'
import * as paperApi from '../api/papers'
import * as subjectApi from '../api/subjects'

const router = useRouter()

const statusLabels = { DRAFT: '草稿', PUBLISHED: '已发布', CLOSED: '已关闭' }
const statusTagTypes = { DRAFT: 'info', PUBLISHED: 'success', CLOSED: 'danger' }

const loading = ref(false)
const saving = ref(false)
const rows = ref([])
const total = ref(0)
const subjects = ref([])
const papers = ref([])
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
  paperId: null,
  title: '',
  description: '',
  startTime: '',
  endTime: '',
  durationMinutes: 60
})

const rules = {
  paperId: [{ required: true, message: '请选择试卷', trigger: 'change' }],
  title: [{ required: true, message: '请输入考试标题', trigger: 'blur' }],
  startTime: [{ required: true, message: '请选择开始时间', trigger: 'change' }],
  endTime: [{ required: true, message: '请选择结束时间', trigger: 'change' }],
  durationMinutes: [{ required: true, message: '请填写考试时长', trigger: 'blur' }]
}

const selectedPaper = computed(() => papers.value.find((paper) => paper.id === form.paperId) || null)

function subjectDisabled(subjectId) {
  return subjects.value.some((subject) => subject.id === subjectId && subject.status === 0)
}

function pad(value) {
  return String(value).padStart(2, '0')
}

function formatDateTime(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:00`
}

function resetForm() {
  const start = new Date()
  start.setMinutes(start.getMinutes() + 10)
  const end = new Date()
  end.setDate(end.getDate() + 2)
  form.paperId = null
  form.title = ''
  form.description = ''
  form.startTime = formatDateTime(start)
  form.endTime = formatDateTime(end)
  form.durationMinutes = 60
  editingId.value = null
  formRef.value?.clearValidate()
}

async function loadSubjects() {
  try {
    const body = await subjectApi.listSubjects({ page: 1, size: 100 })
    subjects.value = body.data.records
  } catch (error) {
    ElMessage.error(`课程加载失败：${error.message}`)
  }
}

async function loadPapers() {
  try {
    const body = await paperApi.listPapers({ page: 1, size: 100 })
    papers.value = body.data.records
  } catch (error) {
    ElMessage.error(`试卷加载失败：${error.message}`)
  }
}

async function load() {
  loading.value = true
  try {
    const body = await examApi.listExams({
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

function handlePaperChange(paperId) {
  if (dialogMode.value !== 'create') {
    return
  }
  const paper = papers.value.find((item) => item.id === paperId)
  if (paper && !form.title.trim()) {
    form.title = `${paper.title} 考试`
  }
}

function openCreate() {
  dialogMode.value = 'create'
  resetForm()
  const available = papers.value.find((paper) => paper.status !== 'CLOSED' && !subjectDisabled(paper.subjectId))
  form.paperId = available?.id || null
  if (available) {
    form.title = `${available.title} 考试`
  }
  dialogVisible.value = true
}

async function openEdit(row) {
  try {
    const body = await examApi.getExam(row.id)
    const data = body.data
    dialogMode.value = 'edit'
    resetForm()
    editingId.value = row.id
    form.paperId = data.paperId
    form.title = data.title
    form.description = data.description || ''
    form.startTime = data.startTime
    form.endTime = data.endTime
    form.durationMinutes = data.durationMinutes
    dialogVisible.value = true
  } catch (error) {
    ElMessage.error(error.message)
  }
}

async function openDetail(row) {
  try {
    const body = await examApi.getExam(row.id)
    detailData.value = body.data
    detailVisible.value = true
  } catch (error) {
    ElMessage.error(error.message)
  }
}

function openGrades(row) {
  router.push({ path: '/grades', query: { examId: row.id } })
}

function validateTimeRange() {
  const start = new Date(form.startTime.replace(' ', 'T'))
  const end = new Date(form.endTime.replace(' ', 'T'))
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return '请选择有效的开始和结束时间'
  }
  if (start >= end) {
    return '开始时间必须早于结束时间'
  }
  const windowMinutes = (end.getTime() - start.getTime()) / 60000
  if (windowMinutes < form.durationMinutes) {
    return '考试时长不能超过考试时间窗口'
  }
  return ''
}

async function save() {
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid) {
    return
  }
  const timeError = validateTimeRange()
  if (timeError) {
    ElMessage.warning(timeError)
    return
  }

  saving.value = true
  try {
    const payload = {
      paperId: form.paperId,
      title: form.title.trim(),
      description: form.description.trim(),
      startTime: form.startTime,
      endTime: form.endTime,
      durationMinutes: form.durationMinutes
    }
    if (dialogMode.value === 'create') {
      await examApi.createExam(payload)
      ElMessage.success('考试已保存为草稿')
    } else {
      await examApi.updateExam(editingId.value, payload)
      ElMessage.success('考试已更新')
    }
    dialogVisible.value = false
    await load()
  } catch (error) {
    ElMessage.error(error.message)
  } finally {
    saving.value = false
  }
}

async function publish(row) {
  const reopening = row.status === 'CLOSED'
  const confirmText = reopening
    ? `重新开放后学生可以继续参加“${row.title}”，原有答卷和成绩保持不变，确定重新开放吗？`
    : `发布后试卷内容将冻结，确定发布“${row.title}”吗？`
  try {
    await ElMessageBox.confirm(confirmText, reopening ? '重新开放考试' : '发布考试', {
      type: 'warning',
      confirmButtonText: reopening ? '重新开放' : '发布',
      cancelButtonText: '取消'
    })
  } catch {
    return
  }
  try {
    await examApi.publishExam(row.id)
    ElMessage.success(reopening ? '考试已重新开放' : '考试已发布，试卷快照已冻结')
    await load()
  } catch (error) {
    ElMessage.error(error.message)
  }
}

async function close(row) {
  try {
    await ElMessageBox.confirm(`关闭后学生不能再参加“${row.title}”，确定关闭吗？`, '关闭考试', {
      type: 'warning',
      confirmButtonText: '关闭',
      cancelButtonText: '取消'
    })
  } catch {
    return
  }
  try {
    await examApi.closeExam(row.id)
    ElMessage.success('考试已关闭')
    await load()
  } catch (error) {
    ElMessage.error(error.message)
  }
}

async function copyExam(row) {
  try {
    await ElMessageBox.confirm(
      `将以“${row.title}”的试卷、时间窗口和时长配置创建一份新的草稿考试，不携带原考试的答卷、成绩与快照，确定复制吗？`,
      '复制为新草稿',
      {
        type: 'info',
        confirmButtonText: '复制草稿',
        cancelButtonText: '取消'
      }
    )
  } catch {
    return
  }
  try {
    const body = await examApi.copyExam(row.id)
    ElMessage.success(`已复制为新草稿：${body?.data?.title || '请到草稿中查看'}`)
    await load()
  } catch (error) {
    ElMessage.error(error.message)
  }
}

async function removeExam(row) {
  try {
    await ElMessageBox.confirm(
      `删除“${row.title}”后无法恢复。仅没有任何学生答卷或考试记录的草稿、已关闭考试可以删除，确定删除吗？`,
      '删除考试',
      {
        type: 'warning',
        confirmButtonText: '删除',
        cancelButtonText: '取消',
        confirmButtonClass: 'el-button--danger'
      }
    )
  } catch {
    return
  }
  try {
    await examApi.deleteExam(row.id)
    ElMessage.success('考试已删除')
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
  resetForm()
  await loadSubjects()
  await loadPapers()
  await load()
})
</script>

<template>
  <section>
    <div class="page-heading">
      <div>
        <h1>考试管理</h1>
        <p>从试卷创建考试，设置服务端时间窗口，发布时冻结试卷快照。</p>
      </div>
      <el-button type="primary" :disabled="papers.length === 0" @click="openCreate">新建考试</el-button>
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
            placeholder="搜索考试标题"
            clearable
            class="toolbar-search"
            @keyup.enter="search"
            @clear="search"
          />
          <el-button @click="search">查询</el-button>
          <el-button @click="resetQuery">重置</el-button>
        </div>
        <el-tag type="info" effect="plain">共 {{ total }} 场考试</el-tag>
      </div>

      <el-table v-loading="loading" :data="rows" row-key="id" stripe>
        <el-table-column prop="title" label="考试标题" min-width="200" show-overflow-tooltip />
        <el-table-column prop="paperTitle" label="使用试卷" min-width="170" show-overflow-tooltip />
        <el-table-column prop="subjectName" label="课程" width="110" show-overflow-tooltip>
          <template #default="{ row }">{{ row.subjectName || '-' }}</template>
        </el-table-column>
        <el-table-column label="考试时间窗口" width="230">
          <template #default="{ row }">
            <div class="time-line">{{ row.startTime }}</div>
            <div class="time-line muted">至 {{ row.endTime }}</div>
          </template>
        </el-table-column>
        <el-table-column prop="durationMinutes" label="时长" width="78">
          <template #default="{ row }">{{ row.durationMinutes }} 分</template>
        </el-table-column>
        <el-table-column label="状态" width="92">
          <template #default="{ row }">
            <el-tag :type="statusTagTypes[row.status]" effect="plain">{{ statusLabels[row.status] || row.status }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="390">
          <template #default="{ row }">
            <el-button link type="primary" @click="openDetail(row)">详情</el-button>
            <el-button link type="primary" @click="openGrades(row)">成绩</el-button>
            <el-button link type="primary" :disabled="row.status !== 'DRAFT'" @click="openEdit(row)">编辑</el-button>
            <el-button
              link
              type="success"
              :disabled="row.status === 'PUBLISHED'"
              :title="row.status === 'CLOSED' ? '重新开放已关闭的考试' : ''"
              @click="publish(row)"
            >{{ row.status === 'CLOSED' ? '重新开放' : '发布' }}</el-button>
            <el-button link type="danger" :disabled="row.status !== 'PUBLISHED'" @click="close(row)">关闭</el-button>
            <el-button
              link
              type="primary"
              data-testid="copy-exam-button"
              @click="copyExam(row)"
            >复制草稿</el-button>
            <el-button
              link
              type="danger"
              data-testid="delete-exam-button"
              :disabled="row.status === 'PUBLISHED'"
              :title="row.status === 'PUBLISHED' ? '已发布考试请先关闭，再删除' : '仅无学生答卷或考试记录的草稿、已关闭考试可删除'"
              @click="removeExam(row)"
            >删除</el-button>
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
      :title="dialogMode === 'create' ? '新建考试' : '编辑考试'"
      width="720px"
      destroy-on-close
      :close-on-click-modal="false"
      @closed="resetForm"
    >
      <el-form ref="formRef" :model="form" :rules="rules" label-width="100px">
        <el-form-item label="使用试卷" prop="paperId">
          <el-select v-model="form.paperId" placeholder="请选择试卷" style="width: 100%" @change="handlePaperChange">
            <el-option
              v-for="paper in papers"
              :key="paper.id"
              :label="`${paper.title}（${formatScore(paper.totalScore)} 分 / ${paper.questionCount} 题）${subjectDisabled(paper.subjectId) ? '【课程已停用】' : ''}`"
              :value="paper.id"
              :disabled="paper.status === 'CLOSED' || subjectDisabled(paper.subjectId)"
            />
          </el-select>
        </el-form-item>
        <div v-if="selectedPaper" class="paper-info">
          <el-tag :type="statusTagTypes[selectedPaper.status]" effect="plain" size="small">
            {{ statusLabels[selectedPaper.status] || selectedPaper.status }}
          </el-tag>
          <span>试卷总分 {{ formatScore(selectedPaper.totalScore) }} 分</span>
          <span>共 {{ selectedPaper.questionCount }} 题</span>
          <span>建议时长 {{ selectedPaper.durationMinutes }} 分钟</span>
        </div>

        <el-form-item label="考试标题" prop="title">
          <el-input v-model="form.title" maxlength="200" show-word-limit placeholder="例如：Vue 与小程序期末考试" />
        </el-form-item>
        <el-form-item label="考试说明">
          <el-input v-model="form.description" type="textarea" :rows="2" maxlength="500" show-word-limit placeholder="考试范围、注意事项等" />
        </el-form-item>
        <el-form-item label="开始时间" prop="startTime">
          <el-date-picker v-model="form.startTime" type="datetime" value-format="YYYY-MM-DD HH:mm:ss" format="YYYY-MM-DD HH:mm" style="width: 100%" />
        </el-form-item>
        <el-form-item label="结束时间" prop="endTime">
          <el-date-picker v-model="form.endTime" type="datetime" value-format="YYYY-MM-DD HH:mm:ss" format="YYYY-MM-DD HH:mm" style="width: 100%" />
        </el-form-item>
        <el-form-item label="考试时长" prop="durationMinutes">
          <el-input-number v-model="form.durationMinutes" :min="1" :max="600" />
          <span class="form-hint">分钟，必须小于等于时间窗口</span>
        </el-form-item>
      </el-form>

      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">保存草稿</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="detailVisible" title="考试详情" width="700px">
      <template v-if="detailData">
        <div class="detail-head">
          <h3>{{ detailData.title }}</h3>
          <el-tag :type="statusTagTypes[detailData.status]" effect="plain">{{ statusLabels[detailData.status] || detailData.status }}</el-tag>
          <el-tag v-if="detailData.hasSnapshot" type="success" effect="plain">试卷快照已冻结</el-tag>
        </div>
        <p class="detail-desc">{{ detailData.description || '暂无说明' }}</p>
        <el-descriptions :column="2" border>
          <el-descriptions-item label="使用试卷">{{ detailData.paperTitle }}</el-descriptions-item>
          <el-descriptions-item label="所属课程">{{ detailData.subjectName }}</el-descriptions-item>
          <el-descriptions-item label="试卷总分">{{ formatScore(detailData.paperTotalScore) }}</el-descriptions-item>
          <el-descriptions-item label="题目数量">{{ detailData.paperQuestionCount }}</el-descriptions-item>
          <el-descriptions-item label="开始时间">{{ detailData.startTime }}</el-descriptions-item>
          <el-descriptions-item label="结束时间">{{ detailData.endTime }}</el-descriptions-item>
          <el-descriptions-item label="考试时长">{{ detailData.durationMinutes }} 分钟</el-descriptions-item>
          <el-descriptions-item label="发布时间">{{ detailData.publishedAt || '尚未发布' }}</el-descriptions-item>
        </el-descriptions>
      </template>
    </el-dialog>
  </section>
</template>

<style scoped>
.question-toolbar {
  flex-wrap: wrap;
}

.paper-info {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 16px;
  margin: -6px 0 16px 100px;
  color: #526078;
  font-size: 12px;
}

.time-line {
  font-size: 12px;
  line-height: 1.6;
}

.time-line.muted {
  color: #7a8599;
}

.form-hint {
  margin-left: 10px;
  color: #7a8599;
  font-size: 12px;
}

.detail-head {
  display: flex;
  align-items: center;
  gap: 10px;
}

.detail-head h3 {
  margin: 0;
  font-size: 18px;
}

.detail-desc {
  margin: 10px 0;
  color: #526078;
}
</style>

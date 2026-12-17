<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { onBeforeRouteLeave } from 'vue-router'
import * as questionApi from '../api/questions'
import * as subjectApi from '../api/subjects'
import QuestionForm from '../components/question/QuestionForm.vue'
import QuestionDetailDialog from '../components/question/QuestionDetailDialog.vue'
import {
  GRADING_MODE_META,
  QUESTION_TYPES,
  formatDateTime,
  getGradingModeForType,
  getQuestionTypeLabel,
  summarizeContent
} from '../domain/questionTypes'
import {
  applyQuestionToForm,
  createDefaultForm,
  resetFormInPlace,
  validateQuestionForm
} from '../domain/questionForm'
import { parseQuestionApiError } from '../domain/questionApiError'
import '../components/question/question-forms.css'

const loading = ref(false)
const saving = ref(false)
const openingId = ref(null)
const rows = ref([])
const total = ref(0)
const subjects = ref([])

const query = reactive({
  page: 1,
  size: 10,
  subjectId: null,
  type: '',
  keyword: '',
  status: null
})

const form = reactive(createDefaultForm())
const formErrors = ref({})
const formServerMessage = ref('')
const dialogVisible = ref(false)
const dialogMode = ref('create')
const editingId = ref(null)
const initialType = ref('SINGLE')
const initialSnapshot = ref('')

const detailVisible = ref(false)
const detailLoading = ref(false)
const detailQuestion = ref(null)

const dialogTitle = computed(() => (dialogMode.value === 'create' ? '新增题目' : '编辑题目'))
const isFormDirty = computed(() => (
  dialogVisible.value && JSON.stringify(form) !== initialSnapshot.value
))

function snapshotForm() {
  return JSON.stringify(form)
}

function formatScore(value) {
  const number = Number(value)
  return Number.isFinite(number) ? String(Number(number.toFixed(2))) : '-'
}

function rowGradingMode(row) {
  return row.gradingMode || getGradingModeForType(row.type)
}

function gradingMeta(mode) {
  return GRADING_MODE_META[mode] || GRADING_MODE_META.AUTO
}

function toListRow(record) {
  // 列表只需要展示信息；不把标准答案、answerConfig、解析等敏感字段留在列表状态中。
  return {
    id: record.id,
    subjectId: record.subjectId,
    subjectName: record.subjectName,
    type: record.type,
    gradingMode: record.gradingMode,
    content: record.content,
    difficulty: record.difficulty,
    defaultScore: record.defaultScore,
    creatorId: record.creatorId,
    status: record.status,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt
  }
}

async function loadSubjects() {
  try {
    const body = await subjectApi.listSubjects({ page: 1, size: 100 })
    subjects.value = body.data.records || []
  } catch (error) {
    ElMessage.error(parseQuestionApiError(error).general || error.message)
  }
}

async function load() {
  loading.value = true
  try {
    const body = await questionApi.listQuestions({
      page: query.page,
      size: query.size,
      subjectId: query.subjectId ?? undefined,
      type: query.type || undefined,
      keyword: query.keyword.trim() || undefined,
      status: query.status === null || query.status === '' ? undefined : query.status
    })
    const records = body.data?.records || []
    rows.value = records.map(toListRow)
    total.value = body.data?.total || 0
  } catch (error) {
    ElMessage.error(parseQuestionApiError(error).general || error.message)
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
  query.type = ''
  query.keyword = ''
  query.status = null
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

function openCreate() {
  resetFormInPlace(form)
  formErrors.value = {}
  formServerMessage.value = ''
  dialogMode.value = 'create'
  editingId.value = null
  initialType.value = 'SINGLE'
  const querySubject = subjects.value.find((item) => item.id === query.subjectId && item.status !== 0)
  form.subjectId = querySubject?.id || subjects.value.find((item) => item.status !== 0)?.id || null
  initialSnapshot.value = snapshotForm()
  dialogVisible.value = true
}

async function openEdit(row) {
  if (openingId.value) {
    return
  }
  openingId.value = row.id
  try {
    const body = await questionApi.getQuestion(row.id)
    const detail = body.data
    formErrors.value = {}
    formServerMessage.value = ''
    applyQuestionToForm(form, detail)
    dialogMode.value = 'edit'
    editingId.value = detail.id
    initialType.value = detail.type
    initialSnapshot.value = snapshotForm()
    dialogVisible.value = true
  } catch (error) {
    ElMessage.error(parseQuestionApiError(error).general || error.message)
  } finally {
    openingId.value = null
  }
}

async function openDetail(row) {
  if (detailLoading.value) {
    return
  }
  detailQuestion.value = null
  detailVisible.value = true
  detailLoading.value = true
  try {
    const body = await questionApi.getQuestion(row.id)
    detailQuestion.value = body.data
  } catch (error) {
    detailVisible.value = false
    ElMessage.error(parseQuestionApiError(error).general || error.message)
  } finally {
    detailLoading.value = false
  }
}

function handleDialogClosed() {
  resetFormInPlace(form)
  formErrors.value = {}
  formServerMessage.value = ''
  editingId.value = null
  initialType.value = 'SINGLE'
  initialSnapshot.value = ''
}

async function confirmDiscardChanges() {
  try {
    await ElMessageBox.confirm(
      '当前题目表单有未保存的修改，关闭后将丢失这些修改。确定放弃并关闭吗？',
      '未保存提示',
      {
        type: 'warning',
        confirmButtonText: '放弃修改',
        cancelButtonText: '继续编辑'
      }
    )
    return true
  } catch {
    return false
  }
}

async function requestCloseForm() {
  if (saving.value) {
    return
  }
  if (isFormDirty.value) {
    const discard = await confirmDiscardChanges()
    if (!discard) {
      return
    }
  }
  dialogVisible.value = false
}

async function handleBeforeClose(done) {
  if (saving.value) {
    return
  }
  if (isFormDirty.value) {
    const discard = await confirmDiscardChanges()
    if (!discard) {
      return
    }
  }
  done()
}

async function save() {
  if (saving.value) {
    return
  }
  formErrors.value = {}
  formServerMessage.value = ''
  const validation = validateQuestionForm(form)
  if (!validation.valid) {
    formErrors.value = validation.errors
    formServerMessage.value = '表单校验未通过，请检查标红字段后重试。'
    ElMessage.warning('请先修正表单中的校验错误')
    return
  }

  saving.value = true
  try {
    const payload = validation.payload
    if (dialogMode.value === 'create') {
      await questionApi.createQuestion(payload)
      ElMessage.success('题目已创建')
    } else {
      await questionApi.updateQuestion(editingId.value, payload)
      ElMessage.success('题目已更新')
    }
    dialogVisible.value = false
    await load()
  } catch (error) {
    const parsed = parseQuestionApiError(error)
    formErrors.value = parsed.fieldErrors || {}
    formServerMessage.value = parsed.general
    ElMessage.error(parsed.general)
  } finally {
    saving.value = false
  }
}

async function remove(row) {
  try {
    await ElMessageBox.confirm(`确定删除题目“${summarizeContent(row.content, 30)}”吗？`, '删除题目', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消'
    })
  } catch {
    return
  }
  try {
    await questionApi.deleteQuestion(row.id)
    ElMessage.success('题目已删除')
    if (rows.value.length === 1 && query.page > 1) {
      query.page -= 1
    }
    await load()
  } catch (error) {
    ElMessage.error(parseQuestionApiError(error).general || error.message)
  }
}

async function toggleStatus(row, value) {
  try {
    await questionApi.updateQuestionStatus(row.id, value)
    ElMessage.success(value === 1 ? '题目已启用' : '题目已停用')
    await load()
  } catch (error) {
    ElMessage.error(parseQuestionApiError(error).general || error.message)
    await load()
  }
}

function handleBeforeUnload(event) {
  if (!isFormDirty.value) {
    return undefined
  }
  event.preventDefault()
  event.returnValue = ''
  return ''
}

onBeforeRouteLeave(async () => {
  if (!isFormDirty.value) {
    return true
  }
  try {
    await ElMessageBox.confirm(
      '当前题目表单有未保存的修改，离开页面将丢失这些修改。确定离开吗？',
      '未保存提示',
      {
        type: 'warning',
        confirmButtonText: '放弃修改并离开',
        cancelButtonText: '留在本页'
      }
    )
    return true
  } catch {
    return false
  }
})

onMounted(async () => {
  window.addEventListener('beforeunload', handleBeforeUnload)
  await loadSubjects()
  await load()
})

onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', handleBeforeUnload)
})
</script>

<template>
  <section class="question-page">
    <div class="page-heading">
      <div>
        <h1>题库管理</h1>
        <p>按课程维护单选、多选、判断、填空、简答、多媒体与编程七种题型；列表仅展示题目摘要与阅卷模式，答案和评分细则在详情/编辑中查看。</p>
      </div>
      <el-button
        type="primary"
        :disabled="subjects.length === 0"
        data-testid="create-question-button"
        @click="openCreate"
      >
        新增题目
      </el-button>
    </div>

    <el-card class="page-card" shadow="never">
      <div class="toolbar">
        <div class="toolbar-left question-toolbar">
          <el-select
            v-model="query.subjectId"
            placeholder="全部课程"
            clearable
            class="toolbar-select question-subject-select"
            data-testid="filter-subject"
            @change="search"
          >
            <el-option v-for="subject in subjects" :key="subject.id" :label="subject.name" :value="subject.id" />
          </el-select>
          <el-select
            v-model="query.type"
            placeholder="全部题型"
            clearable
            class="toolbar-select question-type-filter"
            data-testid="filter-type"
            @change="search"
          >
            <el-option
              v-for="item in QUESTION_TYPES"
              :key="item.code"
              :label="`${item.label}（${item.code}）`"
              :value="item.code"
            />
          </el-select>
          <el-select
            v-model="query.status"
            placeholder="全部状态"
            clearable
            class="toolbar-select"
            data-testid="filter-status"
            @change="search"
          >
            <el-option label="启用" :value="1" />
            <el-option label="停用" :value="0" />
          </el-select>
          <el-input
            v-model="query.keyword"
            placeholder="搜索题干关键词"
            clearable
            class="toolbar-search"
            data-testid="filter-keyword"
            @keyup.enter="search"
            @clear="search"
          />
          <el-button data-testid="search-button" @click="search">查询</el-button>
          <el-button data-testid="reset-button" @click="resetQuery">重置</el-button>
        </div>
        <el-tag type="info" effect="plain">共 {{ total }} 道题</el-tag>
      </div>

      <el-table v-loading="loading" :data="rows" row-key="id" stripe data-testid="question-table">
        <el-table-column label="题型" width="96">
          <template #default="{ row }">
            <el-tag class="type-tag" :class="`type-tag--${row.type}`" effect="plain">
              {{ getQuestionTypeLabel(row.type) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="题目内容摘要" min-width="250">
          <template #default="{ row }">
            <div class="content-summary" :title="row.content">{{ summarizeContent(row.content, 64) }}</div>
          </template>
        </el-table-column>
        <el-table-column prop="subjectName" label="所属课程" width="130" show-overflow-tooltip>
          <template #default="{ row }">{{ row.subjectName || '-' }}</template>
        </el-table-column>
        <el-table-column label="分值" width="82" align="right">
          <template #default="{ row }">{{ formatScore(row.defaultScore) }} 分</template>
        </el-table-column>
        <el-table-column label="阅卷模式" width="142">
          <template #default="{ row }">
            <el-tag :type="gradingMeta(rowGradingMode(row)).tagType" effect="plain" size="small">
              {{ rowGradingMode(row) }} · {{ gradingMeta(rowGradingMode(row)).label }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="创建时间" width="142">
          <template #default="{ row }">{{ formatDateTime(row.createdAt) }}</template>
        </el-table-column>
        <el-table-column label="状态" width="72">
          <template #default="{ row }">
            <el-switch
              :model-value="row.status"
              :active-value="1"
              :inactive-value="0"
              @change="(value) => toggleStatus(row, value)"
            />
          </template>
        </el-table-column>
        <el-table-column label="操作" width="164" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" data-testid="detail-question-button" @click="openDetail(row)">
              详情
            </el-button>
            <el-button
              link
              type="primary"
              :loading="openingId === row.id"
              data-testid="edit-question-button"
              @click="openEdit(row)"
            >
              编辑
            </el-button>
            <el-button link type="danger" data-testid="delete-question-button" @click="remove(row)">
              删除
            </el-button>
          </template>
        </el-table-column>

        <template #empty>
          <el-empty :image-size="72" description="暂无符合条件的题目">
            <el-button v-if="subjects.length > 0" type="primary" plain @click="openCreate">
              新增题目
            </el-button>
          </el-empty>
        </template>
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
      :title="dialogTitle"
      width="960px"
      top="4vh"
      class="question-dialog"
      :close-on-click-modal="false"
      :before-close="handleBeforeClose"
      @closed="handleDialogClosed"
    >
      <QuestionForm
        :form="form"
        :subjects="subjects"
        :errors="formErrors"
        :mode="dialogMode"
        :initial-type="initialType"
        :server-message="formServerMessage"
        :saving="saving"
      />
      <template #footer>
        <span class="dialog-footer-hint">
          {{ saving ? '正在保存，请稍候…' : '保存前按当前题型校验；后端会再次校验必填项与 answerConfig 白名单' }}
        </span>
        <el-button :disabled="saving" data-testid="cancel-question-button" @click="requestCloseForm">
          取消
        </el-button>
        <el-button
          type="primary"
          :loading="saving"
          :disabled="saving"
          data-testid="save-question-button"
          @click="save"
        >
          {{ saving ? '保存中…' : '保存' }}
        </el-button>
      </template>
    </el-dialog>

    <QuestionDetailDialog
      v-model="detailVisible"
      :question="detailQuestion"
      :loading="detailLoading"
    />
  </section>
</template>

<style scoped>
.question-toolbar {
  flex-wrap: wrap;
}

.question-subject-select {
  width: 180px;
}

.question-type-filter {
  width: 164px;
}

.content-summary {
  display: -webkit-box;
  overflow: hidden;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  color: #1f2937;
  font-size: 13px;
  line-height: 1.55;
  word-break: break-word;
}

.dialog-footer-hint {
  max-width: 460px;
  margin-right: auto;
  color: #667085;
  font-size: 12px;
  line-height: 1.5;
  text-align: left;
}

@media (max-width: 720px) {
  .question-subject-select,
  .question-type-filter {
    width: 100%;
  }

  .dialog-footer-hint {
    display: none;
  }
}
</style>
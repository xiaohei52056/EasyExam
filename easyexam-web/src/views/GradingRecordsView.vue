<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import * as gradeApi from '../api/grades'
import {
  displayGradingTotal,
  displayManualScore,
  displayObjectiveScore,
  filterValueFromRouteQuery,
  formatDateTimeText,
  formatScore,
  gradingStatusMeta,
  isPublishedRecord,
  isReadyRecord,
  isSelectableForRelease,
  readableRequestError,
  recordStatusMeta,
  releaseStatusMeta,
  resolveRecordListFilter,
  statusTagClass
} from '../domain/grading'

const route = useRoute()
const router = useRouter()

const loading = ref(false)
const error = ref('')
const records = ref([])
const total = ref(0)
const examSummary = ref(null)
const selectedRows = ref([])
const tableRef = ref(null)

const publishMode = computed(() => route.meta?.publishMode === true)
const examId = computed(() => {
  const parsed = Number(route.params.examId)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null
})

const query = reactive({
  page: 1,
  size: 10,
  keyword: '',
  statusFilter: filterValueFromRouteQuery(route.query)
})

const statusFilterOptions = [
  { value: '', label: '全部状态' },
  { value: 'PENDING_MANUAL', label: '待阅卷' },
  { value: 'GRADING', label: '阅卷中' },
  { value: 'COMPLETED', label: '已完成' },
  { value: 'READY', label: '待发布' },
  { value: 'PUBLISHED', label: '已发布' }
]

const examTitle = computed(() => (
  examSummary.value?.examTitle
  || records.value[0]?.examTitle
  || `考试 #${examId.value ?? '-'}`
))

const readyCount = computed(() => Number(examSummary.value?.readyToReleaseCount) || 0)
const publishing = computed(() => (
  singleDialog.submitting || batchDialog.submitting || allBatchDialog.submitting
))

const summaryStrip = computed(() => {
  const s = examSummary.value
  if (!s) {
    return []
  }
  return [
    { label: '人工题', value: `${s.manualQuestionCount ?? 0} 题 / ${formatScore(s.manualTotalScore)} 分` },
    { label: '已交卷', value: `${s.submittedCount ?? 0} 人` },
    { label: '待阅卷', value: `${s.pendingManualCount ?? 0} 人` },
    { label: '阅卷中', value: `${s.gradingCount ?? 0} 人` },
    { label: '已完成阅卷', value: `${s.completedCount ?? 0} 人` },
    { label: '待发布', value: `${s.readyToReleaseCount ?? 0} 人` },
    { label: '已发布', value: `${s.publishedCount ?? 0} 人` }
  ]
})

const singleDialog = reactive({
  visible: false,
  row: null,
  submitting: false,
  error: ''
})

const batchDialog = reactive({
  visible: false,
  items: [],
  submitting: false,
  error: ''
})

const allBatchDialog = reactive({
  visible: false,
  submitting: false,
  error: ''
})

const resultDialog = reactive({
  visible: false,
  title: '',
  mode: 'selected',
  items: [],
  batchResult: null
})

function buildParams() {
  const params = {
    page: query.page,
    size: query.size,
    sortBy: 'submitTime',
    order: 'desc'
  }
  if (query.keyword.trim()) {
    params.keyword = query.keyword.trim()
  }
  Object.assign(params, resolveRecordListFilter(query.statusFilter))
  return params
}

function clearSelection() {
  selectedRows.value = []
  tableRef.value?.clearSelection?.()
}

async function loadSummary() {
  try {
    const body = await gradeApi.listGradingExams()
    const list = Array.isArray(body?.data) ? body.data : []
    examSummary.value = list.find((item) => Number(item.examId) === examId.value) || null
  } catch {
    // 概览加载失败时仍由答卷列表接口决定页面是否可访问，不伪造概览数据
    examSummary.value = null
  }
}

async function loadRecords() {
  if (!examId.value) {
    error.value = '缺少有效的考试编号'
    records.value = []
    total.value = 0
    return
  }
  loading.value = true
  error.value = ''
  clearSelection()
  try {
    const body = await gradeApi.listExamRecords(examId.value, buildParams())
    records.value = Array.isArray(body?.data?.records) ? body.data.records : []
    total.value = Number(body?.data?.total) || 0
  } catch (requestError) {
    error.value = readableRequestError(requestError, '学生答卷加载失败，请稍后重试')
    records.value = []
    total.value = 0
  } finally {
    loading.value = false
  }
}

async function reloadAll() {
  await Promise.all([loadSummary(), loadRecords()])
}

function search() {
  query.page = 1
  loadRecords()
}

function resetQuery() {
  query.keyword = ''
  query.statusFilter = ''
  query.page = 1
  loadRecords()
}

function handlePage(page) {
  query.page = page
  loadRecords()
}

function handleSize(size) {
  query.size = size
  query.page = 1
  loadRecords()
}

function handleSelectionChange(selection) {
  selectedRows.value = (selection || []).filter((row) => isSelectableForRelease(row))
}

function goBack() {
  router.push({ name: 'grading-workbench' })
}

function goRecordsList() {
  router.push({ name: 'grading-records', params: { examId: examId.value } })
}

function goPublishCenter() {
  router.push({ name: 'grading-publish', params: { examId: examId.value } })
}

function goGrades() {
  router.push({ name: 'grades', query: { examId: examId.value } })
}

function goDetail(row) {
  router.push({
    name: 'grading-detail',
    params: { recordId: row.recordId },
    query: { examId: examId.value }
  })
}

function openSingleRelease(row) {
  if (!isSelectableForRelease(row) || publishing.value) {
    return
  }
  singleDialog.row = row
  singleDialog.error = ''
  singleDialog.visible = true
}

async function confirmSingleRelease() {
  if (singleDialog.submitting || !singleDialog.row) {
    return
  }
  singleDialog.submitting = true
  singleDialog.error = ''
  const row = singleDialog.row
  try {
    await gradeApi.releaseExamRecord(examId.value, row.recordId)
    singleDialog.visible = false
    ElMessage.success(`已发布 ${row.studentName || row.studentUsername} 的成绩`)
    await reloadAll()
  } catch (requestError) {
    singleDialog.error = readableRequestError(requestError, '成绩发布失败，请稍后重试')
    ElMessage.error(singleDialog.error)
    await reloadAll()
  } finally {
    singleDialog.submitting = false
  }
}

function openBatchSelected() {
  if (selectedRows.value.length === 0 || publishing.value) {
    return
  }
  batchDialog.items = selectedRows.value.map((row) => ({ ...row }))
  batchDialog.error = ''
  batchDialog.visible = true
}

async function confirmBatchSelected() {
  if (batchDialog.submitting) {
    return
  }
  const items = batchDialog.items.map((row) => ({ ...row }))
  if (items.length === 0) {
    batchDialog.visible = false
    return
  }
  batchDialog.submitting = true
  batchDialog.error = ''
  const results = []
  for (const item of items) {
    if (!isSelectableForRelease(item)) {
      results.push({
        recordId: item.recordId,
        studentName: item.studentName,
        studentUsername: item.studentUsername,
        success: false,
        message: '状态已变更，仅 READY 答卷可发布'
      })
      continue
    }
    try {
      const body = await gradeApi.releaseExamRecord(examId.value, item.recordId)
      const status = body?.data?.releaseStatus || 'PUBLISHED'
      results.push({
        recordId: item.recordId,
        studentName: item.studentName,
        studentUsername: item.studentUsername,
        success: true,
        message: `发布成功（服务端状态：${status}）`
      })
    } catch (requestError) {
      results.push({
        recordId: item.recordId,
        studentName: item.studentName,
        studentUsername: item.studentUsername,
        success: false,
        message: readableRequestError(requestError, '发布失败')
      })
    }
  }
  batchDialog.submitting = false
  batchDialog.visible = false
  resultDialog.mode = 'selected'
  resultDialog.title = '批量发布选中答卷结果'
  resultDialog.items = results
  resultDialog.batchResult = null
  resultDialog.visible = true
  const failed = results.filter((item) => !item.success).length
  if (failed === 0) {
    ElMessage.success(`批量发布完成：成功 ${results.length} 份`)
  } else {
    ElMessage.warning(`批量发布完成：成功 ${results.length - failed} 份，失败 ${failed} 份`)
  }
  await reloadAll()
}

function openAllBatch() {
  if (publishing.value) {
    return
  }
  allBatchDialog.error = ''
  allBatchDialog.visible = true
}

async function confirmAllBatch() {
  if (allBatchDialog.submitting) {
    return
  }
  allBatchDialog.submitting = true
  allBatchDialog.error = ''
  try {
    const body = await gradeApi.releaseExamResults(examId.value)
    allBatchDialog.visible = false
    resultDialog.mode = 'all'
    resultDialog.title = '本场全部 READY 批量发布结果'
    resultDialog.items = []
    resultDialog.batchResult = body?.data || null
    resultDialog.visible = true
    ElMessage.success(`批量接口已执行：本次发布 ${body?.data?.releasedCount ?? 0} 份`)
    await reloadAll()
  } catch (requestError) {
    allBatchDialog.error = readableRequestError(requestError, '批量发布失败，请稍后重试')
    ElMessage.error(allBatchDialog.error)
    await reloadAll()
  } finally {
    allBatchDialog.submitting = false
  }
}

function resultStudentText(item) {
  const name = item.studentName || item.studentUsername
  return name ? `${name}（记录 #${item.recordId}）` : `记录 #${item.recordId}`
}

function recordNameById(recordId) {
  const found = records.value.find((row) => Number(row.recordId) === Number(recordId))
  return found ? `${found.studentName || found.studentUsername}（#${recordId}）` : `#${recordId}`
}

watch(
  () => route.params.examId,
  () => {
    query.page = 1
    query.keyword = ''
    query.statusFilter = filterValueFromRouteQuery(route.query)
    reloadAll()
  }
)

onMounted(reloadAll)
</script>

<template>
  <div class="grading-records-page">
    <div class="page-heading">
      <div>
        <div class="breadcrumb-line">
          <el-button link type="primary" @click="goBack">← 返回阅卷工作台</el-button>
          <el-tag v-if="publishMode" class="status-tag status-tag--purple" effect="plain">发布模式</el-tag>
        </div>
        <h1>{{ publishMode ? '成绩发布中心' : '学生答卷管理' }}</h1>
        <p>
          {{ examTitle }}
          <span v-if="examSummary?.subjectName"> · {{ examSummary.subjectName }}</span>
        </p>
      </div>
      <div class="heading-actions">
        <el-button :loading="loading" @click="reloadAll">刷新</el-button>
        <el-button @click="goGrades">成绩管理</el-button>
        <el-button v-if="!publishMode" type="primary" plain @click="goPublishCenter">进入发布中心</el-button>
        <el-button v-else type="primary" plain @click="goRecordsList">返回答卷列表</el-button>
      </div>
    </div>

    <el-card v-if="summaryStrip.length" class="page-card summary-strip-card" shadow="never">
      <div class="summary-strip" data-testid="exam-summary-strip">
        <div v-for="item in summaryStrip" :key="item.label" class="summary-strip-item">
          <span class="strip-label">{{ item.label }}</span>
          <strong>{{ item.value }}</strong>
        </div>
      </div>
    </el-card>

    <el-alert
      v-if="!publishMode"
      type="info"
      :closable="false"
      show-icon
      class="mode-alert"
      title="仅 READY（待发布）答卷可发布成绩；未发布成绩不会对学生可见。勾选批量发布将逐份调用单份发布接口并展示逐项结果。"
    />
    <el-alert
      v-else
      type="info"
      :closable="false"
      show-icon
      class="mode-alert"
      title="发布中心：单份发布与勾选批量发布均仅作用于 READY 答卷；如需整场发布，可使用“发布本场全部 READY”调用后端整场批量接口并查看完整明细。"
    />

    <el-card class="page-card" shadow="never">
      <div class="toolbar records-toolbar">
        <div class="toolbar-left">
          <el-input
            v-model="query.keyword"
            clearable
            placeholder="学生姓名 / 账号"
            class="records-search"
            data-testid="records-search"
            @keyup.enter="search"
            @clear="search"
          />
          <el-select
            v-model="query.statusFilter"
            class="records-status"
            data-testid="records-status-filter"
            @change="search"
          >
            <el-option
              v-for="option in statusFilterOptions"
              :key="option.value"
              :label="option.label"
              :value="option.value"
            />
          </el-select>
          <el-button type="primary" @click="search">查询</el-button>
          <el-button @click="resetQuery">重置</el-button>
        </div>
        <div class="toolbar-left batch-toolbar">
          <span class="selection-text" data-testid="selection-count">已选择 {{ selectedRows.length }} 份 READY 答卷</span>
          <el-button
            type="primary"
            :disabled="selectedRows.length === 0 || publishing"
            data-testid="batch-selected-btn"
            @click="openBatchSelected"
          >
            批量发布选中（{{ selectedRows.length }}）
          </el-button>
          <el-button
            v-if="publishMode"
            type="warning"
            plain
            :disabled="publishing"
            data-testid="all-batch-btn"
            @click="openAllBatch"
          >
            发布本场全部 READY（{{ readyCount }}）
          </el-button>
        </div>
      </div>

      <el-alert
        v-if="error"
        :title="error"
        type="error"
        :closable="false"
        show-icon
        class="state-alert"
        data-testid="records-error"
      >
        <template #default>
          <el-button size="small" type="primary" plain class="retry-btn" @click="reloadAll">重试</el-button>
        </template>
      </el-alert>

      <el-table
        v-if="!error && (loading || records.length > 0)"
        ref="tableRef"
        v-loading="loading"
        :data="records"
        row-key="recordId"
        stripe
        class="records-table"
        data-testid="records-table"
        @selection-change="handleSelectionChange"
      >
        <el-table-column
          type="selection"
          width="48"
          :selectable="isSelectableForRelease"
          :reserve-selection="false"
        />
        <el-table-column label="学生" min-width="140">
          <template #default="{ row }">
            <div class="student-name">{{ row.studentName || '未知学生' }}</div>
            <div class="muted">{{ row.studentUsername || '—' }}</div>
          </template>
        </el-table-column>
        <el-table-column label="交卷时间" min-width="160">
          <template #default="{ row }">
            <div>{{ formatDateTimeText(row.submitTime) }}</div>
            <div class="muted">
              <el-tag
                :class="statusTagClass(recordStatusMeta(row.status).tone)"
                effect="plain"
                size="small"
              >
                {{ recordStatusMeta(row.status).label }}
              </el-tag>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="自动评分" width="92" align="right">
          <template #default="{ row }">{{ displayObjectiveScore(row) }}</template>
        </el-table-column>
        <el-table-column label="人工评分" width="112" align="right">
          <template #default="{ row }">
            <div>{{ displayManualScore(row) }}</div>
            <div v-if="row.gradingStatus === 'PENDING_MANUAL'" class="muted">未评分</div>
            <div v-else-if="row.gradingStatus === 'GRADING'" class="muted">部分已评</div>
          </template>
        </el-table-column>
        <el-table-column label="总分" width="102" align="right">
          <template #default="{ row }">
            <div>{{ displayGradingTotal(row) }}</div>
            <div
              v-if="row.gradingStatus === 'PENDING_MANUAL' || row.gradingStatus === 'GRADING'"
              class="muted"
            >
              未完成阅卷
            </div>
          </template>
        </el-table-column>
        <el-table-column label="阅卷状态" width="116">
          <template #default="{ row }">
            <el-tag
              :class="statusTagClass(gradingStatusMeta(row.gradingStatus).tone)"
              effect="plain"
              data-testid="record-grading-status"
            >
              {{ gradingStatusMeta(row.gradingStatus).label }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="发布状态" width="102">
          <template #default="{ row }">
            <el-tag
              :class="statusTagClass(releaseStatusMeta(row.releaseStatus).tone)"
              effect="plain"
              data-testid="record-release-status"
            >
              {{ releaseStatusMeta(row.releaseStatus).label }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="190" fixed="right">
          <template #default="{ row }">
            <div class="row-actions">
              <el-button link type="primary" data-testid="open-detail-btn" @click="goDetail(row)">
                {{ isPublishedRecord(row) ? '查看已发布答卷' : '进入阅卷' }}
              </el-button>
              <el-button
                v-if="isReadyRecord(row)"
                link
                type="success"
                data-testid="single-release-btn"
                :disabled="publishing"
                @click="openSingleRelease(row)"
              >
                发布成绩
              </el-button>
              <span v-else-if="isPublishedRecord(row)" class="muted published-hint">已发布</span>
            </div>
          </template>
        </el-table-column>
      </el-table>

      <el-empty
        v-else-if="!loading && !error && records.length === 0"
        description="当前考试暂无符合条件的学生答卷"
        data-testid="records-empty"
      />

      <div class="pagination-row">
        <el-pagination
          v-model:current-page="query.page"
          v-model:page-size="query.size"
          :total="total"
          :page-sizes="[10, 20, 50]"
          :disabled="total === 0"
          layout="total, sizes, prev, pager, next"
          @current-change="handlePage"
          @size-change="handleSize"
        />
      </div>
    </el-card>

    <el-dialog
      v-model="singleDialog.visible"
      title="确认发布成绩"
      width="520px"
      :close-on-click-modal="false"
      :close-on-press-escape="!singleDialog.submitting"
      :show-close="!singleDialog.submitting"
      data-testid="single-release-dialog"
    >
      <div v-if="singleDialog.row" class="confirm-body">
        <el-descriptions :column="1" border>
          <el-descriptions-item label="学生姓名">{{ singleDialog.row.studentName || '未知学生' }}</el-descriptions-item>
          <el-descriptions-item label="考试名称">{{ singleDialog.row.examTitle || examTitle }}</el-descriptions-item>
          <el-descriptions-item label="最终成绩">{{ formatScore(singleDialog.row.totalScore) }}</el-descriptions-item>
        </el-descriptions>
        <el-alert
          type="warning"
          :closable="false"
          show-icon
          class="visibility-note"
          title="发布后学生可见性说明"
          description="发布后该学生可在小程序端查看本次考试最终成绩与答题详情；发布后评分将被锁定，教师不能再修改。"
        />
        <el-alert
          v-if="singleDialog.error"
          type="error"
          :closable="false"
          show-icon
          class="dialog-error"
          :title="singleDialog.error"
          data-testid="single-release-error"
        />
      </div>
      <template #footer>
        <el-button :disabled="singleDialog.submitting" @click="singleDialog.visible = false">取消</el-button>
        <el-button
          type="primary"
          :loading="singleDialog.submitting"
          :disabled="singleDialog.submitting"
          data-testid="single-release-confirm"
          @click="confirmSingleRelease"
        >
          {{ singleDialog.submitting ? '发布中…' : '确认发布' }}
        </el-button>
      </template>
    </el-dialog>

    <el-dialog
      v-model="batchDialog.visible"
      title="确认批量发布选中答卷"
      width="560px"
      :close-on-click-modal="false"
      :close-on-press-escape="!batchDialog.submitting"
      :show-close="!batchDialog.submitting"
      data-testid="batch-selected-dialog"
    >
      <div class="confirm-body">
        <el-alert
          type="warning"
          :closable="false"
          show-icon
          title="仅勾选的 READY 答卷会被发布"
          description="将逐份调用单份发布接口，逐项展示成功或失败结果；发布后学生即可看到成绩且评分锁定。"
        />
        <p class="selected-summary">已选择 <strong data-testid="batch-dialog-count">{{ batchDialog.items.length }}</strong> 份 READY 答卷：</p>
        <ul class="selected-list">
          <li v-for="item in batchDialog.items" :key="item.recordId">
            {{ item.studentName || item.studentUsername }}（{{ item.studentUsername || '无账号' }}） · 最终成绩 {{ formatScore(item.totalScore) }}
          </li>
        </ul>
        <el-alert
          v-if="batchDialog.error"
          type="error"
          :closable="false"
          show-icon
          class="dialog-error"
          :title="batchDialog.error"
        />
      </div>
      <template #footer>
        <el-button :disabled="batchDialog.submitting" @click="batchDialog.visible = false">取消</el-button>
        <el-button
          type="primary"
          :loading="batchDialog.submitting"
          :disabled="batchDialog.submitting"
          data-testid="batch-selected-confirm"
          @click="confirmBatchSelected"
        >
          {{ batchDialog.submitting ? '发布中…' : `确认发布 ${batchDialog.items.length} 份` }}
        </el-button>
      </template>
    </el-dialog>

    <el-dialog
      v-model="allBatchDialog.visible"
      title="发布本场全部 READY 答卷"
      width="560px"
      :close-on-click-modal="false"
      :close-on-press-escape="!allBatchDialog.submitting"
      :show-close="!allBatchDialog.submitting"
      data-testid="all-batch-dialog"
    >
      <div class="confirm-body">
        <el-alert
          type="warning"
          :closable="false"
          show-icon
          title="调用后端整场批量发布接口"
          description="该接口会在单个事务中处理本场全部已交卷记录：READY 记录发布，已发布记录幂等跳过，未就绪记录跳过并返回明确 ID。"
        />
        <p class="selected-summary">
          当前概览显示待发布 <strong>{{ readyCount }}</strong> 人。确认后由服务端返回真实 released / already / skipped 明细。
        </p>
        <el-alert
          v-if="allBatchDialog.error"
          type="error"
          :closable="false"
          show-icon
          class="dialog-error"
          :title="allBatchDialog.error"
          data-testid="all-batch-error"
        />
      </div>
      <template #footer>
        <el-button :disabled="allBatchDialog.submitting" @click="allBatchDialog.visible = false">取消</el-button>
        <el-button
          type="primary"
          :loading="allBatchDialog.submitting"
          :disabled="allBatchDialog.submitting"
          data-testid="all-batch-confirm"
          @click="confirmAllBatch"
        >
          {{ allBatchDialog.submitting ? '发布中…' : '确认执行整场批量发布' }}
        </el-button>
      </template>
    </el-dialog>

    <el-dialog
      v-model="resultDialog.visible"
      :title="resultDialog.title"
      width="720px"
      :close-on-click-modal="false"
      data-testid="result-dialog"
    >
      <template v-if="resultDialog.mode === 'selected'">
        <el-table :data="resultDialog.items" row-key="recordId" size="small" stripe data-testid="batch-result-table">
          <el-table-column label="学生" min-width="160">
            <template #default="{ row }">{{ resultStudentText(row) }}</template>
          </el-table-column>
          <el-table-column label="结果" width="96">
            <template #default="{ row }">
              <el-tag :type="row.success ? 'success' : 'danger'" effect="plain">
                {{ row.success ? '成功' : '失败' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="message" label="服务端/失败说明" min-width="220" />
        </el-table>
      </template>

      <template v-else>
        <div v-if="resultDialog.batchResult" class="batch-result-body" data-testid="all-batch-result">
          <el-descriptions :column="3" border>
            <el-descriptions-item label="提交记录数">{{ resultDialog.batchResult.submittedCount ?? 0 }}</el-descriptions-item>
            <el-descriptions-item label="本次发布">{{ resultDialog.batchResult.releasedCount ?? 0 }}</el-descriptions-item>
            <el-descriptions-item label="此前已发布">{{ resultDialog.batchResult.alreadyPublishedCount ?? 0 }}</el-descriptions-item>
            <el-descriptions-item label="跳过（未就绪）">{{ resultDialog.batchResult.skippedPendingCount ?? 0 }}</el-descriptions-item>
            <el-descriptions-item label="考试 ID">#{{ resultDialog.batchResult.examId ?? examId }}</el-descriptions-item>
            <el-descriptions-item label="执行方式">后端单事务整场批量</el-descriptions-item>
          </el-descriptions>

          <div class="result-list-block">
            <h4>本次发布（{{ resultDialog.batchResult.releasedRecordIds?.length || 0 }}）</h4>
            <div class="id-tags">
              <el-tag v-for="id in resultDialog.batchResult.releasedRecordIds || []" :key="`r-${id}`" type="success" effect="plain">
                {{ recordNameById(id) }}
              </el-tag>
              <span v-if="!(resultDialog.batchResult.releasedRecordIds || []).length" class="muted">无</span>
            </div>
          </div>
          <div class="result-list-block">
            <h4>此前已发布（{{ resultDialog.batchResult.alreadyPublishedRecordIds?.length || 0 }}）</h4>
            <div class="id-tags">
              <el-tag v-for="id in resultDialog.batchResult.alreadyPublishedRecordIds || []" :key="`a-${id}`" type="info" effect="plain">
                {{ recordNameById(id) }}
              </el-tag>
              <span v-if="!(resultDialog.batchResult.alreadyPublishedRecordIds || []).length" class="muted">无</span>
            </div>
          </div>
          <div class="result-list-block">
            <h4>跳过未就绪（{{ resultDialog.batchResult.skippedRecordIds?.length || 0 }}）</h4>
            <div class="id-tags">
              <el-tag v-for="id in resultDialog.batchResult.skippedRecordIds || []" :key="`s-${id}`" type="warning" effect="plain">
                {{ recordNameById(id) }}
              </el-tag>
              <span v-if="!(resultDialog.batchResult.skippedRecordIds || []).length" class="muted">无</span>
            </div>
          </div>
        </div>
        <el-empty v-else description="暂无批量发布结果" :image-size="60" />
      </template>
      <template #footer>
        <el-button type="primary" @click="resultDialog.visible = false">知道了</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.grading-records-page {
  min-width: 0;
}

.breadcrumb-line {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
}

.heading-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.summary-strip-card {
  margin-bottom: 14px;
}

.summary-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 22px;
}

.summary-strip-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 92px;
}

.strip-label {
  color: #667085;
  font-size: 12px;
}

.summary-strip-item strong {
  color: #0f172a;
  font-size: 14px;
}

.mode-alert {
  margin-bottom: 14px;
}

.records-toolbar {
  align-items: flex-start;
}

.records-search {
  width: 220px;
}

.records-status {
  width: 140px;
}

.batch-toolbar {
  justify-content: flex-end;
}

.selection-text {
  color: #475467;
  font-size: 13px;
  font-weight: 600;
}

.state-alert {
  margin-bottom: 12px;
}

.retry-btn {
  margin-top: 8px;
}

.student-name {
  font-weight: 700;
  color: #0f172a;
}

.muted {
  margin-top: 2px;
  color: #98a2b3;
  font-size: 12px;
}

.row-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 8px;
}

.published-hint {
  margin-top: 0;
  color: #047857;
}

.records-table {
  width: 100%;
}

.confirm-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.visibility-note,
.dialog-error {
  margin-top: 2px;
}

.selected-summary {
  margin: 0;
  color: #344054;
  font-size: 13px;
}

.selected-list {
  margin: 0;
  padding-left: 20px;
  color: #475467;
  font-size: 13px;
  line-height: 1.9;
  max-height: 200px;
  overflow: auto;
}

.batch-result-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.result-list-block h4 {
  margin: 0 0 8px;
  color: #344054;
  font-size: 13px;
}

.id-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

@media (max-width: 760px) {
  .heading-actions {
    width: 100%;
  }

  .records-search,
  .records-status {
    width: 100%;
  }

  .batch-toolbar {
    justify-content: flex-start;
  }

  .records-toolbar :deep(.toolbar-left) {
    width: 100%;
  }
}
</style>
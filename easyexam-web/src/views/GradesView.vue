<script setup>
import { onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import * as examApi from '../api/exams'
import * as gradeApi from '../api/grades'
import GradeStatisticsPanel from '../components/GradeStatisticsPanel.vue'
import { getQuestionTypeLabel, getQuestionTypeTagType } from '../domain/questionTypes'
import {
  displayDetailManualScore,
  displayDetailTotalScore,
  displayGradesManualScore,
  displayObjectiveScore,
  displayPublishedTotal,
  fillBlanks,
  formatDateTimeText,
  formatScore,
  formatStudentAnswer,
  gradingStatusMeta,
  isManualQuestionType,
  isPublishedRecord,
  isReadyRecord,
  readableRequestError,
  recordStatusMeta,
  releaseStatusMeta,
  statusTagClass
} from '../domain/grading'

const route = useRoute()
const router = useRouter()

const exams = ref([])
const rows = ref([])
const total = ref(0)
const loading = ref(false)
const error = ref('')
const exporting = ref(false)

const detailVisible = ref(false)
const detailLoading = ref(false)
const detail = ref(null)

const query = reactive({
  examId: null,
  page: 1,
  size: 10,
  keyword: '',
  status: '',
  gradingStatus: '',
  releaseStatus: '',
  minScore: null,
  maxScore: null,
  sortBy: 'submitTime',
  order: 'desc'
})

function examOptionLabel(exam) {
  return `${exam.title}（${exam.paperTitle || '未命名试卷'}）`
}

function readableError(requestError, fallback) {
  return readableRequestError(requestError, fallback)
}

function buildListParams(includePage, includeReviewFilters = true) {
  const params = {
    sortBy: query.sortBy,
    order: query.order
  }
  if (includePage) {
    params.page = query.page
    params.size = query.size
  }
  if (query.keyword && query.keyword.trim()) {
    params.keyword = query.keyword.trim()
  }
  if (query.status) {
    params.status = query.status
  }
  if (includeReviewFilters) {
    if (query.gradingStatus) {
      params.gradingStatus = query.gradingStatus
    }
    if (query.releaseStatus) {
      params.releaseStatus = query.releaseStatus
    }
  }
  if (Number.isFinite(query.minScore)) {
    params.minScore = query.minScore
  }
  if (Number.isFinite(query.maxScore)) {
    params.maxScore = query.maxScore
  }
  return params
}

async function loadExams() {
  const body = await examApi.listExams({ page: 1, size: 100 })
  exams.value = body?.data?.records || []
  const fromRoute = Number(route.query.examId)
  if (Number.isFinite(fromRoute) && fromRoute > 0) {
    if (!exams.value.some((exam) => Number(exam.id) === fromRoute)) {
      try {
        const extra = await examApi.getExam(fromRoute)
        if (extra?.data) {
          exams.value = [extra.data, ...exams.value]
        }
      } catch {
        // 无权限或不存在由后续记录接口返回真实错误
      }
    }
    if (exams.value.some((exam) => Number(exam.id) === fromRoute)) {
      query.examId = fromRoute
      return
    }
  }
  if (exams.value.length > 0) {
    query.examId = exams.value[0].id
  }
}

async function loadRecords() {
  if (!query.examId) {
    rows.value = []
    total.value = 0
    return
  }
  loading.value = true
  error.value = ''
  try {
    const body = await gradeApi.listExamRecords(query.examId, buildListParams(true, true))
    rows.value = body?.data?.records || []
    total.value = body?.data?.total || 0
  } catch (requestError) {
    error.value = readableError(requestError, '成绩加载失败，请稍后重试')
    rows.value = []
    total.value = 0
  } finally {
    loading.value = false
  }
}

function fileNameFromDisposition(header) {
  if (!header) {
    return ''
  }
  const utf8Match = /filename\*=UTF-8''([^;]+)/i.exec(header)
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim())
    } catch {
      return ''
    }
  }
  const plainMatch = /filename="?([^";]+)"?/i.exec(header)
  return plainMatch?.[1] || ''
}

function fallbackExportFileName() {
  const exam = exams.value.find((item) => item.id === query.examId)
  const title = (exam?.title || '考试成绩').replace(/[<>:"\/\\|?*\u0000-\u001f]/g, '_').slice(0, 60)
  const now = new Date()
  const pad = (value) => String(value).padStart(2, '0')
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  return `考试成绩_${title}_${stamp}.csv`
}

async function exportCsv() {
  if (!query.examId || exporting.value) {
    return
  }
  exporting.value = true
  try {
    const response = await gradeApi.exportExamRecords(query.examId, buildListParams(false, false))
    const blob = response.data instanceof Blob
      ? response.data
      : new Blob([response.data], { type: 'text/csv;charset=utf-8' })
    const fileName = fileNameFromDisposition(response.headers?.['content-disposition'])
      || fallbackExportFileName()
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = fileName
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    setTimeout(() => URL.revokeObjectURL(url), 0)
    ElMessage.success('成绩 CSV 已开始下载')
  } catch (requestError) {
    ElMessage.error(readableError(requestError, '成绩导出失败，请稍后重试'))
  } finally {
    exporting.value = false
  }
}

function handleExamChange() {
  query.page = 1
  loadRecords()
}

function search() {
  query.page = 1
  loadRecords()
}

function resetQuery() {
  query.keyword = ''
  query.status = ''
  query.gradingStatus = ''
  query.releaseStatus = ''
  query.minScore = null
  query.maxScore = null
  query.sortBy = 'submitTime'
  query.order = 'desc'
  search()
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

async function openDetail(row) {
  detailVisible.value = true
  detailLoading.value = true
  detail.value = null
  try {
    const body = await gradeApi.getExamRecord(query.examId, row.recordId)
    detail.value = body?.data || null
  } catch (requestError) {
    ElMessage.error(readableError(requestError, '成绩详情加载失败，请稍后重试'))
    detailVisible.value = false
  } finally {
    detailLoading.value = false
  }
}

function goGradingDetail(row) {
  router.push({
    name: 'grading-detail',
    params: { recordId: row.recordId },
    query: { examId: query.examId }
  })
}

function goGradingWorkbench() {
  router.push({ name: 'grading-workbench' })
}

function detailObjectiveScoreText(detailData) {
  if (!detailData || detailData.status === 'IN_PROGRESS') {
    return '—'
  }
  return formatScore(detailData.objectiveScore)
}

function questionFullAnswer(row) {
  if (isManualQuestionType(row.type)) {
    const value = row.answerText ?? ''
    return String(value).trim() ? String(value) : (row.studentAnswer || '未作答')
  }
  return formatStudentAnswer(row)
}

function attachmentNames(row) {
  return (row.attachments || []).map((item) => item.originalName || '未命名附件').join('、')
}

onMounted(async () => {
  try {
    await loadExams()
  } catch (requestError) {
    error.value = readableError(requestError, '考试列表加载失败，请稍后重试')
    return
  }
  await loadRecords()
})
</script>

<template>
  <div class="page-heading">
    <div>
      <h1>成绩管理</h1>
      <p>按考试查看学生成绩与统计，支持姓名、分数区间、交卷/阅卷/发布状态筛选、成绩排序与 CSV 导出。未发布成绩在列表中保持空值。</p>
    </div>
    <div class="heading-actions">
      <el-button type="primary" plain @click="goGradingWorkbench">人工阅卷工作台</el-button>
      <el-tag type="info" effect="plain">共 {{ total }} 条记录</el-tag>
    </div>
  </div>

  <el-card class="page-card stats-card" shadow="never">
    <div class="stats-toolbar">
      <div>
        <h2 class="section-title">考试统计</h2>
        <p class="section-subtitle">按考试汇总真实阅卷结果，统计口径以试卷总分为基准。</p>
      </div>
      <el-select
        v-model="query.examId"
        placeholder="选择考试"
        filterable
        class="exam-select"
        @change="handleExamChange"
      >
        <el-option v-for="exam in exams" :key="exam.id" :label="examOptionLabel(exam)" :value="exam.id" />
      </el-select>
    </div>
    <GradeStatisticsPanel :exam-id="query.examId" />
  </el-card>

  <el-card class="page-card" shadow="never">
    <div class="toolbar">
      <div class="toolbar-left grade-toolbar">
        <el-input
          v-model="query.keyword"
          placeholder="学生姓名 / 用户名"
          clearable
          class="grade-search"
          data-testid="grades-keyword"
          @keyup.enter="search"
          @clear="search"
        />
        <el-select v-model="query.status" placeholder="全部交卷状态" clearable class="grade-status" @change="search">
          <el-option label="已交卷" value="SUBMITTED" />
          <el-option label="超时交卷" value="TIMEOUT_SUBMITTED" />
          <el-option label="进行中" value="IN_PROGRESS" />
        </el-select>
        <el-select
          v-model="query.gradingStatus"
          placeholder="全部阅卷状态"
          clearable
          class="grade-status"
          data-testid="grades-grading-filter"
          @change="search"
        >
          <el-option label="自动阅卷完成" value="AUTO_COMPLETED" />
          <el-option label="待阅卷" value="PENDING_MANUAL" />
          <el-option label="阅卷中" value="GRADING" />
          <el-option label="阅卷完成" value="COMPLETED" />
        </el-select>
        <el-select
          v-model="query.releaseStatus"
          placeholder="全部发布状态"
          clearable
          class="grade-status"
          data-testid="grades-release-filter"
          @change="search"
        >
          <el-option label="未就绪" value="NOT_READY" />
          <el-option label="待发布" value="READY" />
          <el-option label="已发布" value="PUBLISHED" />
        </el-select>
        <el-input-number
          v-model="query.minScore"
          :min="0"
          :max="999"
          :controls="false"
          placeholder="最低分"
          class="score-input"
        />
        <span class="score-sep">-</span>
        <el-input-number
          v-model="query.maxScore"
          :min="0"
          :max="999"
          :controls="false"
          placeholder="最高分"
          class="score-input"
        />
        <el-button type="primary" @click="search">查询</el-button>
        <el-button @click="resetQuery">重置</el-button>
        <el-button
          type="success"
          plain
          :loading="exporting"
          :disabled="!query.examId"
          data-testid="grades-export-btn"
          @click="exportCsv"
        >
          导出 CSV
        </el-button>
      </div>
      <div class="toolbar-left grade-sort-row">
        <span class="sort-label">排序</span>
        <el-select v-model="query.sortBy" class="sort-select" @change="search">
          <el-option label="按交卷时间" value="submitTime" />
          <el-option label="按成绩" value="score" />
          <el-option label="按开始时间" value="startTime" />
        </el-select>
        <el-select v-model="query.order" class="order-select" @change="search">
          <el-option label="降序" value="desc" />
          <el-option label="升序" value="asc" />
        </el-select>
      </div>
    </div>
    <p class="export-note">CSV 导出沿用后端既有筛选参数（关键字、交卷状态、分数区间、排序）；阅卷/发布状态筛选仅作用于页面列表。</p>

    <el-alert v-if="error" :title="error" type="error" :closable="false" show-icon class="state-alert" />

    <el-table v-if="rows.length > 0 || loading" v-loading="loading" :data="rows" row-key="recordId" stripe data-testid="grades-table">
      <el-table-column label="学生" min-width="140">
        <template #default="{ row }">
          <div>{{ row.studentName || '未知学生' }}</div>
          <div class="muted">{{ row.studentUsername || '-' }}</div>
        </template>
      </el-table-column>
      <el-table-column label="交卷状态" width="104">
        <template #default="{ row }">
          <el-tag :class="statusTagClass(recordStatusMeta(row.status).tone)" effect="plain">
            {{ recordStatusMeta(row.status).label }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="阅卷状态" width="116">
        <template #default="{ row }">
          <el-tag
            :class="statusTagClass(gradingStatusMeta(row.gradingStatus).tone)"
            effect="plain"
            data-testid="grades-grading-status"
          >
            {{ gradingStatusMeta(row.gradingStatus).label }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="发布状态" width="100">
        <template #default="{ row }">
          <el-tag
            :class="statusTagClass(releaseStatusMeta(row.releaseStatus).tone)"
            effect="plain"
            data-testid="grades-release-status"
          >
            {{ releaseStatusMeta(row.releaseStatus).label }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="自动评分" width="88" align="right">
        <template #default="{ row }">{{ displayObjectiveScore(row) }}</template>
      </el-table-column>
      <el-table-column label="人工评分" width="96" align="right">
        <template #default="{ row }">
          <div>{{ displayGradesManualScore(row) }}</div>
          <div v-if="row.gradingStatus === 'PENDING_MANUAL'" class="muted">未评分</div>
        </template>
      </el-table-column>
      <el-table-column label="总分" width="96" align="right">
        <template #default="{ row }">
          <div data-testid="grades-total-score">{{ displayPublishedTotal(row) }}</div>
          <div v-if="row.releaseStatus && row.releaseStatus !== 'PUBLISHED'" class="muted">未发布</div>
        </template>
      </el-table-column>
      <el-table-column label="开始时间" width="164">
        <template #default="{ row }">{{ formatDateTimeText(row.startTime) }}</template>
      </el-table-column>
      <el-table-column label="交卷时间" width="164">
        <template #default="{ row }">{{ formatDateTimeText(row.submitTime) }}</template>
      </el-table-column>
      <el-table-column prop="correctCount" label="答对" width="64" align="right" />
      <el-table-column prop="wrongCount" label="答错" width="64" align="right" />
      <el-table-column prop="unansweredCount" label="未答" width="64" align="right" />
      <el-table-column prop="questionCount" label="题数" width="64" align="right" />
      <el-table-column label="操作" width="132" fixed="right">
        <template #default="{ row }">
          <el-button link type="primary" @click="openDetail(row)">详情</el-button>
          <el-button link type="primary" data-testid="grades-open-grading" @click="goGradingDetail(row)">阅卷</el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-empty
      v-if="!loading && !error && rows.length === 0"
      description="当前考试暂无符合条件的成绩记录"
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

  <el-dialog v-model="detailVisible" title="学生成绩详情" width="1040px" destroy-on-close :close-on-click-modal="false" data-testid="grades-detail-dialog">
    <div v-loading="detailLoading" class="detail-body">
      <template v-if="detail">
        <el-alert
          v-if="isReadyRecord(detail)"
          type="info"
          :closable="false"
          show-icon
          class="detail-alert"
          title="后端已确认阅卷完成（READY），成绩尚未发布；当前分数仅教师可见，列表总分保持空值。"
          data-testid="grades-detail-ready-alert"
        />
        <el-alert
          v-if="isPublishedRecord(detail)"
          type="success"
          :closable="false"
          show-icon
          class="detail-alert"
          title="成绩已发布：详情只读展示，不允许在此修改已发布成绩。"
        />

        <el-descriptions :column="3" border>
          <el-descriptions-item label="考试">{{ detail.examTitle }}</el-descriptions-item>
          <el-descriptions-item label="学生">
            {{ detail.studentName }}（{{ detail.studentUsername || '-' }}）
          </el-descriptions-item>
          <el-descriptions-item label="交卷状态">
            <el-tag :class="statusTagClass(recordStatusMeta(detail.status).tone)" effect="plain">
              {{ recordStatusMeta(detail.status).label }}
            </el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="阅卷状态">
            <el-tag :class="statusTagClass(gradingStatusMeta(detail.gradingStatus).tone)" effect="plain">
              {{ gradingStatusMeta(detail.gradingStatus).label }}
            </el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="发布状态">
            <el-tag :class="statusTagClass(releaseStatusMeta(detail.releaseStatus).tone)" effect="plain">
              {{ releaseStatusMeta(detail.releaseStatus).label }}
            </el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="发布时间">{{ formatDateTimeText(detail.releasedAt) }}</el-descriptions-item>
          <el-descriptions-item label="开始时间">{{ formatDateTimeText(detail.startTime) }}</el-descriptions-item>
          <el-descriptions-item label="截止时间">{{ formatDateTimeText(detail.deadline) }}</el-descriptions-item>
          <el-descriptions-item label="交卷时间">{{ formatDateTimeText(detail.submitTime) }}</el-descriptions-item>
          <el-descriptions-item label="自动评分部分">{{ detailObjectiveScoreText(detail) }}</el-descriptions-item>
          <el-descriptions-item label="人工评分部分">{{ displayDetailManualScore(detail) }}</el-descriptions-item>
          <el-descriptions-item label="最终总分 / 试卷满分">
            {{ displayDetailTotalScore(detail) }} / {{ formatScore(detail.paperTotalScore) }}
          </el-descriptions-item>
          <el-descriptions-item label="答对 / 答错 / 未答">
            {{ detail.correctCount ?? '-' }} / {{ detail.wrongCount ?? '-' }} / {{ detail.unansweredCount ?? '-' }}
          </el-descriptions-item>
          <el-descriptions-item label="题目数">{{ detail.questionCount ?? '-' }}</el-descriptions-item>
          <el-descriptions-item label="人工题进度">
            {{ Math.max((detail.manualQuestionCount || 0) - (detail.pendingManualCount || 0), 0) }} / {{ detail.manualQuestionCount || 0 }}
          </el-descriptions-item>
        </el-descriptions>

        <el-divider content-position="left">逐题明细</el-divider>

        <el-table :data="detail.questions" row-key="questionId" size="small" stripe max-height="420" data-testid="grades-detail-questions">
          <el-table-column type="expand">
            <template #default="{ row }">
              <div class="question-expand">
                <div v-if="row.options && row.options.length" class="option-list">
                  <div v-for="option in row.options" :key="option.key" class="option-line">
                    <span class="option-key">{{ option.key }}</span>{{ option.text }}
                  </div>
                </div>
                <div class="analysis-line"><strong>学生作答详情：</strong></div>
                <pre v-if="row.type === 'CODE'" class="detail-code-block"><code>{{ row.answerText || row.studentAnswer || '未提交代码' }}</code></pre>
                <div v-else class="detail-answer-text">{{ questionFullAnswer(row) }}</div>
                <div v-if="row.type === 'FILL' && fillBlanks(row).length" class="analysis-line">
                  <strong>逐空作答：</strong>
                  <span v-for="blank in fillBlanks(row)" :key="blank.no" class="fill-chip">第{{ blank.no }}空：{{ blank.value || '（未填）' }}</span>
                </div>
                <div v-if="row.attachments && row.attachments.length" class="analysis-line">
                  <strong>附件：</strong>{{ attachmentNames(row) }}
                </div>
                <div v-if="isManualQuestionType(row.type)" class="analysis-line">
                  <strong>人工评分：</strong>
                  {{ row.gradingStatus === 'GRADED_MANUAL' ? '已评分' : '待阅卷' }}
                  <span v-if="row.gradedAt"> · 评分时间 {{ formatDateTimeText(row.gradedAt) }}</span>
                  <span v-if="row.graderComment"> · 评语：{{ row.graderComment }}</span>
                </div>
                <div class="analysis-line"><strong>解析：</strong>{{ row.analysis || '暂无解析' }}</div>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="序号" type="index" width="56" />
          <el-table-column label="题型" width="100">
            <template #default="{ row }">
              <el-tag :type="getQuestionTypeTagType(row.type)" effect="plain" size="small">
                {{ getQuestionTypeLabel(row.type) }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="content" label="题干" min-width="220" show-overflow-tooltip />
          <el-table-column label="学生答案" min-width="160" show-overflow-tooltip>
            <template #default="{ row }">{{ questionFullAnswer(row) }}</template>
          </el-table-column>
          <el-table-column prop="correctAnswer" label="正确答案" min-width="130" show-overflow-tooltip />
          <el-table-column label="判定" width="78">
            <template #default="{ row }">
              <el-tag v-if="row.isCorrect === true" type="success" effect="plain">正确</el-tag>
              <el-tag v-else-if="row.isCorrect === false" type="danger" effect="plain">错误</el-tag>
              <el-tag
                v-else-if="isManualQuestionType(row.type)"
                :type="row.gradingStatus === 'GRADED_MANUAL' ? 'success' : 'warning'"
                effect="plain"
              >
                {{ row.gradingStatus === 'GRADED_MANUAL' ? '已评分' : '待评分' }}
              </el-tag>
              <el-tag v-else type="info" effect="plain">未阅</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="得分 / 题分" width="104" align="right">
            <template #default="{ row }">
              {{ row.score === null || row.score === undefined ? '—' : formatScore(row.score) }} /
              {{ formatScore(row.questionScore) }}
            </template>
          </el-table-column>
          <el-table-column label="评语" min-width="140" show-overflow-tooltip>
            <template #default="{ row }">
              {{ row.graderComment || (isManualQuestionType(row.type) ? '暂无评语' : '—') }}
            </template>
          </el-table-column>
        </el-table>
      </template>
      <el-empty v-else-if="!detailLoading" description="暂无成绩详情" />
    </div>
    <template #footer>
      <el-button @click="detailVisible = false">关闭</el-button>
      <el-button v-if="detail" type="primary" plain @click="goGradingDetail({ recordId: detail.recordId })">
        进入逐题阅卷页
      </el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.heading-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.stats-card {
  margin-bottom: 18px;
}

.stats-toolbar {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
}

.section-title {
  margin: 0;
  color: #0f172a;
  font-size: 17px;
}

.section-subtitle {
  margin: 5px 0 0;
  color: #667085;
  font-size: 12px;
}

.grade-toolbar {
  flex-wrap: wrap;
  gap: 8px;
}

.grade-search {
  width: 200px;
}

.grade-status {
  width: 152px;
}

.exam-select {
  width: 320px;
}

.grade-sort-row {
  gap: 8px;
}

.sort-label {
  color: #667085;
  font-size: 13px;
}

.score-input {
  width: 88px;
}

.score-sep {
  color: #909399;
  line-height: 32px;
}

.sort-select {
  width: 130px;
}

.order-select {
  width: 90px;
}

.export-note {
  margin: -4px 0 12px;
  color: #98a2b3;
  font-size: 12px;
}

.state-alert {
  margin-bottom: 12px;
}

.muted {
  color: #909399;
  font-size: 12px;
}

.detail-body {
  min-height: 180px;
}

.detail-alert {
  margin-bottom: 12px;
}

.question-expand {
  padding: 8px 24px 12px;
  color: #4b5563;
}

.option-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.option-key {
  display: inline-block;
  min-width: 22px;
  font-weight: 600;
  color: #1f6feb;
}

.analysis-line {
  margin-top: 10px;
  color: #667085;
  overflow-wrap: anywhere;
}

.detail-answer-text {
  margin-top: 4px;
  color: #1d2939;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.detail-code-block {
  margin: 6px 0 0;
  padding: 10px;
  max-width: 100%;
  overflow: auto;
  border-radius: 8px;
  background: #0f172a;
  color: #e2e8f0;
  font-size: 12px;
  line-height: 1.6;
  white-space: pre;
}

.fill-chip {
  display: inline-block;
  margin: 4px 6px 0 0;
  padding: 2px 8px;
  border-radius: 6px;
  background: #f2f4f7;
  color: #344054;
}

@media (max-width: 900px) {
  .stats-toolbar {
    flex-direction: column;
    align-items: stretch;
  }

  .exam-select {
    width: 100%;
  }
}

@media (max-width: 720px) {
  .grade-search,
  .grade-status {
    width: 100%;
  }
}
</style>
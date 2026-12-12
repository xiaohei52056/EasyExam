<script setup>
import { onMounted, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import * as examApi from '../api/exams'
import * as gradeApi from '../api/grades'
import GradeStatisticsPanel from '../components/GradeStatisticsPanel.vue'

const route = useRoute()

const exams = ref([])
const rows = ref([])
const total = ref(0)
const loading = ref(false)
const error = ref('')
const exporting = ref(false)

const detailVisible = ref(false)
const detailLoading = ref(false)
const detail = ref(null)

const statusLabels = {
  IN_PROGRESS: '进行中',
  SUBMITTED: '已交卷',
  TIMEOUT_SUBMITTED: '超时交卷'
}
const statusTagTypes = {
  IN_PROGRESS: 'info',
  SUBMITTED: 'success',
  TIMEOUT_SUBMITTED: 'warning'
}
const typeLabels = {
  SINGLE: '单选题',
  MULTIPLE: '多选题',
  JUDGE: '判断题'
}

const query = reactive({
  examId: null,
  page: 1,
  size: 10,
  keyword: '',
  status: '',
  minScore: null,
  maxScore: null,
  sortBy: 'submitTime',
  order: 'desc'
})

function examOptionLabel(exam) {
  return `${exam.title}（${exam.paperTitle || '未命名试卷'}）`
}

function formatScore(value) {
  if (value === null || value === undefined || value === '') {
    return '-'
  }
  const number = Number(value)
  if (Number.isNaN(number)) {
    return '-'
  }
  return Number.isInteger(number) ? String(number) : number.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')
}

function formatDateTime(value) {
  if (!value) {
    return '-'
  }
  return String(value).replace('T', ' ').slice(0, 19)
}

function scoreText(row) {
  return row.status === 'IN_PROGRESS' ? '—' : formatScore(row.totalScore)
}

function readableError(requestError, fallback) {
  const message = requestError?.message || ''
  if (!message || /network error|timeout/i.test(message)) {
    return fallback
  }
  return message
}

async function loadExams() {
  const body = await examApi.listExams({ page: 1, size: 100 })
  exams.value = body?.data?.records || []
  const fromRoute = Number(route.query.examId)
  if (Number.isFinite(fromRoute) && exams.value.some((exam) => exam.id === fromRoute)) {
    query.examId = fromRoute
  } else if (exams.value.length > 0) {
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
    const body = await gradeApi.listExamRecords(query.examId, buildListParams(true))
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

function buildListParams(includePage) {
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
  if (Number.isFinite(query.minScore)) {
    params.minScore = query.minScore
  }
  if (Number.isFinite(query.maxScore)) {
    params.maxScore = query.maxScore
  }
  return params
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
    const response = await gradeApi.exportExamRecords(query.examId, buildListParams(false))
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
      <p>按考试查看学生成绩与统计，支持姓名、分数区间、交卷状态筛选、成绩排序与 CSV 导出。</p>
    </div>
    <el-tag type="info" effect="plain">共 {{ total }} 条记录</el-tag>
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
          @keyup.enter="search"
          @clear="search"
        />
        <el-select v-model="query.status" placeholder="全部交卷状态" clearable class="grade-status" @change="search">
          <el-option label="已交卷" value="SUBMITTED" />
          <el-option label="超时交卷" value="TIMEOUT_SUBMITTED" />
          <el-option label="进行中" value="IN_PROGRESS" />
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

    <el-alert v-if="error" :title="error" type="error" :closable="false" show-icon class="state-alert" />

    <el-table v-if="rows.length > 0 || loading" v-loading="loading" :data="rows" row-key="recordId" stripe>
      <el-table-column label="学生" min-width="150">
        <template #default="{ row }">
          <div>{{ row.studentName || '未知学生' }}</div>
          <div class="muted">{{ row.studentUsername || '-' }}</div>
        </template>
      </el-table-column>
      <el-table-column label="状态" width="100">
        <template #default="{ row }">
          <el-tag :type="statusTagTypes[row.status] || 'info'" effect="plain">
            {{ statusLabels[row.status] || row.status }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="开始时间" width="165">
        <template #default="{ row }">{{ formatDateTime(row.startTime) }}</template>
      </el-table-column>
      <el-table-column label="交卷时间" width="165">
        <template #default="{ row }">{{ formatDateTime(row.submitTime) }}</template>
      </el-table-column>
      <el-table-column label="总分" width="90" align="right">
        <template #default="{ row }">{{ scoreText(row) }}</template>
      </el-table-column>
      <el-table-column prop="correctCount" label="答对" width="70" align="right" />
      <el-table-column prop="wrongCount" label="答错" width="70" align="right" />
      <el-table-column prop="unansweredCount" label="未答" width="70" align="right" />
      <el-table-column prop="questionCount" label="题数" width="70" align="right" />
      <el-table-column label="操作" width="80" fixed="right">
        <template #default="{ row }">
          <el-button link type="primary" @click="openDetail(row)">详情</el-button>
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

  <el-dialog v-model="detailVisible" title="学生成绩详情" width="920px" destroy-on-close :close-on-click-modal="false">
    <div v-loading="detailLoading" class="detail-body">
      <template v-if="detail">
        <el-descriptions :column="3" border>
          <el-descriptions-item label="考试">{{ detail.examTitle }}</el-descriptions-item>
          <el-descriptions-item label="学生">
            {{ detail.studentName }}（{{ detail.studentUsername || '-' }}）
          </el-descriptions-item>
          <el-descriptions-item label="状态">
            <el-tag :type="statusTagTypes[detail.status] || 'info'" effect="plain">
              {{ statusLabels[detail.status] || detail.status }}
            </el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="开始时间">{{ formatDateTime(detail.startTime) }}</el-descriptions-item>
          <el-descriptions-item label="截止时间">{{ formatDateTime(detail.deadline) }}</el-descriptions-item>
          <el-descriptions-item label="交卷时间">{{ formatDateTime(detail.submitTime) }}</el-descriptions-item>
          <el-descriptions-item label="得分 / 总分">
            {{ detail.status === 'IN_PROGRESS' ? '—' : formatScore(detail.totalScore) }} /
            {{ formatScore(detail.paperTotalScore) }}
          </el-descriptions-item>
          <el-descriptions-item label="答对 / 答错 / 未答">
            {{ detail.correctCount ?? '-' }} / {{ detail.wrongCount ?? '-' }} / {{ detail.unansweredCount ?? '-' }}
          </el-descriptions-item>
          <el-descriptions-item label="题目数">{{ detail.questionCount ?? '-' }}</el-descriptions-item>
        </el-descriptions>

        <el-divider content-position="left">逐题明细</el-divider>

        <el-table :data="detail.questions" row-key="questionId" size="small" stripe max-height="420">
          <el-table-column type="expand">
            <template #default="{ row }">
              <div class="question-expand">
                <div v-if="row.options && row.options.length" class="option-list">
                  <div v-for="option in row.options" :key="option.key" class="option-line">
                    <span class="option-key">{{ option.key }}</span>{{ option.text }}
                  </div>
                </div>
                <div class="analysis-line"><strong>解析：</strong>{{ row.analysis || '暂无解析' }}</div>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="序号" type="index" width="60" />
          <el-table-column label="题型" width="85">
            <template #default="{ row }">{{ typeLabels[row.type] || row.type }}</template>
          </el-table-column>
          <el-table-column prop="content" label="题干" min-width="260" show-overflow-tooltip />
          <el-table-column label="学生答案" width="95">
            <template #default="{ row }">{{ row.studentAnswer || '未答' }}</template>
          </el-table-column>
          <el-table-column prop="correctAnswer" label="正确答案" width="95" />
          <el-table-column label="判定" width="80">
            <template #default="{ row }">
              <el-tag v-if="row.isCorrect === true" type="success" effect="plain">正确</el-tag>
              <el-tag v-else-if="row.isCorrect === false" type="danger" effect="plain">错误</el-tag>
              <el-tag v-else type="info" effect="plain">未阅</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="得分" width="90" align="right">
            <template #default="{ row }">
              {{ row.score === null || row.score === undefined ? '—' : formatScore(row.score) }} /
              {{ formatScore(row.questionScore) }}
            </template>
          </el-table-column>
        </el-table>
      </template>
      <el-empty v-else-if="!detailLoading" description="暂无成绩详情" />
    </div>
  </el-dialog>
</template>

<style scoped>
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
  width: 220px;
}

.grade-status {
  width: 150px;
}

.exam-select {
  width: 280px;
}

.grade-sort-row {
  gap: 8px;
}

.sort-label {
  color: #667085;
  font-size: 13px;
}

.score-input {
  width: 92px;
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
}

@media (max-width: 720px) {
  .stats-toolbar {
    flex-direction: column;
    align-items: stretch;
  }

  .exam-select {
    width: 100%;
  }
}
</style>

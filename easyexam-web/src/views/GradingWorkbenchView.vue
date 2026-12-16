<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import * as gradeApi from '../api/grades'
import {
  EXAM_STATUS_LABELS,
  WORKBENCH_STATUS_META,
  WORKBENCH_STATUS_OPTIONS,
  formatDatePart,
  formatDateTimeText,
  formatScore,
  readableRequestError,
  resolveWorkbenchStatus,
  statusTagClass,
  summarizeWorkbench
} from '../domain/grading'

const router = useRouter()

const loading = ref(false)
const error = ref('')
const exams = ref([])

const query = reactive({
  keyword: '',
  subject: '',
  status: '',
  endDateRange: null,
  page: 1,
  size: 10
})

const summary = computed(() => summarizeWorkbench(exams.value))

const summaryCards = computed(() => [
  {
    key: 'pendingExams',
    label: '待阅卷考试数',
    value: summary.value.pendingExamCount,
    suffix: '场',
    hint: '含待阅卷与阅卷中考试'
  },
  {
    key: 'pendingStudents',
    label: '待阅卷学生人数',
    value: summary.value.pendingStudentCount,
    suffix: '人',
    hint: summary.value.gradingStudentCount > 0
      ? `另有阅卷中 ${summary.value.gradingStudentCount} 人`
      : '尚未产生人工评分的已交卷记录'
  },
  {
    key: 'completedStudents',
    label: '已完成阅卷人数',
    value: summary.value.completedStudentCount,
    suffix: '人',
    hint: '全部人工题已评分的记录'
  },
  {
    key: 'readyToRelease',
    label: '待发布成绩人数',
    value: summary.value.readyToReleaseCount,
    suffix: '人',
    hint: 'READY 且尚未发布'
  },
  {
    key: 'published',
    label: '已发布人数',
    value: summary.value.publishedCount,
    suffix: '人',
    hint: '学生端已可查看成绩'
  }
])

const subjectOptions = computed(() => {
  const names = new Set()
  exams.value.forEach((exam) => {
    if (exam.subjectName) {
      names.add(exam.subjectName)
    }
  })
  return Array.from(names).sort((left, right) => left.localeCompare(right, 'zh-CN'))
})

const filteredExams = computed(() => {
  const keyword = query.keyword.trim().toLowerCase()
  const range = Array.isArray(query.endDateRange) && query.endDateRange.length === 2
    ? query.endDateRange
    : null
  return exams.value.filter((exam) => {
    if (keyword && !String(exam.examTitle || '').toLowerCase().includes(keyword)) {
      return false
    }
    if (query.subject && (exam.subjectName || '') !== query.subject) {
      return false
    }
    if (query.status && resolveWorkbenchStatus(exam) !== query.status) {
      return false
    }
    if (range) {
      const date = formatDatePart(exam.endTime)
      if (!date || date < range[0] || date > range[1]) {
        return false
      }
    }
    return true
  })
})

const total = computed(() => filteredExams.value.length)
const maxPage = computed(() => Math.max(1, Math.ceil(total.value / query.size)))
const pagedExams = computed(() => {
  const start = (query.page - 1) * query.size
  return filteredExams.value.slice(start, start + query.size)
})

watch(
  () => [query.keyword, query.subject, query.status, query.endDateRange],
  () => {
    query.page = 1
  },
  { deep: true }
)

watch(total, () => {
  if (query.page > maxPage.value) {
    query.page = maxPage.value
  }
})

function statusMeta(exam) {
  const code = resolveWorkbenchStatus(exam)
  return WORKBENCH_STATUS_META[code] || { label: '未知状态', tone: 'gray' }
}

function resetFilters() {
  query.keyword = ''
  query.subject = ''
  query.status = ''
  query.endDateRange = null
  query.page = 1
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    const body = await gradeApi.listGradingExams()
    exams.value = Array.isArray(body?.data) ? body.data : []
  } catch (requestError) {
    error.value = readableRequestError(requestError, '阅卷工作台加载失败，请稍后重试')
    exams.value = []
  } finally {
    loading.value = false
  }
}

function goRecords(exam, presetGradingStatus) {
  const target = {
    name: 'grading-records',
    params: { examId: exam.examId }
  }
  if (presetGradingStatus) {
    target.query = { gradingStatus: presetGradingStatus }
  }
  router.push(target)
}

function goPublish(exam) {
  router.push({ name: 'grading-publish', params: { examId: exam.examId } })
}

function handlePage(page) {
  query.page = page
}

function handleSize(size) {
  query.size = size
  query.page = 1
}

onMounted(load)
</script>

<template>
  <div class="grading-page">
    <div class="page-heading">
      <div>
        <h1>人工阅卷工作台</h1>
        <p>查看本人发布的含人工题的考试，进入学生答卷逐题评分、查看进度并发布成绩。全部数据来自真实阅卷接口。</p>
      </div>
      <div class="heading-actions">
        <el-button :loading="loading" @click="load">刷新</el-button>
      </div>
    </div>

    <div class="summary-grid" data-testid="workbench-summary">
      <div v-for="card in summaryCards" :key="card.key" class="summary-card" :data-testid="`summary-${card.key}`">
        <div class="summary-label">{{ card.label }}</div>
        <div class="summary-value">
          {{ card.value }}<span class="summary-suffix">{{ card.suffix }}</span>
        </div>
        <div class="summary-hint">{{ card.hint }}</div>
      </div>
    </div>

    <el-card class="page-card" shadow="never">
      <div class="filter-bar" data-testid="workbench-filters">
        <el-input
          v-model="query.keyword"
          clearable
          placeholder="搜索考试名称"
          class="filter-keyword"
          data-testid="workbench-keyword"
        />
        <el-select
          v-model="query.subject"
          clearable
          placeholder="全部课程"
          class="filter-select"
          data-testid="workbench-subject"
        >
          <el-option v-for="name in subjectOptions" :key="name" :label="name" :value="name" />
        </el-select>
        <el-select
          v-model="query.status"
          clearable
          placeholder="全部阅卷状态"
          class="filter-status"
          data-testid="workbench-status"
        >
          <el-option
            v-for="option in WORKBENCH_STATUS_OPTIONS"
            :key="option.value"
            :label="option.label"
            :value="option.value"
          />
        </el-select>
        <el-date-picker
          v-model="query.endDateRange"
          type="daterange"
          value-format="YYYY-MM-DD"
          start-placeholder="截止开始日期"
          end-placeholder="截止结束日期"
          range-separator="至"
          class="filter-date"
          data-testid="workbench-date"
        />
        <el-button @click="resetFilters">重置筛选</el-button>
      </div>
      <p class="filter-note">“考试时间”筛选依据接口返回的考试截止时间（endTime）按日期范围过滤；课程按接口返回的课程名称筛选。</p>

      <el-alert
        v-if="error"
        :title="error"
        type="error"
        :closable="false"
        show-icon
        class="state-alert"
        data-testid="workbench-error"
      >
        <template #default>
          <el-button size="small" type="primary" plain class="retry-btn" @click="load">重试</el-button>
        </template>
      </el-alert>

      <el-table
        v-if="!error && (loading || filteredExams.length > 0)"
        v-loading="loading"
        :data="pagedExams"
        row-key="examId"
        stripe
        class="workbench-table"
        data-testid="workbench-table"
      >
        <el-table-column label="考试名称" min-width="220">
          <template #default="{ row }">
            <div class="exam-title">{{ row.examTitle || '未命名考试' }}</div>
            <div class="muted">考试 ID #{{ row.examId }} · 人工题 {{ row.manualQuestionCount ?? 0 }} 题 / {{ formatScore(row.manualTotalScore) }} 分</div>
          </template>
        </el-table-column>
        <el-table-column label="所属课程" min-width="130">
          <template #default="{ row }">{{ row.subjectName || '—' }}</template>
        </el-table-column>
        <el-table-column label="考试时间" min-width="160">
          <template #default="{ row }">
            <div>{{ row.endTime ? `截止 ${formatDateTimeText(row.endTime)}` : '—' }}</div>
            <div class="muted">考试状态：{{ EXAM_STATUS_LABELS[row.status] || row.status || '—' }}</div>
          </template>
        </el-table-column>
        <el-table-column label="参加人数" width="94" align="center">
          <template #default="{ row }">
            <div>{{ row.submittedCount ?? 0 }}</div>
            <div class="muted">记录 {{ row.recordCount ?? 0 }}</div>
          </template>
        </el-table-column>
        <el-table-column label="待阅卷" width="82" align="center">
          <template #default="{ row }">
            <span class="num num-pending">{{ row.pendingManualCount ?? 0 }}</span>
          </template>
        </el-table-column>
        <el-table-column label="阅卷中" width="82" align="center">
          <template #default="{ row }">{{ row.gradingCount ?? 0 }}</template>
        </el-table-column>
        <el-table-column label="已完成阅卷" width="102" align="center">
          <template #default="{ row }">{{ row.completedCount ?? 0 }}</template>
        </el-table-column>
        <el-table-column label="待发布" width="82" align="center">
          <template #default="{ row }">
            <span class="num num-ready">{{ row.readyToReleaseCount ?? 0 }}</span>
          </template>
        </el-table-column>
        <el-table-column label="已发布" width="82" align="center">
          <template #default="{ row }">
            <span class="num num-published">{{ row.publishedCount ?? 0 }}</span>
          </template>
        </el-table-column>
        <el-table-column label="当前状态" min-width="140">
          <template #default="{ row }">
            <el-tag
              :class="statusTagClass(statusMeta(row).tone)"
              effect="plain"
              data-testid="workbench-row-status"
            >
              {{ statusMeta(row).label }}
            </el-tag>
            <div v-if="resolveWorkbenchStatus(row) === 'READY_TO_RELEASE'" class="muted">阅卷已全部完成</div>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="190" fixed="right">
          <template #default="{ row }">
            <div class="row-actions">
              <el-button link type="primary" @click="goRecords(row)">查看答卷</el-button>
              <el-button
                v-if="(row.pendingManualCount ?? 0) > 0"
                link
                type="warning"
                @click="goRecords(row, 'PENDING_MANUAL')"
              >
                去阅卷
              </el-button>
              <el-button link type="primary" @click="goPublish(row)">发布中心</el-button>
            </div>
          </template>
        </el-table-column>
      </el-table>

      <el-empty
        v-else-if="!loading && !error && exams.length === 0"
        description="暂无可人工阅卷的考试"
        data-testid="workbench-empty"
      />

      <el-empty
        v-else-if="!loading && !error && filteredExams.length === 0 && exams.length > 0"
        description="当前筛选条件下没有匹配的考试"
        data-testid="workbench-filter-empty"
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
  </div>
</template>

<style scoped>
.grading-page {
  min-width: 0;
}

.heading-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.summary-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 18px;
}

.summary-card {
  min-width: 0;
  padding: 14px 16px;
  border: 1px solid rgba(31, 111, 235, 0.12);
  border-radius: 14px;
  background: linear-gradient(180deg, #ffffff 0%, #f8fbff 100%);
  box-shadow: 0 10px 24px rgba(15, 23, 42, 0.05);
}

.summary-label {
  color: #667085;
  font-size: 13px;
}

.summary-value {
  margin-top: 7px;
  color: #0f172a;
  font-size: 28px;
  font-weight: 800;
  line-height: 1.15;
}

.summary-suffix {
  margin-left: 4px;
  color: #475467;
  font-size: 13px;
  font-weight: 500;
}

.summary-hint {
  margin-top: 6px;
  color: #98a2b3;
  font-size: 11px;
  line-height: 1.45;
  overflow-wrap: anywhere;
}

.filter-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}

.filter-keyword {
  width: 220px;
}

.filter-select,
.filter-status {
  width: 170px;
}

.filter-date {
  width: 280px;
}

.filter-note {
  margin: 8px 0 14px;
  color: #98a2b3;
  font-size: 12px;
}

.state-alert {
  margin-bottom: 12px;
}

.retry-btn {
  margin-top: 8px;
}

.exam-title {
  font-weight: 700;
  color: #0f172a;
  overflow-wrap: anywhere;
}

.muted {
  margin-top: 2px;
  color: #98a2b3;
  font-size: 12px;
}

.num {
  font-weight: 700;
}

.num-pending {
  color: #b45309;
}

.num-ready {
  color: #6d28d9;
}

.num-published {
  color: #047857;
}

.row-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 8px;
}

.workbench-table {
  width: 100%;
}

@media (max-width: 1100px) {
  .summary-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 760px) {
  .summary-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .filter-bar {
    align-items: stretch;
    flex-direction: column;
  }

  .filter-keyword,
  .filter-select,
  .filter-status,
  .filter-date {
    width: 100%;
  }
}

@media (max-width: 480px) {
  .summary-grid {
    grid-template-columns: 1fr;
  }
}
</style>
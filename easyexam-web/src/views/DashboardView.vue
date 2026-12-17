<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { useAuthStore } from '../stores/auth'
import { useAppStore } from '../stores/app'
import * as subjectApi from '../api/subjects'
import * as questionApi from '../api/questions'
import * as paperApi from '../api/papers'
import * as examApi from '../api/exams'
import * as gradeApi from '../api/grades'
import {
  EXAM_STATUS_LABELS,
  WORKBENCH_STATUS_META,
  formatDateTimeText,
  resolveWorkbenchStatus,
  statusTagClass,
  summarizeWorkbench
} from '../domain/grading'

const auth = useAuthStore()
const appStore = useAppStore()

const loading = ref(false)
const error = ref('')
const partialWarning = ref('')
const lastLoadedAt = ref('')
const recentExams = ref([])
const gradingExams = ref([])
const counts = reactive({
  subjects: 0,
  questions: 0,
  papers: 0,
  exams: 0
})

const greetingName = computed(() => auth.user?.realName || auth.user?.username || '老师')
const todayText = computed(() => new Date().toLocaleDateString('zh-CN', {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  weekday: 'long'
}))

const gradingSummary = computed(() => summarizeWorkbench(gradingExams.value))

const metricCards = computed(() => [
  {
    key: 'subjects',
    monogram: '课',
    tone: 'blue',
    label: '课程总数',
    value: counts.subjects,
    suffix: '门',
    hint: '维护中的教学课程',
    to: '/subjects'
  },
  {
    key: 'questions',
    monogram: '题',
    tone: 'cyan',
    label: '题库题目',
    value: counts.questions,
    suffix: '道',
    hint: '覆盖单选、多选、判断与主观题型',
    to: '/questions'
  },
  {
    key: 'papers',
    monogram: '卷',
    tone: 'purple',
    label: '试卷总数',
    value: counts.papers,
    suffix: '份',
    hint: '可复用的组卷方案',
    to: '/papers'
  },
  {
    key: 'exams',
    monogram: '考',
    tone: 'green',
    label: '考试总数',
    value: counts.exams,
    suffix: '场',
    hint: '含草稿、已发布与已关闭考试',
    to: '/exams'
  },
  {
    key: 'pending',
    monogram: '阅',
    tone: 'orange',
    label: '待阅卷学生',
    value: gradingSummary.value.pendingStudentCount,
    suffix: '人',
    hint: gradingSummary.value.gradingStudentCount > 0
      ? `${gradingSummary.value.pendingExamCount} 场待处理 · 另有阅卷中 ${gradingSummary.value.gradingStudentCount} 人`
      : `${gradingSummary.value.pendingExamCount} 场考试有阅卷待办`,
    to: '/grading'
  },
  {
    key: 'ready',
    monogram: '发',
    tone: 'rose',
    label: '待发布成绩',
    value: gradingSummary.value.readyToReleaseCount,
    suffix: '人',
    hint: `已发布 ${gradingSummary.value.publishedCount} 人 · 可前往发布中心`,
    to: '/grading'
  }
])

const quickActions = [
  { title: '管理课程', desc: '维护课程名称、编码与状态', to: '/subjects', tag: '教学基础' },
  { title: '添加题目', desc: '七种题型录入与编辑', to: '/questions', tag: '题库建设' },
  { title: '创建试卷', desc: '按课程选题并设置分值', to: '/papers', tag: '组卷' },
  { title: '发布考试', desc: '设置考试时间窗与时长', to: '/exams', tag: '考务' },
  { title: '人工阅卷', desc: '批改简答、多媒体与编程题', to: '/grading', tag: '待办' },
  { title: '成绩管理', desc: '查看成绩、统计与导出', to: '/grades', tag: '分析' }
]

const gradingTodos = computed(() => {
  const list = gradingExams.value
    .filter((exam) => (Number(exam.pendingManualCount) || 0) + (Number(exam.gradingCount) || 0) + (Number(exam.readyToReleaseCount) || 0) > 0)
    .slice()
    .sort((left, right) => {
      const score = (exam) => (Number(exam.pendingManualCount) || 0) + (Number(exam.gradingCount) || 0) + (Number(exam.readyToReleaseCount) || 0)
      return score(right) - score(left)
    })
  return list.slice(0, 4)
})

function examStatusText(status) {
  return EXAM_STATUS_LABELS[status] || status || '—'
}

function examStatusTagClass(status) {
  if (status === 'PUBLISHED') return 'status-tag status-tag--green'
  if (status === 'CLOSED') return 'status-tag status-tag--gray'
  return 'status-tag status-tag--blue'
}

function workbenchMeta(exam) {
  return WORKBENCH_STATUS_META[resolveWorkbenchStatus(exam)] || { label: '未知状态', tone: 'gray' }
}

function resultTotal(response) {
  return Number(response?.data?.total) || 0
}

async function load() {
  loading.value = true
  error.value = ''
  partialWarning.value = ''

  const [subjectsResult, questionsResult, papersResult, examsResult, gradingResult, healthResult] = await Promise.allSettled([
    subjectApi.listSubjects({ page: 1, size: 1 }),
    questionApi.listQuestions({ page: 1, size: 1 }),
    paperApi.listPapers({ page: 1, size: 1 }),
    examApi.listExams({ page: 1, size: 5 }),
    gradeApi.listGradingExams(),
    appStore.checkHealth()
  ])

  const coreResults = [subjectsResult, questionsResult, papersResult, examsResult]
  const coreFailed = coreResults.every((item) => item.status === 'rejected')
  if (coreFailed) {
    counts.subjects = 0
    counts.questions = 0
    counts.papers = 0
    counts.exams = 0
    recentExams.value = []
    gradingExams.value = []
    error.value = '工作台数据加载失败，请检查网络后重试'
    loading.value = false
    return
  }

  counts.subjects = subjectsResult.status === 'fulfilled' ? resultTotal(subjectsResult.value) : 0
  counts.questions = questionsResult.status === 'fulfilled' ? resultTotal(questionsResult.value) : 0
  counts.papers = papersResult.status === 'fulfilled' ? resultTotal(papersResult.value) : 0
  counts.exams = examsResult.status === 'fulfilled' ? resultTotal(examsResult.value) : 0
  recentExams.value = examsResult.status === 'fulfilled' && Array.isArray(examsResult.value?.data?.records)
    ? examsResult.value.data.records
    : []
  gradingExams.value = gradingResult.status === 'fulfilled' && Array.isArray(gradingResult.value?.data)
    ? gradingResult.value.data
    : []

  const anyFailed = [...coreResults, gradingResult, healthResult].some((item) => item.status === 'rejected')
  if (anyFailed) {
    partialWarning.value = '部分统计暂时无法加载，已展示其余数据；请稍后点击“刷新数据”重试。'
  }
  lastLoadedAt.value = new Date().toLocaleTimeString('zh-CN', { hour12: false })
  loading.value = false
}

onMounted(load)
</script>

<template>
  <div class="dashboard-page" data-testid="teacher-dashboard">
    <div class="dashboard-hero">
      <div class="hero-copy">
        <p class="hero-eyebrow">{{ todayText }}</p>
        <h1>教学工作台</h1>
        <p class="hero-subtitle">
          {{ greetingName }}，欢迎回来。这里汇总了您的课程、题库、考试和阅卷待办。
        </p>
      </div>
      <div class="hero-actions">
        <div class="system-status" data-testid="dashboard-system-status">
          <span class="status-dot" :class="appStore.loading ? 'checking' : appStore.backend ? 'ok' : 'bad'"></span>
          <span>服务{{ appStore.loading ? '检测中' : appStore.backend ? '运行正常' : '连接异常' }}</span>
          <span class="status-divider">·</span>
          <span>数据库{{ appStore.loading ? '检测中' : appStore.database ? '已连接' : '连接异常' }}</span>
        </div>
        <el-button type="primary" :loading="loading" data-testid="dashboard-refresh" @click="load">
          刷新数据
        </el-button>
      </div>
    </div>

    <el-alert
      v-if="error"
      :title="error"
      type="error"
      :closable="false"
      show-icon
      class="dashboard-alert"
      data-testid="dashboard-error"
    >
      <template #default>
        <el-button size="small" type="primary" plain class="retry-button" @click="load">重试</el-button>
      </template>
    </el-alert>

    <el-alert
      v-else-if="partialWarning"
      :title="partialWarning"
      type="warning"
      :closable="false"
      show-icon
      class="dashboard-alert"
      data-testid="dashboard-partial-warning"
    />

    <div class="metric-grid" data-testid="dashboard-metrics">
      <RouterLink
        v-for="card in metricCards"
        :key="card.key"
        :to="card.to"
        class="metric-card"
        :data-testid="`metric-${card.key}`"
      >
        <div class="metric-head">
          <span class="metric-monogram" :class="`tone-${card.tone}`">{{ card.monogram }}</span>
          <span class="metric-label">{{ card.label }}</span>
        </div>
        <div class="metric-value">
          <template v-if="loading">{{ '—' }}</template>
          <template v-else>{{ card.value }}</template>
          <span class="metric-suffix">{{ card.suffix }}</span>
        </div>
        <div class="metric-hint">{{ card.hint }}</div>
      </RouterLink>
    </div>

    <div class="dashboard-columns">
      <el-card class="panel-card recent-panel" shadow="never">
        <template #header>
          <div class="panel-header">
            <div>
              <div class="panel-title">最近考试</div>
              <div class="panel-subtitle">最近创建的 5 场考试及当前状态</div>
            </div>
            <RouterLink to="/exams" class="panel-link">全部考试</RouterLink>
          </div>
        </template>

        <el-table
          v-if="loading || recentExams.length > 0"
          v-loading="loading"
          :data="recentExams"
          row-key="id"
          class="dashboard-table"
          data-testid="dashboard-recent-exams"
        >
          <el-table-column label="考试名称" min-width="210">
            <template #default="{ row }">
              <div class="row-title">{{ row.title }}</div>
              <div class="row-muted">{{ row.subjectName || '未关联课程' }} · {{ row.paperTitle || '—' }}</div>
            </template>
          </el-table-column>
          <el-table-column label="状态" width="92">
            <template #default="{ row }">
              <el-tag :class="examStatusTagClass(row.status)" effect="plain" size="small">
                {{ examStatusText(row.status) }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="考试时间" min-width="190">
            <template #default="{ row }">
              <div>{{ formatDateTimeText(row.startTime) }}</div>
              <div class="row-muted">至 {{ formatDateTimeText(row.endTime) }}</div>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="112" fixed="right">
            <template #default="{ row }">
              <div class="row-actions">
                <RouterLink :to="{ path: '/grades', query: { examId: row.id } }" class="row-link">成绩</RouterLink>
                <RouterLink
                  v-if="(row.manualQuestionCount || 0) > 0"
                  :to="{ name: 'grading-records', params: { examId: row.id } }"
                  class="row-link"
                >
                  阅卷
                </RouterLink>
                <RouterLink v-else to="/exams" class="row-link">管理</RouterLink>
              </div>
            </template>
          </el-table-column>
        </el-table>

        <el-empty v-else :image-size="76" description="还没有考试，先创建试卷并发布一场考试吧">
          <el-button type="primary" @click="$router.push('/exams')">前往考试管理</el-button>
        </el-empty>
      </el-card>

      <el-card class="panel-card grading-panel" shadow="never">
        <template #header>
          <div class="panel-header">
            <div>
              <div class="panel-title">阅卷待办</div>
              <div class="panel-subtitle">需要人工评分的答卷与待发布成绩</div>
            </div>
            <RouterLink to="/grading" class="panel-link">阅卷工作台</RouterLink>
          </div>
        </template>

        <div v-if="loading" v-loading="loading" class="todo-loading"></div>

        <div v-else-if="gradingTodos.length > 0" class="todo-list" data-testid="dashboard-grading-todos">
          <div v-for="exam in gradingTodos" :key="exam.examId" class="todo-item">
            <div class="todo-main">
              <div class="todo-title">{{ exam.examTitle }}</div>
              <div class="row-muted">{{ exam.subjectName || '未关联课程' }}</div>
              <div class="todo-counts">
                <span v-if="(exam.pendingManualCount || 0) > 0" class="count-chip chip-orange">待阅卷 {{ exam.pendingManualCount }}</span>
                <span v-if="(exam.gradingCount || 0) > 0" class="count-chip chip-blue">阅卷中 {{ exam.gradingCount }}</span>
                <span v-if="(exam.readyToReleaseCount || 0) > 0" class="count-chip chip-purple">待发布 {{ exam.readyToReleaseCount }}</span>
              </div>
            </div>
            <div class="todo-side">
              <el-tag :class="statusTagClass(workbenchMeta(exam).tone)" effect="plain" size="small">
                {{ workbenchMeta(exam).label }}
              </el-tag>
              <div class="todo-actions">
                <el-button
                  v-if="(exam.pendingManualCount || 0) + (exam.gradingCount || 0) > 0"
                  link
                  type="primary"
                  @click="$router.push({ name: 'grading-records', params: { examId: exam.examId }, query: { gradingStatus: 'PENDING_MANUAL' } })"
                >
                  去阅卷
                </el-button>
                <el-button
                  v-if="(exam.readyToReleaseCount || 0) > 0 || (exam.completedCount || 0) > 0"
                  link
                  type="primary"
                  @click="$router.push({ name: 'grading-publish', params: { examId: exam.examId } })"
                >
                  发布成绩
                </el-button>
              </div>
            </div>
          </div>
        </div>

        <el-empty v-else :image-size="76" description="当前没有待处理的阅卷任务">
          <div class="empty-hint">含简答、多媒体或编程题的考试交卷后，会在这里提醒您阅卷。</div>
        </el-empty>
      </el-card>
    </div>

    <el-card class="panel-card quick-panel" shadow="never">
      <template #header>
        <div class="panel-header">
          <div>
            <div class="panel-title">快捷入口</div>
            <div class="panel-subtitle">常用教学管理操作</div>
          </div>
        </div>
      </template>
      <div class="quick-grid">
        <RouterLink v-for="action in quickActions" :key="action.to + action.title" :to="action.to" class="quick-item">
          <div class="quick-top">
            <span class="quick-title">{{ action.title }}</span>
            <span class="quick-tag">{{ action.tag }}</span>
          </div>
          <span class="quick-desc">{{ action.desc }}</span>
        </RouterLink>
      </div>
    </el-card>

    <div v-if="lastLoadedAt" class="dashboard-footnote">
      数据来自真实教学接口 · 最近刷新 {{ lastLoadedAt }}
    </div>
  </div>
</template>

<style scoped>
.dashboard-page {
  min-width: 0;
}

.dashboard-hero {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 18px;
  margin-bottom: 18px;
}

.hero-eyebrow {
  margin: 0 0 6px;
  color: #667085;
  font-size: 13px;
}

.hero-copy h1 {
  margin: 0;
  color: #0f172a;
  font-size: 28px;
  line-height: 1.25;
}

.hero-subtitle {
  margin: 8px 0 0;
  color: #475467;
  font-size: 14px;
}

.hero-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 12px;
}

.system-status {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 7px 12px;
  border: 1px solid rgba(31, 111, 235, 0.12);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.72);
  color: #475467;
  font-size: 12px;
  white-space: nowrap;
}

.status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #98a2b3;
}

.status-dot.ok {
  background: #12b76a;
  box-shadow: 0 0 0 3px rgba(18, 183, 106, 0.16);
}

.status-dot.bad {
  background: #f04438;
}

.status-dot.checking {
  background: #f79009;
}

.status-divider {
  color: #d0d5dd;
}

.dashboard-alert {
  margin-bottom: 16px;
}

.retry-button {
  margin-top: 8px;
}

.metric-grid {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 18px;
}

.metric-card {
  display: block;
  min-width: 0;
  padding: 14px 15px 15px;
  border: 1px solid rgba(31, 111, 235, 0.12);
  border-radius: 16px;
  background: linear-gradient(180deg, #ffffff 0%, #f8fbff 100%);
  box-shadow: 0 10px 24px rgba(15, 23, 42, 0.05);
  color: inherit;
  text-decoration: none;
  transition: transform 0.16s ease, box-shadow 0.16s ease, border-color 0.16s ease;
}

.metric-card:hover {
  transform: translateY(-2px);
  border-color: rgba(31, 111, 235, 0.34);
  box-shadow: 0 14px 28px rgba(31, 111, 235, 0.12);
}

.metric-head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.metric-monogram {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 800;
}

.tone-blue { color: #1d4ed8; background: #eff6ff; }
.tone-cyan { color: #0e7490; background: #ecfeff; }
.tone-purple { color: #6d28d9; background: #f5f3ff; }
.tone-green { color: #047857; background: #ecfdf5; }
.tone-orange { color: #b45309; background: #fff7ed; }
.tone-rose { color: #be123c; background: #fff1f2; }

.metric-label {
  color: #475467;
  font-size: 13px;
  font-weight: 600;
}

.metric-value {
  margin-top: 10px;
  color: #0f172a;
  font-size: 30px;
  font-weight: 800;
  line-height: 1.1;
}

.metric-suffix {
  margin-left: 4px;
  color: #667085;
  font-size: 13px;
  font-weight: 500;
}

.metric-hint {
  margin-top: 8px;
  color: #98a2b3;
  font-size: 11px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.dashboard-columns {
  display: grid;
  grid-template-columns: minmax(0, 1.55fr) minmax(0, 1fr);
  gap: 18px;
  margin-bottom: 18px;
}

.panel-card {
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--surface);
  box-shadow: 0 12px 30px rgba(15, 23, 42, 0.05);
}

.panel-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.panel-title {
  color: #0f172a;
  font-size: 16px;
  font-weight: 700;
}

.panel-subtitle {
  margin-top: 4px;
  color: #98a2b3;
  font-size: 12px;
}

.panel-link {
  color: #1f6feb;
  font-size: 13px;
  font-weight: 600;
  text-decoration: none;
  white-space: nowrap;
}

.row-title {
  color: #0f172a;
  font-weight: 700;
  overflow-wrap: anywhere;
}

.row-muted {
  margin-top: 2px;
  color: #98a2b3;
  font-size: 12px;
  line-height: 1.5;
}

.row-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
}

.row-link {
  color: #1f6feb;
  font-size: 13px;
  font-weight: 600;
  text-decoration: none;
}

.dashboard-table {
  width: 100%;
}

.todo-loading {
  height: 180px;
}

.todo-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.todo-item {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 12px;
  border: 1px solid rgba(31, 111, 235, 0.1);
  border-radius: 12px;
  background: #fbfdff;
}

.todo-main {
  min-width: 0;
}

.todo-title {
  color: #0f172a;
  font-size: 14px;
  font-weight: 700;
  overflow-wrap: anywhere;
}

.todo-counts {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}

.count-chip {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
}

.chip-orange { color: #b45309; background: #fff7ed; }
.chip-blue { color: #1d4ed8; background: #eff6ff; }
.chip-purple { color: #6d28d9; background: #f5f3ff; }

.todo-side {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;
  flex-shrink: 0;
}

.todo-actions {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0;
}

.empty-hint {
  max-width: 260px;
  color: #98a2b3;
  font-size: 12px;
  line-height: 1.6;
}

.quick-panel {
  margin-bottom: 12px;
}

.quick-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.quick-item {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 13px 14px;
  border: 1px solid rgba(31, 111, 235, 0.1);
  border-radius: 12px;
  background: #fbfdff;
  text-decoration: none;
  transition: border-color 0.16s ease, background 0.16s ease;
}

.quick-item:hover {
  border-color: rgba(31, 111, 235, 0.34);
  background: #f3f8ff;
}

.quick-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.quick-title {
  color: #0f172a;
  font-size: 14px;
  font-weight: 700;
}

.quick-tag {
  color: #667085;
  font-size: 11px;
}

.quick-desc {
  color: #667085;
  font-size: 12px;
  line-height: 1.5;
}

.dashboard-footnote {
  color: #98a2b3;
  font-size: 12px;
  text-align: right;
}

@media (max-width: 1180px) {
  .metric-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .dashboard-columns {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 760px) {
  .dashboard-hero {
    align-items: flex-start;
    flex-direction: column;
  }

  .hero-actions {
    justify-content: flex-start;
  }

  .metric-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .quick-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 480px) {
  .metric-grid {
    grid-template-columns: 1fr;
  }

  .todo-item {
    flex-direction: column;
  }

  .todo-side {
    align-items: flex-start;
  }

  .todo-actions {
    align-items: flex-start;
  }
}
</style>
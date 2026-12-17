import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import ElementPlus from 'element-plus'
import DashboardView from '../DashboardView.vue'
import * as subjectApi from '../../api/subjects'
import * as questionApi from '../../api/questions'
import * as paperApi from '../../api/papers'
import * as examApi from '../../api/exams'
import * as gradeApi from '../../api/grades'

const checkHealthMock = vi.fn()
const appStoreMock = {
  loading: false,
  backend: { status: 'UP' },
  database: { status: 'UP' },
  error: '',
  checkHealth: checkHealthMock
}

vi.mock('../../stores/app', () => ({
  useAppStore: () => appStoreMock
}))

vi.mock('../../stores/auth', () => ({
  useAuthStore: () => ({
    user: { realName: '张老师', username: 'teacher01', role: 'TEACHER' }
  })
}))

vi.mock('../../api/subjects', () => ({ listSubjects: vi.fn() }))
vi.mock('../../api/questions', () => ({ listQuestions: vi.fn() }))
vi.mock('../../api/papers', () => ({ listPapers: vi.fn() }))
vi.mock('../../api/exams', () => ({ listExams: vi.fn() }))
vi.mock('../../api/grades', () => ({ listGradingExams: vi.fn() }))

const mounted = []

const recentExams = [
  {
    id: 1,
    title: '2026 秋季期末考试（演示）',
    subjectName: 'Vue 与微信小程序开发',
    paperTitle: 'Vue 与小程序期末考试卷（演示）',
    status: 'PUBLISHED',
    startTime: '2026-12-16T09:00:00',
    endTime: '2027-01-16T09:00:00',
    manualQuestionCount: 0
  },
  {
    id: 8,
    title: '软件工程综合测验',
    subjectName: '软件工程基础',
    paperTitle: '软件工程综合测验卷',
    status: 'DRAFT',
    startTime: '2026-12-18T09:00:00',
    endTime: '2026-12-25T09:00:00',
    manualQuestionCount: 2
  }
]

const gradingExams = [
  {
    examId: 8,
    examTitle: '软件工程综合测验',
    subjectName: '软件工程基础',
    status: 'PUBLISHED',
    endTime: '2026-12-25T09:00:00',
    manualQuestionCount: 2,
    manualTotalScore: 40,
    recordCount: 4,
    submittedCount: 4,
    pendingManualCount: 2,
    gradingCount: 1,
    completedCount: 1,
    readyToReleaseCount: 0,
    publishedCount: 0,
    unreleasedCount: 4
  },
  {
    examId: 9,
    examTitle: '数据库原理期中测验',
    subjectName: '数据库原理与应用',
    status: 'PUBLISHED',
    endTime: '2026-12-20T09:00:00',
    manualQuestionCount: 2,
    manualTotalScore: 40,
    recordCount: 3,
    submittedCount: 3,
    pendingManualCount: 0,
    gradingCount: 0,
    completedCount: 3,
    readyToReleaseCount: 2,
    publishedCount: 1,
    unreleasedCount: 2
  }
]

async function settle() {
  await flushPromises()
  await nextTick()
  await new Promise((resolve) => setTimeout(resolve, 0))
  await nextTick()
  await flushPromises()
}

function stubApiDefaults() {
  subjectApi.listSubjects.mockResolvedValue({ data: { total: 4, records: [] } })
  questionApi.listQuestions.mockResolvedValue({ data: { total: 26, records: [] } })
  paperApi.listPapers.mockResolvedValue({ data: { total: 3, records: [] } })
  examApi.listExams.mockResolvedValue({ data: { total: 6, records: recentExams } })
  gradeApi.listGradingExams.mockResolvedValue({ data: gradingExams })
  checkHealthMock.mockResolvedValue()
}

async function mountView() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'dashboard', component: DashboardView },
      { path: '/subjects', name: 'subjects', component: { template: '<div>subjects</div>' } },
      { path: '/questions', name: 'questions', component: { template: '<div>questions</div>' } },
      { path: '/papers', name: 'papers', component: { template: '<div>papers</div>' } },
      { path: '/exams', name: 'exams', component: { template: '<div>exams</div>' } },
      { path: '/grading', name: 'grading-workbench', component: { template: '<div>grading</div>' } },
      { path: '/grading/exams/:examId/records', name: 'grading-records', component: { template: '<div>records</div>' } },
      { path: '/grading/exams/:examId/publish', name: 'grading-publish', component: { template: '<div>publish</div>' } },
      { path: '/grades', name: 'grades', component: { template: '<div>grades</div>' } }
    ]
  })
  await router.push('/')
  await router.isReady()
  const wrapper = mount(DashboardView, {
    global: { plugins: [ElementPlus, router] },
    attachTo: document.body
  })
  mounted.push(wrapper)
  await settle()
  return { wrapper, router }
}

describe('DashboardView 教师工作台', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    stubApiDefaults()
  })

  afterEach(() => {
    while (mounted.length) {
      mounted.pop().unmount()
    }
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('通过真实业务接口加载课程、题库、试卷、考试与阅卷汇总，不再展示 Stage 0 占位页', async () => {
    const { wrapper } = await mountView()

    expect(subjectApi.listSubjects).toHaveBeenCalledWith({ page: 1, size: 1 })
    expect(questionApi.listQuestions).toHaveBeenCalledWith({ page: 1, size: 1 })
    expect(paperApi.listPapers).toHaveBeenCalledWith({ page: 1, size: 1 })
    expect(examApi.listExams).toHaveBeenCalledWith({ page: 1, size: 5 })
    expect(gradeApi.listGradingExams).toHaveBeenCalledTimes(1)
    expect(checkHealthMock).toHaveBeenCalledTimes(1)

    const text = wrapper.text()
    expect(text).toContain('教学工作台')
    expect(text).toContain('张老师，欢迎回来')
    expect(text).not.toContain('Stage 0')
    expect(text).not.toContain('localhost')
    expect(wrapper.find('[data-testid="metric-subjects"]').text()).toContain('4')
    expect(wrapper.find('[data-testid="metric-questions"]').text()).toContain('26')
    expect(wrapper.find('[data-testid="metric-papers"]').text()).toContain('3')
    expect(wrapper.find('[data-testid="metric-exams"]').text()).toContain('6')
    expect(wrapper.find('[data-testid="metric-pending"]').text()).toContain('2')
    expect(wrapper.find('[data-testid="metric-ready"]').text()).toContain('2')
    expect(wrapper.find('[data-testid="dashboard-system-status"]').text()).toContain('服务运行正常')
    expect(wrapper.find('[data-testid="dashboard-system-status"]').text()).toContain('数据库已连接')

    const recentRows = wrapper.findAll('[data-testid="dashboard-recent-exams"] .el-table__body-wrapper tbody tr')
    expect(recentRows).toHaveLength(2)
    expect(recentRows[0].text()).toContain('2026 秋季期末考试（演示）')
    expect(recentRows[0].text()).toContain('已发布')
    expect(recentRows[1].text()).toContain('草稿')

    const todos = wrapper.find('[data-testid="dashboard-grading-todos"]')
    expect(todos.exists()).toBe(true)
    expect(todos.text()).toContain('软件工程综合测验')
    expect(todos.text()).toContain('待阅卷 2')
    expect(todos.text()).toContain('阅卷中 1')
    expect(todos.text()).toContain('数据库原理期中测验')
    expect(todos.text()).toContain('待发布 2')
  })

  it('部分接口失败时保留其余真实数据并提示刷新重试', async () => {
    gradeApi.listGradingExams.mockRejectedValue(new Error('阅卷接口暂时不可用'))
    const { wrapper } = await mountView()

    expect(wrapper.find('[data-testid="dashboard-error"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="dashboard-partial-warning"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="metric-subjects"]').text()).toContain('4')
    expect(wrapper.find('[data-testid="metric-pending"]').text()).toContain('0')
    expect(wrapper.text()).toContain('当前没有待处理的阅卷任务')
  })

  it('核心接口全部失败时展示错误状态和重试入口', async () => {
    subjectApi.listSubjects.mockRejectedValue(new Error('网络异常'))
    questionApi.listQuestions.mockRejectedValue(new Error('网络异常'))
    paperApi.listPapers.mockRejectedValue(new Error('网络异常'))
    examApi.listExams.mockRejectedValue(new Error('网络异常'))
    const { wrapper } = await mountView()

    expect(wrapper.find('[data-testid="dashboard-error"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('工作台数据加载失败')
    expect(wrapper.find('[data-testid="dashboard-error"] button').text()).toContain('重试')
  })
})
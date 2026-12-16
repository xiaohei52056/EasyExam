import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import ElementPlus from 'element-plus'
import GradesView from '../GradesView.vue'
import * as examApi from '../../api/exams'
import * as gradeApi from '../../api/grades'

vi.mock('../../api/exams', () => ({
  listExams: vi.fn(),
  getExam: vi.fn()
}))

vi.mock('../../api/grades', () => ({
  listExamRecords: vi.fn(),
  getExamRecord: vi.fn(),
  exportExamRecords: vi.fn(),
  getExamStatistics: vi.fn()
}))

vi.mock('../../components/GradeStatisticsPanel.vue', () => ({
  default: {
    name: 'GradeStatisticsPanel',
    props: ['examId'],
    template: '<div data-testid="grade-statistics-stub">统计面板 {{ examId }}</div>'
  }
}))

const mounted = []

const exam = {
  id: 10,
  title: 'Vue 与微信小程序期末测试',
  paperTitle: '期末试卷 A',
  subjectId: 1,
  status: 'PUBLISHED'
}

const records = [
  {
    recordId: 301,
    examId: 10,
    examTitle: exam.title,
    studentId: 1,
    studentName: '待发布同学',
    studentUsername: 'ready_student',
    status: 'SUBMITTED',
    startTime: '2026-12-17T00:10:00',
    submitTime: '2026-12-17T00:30:00',
    objectiveScore: 30,
    subjectiveScore: 12,
    totalScore: 42,
    correctCount: 3,
    wrongCount: 0,
    unansweredCount: 2,
    questionCount: 5,
    gradingStatus: 'COMPLETED',
    releaseStatus: 'READY'
  },
  {
    recordId: 302,
    examId: 10,
    examTitle: exam.title,
    studentId: 2,
    studentName: '已发布同学',
    studentUsername: 'published_student',
    status: 'SUBMITTED',
    startTime: '2026-12-17T00:11:00',
    submitTime: '2026-12-17T00:31:00',
    objectiveScore: 30,
    subjectiveScore: 10,
    totalScore: 40,
    correctCount: 3,
    wrongCount: 0,
    unansweredCount: 2,
    questionCount: 5,
    gradingStatus: 'COMPLETED',
    releaseStatus: 'PUBLISHED'
  },
  {
    recordId: 303,
    examId: 10,
    examTitle: exam.title,
    studentId: 3,
    studentName: '旧成绩同学',
    studentUsername: 'legacy_student',
    status: 'SUBMITTED',
    startTime: '2026-12-17T00:12:00',
    submitTime: '2026-12-17T00:32:00',
    objectiveScore: 50,
    totalScore: 50,
    correctCount: 4,
    wrongCount: 0,
    unansweredCount: 0,
    questionCount: 4
  }
]

const sevenTypeDetail = {
  recordId: 301,
  examId: 10,
  examTitle: exam.title,
  paperId: 7,
  paperTotalScore: 100,
  studentId: 1,
  studentName: '待发布同学',
  studentUsername: 'ready_student',
  status: 'SUBMITTED',
  startTime: '2026-12-17T00:10:00',
  deadline: '2026-12-17T01:10:00',
  submitTime: '2026-12-17T00:30:00',
  objectiveScore: 30,
  subjectiveScore: 12,
  totalScore: 42,
  correctCount: 3,
  wrongCount: 0,
  unansweredCount: 0,
  questionCount: 7,
  gradingStatus: 'COMPLETED',
  releaseStatus: 'READY',
  manualQuestionCount: 3,
  pendingManualCount: 0,
  questions: [
    { questionId: 1, type: 'SINGLE', content: '单选题目', studentAnswer: 'A', correctAnswer: 'A', isCorrect: true, score: 5, questionScore: 5, analysis: '单选解析' },
    { questionId: 2, type: 'MULTIPLE', content: '多选题目', studentAnswer: 'A,B', correctAnswer: 'A,B', isCorrect: true, score: 5, questionScore: 5 },
    { questionId: 3, type: 'JUDGE', content: '判断题目', studentAnswer: 'T', correctAnswer: 'T', isCorrect: true, score: 5, questionScore: 5 },
    { questionId: 4, type: 'FILL', content: '填空题目', studentAnswer: 'reactive', correctAnswer: 'reactive', isCorrect: true, score: 5, questionScore: 5, answerJson: { blanks: [{ no: 1, value: 'reactive' }] } },
    { questionId: 5, type: 'SHORT', content: '简答题目', studentAnswer: '简答内容', answerText: '简答原始作答', isCorrect: null, score: 4, questionScore: 10, gradingStatus: 'GRADED_MANUAL', graderComment: '要点完整' },
    { questionId: 6, type: 'MEDIA', content: '多媒体题目', answerText: '媒体说明', isCorrect: null, score: 4, questionScore: 10, gradingStatus: 'GRADED_MANUAL', attachments: [{ fileKey: 'k', originalName: '截图.png' }] },
    { questionId: 7, type: 'CODE', content: '编程题目', answerText: 'function solve(){ return 1 }', isCorrect: null, score: 4, questionScore: 10, gradingStatus: 'GRADED_MANUAL', graderComment: '通过' }
  ]
}

async function settle() {
  await flushPromises()
  await nextTick()
  await new Promise((resolve) => setTimeout(resolve, 0))
  await nextTick()
  await flushPromises()
}

async function mountView() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/grades', name: 'grades', component: GradesView },
      { path: '/grading', name: 'grading-workbench', component: { template: '<div>workbench</div>' } },
      { path: '/grading/records/:recordId', name: 'grading-detail', component: { template: '<div>detail</div>' } }
    ]
  })
  await router.push('/grades')
  await router.isReady()
  const wrapper = mount(GradesView, {
    global: { plugins: [ElementPlus, router] },
    attachTo: document.body
  })
  mounted.push(wrapper)
  await settle()
  return { wrapper, router }
}

function tableRows(wrapper) {
  return wrapper.findAll('.el-table__body-wrapper tbody tr')
}

describe('GradesView 成绩管理阅卷/发布联动', () => {
  beforeEach(() => {
    examApi.listExams.mockReset()
    examApi.getExam.mockReset()
    gradeApi.listExamRecords.mockReset()
    gradeApi.getExamRecord.mockReset()
    gradeApi.exportExamRecords.mockReset()
    gradeApi.getExamStatistics.mockReset()
    examApi.listExams.mockResolvedValue({ data: { records: [exam], total: 1 } })
    gradeApi.listExamRecords.mockResolvedValue({ data: { records, total: 3 } })
  })

  afterEach(() => {
    while (mounted.length) {
      mounted.pop().unmount()
    }
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('成绩列表未发布总分保持空值、旧成绩兼容并展示阅卷/发布状态列', async () => {
    const { wrapper } = await mountView()
    expect(gradeApi.listExamRecords).toHaveBeenCalledWith(10, { page: 1, size: 10, sortBy: 'submitTime', order: 'desc' })
    const rows = tableRows(wrapper)
    expect(rows).toHaveLength(3)
    expect(rows[0].text()).toContain('待发布')
    expect(rows[0].text()).toContain('—')
    expect(rows[0].text()).toContain('未发布')
    expect(rows[0].text()).not.toContain('42')
    expect(rows[1].text()).toContain('已发布')
    expect(rows[1].text()).toContain('40')
    expect(rows[2].text()).toContain('50')
    expect(wrapper.find('[data-testid="grades-grading-filter"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="grades-release-filter"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="grade-statistics-stub"]').text()).toContain('10')
  })

  it('成绩详情展示七题型标签、READY 提示与只读逐题明细，并可跳转逐题阅卷页', async () => {
    gradeApi.getExamRecord.mockResolvedValue({ data: sevenTypeDetail })
    const { wrapper, router } = await mountView()
    await tableRows(wrapper)[0].findAll('button').find((button) => button.text() === '详情').trigger('click')
    await settle()
    expect(gradeApi.getExamRecord).toHaveBeenCalledWith(10, 301)
    const dialog = document.querySelector('[data-testid="grades-detail-dialog"]')
    expect(dialog).toBeTruthy()
    const text = dialog.textContent
    expect(text).toContain('后端已确认阅卷完成（READY），成绩尚未发布')
    expect(text).toContain('最终总分 / 试卷满分')
    expect(text).toContain('42 / 100')
    for (const label of ['单选题', '多选题', '判断题', '填空题', '简答题', '多媒体题', '编程题']) {
      expect(text).toContain(label)
    }
    expect(text).toContain('要点完整')
    expect(text).not.toContain('未阅')
    const questionRows = dialog.querySelectorAll('[data-testid="grades-detail-questions"] tbody tr')
    expect(questionRows.length).toBeGreaterThanOrEqual(7)
    const mediaExpand = questionRows[5].querySelector('.el-table__expand-icon')
    expect(mediaExpand).toBeTruthy()
    mediaExpand.click()
    await settle()
    const expandedText = dialog.textContent
    expect(expandedText).toContain('截图.png')
    expect(expandedText).toContain('媒体说明')
    expect(dialog.querySelector('input[type="number"]')).toBeNull()
    const detailBtn = dialog.querySelectorAll('button')
    const toDetail = Array.from(detailBtn).find((button) => button.textContent.includes('进入逐题阅卷页'))
    toDetail.click()
    await settle()
    expect(router.currentRoute.value.name).toBe('grading-detail')
    expect(router.currentRoute.value.params.recordId).toBe('301')
  })

  it('CSV 导出调用真实导出接口且不携带阅卷/发布状态筛选参数', async () => {
    const originalCreate = URL.createObjectURL
    const originalRevoke = URL.revokeObjectURL
    URL.createObjectURL = vi.fn(() => 'blob:csv-mock')
    URL.revokeObjectURL = vi.fn()
    gradeApi.exportExamRecords.mockResolvedValue({
      data: new Blob(['学生,总分\n'], { type: 'text/csv;charset=utf-8' }),
      headers: { 'content-disposition': "attachment; filename*=UTF-8''grades.csv" }
    })
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    try {
      const { wrapper } = await mountView()
      await wrapper.find('[data-testid="grades-export-btn"]').trigger('click')
      await settle()
      expect(gradeApi.exportExamRecords).toHaveBeenCalledWith(10, { sortBy: 'submitTime', order: 'desc' })
      expect(clickSpy).toHaveBeenCalled()
    } finally {
      URL.createObjectURL = originalCreate
      URL.revokeObjectURL = originalRevoke
    }
  })
})
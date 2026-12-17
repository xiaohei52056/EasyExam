import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import ElementPlus from 'element-plus'
import GradingDetailView from '../GradingDetailView.vue'
import * as gradeApi from '../../api/grades'

vi.mock('../../api/grades', () => ({
  getExamRecord: vi.fn(),
  gradeAnswer: vi.fn(),
  getGradingAttachment: vi.fn()
}))

const mounted = []
const originalClipboard = navigator.clipboard
const originalCreate = URL.createObjectURL
const originalRevoke = URL.revokeObjectURL

function makeQuestions(overrides = {}) {
  const base = [
    {
      questionId: 1,
      type: 'SHORT',
      content: '请简述 Vue 3 响应式系统的基本原理。',
      options: null,
      studentAnswer: '通过 Proxy 拦截读写并收集依赖。',
      isCorrect: null,
      score: null,
      questionScore: 10,
      sortOrder: 1,
      analysis: '',
      gradingMode: 'MANUAL',
      answerText: '通过 Proxy 拦截读写，并在 effect 中收集依赖。',
      answerJson: null,
      attachments: [],
      gradingStatus: 'PENDING_MANUAL',
      gradedBy: null,
      gradedAt: null,
      graderComment: null,
      answerConfig: {
        rubric: 'Proxy 拦截（4分）；依赖收集（4分）；触发更新（2分）',
        referenceAnswer: '参考答案：reactive 使用 Proxy，effect 负责依赖追踪。'
      },
      answered: true
    },
    {
      questionId: 2,
      type: 'MEDIA',
      content: '请上传一段演示视频并说明设计思路。',
      options: null,
      studentAnswer: '演示视频与说明',
      isCorrect: null,
      score: null,
      questionScore: 10,
      sortOrder: 2,
      analysis: '',
      gradingMode: 'MANUAL',
      answerText: '视频展示了登录与答题流程。',
      answerJson: null,
      attachments: [
        { fileKey: 'fixture-image-key', kind: 'IMAGE', originalName: '界面截图.png', contentType: 'image/png', sizeBytes: 2048 }
      ],
      gradingStatus: 'PENDING_MANUAL',
      gradedBy: null,
      gradedAt: null,
      graderComment: null,
      answerConfig: {
        instruction: '上传一张界面截图并配文字说明',
        rubric: '画面清晰（5分）；说明完整（5分）',
        referenceAnswer: '参考：覆盖登录、答题与交卷流程。'
      },
      answered: true
    },
    {
      questionId: 3,
      type: 'CODE',
      content: '编写函数返回数组中的最大值。',
      options: null,
      studentAnswer: 'JS 代码',
      isCorrect: null,
      score: null,
      questionScore: 10,
      sortOrder: 3,
      analysis: '',
      gradingMode: 'MANUAL',
      answerText: "function max(arr) {\n  return Math.max(...arr)\n}\n// <script>alert('xss')</script>",
      answerJson: { language: 'JAVASCRIPT' },
      attachments: [],
      gradingStatus: 'PENDING_MANUAL',
      gradedBy: null,
      gradedAt: null,
      graderComment: null,
      answerConfig: {
        languages: ['JAVASCRIPT', 'PYTHON'],
        rubric: '边界处理（3分）；复杂度（3分）；可读性（4分）',
        referenceAnswer: '参考实现：一次遍历维护最大值',
        ioExamples: [{ input: '[1,3,2]', output: '3', explanation: '最大值是 3' }]
      },
      answered: true
    },
    {
      questionId: 4,
      type: 'SINGLE',
      content: 'Vue 3 中用于创建响应式对象的 API 是？',
      options: [{ key: 'A', text: 'reactive' }, { key: 'B', text: 'require' }],
      studentAnswer: 'B',
      correctAnswer: 'A',
      isCorrect: false,
      score: 0,
      questionScore: 5,
      sortOrder: 4,
      analysis: 'reactive 用于创建响应式对象。',
      gradingMode: 'AUTO',
      answerText: null,
      answerJson: null,
      attachments: [],
      gradingStatus: 'GRADED_AUTO',
      gradedBy: null,
      gradedAt: null,
      graderComment: null,
      answerConfig: null,
      answered: true
    },
    {
      questionId: 5,
      type: 'FILL',
      content: 'Vue 3 通过 ______ 创建响应式对象。',
      options: null,
      studentAnswer: 'reactive',
      correctAnswer: 'reactive',
      isCorrect: true,
      score: 5,
      questionScore: 5,
      sortOrder: 5,
      analysis: '填空题解析',
      gradingMode: 'AUTO',
      answerText: null,
      answerJson: { blanks: [{ no: 1, value: 'reactive' }] },
      attachments: [],
      gradingStatus: 'GRADED_AUTO',
      gradedBy: null,
      gradedAt: null,
      graderComment: null,
      answerConfig: { version: 1, blanks: [{ no: 1, acceptAnswers: ['reactive'] }] },
      answered: true
    }
  ]
  return base.map((question) => ({
    ...question,
    ...(overrides[question.questionId] || {})
  }))
}

function makeDetail(overrides = {}, questionOverrides = {}) {
  const questions = makeQuestions(questionOverrides)
  return {
    recordId: 101,
    examId: 10,
    examTitle: 'Vue 与微信小程序期末测试',
    paperId: 7,
    paperTotalScore: 40,
    studentId: 5,
    studentName: '演示学生',
    studentUsername: 'demo_student',
    status: 'SUBMITTED',
    startTime: '2026-12-17T00:10:00',
    deadline: '2026-12-17T01:10:00',
    submitTime: '2026-12-17T00:40:00',
    objectiveScore: 5,
    totalScore: 5,
    correctCount: 1,
    wrongCount: 1,
    unansweredCount: 0,
    questionCount: 5,
    questions,
    subjectiveScore: 0,
    gradingStatus: 'PENDING_MANUAL',
    releaseStatus: 'NOT_READY',
    releasedAt: null,
    releasedBy: null,
    pendingManualCount: 3,
    manualQuestionCount: 3,
    manualTotalScore: 30,
    ...overrides
  }
}

async function settle() {
  await flushPromises()
  await nextTick()
  await new Promise((resolve) => setTimeout(resolve, 0))
  await nextTick()
  await flushPromises()
}

async function mountView(recordId = 101, examId = 10) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/grading', name: 'grading-workbench', component: { template: '<div>workbench</div>' } },
      { path: '/grading/exams/:examId/records', name: 'grading-records', component: { template: '<div>records</div>' } },
      { path: '/grading/exams/:examId/publish', name: 'grading-publish', component: { template: '<div>publish</div>' } },
      { path: '/grading/records/:recordId', name: 'grading-detail', component: GradingDetailView }
    ]
  })
  await router.push(`/grading/records/${recordId}?examId=${examId}`)
  await router.isReady()
  const wrapper = mount(GradingDetailView, {
    global: { plugins: [ElementPlus, router] },
    attachTo: document.body
  })
  mounted.push(wrapper)
  await settle()
  return { wrapper, router }
}

function inputByTestId(wrapper, testId) {
  const host = wrapper.find(`[data-testid="${testId}"]`)
  if (!host.exists()) {
    throw new Error(`testid ${testId} not found`)
  }
  if (host.element.matches('input, textarea')) {
    return host
  }
  const nested = host.find('input, textarea')
  return nested.exists() ? nested : host
}

describe('GradingDetailView 逐题阅卷', () => {
  beforeEach(() => {
    gradeApi.getExamRecord.mockReset()
    gradeApi.gradeAnswer.mockReset()
    gradeApi.getGradingAttachment.mockReset()
    gradeApi.getGradingAttachment.mockResolvedValue({ data: new Blob(['img'], { type: 'image/png' }) })
    URL.createObjectURL = vi.fn(() => 'blob:detail-mock')
    URL.revokeObjectURL = vi.fn()
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
      configurable: true
    })
  })

  afterEach(() => {
    while (mounted.length) {
      mounted.pop().unmount()
    }
    if (originalClipboard) {
      Object.defineProperty(navigator, 'clipboard', { value: originalClipboard, configurable: true })
    }
    URL.createObjectURL = originalCreate
    URL.revokeObjectURL = originalRevoke
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('加载真实答卷、展示未评分空值语义，且人工阅卷导航只展示人工题，支持 MEDIA 附件与 CODE 只读复制', async () => {
    gradeApi.getExamRecord.mockResolvedValue({ data: makeDetail() })
    const { wrapper } = await mountView()
    expect(gradeApi.getExamRecord).toHaveBeenCalledWith(10, 101)
    expect(wrapper.find('[data-testid="detail-header"]').text()).toContain('演示学生')
    expect(wrapper.find('[data-testid="detail-header"]').text()).toContain('demo_student')
    expect(wrapper.find('[data-testid="detail-objective-score"]').text()).toBe('5')
    expect(wrapper.find('[data-testid="detail-manual-score"]').text()).toBe('—')
    expect(wrapper.find('[data-testid="detail-total-score"]').text()).toContain('—')
    expect(wrapper.find('[data-testid="detail-progress-text"]').text()).toBe('0 / 3')
    expect(wrapper.find('[data-testid="ready-badge"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="ready-banner"]').exists()).toBe(false)

    const navButtons = wrapper.findAll('[data-testid^="nav-question-"]')
    expect(navButtons).toHaveLength(3)
    expect(wrapper.find('[data-testid="manual-nav-count"]').text()).toBe('共 3 题')
    expect(wrapper.find('.nav-head').text()).toContain('人工阅卷导航')
    expect(wrapper.find('[data-testid="nav-question-1"]').text()).toContain('1')
    expect(wrapper.find('[data-testid="nav-question-2"]').text()).toContain('2')
    expect(wrapper.find('[data-testid="nav-question-3"]').text()).toContain('3')
    expect(wrapper.find('[data-testid="nav-question-4"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="nav-question-5"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="question-card"]').text()).toContain('Proxy 拦截')
    expect(wrapper.find('[data-testid="short-answer"]').text()).toContain('Proxy 拦截读写')
    expect(inputByTestId(wrapper, 'score-input').element.value).toBe('')
    expect(wrapper.find('[data-testid="current-saved-score"]').text()).toBe('未评分')

    await wrapper.find('[data-testid="nav-question-2"]').trigger('click')
    await settle()
    expect(wrapper.find('[data-testid="media-instruction"]').text()).toContain('上传一张界面截图')
    expect(wrapper.find('[data-testid="media-rubric"]').text()).toContain('画面清晰')
    expect(gradeApi.getGradingAttachment).toHaveBeenCalledWith('fixture-image-key')
    expect(wrapper.find('[data-testid="attachment-image"]').exists()).toBe(true)

    await wrapper.find('[data-testid="nav-question-3"]').trigger('click')
    await settle()
    const codeBlock = wrapper.find('[data-testid="code-block"]')
    expect(codeBlock.text()).toContain("Math.max(...arr)")
    expect(codeBlock.text()).toContain("<script>alert('xss')</script>")
    expect(codeBlock.find('script').exists()).toBe(false)
    expect(wrapper.find('[data-testid="code-language"]').text()).toContain('JavaScript')
    await wrapper.find('[data-testid="copy-code-btn"]').trigger('click')
    await settle()
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(expect.stringContaining('Math.max(...arr)'))
    expect(wrapper.find('[data-testid="copy-feedback"]').text()).toBe('代码已复制')
  })

  it('当答卷全部是自动阅卷题时，人工阅卷导航为空而不是展示自动题', async () => {
    const allAuto = makeDetail()
    allAuto.questions = allAuto.questions.filter((item) => ['SINGLE', 'MULTIPLE', 'JUDGE', 'FILL'].includes(item.type))
    gradeApi.getExamRecord.mockResolvedValue({ data: allAuto })
    const { wrapper } = await mountView()
    expect(wrapper.findAll('[data-testid^="nav-question-"]')).toHaveLength(0)
    expect(wrapper.find('[data-testid="manual-nav-count"]').text()).toBe('共 0 题')
    expect(wrapper.find('[data-testid="manual-nav-empty"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="question-card"]').exists()).toBe(false)
  })

  it('评分成功以后端返回为准刷新状态；评分失败保留输入并展示错误', async () => {
    gradeApi.getExamRecord.mockResolvedValue({ data: makeDetail() })
    const { wrapper } = await mountView()

    await wrapper.find('[data-testid="save-grade-btn"]').trigger('click')
    await settle()
    expect(wrapper.find('[data-testid="save-error"]').text()).toContain('请输入得分')
    expect(gradeApi.gradeAnswer).not.toHaveBeenCalled()

    await inputByTestId(wrapper, 'score-input').setValue('11')
    await wrapper.find('[data-testid="save-grade-btn"]').trigger('click')
    await settle()
    expect(wrapper.find('[data-testid="save-error"]').text()).toContain('得分不能超过本题满分 10 分')
    expect(gradeApi.gradeAnswer).not.toHaveBeenCalled()

    const updated = makeDetail(
      {
        gradingStatus: 'GRADING',
        pendingManualCount: 2,
        subjectiveScore: 8.5,
        totalScore: 13.5
      },
      {
        1: {
          gradingStatus: 'GRADED_MANUAL',
          score: 8.5,
          graderComment: '要点完整',
          gradedAt: '2026-12-17T01:00:00'
        }
      }
    )
    gradeApi.gradeAnswer.mockResolvedValueOnce({ data: updated })
    await inputByTestId(wrapper, 'score-input').setValue('8.5')
    await inputByTestId(wrapper, 'comment-input').setValue('要点完整')
    await wrapper.find('[data-testid="save-grade-btn"]').trigger('click')
    await settle()
    expect(gradeApi.gradeAnswer).toHaveBeenCalledWith(10, 101, 1, { score: 8.5, comment: '要点完整' })
    expect(wrapper.find('[data-testid="save-success"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="current-saved-score"]').text()).toBe('8.5')
    expect(wrapper.find('[data-testid="saved-comment"]').text()).toContain('要点完整')
    expect(wrapper.find('[data-testid="nav-question-1"]').text()).toContain('已评分')
    expect(wrapper.find('[data-testid="detail-grading-status"]').text()).toContain('阅卷中')
    expect(wrapper.find('[data-testid="detail-progress-text"]').text()).toBe('1 / 3')

    await wrapper.find('[data-testid="nav-question-2"]').trigger('click')
    await settle()
    gradeApi.gradeAnswer.mockRejectedValueOnce(new Error('成绩已发布，不能修改'))
    await inputByTestId(wrapper, 'score-input').setValue('9')
    await inputByTestId(wrapper, 'comment-input').setValue('评分失败时不应清空')
    await wrapper.find('[data-testid="save-grade-btn"]').trigger('click')
    await settle()
    expect(gradeApi.gradeAnswer).toHaveBeenLastCalledWith(10, 101, 2, { score: 9, comment: '评分失败时不应清空' })
    expect(wrapper.find('[data-testid="save-error"]').text()).toContain('成绩已发布，不能修改')
    expect(wrapper.find('[data-testid="save-success"]').exists()).toBe(false)
    expect(inputByTestId(wrapper, 'score-input').element.value).toBe('9')
    expect(inputByTestId(wrapper, 'comment-input').element.value).toBe('评分失败时不应清空')
    expect(wrapper.find('[data-testid="current-saved-score"]').text()).toBe('未评分')
  })

  it('READY 仅以后端字段为准；PUBLISHED 后显示已发布并锁定全部评分控件', async () => {
    const gradedQuestions = {
      1: { gradingStatus: 'GRADED_MANUAL', score: 8, graderComment: '不错', gradedAt: '2026-12-17T01:00:00' },
      2: { gradingStatus: 'GRADED_MANUAL', score: 7, graderComment: '清晰', gradedAt: '2026-12-17T01:01:00' },
      3: { gradingStatus: 'GRADED_MANUAL', score: 8, graderComment: '通过', gradedAt: '2026-12-17T01:02:00' }
    }
    const readyDetail = makeDetail(
      {
        gradingStatus: 'COMPLETED',
        releaseStatus: 'READY',
        pendingManualCount: 0,
        subjectiveScore: 23,
        totalScore: 28
      },
      gradedQuestions
    )
    gradeApi.getExamRecord.mockResolvedValueOnce({ data: readyDetail })
    const ready = await mountView()
    expect(ready.wrapper.find('[data-testid="ready-badge"]').exists()).toBe(true)
    expect(ready.wrapper.find('[data-testid="ready-banner"]').exists()).toBe(true)
    expect(ready.wrapper.find('[data-testid="detail-total-score"]').text()).toContain('28')
    expect(inputByTestId(ready.wrapper, 'score-input').attributes('disabled')).toBeUndefined()
    expect(ready.wrapper.find('[data-testid="save-grade-btn"]').attributes('disabled')).toBeUndefined()
    expect(ready.wrapper.find('[data-testid="go-publish-btn"]').exists()).toBe(true)

    const publishedDetail = makeDetail(
      {
        gradingStatus: 'COMPLETED',
        releaseStatus: 'PUBLISHED',
        pendingManualCount: 0,
        subjectiveScore: 23,
        totalScore: 28,
        releasedAt: '2026-12-17T02:00:00'
      },
      gradedQuestions
    )
    gradeApi.getExamRecord.mockResolvedValueOnce({ data: publishedDetail })
    const published = await mountView()
    expect(published.wrapper.find('[data-testid="published-badge"]').exists()).toBe(true)
    expect(published.wrapper.find('[data-testid="published-lock-banner"]').text()).toContain('成绩已发布，评分已锁定')
    expect(published.wrapper.find('[data-testid="score-locked-alert"]').exists()).toBe(true)
    expect(inputByTestId(published.wrapper, 'score-input').attributes('disabled')).toBeDefined()
    expect(inputByTestId(published.wrapper, 'comment-input').attributes('disabled')).toBeDefined()
    const saveBtn = published.wrapper.find('[data-testid="save-grade-btn"]')
    expect(saveBtn.attributes('disabled')).toBeDefined()
    await saveBtn.trigger('click')
    await settle()
    expect(gradeApi.gradeAnswer).not.toHaveBeenCalled()
  })

  it('详情加载失败显示真实错误并可重试恢复', async () => {
    gradeApi.getExamRecord
      .mockRejectedValueOnce(new Error('无权查看该答卷'))
      .mockResolvedValueOnce({ data: makeDetail() })
    const { wrapper } = await mountView()
    expect(wrapper.find('[data-testid="detail-error"]').text()).toContain('无权查看该答卷')
    const retry = wrapper.findAll('button').find((button) => button.text().includes('重试'))
    expect(retry).toBeTruthy()
    await retry.trigger('click')
    await settle()
    expect(gradeApi.getExamRecord).toHaveBeenCalledTimes(2)
    expect(wrapper.find('[data-testid="detail-error"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="question-card"]').exists()).toBe(true)
  })
})
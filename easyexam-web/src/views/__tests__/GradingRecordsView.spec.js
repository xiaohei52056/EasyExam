import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import ElementPlus from 'element-plus'
import GradingRecordsView from '../GradingRecordsView.vue'
import * as gradeApi from '../../api/grades'

vi.mock('../../api/grades', () => ({
  listGradingExams: vi.fn(),
  listExamRecords: vi.fn(),
  releaseExamRecord: vi.fn(),
  releaseExamResults: vi.fn()
}))

const mounted = []

const examSummary = {
  examId: 10,
  examTitle: 'Vue 与微信小程序期末测试',
  subjectName: 'Vue 与微信小程序开发',
  status: 'PUBLISHED',
  endTime: '2026-12-20T10:00:00',
  manualQuestionCount: 2,
  manualTotalScore: 20,
  recordCount: 4,
  submittedCount: 4,
  pendingManualCount: 1,
  gradingCount: 1,
  completedCount: 2,
  readyToReleaseCount: 1,
  publishedCount: 1,
  unreleasedCount: 3
}

function makeRecord(overrides) {
  return {
    recordId: 201,
    examId: 10,
    examTitle: 'Vue 与微信小程序期末测试',
    studentId: 1,
    studentName: '张三',
    studentUsername: 'student_1',
    status: 'SUBMITTED',
    startTime: '2026-12-17T00:10:00',
    deadline: '2026-12-17T01:10:00',
    submitTime: '2026-12-17T00:30:00',
    objectiveScore: 30,
    totalScore: 30,
    correctCount: 2,
    wrongCount: 0,
    unansweredCount: 1,
    questionCount: 5,
    subjectiveScore: 0,
    gradingStatus: 'PENDING_MANUAL',
    releaseStatus: 'NOT_READY',
    releasedAt: null,
    releasedBy: null,
    ...overrides
  }
}

const records = [
  makeRecord({ recordId: 201, studentId: 1, studentName: '张三', studentUsername: 'student_1' }),
  makeRecord({
    recordId: 202,
    studentId: 2,
    studentName: '李四',
    studentUsername: 'student_2',
    gradingStatus: 'GRADING',
    subjectiveScore: 8,
    totalScore: 38
  }),
  makeRecord({
    recordId: 203,
    studentId: 3,
    studentName: '王五',
    studentUsername: 'student_3',
    gradingStatus: 'COMPLETED',
    releaseStatus: 'READY',
    subjectiveScore: 12,
    totalScore: 42,
    correctCount: 3,
    unansweredCount: 0
  }),
  makeRecord({
    recordId: 204,
    studentId: 4,
    studentName: '赵六',
    studentUsername: 'student_4',
    gradingStatus: 'COMPLETED',
    releaseStatus: 'PUBLISHED',
    subjectiveScore: 10,
    totalScore: 40,
    releasedAt: '2026-12-17T02:00:00',
    releasedBy: 1,
    correctCount: 3,
    unansweredCount: 0
  })
]

async function settle() {
  await flushPromises()
  await nextTick()
  await new Promise((resolve) => setTimeout(resolve, 0))
  await nextTick()
  await flushPromises()
}

async function mountView(path = '/grading/exams/10/records') {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/grading', name: 'grading-workbench', component: { template: '<div>workbench</div>' } },
      { path: '/grading/exams/:examId/records', name: 'grading-records', component: GradingRecordsView },
      {
        path: '/grading/exams/:examId/publish',
        name: 'grading-publish',
        component: GradingRecordsView,
        meta: { publishMode: true }
      },
      { path: '/grading/records/:recordId', name: 'grading-detail', component: { template: '<div>detail</div>' } },
      { path: '/grades', name: 'grades', component: { template: '<div>grades</div>' } }
    ]
  })
  await router.push(path)
  await router.isReady()
  const wrapper = mount(GradingRecordsView, {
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

function findButton(wrapper, text) {
  return wrapper.findAll('button').find((button) => button.text().trim() === text)
}

function dialogButton(testId) {
  return document.querySelector(`[data-testid="${testId}"]`)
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

describe('GradingRecordsView 答卷列表与发布中心', () => {
  beforeEach(() => {
    gradeApi.listGradingExams.mockReset()
    gradeApi.listExamRecords.mockReset()
    gradeApi.releaseExamRecord.mockReset()
    gradeApi.releaseExamResults.mockReset()
    gradeApi.listGradingExams.mockResolvedValue({ data: [examSummary] })
    gradeApi.listExamRecords.mockResolvedValue({ data: { records, total: 4 } })
  })

  afterEach(() => {
    while (mounted.length) {
      mounted.pop().unmount()
    }
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('调用真实概览与答卷接口，按空值语义展示阅卷/发布状态与操作', async () => {
    const { wrapper, router } = await mountView('/grading/exams/10/records?gradingStatus=PENDING_MANUAL')
    expect(gradeApi.listGradingExams).toHaveBeenCalled()
    expect(gradeApi.listExamRecords).toHaveBeenCalledWith(10, {
      page: 1,
      size: 10,
      sortBy: 'submitTime',
      order: 'desc',
      gradingStatus: 'PENDING_MANUAL'
    })
    expect(wrapper.text()).toContain('学生答卷管理')
    expect(wrapper.text()).toContain('Vue 与微信小程序期末测试')
    expect(wrapper.find('[data-testid="exam-summary-strip"]').text()).toContain('2 题 / 20 分')
    expect(wrapper.find('[data-testid="exam-summary-strip"]').text()).toContain('4 人')

    const rows = tableRows(wrapper)
    expect(rows).toHaveLength(4)
    expect(rows[0].text()).toContain('张三')
    expect(rows[0].text()).toContain('未评分')
    expect(rows[0].text()).toContain('未完成阅卷')
    expect(rows[0].text()).not.toContain('0 / 20')
    expect(rows[0].find('[data-testid="single-release-btn"]').exists()).toBe(false)
    expect(rows[0].text()).toContain('待阅卷')
    expect(rows[0].text()).toContain('未就绪')

    expect(rows[1].text()).toContain('8')
    expect(rows[1].text()).toContain('部分已评')
    expect(rows[1].text()).toContain('未完成阅卷')

    expect(rows[2].text()).toContain('42')
    expect(rows[2].text()).toContain('待发布')
    expect(rows[2].find('[data-testid="single-release-btn"]').exists()).toBe(true)

    expect(rows[3].text()).toContain('40')
    expect(rows[3].text()).toContain('已发布')
    expect(rows[3].text()).toContain('查看已发布答卷')
    expect(rows[3].find('[data-testid="single-release-btn"]').exists()).toBe(false)
    expect(rows[3].find('input[type="checkbox"]').attributes('disabled')).toBeDefined()
    expect(rows[2].find('input[type="checkbox"]').attributes('disabled')).toBeUndefined()
    expect(wrapper.find('[data-testid="all-batch-btn"]').exists()).toBe(false)

    const detailButton = rows[3].findAll('[data-testid="open-detail-btn"]')[0]
    await detailButton.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('grading-detail')
  })

  it('单份发布需要确认，成功后展示反馈并刷新概览与列表；失败时在弹窗内展示后端错误', async () => {
    const { wrapper } = await mountView()
    const releaseBtn = tableRows(wrapper)[2].find('[data-testid="single-release-btn"]')
    await releaseBtn.trigger('click')
    await settle()
    const dialog = document.querySelector('[data-testid="single-release-dialog"]')
    expect(dialog).toBeTruthy()
    expect(dialog.textContent).toContain('王五')
    expect(dialog.textContent).toContain('42')
    expect(dialog.textContent).toContain('发布后学生可见性说明')

    gradeApi.releaseExamRecord.mockResolvedValueOnce({
      data: { recordId: 203, releaseStatus: 'PUBLISHED' }
    })
    const beforeCalls = gradeApi.listExamRecords.mock.calls.length
    dialogButton('single-release-confirm').click()
    await settle()
    expect(gradeApi.releaseExamRecord).toHaveBeenCalledWith(10, 203)
    expect(gradeApi.listExamRecords.mock.calls.length).toBeGreaterThan(beforeCalls)
    expect(gradeApi.listGradingExams.mock.calls.length).toBeGreaterThan(1)

    await tableRows(wrapper)[2].find('[data-testid="single-release-btn"]').trigger('click')
    await settle()
    gradeApi.releaseExamRecord.mockRejectedValueOnce(new Error('后端拒绝：未就绪（409）'))
    const beforeFail = gradeApi.listExamRecords.mock.calls.length
    dialogButton('single-release-confirm').click()
    await settle()
    const failedDialog = document.querySelector('[data-testid="single-release-dialog"]')
    expect(failedDialog).toBeTruthy()
    expect(failedDialog.textContent).toContain('后端拒绝：未就绪（409）')
    expect(gradeApi.listExamRecords.mock.calls.length).toBeGreaterThan(beforeFail)
  })

  it('勾选批量发布只允许 READY，逐份调用单份接口并展示逐项结果', async () => {
    const { wrapper } = await mountView()
    const rows = tableRows(wrapper)
    const readyCheckbox = rows[2].find('input[type="checkbox"]')
    await readyCheckbox.setValue(true)
    await settle()
    expect(wrapper.find('[data-testid="selection-count"]').text()).toContain('已选择 1 份 READY 答卷')
    const batchBtn = wrapper.find('[data-testid="batch-selected-btn"]')
    expect(batchBtn.attributes('disabled')).toBeUndefined()
    await batchBtn.trigger('click')
    await settle()
    const batchDialog = document.querySelector('[data-testid="batch-selected-dialog"]')
    expect(batchDialog).toBeTruthy()
    expect(batchDialog.textContent).toContain('王五')
    expect(batchDialog.textContent).toContain('确认发布 1 份')

    gradeApi.releaseExamRecord.mockResolvedValueOnce({
      data: { recordId: 203, releaseStatus: 'PUBLISHED' }
    })
    dialogButton('batch-selected-confirm').click()
    await settle()
    expect(gradeApi.releaseExamRecord).toHaveBeenCalledTimes(1)
    expect(gradeApi.releaseExamRecord).toHaveBeenCalledWith(10, 203)
    const resultDialog = document.querySelector('[data-testid="result-dialog"]')
    expect(resultDialog).toBeTruthy()
    expect(resultDialog.textContent).toContain('批量发布选中答卷结果')
    expect(resultDialog.textContent).toContain('发布成功（服务端状态：PUBLISHED）')
    expect(gradeApi.releaseExamResults).not.toHaveBeenCalled()
  })

  it('发布中心整场发布调用真实批量接口并展示 released/already/skipped 明细，错误时保留弹窗提示', async () => {
    const { wrapper } = await mountView('/grading/exams/10/publish')
    expect(wrapper.text()).toContain('成绩发布中心')
    const allBtn = wrapper.find('[data-testid="all-batch-btn"]')
    expect(allBtn.exists()).toBe(true)
    expect(allBtn.text()).toContain('发布本场全部 READY（1）')
    await allBtn.trigger('click')
    await settle()
    expect(document.querySelector('[data-testid="all-batch-dialog"]')).toBeTruthy()

    gradeApi.releaseExamResults.mockRejectedValueOnce(new Error('整场发布失败：服务端异常'))
    dialogButton('all-batch-confirm').click()
    await settle()
    expect(gradeApi.releaseExamResults).toHaveBeenCalledWith(10)
    expect(document.querySelector('[data-testid="all-batch-dialog"]').textContent).toContain('整场发布失败：服务端异常')

    const beforeSummary = gradeApi.listGradingExams.mock.calls.length
    gradeApi.releaseExamResults.mockResolvedValueOnce({
      data: {
        examId: 10,
        submittedCount: 4,
        releasedCount: 1,
        alreadyPublishedCount: 1,
        skippedPendingCount: 2,
        releasedRecordIds: [203],
        alreadyPublishedRecordIds: [204],
        skippedRecordIds: [201, 202]
      }
    })
    dialogButton('all-batch-confirm').click()
    await settle()
    expect(gradeApi.listGradingExams.mock.calls.length).toBeGreaterThan(beforeSummary)
    const result = document.querySelector('[data-testid="all-batch-result"]')
    expect(result).toBeTruthy()
    const text = result.textContent
    expect(text).toContain('提交记录数')
    expect(text).toContain('本次发布')
    expect(text).toContain('此前已发布')
    expect(text).toContain('跳过（未就绪）')
    expect(text).toContain('王五（#203）')
    expect(text).toContain('赵六（#204）')
    expect(text).toContain('张三（#201）')
    expect(gradeApi.releaseExamRecord).not.toHaveBeenCalled()
  })

  it('服务端筛选保留关键字/分页；列表加载失败可重试恢复', async () => {
    gradeApi.listExamRecords.mockReset()
    gradeApi.listExamRecords
      .mockRejectedValueOnce(new Error('无权查看该考试答卷'))
      .mockResolvedValue({ data: { records, total: 4 } })
    const { wrapper } = await mountView()
    expect(wrapper.find('[data-testid="records-error"]').text()).toContain('无权查看该考试答卷')
    const retry = wrapper.find('[data-testid="records-error"]').findAll('button').find((button) => button.text().includes('重试'))
    await retry.trigger('click')
    await settle()
    expect(tableRows(wrapper)).toHaveLength(4)

    await inputByTestId(wrapper, 'records-search').setValue('王五')
    await findButton(wrapper, '查询').trigger('click')
    await settle()
    expect(gradeApi.listExamRecords).toHaveBeenLastCalledWith(10, expect.objectContaining({ page: 1, size: 10, keyword: '王五' }))

    const select = wrapper.findAllComponents({ name: 'ElSelect' }).find((component) => component.attributes('data-testid') === 'records-status-filter')
    expect(select).toBeTruthy()
    select.vm.$emit('update:modelValue', 'READY')
    select.vm.$emit('change', 'READY')
    await settle()
    expect(gradeApi.listExamRecords).toHaveBeenLastCalledWith(10, expect.objectContaining({ releaseStatus: 'READY' }))
  })
})
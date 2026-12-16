import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import ElementPlus from 'element-plus'
import GradingWorkbenchView from '../GradingWorkbenchView.vue'
import * as gradeApi from '../../api/grades'

vi.mock('../../api/grades', () => ({
  listGradingExams: vi.fn()
}))

const mounted = []

function makeExam(overrides) {
  return {
    examId: 1,
    examTitle: 'Vue 期末考试',
    subjectName: 'Vue 与微信小程序开发',
    status: 'PUBLISHED',
    endTime: '2026-12-20T10:00:00',
    manualQuestionCount: 2,
    manualTotalScore: 20,
    recordCount: 4,
    submittedCount: 3,
    pendingManualCount: 2,
    gradingCount: 0,
    completedCount: 0,
    readyToReleaseCount: 0,
    publishedCount: 0,
    unreleasedCount: 3,
    ...overrides
  }
}

const exams = [
  makeExam({ examId: 1, examTitle: 'Vue 期末考试', subjectName: 'Vue 与微信小程序开发' }),
  makeExam({
    examId: 2,
    examTitle: '数据库原理期末考试',
    subjectName: '数据库',
    endTime: '2026-12-21T09:00:00',
    submittedCount: 4,
    pendingManualCount: 0,
    gradingCount: 0,
    completedCount: 4,
    readyToReleaseCount: 4,
    publishedCount: 0
  }),
  makeExam({
    examId: 3,
    examTitle: '小程序开发结课考试',
    subjectName: '微信小程序开发',
    endTime: '2026-12-22T14:00:00',
    submittedCount: 2,
    pendingManualCount: 0,
    gradingCount: 0,
    completedCount: 2,
    readyToReleaseCount: 0,
    publishedCount: 2
  })
]

async function settle() {
  await flushPromises()
  await nextTick()
  await new Promise((resolve) => setTimeout(resolve, 0))
  await nextTick()
  await flushPromises()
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

async function mountView() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/grading', name: 'grading-workbench', component: GradingWorkbenchView },
      { path: '/grading/exams/:examId/records', name: 'grading-records', component: { template: '<div>records</div>' } },
      { path: '/grading/exams/:examId/publish', name: 'grading-publish', component: { template: '<div>publish</div>' } }
    ]
  })
  await router.push('/grading')
  await router.isReady()
  const wrapper = mount(GradingWorkbenchView, {
    global: { plugins: [ElementPlus, router] },
    attachTo: document.body
  })
  mounted.push(wrapper)
  await settle()
  return { wrapper, router }
}

describe('GradingWorkbenchView 人工阅卷工作台', () => {
  beforeEach(() => {
    gradeApi.listGradingExams.mockReset()
  })

  afterEach(() => {
    while (mounted.length) {
      mounted.pop().unmount()
    }
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('调用真实阅卷考试接口，展示汇总卡片、状态列和课程/截止时间信息', async () => {
    gradeApi.listGradingExams.mockResolvedValue({ data: exams })
    const { wrapper } = await mountView()
    expect(gradeApi.listGradingExams).toHaveBeenCalledTimes(1)
    expect(wrapper.find('[data-testid="summary-pendingExams"]').text()).toContain('1')
    expect(wrapper.find('[data-testid="summary-pendingStudents"]').text()).toContain('2')
    expect(wrapper.find('[data-testid="summary-completedStudents"]').text()).toContain('6')
    expect(wrapper.find('[data-testid="summary-readyToRelease"]').text()).toContain('4')
    expect(wrapper.find('[data-testid="summary-published"]').text()).toContain('2')
    const rows = wrapper.findAll('.el-table__body-wrapper tbody tr')
    expect(rows).toHaveLength(3)
    const statusLabels = wrapper.findAll('[data-testid="workbench-row-status"]').map((item) => item.text())
    expect(statusLabels).toEqual(['待阅卷', '待发布', '全部发布'])
    expect(wrapper.text()).toContain('Vue 与微信小程序开发')
    expect(wrapper.text()).toContain('截止 2026-12-20 10:00:00')
  })

  it('支持关键词/状态客户端筛选，操作按钮跳转到答卷列表与发布中心', async () => {
    gradeApi.listGradingExams.mockResolvedValue({ data: exams })
    const { wrapper, router } = await mountView()

    await inputByTestId(wrapper, 'workbench-keyword').setValue('数据库')
    await settle()
    expect(wrapper.findAll('.el-table__body-wrapper tbody tr')).toHaveLength(1)
    expect(wrapper.text()).toContain('数据库原理期末考试')

    const statusSelect = wrapper.findAllComponents({ name: 'ElSelect' })[1]
    statusSelect.vm.$emit('update:modelValue', 'ALL_PUBLISHED')
    await settle()
    expect(wrapper.find('[data-testid="workbench-filter-empty"]').exists()).toBe(true)

    await wrapper.findAll('button').find((button) => button.text().includes('重置筛选')).trigger('click')
    await settle()
    expect(wrapper.findAll('.el-table__body-wrapper tbody tr')).toHaveLength(3)

    const goGrade = wrapper.findAll('button').find((button) => button.text() === '去阅卷')
    expect(goGrade).toBeTruthy()
    await goGrade.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('grading-records')
    expect(router.currentRoute.value.params.examId).toBe('1')
    expect(router.currentRoute.value.query.gradingStatus).toBe('PENDING_MANUAL')

    await router.push('/grading')
    await router.isReady()
    await settle()
    const publishBtn = wrapper.findAll('button').find((button) => button.text() === '发布中心')
    expect(publishBtn).toBeTruthy()
    await publishBtn.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('grading-publish')
    expect(router.currentRoute.value.params.examId).toBe('1')
  })

  it('接口失败展示真实错误，重试后恢复；空列表展示空状态', async () => {
    gradeApi.listGradingExams
      .mockRejectedValueOnce(new Error('无权访问阅卷工作台'))
      .mockResolvedValueOnce({ data: [] })
    const { wrapper } = await mountView()
    expect(wrapper.find('[data-testid="workbench-error"]').text()).toContain('无权访问阅卷工作台')
    const retry = wrapper.find('[data-testid="workbench-error"]').findAll('button').find((button) => button.text().includes('重试'))
    await retry.trigger('click')
    await settle()
    expect(gradeApi.listGradingExams).toHaveBeenCalledTimes(2)
    expect(wrapper.find('[data-testid="workbench-error"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="workbench-empty"]').text()).toContain('暂无可人工阅卷的考试')
  })
})
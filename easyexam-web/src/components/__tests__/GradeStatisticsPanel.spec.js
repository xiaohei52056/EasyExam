import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import GradeStatisticsPanel from '../GradeStatisticsPanel.vue'
import * as gradeApi from '../../api/grades'

const echartsMocks = vi.hoisted(() => ({
  init: vi.fn(),
  setOption: vi.fn()
}))

vi.mock('../../api/grades', () => ({
  getExamStatistics: vi.fn()
}))

vi.mock('echarts/core', () => ({
  use: vi.fn(),
  init: echartsMocks.init
}))

const mounted = []

const stats = {
  recordCount: 4,
  submittedCount: 3,
  unsubmittedCount: 1,
  paperTotalScore: 100,
  avgScore: 40,
  maxScore: 50,
  minScore: 30,
  passScore: 60,
  excellentScore: 85,
  passRate: 0,
  excellentRate: 0,
  scoreBuckets: [{ label: '0-59', count: 3 }],
  questions: ['SINGLE', 'MULTIPLE', 'JUDGE', 'FILL', 'SHORT', 'MEDIA', 'CODE'].map((type, index) => ({
    questionId: index + 1,
    questionNo: index + 1,
    type,
    answeredCount: 3,
    correctCount: type === 'SHORT' || type === 'MEDIA' || type === 'CODE' ? 0 : 2,
    correctRate: type === 'SHORT' || type === 'MEDIA' || type === 'CODE' ? null : 66.67
  }))
}

async function settle() {
  await flushPromises()
  await new Promise((resolve) => setTimeout(resolve, 0))
  await flushPromises()
}

describe('GradeStatisticsPanel 统计口径与七题型显示', () => {
  beforeEach(() => {
    gradeApi.getExamStatistics.mockReset()
    echartsMocks.init.mockReset()
    echartsMocks.setOption.mockReset()
    echartsMocks.init.mockImplementation(() => ({
      setOption: echartsMocks.setOption,
      resize: vi.fn(),
      dispose: vi.fn()
    }))
  })

  afterEach(() => {
    while (mounted.length) {
      mounted.pop().unmount()
    }
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('展示统计口径说明，并使 ECharts 七题型标签与主观题暂无正确率正确显示', async () => {
    gradeApi.getExamStatistics.mockResolvedValue({ data: stats })
    const wrapper = mount(GradeStatisticsPanel, {
      props: { examId: 10 },
      global: { plugins: [ElementPlus] },
      attachTo: document.body
    })
    mounted.push(wrapper)
    await settle()
    expect(gradeApi.getExamStatistics).toHaveBeenCalledWith(10)
    expect(wrapper.find('[data-testid="statistics-caliber-note"]').text()).toContain('不区分发布状态')
    expect(wrapper.text()).toContain('后端已生成总分（含未发布）')
    expect(echartsMocks.init).toHaveBeenCalled()
    const questionOptionCall = echartsMocks.setOption.mock.calls
      .map((call) => call[0])
      .find((option) => option?.yAxis?.name === '正确率')
    expect(questionOptionCall).toBeTruthy()
    const formatter = questionOptionCall.xAxis.axisLabel.formatter
    expect(formatter('第1题', 0)).toBe('第1题\n单选题')
    expect(formatter('第2题', 1)).toBe('第2题\n多选题')
    expect(formatter('第3题', 2)).toBe('第3题\n判断题')
    expect(formatter('第4题', 3)).toBe('第4题\n填空题')
    expect(formatter('第5题', 4)).toBe('第5题\n简答题')
    expect(formatter('第6题', 5)).toBe('第6题\n多媒体题')
    expect(formatter('第7题', 6)).toBe('第7题\n编程题')
    const rateLabel = questionOptionCall.series[0].label.formatter
    expect(rateLabel({ dataIndex: 4 })).toBe('暂无')
    expect(rateLabel({ dataIndex: 0 })).toBe('66.67%')
    expect(questionOptionCall.tooltip.formatter([{ dataIndex: 4 }])).toContain('简答题')
  })
})
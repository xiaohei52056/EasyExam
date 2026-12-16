<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as echarts from 'echarts/core'
import { BarChart } from 'echarts/charts'
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import * as gradeApi from '../api/grades'
import { getQuestionTypeLabel } from '../domain/questionTypes'

echarts.use([BarChart, GridComponent, LegendComponent, TooltipComponent, CanvasRenderer])

const props = defineProps({
  examId: {
    type: Number,
    default: null
  }
})

const loading = ref(false)
const error = ref('')
const stats = ref(null)
const panelRef = ref(null)
const distributionRef = ref(null)
const questionRef = ref(null)

let distributionChart = null
let questionChart = null
let resizeObserver = null
let requestSeq = 0

const bucketTotal = computed(() => {
  if (!stats.value?.scoreBuckets) {
    return 0
  }
  return stats.value.scoreBuckets.reduce((sum, bucket) => sum + Number(bucket.count || 0), 0)
})

const hasDistribution = computed(() => bucketTotal.value > 0)
const hasQuestionAnswers = computed(() => {
  const questions = stats.value?.questions || []
  return questions.some((question) => Number(question.answeredCount || 0) > 0)
})

const overviewCards = computed(() => {
  const data = stats.value
  if (!data) {
    return []
  }
  const noValidHint = '暂无有效成绩'
  return [
    { label: '参考人数', value: data.recordCount ?? 0, suffix: '人', hint: '已创建考试记录' },
    { label: '已交卷', value: data.submittedCount ?? 0, suffix: '人', hint: '含超时交卷' },
    { label: '未交卷', value: data.unsubmittedCount ?? 0, suffix: '人', hint: '进行中答卷' },
    {
      label: '平均分',
      value: formatScore(data.avgScore),
      suffix: data.avgScore === null || data.avgScore === undefined ? '' : '分',
      hint: data.avgScore === null ? noValidHint : `后端已生成总分（含未发布）· 满分 ${formatScore(data.paperTotalScore)} 分`
    },
    {
      label: '最高分',
      value: formatScore(data.maxScore),
      suffix: data.maxScore === null || data.maxScore === undefined ? '' : '分',
      hint: data.maxScore === null ? noValidHint : '有效成绩'
    },
    {
      label: '最低分',
      value: formatScore(data.minScore),
      suffix: data.minScore === null || data.minScore === undefined ? '' : '分',
      hint: data.minScore === null ? noValidHint : '有效成绩'
    },
    {
      label: '及格率',
      value: formatRate(data.passRate),
      suffix: '',
      hint: data.passRate === null ? noValidHint : `≥ ${formatScore(data.passScore)} 分（总分 60%）`
    },
    {
      label: '优秀率',
      value: formatRate(data.excellentRate),
      suffix: '',
      hint: data.excellentRate === null ? noValidHint : `≥ ${formatScore(data.excellentScore)} 分（总分 85%）`
    }
  ]
})

function formatScore(value) {
  if (value === null || value === undefined || value === '') {
    return '—'
  }
  const number = Number(value)
  if (Number.isNaN(number)) {
    return '—'
  }
  return Number.isInteger(number) ? String(number) : number.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')
}

function formatRate(value) {
  if (value === null || value === undefined || value === '') {
    return '—'
  }
  return `${formatScore(value)}%`
}

function readableError(requestError) {
  const message = requestError?.message || ''
  if (!message || /network error|timeout/i.test(message)) {
    return '统计数据加载失败，请稍后重试'
  }
  return message
}

function disposeCharts() {
  if (distributionChart) {
    distributionChart.dispose()
    distributionChart = null
  }
  if (questionChart) {
    questionChart.dispose()
    questionChart = null
  }
}

function distributionOption() {
  const buckets = stats.value?.scoreBuckets || []
  return {
    color: ['#1f6feb'],
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (params) => {
        const item = params[0]
        return `${item.axisValue}<br/>人数：${item.value} 人`
      }
    },
    legend: { data: ['人数'], top: 0, right: 0, textStyle: { color: '#475467' } },
    grid: { left: 48, right: 24, top: 42, bottom: 36 },
    xAxis: {
      type: 'category',
      data: buckets.map((bucket) => bucket.label),
      axisTick: { show: false },
      axisLine: { lineStyle: { color: '#d0d5dd' } },
      axisLabel: { color: '#475467', fontSize: 12 }
    },
    yAxis: {
      type: 'value',
      name: '人数',
      minInterval: 1,
      nameTextStyle: { color: '#667085' },
      axisLabel: { color: '#667085' },
      splitLine: { lineStyle: { color: '#eef2f7' } }
    },
    series: [
      {
        name: '人数',
        type: 'bar',
        data: buckets.map((bucket) => bucket.count),
        barMaxWidth: 48,
        itemStyle: { color: '#1f6feb', borderRadius: [6, 6, 0, 0] },
        label: { show: true, position: 'top', color: '#0f172a', fontSize: 12 }
      }
    ]
  }
}

function questionOption() {
  const questions = stats.value?.questions || []
  return {
    color: ['#10b981'],
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (params) => {
        const item = params[0]
        const question = questions[item.dataIndex]
        if (!question) {
          return ''
        }
        const rate = question.correctRate === null ? '暂无作答' : formatRate(question.correctRate)
        return [
          `第 ${question.questionNo} 题（${getQuestionTypeLabel(question.type)}）`,
          `答题人数：${question.answeredCount} 人`,
          `正确人数：${question.correctCount} 人`,
          `正确率：${rate}`
        ].join('<br/>')
      }
    },
    legend: { data: ['正确率'], top: 0, right: 0, textStyle: { color: '#475467' } },
    grid: { left: 54, right: 24, top: 42, bottom: questions.length > 8 ? 74 : 62 },
    xAxis: {
      type: 'category',
      data: questions.map((question) => `第${question.questionNo}题`),
      axisTick: { show: false },
      axisLine: { lineStyle: { color: '#d0d5dd' } },
      axisLabel: {
        color: '#475467',
        fontSize: 12,
        interval: 0,
        lineHeight: 17,
        margin: 10,
        rotate: questions.length > 8 ? 30 : 0,
        formatter: (value, index) => {
          const question = questions[index]
          const type = question ? getQuestionTypeLabel(question.type) : ''
          return `${value}\n${type}`
        }
      }
    },
    yAxis: {
      type: 'value',
      name: '正确率',
      max: 100,
      min: 0,
      axisLabel: { color: '#667085', formatter: '{value}%' },
      splitLine: { lineStyle: { color: '#eef2f7' } }
    },
    series: [
      {
        name: '正确率',
        type: 'bar',
        data: questions.map((question) => (question.correctRate === null ? 0 : Number(question.correctRate))),
        barMaxWidth: 42,
        itemStyle: { color: '#10b981', borderRadius: [6, 6, 0, 0] },
        label: {
          show: true,
          position: 'top',
          color: '#0f172a',
          fontSize: 11,
          formatter: (params) => {
            const question = questions[params.dataIndex]
            return question && question.answeredCount > 0 && question.correctRate !== null && question.correctRate !== undefined
              ? `${formatScore(question.correctRate)}%`
              : '暂无'
          }
        }
      }
    ]
  }
}

async function renderCharts() {
  await nextTick()
  if (hasDistribution.value && distributionRef.value) {
    if (!distributionChart) {
      distributionChart = echarts.init(distributionRef.value)
    }
    distributionChart.setOption(distributionOption(), true)
  }
  if (hasQuestionAnswers.value && questionRef.value) {
    if (!questionChart) {
      questionChart = echarts.init(questionRef.value)
    }
    questionChart.setOption(questionOption(), true)
  }
}

async function load(examId) {
  const seq = ++requestSeq
  disposeCharts()
  stats.value = null
  error.value = ''
  if (!examId) {
    loading.value = false
    return
  }
  loading.value = true
  try {
    const body = await gradeApi.getExamStatistics(examId)
    if (seq !== requestSeq) {
      return
    }
    stats.value = body?.data || null
    await renderCharts()
  } catch (requestError) {
    if (seq !== requestSeq) {
      return
    }
    error.value = readableError(requestError)
  } finally {
    if (seq === requestSeq) {
      loading.value = false
    }
  }
}

watch(
  () => props.examId,
  (examId) => load(examId),
  { immediate: true }
)

onMounted(() => {
  if (typeof ResizeObserver !== 'undefined' && panelRef.value) {
    resizeObserver = new ResizeObserver(() => {
      distributionChart?.resize()
      questionChart?.resize()
    })
    resizeObserver.observe(panelRef.value)
  }
})

onBeforeUnmount(() => {
  requestSeq += 1
  resizeObserver?.disconnect()
  resizeObserver = null
  disposeCharts()
})
</script>

<template>
  <div ref="panelRef" v-loading="loading" class="statistics-panel">
    <el-alert v-if="error" type="error" :closable="false" show-icon class="stats-alert">
      <template #title>
        <span>{{ error }}</span>
        <el-button link type="primary" class="retry-button" @click="load(props.examId)">重试</el-button>
      </template>
    </el-alert>

    <template v-else-if="stats">
      <el-alert
        type="info"
        :closable="false"
        show-icon
        class="stats-caliber-alert"
        title="统计口径说明"
        description="当前统计接口口径为已交卷且后端已生成总分的答卷（包含自动阅卷完成、待阅卷/阅卷中的过程分、待发布与已发布成绩），不区分发布状态；未发布成绩在成绩列表中仍保持空值。"
        data-testid="statistics-caliber-note"
      />
      <div class="overview-grid">
        <div v-for="card in overviewCards" :key="card.label" class="overview-card">
          <div class="overview-label">{{ card.label }}</div>
          <div class="overview-value">
            {{ card.value }}<span v-if="card.suffix" class="overview-suffix">{{ card.suffix }}</span>
          </div>
          <div class="overview-hint">{{ card.hint }}</div>
        </div>
      </div>

      <div class="chart-card">
        <div class="chart-head">
          <div>
            <h3>成绩分布</h3>
            <p>按试卷总分 {{ formatScore(stats.paperTotalScore) }} 分折算百分比，仅统计后端已生成总分的已交卷答卷（含未发布）。</p>
          </div>
          <el-tag type="info" effect="plain">{{ bucketTotal }} 份有效成绩</el-tag>
        </div>
        <div v-if="hasDistribution" ref="distributionRef" class="chart-canvas"></div>
        <el-empty v-else description="暂无已交卷的有效成绩" :image-size="60" />
      </div>

      <div class="chart-card">
        <div class="chart-head">
          <div>
            <h3>题目正确率</h3>
            <p>按后端统计接口逐题返回；客观题显示正确率，主观题/人工阅卷题在接口无正确率时显示“暂无”，不参与自动正确率比较。</p>
          </div>
          <el-tag type="info" effect="plain">共 {{ stats.questions?.length || 0 }} 题</el-tag>
        </div>
        <div v-if="hasQuestionAnswers" ref="questionRef" class="chart-canvas"></div>
        <el-empty v-else description="暂无已交卷答卷，无法计算题目正确率" :image-size="60" />
      </div>
    </template>

    <el-empty v-else-if="!loading && !error" description="请选择考试查看统计" :image-size="72" />
  </div>
</template>

<style scoped>
.statistics-panel {
  min-height: 180px;
}

.stats-alert {
  margin-bottom: 4px;
}

.retry-button {
  margin-left: 10px;
}

.stats-caliber-alert {
  margin-bottom: 12px;
}

.overview-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}

.overview-card {
  padding: 14px 16px 13px;
  border: 1px solid rgba(31, 111, 235, 0.12);
  border-radius: 12px;
  background: linear-gradient(180deg, #f8fbff 0%, #ffffff 100%);
}

.overview-label {
  color: #667085;
  font-size: 13px;
}

.overview-value {
  margin-top: 7px;
  color: #0f172a;
  font-size: 26px;
  font-weight: 800;
  line-height: 1.15;
}

.overview-suffix {
  margin-left: 4px;
  color: #475467;
  font-size: 13px;
  font-weight: 500;
}

.overview-hint {
  margin-top: 6px;
  color: #98a2b3;
  font-size: 11px;
  line-height: 1.45;
}

.chart-card {
  margin-top: 18px;
  padding-top: 16px;
  border-top: 1px solid #eef2f7;
}

.chart-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 4px;
}

.chart-head h3 {
  margin: 0;
  color: #0f172a;
  font-size: 16px;
}

.chart-head p {
  margin: 5px 0 0;
  color: #667085;
  font-size: 12px;
}

.chart-canvas {
  width: 100%;
  height: 320px;
}

@media (max-width: 900px) {
  .overview-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .chart-head {
    flex-direction: column;
  }
}

@media (max-width: 560px) {
  .overview-grid {
    grid-template-columns: 1fr;
  }

  .chart-canvas {
    height: 280px;
  }
}
</style>

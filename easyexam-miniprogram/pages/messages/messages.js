const api = require('../../utils/api')
const auth = require('../../utils/auth')
const format = require('../../utils/format')

function settle(promise) {
  return promise.then(
    (value) => ({ ok: true, value }),
    (error) => ({ ok: false, error })
  )
}

function examPriority(state) {
  if (state === 'IN_PROGRESS') return 0
  if (state === 'AVAILABLE') return 1
  return 2
}

function buildExamReminders(records) {
  return (records || [])
    .filter((item) => item && ['IN_PROGRESS', 'AVAILABLE', 'NOT_STARTED'].indexOf(item.state) >= 0)
    .slice()
    .sort((a, b) => examPriority(a.state) - examPriority(b.state))
    .slice(0, 5)
    .map((item) => {
      const title = item.title || '未命名考试'
      let kindLabel = '即将开始'
      let kindClass = 'state-wait'
      let digest = '考试尚未开始，可提前查看考试信息与考试须知。'
      let summaryTitle = '即将开始：' + title
      if (item.state === 'IN_PROGRESS') {
        kindLabel = '进行中'
        kindClass = 'state-progress'
        digest = '考试正在进行中，请尽快进入继续作答，注意答题截止时间。'
        summaryTitle = '继续完成：' + title
      } else if (item.state === 'AVAILABLE') {
        kindLabel = '可参加'
        kindClass = 'state-ready'
        digest = '考试已开放，请在截止时间前完成作答。'
        summaryTitle = '考试可参加：' + title
      }
      return {
        id: 'exam-' + item.examId,
        action: 'exam',
        targetId: item.examId,
        kindLabel,
        kindClass,
        title: summaryTitle,
        digest,
        timeText: item.state === 'NOT_STARTED'
          ? '开始 ' + format.formatTime(item.startTime)
          : '截止 ' + format.formatTime(item.endTime)
      }
    })
}

function buildScoreNotices(records) {
  return (records || [])
    .filter(Boolean)
    .slice(0, 5)
    .map((item) => {
      const title = item.examTitle || '未命名考试'
      const published = item.releaseStatus === 'PUBLISHED' && item.totalScore !== null && item.totalScore !== undefined
      let kindLabel = '待发布'
      let kindClass = 'state-progress'
      let digest = '成绩尚未发布，请等待教师发布后查看。'
      if (published) {
        kindLabel = '成绩已发布'
        kindClass = 'state-ready'
        digest = '本次考试得分 ' + item.totalScore + ' 分，可查看成绩详情。'
      } else if (item.gradingStatus === 'PENDING_MANUAL') {
        kindLabel = '待阅卷'
        kindClass = 'state-wait'
        digest = '本场考试含人工阅卷题，教师完成阅卷并发布后即可查看成绩。'
      }
      return {
        id: 'record-' + item.recordId,
        action: published ? 'score' : 'result',
        targetId: item.recordId,
        kindLabel,
        kindClass,
        title: '成绩通知：' + title,
        digest,
        timeText: '交卷 ' + format.formatTime(item.submitTime)
      }
    })
}

function errorMessage(error) {
  if (error && error.statusCode === 401) {
    return ''
  }
  return (error && error.message) || '加载提醒失败，请稍后重试'
}

Page({
  data: {
    loading: true,
    error: '',
    partialError: '',
    examReminders: [],
    scoreNotices: [],
    hasAny: false
  },

  onLoad() {
    this._requestSeq = 0
    this._navLocks = {}
  },

  onShow() {
    if (!auth.requireLogin()) {
      return
    }
    return this.loadReminders()
  },

  onPullDownRefresh() {
    return this.loadReminders().finally(() => {
      wx.stopPullDownRefresh()
    })
  },

  loadReminders() {
    const seq = (this._requestSeq || 0) + 1
    this._requestSeq = seq
    this.setData({ loading: true, error: '', partialError: '' })
    return Promise.all([
      settle(api.listExams(1, 20)),
      settle(api.history(1, 10))
    ]).then((results) => {
      if (seq !== this._requestSeq) {
        return
      }
      const examResult = results[0]
      const historyResult = results[1]
      const firstError = (!examResult.ok ? examResult.error : null) || (!historyResult.ok ? historyResult.error : null)
      if (firstError && firstError.statusCode === 401) {
        this.setData({ loading: false })
        return
      }
      if (!examResult.ok && !historyResult.ok) {
        this.setData({
          loading: false,
          error: errorMessage(examResult.error) || errorMessage(historyResult.error),
          partialError: '',
          examReminders: [],
          scoreNotices: [],
          hasAny: false
        })
        return
      }
      const examRecords = examResult.ok && examResult.value && examResult.value.data
        ? examResult.value.data.records || []
        : []
      const historyRecords = historyResult.ok && historyResult.value && historyResult.value.data
        ? historyResult.value.data.records || []
        : []
      const examReminders = buildExamReminders(examRecords)
      const scoreNotices = buildScoreNotices(historyRecords)
      let partialError = ''
      if (!examResult.ok) {
        partialError = '考试提醒暂时无法更新：' + errorMessage(examResult.error)
      } else if (!historyResult.ok) {
        partialError = '成绩通知暂时无法更新：' + errorMessage(historyResult.error)
      }
      this.setData({
        loading: false,
        error: '',
        partialError,
        examReminders,
        scoreNotices,
        hasAny: examReminders.length + scoreNotices.length > 0
      })
    })
  },

  onRetry() {
    return this.loadReminders()
  },

  openReminder(event) {
    const dataset = (event && event.currentTarget && event.currentTarget.dataset) || {}
    const action = dataset.action
    const targetId = dataset.id
    if (!action || targetId === undefined || targetId === null || targetId === '') {
      return
    }
    if (action === 'exam') {
      wx.navigateTo({ url: '/pages/detail/detail?examId=' + encodeURIComponent(targetId) })
      return
    }
    if (action === 'score') {
      wx.navigateTo({ url: '/pages/score-detail/score-detail?recordId=' + encodeURIComponent(targetId) })
      return
    }
    if (action === 'result') {
      wx.navigateTo({ url: '/pages/result/result?recordId=' + encodeURIComponent(targetId) })
    }
  }
})
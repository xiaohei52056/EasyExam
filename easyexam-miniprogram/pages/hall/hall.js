const api = require('../../utils/api')
const auth = require('../../utils/auth')
const format = require('../../utils/format')

function decorateExam(item) {
  const scoreState = format.examScoreState(item)
  let actionLabel = '查看详情'
  if (item.state === 'SUBMITTED') {
    actionLabel = '查看成绩'
  } else if (item.state === 'IN_PROGRESS') {
    actionLabel = '继续答题'
  }
  return Object.assign({}, item, {
    stateLabel: format.stateLabel(item.state),
    stateClass: format.stateClass(item.state),
    subjectPaperText: (item.subjectName || '-') + ' · ' + (item.paperTitle || '-'),
    startText: format.formatTime(item.startTime),
    endText: format.formatTime(item.endTime),
    scoreStateText: scoreState ? scoreState.text : '',
    scoreStateClass: scoreState ? scoreState.className : '',
    actionLabel
  })
}

Page({
  data: {
    loading: true,
    exams: [],
    total: 0,
    error: '',
    user: {},
    displayName: '同学'
  },

  onShow() {
    if (!auth.requireLogin()) {
      return
    }
    const user = auth.getUser() || {}
    this.setData({
      user,
      displayName: user.realName || user.username || '同学'
    })
    return this.loadExams()
  },

  onPullDownRefresh() {
    this.loadExams().finally(() => wx.stopPullDownRefresh())
  },

  loadExams() {
    this.setData({ loading: true, error: '' })
    return api.listExams(1, 20)
      .then((response) => {
        const page = response.data || {}
        const rawRecords = page.records || []
        const exams = rawRecords.map(decorateExam)
        const total = Number(page.total)
        this.setData({
          loading: false,
          exams,
          total: isNaN(total) ? exams.length : total
        })
      })
      .catch((error) => {
        if (error.statusCode === 401) {
          this.setData({ loading: false })
          return
        }
        this.setData({ loading: false, error: error.message || '加载考试失败' })
      })
  },

  onRetry() {
    return this.loadExams()
  },

  openExam(event) {
    const examId = event.currentTarget.dataset.id
    const exam = this.data.exams.find((item) => String(item.examId) === String(examId))
    if (!exam) {
      return
    }
    if (exam.state === 'SUBMITTED' && exam.recordId) {
      wx.navigateTo({ url: '/pages/result/result?recordId=' + exam.recordId })
      return
    }
    if (exam.state === 'IN_PROGRESS' && exam.recordId) {
      wx.navigateTo({ url: '/pages/answer/answer?recordId=' + exam.recordId })
      return
    }
    wx.navigateTo({ url: '/pages/detail/detail?examId=' + exam.examId })
  },

  goHistory() {
    wx.navigateTo({ url: '/pages/history/history' })
  }
})
const api = require('../../utils/api')
const auth = require('../../utils/auth')
const format = require('../../utils/format')

Page({
  data: {
    loading: true,
    exams: [],
    error: '',
    user: {}
  },

  onShow() {
    if (!auth.requireLogin()) {
      return
    }
    this.setData({ user: auth.getUser() || {} })
    this.loadExams()
  },

  onPullDownRefresh() {
    this.loadExams().finally(() => wx.stopPullDownRefresh())
  },

  loadExams() {
    this.setData({ loading: true, error: '' })
    return api.listExams(1, 20)
      .then((response) => {
        const exams = (response.data.records || []).map((item) => Object.assign({}, item, {
          stateLabel: format.stateLabel(item.state),
          stateClass: format.stateClass(item.state),
          startText: format.formatTime(item.startTime),
          endText: format.formatTime(item.endTime)
        }))
        this.setData({ loading: false, exams })
      })
      .catch((error) => {
        if (error.statusCode === 401) {
          wx.reLaunch({ url: '/pages/login/login' })
          return
        }
        this.setData({ loading: false, error: error.message || '加载考试失败' })
      })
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
  },

  logout() {
    wx.showModal({
      title: '退出登录',
      content: '确认退出当前学生账号？',
      success: (result) => {
        if (!result.confirm) {
          return
        }
        auth.clearSession()
        wx.reLaunch({ url: '/pages/login/login' })
      }
    })
  }
})

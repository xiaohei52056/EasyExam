const api = require('../../utils/api')
const auth = require('../../utils/auth')
const format = require('../../utils/format')

Page({
  data: {
    examId: null,
    loading: true,
    actionLoading: false,
    error: '',
    exam: null,
    buttonLabel: '加载中',
    buttonDisabled: true
  },

  onLoad(options) {
    if (!auth.requireLogin()) {
      return
    }
    this.setData({ examId: options.examId })
    this.loadExam()
  },

  onShow() {
    if (this.data.examId && auth.getToken()) {
      this.loadExam()
    }
  },

  loadExam() {
    this.setData({ loading: true, error: '' })
    api.examDetail(this.data.examId)
      .then((response) => {
        const exam = this.decorate(response.data)
        this.setData({
          loading: false,
          exam,
          buttonLabel: this.buttonLabel(exam.state),
          buttonDisabled: exam.state === 'NOT_STARTED' || exam.state === 'ENDED'
        })
      })
      .catch((error) => {
        if (error.statusCode === 401) {
          this.setData({ loading: false })
          return
        }
        this.setData({ loading: false, error: error.message || '加载考试详情失败' })
      })
  },

  decorate(exam) {
    return Object.assign({}, exam, {
      stateLabel: format.stateLabel(exam.state),
      stateClass: format.stateClass(exam.state),
      startText: format.formatTime(exam.startTime),
      endText: format.formatTime(exam.endTime),
      deadlineText: format.formatTime(exam.deadline),
      serverText: format.formatTime(exam.serverTime)
    })
  },

  buttonLabel(state) {
    if (state === 'AVAILABLE') {
      return '开始考试'
    }
    if (state === 'IN_PROGRESS') {
      return '继续答题'
    }
    if (state === 'SUBMITTED') {
      return '查看成绩'
    }
    if (state === 'NOT_STARTED') {
      return '尚未开始'
    }
    return '考试已结束'
  },

  action() {
    const exam = this.data.exam
    if (!exam || this.data.actionLoading) {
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
    if (exam.state !== 'AVAILABLE') {
      wx.showToast({ title: this.data.buttonLabel, icon: 'none' })
      return
    }
    this.setData({ actionLoading: true })
    api.startExam(exam.examId)
      .then((response) => {
        this.setData({ actionLoading: false })
        wx.navigateTo({ url: '/pages/answer/answer?recordId=' + response.data.recordId })
      })
      .catch((error) => {
        this.setData({ actionLoading: false })
        if (error.statusCode === 401) {
          return
        }
        wx.showModal({
          title: '无法开始考试',
          content: error.message || '请稍后重试',
          showCancel: false,
          success: () => this.loadExam()
        })
      })
  }
})

const api = require('../../utils/api')
const auth = require('../../utils/auth')
const format = require('../../utils/format')

Page({
  data: {
    loading: true,
    error: '',
    result: null
  },

  onLoad(options) {
    if (!auth.requireLogin()) {
      return
    }
    this.recordId = options && options.recordId
    this.loadResult()
  },

  loadResult() {
    this.setData({ loading: true, error: '' })
    api.getResult(this.recordId)
      .then((response) => {
        const raw = response.data || {}
        const scorePublished = raw.releaseStatus === 'PUBLISHED' && raw.totalScore !== null && raw.totalScore !== undefined
        const scoreState = format.scoreState(raw)
        const result = Object.assign({}, raw, {
          statusLabel: format.statusLabel(raw.status),
          submitText: format.formatTime(raw.submitTime),
          startText: format.formatTime(raw.startTime),
          deadlineText: format.formatTime(raw.deadline),
          scorePublished,
          pendingTitle: scoreState ? scoreState.text : '成绩暂未发布',
          pendingClass: scoreState ? scoreState.className : 'state-progress',
          gradingText: format.gradingLabel(raw.gradingStatus) || (raw.hasManualQuestions ? '待阅卷' : '成绩未发布'),
          releaseText: format.releaseLabel(raw.releaseStatus) || '待发布'
        })
        this.setData({ loading: false, result })
      })
      .catch((error) => {
        if (error.statusCode === 401) {
          this.setData({ loading: false })
          return
        }
        this.setData({ loading: false, error: error.message || '加载成绩失败' })
      })
  },

  goHall() {
    wx.switchTab({ url: '/pages/hall/hall' })
  },

  openReview() {
    if (!this.recordId) {
      return
    }
    wx.navigateTo({ url: '/pages/review/review?recordId=' + this.recordId })
  },

  goHistory() {
    wx.redirectTo({ url: '/pages/history/history' })
  }
})
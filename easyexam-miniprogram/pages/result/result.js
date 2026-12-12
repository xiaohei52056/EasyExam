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
    this.recordId = options.recordId
    this.loadResult()
  },

  loadResult() {
    this.setData({ loading: true, error: '' })
    api.getResult(this.recordId)
      .then((response) => {
        const result = Object.assign({}, response.data, {
          statusLabel: format.statusLabel(response.data.status),
          submitText: format.formatTime(response.data.submitTime),
          startText: format.formatTime(response.data.startTime),
          deadlineText: format.formatTime(response.data.deadline)
        })
        this.setData({ loading: false, result })
      })
      .catch((error) => {
        if (error.statusCode === 401) {
          wx.reLaunch({ url: '/pages/login/login' })
          return
        }
        this.setData({ loading: false, error: error.message || '加载成绩失败' })
      })
  },

  goHall() {
    wx.reLaunch({ url: '/pages/hall/hall' })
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

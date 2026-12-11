const api = require('../../utils/api')
const auth = require('../../utils/auth')
const format = require('../../utils/format')

Page({
  data: {
    loading: true,
    error: '',
    records: []
  },

  onShow() {
    if (!auth.requireLogin()) {
      return
    }
    this.loadHistory()
  },

  onPullDownRefresh() {
    this.loadHistory().finally(() => wx.stopPullDownRefresh())
  },

  loadHistory() {
    this.setData({ loading: true, error: '' })
    return api.history(1, 30)
      .then((response) => {
        const records = (response.data.records || []).map((item) => Object.assign({}, item, {
          statusLabel: format.statusLabel(item.status),
          submitText: format.formatTime(item.submitTime)
        }))
        this.setData({ loading: false, records })
      })
      .catch((error) => {
        if (error.statusCode === 401) {
          wx.reLaunch({ url: '/pages/login/login' })
          return
        }
        this.setData({ loading: false, error: error.message || '加载历史考试失败' })
      })
  },

  openResult(event) {
    wx.navigateTo({ url: '/pages/result/result?recordId=' + event.currentTarget.dataset.id })
  },

  goHall() {
    wx.reLaunch({ url: '/pages/hall/hall' })
  }
})

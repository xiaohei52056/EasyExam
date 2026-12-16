const api = require('../../utils/api')
const auth = require('../../utils/auth')
const format = require('../../utils/format')

function decorateRecord(item) {
  const scoreState = format.examScoreState(item)
  return {
    recordId: item.recordId,
    examTitle: item.examTitle || '考试记录',
    statusLabel: format.statusLabel(item.status),
    submitText: format.formatTime(item.submitTime),
    scoreStateText: scoreState ? scoreState.text : '',
    scoreStateClass: scoreState ? scoreState.className : ''
  }
}

Page({
  data: {
    loading: true,
    error: '',
    records: [],
    user: {}
  },

  onShow() {
    if (!auth.requireLogin()) {
      return
    }
    this.setData({ user: auth.getUser() || {} })
    return this.loadRecent()
  },

  onPullDownRefresh() {
    this.loadRecent().finally(() => wx.stopPullDownRefresh())
  },

  loadRecent() {
    this.setData({ loading: true, error: '' })
    return api.history(1, 3)
      .then((response) => {
        const page = response.data || {}
        const records = (page.records || []).slice(0, 3).map(decorateRecord)
        this.setData({ loading: false, records })
      })
      .catch((error) => {
        if (error.statusCode === 401) {
          this.setData({ loading: false })
          return
        }
        this.setData({ loading: false, error: error.message || '加载学习记录失败' })
      })
  },

  onRetry() {
    return this.loadRecent()
  },

  goHistory() {
    wx.navigateTo({ url: '/pages/history/history' })
  },

  openRecord(event) {
    const recordId = event.currentTarget.dataset.id
    if (!recordId) {
      return
    }
    wx.navigateTo({ url: '/pages/result/result?recordId=' + recordId })
  },

  showBuilding() {
    wx.showToast({ title: '功能建设中', icon: 'none' })
  }
})
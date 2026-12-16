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
        const records = ((response.data && response.data.records) || []).map((item) => {
          const scorePublished = item.releaseStatus === 'PUBLISHED' && item.totalScore !== null && item.totalScore !== undefined
          const scoreState = format.scoreState(item)
          return Object.assign({}, item, {
            statusLabel: format.statusLabel(item.status),
            submitText: format.formatTime(item.submitTime),
            scorePublished,
            scoreStateText: scoreState ? scoreState.text : '成绩未发布',
            scoreStateClass: scoreState ? scoreState.className : 'state-progress',
            scorePendingText: item.gradingStatus === 'PENDING_MANUAL'
              ? '含人工阅卷题，待教师阅卷后发布成绩'
              : '成绩尚未发布，请等待教师发布'
          })
        })
        this.setData({ loading: false, records })
      })
      .catch((error) => {
        if (error.statusCode === 401) {
          this.setData({ loading: false })
          return
        }
        this.setData({ loading: false, error: error.message || '加载历史考试失败' })
      })
  },

  openResult(event) {
    wx.navigateTo({ url: '/pages/result/result?recordId=' + event.currentTarget.dataset.id })
  },

  goHall() {
    wx.switchTab({ url: '/pages/hall/hall' })
  }
})
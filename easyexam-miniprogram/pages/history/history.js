const api = require('../../utils/api')
const auth = require('../../utils/auth')
const format = require('../../utils/format')

const PAGE_SIZE = 20

function decorateRecord(item) {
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
}

function mergeRecords(existing, incoming) {
  const merged = []
  const seen = {}
  ;(existing || []).concat(incoming || []).forEach((item) => {
    if (!item) {
      return
    }
    const key = String(item.recordId)
    if (seen[key]) {
      return
    }
    seen[key] = true
    merged.push(item)
  })
  return merged
}

function hasMorePages(pageData, accumulatedCount, incomingCount, pageSize) {
  const totalValue = Number(pageData.total)
  if (Number.isFinite(totalValue)) {
    return accumulatedCount < totalValue && incomingCount > 0
  }
  const size = Number(pageData.size) || pageSize
  return incomingCount >= size
}

Page({
  data: {
    loading: true,
    error: '',
    records: [],
    page: 0,
    total: 0,
    hasMore: false,
    loadingMore: false,
    loadMoreError: ''
  },

  onLoad() {
    this._requestSeq = 0
  },

  onShow() {
    if (!auth.requireLogin()) {
      return
    }
    return this.loadHistory({ keepData: false })
  },

  onPullDownRefresh() {
    return this.loadHistory({ keepData: true }).finally(() => {
      wx.stopPullDownRefresh()
    })
  },

  onReachBottom() {
    return this.loadMore()
  },

  loadHistory(options) {
    const keepData = !!(options && options.keepData)
    const seq = (this._requestSeq || 0) + 1
    this._requestSeq = seq
    if (keepData) {
      this.setData({ error: '', loadMoreError: '' })
    } else {
      this.setData({ loading: true, error: '', loadingMore: false, loadMoreError: '' })
    }
    return api.history(1, PAGE_SIZE)
      .then((response) => {
        if (seq !== this._requestSeq) {
          return
        }
        const pageData = (response && response.data) || {}
        const rawList = Array.isArray(pageData.records) ? pageData.records : []
        const records = rawList.map(decorateRecord)
        const totalValue = Number(pageData.total)
        const total = Number.isFinite(totalValue) ? totalValue : records.length
        this.setData({
          loading: false,
          error: '',
          records,
          page: 1,
          total,
          hasMore: hasMorePages(pageData, records.length, records.length, PAGE_SIZE),
          loadingMore: false,
          loadMoreError: ''
        })
      })
      .catch((error) => {
        if (seq !== this._requestSeq) {
          return
        }
        if (error && error.statusCode === 401) {
          this.setData({ loading: false })
          return
        }
        const message = (error && error.message) || '加载历史考试失败，请稍后重试'
        if (keepData && this.data.records.length > 0) {
          this.setData({ loading: false })
          wx.showToast({ title: '刷新失败，请稍后重试', icon: 'none' })
          return
        }
        this.setData({
          loading: false,
          error: message,
          records: [],
          page: 0,
          total: 0,
          hasMore: false,
          loadingMore: false,
          loadMoreError: ''
        })
      })
  },

  loadMore() {
    if (this.data.loading || this.data.loadingMore || !this.data.hasMore) {
      return Promise.resolve()
    }
    const seq = this._requestSeq
    const nextPage = (this.data.page || 1) + 1
    this.setData({ loadingMore: true, loadMoreError: '' })
    return api.history(nextPage, PAGE_SIZE)
      .then((response) => {
        if (seq !== this._requestSeq) {
          return
        }
        const pageData = (response && response.data) || {}
        const rawList = Array.isArray(pageData.records) ? pageData.records : []
        const incoming = rawList.map(decorateRecord)
        const records = mergeRecords(this.data.records, incoming)
        const totalValue = Number(pageData.total)
        const total = Number.isFinite(totalValue) ? totalValue : records.length
        this.setData({
          loadingMore: false,
          loadMoreError: '',
          records,
          page: nextPage,
          total,
          hasMore: hasMorePages(pageData, records.length, incoming.length, PAGE_SIZE)
        })
      })
      .catch((error) => {
        if (seq !== this._requestSeq) {
          return
        }
        if (error && error.statusCode === 401) {
          this.setData({ loadingMore: false })
          return
        }
        this.setData({
          loadingMore: false,
          loadMoreError: (error && error.message) || '加载更多失败，请重试'
        })
      })
  },

  onRetry() {
    return this.loadHistory({ keepData: false })
  },

  onRetryLoadMore() {
    return this.loadMore()
  },

  openResult(event) {
    const recordId = event && event.currentTarget && event.currentTarget.dataset
      ? event.currentTarget.dataset.id
      : ''
    if (!recordId) {
      return
    }
    wx.navigateTo({ url: '/pages/result/result?recordId=' + encodeURIComponent(recordId) })
  },

  goHall() {
    wx.switchTab({ url: '/pages/hall/hall' })
  }
})
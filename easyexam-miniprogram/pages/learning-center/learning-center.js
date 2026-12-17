const api = require('../../utils/api')
const auth = require('../../utils/auth')
const nav = require('../../utils/nav')
const score = require('../../utils/score')

const PAGE_SIZE = 10

function mergeRecords(existing, incoming) {
  const merged = []
  const seen = {}
  existing.concat(incoming).forEach((item) => {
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

function hasMorePages(pageData, currentPage, accumulatedCount, incomingCount, pageSize) {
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
    loadMoreError: '',
    user: {}
  },

  onLoad() {
    this.pageSize = PAGE_SIZE
    this._requestSeq = 0
    this._navLocks = {}
  },

  onShow() {
    if (!auth.requireLogin()) {
      return
    }
    this.setData({ user: auth.getUser() || {} })
    return this.loadFirst({ keepData: false })
  },

  onPullDownRefresh() {
    return this.loadFirst({ keepData: true }).finally(() => {
      wx.stopPullDownRefresh()
    })
  },

  onReachBottom() {
    return this.loadMore()
  },

  loadFirst(options) {
    const keepData = !!(options && options.keepData)
    const seq = (this._requestSeq || 0) + 1
    this._requestSeq = seq
    if (keepData) {
      this.setData({ error: '', loadMoreError: '' })
    } else {
      this.setData({ loading: true, error: '', loadMoreError: '', loadingMore: false })
    }
    return api.history(1, this.pageSize || PAGE_SIZE)
      .then((response) => {
        if (seq !== this._requestSeq) {
          return null
        }
        const pageData = response && response.data ? response.data : {}
        const rawList = Array.isArray(pageData.records) ? pageData.records : []
        const records = rawList.map(score.decorateHistoryRecord).filter(Boolean)
        const totalValue = Number(pageData.total)
        const total = Number.isFinite(totalValue) ? totalValue : records.length
        const hasMore = hasMorePages(pageData, 1, records.length, records.length, this.pageSize || PAGE_SIZE)
        this.setData({
          loading: false,
          error: '',
          records,
          page: 1,
          total,
          hasMore,
          loadingMore: false,
          loadMoreError: ''
        })
        return null
      })
      .catch((error) => {
        if (seq !== this._requestSeq) {
          return
        }
        if (error && error.statusCode === 401) {
          this.setData({ loading: false })
          return
        }
        const message = (error && error.message) || '加载成绩记录失败，请稍后重试'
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
    const nextPage = this.data.page + 1
    this.setData({ loadingMore: true, loadMoreError: '' })
    return api.history(nextPage, this.pageSize || PAGE_SIZE)
      .then((response) => {
        if (seq !== this._requestSeq) {
          return null
        }
        const pageData = response && response.data ? response.data : {}
        const rawList = Array.isArray(pageData.records) ? pageData.records : []
        const incoming = rawList.map(score.decorateHistoryRecord).filter(Boolean)
        const records = mergeRecords(this.data.records, incoming)
        const totalValue = Number(pageData.total)
        const total = Number.isFinite(totalValue) ? totalValue : records.length
        const hasMore = hasMorePages(pageData, nextPage, records.length, incoming.length, this.pageSize || PAGE_SIZE)
        this.setData({
          loadingMore: false,
          loadMoreError: '',
          records,
          page: nextPage,
          total,
          hasMore
        })
        return null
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
    return this.loadFirst({ keepData: false })
  },

  onRetryLoadMore() {
    return this.loadMore()
  },

  openRecord(event) {
    const dataset = (event && event.currentTarget && event.currentTarget.dataset) || {}
    const recordId = dataset.id
    if (!recordId) {
      return
    }
    const item = this.data.records.find((record) => String(record.recordId) === String(recordId))
    if (!item) {
      return
    }
    const url = item.published
      ? '/pages/score-detail/score-detail?recordId=' + encodeURIComponent(item.recordId)
      : '/pages/result/result?recordId=' + encodeURIComponent(item.recordId)
    nav.navigateTo(this, 'record-' + item.recordId, url)
  },

  goHistory() {
    nav.navigateTo(this, 'history', '/pages/history/history')
  },

  goCalendar() {
    nav.navigateTo(this, 'calendar', '/pages/exam-calendar/exam-calendar')
  },

  goHall() {
    wx.switchTab({ url: '/pages/hall/hall' })
  },

  goProfile() {
    wx.switchTab({ url: '/pages/profile/profile' })
  }
})
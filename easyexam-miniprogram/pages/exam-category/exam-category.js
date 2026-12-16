const auth = require('../../utils/auth')
const examList = require('../../utils/exam-list')

function decodeTitle(value) {
  if (!value) {
    return ''
  }
  try {
    return decodeURIComponent(String(value)).slice(0, 30)
  } catch (e) {
    return String(value).slice(0, 30)
  }
}

Page({
  data: {
    category: 'all',
    title: '全部考试'
  },

  onLoad(options) {
    this._userReady = false
    this._pageReady = false
    if (!auth.requireLogin()) {
      return
    }
    const rawCategory = options && options.category !== undefined ? String(options.category) : 'all'
    const category = examList.normalizeCategory(rawCategory)
    const queryTitle = rawCategory === category ? decodeTitle(options && options.title) : ''
    const title = queryTitle || examList.categoryTitle(category)
    this._userReady = true
    this.setData({ category, title })
  },

  onShow() {
    if (!auth.requireLogin()) {
      return
    }
    this._userReady = true
    return this.syncBrowserOnShow()
  },

  onReady() {
    this._pageReady = true
    return this.syncBrowserOnShow()
  },

  syncBrowserOnShow() {
    if (!this._userReady || !this._pageReady) {
      return null
    }
    const browser = this.selectComponent('#examBrowser')
    if (!browser) {
      return null
    }
    return browser.ensureLoaded()
  },

  onPullDownRefresh() {
    const browser = this.selectComponent('#examBrowser')
    if (!browser) {
      wx.stopPullDownRefresh()
      return Promise.resolve(false)
    }
    const finish = () => wx.stopPullDownRefresh()
    return browser.refresh().then(finish, finish)
  },

  refreshList() {
    const browser = this.selectComponent('#examBrowser')
    if (!browser) {
      return Promise.resolve(false)
    }
    return browser.refresh()
  },

  goHall() {
    wx.switchTab({ url: '/pages/hall/hall' })
  }
})
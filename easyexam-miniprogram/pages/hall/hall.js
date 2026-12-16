const auth = require('../../utils/auth')
const examList = require('../../utils/exam-list')

Page({
  data: {
    user: {},
    displayName: '同学'
  },

  onLoad() {
    this._userReady = false
    this._pageReady = false
    this._activeCategory = 'all'
  },

  onShow() {
    if (!auth.requireLogin()) {
      return
    }
    const user = auth.getUser() || {}
    this._userReady = true
    this.setData({
      user,
      displayName: user.realName || user.username || '同学'
    })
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
    const app = getApp()
    const globalData = app && app.globalData ? app.globalData : null
    if (globalData && globalData.examListDirty) {
      globalData.examListDirty = false
      return browser.refresh()
    }
    return browser.ensureLoaded()
  },

  onCategoryChange(event) {
    if (event && event.detail) {
      this._activeCategory = examList.normalizeCategory(event.detail.category)
    }
  },

  onOpenCategory(event) {
    const detail = (event && event.detail) || {}
    const category = examList.normalizeCategory(detail.category)
    const title = detail.title || examList.categoryTitle(category)
    wx.navigateTo({
      url: '/pages/exam-category/exam-category?category=' + encodeURIComponent(category) + '&title=' + encodeURIComponent(title)
    })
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

  refreshExams() {
    const browser = this.selectComponent('#examBrowser')
    if (!browser) {
      return Promise.resolve(false)
    }
    return browser.refresh()
  },

  goHistory() {
    wx.navigateTo({ url: '/pages/history/history' })
  },

  goCalendar() {
    wx.navigateTo({ url: '/pages/exam-calendar/exam-calendar' })
  }
})
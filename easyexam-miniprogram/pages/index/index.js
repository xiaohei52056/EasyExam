const auth = require('../../utils/auth')

Page({
  onLoad() {
    if (auth.getToken()) {
      wx.reLaunch({ url: '/pages/hall/hall' })
      return
    }
    wx.reLaunch({ url: '/pages/login/login' })
  }
})

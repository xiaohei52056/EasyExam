const auth = require('../../utils/auth')

Page({
  onLoad() {
    if (auth.getToken()) {
      wx.switchTab({ url: auth.HOME_URL })
      return
    }
    wx.reLaunch({ url: '/pages/login/login' })
  }
})

const TOKEN_KEY = 'easyexam_token'
const USER_KEY = 'easyexam_user'

function getToken() {
  return wx.getStorageSync(TOKEN_KEY) || ''
}

function getUser() {
  return wx.getStorageSync(USER_KEY) || null
}

function setSession(loginData) {
  wx.setStorageSync(TOKEN_KEY, loginData.token)
  wx.setStorageSync(USER_KEY, loginData.user || {})
}

function clearSession() {
  wx.removeStorageSync(TOKEN_KEY)
  wx.removeStorageSync(USER_KEY)
}

function requireLogin() {
  if (getToken()) {
    return true
  }
  wx.reLaunch({ url: '/pages/login/login' })
  return false
}

module.exports = {
  TOKEN_KEY,
  USER_KEY,
  getToken,
  getUser,
  setSession,
  clearSession,
  requireLogin
}

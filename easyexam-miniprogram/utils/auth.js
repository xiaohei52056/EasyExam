const answerSession = require('./answer-session')

const TOKEN_KEY = 'easyexam_token'
const USER_KEY = 'easyexam_user'

const LOGIN_ROUTE = 'pages/login/login'
const LOGIN_URL = '/pages/login/login'
const HOME_URL = '/pages/home/home'

let redirectingToLogin = false
let redirectResetTimer = null

function getToken() {
  return wx.getStorageSync(TOKEN_KEY) || ''
}

function getUser() {
  return wx.getStorageSync(USER_KEY) || null
}

function setUser(user) {
  wx.setStorageSync(USER_KEY, user || {})
  return user || {}
}

function resetRedirectState() {
  redirectingToLogin = false
  if (redirectResetTimer) {
    clearTimeout(redirectResetTimer)
    redirectResetTimer = null
  }
}

function setSession(loginData) {
  if (!loginData || !loginData.token) {
    throw new Error('登录响应缺少令牌')
  }
  wx.setStorageSync(TOKEN_KEY, loginData.token)
  wx.setStorageSync(USER_KEY, loginData.user || {})
  resetRedirectState()
}

function clearSession() {
  wx.removeStorageSync(TOKEN_KEY)
  wx.removeStorageSync(USER_KEY)
  // A2-5：登出或 Token 失效时清理全部考试临时缓存，防止跨账号残留。
  answerSession.clearAllTemp()
}

function getCurrentRoute() {
  try {
    if (typeof getCurrentPages !== 'function') {
      return ''
    }
    const pages = getCurrentPages()
    if (!pages || !pages.length) {
      return ''
    }
    const top = pages[pages.length - 1]
    return (top && (top.route || top.__route__)) || ''
  } catch (error) {
    return ''
  }
}

function isLoginPage() {
  return getCurrentRoute() === LOGIN_ROUTE
}

function redirectToLogin() {
  if (isLoginPage() || redirectingToLogin) {
    return false
  }
  redirectingToLogin = true
  wx.reLaunch({
    url: LOGIN_URL,
    complete() {
      if (redirectResetTimer) {
        clearTimeout(redirectResetTimer)
      }
      // 等页面栈完成切换后再释放，避免同一批并发 401 重复触发 reLaunch。
      redirectResetTimer = setTimeout(() => {
        redirectResetTimer = null
        redirectingToLogin = false
      }, 300)
    }
  })
  return true
}

function handleUnauthorized() {
  clearSession()
  return redirectToLogin()
}

function requireLogin() {
  if (getToken()) {
    return true
  }
  clearSession()
  redirectToLogin()
  return false
}

module.exports = {
  TOKEN_KEY,
  USER_KEY,
  LOGIN_ROUTE,
  LOGIN_URL,
  HOME_URL,
  getToken,
  getUser,
  setUser,
  setSession,
  clearSession,
  getCurrentRoute,
  isLoginPage,
  resetRedirectState,
  redirectToLogin,
  handleUnauthorized,
  requireLogin
}
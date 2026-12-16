const api = require('../../utils/api')
const auth = require('../../utils/auth')
const format = require('../../utils/format')

function buildUserView(user) {
  const current = user || {}
  const name = current.realName || current.username || '同学'
  return {
    displayName: name,
    avatarText: name.slice(0, 1),
    realName: current.realName || '未填写',
    username: current.username || '-',
    roleLabel: format.roleLabel(current.role),
    userId: current.id !== undefined && current.id !== null ? String(current.id) : '-'
  }
}

Page({
  data: {
    loadingMe: false,
    loggingOut: false,
    error: '',
    hasUser: false,
    user: {},
    userView: buildUserView({})
  },

  onShow() {
    if (!auth.requireLogin()) {
      return
    }
    const cached = auth.getUser()
    if (cached && (cached.username || cached.realName || cached.id)) {
      this.setData({
        user: cached,
        userView: buildUserView(cached),
        hasUser: true
      })
    }
    return this.loadMe()
  },

  onPullDownRefresh() {
    this.loadMe().finally(() => wx.stopPullDownRefresh())
  },

  loadMe() {
    if (this.data.loadingMe) {
      return Promise.resolve()
    }
    this.setData({ loadingMe: true, error: '' })
    return api.getMe()
      .then((response) => {
        const user = response.data || {}
        auth.setUser(user)
        this.setData({
          loadingMe: false,
          error: '',
          user,
          userView: buildUserView(user),
          hasUser: true
        })
      })
      .catch((error) => {
        if (error.statusCode === 401) {
          this.setData({ loadingMe: false })
          return
        }
        this.setData({
          loadingMe: false,
          error: error.message || '加载个人信息失败'
        })
      })
  },

  retryMe() {
    if (this.data.loadingMe) {
      return
    }
    return this.loadMe()
  },

  showProfileBuilding() {
    wx.showToast({ title: '个人资料编辑功能建设中', icon: 'none' })
  },

  showHelpBuilding() {
    wx.showToast({ title: '设置与帮助功能建设中', icon: 'none' })
  },

  logout() {
    if (this.data.loggingOut) {
      return
    }
    this.setData({ loggingOut: true })

    const finishLocalLogout = () => {
      auth.clearSession()
      this.setData({ loggingOut: false, hasUser: false, user: {}, userView: buildUserView({}) })
      auth.redirectToLogin()
    }

    api.logout()
      .then(finishLocalLogout)
      .catch((error) => {
        if (error && error.statusCode === 401) {
          // request 层已统一清理本地会话并触发单次登录页跳转，这里兜底清一次本地会话。
          auth.clearSession()
          this.setData({ loggingOut: false })
          return
        }
        // 服务端 logout 仅作确认；即使接口失败，也必须可靠清理本地会话并返回登录页。
        finishLocalLogout()
      })
  }
})
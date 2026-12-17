const api = require('../../utils/api')
const auth = require('../../utils/auth')
const format = require('../../utils/format')
const session = require('../../utils/answer-session')

function buildUserView(user) {
  const current = user || {}
  const name = current.realName || current.username || '同学'
  return {
    displayName: name,
    avatarText: name.slice(0, 1),
    realName: current.realName || '未填写',
    username: current.username || '-',
    roleLabel: format.roleLabel(current.role)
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

  showHelp() {
    wx.showModal({
      title: '使用帮助',
      content: '1. 在考试大厅选择可参加的考试，核对信息后开始作答。\n2. 答题过程会自动保存，退出后重新进入可继续作答。\n3. 交卷后答案不可修改，成绩在教师发布后查看。\n4. 如无法登录或遇异常，请联系任课教师。',
      showCancel: false,
      confirmText: '知道了'
    })
  },

  clearLocalCache() {
    wx.showModal({
      title: '清除本地缓存',
      content: '将清除本机暂存的答题草稿和题目标记，不会退出登录，也不影响已保存到系统的答案。',
      confirmText: '清除',
      cancelText: '取消',
      success: (res) => {
        if (!res || !res.confirm) {
          return
        }
        session.clearAllTemp()
        wx.showToast({ title: '本地缓存已清除', icon: 'success' })
      }
    })
  },

  showAbout() {
    wx.showModal({
      title: '关于考易通',
      content: '考易通学生端 1.1.0\n用于在线考试、答题保存、成绩查询与历史答题查看。',
      showCancel: false,
      confirmText: '知道了'
    })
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
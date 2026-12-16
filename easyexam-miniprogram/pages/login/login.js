const api = require('../../utils/api')
const auth = require('../../utils/auth')

Page({
  data: {
    username: 'student01',
    password: '',
    loading: false,
    error: ''
  },

  onLoad() {
    if (auth.getToken()) {
      wx.switchTab({ url: auth.HOME_URL })
    }
  },

  bindUsername(event) {
    this.setData({ username: event.detail.value })
  },

  bindPassword(event) {
    this.setData({ password: event.detail.value })
  },

  submit() {
    if (this.data.loading) {
      return
    }
    const username = (this.data.username || '').trim()
    const password = this.data.password || ''
    if (!username || !password) {
      this.setData({ error: '请输入用户名和密码' })
      return
    }
    this.setData({ loading: true, error: '' })
    api.login(username, password)
      .then((response) => {
        const user = response.data.user || {}
        if (user.role !== 'STUDENT') {
          this.setData({ loading: false, error: '该账号不是学生账号' })
          return
        }
        auth.setSession(response.data)
        wx.switchTab({ url: auth.HOME_URL })
      })
      .catch((error) => {
        this.setData({ loading: false, error: error.message || '登录失败' })
      })
  }
})

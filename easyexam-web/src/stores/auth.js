import { defineStore } from 'pinia'
import * as authApi from '../api/auth'
import { TOKEN_KEY, USER_KEY } from '../api/http'

function readStoredUser() {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY) || 'null')
  } catch {
    return null
  }
}

export const useAuthStore = defineStore('auth', {
  state: () => ({
    token: localStorage.getItem(TOKEN_KEY) || '',
    user: readStoredUser(),
    loading: false
  }),

  getters: {
    isAuthenticated: (state) => Boolean(state.token),
    isTeacher: (state) => state.user?.role === 'TEACHER'
  },

  actions: {
    async login(username, password) {
      this.loading = true
      this.clearSession()
      try {
        const body = await authApi.login({ username, password })
        const data = body.data
        if (data.user.role !== 'TEACHER') {
          throw new Error('该账号不是教师，无法登录管理端')
        }
        this.token = data.token
        this.user = data.user
        localStorage.setItem(TOKEN_KEY, data.token)
        localStorage.setItem(USER_KEY, JSON.stringify(data.user))
        return data.user
      } finally {
        this.loading = false
      }
    },

    async fetchMe() {
      if (!this.token) {
        throw new Error('未登录')
      }
      const body = await authApi.me()
      if (body.data.role !== 'TEACHER') {
        this.clearSession()
        throw new Error('该账号没有教师权限')
      }
      this.user = body.data
      localStorage.setItem(USER_KEY, JSON.stringify(this.user))
      return this.user
    },

    async restore() {
      if (!this.token) {
        return
      }
      try {
        await this.fetchMe()
      } catch {
        this.clearSession()
      }
    },

    async logout() {
      try {
        if (this.token) {
          await authApi.logout()
        }
      } catch {
        // 本地退出优先；后端 Token 无状态，不依赖退出接口成功。
      } finally {
        this.clearSession()
      }
    },

    clearSession() {
      this.token = ''
      this.user = null
      localStorage.removeItem(TOKEN_KEY)
      localStorage.removeItem(USER_KEY)
    }
  }
})

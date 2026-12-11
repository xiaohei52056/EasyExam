import { defineStore } from 'pinia'
import http from '../api/http'

export const useAppStore = defineStore('app', {
  state: () => ({
    loading: false,
    backend: null,
    database: null,
    error: '',
    lastCheckedAt: ''
  }),

  actions: {
    async checkHealth() {
      this.loading = true
      this.error = ''
      try {
        const [health, database] = await Promise.all([
          http.get('/health'),
          http.get('/health/db')
        ])
        this.backend = health.data
        this.database = database.data
        this.lastCheckedAt = new Date().toLocaleString('zh-CN', { hour12: false })
      } catch (error) {
        this.error = error?.message || '无法连接后端服务'
        this.backend = null
        this.database = null
      } finally {
        this.loading = false
      }
    }
  }
})

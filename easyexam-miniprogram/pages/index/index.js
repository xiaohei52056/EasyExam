const { request } = require('../../utils/request')

Page({
  data: {
    loading: false,
    hasBackend: false,
    hasDatabase: false,
    backend: {},
    database: {},
    error: ''
  },

  onLoad() {
    this.checkHealth()
  },

  checkHealth() {
    this.setData({ loading: true, error: '' })

    Promise.all([
      request({ url: '/api/health' }),
      request({ url: '/api/health/db' })
    ])
      .then(([health, database]) => {
        this.setData({
          loading: false,
          hasBackend: true,
          hasDatabase: true,
          backend: health.data || {},
          database: database.data || {}
        })
      })
      .catch((error) => {
        this.setData({
          loading: false,
          hasBackend: false,
          hasDatabase: false,
          error: error.message || '连接后端失败'
        })
      })
  }
})

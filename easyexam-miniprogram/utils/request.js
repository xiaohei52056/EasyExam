function request(options) {
  const app = getApp()
  const baseUrl = app.globalData.apiBaseUrl
  const method = options.method || 'GET'
  const data = options.data || {}
  const header = options.header || {}

  return new Promise((resolve, reject) => {
    wx.request({
      url: baseUrl + options.url,
      method,
      data,
      header: Object.assign({ 'Content-Type': 'application/json' }, header),
      success(res) {
        const body = res.data || {}
        if (res.statusCode >= 200 && res.statusCode < 300 && body.code === 0) {
          resolve(body)
          return
        }
        reject(new Error(body.message || ('HTTP ' + res.statusCode)))
      },
      fail(err) {
        reject(new Error(err.errMsg || '网络请求失败'))
      }
    })
  })
}

module.exports = {
  request
}

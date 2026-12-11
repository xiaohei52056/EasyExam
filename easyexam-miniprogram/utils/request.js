const { getToken } = require('./auth')

function request(options) {
  const app = getApp()
  const baseUrl = app.globalData.apiBaseUrl
  const method = options.method || 'GET'
  const data = options.data || {}
  const header = Object.assign({ 'Content-Type': 'application/json' }, options.header || {})
  const token = getToken()
  if (token) {
    header.Authorization = 'Bearer ' + token
  }

  return new Promise((resolve, reject) => {
    wx.request({
      url: baseUrl + options.url,
      method,
      data,
      header,
      success(res) {
        const body = res.data || {}
        if (res.statusCode >= 200 && res.statusCode < 300 && body.code === 0) {
          resolve(body)
          return
        }
        const error = new Error(body.message || ('HTTP ' + res.statusCode))
        error.statusCode = res.statusCode
        error.code = body.code
        if (res.statusCode === 401) {
          wx.removeStorageSync('easyexam_token')
          wx.removeStorageSync('easyexam_user')
        }
        reject(error)
      },
      fail(err) {
        const error = new Error(err.errMsg || '网络请求失败')
        error.network = true
        reject(error)
      }
    })
  })
}

module.exports = {
  request
}

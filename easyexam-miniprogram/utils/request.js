const auth = require('./auth')

const DEFAULT_TIMEOUT = 10000

const STATUS_MESSAGES = {
  400: '请求参数有误，请检查后重试',
  401: '登录已失效，请重新登录',
  403: '无权访问该内容',
  404: '请求的内容不存在',
  409: '当前操作与业务状态冲突',
  500: '服务器开小差了，请稍后重试',
  502: '服务器开小差了，请稍后重试',
  503: '服务器开小差了，请稍后重试',
  504: '服务器开小差了，请稍后重试'
}

function fallbackMessage(statusCode) {
  if (STATUS_MESSAGES[statusCode]) {
    return STATUS_MESSAGES[statusCode]
  }
  if (statusCode >= 500) {
    return '服务器开小差了，请稍后重试'
  }
  return '请求失败（HTTP ' + statusCode + '）'
}

function buildHttpError(res) {
  const statusCode = res.statusCode
  const body = res.data && typeof res.data === 'object' ? res.data : {}
  const error = new Error(body.message || fallbackMessage(statusCode))
  error.statusCode = statusCode
  error.code = body.code
  error.businessMessage = body.message || ''
  return error
}

function buildNetworkError(err) {
  const rawMessage = (err && err.errMsg) || ''
  const timeout = /timeout/i.test(rawMessage)
  const error = new Error(timeout
    ? '网络连接超时，请检查网络后重试'
    : '网络连接失败，请检查网络或服务是否可用')
  error.network = true
  error.timeout = timeout
  error.rawMessage = rawMessage
  return error
}

function request(options) {
  const app = getApp()
  const baseUrl = app.globalData.apiBaseUrl
  const method = options.method || 'GET'
  const data = options.data || {}
  const header = Object.assign({ 'Content-Type': 'application/json' }, options.header || {})
  const token = auth.getToken()
  if (token) {
    header.Authorization = 'Bearer ' + token
  }

  return new Promise((resolve, reject) => {
    wx.request({
      url: baseUrl + options.url,
      method,
      data,
      header,
      timeout: options.timeout || DEFAULT_TIMEOUT,
      success(res) {
        const body = res.data && typeof res.data === 'object' ? res.data : {}
        if (res.statusCode >= 200 && res.statusCode < 300 && body.code === 0) {
          resolve(body)
          return
        }
        const error = buildHttpError(res)
        if (res.statusCode === 401) {
          error.handled401 = true
          auth.handleUnauthorized()
        }
        reject(error)
      },
      fail(err) {
        reject(buildNetworkError(err))
      }
    })
  })
}

module.exports = {
  request,
  DEFAULT_TIMEOUT,
  STATUS_MESSAGES,
  fallbackMessage,
  buildHttpError,
  buildNetworkError
}
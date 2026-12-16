const { request, buildNetworkError } = require('./request')
const auth = require('./auth')

function login(username, password) {
  return request({
    url: '/api/auth/login',
    method: 'POST',
    data: { username, password }
  })
}

function getMe() {
  return request({ url: '/api/auth/me' })
}

function logout() {
  return request({ url: '/api/auth/logout', method: 'POST' })
}

function listExams(page, size) {
  return request({
    url: '/api/student/exams?page=' + (page || 1) + '&size=' + (size || 20)
  })
}

function examDetail(examId) {
  return request({ url: '/api/student/exams/' + examId })
}

function startExam(examId) {
  return request({ url: '/api/student/exams/' + examId + '/start', method: 'POST' })
}

function getRecord(recordId) {
  return request({ url: '/api/student/exam-records/' + recordId })
}

function saveAnswers(recordId, answers) {
  return request({
    url: '/api/student/exam-records/' + recordId + '/answers',
    method: 'PUT',
    data: { answers }
  })
}

function submitExam(recordId) {
  return request({ url: '/api/student/exam-records/' + recordId + '/submit', method: 'POST' })
}

function getResult(recordId) {
  return request({ url: '/api/student/exam-records/' + recordId + '/result' })
}

function getReview(recordId) {
  return request({ url: '/api/student/exam-records/' + recordId + '/review' })
}

function history(page, size) {
  return request({
    url: '/api/student/history?page=' + (page || 1) + '&size=' + (size || 20)
  })
}

function deleteFile(fileKey) {
  return request({
    url: '/api/files/' + encodeURIComponent(fileKey),
    method: 'DELETE'
  })
}

function uploadFile(filePath, kind) {
  return new Promise((resolve, reject) => {
    const app = getApp()
    const baseUrl = app.globalData.apiBaseUrl
    const token = auth.getToken()
    const header = {}
    if (token) {
      header.Authorization = 'Bearer ' + token
    }
    const kindQuery = kind ? '?kind=' + encodeURIComponent(kind) : ''
    wx.uploadFile({
      url: baseUrl + '/api/files' + kindQuery,
      filePath,
      name: 'file',
      header,
      timeout: 30000,
      success(res) {
        const statusCode = res.statusCode
        let body = {}
        if (res.data && typeof res.data === 'object') {
          body = res.data
        } else if (typeof res.data === 'string' && res.data) {
          try {
            body = JSON.parse(res.data) || {}
          } catch (error) {
            body = {}
          }
        }
        if (statusCode >= 200 && statusCode < 300 && body.code === 0) {
          resolve(body)
          return
        }
        const err = new Error(body.message || ('文件上传失败（HTTP ' + statusCode + '）'))
        err.statusCode = statusCode
        err.code = body.code
        err.businessMessage = body.message || ''
        if (statusCode === 401) {
          err.handled401 = true
          auth.handleUnauthorized()
        }
        reject(err)
      },
      fail(err) {
        reject(buildNetworkError(err))
      }
    })
  })
}

const DOWNLOAD_STATUS_MESSAGES = {
  400: '附件参数有误',
  401: '登录已失效，请重新登录',
  403: '附件下载失败：无权访问该附件',
  404: '附件不存在或无权访问',
  409: '附件当前不可用',
  500: '附件下载失败，请稍后重试',
  502: '附件下载失败，请稍后重试',
  503: '附件下载失败，请稍后重试',
  504: '附件下载失败，请稍后重试'
}

function downloadMessage(statusCode) {
  if (DOWNLOAD_STATUS_MESSAGES[statusCode]) {
    return DOWNLOAD_STATUS_MESSAGES[statusCode]
  }
  if (statusCode >= 500) {
    return '附件下载失败，请稍后重试'
  }
  return '附件下载失败（HTTP ' + statusCode + '）'
}

function downloadFile(fileKey) {
  return new Promise((resolve, reject) => {
    const key = fileKey === null || fileKey === undefined ? '' : String(fileKey).trim()
    if (!key) {
      const err = new Error('附件标识缺失')
      err.statusCode = 400
      reject(err)
      return
    }
    const app = getApp()
    const baseUrl = app.globalData.apiBaseUrl
    const token = auth.getToken()
    const header = {}
    if (token) {
      header.Authorization = 'Bearer ' + token
    }
    wx.downloadFile({
      url: baseUrl + '/api/files/' + encodeURIComponent(key),
      header,
      timeout: 30000,
      success(res) {
        const statusCode = res.statusCode
        if (statusCode >= 200 && statusCode < 300 && res.tempFilePath) {
          resolve(res.tempFilePath)
          return
        }
        const err = new Error(downloadMessage(statusCode))
        err.statusCode = statusCode
        if (statusCode === 401) {
          err.handled401 = true
          auth.handleUnauthorized()
        } else if (statusCode >= 200 && statusCode < 300) {
          err.message = '附件下载失败，未获取到临时文件'
        }
        reject(err)
      },
      fail(err) {
        reject(buildNetworkError(err))
      }
    })
  })
}

module.exports = {
  login,
  getMe,
  logout,
  listExams,
  examDetail,
  startExam,
  getRecord,
  saveAnswers,
  submitExam,
  getResult,
  getReview,
  history,
  uploadFile,
  deleteFile,
  downloadFile
}
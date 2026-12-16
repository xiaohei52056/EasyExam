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
  deleteFile
}
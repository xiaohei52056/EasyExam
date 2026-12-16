const { request } = require('./request')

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
  history
}
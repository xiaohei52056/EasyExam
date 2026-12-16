import http from './http'

export function listGradingExams() {
  return http.get('/grading/exams')
}

export function gradeAnswer(examId, recordId, questionId, data) {
  return http.put(`/exams/${examId}/records/${recordId}/answers/${questionId}/grade`, data)
}

export function releaseExamRecord(examId, recordId) {
  return http.post(`/exams/${examId}/records/${recordId}/release`)
}

export function releaseExamResults(examId) {
  return http.post(`/exams/${examId}/release-results`)
}

export function getGradingAttachment(fileKey) {
  return http.get(`/grading/attachments/${encodeURIComponent(fileKey)}`, {
    responseType: 'blob',
    timeout: 60000
  })
}

export function listExamRecords(examId, params) {
  return http.get(`/exams/${examId}/records`, { params })
}

export function getExamRecord(examId, recordId) {
  return http.get(`/exams/${examId}/records/${recordId}`)
}

export function getExamStatistics(examId) {
  return http.get(`/exams/${examId}/statistics`)
}

export function exportExamRecords(examId, params) {
  return http.get(`/exams/${examId}/records/export`, {
    params,
    responseType: 'blob',
    timeout: 60000
  })
}
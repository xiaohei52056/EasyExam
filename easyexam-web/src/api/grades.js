import http from './http'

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

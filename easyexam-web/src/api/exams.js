import http from './http'

export function listExams(params) {
  return http.get('/exams', { params })
}

export function getExam(id) {
  return http.get(`/exams/${id}`)
}

export function createExam(data) {
  return http.post('/exams', data)
}

export function updateExam(id, data) {
  return http.put(`/exams/${id}`, data)
}

export function publishExam(id) {
  return http.post(`/exams/${id}/publish`)
}

export function closeExam(id) {
  return http.post(`/exams/${id}/close`)
}

export function copyExam(id) {
  return http.post(`/exams/${id}/copy`)
}

export function deleteExam(id) {
  return http.delete(`/exams/${id}`)
}

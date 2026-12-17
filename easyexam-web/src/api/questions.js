import http from './http'

export function listQuestions(params) {
  return http.get('/questions', { params })
}

export function createQuestion(data) {
  return http.post('/questions', data)
}

export function getQuestion(id) {
  return http.get(`/questions/${id}`)
}

export function updateQuestion(id, data) {
  return http.put(`/questions/${id}`, data)
}

export function correctQuestionAnswer(id, data) {
  return http.put(`/questions/${id}/answer`, data)
}

export function updateQuestionStatus(id, status) {
  return http.patch(`/questions/${id}/status`, null, { params: { status } })
}

export function deleteQuestion(id) {
  return http.delete(`/questions/${id}`)
}

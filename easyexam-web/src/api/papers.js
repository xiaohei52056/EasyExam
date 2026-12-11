import http from './http'

export function listPapers(params) {
  return http.get('/papers', { params })
}

export function getPaper(id) {
  return http.get(`/papers/${id}`)
}

export function createPaper(data) {
  return http.post('/papers', data)
}

export function updatePaper(id, data) {
  return http.put(`/papers/${id}`, data)
}

export function deletePaper(id) {
  return http.delete(`/papers/${id}`)
}

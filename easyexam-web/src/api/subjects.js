import http from './http'

export function listSubjects(params) {
  return http.get('/subjects', { params })
}

export function createSubject(data) {
  return http.post('/subjects', data)
}

export function updateSubject(id, data) {
  return http.put(`/subjects/${id}`, data)
}

export function deleteSubject(id) {
  return http.delete(`/subjects/${id}`)
}

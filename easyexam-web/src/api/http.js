import axios from 'axios'

export const TOKEN_KEY = 'easyexam_token'
export const USER_KEY = 'easyexam_user'

const http = axios.create({
  baseURL: '/api',
  timeout: 10000
})

http.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY)
  const isLogin = config.url?.includes('/auth/login')
  if (token && !isLogin) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

http.interceptors.response.use(
  (response) => {
    if (response.config?.responseType === 'blob') {
      return response
    }
    const body = response.data
    if (body && typeof body.code === 'number' && body.code !== 0) {
      return Promise.reject(createHttpError(body.message || '请求失败', {
        status: response.status,
        code: body.code
      }))
    }
    return body
  },
  async (error) => {
    const status = error.response?.status
    const body = error.response?.data
    const isLogin = error.config?.url?.includes('/auth/login')

    if (status === 401 && !isLogin) {
      localStorage.removeItem(TOKEN_KEY)
      localStorage.removeItem(USER_KEY)
      if (!window.location.pathname.startsWith('/login')) {
        const redirect = encodeURIComponent(window.location.pathname + window.location.search)
        window.location.href = `/login?redirect=${redirect}`
      }
    }

    let message = body?.message || error.message || '网络请求失败'
    if (body instanceof Blob) {
      try {
        const text = await body.text()
        const parsed = JSON.parse(text)
        message = parsed?.message || message
      } catch {
        // 非 JSON 错误体沿用 axios 的原始错误信息
      }
    }
    return Promise.reject(createHttpError(message, {
      status,
      code: body?.code ?? status,
      backendMessage: body?.message || ''
    }))
  }
)

function createHttpError(message, { status, code, backendMessage } = {}) {
  const requestError = new Error(message || '请求失败')
  requestError.status = Number.isFinite(Number(status)) ? Number(status) : null
  requestError.code = code ?? requestError.status
  requestError.backendMessage = backendMessage || ''
  requestError.isNetworkError = !requestError.status
  return requestError
}

export default http

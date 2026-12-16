const api = require('../../utils/api')
const auth = require('../../utils/auth')
const nav = require('../../utils/nav')
const score = require('../../utils/score')

function errorInfo(error, fallback) {
  const statusCode = error && error.statusCode
  if (statusCode === 404) {
    return { title: '无法查看成绩', message: '考试记录不存在或无权访问', statusCode }
  }
  if (statusCode === 403) {
    return { title: '无权查看', message: '无权查看该考试记录', statusCode }
  }
  if (statusCode === 409) {
    return {
      title: '暂时无法查看成绩',
      message: (error && (error.businessMessage || error.message)) || '当前考试记录暂不能查看成绩',
      statusCode
    }
  }
  return {
    title: '加载成绩失败',
    message: (error && error.message) || fallback || '加载成绩失败，请稍后重试',
    statusCode: statusCode || 0
  }
}

Page({
  data: {
    loading: true,
    error: '',
    errorTitle: '',
    errorStatus: 0,
    result: null
  },

  onLoad(options) {
    this.recordId = options && options.recordId ? String(options.recordId) : ''
    this._requestSeq = 0
    this._navLocks = {}
  },

  onShow() {
    if (!auth.requireLogin()) {
      return
    }
    return this.loadResult()
  },

  onPullDownRefresh() {
    return this.loadResult().finally(() => {
      wx.stopPullDownRefresh()
    })
  },

  loadResult() {
    const seq = (this._requestSeq || 0) + 1
    this._requestSeq = seq
    const recordId = this.recordId
    this.setData({
      loading: true,
      error: '',
      errorTitle: '',
      errorStatus: 0,
      result: null
    })
    if (!recordId) {
      this.setData({
        loading: false,
        errorTitle: '无法查看成绩',
        error: '缺少考试记录编号'
      })
      return Promise.resolve()
    }
    return api.getResult(recordId)
      .then((response) => {
        if (seq !== this._requestSeq) {
          return null
        }
        const raw = response && response.data ? response.data : {}
        const stage = score.stageOf(raw)
        const applyResult = (examDetail) => {
          if (seq !== this._requestSeq) {
            return
          }
          this.setData({
            loading: false,
            error: '',
            errorTitle: '',
            errorStatus: 0,
            result: score.decorateResult(raw, examDetail)
          })
        }
        if (stage.published && raw.examId) {
          return api.examDetail(raw.examId)
            .then((detailResponse) => {
              applyResult(detailResponse && detailResponse.data ? detailResponse.data : null)
            })
            .catch((detailError) => {
              if (detailError && detailError.statusCode === 401) {
                return
              }
              applyResult(null)
            })
        }
        applyResult(null)
        return null
      })
      .catch((error) => {
        if (seq !== this._requestSeq) {
          return
        }
        if (error && error.statusCode === 401) {
          this.setData({ loading: false })
          return
        }
        const info = errorInfo(error, '加载成绩失败')
        this.setData({
          loading: false,
          result: null,
          errorTitle: info.title,
          error: info.message,
          errorStatus: info.statusCode
        })
      })
  },

  onRetry() {
    return this.loadResult()
  },

  openReview() {
    const result = this.data.result
    if (!result || !result.canViewReview || !this.recordId) {
      return
    }
    nav.navigateTo(this, 'review', '/pages/review/review?recordId=' + encodeURIComponent(this.recordId))
  },

  openScoreDetail() {
    const result = this.data.result
    if (!result || !result.canViewScoreDetail || !this.recordId) {
      return
    }
    nav.navigateTo(this, 'scoreDetail', '/pages/score-detail/score-detail?recordId=' + encodeURIComponent(this.recordId))
  },

  goHall() {
    nav.switchTab(this, 'hall', '/pages/hall/hall')
  },

  goLearningCenter() {
    nav.switchTab(this, 'learning', '/pages/learning-center/learning-center')
  }
})
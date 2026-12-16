const api = require('../../utils/api')
const auth = require('../../utils/auth')
const examFlow = require('../../utils/exam-flow')

Page({
  data: {
    examId: '',
    loading: true,
    refreshing: false,
    error: '',
    errorTitle: '',
    errorMessage: '',
    retryable: true,
    refreshError: '',
    exam: null
  },

  onLoad(options) {
    this._firstShow = true
    this._loadSeq = 0
    this._blocked = false
    if (!auth.requireLogin()) {
      this._blocked = true
      return
    }
    const examId = options && options.examId
    if (examId === undefined || examId === null || examId === '') {
      this.setData({
        loading: false,
        error: '缺少考试编号，无法加载考试详情。',
        errorTitle: '考试不存在',
        errorMessage: '缺少考试编号，无法加载考试详情。',
        retryable: false
      })
      return
    }
    this.setData({ examId: String(examId) })
    return this.loadExam()
  },

  onShow() {
    if (this._blocked) {
      return
    }
    if (this._firstShow) {
      this._firstShow = false
      return
    }
    if (!this.data.examId) {
      return
    }
    if (!auth.getToken() && !auth.requireLogin()) {
      return
    }
    if (this.data.loading) {
      return
    }
    return this.loadExam({ silent: true })
  },

  loadExam(options) {
    const seq = (this._loadSeq || 0) + 1
    this._loadSeq = seq
    const silent = !!(options && options.silent) && !!this.data.exam
    if (silent) {
      this.setData({ refreshing: true, refreshError: '' })
    } else {
      this.setData({
        loading: true,
        refreshing: false,
        error: '',
        errorTitle: '',
        errorMessage: '',
        retryable: true,
        refreshError: '',
        exam: null
      })
    }
    return api.examDetail(this.data.examId).then((response) => {
      if (seq !== this._loadSeq) {
        return null
      }
      const view = examFlow.decorateDetail(response && response.data)
      this.setData({
        loading: false,
        refreshing: false,
        error: '',
        errorTitle: '',
        errorMessage: '',
        refreshError: '',
        exam: view
      })
      if (view.state === 'SUBMITTED' && view.recordId !== null) {
        return this.loadResultStatus(view, seq)
      }
      return view
    }).catch((error) => {
      if (seq !== this._loadSeq) {
        return null
      }
      if (error && error.statusCode === 401) {
        this.setData({ loading: false, refreshing: false })
        return null
      }
      const info = examFlow.buildLoadError(error, '考试详情加载失败')
      const status = Number(error && error.statusCode) || 0
      if (silent && this.data.exam && info.retryable && status !== 403 && status !== 404) {
        this.setData({ refreshing: false, refreshError: info.errorMessage })
        return null
      }
      this.setData({
        loading: false,
        refreshing: false,
        exam: null,
        error: info.errorMessage,
        errorTitle: info.errorTitle,
        errorMessage: info.errorMessage,
        retryable: info.retryable
      })
      return null
    })
  },

  loadResultStatus(view, seq) {
    return api.getResult(view.recordId).then((response) => {
      if (seq !== this._loadSeq) {
        return null
      }
      const updated = examFlow.decorateDetailWithResult(view, response && response.data, null)
      this.setData({ loading: false, refreshing: false, exam: updated })
      return updated
    }).catch((error) => {
      if (seq !== this._loadSeq) {
        return null
      }
      if (error && error.statusCode === 401) {
        this.setData({ loading: false, refreshing: false })
        return null
      }
      const updated = examFlow.decorateDetailWithResult(view, null, error)
      this.setData({ loading: false, refreshing: false, exam: updated })
      return updated
    })
  },

  onRetry() {
    return this.loadExam()
  },

  onPrimaryTap() {
    const exam = this.data.exam
    if (!exam) {
      return
    }
    if (exam.primaryAction === 'confirm') {
      wx.navigateTo({ url: '/pages/exam-confirm/exam-confirm?examId=' + encodeURIComponent(exam.examId) })
      return
    }
    if (exam.primaryAction === 'answer' && exam.recordId !== null) {
      wx.navigateTo({
        url: '/pages/answer/answer?recordId=' + encodeURIComponent(exam.recordId) + '&examId=' + encodeURIComponent(exam.examId)
      })
      return
    }
    if (exam.primaryAction === 'result' && exam.recordId !== null) {
      wx.navigateTo({ url: '/pages/result/result?recordId=' + encodeURIComponent(exam.recordId) })
    }
  },

  onSecondaryTap() {
    const exam = this.data.exam
    if (!exam) {
      return
    }
    if (exam.secondaryAction === 'refresh') {
      this.loadExam()
      return
    }
    if (exam.secondaryAction === 'history') {
      wx.navigateTo({ url: '/pages/history/history' })
      return
    }
    if (exam.secondaryAction === 'hall') {
      wx.switchTab({ url: '/pages/hall/hall' })
    }
  },

  goHall() {
    wx.switchTab({ url: '/pages/hall/hall' })
  }
})
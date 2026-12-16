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
    exam: null,
    submitting: false,
    submitError: null
  },

  onLoad(options) {
    this._firstShow = true
    this._loadSeq = 0
    this._submitLock = false
    this._blocked = false
    if (!auth.requireLogin()) {
      this._blocked = true
      return
    }
    const examId = options && options.examId
    if (examId === undefined || examId === null || examId === '') {
      this.setData({
        loading: false,
        error: '缺少考试编号，无法打开考试确认页。',
        errorTitle: '考试不存在',
        errorMessage: '缺少考试编号，无法打开考试确认页。',
        retryable: false
      })
      return
    }
    this.setData({ examId: String(examId) })
    return this.loadDetail()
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
    if (this.data.loading || this.data.submitting) {
      return
    }
    return this.loadDetail({ silent: true })
  },

  loadDetail(options) {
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
        exam: null,
        submitError: null
      })
    }
    return api.examDetail(this.data.examId).then((response) => {
      if (seq !== this._loadSeq) {
        return null
      }
      const view = examFlow.decorateConfirm(response && response.data)
      this.setData({
        loading: false,
        refreshing: false,
        error: '',
        errorTitle: '',
        errorMessage: '',
        refreshError: '',
        exam: view,
        submitError: null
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
      const info = examFlow.buildLoadError(error, '考试确认信息加载失败')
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
      const updated = examFlow.decorateConfirmWithResult(view, response && response.data, null)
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
      const updated = examFlow.decorateConfirmWithResult(view, null, error)
      this.setData({ loading: false, refreshing: false, exam: updated })
      return updated
    })
  },

  onRetry() {
    return this.loadDetail()
  },

  reloadAfterError() {
    if (this.data.submitting) {
      return Promise.resolve(false)
    }
    this.setData({ submitError: null })
    return this.loadDetail()
  },

  onPrimaryTap() {
    const exam = this.data.exam
    if (!exam || this.data.submitting) {
      return
    }
    if (exam.primaryAction === 'start' || exam.primaryAction === 'resume') {
      this.confirmStart()
      return
    }
    if (exam.primaryAction === 'result') {
      this.goResult()
      return
    }
    if (exam.primaryAction === 'refresh') {
      this.reloadAfterError()
    }
  },

  onSecondaryTap() {
    const exam = this.data.exam
    if (!exam || this.data.submitting) {
      return
    }
    if (exam.secondaryAction === 'detailBack') {
      this.goDetailBack()
      return
    }
    if (exam.secondaryAction === 'hall') {
      this.goHall()
      return
    }
    if (exam.secondaryAction === 'refresh') {
      this.reloadAfterError()
      return
    }
    if (exam.secondaryAction === 'history') {
      wx.navigateTo({ url: '/pages/history/history' })
      return
    }
    if (exam.secondaryAction === 'result') {
      this.goResult()
    }
  },

  confirmStart() {
    if (this.data.submitting || this._submitLock) {
      return Promise.resolve(false)
    }
    const exam = this.data.exam
    if (!exam || this.data.primaryDisabled) {
      return Promise.resolve(false)
    }
    if (exam.primaryAction !== 'start' && exam.primaryAction !== 'resume') {
      return Promise.resolve(false)
    }
    this._submitLock = true
    this.setData({ submitting: true, submitError: null })
    return api.startExam(exam.examId).then((response) => {
      const data = (response && response.data) || {}
      if (data.recordId === undefined || data.recordId === null || data.recordId === '') {
        this._submitLock = false
        const info = examFlow.classifyStartError({
          statusCode: 502,
          message: '开始接口未返回有效考试记录编号，未进入答题页，请重新核对考试状态。'
        })
        info.kind = 'invalid_response'
        info.title = '开始结果异常'
        info.canRefresh = true
        info.canBack = true
        info.showResult = false
        this.setData({ submitting: false, submitError: info })
        return false
      }
      this.setData({ submitting: false })
      const app = getApp()
      if (app && app.globalData) {
        app.globalData.examListDirty = true
      }
      const recordId = encodeURIComponent(data.recordId)
      const realExamId = data.examId !== undefined && data.examId !== null ? data.examId : exam.examId
      wx.redirectTo({
        url: '/pages/answer/answer?recordId=' + recordId + '&examId=' + encodeURIComponent(realExamId),
        fail: () => {
          this._submitLock = false
          const info = examFlow.classifyStartError({
            network: true,
            message: '开始请求已返回成功，但页面跳转失败，未进入答题页。请重试，后端会恢复同一份考试记录。'
          })
          info.kind = 'redirect_failed'
          info.title = '页面跳转失败'
          info.canRetry = true
          info.canRefresh = true
          info.canBack = true
          info.showResult = false
          this.setData({ submitError: info })
        }
      })
      return true
    }).catch((error) => {
      this._submitLock = false
      if (error && error.statusCode === 401) {
        this.setData({ submitting: false })
        return false
      }
      const info = examFlow.classifyStartError(error)
      info.showResult = !!(info.showResult && exam.recordId !== null && exam.isPublished)
      this.setData({ submitting: false, submitError: info })
      return false
    })
  },

  goResult() {
    const exam = this.data.exam
    if (!exam || exam.recordId === null) {
      return
    }
    wx.navigateTo({ url: '/pages/result/result?recordId=' + encodeURIComponent(exam.recordId) })
  },

  goDetailBack() {
    const examId = this.data.examId
    wx.navigateBack({
      delta: 1,
      fail: () => {
        wx.redirectTo({ url: '/pages/detail/detail?examId=' + encodeURIComponent(examId) })
      }
    })
  },

  goHall() {
    wx.switchTab({ url: '/pages/hall/hall' })
  }
})
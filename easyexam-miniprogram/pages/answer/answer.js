const api = require('../../utils/api')
const auth = require('../../utils/auth')
const format = require('../../utils/format')
const model = require('../../utils/answer-model')
const media = require('../../utils/answer-media')
const session = require('../../utils/answer-session')
const { createAnswerSaver } = require('../../utils/answer-saver')

Page({
  data: {
    recordId: null,
    loading: true,
    errorTitle: '',
    error: '',
    paper: null,
    questions: [],
    currentIndex: 0,
    current: null,
    answeredCount: 0,
    unansweredCount: 0,
    remainingSeconds: 0,
    countdownText: '--:--',
    urgent: false,
    submitting: false,
    expired: false,
    locked: false,
    showCard: false,
    saveBanner: '答案会自动保存',
    saveBannerState: 'idle',
    restorePhase: '正在恢复考试',
    restoreNotice: '',
    syncing: false,
    networkOnline: true,
    networkBanner: '',
    superseded: false,
    markedCount: 0,
    currentMarked: false,
    cardSubText: '',
    cardScrollId: ''
  },

  onLoad(options) {
    if (!auth.requireLogin()) {
      return
    }
    this.recordId = options && options.recordId ? String(options.recordId) : ''
    this.examId = options && options.examId ? String(options.examId) : ''
    this.ownerKey = session.normalizeOwner(auth.getUser() || {}) || 'u:anonymous'
    this._instanceToken = 'page-' + Date.now() + '-' + Math.random().toString(36).slice(2, 9)
    this._unloaded = false
    this._finished = false
    this._submitLock = false
    this._superseded = false
    this._loadInFlight = null
    this._resyncing = false
    this._choosing = false
    this._uploading = {}
    this._localSeq = 0
    this._lastToastAt = 0
    this._clockOffsetMs = 0
    this._deadlineMs = 0
    this._lastTickLeft = null
    this._lastTickAt = 0
    this._restoreNoticeTimer = null
    this._networkHandler = null
    this.setData({ recordId: this.recordId || null })
    if (!this.recordId) {
      this.setData({
        loading: false,
        errorTitle: '缺少考试记录参数',
        error: '请返回考试大厅或考试详情重新进入考试。'
      })
      return
    }
    this.bindNetworkListener()
    this.prepareLease().then(() => this.loadPaper())
  },

  onShow() {
    if (!this.data.paper || this.data.expired || this.data.submitting || this._finished) {
      return
    }
    if (this._superseded || !this.holdsLease()) {
      this.handleSuperseded()
      return
    }
    this.startTimer()
    this.resyncOnShow()
  },

  onHide() {
    this.clearTimerOnly()
    if (this.saver && !this._unloaded && !this._submitLock && !this.data.expired && !this._superseded) {
      this.saver.flushNow()
    }
  },

  onUnload() {
    this._unloaded = true
    this.clearTimerOnly()
    this.clearRestoreNotice()
    this.unbindNetworkListener()
    let pending = false
    if (this.saver) {
      if (!this._submitLock && !this.data.expired && !this._superseded) {
        const flush = this.saver.flushNow()
        const snap = this.saver.snapshot()
        pending = !!(snap.inFlight || snap.saving > 0 || snap.dirty > 0)
        if (flush && typeof flush.catch === 'function') {
          flush.catch(() => {})
        }
      }
      this.saver.dispose()
    }
    if (!pending || this._superseded) {
      session.releaseLease(this.ownerKey, this.recordId, this._instanceToken)
    }
  },

  // ---------------------------------------------------------------------
  // 页面实例租约与网络监听（A2-5）
  // ---------------------------------------------------------------------

  holdsLease() {
    return session.holdsLease(this.ownerKey, this.recordId, this._instanceToken)
  },

  prepareLease() {
    if (this._unloaded) return Promise.resolve(false)
    const self = this
    return new Promise((resolve) => {
      let waited = 0
      const maxWait = 1800
      const step = () => {
        if (self._unloaded) {
          resolve(false)
          return
        }
        const lease = session.readLease(self.ownerKey, self.recordId)
        if (lease && lease.token !== self._instanceToken && lease.inFlight && waited < maxWait) {
          waited += 150
          setTimeout(step, 150)
          return
        }
        const ok = session.claimLease(self.ownerKey, self.recordId, self._instanceToken)
        resolve(ok !== false)
      }
      step()
    })
  },

  handleInFlightChange(inFlight) {
    session.setLeaseInFlight(this.ownerKey, this.recordId, this._instanceToken, !!inFlight)
    if (!inFlight && this._unloaded) {
      session.releaseLease(this.ownerKey, this.recordId, this._instanceToken)
    }
  },

  handleSuperseded() {
    if (this._unloaded) return
    this._superseded = true
    this.clearTimerOnly()
    if (this.saver) {
      this.saver.dispose()
      this.saver = null
    }
    this.setData({
      loading: false,
      paper: null,
      current: null,
      showCard: false,
      submitting: false,
      expired: true,
      locked: true,
      superseded: true,
      errorTitle: '考试已在其他页面打开',
      error: '为保护答案一致性，当前页面已停止保存。请返回最新答题页面，或点击下方按钮重新接管本场考试。',
      saveBannerState: 'locked',
      saveBanner: '当前页面已停止保存'
    })
  },

  bindNetworkListener() {
    if (typeof wx === 'undefined' || typeof wx.onNetworkStatusChange !== 'function') return
    this._networkHandler = (res) => {
      if (this._unloaded || this._finished) return
      const online = !res || res.isConnected !== false
      if (online) {
        this.setData({ networkOnline: true, networkBanner: '' })
        if (this.saver && !this._superseded) {
          try {
            this.saver.retryPending()
          } catch (error) {
            // 忽略
          }
        }
        this.resyncOnShow()
      } else {
        this.setData({
          networkOnline: false,
          networkBanner: '网络异常：答案草稿已保留，恢复网络后将自动重试保存并重新校准倒计时。'
        })
      }
    }
    try {
      wx.onNetworkStatusChange(this._networkHandler)
    } catch (error) {
      this._networkHandler = null
    }
  },

  unbindNetworkListener() {
    if (this._networkHandler && typeof wx !== 'undefined' && typeof wx.offNetworkStatusChange === 'function') {
      try {
        wx.offNetworkStatusChange(this._networkHandler)
      } catch (error) {
        // 忽略
      }
    }
    this._networkHandler = null
  },

  markNetworkDown() {
    if (this._unloaded) return
    if (!this.data.networkOnline || !this.data.networkBanner) {
      this.setData({
        networkOnline: false,
        networkBanner: '网络异常：答案草稿已保留，恢复网络后将自动重试保存并重新校准倒计时。'
      })
    }
  },

  // ---------------------------------------------------------------------
  // 加载与恢复
  // ---------------------------------------------------------------------

  loadPaper() {
    if (this._unloaded) return Promise.resolve(null)
    if (this._loadInFlight) return this._loadInFlight
    this.setData({ loading: true, error: '', errorTitle: '', restorePhase: '正在恢复考试', superseded: false })
    const task = api.getRecord(this.data.recordId)
      .then((response) => {
        this._loadInFlight = null
        if (this._unloaded) return
        const paperData = (response && response.data) || {}
        if (paperData.recordId !== undefined && paperData.recordId !== null &&
          String(paperData.recordId) !== String(this.recordId)) {
          throw Object.assign(new Error('考试记录校验失败，请返回大厅重新进入'), { code: 'RECORD_MISMATCH' })
        }
        if (paperData.status && paperData.status !== 'IN_PROGRESS') {
          // 已交卷/已超时完成等状态：绝不重新打开为答题状态。
          this._finished = true
          this.cleanupTemp()
          this.goResult()
          return
        }
        const paper = Object.assign({}, paperData, {
          totalScoreText: (paperData.totalScore !== null && paperData.totalScore !== undefined)
            ? paperData.totalScore
            : '—'
        })
        let questions = (paper.questions || []).map((item) => model.normalizeQuestion(item))
        const loaded = session.loadSession(this.ownerKey, this.recordId, questions)
        const local = loaded.session

        // 恢复标记（仅本地过程辅助信息，不参与答案与交卷）
        const marks = local.marks || {}
        questions = questions.map((q) => {
          if (marks[String(q.questionId)]) {
            return model.decorateQuestion(Object.assign({}, q, { marked: true }))
          }
          return q
        })

        // 恢复本地未保存草稿：仅在服务端答案指纹与草稿基线完全一致时恢复为“未保存草稿”，
        // 服务端答案优先；过期/基线不一致的本地旧数据一律丢弃。
        const keptDrafts = {}
        let restoredDraftCount = 0
        questions = questions.map((q) => {
          const cached = local.drafts ? local.drafts[String(q.questionId)] : null
          if (!cached) return q
          if (cached.serverSerialized !== q.serverSerialized) return q
          if (cached.draftSerialized === q.serverSerialized) return q
          let next = model.applyRestorePatch(q, cached.patch)
          if (model.serializeServerComparable(next) !== cached.draftSerialized) return q
          next = model.decorateQuestion(Object.assign({}, next, { saveState: 'dirty', saveReason: '已恢复本地未保存草稿，等待自动保存...' }))
          keptDrafts[String(q.questionId)] = Object.assign({}, cached, {
            draftSerialized: cached.draftSerialized,
            patch: model.buildRestorePatch(next),
            state: 'dirty'
          })
          restoredDraftCount += 1
          return next
        })

        let currentIndex = 0
        if (local.currentQuestionId !== null && local.currentQuestionId !== undefined) {
          const found = questions.findIndex((q) => String(q.questionId) === String(local.currentQuestionId))
          if (found >= 0) currentIndex = found
          else if (Number(local.currentIndex) >= 0 && Number(local.currentIndex) < questions.length) currentIndex = Number(local.currentIndex)
        } else if (Number(local.currentIndex) >= 0 && Number(local.currentIndex) < questions.length) {
          currentIndex = Number(local.currentIndex)
        }
        const current = questions[currentIndex] || null
        const answered = typeof paper.answeredCount === 'number'
          ? paper.answeredCount
          : questions.filter((q) => q.savedAnswered).length
        const total = questions.length

        this.applyServerClock(paperData, true)
        const remaining = this._lastTickLeft !== null ? this._lastTickLeft : Math.max(0, Number(paperData.remainingSeconds) || 0)
        this.setupSaver()
        const cardInfo = buildCardSummary(questions)
        const savedLocal = {
          version: session.SESSION_VERSION,
          examId: paper.examId ? String(paper.examId) : '',
          currentQuestionId: current ? current.questionId : null,
          currentIndex,
          marks: questions.reduce((acc, q) => {
            if (q.marked) acc[String(q.questionId)] = true
            return acc
          }, {}),
          drafts: keptDrafts,
          updatedAt: Date.now()
        }
        session.saveSession(this.ownerKey, this.recordId, savedLocal, questions)
        session.rememberActive(this.ownerKey, this.recordId, paper.examId || this.examId)

        this.setData({
          loading: false,
          error: '',
          paper,
          questions,
          currentIndex,
          current,
          answeredCount: answered,
          unansweredCount: Math.max(0, total - answered),
          remainingSeconds: remaining,
          countdownText: format.formatRemaining(remaining),
          urgent: remaining <= 300,
          expired: false,
          locked: false,
          submitting: false,
          showCard: false,
          restorePhase: '',
          syncing: false,
          networkOnline: true,
          networkBanner: '',
          superseded: false,
          markedCount: cardInfo.marked,
          currentMarked: !!(current && current.marked),
          cardSubText: cardInfo.text,
          cardScrollId: 'card-item-' + currentIndex
        })
        this._lastTickAt = Date.now()
        this.startTimer()
        this.updateSaveBanner()
        if (restoredDraftCount > 0) {
          questions.forEach((q) => {
            if (q.saveState === 'dirty') {
              const draft = model.buildSaveDraft(q)
              if (this.saver && draft && draft.valid) {
                this.saver.setDraft(q.questionId, draft)
              }
            }
          })
          this.showRestoreNotice('已恢复考试：服务端已保存 ' + answered + ' 题，本地未保存草稿 ' + restoredDraftCount + ' 题待同步')
        } else {
          this.showRestoreNotice('已恢复考试进度与剩余时间（服务端已保存 ' + answered + ' 题）')
        }
      })
      .catch((error) => {
        this._loadInFlight = null
        if (this._unloaded) return
        if (error && error.statusCode === 401) {
          this.setData({ loading: false })
          return
        }
        if (error && error.statusCode === 409) {
          // 已交卷 / 已超时由后端自动交卷：清理临时数据并跳转结果页。
          this._finished = true
          this.cleanupTemp()
          this.goResult()
          return
        }
        if (error && (error.statusCode === 404 || error.code === 'RECORD_MISMATCH')) {
          session.clearRecord(this.ownerKey, this.recordId)
          this.setData({
            loading: false,
            errorTitle: '考试记录不存在',
            error: (error && error.message) || '该考试记录不存在或已失效，请安全返回考试大厅。',
            restorePhase: ''
          })
          return
        }
        if (error && error.statusCode === 403) {
          session.clearRecord(this.ownerKey, this.recordId)
          this.setData({
            loading: false,
            errorTitle: '无权访问该考试记录',
            error: '当前账号无权访问该考试记录，已清理本地无效上下文，请返回考试大厅。',
            restorePhase: ''
          })
          return
        }
        if (error && (error.network || error.timeout)) {
          this.setData({ networkOnline: false, networkBanner: '网络异常：暂时无法恢复考试，本地草稿已保留，请重试。' })
        }
        this.setData({
          loading: false,
          errorTitle: '无法恢复考试',
          error: (error && error.message) || '加载答题页失败，请重试或返回考试大厅',
          restorePhase: ''
        })
      })
    this._loadInFlight = task
    return task
  },

  retryLoad() {
    if (this._loadInFlight) return
    this._superseded = false
    this.setData({ loading: true, error: '', errorTitle: '', restorePhase: '正在恢复考试', superseded: false })
    this.prepareLease().then(() => {
      if (this._unloaded) return
      this.loadPaper()
    })
  },

  applyServerClock(data, resetBaseline) {
    const serverMs = parseServerTime(data && data.serverTime)
    const now = Date.now()
    if (serverMs !== null) {
      this._clockOffsetMs = serverMs - now
    }
    const deadlineMs = parseServerTime(data && data.deadline)
    if (deadlineMs !== null) {
      this._deadlineMs = deadlineMs
    } else if (data && data.remainingSeconds !== undefined && data.remainingSeconds !== null && isFinite(Number(data.remainingSeconds))) {
      this._deadlineMs = now + this._clockOffsetMs + Math.max(0, Number(data.remainingSeconds)) * 1000
    }
    let left = this.computeServerRemaining()
    if (!resetBaseline && this._lastTickLeft !== null && left > this._lastTickLeft) {
      // 不因本地时钟回拨或校准抖动而延长可见倒计时；服务端仍是最终裁判。
      left = this._lastTickLeft
    }
    this._lastTickLeft = left
    this._lastTickAt = now
    if (this.data.paper) {
      this.setData({
        remainingSeconds: left,
        countdownText: format.formatRemaining(left),
        urgent: left <= 300
      })
    }
    return left
  },

  computeServerRemaining() {
    if (!this._deadlineMs) return 0
    const serverNow = Date.now() + this._clockOffsetMs
    const ms = this._deadlineMs - serverNow
    return Math.max(0, Math.ceil(ms / 1000))
  },

  calibrateFromServerTime(serverTime) {
    const serverMs = parseServerTime(serverTime)
    if (serverMs === null) return
    this._clockOffsetMs = serverMs - Date.now()
    if (this._deadlineMs) {
      const left = this.computeServerRemaining()
      if (this._lastTickLeft === null || left <= this._lastTickLeft + 1) {
        this._lastTickLeft = left
        this._lastTickAt = Date.now()
        this.setData({
          remainingSeconds: left,
          countdownText: format.formatRemaining(left),
          urgent: left <= 300
        })
      }
    }
  },

  resyncOnShow() {
    if (this._unloaded || this._finished || this._superseded || !this.data.paper) return Promise.resolve(null)
    if (this._resyncing) return Promise.resolve(null)
    if (this.data.submitting || this.data.expired) return Promise.resolve(null)
    this._resyncing = true
    this.setData({ syncing: true })
    return api.getRecord(this.data.recordId)
      .then((response) => {
        this._resyncing = false
        if (this._unloaded || this._finished) return null
        const data = (response && response.data) || {}
        if (data.status && data.status !== 'IN_PROGRESS') {
          this._finished = true
          this.cleanupTemp()
          this.goResult()
          return null
        }
        this.applyServerClock(data, false)
        this.setData({ syncing: false, networkOnline: true, networkBanner: '' })
        if (this.saver && !this._superseded) {
          try {
            const snap = this.saver.snapshot()
            if (snap.error > 0 || snap.dirty > 0) this.saver.retryPending()
          } catch (error) {
            // 忽略
          }
        }
        return data
      })
      .catch((error) => {
        this._resyncing = false
        if (this._unloaded || this._finished) return null
        if (error && error.statusCode === 401) {
          this.setData({ syncing: false })
          return null
        }
        if (error && error.statusCode === 409) {
          this._finished = true
          this.cleanupTemp()
          this.goResult()
          return null
        }
        if (error && error.statusCode === 404) {
          this.handleRecordGone()
          return null
        }
        if (error && error.statusCode === 403) {
          this.handleRecordForbidden()
          return null
        }
        this.markNetworkDown()
        this.setData({ syncing: false })
        return null
      })
  },

  handleRecordGone() {
    this._finished = true
    this.clearTimerOnly()
    if (this.saver) {
      this.saver.dispose()
      this.saver = null
    }
    session.clearRecord(this.ownerKey, this.recordId)
    this.setData({
      loading: false,
      paper: null,
      current: null,
      showCard: false,
      expired: true,
      locked: true,
      syncing: false,
      errorTitle: '考试记录不存在',
      error: '该考试记录不存在或已失效，已保留本地临时数据以外不覆盖服务端，请安全返回考试大厅。'
    })
  },

  handleRecordForbidden() {
    this._finished = true
    this.clearTimerOnly()
    if (this.saver) {
      this.saver.dispose()
      this.saver = null
    }
    session.clearRecord(this.ownerKey, this.recordId)
    this.setData({
      loading: false,
      paper: null,
      current: null,
      showCard: false,
      expired: true,
      locked: true,
      syncing: false,
      errorTitle: '无权访问该考试记录',
      error: '当前账号无权访问该记录，已清理本地无效上下文，请返回考试大厅。'
    })
  },

  cleanupTemp() {
    session.clearRecord(this.ownerKey, this.recordId)
    session.releaseLease(this.ownerKey, this.recordId, this._instanceToken)
  },

  showRestoreNotice(text) {
    if (this._unloaded) return
    this.clearRestoreNotice()
    this.setData({ restoreNotice: text || '' })
    this._restoreNoticeTimer = setTimeout(() => {
      this._restoreNoticeTimer = null
      if (!this._unloaded) this.setData({ restoreNotice: '' })
    }, 3200)
  },

  clearRestoreNotice() {
    if (this._restoreNoticeTimer) {
      clearTimeout(this._restoreNoticeTimer)
      this._restoreNoticeTimer = null
    }
  },

  setupSaver() {
    if (this.saver) {
      this.saver.dispose()
      this.saver = null
    }
    this.saver = createAnswerSaver({
      saveFn: (payloads) => api.saveAnswers(this.data.recordId, payloads),
      canSend: () => !this._superseded && this.holdsLease(),
      onInFlightChange: (inFlight) => this.handleInFlightChange(inFlight),
      debounceMs: 450,
      maxAutoRetries: 2,
      retryDelayMs: 1200,
      onStateChange: (questionId, state, info) => this.onSaveStateChange(questionId, state, info),
      onSaved: (questionId, savedItem, data) => this.handleSaved(questionId, savedItem, data),
      onError: (questionId, error) => this.handleSaveError(questionId, error)
    })
  },

  handleSaved(questionId, savedItem, data) {
    if (this._superseded) return
    session.removeDraft(this.ownerKey, this.recordId, questionId)
    if (this._unloaded) return
    this.applySaved(questionId, savedItem, data)
  },

  // ---------------------------------------------------------------------
  // 计时
  // ---------------------------------------------------------------------

  startTimer() {
    this.clearTimerOnly()
    if (!this._deadlineMs || this.data.expired || this.data.submitting || this._finished || this._superseded) {
      return
    }
    this.tick()
    if (!this.data.expired && !this.data.submitting && !this._finished) {
      this.timer = setInterval(() => this.tick(), 1000)
    }
  },

  tick() {
    let left = this.computeServerRemaining()
    // 本地时钟回拨防护：可见倒计时只允许递减或按服务端校准，不因本地时间变化而增加。
    if (this._lastTickLeft !== null && left > this._lastTickLeft) {
      left = this._lastTickLeft
    }
    this._lastTickLeft = left
    this._lastTickAt = Date.now()
    this.setData({
      remainingSeconds: left,
      countdownText: format.formatRemaining(left),
      urgent: left <= 300
    })
    if (left <= 0) {
      this.clearTimerOnly()
      this.autoSubmit()
    }
  },

  clearTimerOnly() {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
  },

  // ---------------------------------------------------------------------
  // 题目渲染数据与输入
  // ---------------------------------------------------------------------

  editableCurrent() {
    if (this.data.submitting || this._submitLock || this.data.expired || this.data.locked || this._superseded) {
      return null
    }
    const q = this.data.current
    if (!q) return null
    if (q.configError) {
      this.toast('题目配置异常，请联系教师')
      return null
    }
    return q
  },

  replaceQuestion(index, next, extraPatch) {
    if (index < 0 || !this.data.questions[index]) return
    const questions = this.data.questions.slice()
    questions[index] = next
    const answered = questions.filter((q) => q.savedAnswered).length
    const cardInfo = buildCardSummary(questions)
    const patch = Object.assign({
      ['questions[' + index + ']']: next,
      answeredCount: answered,
      unansweredCount: Math.max(0, questions.length - answered),
      markedCount: cardInfo.marked,
      cardSubText: cardInfo.text,
      currentMarked: !!(this.data.currentIndex === index ? next.marked : (questions[this.data.currentIndex] && questions[this.data.currentIndex].marked))
    }, extraPatch || {})
    if (index === this.data.currentIndex) {
      patch.current = next
    }
    this.setData(patch)
  },

  indexOfQuestion(questionId) {
    const list = this.data.questions || []
    for (let i = 0; i < list.length; i++) {
      if (String(list[i].questionId) === String(questionId)) return i
    }
    return -1
  },

  onQuestionChanged(index, question) {
    const next = model.decorateQuestion(question)
    this.replaceQuestion(index, next)
    this.syncDraftFor(index, next)
  },

  syncDraftFor(index, question) {
    if (!this.saver || !question || this._superseded) return
    if (this.data.expired || this.data.locked) return
    const draft = model.buildSaveDraft(question)
    this.saver.setDraft(question.questionId, draft)
    this.persistDraftCache(question, draft && draft.valid ? draft.serialized : model.serializeServerComparable(question), draft && draft.valid ? 'dirty' : 'blocked')
    this.updateSaveBanner()
  },

  persistDraftCache(question, draftSerialized, state) {
    if (!question || this._superseded) return
    try {
      const payload = {
        questionId: question.questionId,
        serverSerialized: question.serverSerialized,
        draftSerialized,
        state,
        patch: model.buildRestorePatch(question)
      }
      if (!question.serverSerialized || draftSerialized === question.serverSerialized) {
        session.removeDraft(this.ownerKey, this.recordId, question.questionId)
      } else {
        session.putDraft(this.ownerKey, this.recordId, payload)
      }
    } catch (error) {
      // 本地缓存失败不影响答题与保存
    }
  },

  selectSingle(event) {
    const q = this.editableCurrent()
    if (!q || q.type !== 'SINGLE') return
    const key = String(event.detail.value || '')
    const index = this.data.currentIndex
    const next = Object.assign({}, q, {
      selectedAnswer: key,
      selectedKeys: [],
      options: q.options.map((option) => Object.assign({}, option, { checked: option.key === key }))
    })
    this.onQuestionChanged(index, next)
  },

  selectMultiple(event) {
    const q = this.editableCurrent()
    if (!q || q.type !== 'MULTIPLE') return
    const values = (event.detail.value || []).map((x) => String(x).toUpperCase()).sort()
    const index = this.data.currentIndex
    const next = Object.assign({}, q, {
      selectedAnswer: values.join(','),
      selectedKeys: values,
      options: q.options.map((option) => Object.assign({}, option, {
        checked: values.indexOf(String(option.key).toUpperCase()) >= 0
      }))
    })
    this.onQuestionChanged(index, next)
  },

  selectJudge(event) {
    const q = this.editableCurrent()
    if (!q || q.type !== 'JUDGE') return
    const value = String(event.currentTarget.dataset.value || '')
    const index = this.data.currentIndex
    const next = Object.assign({}, q, { selectedAnswer: value, selectedKeys: [] })
    this.onQuestionChanged(index, next)
  },

  onFillInput(event) {
    const q = this.editableCurrent()
    if (!q || q.type !== 'FILL') return
    const blankIndex = Number(event.currentTarget.dataset.blankIndex)
    if (!isFinite(blankIndex) || blankIndex < 0 || blankIndex >= q.fillBlanks.length) return
    const value = event.detail && event.detail.value != null ? String(event.detail.value) : ''
    const blanks = q.fillBlanks.map((blank, i) => i === blankIndex
      ? Object.assign({}, blank, { value })
      : blank)
    const index = this.data.currentIndex
    this.onQuestionChanged(index, Object.assign({}, q, { fillBlanks: blanks }))
  },

  onTextInput(event) {
    const q = this.editableCurrent()
    if (!q) return
    const field = event.currentTarget.dataset.field
    if (['textAnswer', 'mediaText', 'codeText'].indexOf(field) < 0) return
    if (field === 'textAnswer' && q.type !== 'SHORT') return
    if (field === 'mediaText' && q.type !== 'MEDIA') return
    if (field === 'codeText' && q.type !== 'CODE') return
    const value = event.detail && event.detail.value != null ? String(event.detail.value) : ''
    const patch = { [field]: value }
    if (field === 'mediaText') {
      patch.mediaNotice = ''
    }
    const index = this.data.currentIndex
    this.onQuestionChanged(index, Object.assign({}, q, patch))
  },

  selectCodeLanguage(event) {
    const q = this.editableCurrent()
    if (!q || q.type !== 'CODE') return
    const lang = String(event.currentTarget.dataset.lang || '').toUpperCase()
    if (q.languages.indexOf(lang) < 0) {
      this.toast('该语言不在本题允许范围内')
      return
    }
    const index = this.data.currentIndex
    this.onQuestionChanged(index, Object.assign({}, q, {
      codeLanguage: lang,
      codeLanguageInvalid: false
    }))
  },

  insertStarterCode() {
    const q = this.editableCurrent()
    if (!q || q.type !== 'CODE') return
    if (!q.starterCode) return
    if (model.hasText(q.codeText) && q.codeText !== q.starterCode) {
      wx.showModal({
        title: '填入初始模板',
        content: '当前代码不为空，填入初始模板会替换现有内容，是否继续？',
        success: (res) => {
          if (res.confirm) this.applyStarterCode()
        }
      })
      return
    }
    this.applyStarterCode()
  },

  applyStarterCode() {
    const q = this.editableCurrent()
    if (!q || q.type !== 'CODE') return
    const index = this.data.currentIndex
    this.onQuestionChanged(index, Object.assign({}, q, { codeText: q.starterCode }))
  },

  clearCode() {
    const q = this.editableCurrent()
    if (!q || q.type !== 'CODE' || !q.codeText) return
    const index = this.data.currentIndex
    this.onQuestionChanged(index, Object.assign({}, q, { codeText: '' }))
  },

  // ---------------------------------------------------------------------
  // MEDIA 附件：选择、预校验、上传、重试、移除
  // ---------------------------------------------------------------------

  nextLocalId() {
    this._localSeq += 1
    return 'local-' + Date.now() + '-' + this._localSeq
  },

  setMediaNotice(text) {
    const idx = this.data.currentIndex
    const q = this.data.current
    if (!q || q.type !== 'MEDIA') return
    const next = model.decorateQuestion(Object.assign({}, q, { mediaNotice: text || '' }))
    this.replaceQuestion(idx, next)
  },

  editableMedia() {
    const q = this.editableCurrent()
    if (!q) return null
    if (q.type !== 'MEDIA') {
      this.toast('当前题目不支持附件')
      return null
    }
    return q
  },

  chooseMediaFiles() {
    const q = this.editableMedia()
    if (!q) return Promise.resolve(null)
    if (this._choosing) return Promise.resolve(null)
    const slots = media.slotAttachments(q.attachments).length
    const remaining = q.mediaMaxCount - slots
    if (remaining <= 0) {
      this.setMediaNotice('最多上传 ' + q.mediaMaxCount + ' 个附件，请先移除已有附件')
      return Promise.resolve(null)
    }
    if (!q.canChooseMedia || q.mediaTypes.length === 0) {
      this.setMediaNotice('本题不允许选择图片或视频附件')
      return Promise.resolve(null)
    }
    this._choosing = true
    return new Promise((resolve) => {
      wx.chooseMedia({
        count: Math.min(remaining, 9),
        mediaType: q.mediaTypes,
        sourceType: ['album', 'camera'],
        sizeType: ['compressed'],
        success: (res) => {
          resolve(this.handleChosenMedia((res && res.tempFiles) || []))
        },
        fail: (err) => {
          if (!/cancel/i.test((err && err.errMsg) || '')) {
            this.setMediaNotice('选择图片或视频失败，请重试')
          }
          resolve(null)
        },
        complete: () => {
          this._choosing = false
        }
      })
    })
  },

  chooseMessageFiles() {
    const q = this.editableMedia()
    if (!q) return Promise.resolve(null)
    if (this._choosing) return Promise.resolve(null)
    const slots = media.slotAttachments(q.attachments).length
    const remaining = q.mediaMaxCount - slots
    if (remaining <= 0) {
      this.setMediaNotice('最多上传 ' + q.mediaMaxCount + ' 个附件，请先移除已有附件')
      return Promise.resolve(null)
    }
    if (!q.canChooseFile || q.fileExtensions.length === 0) {
      this.setMediaNotice('本题不允许选择音频或文档附件')
      return Promise.resolve(null)
    }
    this._choosing = true
    return new Promise((resolve) => {
      wx.chooseMessageFile({
        count: Math.min(remaining, 10),
        type: 'file',
        extension: q.fileExtensions,
        success: (res) => {
          resolve(this.handleChosenMessageFiles((res && res.tempFiles) || []))
        },
        fail: (err) => {
          if (!/cancel/i.test((err && err.errMsg) || '')) {
            this.setMediaNotice('选择文件失败，请重试')
          }
          resolve(null)
        },
        complete: () => {
          this._choosing = false
        }
      })
    })
  },

  handleChosenMedia(files) {
    if (!Array.isArray(files) || files.length === 0) return null
    const candidates = []
    const notices = []
    files.forEach((file) => {
      const localPath = (file && (file.tempFilePath || file.path)) || ''
      if (!localPath) return
      const fileType = file.fileType || ''
      const fallbackName = fileType === 'video' ? 'video.mp4' : 'image.jpg'
      const name = media.fileNameOf(localPath) || fallbackName
      const kind = media.labelForChosenMedia(fileType, name)
      candidates.push({
        name,
        localPath,
        kind,
        sizeBytes: Number(file.size) || 0
      })
    })
    return this.appendChosenFiles(candidates, notices)
  },

  handleChosenMessageFiles(files) {
    if (!Array.isArray(files) || files.length === 0) return null
    const candidates = []
    const notices = []
    files.forEach((file) => {
      const localPath = (file && (file.path || file.tempFilePath)) || ''
      if (!localPath) return
      const name = (file && file.name) || media.fileNameOf(localPath)
      const kind = media.kindForFilename(name) || media.kindForFilename(localPath)
      candidates.push({
        name,
        localPath,
        kind,
        sizeBytes: Number(file.size) || 0
      })
    })
    return this.appendChosenFiles(candidates, notices)
  },

  appendChosenFiles(candidates, notices) {
    const q = this.editableMedia()
    if (!q) return 0
    const attachments = q.attachments.slice()
    const accepted = []
    candidates.forEach((candidate) => {
      const check = media.validatePickedFile({
        name: candidate.name,
        kind: candidate.kind,
        sizeBytes: candidate.sizeBytes,
        allowedKinds: q.allowedKinds,
        maxFileSizeMb: q.mediaMaxFileSizeMb
      })
      if (!check.ok) {
        notices.push(candidate.name + '：' + check.error)
        return
      }
      if (media.slotAttachments(attachments).length >= q.mediaMaxCount) {
        notices.push('最多上传 ' + q.mediaMaxCount + ' 个附件，超出部分未添加')
        return
      }
      const duplicate = attachments.some((item) => item.status !== 'deleting' && item.localPath && item.localPath === candidate.localPath)
      if (duplicate) {
        notices.push(candidate.name + '：该文件已添加')
        return
      }
      const entry = media.decorateAttachment({
        localId: this.nextLocalId(),
        fileKey: '',
        kind: check.kind,
        originalName: candidate.name,
        contentType: '',
        sizeBytes: check.sizeBytes,
        localPath: candidate.localPath,
        serverUrl: '',
        status: 'queued',
        statusLabel: media.STATUS_LABELS.queued,
        error: ''
      })
      attachments.push(entry)
      accepted.push(entry.localId)
    })
    const next = model.decorateQuestion(Object.assign({}, q, {
      attachments,
      mediaNotice: notices.join('；')
    }))
    this.replaceQuestion(this.data.currentIndex, next)
    if (accepted.length > 0) {
      this.syncDraftFor(this.data.currentIndex, next)
      accepted.forEach((localId) => {
        this.uploadAttachment(localId)
      })
    }
    return accepted.length
  },

  indexOfAttachment(questionId, localId) {
    const idx = this.indexOfQuestion(questionId)
    if (idx < 0) return { index: -1, att: null, question: null }
    const q = this.data.questions[idx]
    const att = (q.attachments || []).find((item) => item.localId === localId) || null
    return { index: idx, att, question: q }
  },

  patchAttachment(questionId, localId, patch) {
    const found = this.indexOfAttachment(questionId, localId)
    if (found.index < 0 || !found.att) return null
    const q = found.question
    const attachments = q.attachments.map((item) => item.localId === localId
      ? Object.assign({}, item, patch)
      : item)
    const next = model.decorateQuestion(Object.assign({}, q, { attachments }))
    this.replaceQuestion(found.index, next)
    return { index: found.index, question: next }
  },

  uploadAttachment(localId) {
    if (!localId || this._uploading[localId]) return Promise.resolve(null)
    const idx = this.data.currentIndex
    const q = this.data.questions[idx]
    if (!q || q.type !== 'MEDIA') return Promise.resolve(null)
    const att = (q.attachments || []).find((item) => item.localId === localId)
    if (!att) return Promise.resolve(null)
    if (att.status !== 'queued' && att.status !== 'failed') return Promise.resolve(null)
    if (this.data.expired || this.data.locked) {
      this.toast('考试已结束，答案已锁定')
      return Promise.resolve(null)
    }
    if (!att.localPath) {
      this.patchAttachment(q.questionId, localId, { status: 'failed', error: '缺少本地文件，请重新选择', statusLabel: '上传失败' })
      return Promise.resolve(null)
    }
    const questionId = q.questionId
    const origName = att.originalName
    this._uploading[localId] = true
    const patched = this.patchAttachment(questionId, localId, {
      status: 'uploading',
      statusLabel: '上传中',
      error: ''
    })
    if (patched) this.syncDraftFor(patched.index, patched.question)
    return api.uploadFile(att.localPath, att.kind)
      .then((response) => {
        delete this._uploading[localId]
        if (this._unloaded) return null
        const data = (response && response.data) || {}
        if (!data.fileKey) {
          throw new Error('上传响应缺少文件标识')
        }
        const updated = this.patchAttachment(questionId, localId, {
          fileKey: data.fileKey,
          serverUrl: data.url || '',
          originalName: data.originalName || origName,
          contentType: data.contentType || '',
          sizeBytes: typeof data.sizeBytes === 'number' ? data.sizeBytes : att.sizeBytes,
          status: 'uploaded',
          statusLabel: media.STATUS_LABELS.uploaded,
          error: ''
        })
        if (updated) {
          this.syncDraftFor(updated.index, updated.question)
        }
        return data
      })
      .catch((error) => {
        delete this._uploading[localId]
        if (this._unloaded) return null
        if (error && error.statusCode === 401) {
          return null
        }
        const message = (error && error.message) || '上传失败'
        const updated = this.patchAttachment(questionId, localId, {
          status: 'failed',
          statusLabel: '上传失败',
          error: message
        })
        if (updated) {
          this.replaceQuestion(updated.index, model.decorateQuestion(Object.assign({}, updated.question, {
            mediaNotice: '附件「' + origName + '」上传失败：' + message + '，可重试或移除'
          })))
          this.syncDraftFor(updated.index, this.data.questions[updated.index])
        }
        return null
      })
  },

  retryUpload(event) {
    const localId = event.currentTarget.dataset.localId
    if (!localId) return
    const q = this.editableMedia()
    if (!q) return
    const att = (q.attachments || []).find((item) => item.localId === localId)
    if (!att) return
    if (att.status === 'uploading' || this._uploading[localId]) return
    if (att.status !== 'failed' && att.status !== 'queued') return
    this.uploadAttachment(localId)
  },

  removeAttachment(event) {
    const localId = event.currentTarget.dataset.localId
    const q = this.editableMedia()
    if (!q || !localId) return
    const att = (q.attachments || []).find((item) => item.localId === localId)
    if (!att) return
    if (att.status === 'uploading' || att.status === 'queued') {
      this.toast('附件上传中，请稍候')
      return
    }
    if (att.status === 'deleting') return
    if (att.status === 'uploaded' && att.fileKey) {
      const questionId = q.questionId
      const patched = this.patchAttachment(questionId, localId, {
        status: 'deleting',
        statusLabel: media.STATUS_LABELS.deleting,
        error: ''
      })
      if (!patched) return
      api.deleteFile(att.fileKey)
        .then(() => {
          if (this._unloaded) return
          this.finishRemoveAttachment(questionId, localId, '已移除未绑定附件')
        })
        .catch((error) => {
          if (this._unloaded) return
          if (error && error.statusCode === 401) return
          if (error && (error.statusCode === 409 || error.statusCode === 404)) {
            // 409：保存请求已抢先绑定该附件；404：服务端已不存在。均按已绑定移除处理，通过保存解绑。
            this.finishRemoveAttachment(questionId, localId, '')
            return
          }
          const restore = this.patchAttachment(questionId, localId, {
            status: 'uploaded',
            statusLabel: media.STATUS_LABELS.uploaded,
            error: (error && error.message) || '删除失败'
          })
          if (restore) {
            this.replaceQuestion(restore.index, model.decorateQuestion(Object.assign({}, restore.question, {
              mediaNotice: '删除附件失败：' + ((error && error.message) || '请重试')
            })))
          }
        })
      return
    }
    // bound / failed：不直接 DELETE BOUND 附件（后端会 409）；通过重新保存全量 key 解除绑定或清除失败项。
    this.finishRemoveAttachment(q.questionId, localId, '')
  },

  finishRemoveAttachment(questionId, localId, notice) {
    const idx = this.indexOfQuestion(questionId)
    if (idx < 0) return
    const q = this.data.questions[idx]
    const attachments = (q.attachments || []).filter((item) => item.localId !== localId)
    const next = model.decorateQuestion(Object.assign({}, q, {
      attachments,
      mediaNotice: notice || ''
    }))
    this.replaceQuestion(idx, next)
    this.syncDraftFor(idx, next)
  },

  // ---------------------------------------------------------------------
  // 保存队列回调与状态
  // ---------------------------------------------------------------------

  onSaveStateChange(questionId, state, info) {
    if (this._unloaded || this._superseded) return
    const idx = this.indexOfQuestion(questionId)
    if (idx < 0) return
    const q = this.data.questions[idx]
    if (state === 'saved') return
    let patch = { saveState: state === 'retrying' ? 'dirty' : state, saveError: '', saveReason: '' }
    if (state === 'blocked') {
      patch.saveState = 'blocked'
      patch.saveReason = (info && info.reason) || '答案暂不可保存'
    } else if (state === 'retrying') {
      patch.saveReason = '保存失败，正在自动重试...'
    } else if (state === 'error') {
      patch.saveError = (info && info.error) || '保存失败'
    } else if (state === 'saving') {
      patch.saveReason = '正在保存...'
    } else if (state === 'dirty') {
      patch.saveReason = '等待自动保存...'
    } else if (state === 'idle') {
      patch.saveState = 'idle'
    }
    const next = model.decorateQuestion(Object.assign({}, q, patch))
    this.replaceQuestion(idx, next)
    const entry = this.saver ? this.saver.stateOf(questionId) : null
    if (entry && (state === 'dirty' || state === 'saving' || state === 'error' || state === 'blocked' || state === 'retrying')) {
      const serialized = entry.serialized || model.serializeServerComparable(next)
      const cacheState = state === 'retrying' ? 'dirty' : state
      this.persistDraftCache(next, serialized, cacheState)
    }
    this.updateSaveBanner()
  },

  applySaved(questionId, savedItem, data) {
    if (this._unloaded || this._superseded) return
    const idx = this.indexOfQuestion(questionId)
    if (idx < 0) return
    const q = this.data.questions[idx]
    const patch = { saveState: 'idle', saveError: '', saveReason: '' }
    let next = q
    if (savedItem) {
      patch.savedAnswered = !!savedItem.answered
      patch.answered = !!savedItem.answered
      // 以服务端回显的规范答案作为本页该题最新基线，保证“服务端答案指纹”与重新加载一致。
      if (q.type === 'SINGLE' || q.type === 'JUDGE') {
        const answer = savedItem.selectedAnswer == null ? '' : String(savedItem.selectedAnswer)
        patch.selectedAnswer = answer
        patch.selectedKeys = []
        patch.options = q.options.map((option) => Object.assign({}, option, { checked: option.key === answer }))
      } else if (q.type === 'MULTIPLE') {
        const answer = savedItem.selectedAnswer == null ? '' : String(savedItem.selectedAnswer)
        const keys = answer ? answer.split(',').map((x) => x.trim().toUpperCase()).filter(Boolean).sort() : []
        patch.selectedAnswer = keys.join(',')
        patch.selectedKeys = keys
        patch.options = q.options.map((option) => Object.assign({}, option, {
          checked: keys.indexOf(String(option.key).toUpperCase()) >= 0
        }))
      } else if (q.type === 'FILL' && savedItem.answerJson && Array.isArray(savedItem.answerJson.blanks)) {
        const byNo = {}
        savedItem.answerJson.blanks.forEach((item) => {
          if (item && item.no !== undefined) byNo[Number(item.no)] = typeof item.value === 'string' ? item.value : ''
        })
        patch.fillBlanks = q.fillBlanks.map((blank) => Object.assign({}, blank, {
          value: Object.prototype.hasOwnProperty.call(byNo, Number(blank.no)) ? byNo[Number(blank.no)] : ''
        }))
      } else if (q.type === 'FILL' && savedItem.answered === false) {
        patch.fillBlanks = q.fillBlanks.map((blank) => Object.assign({}, blank, { value: '' }))
      } else if (q.type === 'SHORT') {
        patch.textAnswer = savedItem.answerText == null ? '' : String(savedItem.answerText)
      } else if (q.type === 'MEDIA') {
        patch.mediaText = savedItem.answerText == null ? '' : String(savedItem.answerText)
        const keys = Array.isArray(savedItem.attachmentKeys) ? savedItem.attachmentKeys : []
        patch.attachments = (q.attachments || []).map((att) => {
          if (att.status === 'uploaded' && att.fileKey && keys.indexOf(att.fileKey) >= 0) {
            return Object.assign({}, att, { status: 'bound', statusLabel: media.STATUS_LABELS.bound, error: '' })
          }
          return att
        }).filter((att) => att.status !== 'uploaded' || keys.indexOf(att.fileKey) >= 0)
      } else if (q.type === 'CODE') {
        patch.codeText = savedItem.answerText == null ? '' : String(savedItem.answerText)
        const lang = savedItem.answerJson && savedItem.answerJson.language ? String(savedItem.answerJson.language).toUpperCase() : ''
        if (!savedItem.answerText) {
          patch.codeLanguage = ''
          patch.codeLanguageInvalid = false
        } else if (lang) {
          patch.codeLanguage = lang
          patch.codeLanguageInvalid = false
        }
      }
      next = model.decorateQuestion(Object.assign({}, q, patch))
      next.serverSerialized = model.serializeServerComparable(next)
    } else {
      next = model.decorateQuestion(Object.assign({}, q, patch))
    }
    this.replaceQuestion(idx, next)
    if (data && data.serverTime) {
      this.calibrateFromServerTime(data.serverTime)
    }
    if (data && typeof data.answeredCount === 'number' && typeof data.unansweredCount === 'number') {
      // 保存响应由后端计算；页面同步服务端口径的已答/未答计数。
      this.setData({ answeredCount: data.answeredCount, unansweredCount: data.unansweredCount })
    }
    this.updateSaveBanner()
  },

  handleSaveError(questionId, error) {
    if (this._unloaded || this._superseded) return
    const message = (error && (error.businessMessage || error.message)) || '保存失败'
    if (error && error.statusCode === 401) {
      return
    }
    if (error && error.statusCode === 409) {
      // 已交卷 / 已超时：后端已锁定，客户端清理临时状态并跳转结果页。
      this._finished = true
      this.setData({ expired: true, locked: true, saveBannerState: 'locked', saveBanner: '考试已结束，答案已锁定' })
      this.cleanupTemp()
      this.goResult()
      return
    }
    if (error && (error.network || error.timeout || /网络/.test(message))) {
      this.markNetworkDown()
    }
    const now = Date.now()
    if (now - this._lastToastAt > 1500) {
      this._lastToastAt = now
      this.toast('保存失败，答案草稿已保留，请点击重试')
    }
  },

  retrySave() {
    if (!this.saver || this._superseded) return
    if (this.data.expired || this.data.locked) return
    const q = this.data.current
    if (q && q.saveState === 'error' && this.saver.retryQuestion(q.questionId)) {
      return
    }
    if (this.saver.retryPending() > 0) {
      return
    }
    if (q && (q.saveState === 'dirty' || q.saveState === 'saving')) {
      this.saver.flushNow()
      return
    }
    const draft = q ? model.buildSaveDraft(q) : null
    if (draft && draft.valid) {
      this.saver.setDraft(q.questionId, draft)
    }
  },

  updateSaveBanner() {
    if (this._unloaded) return
    if (this.data.submitting) return
    if (this.data.expired || this.data.locked) {
      this.setData({ saveBannerState: 'locked', saveBanner: '本场考试已交卷，答案已锁定' })
      return
    }
    const snap = this.saver ? this.saver.snapshot() : { dirty: 0, saving: 0, error: 0, blocked: 0, inFlight: false, lastSavedAt: 0 }
    let banner = '答案会自动保存'
    let state = 'idle'
    if (snap.error > 0) {
      banner = '有 ' + snap.error + ' 道题保存失败，点击重试'
      state = 'error'
    } else if (snap.inFlight || snap.saving > 0 || snap.dirty > 0) {
      banner = snap.inFlight || snap.saving > 0 ? '自动保存中...' : '答案已修改，等待自动保存...'
      state = 'saving'
    } else if (snap.blocked > 0 && this.data.current && this.data.current.saveState === 'blocked') {
      banner = '暂未保存：' + (this.data.current.saveReason || '请完善当前题答案')
      state = 'blocked'
    } else if (snap.lastSavedAt) {
      banner = '已保存 ' + formatClock(snap.lastSavedAt)
      state = 'saved'
    }
    if (banner !== this.data.saveBanner || state !== this.data.saveBannerState) {
      this.setData({ saveBanner: banner, saveBannerState: state })
    }
  },

  // ---------------------------------------------------------------------
  // 切题与答题卡
  // ---------------------------------------------------------------------

  prev() {
    if (this.data.currentIndex <= 0 || this.data.submitting || this._superseded) return
    this.jumpTo(this.data.currentIndex - 1)
  },

  next() {
    if (this.data.currentIndex >= this.data.questions.length - 1 || this.data.submitting || this._superseded) return
    this.jumpTo(this.data.currentIndex + 1)
  },

  jump(event) {
    if (this.data.submitting || this._superseded) return
    this.jumpTo(Number(event.currentTarget.dataset.index))
  },

  jumpTo(index) {
    const question = this.data.questions[index]
    if (!question) return
    if (this.saver && !this.data.expired && !this.data.locked && !this._superseded) {
      this.saver.flushNow()
    }
    const cardInfo = buildCardSummary(this.data.questions)
    this.setData({
      currentIndex: index,
      current: question,
      showCard: false,
      currentMarked: !!question.marked,
      cardSubText: cardInfo.text,
      markedCount: cardInfo.marked,
      cardScrollId: 'card-item-' + index
    })
    if (!this._superseded && !this._finished && !this.data.expired) {
      session.setCurrentPosition(this.ownerKey, this.recordId, question.questionId, index)
    }
    this.updateSaveBanner()
    if (wx.pageScrollTo) {
      wx.pageScrollTo({ scrollTop: 0, duration: 0 })
    }
  },

  toggleMark() {
    if (this.data.submitting || this._superseded || this._finished) return
    const q = this.data.current
    if (!q) return
    if (this.data.expired || this.data.locked) {
      this.toast('考试已结束，不能继续标记')
      return
    }
    // 标记仅本地持久化，按 recordId 隔离；不调用保存接口、不改答案、不触发交卷。
    const marked = session.toggleMark(this.ownerKey, this.recordId, q.questionId)
    const next = model.decorateQuestion(Object.assign({}, q, { marked }))
    this.replaceQuestion(this.data.currentIndex, next)
    this.toast(marked ? '已标记待检查' : '已取消标记')
  },

  toggleCard() {
    if (this.data.submitting || this._superseded) return
    const nextShow = !this.data.showCard
    const cardInfo = buildCardSummary(this.data.questions)
    this.setData({
      showCard: nextShow,
      cardSubText: cardInfo.text,
      markedCount: cardInfo.marked,
      cardScrollId: nextShow ? 'card-item-' + this.data.currentIndex : this.data.cardScrollId
    })
  },

  noop() {},

  // ---------------------------------------------------------------------
  // 交卷
  // ---------------------------------------------------------------------

  buildSubmitSummary() {
    const questions = this.data.questions || []
    const answered = questions.filter((q) => q.savedAnswered).length
    const unanswered = Math.max(0, questions.length - answered)
    const unansweredNos = []
    let pendingLocal = 0
    let mediaUploading = 0
    let mediaFailed = 0
    let blocked = 0
    questions.forEach((q, index) => {
      if (!q.savedAnswered && !model.localMeaningful(q)) {
        unansweredNos.push(index + 1)
      }
      if (q.saveState === 'dirty' || q.saveState === 'saving' || q.saveState === 'error') {
        pendingLocal++
      }
      if (q.saveState === 'blocked' && model.localMeaningful(q)) {
        blocked++
      }
      if (q.type === 'MEDIA') {
        const ms = model.mediaPendingSummary(q)
        mediaUploading += ms.uploading
        mediaFailed += ms.failed
      }
    })
    const lines = ['已作答 ' + answered + ' 题，未作答 ' + unanswered + ' 题。']
    if (unansweredNos.length > 0) {
      lines.push('未作答：第 ' + unansweredNos.join('、') + ' 题。')
    }
    if (pendingLocal > 0) {
      lines.push('有 ' + pendingLocal + ' 道题答案尚未保存，交卷前会先尝试保存。')
    }
    if (mediaUploading > 0) {
      lines.push('多媒体题还有 ' + mediaUploading + ' 个附件正在上传，交卷后未完成上传的附件不会保存。')
    }
    if (mediaFailed > 0) {
      lines.push('多媒体题有 ' + mediaFailed + ' 个附件上传失败，请返回检查。')
    }
    if (blocked > 0) {
      lines.push('有 ' + blocked + ' 道题暂未满足保存条件，请返回检查。')
    }
    lines.push('交卷后答案锁定，不能再次修改。确认现在交卷？')
    return {
      text: lines.join('\n'),
      answered,
      unanswered,
      pendingLocal,
      mediaUploading,
      mediaFailed,
      blocked
    }
  },

  manualSubmit() {
    if (this.data.submitting || this._submitLock || this._finished || this._superseded) return
    const summary = this.buildSubmitSummary()
    wx.showModal({
      title: '确认交卷',
      content: summary.text,
      confirmText: '确认交卷',
      cancelText: '继续答题',
      success: (result) => {
        if (!result.confirm) return
        if (this._submitLock || this.data.submitting || this._superseded) return
        this._submitLock = true
        this.clearTimerOnly()
        this.prepareAndSubmit(false)
      }
    })
  },

  autoSubmit() {
    if (this.data.expired && this._submitLock) return
    if (this.data.submitting || this._submitLock || this._finished || this._superseded) return
    this._submitLock = true
    this.setData({ expired: true, locked: true, saveBannerState: 'saving', saveBanner: '时间到，正在保存并交卷...' })
    this.clearTimerOnly()
    this.prepareAndSubmit(true)
  },

  retrySubmit() {
    if (this.data.submitting || this._submitLock || this._finished || this._superseded) return
    this._submitLock = true
    this.setData({ submitting: true })
    this.prepareAndSubmit(!!this.data.expired)
  },

  waitForUploads(timeoutMs) {
    const started = Date.now()
    return new Promise((resolve) => {
      const check = () => {
        const active = Object.keys(this._uploading || {}).length
        if (active === 0 || Date.now() - started >= timeoutMs) {
          resolve({ active })
          return
        }
        setTimeout(check, 150)
      }
      check()
    })
  },

  prepareAndSubmit(auto) {
    if (this._unloaded) return Promise.resolve(null)
    if (this._superseded) {
      this._submitLock = false
      return Promise.resolve({ ok: false, superseded: true })
    }
    this.setData({
      submitting: true,
      saveBannerState: 'saving',
      saveBanner: auto ? '时间到，正在保存并交卷...' : '正在保存答案并交卷...'
    })
    this.clearTimerOnly()
    const uploadWait = auto ? 1200 : 4000
    return this.waitForUploads(uploadWait)
      .then(() => (this.saver ? this.saver.flushAll(8) : { ok: true, error: 0 }))
      .then((flushResult) => {
        if (this._unloaded) return null
        const stillError = flushResult && (flushResult.error > 0 || flushResult.dirty > 0)
        if (!auto && stillError) {
          return this.confirmUnsavedSubmit().then((ok) => {
            if (!ok) return this.cancelSubmit()
            return this.doSubmit(auto)
          })
        }
        if (auto) {
          this.setData({ expired: true, locked: true })
        }
        return this.doSubmit(auto)
      })
  },

  confirmUnsavedSubmit() {
    return new Promise((resolve) => {
      wx.showModal({
        title: '仍有答案未保存',
        content: '部分答案因网络或校验原因尚未保存成功，继续交卷将只提交后端已保存的答案。确认仍要交卷？',
        confirmText: '仍要交卷',
        cancelText: '返回检查',
        success: (res) => resolve(!!res.confirm),
        fail: () => resolve(false)
      })
    })
  },

  cancelSubmit() {
    this._submitLock = false
    this.setData({ submitting: false })
    if (!this.data.expired) {
      this.startTimer()
    }
    this.updateSaveBanner()
    return { ok: false, cancelled: true }
  },

  doSubmit(auto) {
    if (this._finished) return Promise.resolve({ ok: true })
    if (this._superseded) {
      this._submitLock = false
      this.setData({ submitting: false })
      return Promise.resolve({ ok: false, superseded: true })
    }
    this.setData({
      submitting: true,
      saveBannerState: 'saving',
      saveBanner: auto ? '时间到，正在交卷...' : '正在交卷...'
    })
    this.clearTimerOnly()
    return api.submitExam(this.data.recordId)
      .then(() => {
        this._finished = true
        this.setData({ submitting: false })
        this.goResult()
        return { ok: true }
      })
      .catch((error) => {
        if (this._unloaded) return { ok: false }
        if (error && error.statusCode === 401) {
          this.setData({ submitting: false })
          return { ok: false, unauthorized: true }
        }
        if (error && error.statusCode === 409) {
          // 后端幂等/已交卷冲突：进入既有结果页（未发布由结果页展示待阅卷）
          this._finished = true
          this.setData({ submitting: false, expired: true, locked: true })
          this.goResult()
          return { ok: true, conflict: true }
        }
        if (error && (error.network || error.timeout)) {
          // 提交结果不确定：先查真实 result，绝不凭超时误报成功或失败。
          return api.getResult(this.data.recordId)
            .then((resp) => {
              const status = resp && resp.data && resp.data.status
              if (status === 'SUBMITTED' || status === 'TIMEOUT_SUBMITTED') {
                this._finished = true
                this.setData({ submitting: false })
                this.goResult()
                return { ok: true, confirmed: true }
              }
              return this.handleSubmitFailure(error, auto, false)
            })
            .catch(() => this.handleSubmitFailure(error, auto, true))
        }
        return this.handleSubmitFailure(error, auto, false)
      })
  },

  handleSubmitFailure(error, auto, uncertain) {
    if (this._unloaded) return { ok: false }
    this.setData({ submitting: false })
    const title = uncertain ? '交卷结果未确认' : '交卷失败'
    const detail = (error && (error.businessMessage || error.message)) || '网络异常'
    const content = uncertain
      ? '网络异常，暂时无法确认交卷是否成功。点击“重试交卷”会按后端幂等规则安全重试，不会重复评分。'
      : '未能确认交卷成功（' + detail + '）。后端记录仍可查询，点击“重试交卷”会按幂等规则安全重试。'
    wx.showModal({
      title,
      content,
      confirmText: '重试交卷',
      cancelText: '留在此页',
      success: (res) => {
        if (res.confirm) {
          this._submitLock = false
          this.retrySubmit()
        } else {
          this._submitLock = false
          if (!this.data.expired) {
            this.startTimer()
          }
          this.updateSaveBanner()
        }
      }
    })
    return { ok: false, error, uncertain: !!uncertain }
  },

  goResult() {
    if (this._resultNavigating) return
    this._resultNavigating = true
    this.cleanupTemp()
    wx.redirectTo({ url: '/pages/result/result?recordId=' + this.data.recordId })
  },

  goHall() {
    if (this.saver) {
      try { this.saver.dispose() } catch (error) { /* ignore */ }
      this.saver = null
    }
    session.releaseLease(this.ownerKey, this.recordId, this._instanceToken)
    wx.switchTab({ url: '/pages/hall/hall' })
  },

  toast(title) {
    if (wx.showToast) {
      wx.showToast({ title, icon: 'none' })
    }
  }
})

function formatClock(timestamp) {
  const date = new Date(timestamp)
  const pad = (n) => (n < 10 ? '0' + n : String(n))
  return pad(date.getHours()) + ':' + pad(date.getMinutes()) + ':' + pad(date.getSeconds())
}

function parseServerTime(value) {
  if (value === undefined || value === null || value === '') return null
  if (typeof value === 'number') return isFinite(value) ? value : null
  const text = String(value).trim()
  if (!text) return null
  const normalized = text.indexOf(' ') > 0 && text.indexOf('T') < 0 ? text.replace(' ', 'T') : text
  const ms = new Date(normalized).getTime()
  return isFinite(ms) ? ms : null
}

function buildCardSummary(questions) {
  const list = Array.isArray(questions) ? questions : []
  let saved = 0
  let partial = 0
  let pending = 0
  let empty = 0
  let marked = 0
  list.forEach((q) => {
    if (q && q.marked) marked += 1
    const state = q && q.cardState
    if (state === 'answered') saved += 1
    else if (state === 'partial') partial += 1
    else if (state === 'unanswered') empty += 1
    else pending += 1
  })
  return {
    saved,
    partial,
    pending,
    empty,
    marked,
    text: '已保存 ' + saved + ' · 部分作答 ' + partial + ' · 待同步 ' + pending + ' · 未作答 ' + empty + ' · 标记 ' + marked
  }
}
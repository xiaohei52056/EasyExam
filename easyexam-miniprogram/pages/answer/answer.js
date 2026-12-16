const api = require('../../utils/api')
const auth = require('../../utils/auth')
const format = require('../../utils/format')

Page({
  data: {
    recordId: null,
    loading: true,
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
    saveStatus: '',
    submitting: false,
    expired: false,
    showCard: false
  },

  onLoad(options) {
    if (!auth.requireLogin()) {
      return
    }
    this.recordId = options.recordId
    this.pendingSaves = {}
    this.saving = false
    this.setData({ recordId: options.recordId })
    this.loadPaper()
  },

  onShow() {
    if (this.data.paper && !this.data.expired && !this.data.submitting) {
      this.startTimer()
    }
  },

  onHide() {
    this.clearTimers()
    if (!this.data.submitting && this.pendingCount() > 0) {
      this.flushPendingSaves(1)
    }
  },

  onUnload() {
    this.clearTimers()
  },

  loadPaper() {
    this.setData({ loading: true, error: '' })
    api.getRecord(this.data.recordId)
      .then((response) => {
        const paper = response.data
        const questions = (paper.questions || []).map((item) => this.decorateQuestion(item))
        const current = questions[0] || null
        this.setData({
          loading: false,
          paper,
          questions,
          currentIndex: 0,
          current,
          answeredCount: paper.answeredCount || 0,
          unansweredCount: paper.unansweredCount || 0,
          countdownText: format.formatRemaining(paper.remainingSeconds || 0),
          remainingSeconds: paper.remainingSeconds || 0,
          urgent: (paper.remainingSeconds || 0) <= 300
        })
        this.countdownEndAt = Date.now() + Math.max(0, Number(paper.remainingSeconds) || 0) * 1000
        this.startTimer()
      })
      .catch((error) => {
        if (error.statusCode === 401) {
          this.setData({ loading: false })
          return
        }
        this.setData({ loading: false, error: error.message || '加载答题页失败' })
        wx.showModal({
          title: '无法继续答题',
          content: error.message || '请返回考试大厅',
          showCancel: false,
          success: () => this.goHall()
        })
      })
  },

  decorateQuestion(item) {
    const selected = item.selectedAnswer || ''
    const selectedKeys = item.type === 'MULTIPLE' && selected ? selected.split(',') : []
    const options = (item.options || []).map((option) => Object.assign({}, option, {
      checked: selectedKeys.indexOf(option.key) >= 0 || selected === option.key
    }))
    return Object.assign({}, item, {
      selectedAnswer: selected,
      selectedKeys,
      options,
      answered: item.answered || !!selected
    })
  },

  startTimer() {
    this.clearTimerOnly()
    if (!this.countdownEndAt) {
      return
    }
    this.tick()
    this.timer = setInterval(() => this.tick(), 1000)
  },

  tick() {
    const left = Math.max(0, Math.ceil((this.countdownEndAt - Date.now()) / 1000))
    this.setData({
      remainingSeconds: left,
      countdownText: format.formatRemaining(left),
      urgent: left <= 300
    })
    if (left <= 0) {
      this.clearTimers()
      this.autoSubmit()
    }
  },

  clearTimerOnly() {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
  },

  clearTimers() {
    this.clearTimerOnly()
    if (this.saveTimer) {
      clearTimeout(this.saveTimer)
      this.saveTimer = null
    }
  },

  selectSingle(event) {
    const key = event.detail.value
    const index = this.data.currentIndex
    const question = this.data.questions[index]
    if (!question) {
      return
    }
    question.selectedAnswer = key
    question.selectedKeys = []
    question.answered = true
    question.options = question.options.map((option) => Object.assign({}, option, {
      checked: option.key === key
    }))
    this.updateQuestion(index, question)
    this.scheduleSave(question.questionId, key)
  },

  selectMultiple(event) {
    const values = (event.detail.value || []).slice().sort()
    const index = this.data.currentIndex
    const question = this.data.questions[index]
    if (!question) {
      return
    }
    const answer = values.join(',')
    question.selectedAnswer = answer
    question.selectedKeys = values
    question.answered = values.length > 0
    question.options = question.options.map((option) => Object.assign({}, option, {
      checked: values.indexOf(option.key) >= 0
    }))
    this.updateQuestion(index, question)
    this.scheduleSave(question.questionId, answer)
  },

  selectJudge(event) {
    const value = event.currentTarget.dataset.value
    const index = this.data.currentIndex
    const question = this.data.questions[index]
    if (!question) {
      return
    }
    question.selectedAnswer = value
    question.selectedKeys = []
    question.answered = true
    this.updateQuestion(index, question)
    this.scheduleSave(question.questionId, value)
  },

  updateQuestion(index, question) {
    const patch = {
      ['questions[' + index + ']']: question,
      current: question
    }
    this.setData(patch)
    const answered = this.data.questions.filter((item) => item.answered).length
    this.setData({
      answeredCount: answered,
      unansweredCount: this.data.questions.length - answered
    })
  },

  scheduleSave(questionId, answer) {
    this.pendingSaves[questionId] = answer
    if (this.saveTimer) {
      clearTimeout(this.saveTimer)
    }
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null
      this.flushPendingSaves(1)
    }, 400)
  },

  pendingCount() {
    return Object.keys(this.pendingSaves || {}).length
  },

  flushPendingSaves(attempt) {
    if (this.saving || this.data.expired || this.data.submitting) {
      return Promise.resolve()
    }
    const ids = Object.keys(this.pendingSaves || {})
    if (ids.length === 0) {
      return Promise.resolve()
    }
    const batch = ids.map((id) => ({
      questionId: Number(id),
      answer: this.pendingSaves[id]
    }))
    ids.forEach((id) => {
      delete this.pendingSaves[id]
    })
    this.saving = true
    this.setData({ saveStatus: '自动保存中...' })
    return api.saveAnswers(this.data.recordId, batch)
      .then((response) => {
        this.saving = false
        this.setData({
          answeredCount: response.data.answeredCount,
          unansweredCount: response.data.unansweredCount,
          saveStatus: '已保存 ' + new Date().toLocaleTimeString()
        })
        if (this.pendingCount() > 0 && !this.saveTimer) {
          this.saveTimer = setTimeout(() => {
            this.saveTimer = null
            this.flushPendingSaves(1)
          }, 50)
        }
      })
      .catch((error) => {
        this.saving = false
        batch.forEach((item) => {
          const key = String(item.questionId)
          if (!(key in this.pendingSaves)) {
            this.pendingSaves[key] = item.answer
          }
        })
        if (error.statusCode === 401) {
          this.setData({ saveStatus: '登录已失效，请重新登录' })
          return
        }
        if (error.statusCode === 409) {
          this.setData({ expired: true, saveStatus: '考试已结束' })
          this.goResult()
          return
        }
        if (attempt < 3 && !this.data.expired) {
          this.setData({ saveStatus: '保存失败，正在重试...' })
          this.saveTimer = setTimeout(() => {
            this.saveTimer = null
            this.flushPendingSaves(attempt + 1)
          }, 1500)
          return
        }
        this.setData({ saveStatus: '保存失败，请检查网络后继续答题' })
      })
  },

  prev() {
    if (this.data.currentIndex <= 0) {
      return
    }
    this.jumpTo(this.data.currentIndex - 1)
  },

  next() {
    if (this.data.currentIndex >= this.data.questions.length - 1) {
      return
    }
    this.jumpTo(this.data.currentIndex + 1)
  },

  jump(event) {
    this.jumpTo(Number(event.currentTarget.dataset.index))
  },

  jumpTo(index) {
    const question = this.data.questions[index]
    if (!question) {
      return
    }
    this.setData({
      currentIndex: index,
      current: question,
      showCard: false
    })
  },

  toggleCard() {
    this.setData({ showCard: !this.data.showCard })
  },

  noop() {
  },

  manualSubmit() {
    if (this.data.submitting) {
      return
    }
    wx.showModal({
      title: '确认交卷',
      content: '交卷后答案锁定，不能再次修改。确认现在交卷？',
      success: (result) => {
        if (result.confirm) {
          this.clearTimers()
          this.flushBeforeSubmit(false)
        }
      }
    })
  },

  autoSubmit() {
    if (this.data.expired || this.data.submitting) {
      return
    }
    this.setData({ saveStatus: '时间到，正在保存并交卷...' })
    this.clearTimers()
    this.flushBeforeSubmit(true)
  },

  waitForSave() {
    if (!this.saving) {
      return Promise.resolve()
    }
    return new Promise((resolve) => {
      const startedAt = Date.now()
      const timer = setInterval(() => {
        if (!this.saving || Date.now() - startedAt > 3000) {
          clearInterval(timer)
          resolve()
        }
      }, 50)
    })
  },

  flushBeforeSubmit(auto) {
    let rounds = 0
    const run = () => {
      rounds += 1
      return this.flushPendingSaves(1)
        .then(() => this.waitForSave())
        .then(() => {
          if (this.pendingCount() > 0 && rounds < 3) {
            return run()
          }
          return null
        })
    }
    run().then(() => {
      if (auto) {
        this.setData({ expired: true })
      }
      this.doSubmit(auto)
    })
  },

  doSubmit(auto) {
    if (this.data.submitting || this.finished) {
      return
    }
    this.setData({ submitting: true, saveStatus: auto ? '时间到，正在交卷...' : '正在交卷...' })
    this.clearTimers()
    api.submitExam(this.data.recordId)
      .then(() => {
        this.setData({ submitting: false })
        wx.redirectTo({ url: '/pages/result/result?recordId=' + this.data.recordId })
      })
      .catch((error) => {
        this.setData({ submitting: false })
        if (error.statusCode === 401) {
          return
        }
        if (error.statusCode === 409) {
          this.goResult()
          return
        }
        wx.showModal({
          title: '交卷失败',
          content: error.message || '请检查网络后重试',
          showCancel: false,
          success: () => {
            if (!this.data.expired) {
              this.startTimer()
            }
          }
        })
      })
  },

  goResult() {
    if (this.finished) {
      return
    }
    this.finished = true
    wx.redirectTo({ url: '/pages/result/result?recordId=' + this.data.recordId })
  },

  goHall() {
    wx.switchTab({ url: '/pages/hall/hall' })
  }
})

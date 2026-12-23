const api = require('../../utils/api')
const auth = require('../../utils/auth')
const format = require('../../utils/format')
const session = require('../../utils/answer-session')

function greetingText(now) {
  const hour = (now || new Date()).getHours()
  if (hour < 6) {
    return '夜深了'
  }
  if (hour < 12) {
    return '上午好'
  }
  if (hour < 14) {
    return '中午好'
  }
  if (hour < 18) {
    return '下午好'
  }
  return '晚上好'
}

function isPublishedScore(item) {
  return !!item && item.releaseStatus === 'PUBLISHED' && item.totalScore !== null && item.totalScore !== undefined
}

function buildSummary(exams, historyRecords) {
  const publishedCount = historyRecords.filter(isPublishedScore).length
  return {
    availableCount: exams.filter((item) => item.state === 'AVAILABLE').length,
    inProgressCount: exams.filter((item) => item.state === 'IN_PROGRESS').length,
    pendingScoreCount: historyRecords.length - publishedCount
  }
}

function userView(user) {
  const current = user || {}
  const name = current.realName || current.username || '同学'
  return {
    displayName: name,
    avatarText: name.slice(0, 1),
    roleLabel: format.roleLabel(current.role),
    username: current.username ? '账号 ' + current.username : '未登录账号'
  }
}

Page({
  data: {
    greeting: '',
    displayName: '同学',
    avatarText: '同',
    roleLabel: '学生',
    username: '',
    loading: true,
    hasLoaded: false,
    error: '',
    examsTotal: 0,
    historyTotal: 0,
    summary: {
      availableCount: 0,
      inProgressCount: 0,
      pendingScoreCount: 0
    },
    resumeExam: null
  },

  onLoad() {
    this._loadSeq = 0
    this.setData({ greeting: greetingText(new Date()) })
  },

  onShow() {
    if (!auth.requireLogin()) {
      return
    }
    const cached = auth.getUser()
    if (cached) {
      this.applyUser(cached)
    }
    this.setData({ greeting: greetingText(new Date()) })
    return this.loadData().then(() => this.checkResumeExam())
  },

  /**
   * A2-5 小程序重启恢复入口：读取当前学生本地保存的进行中考试指针，
   * 向后端校验真实状态后展示“继续考试”卡片；已交卷/无效记录清理本地上下文。
   */
  checkResumeExam() {
    const owner = session.normalizeOwner(auth.getUser() || {}) || 'u:anonymous'
    const active = session.getActive(owner)
    if (!active) {
      if (this.data.resumeExam) this.setData({ resumeExam: null })
      return Promise.resolve(null)
    }
    return api.getRecord(active.recordId).then((response) => {
      const data = (response && response.data) || {}
      if (data.status && data.status !== 'IN_PROGRESS') {
        session.clearRecord(owner, active.recordId)
        this.setData({ resumeExam: null })
        return null
      }
      const view = {
        recordId: data.recordId !== undefined && data.recordId !== null ? data.recordId : active.recordId,
        examId: data.examId !== undefined && data.examId !== null ? data.examId : active.examId,
        title: data.examTitle || '进行中的考试',
        paperTitle: data.paperTitle || '',
        remainingText: format.formatRemaining(Math.max(0, Number(data.remainingSeconds) || 0)),
        answeredCount: typeof data.answeredCount === 'number' ? data.answeredCount : null,
        questionCount: typeof data.questionCount === 'number' ? data.questionCount : (data.questions || []).length,
        offline: false
      }
      this.setData({ resumeExam: view })
      return view
    }).catch((error) => {
      if (error && error.statusCode === 401) return null
      if (error && (error.statusCode === 409 || error.statusCode === 404 || error.statusCode === 403)) {
        session.clearRecord(owner, active.recordId)
        this.setData({ resumeExam: null })
        return null
      }
      // 网络异常：保留本地指针与草稿缓存，展示可重试的继续入口。
      this.setData({
        resumeExam: {
          recordId: active.recordId,
          examId: active.examId,
          title: '继续上次未结束的考试',
          paperTitle: '',
          remainingText: '--:--',
          answeredCount: null,
          questionCount: null,
          offline: true
        }
      })
      return null
    })
  },

  goResumeExam() {
    const resume = this.data.resumeExam
    if (!resume || !resume.recordId) return
    wx.navigateTo({
      url: '/pages/answer/answer?recordId=' + encodeURIComponent(resume.recordId) +
        (resume.examId ? '&examId=' + encodeURIComponent(resume.examId) : '')
    })
  },

  onPullDownRefresh() {
    this.loadData().finally(() => wx.stopPullDownRefresh())
  },

  applyUser(user) {
    const view = userView(user)
    this.setData({
      displayName: view.displayName,
      avatarText: view.avatarText,
      roleLabel: view.roleLabel,
      username: view.username
    })
  },

  loadData() {
    const seq = (this._loadSeq || 0) + 1
    this._loadSeq = seq
    this.setData({ loading: true, error: '' })

    return Promise.all([
      api.getMe(),
      api.listExams(1, 20),
      api.history(1, 30)
    ]).then((responses) => {
      if (this._loadSeq !== seq) {
        return
      }
      const user = responses[0].data || {}
      const examsPage = responses[1].data || {}
      const historyPage = responses[2].data || {}
      const rawExams = Array.isArray(examsPage.records) ? examsPage.records : []
      const historyRecords = Array.isArray(historyPage.records) ? historyPage.records : []
      const examsTotalValue = Number(examsPage.total)
      const historyTotalValue = Number(historyPage.total)
      const examsTotal = Number.isFinite(examsTotalValue) ? examsTotalValue : rawExams.length
      const historyTotal = Number.isFinite(historyTotalValue) ? historyTotalValue : historyRecords.length

      auth.setUser(user)
      const view = userView(user)
      this.setData({
        loading: false,
        hasLoaded: true,
        error: '',
        displayName: view.displayName,
        avatarText: view.avatarText,
        roleLabel: view.roleLabel,
        username: view.username,
        examsTotal,
        historyTotal,
        summary: buildSummary(rawExams, historyRecords)
      })
    }).catch((error) => {
      if (this._loadSeq !== seq) {
        return
      }
      if (error.statusCode === 401) {
        this.setData({ loading: false })
        return
      }
      this.setData({
        loading: false,
        error: error.message || '首页数据加载失败'
      })
    })
  },

  onRetry() {
    this.loadData()
  },

  goHall() {
    wx.switchTab({ url: '/pages/hall/hall' })
  },

  goLearning() {
    wx.switchTab({ url: '/pages/learning-center/learning-center' })
  }
})
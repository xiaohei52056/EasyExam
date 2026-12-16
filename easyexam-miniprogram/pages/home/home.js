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

function decorateExam(item) {
  const scoreState = format.examScoreState(item)
  return {
    examId: item.examId,
    title: item.title || '未命名考试',
    state: item.state,
    stateLabel: format.stateLabel(item.state),
    stateClass: format.stateClass(item.state),
    subjectPaperText: (item.subjectName || '-') + ' · ' + (item.paperTitle || '-'),
    questionCount: item.questionCount,
    totalScore: item.totalScore,
    durationMinutes: item.durationMinutes,
    startText: format.formatTime(item.startTime),
    endText: format.formatTime(item.endTime),
    timeText: format.formatTime(item.startTime) + ' 至 ' + format.formatTime(item.endTime),
    scoreStateText: scoreState ? scoreState.text : '',
    scoreStateClass: scoreState ? scoreState.className : ''
  }
}

function buildSummary(exams) {
  return {
    availableCount: exams.filter((item) => item.state === 'AVAILABLE').length,
    inProgressCount: exams.filter((item) => item.state === 'IN_PROGRESS').length,
    submittedCount: exams.filter((item) => item.state === 'SUBMITTED').length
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
    user: {},
    displayName: '同学',
    avatarText: '同',
    roleLabel: '学生',
    username: '',
    loading: true,
    hasLoaded: false,
    error: '',
    recentExams: [],
    examsTotal: 0,
    historyTotal: 0,
    historySummaryText: '暂无历史记录',
    summary: {
      availableCount: 0,
      inProgressCount: 0,
      submittedCount: 0
    },
    scopeNote: '',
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
      user: user || {},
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
      const rawExams = examsPage.records || []
      const historyRecords = historyPage.records || []
      const exams = rawExams.map(decorateExam)
      const recentExams = exams.slice(0, 4)
      const examsTotal = Number(examsPage.total)
      const historyTotal = Number(historyPage.total)

      auth.setUser(user)
      this.setData({
        loading: false,
        hasLoaded: true,
        error: '',
        user,
        displayName: userView(user).displayName,
        avatarText: userView(user).avatarText,
        roleLabel: userView(user).roleLabel,
        username: userView(user).username,
        recentExams,
        examsTotal: isNaN(examsTotal) ? exams.length : examsTotal,
        historyTotal: isNaN(historyTotal) ? historyRecords.length : historyTotal,
        historySummaryText: (isNaN(historyTotal) ? historyRecords.length : historyTotal) > 0
          ? '共 ' + (isNaN(historyTotal) ? historyRecords.length : historyTotal) + ' 条历史记录'
          : '暂无历史记录',
        summary: buildSummary(exams),
        scopeNote: exams.length > 0
          ? '基于已加载的最近 ' + exams.length + ' 场考试'
          : '当前暂无已加载的考试'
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

  openExam(event) {
    const examId = event.currentTarget.dataset.id
    if (!examId) {
      return
    }
    wx.navigateTo({ url: '/pages/detail/detail?examId=' + examId })
  },

  goHall() {
    wx.switchTab({ url: '/pages/hall/hall' })
  },

  goLearning() {
    wx.switchTab({ url: '/pages/learning-center/learning-center' })
  },

  goHistory() {
    wx.navigateTo({ url: '/pages/history/history' })
  },

  goCalendar() {
    wx.navigateTo({ url: '/pages/exam-calendar/exam-calendar' })
  },

  goProfile() {
    wx.switchTab({ url: '/pages/profile/profile' })
  }
})
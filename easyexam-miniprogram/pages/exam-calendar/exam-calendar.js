const api = require('../../utils/api')
const auth = require('../../utils/auth')
const format = require('../../utils/format')
const calendar = require('../../utils/calendar')

function decorateExam(item) {
  const scoreState = format.examScoreState(item)
  return Object.assign({}, item, {
    title: item.title || '未命名考试',
    stateLabel: format.stateLabel(item.state),
    stateClass: format.stateClass(item.state),
    subjectPaperText: (item.subjectName || '-') + ' · ' + (item.paperTitle || '-'),
    timeText: format.formatTime(item.startTime) + ' 至 ' + format.formatTime(item.endTime),
    scoreStateText: scoreState ? scoreState.text : '',
    scoreStateClass: scoreState ? scoreState.className : ''
  })
}

Page({
  data: {
    loading: true,
    error: '',
    loaded: false,
    exams: [],
    total: 0,
    scopeNote: '',
    scopePartial: false,
    weekdays: ['日', '一', '二', '三', '四', '五', '六'],
    year: 0,
    month: 0,
    monthLabel: '',
    cells: [],
    selectedDate: '',
    selectedDateLabel: '',
    selectedExams: [],
    monthHasExam: false,
    markedDayCount: 0,
    monthSummaryText: '本月暂无考试'
  },

  onLoad() {
    this._markedMap = {}
    this._examById = {}
    this._loadedOnce = false
  },

  onShow() {
    if (!auth.requireLogin()) {
      return
    }
    if (!this._loadedOnce) {
      return this.loadExams()
    }
  },

  onPullDownRefresh() {
    this.loadExams().finally(() => wx.stopPullDownRefresh())
  },

  loadExams() {
    this.setData({ loading: true, error: '' })
    return api.listExams(1, 20)
      .then((response) => {
        const page = response.data || {}
        const rawRecords = page.records || []
        const totalValue = Number(page.total)
        const total = isNaN(totalValue) ? rawRecords.length : totalValue
        const exams = rawRecords.map(decorateExam)
        const examById = {}
        exams.forEach((exam) => {
          examById[String(exam.examId)] = exam
        })
        this._examById = examById
        this._markedMap = calendar.buildMarkedMap(exams)
        this._loadedOnce = true

        const partial = total > exams.length
        const scopeNote = partial
          ? '当前仅加载最近 ' + exams.length + ' 场考试（共 ' + total + ' 场），未加载的考试不会显示在日历中。'
          : '已加载全部 ' + exams.length + ' 场考试。'
        const picked = calendar.pickDefaultMonth(exams, new Date())
        const firstDate = calendar.firstMarkedDateInMonth(this._markedMap, picked.year, picked.month)

        this.setData({
          loading: false,
          loaded: true,
          error: '',
          exams,
          total,
          scopeNote,
          scopePartial: partial
        })
        this.updateMonthView(picked.year, picked.month, firstDate)
      })
      .catch((error) => {
        if (error.statusCode === 401) {
          this.setData({ loading: false })
          return
        }
        this.setData({ loading: false, error: error.message || '加载考试日历失败' })
      })
  },

  updateMonthView(year, month, selectedDate) {
    const markedMap = this._markedMap || {}
    const examById = this._examById || {}
    const todayKey = calendar.dateKey(new Date())
    const prefix = calendar.monthPrefix(year, month) + '-'
    const markedDayCount = Object.keys(markedMap).filter((key) => key.indexOf(prefix) === 0).length
    const hasSelectedExamDate = !!selectedDate && markedDayCount > 0
    const safeSelected = hasSelectedExamDate ? selectedDate : ''
    const cells = calendar.buildMonthCells(year, month, markedMap, safeSelected, todayKey)
    const ids = safeSelected ? (markedMap[safeSelected] || []) : []
    const selectedExams = ids.map((id) => examById[String(id)]).filter(Boolean)

    this.setData({
      year,
      month,
      monthLabel: calendar.monthLabel(year, month),
      cells,
      selectedDate: safeSelected,
      selectedDateLabel: safeSelected ? calendar.formatDateLabel(safeSelected) : '',
      selectedExams,
      monthHasExam: markedDayCount > 0,
      markedDayCount,
      monthSummaryText: markedDayCount > 0
        ? '本月 ' + markedDayCount + ' 天有考试'
        : '本月暂无考试'
    })
  },

  changeMonth(delta) {
    if (!this.data.loaded) {
      return
    }
    const next = calendar.shiftMonth(this.data.year, this.data.month, delta)
    const firstDate = calendar.firstMarkedDateInMonth(this._markedMap || {}, next.year, next.month)
    this.updateMonthView(next.year, next.month, firstDate)
  },

  prevMonth() {
    this.changeMonth(-1)
  },

  nextMonth() {
    this.changeMonth(1)
  },

  selectDate(event) {
    if (!this.data.loaded) {
      return
    }
    const key = event.currentTarget.dataset.key
    if (!key || String(key).indexOf('blank-') === 0) {
      return
    }
    this.updateMonthView(this.data.year, this.data.month, key)
  },

  openExam(event) {
    const examId = event.currentTarget.dataset.id
    if (!examId) {
      return
    }
    wx.navigateTo({ url: '/pages/detail/detail?examId=' + examId })
  },

  onRetry() {
    this.loadExams()
  }
})
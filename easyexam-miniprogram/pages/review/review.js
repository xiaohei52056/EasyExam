const api = require('../../utils/api')
const auth = require('../../utils/auth')
const format = require('../../utils/format')

const TYPE_LABELS = {
  SINGLE: '单选题',
  MULTIPLE: '多选题',
  JUDGE: '判断题'
}

const STATUS_TEXT = {
  CORRECT: '正确',
  WRONG: '错误',
  UNANSWERED: '未作答'
}

const STATUS_CLASS = {
  CORRECT: 'review-correct',
  WRONG: 'review-wrong',
  UNANSWERED: 'review-unanswered'
}

function tokens(value) {
  if (!value) {
    return []
  }
  return String(value).toUpperCase().split(/[,，\s]+/).filter((item) => item.length > 0)
}

function judgeText(value) {
  const normalized = String(value || '').trim().toUpperCase()
  if (normalized === 'T' || normalized === 'TRUE' || normalized === '正确' || normalized === '1') {
    return '正确'
  }
  if (normalized === 'F' || normalized === 'FALSE' || normalized === '错误' || normalized === '0') {
    return '错误'
  }
  return value || ''
}

function optionLabel(option) {
  if (!option) {
    return ''
  }
  return option.text ? option.key + '. ' + option.text : option.key
}

function formatAnswer(answer, type, options) {
  const values = tokens(answer)
  if (values.length === 0) {
    return '未作答'
  }
  if (type === 'JUDGE') {
    return judgeText(values[0])
  }
  const labels = values.map((value) => {
    const option = (options || []).find((item) => item.key === value)
    return option ? optionLabel(option) : value
  })
  return labels.join('、')
}

function numberText(value) {
  if (value === null || value === undefined || value === '') {
    return '0'
  }
  return String(value)
}

function decorateQuestion(question, index) {
  const options = (question.options || []).map((option) => Object.assign({}, option, {
    selected: tokens(question.studentAnswer).indexOf(option.key) >= 0,
    correct: tokens(question.correctAnswer).indexOf(option.key) >= 0
  }))
  const status = question.answerStatus || (question.isCorrect === true ? 'CORRECT' : question.isCorrect === false ? 'WRONG' : 'UNANSWERED')
  return Object.assign({}, question, {
    questionNo: question.questionNo || index + 1,
    typeLabel: TYPE_LABELS[question.questionType] || question.questionType || '题目',
    options,
    studentAnswerText: formatAnswer(question.studentAnswer, question.questionType, options),
    correctAnswerText: formatAnswer(question.correctAnswer, question.questionType, options),
    statusText: STATUS_TEXT[status] || status || '未作答',
    statusClass: STATUS_CLASS[status] || 'review-unanswered',
    earnedScoreText: numberText(question.earnedScore),
    totalScoreText: numberText(question.totalScore),
    analysisText: question.analysis || '暂无解析'
  })
}

function decorateReview(review) {
  const questions = (review.questions || []).map(decorateQuestion)
  return Object.assign({}, review, {
    questions,
    submitText: format.formatTime(review.submitTime),
    reviewStatusText: review.reviewStatus === 'COMPLETED' ? '成绩已开放' : '成绩尚未开放',
    earnedScoreText: numberText(review.earnedScore),
    totalScoreText: numberText(review.totalScore),
    dataIncomplete: Number(review.questionCount || 0) !== questions.length
  })
}

Page({
  data: {
    loading: true,
    error: '',
    review: null
  },

  onLoad(options) {
    if (!auth.requireLogin()) {
      return
    }
    this.recordId = options.recordId
    if (!this.recordId) {
      this.setData({ loading: false, error: '缺少考试记录编号' })
      return
    }
    this.loadReview()
  },

  onPullDownRefresh() {
    this.loadReview().finally(() => wx.stopPullDownRefresh())
  },

  loadReview() {
    this.setData({ loading: true, error: '' })
    return api.getReview(this.recordId)
      .then((response) => {
        this.setData({ loading: false, review: decorateReview(response.data) })
      })
      .catch((error) => {
        if (error.statusCode === 401) {
          wx.reLaunch({ url: '/pages/login/login' })
          return
        }
        let message = error.message || '加载答题详情失败'
        if (error.statusCode === 404) {
          message = '无权访问该考试记录，或记录不存在'
        } else if (error.statusCode === 409) {
          message = '成绩尚未开放，暂不能查看答题详情'
        }
        this.setData({ loading: false, error: message })
      })
  },

  goHistory() {
    wx.redirectTo({ url: '/pages/history/history' })
  }
})

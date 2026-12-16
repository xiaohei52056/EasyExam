const TYPE_LABELS = {
  SINGLE: '单选题',
  MULTIPLE: '多选题',
  JUDGE: '判断题',
  FILL: '填空题',
  SHORT: '简答题',
  MEDIA: '多媒体题',
  CODE: '编程题'
}

const KIND_LABELS = {
  IMAGE: '图片',
  VIDEO: '视频',
  AUDIO: '音频',
  DOC: '文档'
}

const LANGUAGE_LABELS = {
  JAVA: 'Java',
  PYTHON: 'Python',
  C: 'C',
  CPP: 'C++',
  JAVASCRIPT: 'JavaScript',
  JS: 'JavaScript',
  SQL: 'SQL',
  GO: 'Go'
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

function hasValue(value) {
  return value !== null && value !== undefined && value !== ''
}

function isScoreNumber(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value)
  }
  if (typeof value === 'string' && value.trim() !== '') {
    return Number.isFinite(Number(value))
  }
  return false
}

function formatScoreValue(value) {
  if (!isScoreNumber(value)) {
    return ''
  }
  return typeof value === 'string' ? value.trim() : String(value)
}

function formatTimeText(value) {
  if (!hasValue(value)) {
    return '-'
  }
  return String(value).replace('T', ' ').slice(0, 16)
}

function formatSizeText(sizeBytes) {
  if (!isScoreNumber(sizeBytes)) {
    return ''
  }
  const size = Number(sizeBytes)
  if (size < 1024) {
    return size + ' B'
  }
  if (size < 1024 * 1024) {
    return (size / 1024).toFixed(1) + ' KB'
  }
  return (size / (1024 * 1024)).toFixed(1) + ' MB'
}

function statusLabel(status) {
  if (status === 'TIMEOUT_SUBMITTED') {
    return '超时交卷'
  }
  if (status === 'SUBMITTED') {
    return '已交卷'
  }
  if (status === 'IN_PROGRESS') {
    return '进行中'
  }
  return status || '已交卷'
}

function stageOf(item) {
  if (!item || typeof item !== 'object') {
    return {
      code: 'NOT_OPEN',
      published: false,
      label: '成绩尚未开放',
      badgeClass: 'state-wait',
      title: '成绩尚未开放',
      description: '成绩尚未发布，请稍后查看。'
    }
  }
  if (item.releaseStatus === 'PUBLISHED' && isScoreNumber(item.totalScore)) {
    const hasManual = item.hasManualQuestions === true
    return {
      code: hasManual ? 'PUBLISHED_MIXED' : 'PUBLISHED_PURE',
      published: true,
      label: '已发布',
      badgeClass: 'state-ready',
      title: '成绩已发布',
      description: '成绩已发布，可查看成绩详情与答题详情。',
      hasManual
    }
  }
  // 发布状态与分数不一致时保守处理，不展示任何分数。
  if (item.releaseStatus !== 'PUBLISHED') {
    if (item.gradingStatus === 'PENDING_MANUAL') {
      return {
        code: 'WAITING_MANUAL',
        published: false,
        label: '待阅卷',
        badgeClass: 'state-wait',
        title: '等待教师阅卷',
        description: '主观题需要教师评分，完成后才能查看成绩。'
      }
    }
    if (item.gradingStatus === 'GRADING') {
      return {
        code: 'GRADING',
        published: false,
        label: '阅卷中',
        badgeClass: 'state-progress',
        title: '教师正在阅卷',
        description: '部分主观题已评分，教师完成全部阅卷并发布成绩后才能查看。'
      }
    }
    if (item.gradingStatus === 'COMPLETED' || item.releaseStatus === 'READY') {
      return {
        code: 'WAITING_RELEASE',
        published: false,
        label: '待发布',
        badgeClass: 'state-progress',
        title: '阅卷已完成，等待成绩发布',
        description: '教师尚未开放成绩，请稍后查看。'
      }
    }
  }
  return {
    code: 'NOT_OPEN',
    published: false,
    label: '成绩尚未开放',
    badgeClass: 'state-wait',
    title: '成绩尚未开放',
    description: '成绩尚未发布，请稍后查看。'
  }
}

function decorateResult(raw, examDetail) {
  if (!raw || typeof raw !== 'object') {
    return null
  }
  const stage = stageOf(raw)
  const published = stage.published
  const hasFullScore = published && examDetail && isScoreNumber(examDetail.totalScore)
  return {
    recordId: raw.recordId,
    examId: raw.examId,
    examTitle: raw.examTitle || '考试记录',
    status: raw.status || '',
    statusLabel: statusLabel(raw.status),
    startTimeText: formatTimeText(raw.startTime),
    deadlineText: formatTimeText(raw.deadline),
    submitTimeText: formatTimeText(raw.submitTime),
    questionCountText: hasValue(raw.questionCount) ? String(raw.questionCount) : '',
    gradingStatus: raw.gradingStatus || '',
    releaseStatus: raw.releaseStatus || '',
    hasManualQuestions: raw.hasManualQuestions === true,
    stage,
    published,
    isPurePublished: stage.code === 'PUBLISHED_PURE',
    isMixedPublished: stage.code === 'PUBLISHED_MIXED',
    isWaitingManual: stage.code === 'WAITING_MANUAL',
    isGrading: stage.code === 'GRADING',
    isWaitingRelease: stage.code === 'WAITING_RELEASE',
    isNotOpen: stage.code === 'NOT_OPEN',
    canViewReview: published,
    canViewScoreDetail: published,
    totalScoreText: published ? formatScoreValue(raw.totalScore) : '',
    showFullScore: hasFullScore,
    fullScoreText: hasFullScore ? formatScoreValue(examDetail.totalScore) : '',
    showCorrectCount: published && isScoreNumber(raw.correctCount),
    correctCountText: published && isScoreNumber(raw.correctCount) ? formatScoreValue(raw.correctCount) : '',
    scoreStateLabel: stage.label,
    scoreStateClass: stage.badgeClass
  }
}

function decorateScoreDetail(raw, examDetail) {
  if (!raw || typeof raw !== 'object') {
    return null
  }
  const stage = stageOf(raw)
  const published = stage.published
  const hasFullScore = published && examDetail && isScoreNumber(examDetail.totalScore)
  const hasExamWindow = !!(examDetail && hasValue(examDetail.startTime) && hasValue(examDetail.endTime))
  const examWindowText = hasExamWindow
    ? formatTimeText(examDetail.startTime) + ' 至 ' + formatTimeText(examDetail.endTime)
    : ''
  const showObjective = published && isScoreNumber(raw.objectiveScore)
  const showSubjective = published && raw.hasManualQuestions === true && isScoreNumber(raw.subjectiveScore)
  return {
    recordId: raw.recordId,
    examId: raw.examId,
    examTitle: raw.examTitle || '考试记录',
    status: raw.status || '',
    statusLabel: statusLabel(raw.status),
    startTimeText: formatTimeText(raw.startTime),
    submitTimeText: formatTimeText(raw.submitTime),
    deadlineText: formatTimeText(raw.deadline),
    questionCountText: hasValue(raw.questionCount) ? String(raw.questionCount) : '',
    showQuestionCount: hasValue(raw.questionCount),
    hasManualQuestions: raw.hasManualQuestions === true,
    stage,
    published,
    isPurePublished: stage.code === 'PUBLISHED_PURE',
    isMixedPublished: stage.code === 'PUBLISHED_MIXED',
    isWaitingManual: stage.code === 'WAITING_MANUAL',
    isGrading: stage.code === 'GRADING',
    isWaitingRelease: stage.code === 'WAITING_RELEASE',
    isNotOpen: stage.code === 'NOT_OPEN',
    canViewReview: published,
    examTimeText: hasExamWindow ? examWindowText : '未提供',
    showExamWindow: hasExamWindow,
    totalScoreText: published ? formatScoreValue(raw.totalScore) : '',
    showFullScore: hasFullScore,
    fullScoreText: hasFullScore ? formatScoreValue(examDetail.totalScore) : '',
    showObjectiveScore: showObjective,
    objectiveScoreText: showObjective ? formatScoreValue(raw.objectiveScore) : '',
    showSubjectiveScore: showSubjective,
    subjectiveScoreText: showSubjective ? formatScoreValue(raw.subjectiveScore) : '',
    showCorrectCount: published && isScoreNumber(raw.correctCount),
    correctCountText: published && isScoreNumber(raw.correctCount) ? formatScoreValue(raw.correctCount) : '',
    showWrongCount: published && isScoreNumber(raw.wrongCount),
    wrongCountText: published && isScoreNumber(raw.wrongCount) ? formatScoreValue(raw.wrongCount) : '',
    showUnansweredCount: published && isScoreNumber(raw.unansweredCount),
    unansweredCountText: published && isScoreNumber(raw.unansweredCount) ? formatScoreValue(raw.unansweredCount) : '',
    scoreStateLabel: published ? '已发布' : stage.label,
    scoreStateClass: stage.badgeClass
  }
}

function decorateHistoryRecord(raw) {
  if (!raw || typeof raw !== 'object') {
    return null
  }
  const stage = stageOf(raw)
  const published = stage.published
  return {
    recordId: raw.recordId,
    examId: raw.examId,
    examTitle: raw.examTitle || '考试记录',
    statusLabel: statusLabel(raw.status),
    submitTimeText: formatTimeText(raw.submitTime),
    questionCountText: hasValue(raw.questionCount) ? String(raw.questionCount) + ' 题' : '',
    stage,
    published,
    scoreText: published ? formatScoreValue(raw.totalScore) : '',
    hasManualQuestions: raw.hasManualQuestions === true,
    actionLabel: published ? '查看成绩详情' : '查看处理进度'
  }
}

function splitTokens(value) {
  if (!hasValue(value)) {
    return []
  }
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter((item) => item.length > 0)
  }
  return String(value).split(/[,，\s]+/).map((item) => item.trim()).filter((item) => item.length > 0)
}

function judgeText(value) {
  const normalized = String(value || '').trim().toUpperCase()
  if (normalized === 'T' || normalized === 'TRUE' || normalized === '正确' || normalized === '1') {
    return '正确'
  }
  if (normalized === 'F' || normalized === 'FALSE' || normalized === '错误' || normalized === '0') {
    return '错误'
  }
  return hasValue(value) ? String(value) : '未作答'
}

function formatAnswer(value, type, options) {
  if (!hasValue(value)) {
    return '未作答'
  }
  if (type === 'JUDGE') {
    return judgeText(value)
  }
  if (type === 'SINGLE' || type === 'MULTIPLE') {
    const values = splitTokens(value)
    if (values.length === 0) {
      return '未作答'
    }
    const optionList = Array.isArray(options) ? options : []
    return values.map((item) => {
      const matched = optionList.find((option) => String(option.key || '').toUpperCase() === item.toUpperCase())
      if (!matched) {
        return item
      }
      return matched.text ? matched.key + '. ' + matched.text : String(matched.key)
    }).join('、')
  }
  return String(value)
}

function languageLabel(language) {
  if (!hasValue(language)) {
    return '未指定语言'
  }
  const key = String(language).toUpperCase()
  return LANGUAGE_LABELS[key] || String(language)
}

function decorateAttachment(attachment) {
  const source = attachment && typeof attachment === 'object' ? attachment : {}
  const kind = source.kind || 'FILE'
  const fileKey = hasValue(source.fileKey) ? String(source.fileKey) : ''
  return {
    fileKey,
    kind,
    kindLabel: KIND_LABELS[kind] || '附件',
    originalName: source.originalName ? String(source.originalName) : '附件',
    contentType: source.contentType ? String(source.contentType) : '',
    sizeText: formatSizeText(source.sizeBytes),
    isImage: kind === 'IMAGE',
    isVideo: kind === 'VIDEO',
    isAudio: kind === 'AUDIO',
    isDoc: kind === 'DOC',
    localPath: '',
    downloading: false,
    downloaded: false,
    downloadText: '下载查看',
    statusText: '',
    errorText: ''
  }
}

function decorateFillRows(blankResults) {
  if (!Array.isArray(blankResults)) {
    return []
  }
  return blankResults.map((item, index) => {
    const source = item && typeof item === 'object' ? item : {}
    const no = hasValue(source.no) ? source.no : index + 1
    const rawValue = hasValue(source.studentValue) ? String(source.studentValue) : ''
    let studentDisplay = rawValue
    if (rawValue === '') {
      studentDisplay = '未作答'
    } else if (rawValue.trim() === '') {
      studentDisplay = '（空白字符）'
    }
    const accepted = Array.isArray(source.acceptedAnswers)
      ? source.acceptedAnswers.map((answer) => String(answer)).filter((answer) => answer.length > 0)
      : []
    const correct = source.correct === true
    return {
      no,
      label: '第 ' + no + ' 空',
      studentDisplay,
      correct,
      correctLabel: correct ? '正确' : '错误',
      statusClass: correct ? 'status-correct' : 'status-wrong',
      acceptedText: accepted.length > 0 ? accepted.join(' / ') : '未提供'
    }
  })
}

function decorateReviewQuestion(question, index) {
  const source = question && typeof question === 'object' ? question : {}
  const type = source.questionType || ''
  const typeLabel = TYPE_LABELS[type] || type || '未知题型'
  const isManual = source.gradingMode === 'MANUAL' || ['SHORT', 'MEDIA', 'CODE'].indexOf(type) >= 0
  const studentTokens = splitTokens(source.studentAnswer).map((item) => item.toUpperCase())
  const correctTokens = splitTokens(source.correctAnswer).map((item) => item.toUpperCase())
  const rawOptions = Array.isArray(source.options) ? source.options : []
  const options = rawOptions.map((option, optionIndex) => {
    const item = option && typeof option === 'object' ? option : {}
    const key = hasValue(item.key) ? String(item.key) : String(optionIndex + 1)
    const selected = studentTokens.indexOf(key.toUpperCase()) >= 0
    const correct = correctTokens.indexOf(key.toUpperCase()) >= 0
    return {
      key,
      text: hasValue(item.text) ? String(item.text) : '',
      selected,
      correct
    }
  })
  let status = source.answerStatus || ''
  if (!STATUS_TEXT[status]) {
    if (source.isCorrect === true) {
      status = 'CORRECT'
    } else if (source.isCorrect === false) {
      status = 'WRONG'
    } else {
      status = 'UNANSWERED'
    }
  }
  const hasEarned = isScoreNumber(source.earnedScore)
  const hasTotal = isScoreNumber(source.totalScore)
  const answerTextRaw = source.answerText !== null && source.answerText !== undefined
    ? String(source.answerText)
    : (source.studentAnswer !== null && source.studentAnswer !== undefined ? String(source.studentAnswer) : '')
  const fillRows = type === 'FILL' ? decorateFillRows(source.blankResults) : []
  const attachments = type === 'MEDIA' && Array.isArray(source.attachments)
    ? source.attachments.map(decorateAttachment)
    : []
  const graderComment = source.graderComment !== null && source.graderComment !== undefined
    ? String(source.graderComment)
    : ''
  const hasComment = isManual && graderComment.trim() !== ''
  const answerJson = source.answerJson && typeof source.answerJson === 'object' ? source.answerJson : null
  const correctAnswerText = formatAnswer(source.correctAnswer, type, options)
  const hasCorrectAnswer = hasValue(source.correctAnswer)
  const studentAnswerText = formatAnswer(source.studentAnswer, type, options)
  const shortOrMediaText = answerTextRaw
  const codeText = answerTextRaw
  const codeLanguage = answerJson && hasValue(answerJson.language) ? String(answerJson.language) : ''
  const analysisText = hasValue(source.analysis) ? String(source.analysis) : ''
  return {
    questionId: source.questionId,
    questionNo: hasValue(source.questionNo) ? source.questionNo : index + 1,
    questionType: type,
    typeLabel,
    questionContent: source.questionContent ? String(source.questionContent) : '',
    options,
    hasOptions: options.length > 0,
    isSingle: type === 'SINGLE',
    isMultiple: type === 'MULTIPLE',
    isJudge: type === 'JUDGE',
    isFill: type === 'FILL',
    isShort: type === 'SHORT',
    isMedia: type === 'MEDIA',
    isCode: type === 'CODE',
    isChoice: type === 'SINGLE' || type === 'MULTIPLE' || type === 'JUDGE',
    isManual,
    gradingMode: isManual ? 'MANUAL' : 'AUTO',
    gradingStatus: source.gradingStatus || '',
    answerStatus: status,
    statusText: STATUS_TEXT[status] || status || '未作答',
    statusClass: STATUS_CLASS[status] || 'review-unanswered',
    hasScore: hasEarned && hasTotal,
    earnedScoreText: hasEarned ? formatScoreValue(source.earnedScore) : '',
    totalScoreText: hasTotal ? formatScoreValue(source.totalScore) : '',
    studentAnswerText,
    correctAnswerText: hasCorrectAnswer ? correctAnswerText : '未提供',
    hasCorrectAnswer,
    showCorrectAnswer: hasCorrectAnswer,
    fillRows,
    hasFillRows: fillRows.length > 0,
    answerText: shortOrMediaText,
    hasAnswerText: shortOrMediaText.length > 0,
    shortAnswerDisplay: shortOrMediaText.length > 0 ? shortOrMediaText : '未作答',
    mediaTextDisplay: shortOrMediaText.length > 0 ? shortOrMediaText : '未作答',
    codeText: codeText.length > 0 ? codeText : '未提交代码',
    hasCodeText: codeText.length > 0,
    codeLanguageLabel: languageLabel(codeLanguage),
    attachments,
    hasAttachments: attachments.length > 0,
    manual: {
      show: isManual,
      hasScore: hasEarned && hasTotal,
      scoreText: hasEarned && hasTotal
        ? formatScoreValue(source.earnedScore) + ' / ' + formatScoreValue(source.totalScore) + ' 分'
        : '未评分',
      statusLabel: source.gradingStatus === 'GRADED_MANUAL'
        ? '教师已评分'
        : source.gradingStatus === 'PENDING_MANUAL'
          ? '教师待评分'
          : '',
      hasComment,
      comment: hasComment ? graderComment : '',
      gradedAtText: hasValue(source.gradedAt) ? formatTimeText(source.gradedAt) : ''
    },
    analysisText,
    hasAnalysis: analysisText.length > 0
  }
}

function decorateReview(raw) {
  if (!raw || typeof raw !== 'object') {
    return null
  }
  const questions = Array.isArray(raw.questions)
    ? raw.questions.map(decorateReviewQuestion)
    : []
  const hasEarned = isScoreNumber(raw.earnedScore)
  const hasTotal = isScoreNumber(raw.totalScore)
  return {
    recordId: raw.recordId,
    examId: raw.examId,
    examTitle: raw.examTitle || '考试记录',
    studentName: raw.studentName || '',
    earnedScoreText: hasEarned ? formatScoreValue(raw.earnedScore) : '',
    totalScoreText: hasTotal ? formatScoreValue(raw.totalScore) : '',
    showScore: hasEarned && hasTotal,
    correctCountText: isScoreNumber(raw.correctCount) ? formatScoreValue(raw.correctCount) : '-',
    wrongCountText: isScoreNumber(raw.wrongCount) ? formatScoreValue(raw.wrongCount) : '-',
    unansweredCountText: isScoreNumber(raw.unansweredCount) ? formatScoreValue(raw.unansweredCount) : '-',
    questionCountText: isScoreNumber(raw.questionCount) ? formatScoreValue(raw.questionCount) : String(questions.length),
    submitTimeText: formatTimeText(raw.submitTime),
    subjectiveScoreText: isScoreNumber(raw.subjectiveScore) ? formatScoreValue(raw.subjectiveScore) : '',
    gradingStatus: raw.gradingStatus || '',
    releaseStatus: raw.releaseStatus || '',
    reviewStatus: raw.reviewStatus || '',
    published: raw.releaseStatus === 'PUBLISHED',
    statusLabel: raw.releaseStatus === 'PUBLISHED' ? '成绩已发布' : '成绩尚未开放',
    questions,
    dataIncomplete: Number(raw.questionCount || 0) !== questions.length
  }
}

module.exports = {
  TYPE_LABELS,
  KIND_LABELS,
  LANGUAGE_LABELS,
  hasValue,
  isScoreNumber,
  formatScoreValue,
  formatTimeText,
  formatSizeText,
  statusLabel,
  stageOf,
  decorateResult,
  decorateScoreDetail,
  decorateHistoryRecord,
  decorateAttachment,
  decorateFillRows,
  decorateReviewQuestion,
  decorateReview
}
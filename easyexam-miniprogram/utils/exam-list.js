const format = require('./format')

/**
 * 考试大厅/分类页共享的纯数据逻辑。
 * 所有分类、搜索与概览均基于后端真实返回并已加载的考试数据，不做全库推断。
 */

const CATEGORY_DEFS = [
  { key: 'all', label: '全部考试', title: '全部考试' },
  { key: 'notStarted', label: '未开始', title: '未开始考试' },
  { key: 'available', label: '可参加', title: '可参加考试' },
  { key: 'inProgress', label: '进行中', title: '进行中考试' },
  { key: 'submitted', label: '已交卷', title: '已交卷考试' },
  { key: 'ended', label: '已结束', title: '已结束考试' }
]

const CATEGORY_BY_KEY = {}
CATEGORY_DEFS.forEach((item) => {
  CATEGORY_BY_KEY[item.key] = item
})

const STATE_TO_CATEGORY = {
  NOT_STARTED: 'notStarted',
  AVAILABLE: 'available',
  IN_PROGRESS: 'inProgress',
  SUBMITTED: 'submitted',
  ENDED: 'ended'
}

function normalizeCategory(category) {
  return CATEGORY_BY_KEY[category] ? category : 'all'
}

function categoryLabel(category) {
  return CATEGORY_BY_KEY[normalizeCategory(category)].label
}

function categoryTitle(category) {
  return CATEGORY_BY_KEY[normalizeCategory(category)].title
}

function categoryForState(state) {
  return STATE_TO_CATEGORY[state] || ''
}

function isFiniteNumber(value) {
  if (value === null || value === undefined || value === '') {
    return false
  }
  return !isNaN(Number(value))
}

function scoreAction(item) {
  const scoreState = format.examScoreState(item)
  const published = item.releaseStatus === 'PUBLISHED'
  if (item.state === 'IN_PROGRESS' && item.recordId !== null && item.recordId !== undefined) {
    return { action: 'answer', actionLabel: '继续答题' }
  }
  if (item.state === 'SUBMITTED') {
    if (published && item.recordId !== null && item.recordId !== undefined) {
      return { action: 'result', actionLabel: '查看成绩' }
    }
    return { action: 'detail', actionLabel: scoreState ? '查看详情（' + scoreState.text + '）' : '查看详情' }
  }
  if (item.state === 'AVAILABLE') {
    return { action: 'detail', actionLabel: '查看详情' }
  }
  if (item.state === 'ENDED') {
    return { action: 'detail', actionLabel: '查看详情' }
  }
  if (item.state === 'NOT_STARTED') {
    return { action: 'detail', actionLabel: '查看详情' }
  }
  return { action: 'detail', actionLabel: '查看详情' }
}

function decorateExam(item) {
  const raw = item || {}
  const scoreState = format.examScoreState(raw)
  const actionInfo = scoreAction(raw)
  const subjectName = raw.subjectName || ''
  const paperTitle = raw.paperTitle || ''
  let subjectPaperText = ''
  if (subjectName && paperTitle) {
    subjectPaperText = subjectName + ' · ' + paperTitle
  } else if (subjectName) {
    subjectPaperText = subjectName + ' · 试卷信息未提供'
  } else if (paperTitle) {
    subjectPaperText = '课程信息未提供 · ' + paperTitle
  } else {
    subjectPaperText = '课程与试卷信息未提供'
  }
  const durationMinutes = isFiniteNumber(raw.durationMinutes) ? Number(raw.durationMinutes) : null
  const questionCount = isFiniteNumber(raw.questionCount) ? Number(raw.questionCount) : null
  const totalScore = isFiniteNumber(raw.totalScore) ? Number(raw.totalScore) : null
  const recordId = raw.recordId === null || raw.recordId === undefined || raw.recordId === '' ? null : raw.recordId
  const searchSource = [raw.title || '', subjectName, paperTitle].join(' ').toLowerCase()
  return Object.assign({}, raw, {
    examId: raw.examId,
    title: raw.title || '未命名考试',
    state: raw.state || '',
    stateLabel: format.stateLabel(raw.state),
    stateClass: format.stateClass(raw.state),
    subjectText: subjectName || '课程信息未提供',
    paperText: paperTitle || '试卷信息未提供',
    subjectPaperText,
    startText: format.formatTime(raw.startTime),
    endText: format.formatTime(raw.endTime),
    deadlineText: raw.deadline ? format.formatTime(raw.deadline) : '',
    durationText: durationMinutes === null ? '时长未提供' : durationMinutes + ' 分钟',
    questionCountText: questionCount === null ? '题量未提供' : questionCount + ' 题',
    totalScoreText: totalScore === null ? '总分未提供' : totalScore + ' 分',
    scoreStateText: scoreState ? scoreState.text : '',
    scoreStateClass: scoreState ? scoreState.className : '',
    releaseStatus: raw.releaseStatus || '',
    gradingStatus: raw.gradingStatus || '',
    recordId,
    recordIdText: recordId === null ? '' : '记录 #' + recordId,
    action: actionInfo.action,
    actionLabel: actionInfo.actionLabel,
    searchSource
  })
}

function buildOverview(rawExams) {
  const overview = {
    all: 0,
    notStarted: 0,
    available: 0,
    inProgress: 0,
    submitted: 0,
    ended: 0
  }
  ;(rawExams || []).forEach((exam) => {
    overview.all += 1
    const key = categoryForState(exam && exam.state)
    if (key && Object.prototype.hasOwnProperty.call(overview, key)) {
      overview[key] += 1
    }
  })
  return overview
}

function buildCategoryOptions(rawExams) {
  const overview = buildOverview(rawExams)
  return CATEGORY_DEFS.map((def) => ({
    key: def.key,
    label: def.label,
    title: def.title,
    count: overview[def.key] || 0
  }))
}

function filterExams(rawExams, category, keyword) {
  const safeCategory = normalizeCategory(category)
  const query = String(keyword || '').trim().toLowerCase()
  return (rawExams || []).filter((exam) => {
    if (safeCategory !== 'all' && categoryForState(exam && exam.state) !== safeCategory) {
      return false
    }
    if (!query) {
      return true
    }
    const haystack = exam && typeof exam.searchSource === 'string'
      ? exam.searchSource
      : [exam && exam.title, exam && exam.subjectName, exam && exam.paperTitle].join(' ').toLowerCase()
    return haystack.indexOf(query) >= 0
  })
}

function mergeExamPages(existing, incoming) {
  const merged = []
  const seen = {}
  ;(existing || []).concat(incoming || []).forEach((exam) => {
    if (!exam || exam.examId === null || exam.examId === undefined) {
      return
    }
    const key = String(exam.examId)
    if (seen[key]) {
      return
    }
    seen[key] = true
    merged.push(exam)
  })
  return merged
}

function normalizeTotal(total, fallback) {
  const value = Number(total)
  return isNaN(value) || value < 0 ? fallback : value
}

function buildScopeNote(loadedCount, total) {
  const loaded = Math.max(0, Number(loadedCount) || 0)
  const safeTotal = normalizeTotal(total, loaded)
  if (loaded === 0) {
    return '暂无可展示的已加载考试数据。'
  }
  if (loaded >= safeTotal) {
    return '已加载全部 ' + safeTotal + ' 场考试 · 分类与搜索仅基于这些真实考试数据。'
  }
  return '当前展示已加载的 ' + loaded + ' 场考试（共 ' + safeTotal + ' 场）· 分类与搜索仅基于已加载数据，不代表全部考试。'
}

function buildSearchScope(loadedCount, total, keyword) {
  const loaded = Math.max(0, Number(loadedCount) || 0)
  const safeTotal = normalizeTotal(total, loaded)
  if (loaded === 0) {
    return '暂无可搜索的已加载考试。'
  }
  const query = String(keyword || '').trim()
  if (query) {
    return '搜索范围：当前已加载的 ' + loaded + ' 场考试（共 ' + safeTotal + ' 场），按考试名称/课程/试卷匹配，不代表全部考试。'
  }
  return '搜索范围：仅当前已加载的 ' + loaded + ' 场考试（共 ' + safeTotal + ' 场）。'
}

function buildListSummary(loadedCount, total, filteredCount, category, keyword) {
  const loaded = Math.max(0, Number(loadedCount) || 0)
  const safeTotal = normalizeTotal(total, loaded)
  const filtered = Math.max(0, Number(filteredCount) || 0)
  return '已加载 ' + loaded + '/' + safeTotal + ' 场 · ' + categoryLabel(category) + ' ' + filtered + ' 场'
}

function hasMorePages(loadedCount, total) {
  const loaded = Math.max(0, Number(loadedCount) || 0)
  const safeTotal = normalizeTotal(total, loaded)
  return loaded < safeTotal
}

module.exports = {
  CATEGORY_DEFS,
  STATE_TO_CATEGORY,
  normalizeCategory,
  categoryLabel,
  categoryTitle,
  categoryForState,
  decorateExam,
  buildOverview,
  buildCategoryOptions,
  filterExams,
  mergeExamPages,
  buildScopeNote,
  buildSearchScope,
  buildListSummary,
  hasMorePages
}
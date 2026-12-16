const STATE_LABELS = {
  NOT_STARTED: '未开始',
  AVAILABLE: '可参加',
  IN_PROGRESS: '进行中',
  SUBMITTED: '已交卷',
  ENDED: '已结束'
}

const STATE_CLASSES = {
  NOT_STARTED: 'state-wait',
  AVAILABLE: 'state-ready',
  IN_PROGRESS: 'state-progress',
  SUBMITTED: 'state-done',
  ENDED: 'state-ended'
}

const ROLE_LABELS = {
  STUDENT: '学生',
  TEACHER: '教师'
}

function stateLabel(state) {
  return STATE_LABELS[state] || state || '-'
}

function stateClass(state) {
  return STATE_CLASSES[state] || 'state-ended'
}

function roleLabel(role) {
  return ROLE_LABELS[role] || '用户'
}

function formatTime(value) {
  if (!value) {
    return '-'
  }
  return String(value).replace('T', ' ').slice(0, 16)
}

function formatRemaining(seconds) {
  const value = Math.max(0, Number(seconds) || 0)
  const h = Math.floor(value / 3600)
  const m = Math.floor((value % 3600) / 60)
  const s = value % 60
  const pad = (n) => (n < 10 ? '0' + n : String(n))
  return h > 0 ? h + ':' + pad(m) + ':' + pad(s) : pad(m) + ':' + pad(s)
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
  return status || '-'
}

function gradingLabel(gradingStatus) {
  if (gradingStatus === 'PENDING_MANUAL') {
    return '待阅卷'
  }
  if (gradingStatus === 'GRADING') {
    return '阅卷中'
  }
  if (gradingStatus === 'AUTO_COMPLETED') {
    return '自动阅卷完成'
  }
  return ''
}

function releaseLabel(releaseStatus) {
  if (releaseStatus === 'PUBLISHED') {
    return '已出分'
  }
  if (releaseStatus === 'READY' || releaseStatus === 'NOT_READY') {
    return '待发布'
  }
  return ''
}

/**
 * 已交卷记录的阅卷/发布状态标签。未发布状态不携带任何分数或对错统计。
 */
function scoreState(item) {
  if (!item) {
    return null
  }
  if (item.releaseStatus === 'PUBLISHED') {
    return { text: '已出分', className: 'state-ready' }
  }
  if (item.gradingStatus === 'PENDING_MANUAL') {
    return { text: '待阅卷', className: 'state-wait' }
  }
  if (item.gradingStatus === 'GRADING') {
    return { text: '阅卷中', className: 'state-progress' }
  }
  if (item.releaseStatus === 'READY' || item.releaseStatus === 'NOT_READY') {
    return { text: '待发布', className: 'state-progress' }
  }
  return null
}

function examScoreState(exam) {
  if (!exam) {
    return null
  }
  const submitted = exam.state === 'SUBMITTED' || exam.status === 'SUBMITTED' || exam.status === 'TIMEOUT_SUBMITTED'
  if (!submitted) {
    return null
  }
  return scoreState(exam)
}

module.exports = {
  stateLabel,
  stateClass,
  roleLabel,
  formatTime,
  formatRemaining,
  statusLabel,
  gradingLabel,
  releaseLabel,
  scoreState,
  examScoreState
}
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

function stateLabel(state) {
  return STATE_LABELS[state] || state || '-'
}

function stateClass(state) {
  return STATE_CLASSES[state] || 'state-ended'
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

module.exports = {
  stateLabel,
  stateClass,
  formatTime,
  formatRemaining,
  statusLabel
}

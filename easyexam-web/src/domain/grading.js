import { CODE_LANGUAGE_MAP, MEDIA_KIND_MAP, formatDateTime, getQuestionTypeLabel } from './questionTypes'

export const MANUAL_QUESTION_TYPES = Object.freeze(['SHORT', 'MEDIA', 'CODE'])

export function isManualQuestionType(type) {
  return MANUAL_QUESTION_TYPES.includes(type)
}

export const GRADING_STATUS_META = Object.freeze({
  AUTO_COMPLETED: { label: '自动阅卷完成', tone: 'blue' },
  PENDING_MANUAL: { label: '待阅卷', tone: 'orange' },
  GRADING: { label: '阅卷中', tone: 'blue' },
  COMPLETED: { label: '阅卷完成', tone: 'blue' }
})

export const RELEASE_STATUS_META = Object.freeze({
  NOT_READY: { label: '未就绪', tone: 'gray' },
  READY: { label: '待发布', tone: 'purple' },
  PUBLISHED: { label: '已发布', tone: 'green' }
})

export const RECORD_STATUS_META = Object.freeze({
  IN_PROGRESS: { label: '进行中', tone: 'gray' },
  SUBMITTED: { label: '已交卷', tone: 'blue' },
  TIMEOUT_SUBMITTED: { label: '超时交卷', tone: 'orange' }
})

export const EXAM_STATUS_LABELS = Object.freeze({
  DRAFT: '草稿',
  PUBLISHED: '已发布',
  CLOSED: '已关闭'
})

export const WORKBENCH_STATUS_META = Object.freeze({
  NO_TASK: { label: '暂无人工阅卷任务', tone: 'gray' },
  PENDING: { label: '待阅卷', tone: 'orange' },
  GRADING: { label: '阅卷中', tone: 'blue' },
  GRADING_COMPLETED: { label: '全部阅卷完成', tone: 'blue' },
  READY_TO_RELEASE: { label: '待发布', tone: 'purple' },
  PARTIALLY_PUBLISHED: { label: '部分发布', tone: 'purple' },
  ALL_PUBLISHED: { label: '全部发布', tone: 'green' }
})

export const WORKBENCH_STATUS_OPTIONS = Object.freeze(
  Object.keys(WORKBENCH_STATUS_META).map((value) => ({
    value,
    label: WORKBENCH_STATUS_META[value].label
  }))
)

export function statusTagClass(tone) {
  const safeTone = ['orange', 'blue', 'purple', 'green', 'red', 'gray'].includes(tone) ? tone : 'gray'
  return `status-tag status-tag--${safeTone}`
}

/**
 * 把后端真实计数映射为工作台展示状态；不改变后端状态，只用于列表展示/筛选。
 */
export function resolveWorkbenchStatus(exam) {
  const submitted = Number(exam?.submittedCount) || 0
  const pendingManual = Number(exam?.pendingManualCount) || 0
  const grading = Number(exam?.gradingCount) || 0
  const completed = Number(exam?.completedCount) || 0
  const ready = Number(exam?.readyToReleaseCount) || 0
  const published = Number(exam?.publishedCount) || 0

  if (submitted <= 0) {
    return 'NO_TASK'
  }
  if (published >= submitted) {
    return 'ALL_PUBLISHED'
  }
  if (published > 0) {
    return 'PARTIALLY_PUBLISHED'
  }
  if (pendingManual === 0 && grading === 0 && completed >= submitted && ready > 0) {
    return 'READY_TO_RELEASE'
  }
  if (pendingManual === 0 && grading === 0 && completed >= submitted) {
    return 'GRADING_COMPLETED'
  }
  if (pendingManual > 0 && grading === 0 && completed === 0) {
    return 'PENDING'
  }
  if (pendingManual > 0 || grading > 0) {
    return 'GRADING'
  }
  return 'GRADING_COMPLETED'
}

export function workbenchStatusLabel(exam) {
  return WORKBENCH_STATUS_META[resolveWorkbenchStatus(exam)]?.label || '未知状态'
}

export function summarizeWorkbench(exams) {
  const list = Array.isArray(exams) ? exams : []
  let pendingExamCount = 0
  let pendingStudentCount = 0
  let gradingStudentCount = 0
  let completedStudentCount = 0
  let readyToReleaseCount = 0
  let publishedCount = 0
  let submittedCount = 0
  list.forEach((exam) => {
    const pending = Number(exam?.pendingManualCount) || 0
    const grading = Number(exam?.gradingCount) || 0
    if (pending + grading > 0) {
      pendingExamCount += 1
    }
    pendingStudentCount += pending
    gradingStudentCount += grading
    completedStudentCount += Number(exam?.completedCount) || 0
    readyToReleaseCount += Number(exam?.readyToReleaseCount) || 0
    publishedCount += Number(exam?.publishedCount) || 0
    submittedCount += Number(exam?.submittedCount) || 0
  })
  return {
    pendingExamCount,
    pendingStudentCount,
    gradingStudentCount,
    completedStudentCount,
    readyToReleaseCount,
    publishedCount,
    submittedCount
  }
}

export function formatScore(value) {
  if (value === null || value === undefined || value === '') {
    return '—'
  }
  const number = Number(value)
  if (!Number.isFinite(number)) {
    return '—'
  }
  return Number.isInteger(number)
    ? String(number)
    : number.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')
}

export function formatDateTimeText(value) {
  if (!value) {
    return '—'
  }
  const text = String(value).replace('T', ' ')
  return text.length >= 19 ? text.slice(0, 19) : text
}

export function formatDatePart(value) {
  if (!value) {
    return ''
  }
  return String(value).replace('T', ' ').slice(0, 10)
}

export function formatFileSize(bytes) {
  const size = Number(bytes)
  if (!Number.isFinite(size) || size < 0) {
    return '—'
  }
  if (size < 1024) {
    return `${size} B`
  }
  if (size < 1024 * 1024) {
    return `${(size / 1024).toFixed(1)} KB`
  }
  return `${(size / 1024 / 1024).toFixed(2)} MB`
}

export function attachmentKindLabel(kind) {
  return MEDIA_KIND_MAP[kind]?.label || kind || '附件'
}

export function hasStartedManualScoring(row) {
  return row?.gradingStatus === 'GRADING' || row?.gradingStatus === 'COMPLETED'
}

/**
 * 答卷列表自动评分列：IN_PROGRESS 或空值显示 —，不把未评分显示为 0。
 */
export function displayObjectiveScore(row) {
  if (!row || row.status === 'IN_PROGRESS') {
    return '—'
  }
  return formatScore(row.objectiveScore)
}

/**
 * 答卷列表人工评分列：待阅卷尚未产生任何人工评分时显示 —（后端 subjectiveScore 为 0.00 时也不显示 0）。
 */
export function displayManualScore(row) {
  if (!row || row.status === 'IN_PROGRESS') {
    return '—'
  }
  if (row.gradingStatus === 'PENDING_MANUAL') {
    return '—'
  }
  if (row.gradingStatus === 'GRADING' || row.gradingStatus === 'COMPLETED') {
    return formatScore(row.subjectiveScore)
  }
  if (row.gradingStatus === 'AUTO_COMPLETED') {
    return '—'
  }
  return formatScore(row.subjectiveScore)
}

/**
 * 阅卷/发布列表总分：未完成阅卷时保持空值（—），避免把过程分误读为最终总分。
 */
export function displayGradingTotal(row) {
  if (!row || row.status === 'IN_PROGRESS') {
    return '—'
  }
  if (row.gradingStatus === 'PENDING_MANUAL' || row.gradingStatus === 'GRADING') {
    return '—'
  }
  if (!row.gradingStatus) {
    // V1.0 旧成绩记录不含阅卷/发布字段时兼容返回后端总分；仅有新发布状态且未发布时保持空值
    if (!row.releaseStatus) {
      return formatScore(row.totalScore)
    }
    return row.releaseStatus === 'PUBLISHED' ? formatScore(row.totalScore) : '—'
  }
  return formatScore(row.totalScore)
}

/**
 * 成绩列表总分：未发布成绩保持空值；已发布或旧数据无 releaseStatus 时按后端返回值展示。
 */
export function displayPublishedTotal(row) {
  if (!row || row.status === 'IN_PROGRESS') {
    return '—'
  }
  if (row.releaseStatus && row.releaseStatus !== 'PUBLISHED') {
    return '—'
  }
  return formatScore(row.totalScore)
}

export function displayGradesManualScore(row) {
  if (!row || row.status === 'IN_PROGRESS') {
    return '—'
  }
  if (row.gradingStatus === 'PENDING_MANUAL' || row.gradingStatus === 'AUTO_COMPLETED') {
    return '—'
  }
  return formatScore(row.subjectiveScore)
}

export function isReadyRecord(row) {
  return row?.gradingStatus === 'COMPLETED' && row?.releaseStatus === 'READY'
}

export function isPublishedRecord(row) {
  return row?.releaseStatus === 'PUBLISHED'
}

export function isSelectableForRelease(row) {
  return row?.status !== 'IN_PROGRESS' && row?.releaseStatus === 'READY'
}

export function gradingStatusMeta(status) {
  if (!status) {
    return { label: '进行中', tone: 'gray' }
  }
  return GRADING_STATUS_META[status] || { label: status, tone: 'gray' }
}

export function releaseStatusMeta(status) {
  if (!status) {
    return { label: '未就绪', tone: 'gray' }
  }
  return RELEASE_STATUS_META[status] || { label: status, tone: 'gray' }
}

export function recordStatusMeta(status) {
  return RECORD_STATUS_META[status] || { label: status || '未知状态', tone: 'gray' }
}

export function manualQuestionProgress(detail) {
  const total = Number(detail?.manualQuestionCount) || 0
  const pending = Math.min(Math.max(Number(detail?.pendingManualCount) || 0, 0), total)
  const graded = Math.max(total - pending, 0)
  const percent = total > 0 ? Math.round((graded / total) * 100) : 100
  return {
    total,
    graded,
    pending,
    percent,
    text: total > 0 ? `${graded} / ${total} 道人工题已评分` : '本卷无需人工阅卷'
  }
}

export function displayDetailManualScore(detail) {
  const progress = manualQuestionProgress(detail)
  if (progress.total > 0 && progress.graded === 0) {
    return '—'
  }
  if (progress.total === 0) {
    return '—'
  }
  return formatScore(detail?.subjectiveScore)
}

export function displayDetailTotalScore(detail) {
  if (!detail || detail.status === 'IN_PROGRESS') {
    return '—'
  }
  const progress = manualQuestionProgress(detail)
  if (progress.total > 0 && detail.gradingStatus !== 'COMPLETED') {
    return '—'
  }
  return formatScore(detail.totalScore)
}

export function questionGradingState(question) {
  if (isManualQuestionType(question?.type)) {
    if (question?.gradingStatus === 'GRADED_MANUAL') {
      return { label: '已评分', tone: 'blue' }
    }
    return { label: '待阅卷', tone: 'orange' }
  }
  if (question?.score !== null && question?.score !== undefined) {
    return { label: '自动评分', tone: 'blue' }
  }
  return { label: '自动评分', tone: 'gray' }
}

export function parseAnswerConfig(question) {
  const config = question?.answerConfig
  if (!config) {
    return {}
  }
  if (typeof config === 'string') {
    try {
      const parsed = JSON.parse(config)
      return parsed && typeof parsed === 'object' ? parsed : {}
    } catch {
      return {}
    }
  }
  return typeof config === 'object' ? config : {}
}

export function parseAnswerJson(question) {
  const json = question?.answerJson
  if (!json) {
    return {}
  }
  if (typeof json === 'string') {
    try {
      const parsed = JSON.parse(json)
      return parsed && typeof parsed === 'object' ? parsed : {}
    } catch {
      return {}
    }
  }
  return typeof json === 'object' ? json : {}
}

export function fillBlanks(question) {
  const json = parseAnswerJson(question)
  if (!Array.isArray(json.blanks)) {
    return []
  }
  return json.blanks.map((blank, index) => ({
    no: blank?.no ?? index + 1,
    value: blank?.value === null || blank?.value === undefined ? '' : String(blank.value)
  }))
}

export function formatStudentAnswer(question) {
  const type = question?.type
  const raw = question?.studentAnswer
  if (type === 'JUDGE') {
    if (raw === 'T') return '正确（T）'
    if (raw === 'F') return '错误（F）'
    if (!raw) return '未作答'
    return String(raw)
  }
  if (type === 'MULTIPLE') {
    const joined = String(raw || '').split(',').map((item) => item.trim()).filter(Boolean).join('、')
    return joined || '未作答'
  }
  if (type === 'FILL') {
    const blanks = fillBlanks(question)
    if (blanks.length > 0) {
      return blanks.map((blank) => `第${blank.no}空：${blank.value || '（未填）'}`).join('；')
    }
    return raw || '未作答'
  }
  if (type === 'SHORT' || type === 'MEDIA' || type === 'CODE') {
    const text = question?.answerText ?? ''
    if (String(text).trim()) {
      return String(text)
    }
    if (raw && String(raw).trim()) {
      return String(raw)
    }
    return type === 'CODE' ? '未提交代码' : '未作答'
  }
  return raw || '未作答'
}

export function codeLanguageText(question) {
  const json = parseAnswerJson(question)
  const code = typeof json.language === 'string' ? json.language.trim().toUpperCase() : ''
  if (!code) {
    return '未选择 / 未配置'
  }
  const meta = CODE_LANGUAGE_MAP[code]
  return meta ? `${meta.label}（${code}）` : code
}

export function codeLanguagesText(question) {
  const config = parseAnswerConfig(question)
  const list = Array.isArray(config.languages) ? config.languages : []
  if (list.length === 0) {
    return '未配置'
  }
  return list.map((code) => CODE_LANGUAGE_MAP[code]?.label || code).join('、')
}

export function mediaInstruction(question) {
  return parseAnswerConfig(question).instruction || ''
}

export function questionRubric(question) {
  return parseAnswerConfig(question).rubric || ''
}

export function questionReferenceAnswer(question) {
  return parseAnswerConfig(question).referenceAnswer || ''
}

export function validateGradeInput(question, scoreRaw, commentRaw) {
  const raw = String(scoreRaw ?? '').trim()
  if (!raw) {
    return '请输入得分'
  }
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) {
    return '得分必须为不小于 0 的数字，且最多保留两位小数'
  }
  const score = Number(raw)
  const maxScore = Number(question?.questionScore)
  if (!Number.isFinite(score)) {
    return '得分格式不正确'
  }
  if (score < 0) {
    return '得分不能小于 0'
  }
  if (Number.isFinite(maxScore) && score > maxScore) {
    return `得分不能超过本题满分 ${formatScore(maxScore)} 分`
  }
  const comment = String(commentRaw ?? '').trim()
  if (comment.length > 1000) {
    return '评语不能超过 1000 个字符'
  }
  if (comment && (comment.includes('<!--') || /<\s*\/?\s*[a-zA-Z!][^>]*>/.test(comment))) {
    return '评语不能包含 HTML 或脚本内容'
  }
  return ''
}

export function isAutoQuestionEditableNotice(type) {
  return `自动阅卷题型（${getQuestionTypeLabel(type)}）不支持人工修改`
}

export function resolveRecordListFilter(filter) {
  switch (filter) {
    case 'PENDING_MANUAL':
      return { gradingStatus: 'PENDING_MANUAL' }
    case 'GRADING':
      return { gradingStatus: 'GRADING' }
    case 'COMPLETED':
      return { gradingStatus: 'COMPLETED' }
    case 'READY':
      return { releaseStatus: 'READY' }
    case 'PUBLISHED':
      return { releaseStatus: 'PUBLISHED' }
    default:
      return {}
  }
}

export function filterValueFromRouteQuery(query) {
  const grading = query?.gradingStatus
  const release = query?.releaseStatus
  if (grading === 'PENDING_MANUAL' || grading === 'GRADING' || grading === 'COMPLETED') {
    return grading
  }
  if (release === 'READY' || release === 'PUBLISHED') {
    return release
  }
  return ''
}

export function readableRequestError(requestError, fallback) {
  const message = String(requestError?.message || '').trim()
  if (!message || /network error|timeout/i.test(message)) {
    return fallback
  }
  return message
}

export { formatDateTime, getQuestionTypeLabel }
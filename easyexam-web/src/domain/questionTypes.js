export const GRADING_MODES = Object.freeze({
  AUTO: 'AUTO',
  MANUAL: 'MANUAL'
})

export const GRADING_MODE_META = Object.freeze({
  AUTO: {
    label: '自动阅卷',
    tagType: 'success',
    description: '交卷后由后端按标准答案自动判分，题目配置不包含标准答案时无法发布考试。'
  },
  MANUAL: {
    label: '人工阅卷',
    tagType: 'warning',
    description: '交卷后进入人工阅卷，由教师查看作答内容后评分。'
  }
})

export const QUESTION_TYPES = Object.freeze([
  Object.freeze({ code: 'SINGLE', label: '单选题', gradingMode: 'AUTO', legacy: true }),
  Object.freeze({ code: 'MULTIPLE', label: '多选题', gradingMode: 'AUTO', legacy: true }),
  Object.freeze({ code: 'JUDGE', label: '判断题', gradingMode: 'AUTO', legacy: true }),
  Object.freeze({ code: 'FILL', label: '填空题', gradingMode: 'AUTO', legacy: false }),
  Object.freeze({ code: 'SHORT', label: '简答题', gradingMode: 'MANUAL', legacy: false }),
  Object.freeze({ code: 'MEDIA', label: '多媒体题', gradingMode: 'MANUAL', legacy: false }),
  Object.freeze({ code: 'CODE', label: '编程题', gradingMode: 'MANUAL', legacy: false })
])

export const QUESTION_TYPE_MAP = Object.freeze(
  Object.fromEntries(QUESTION_TYPES.map((item) => [item.code, item]))
)

export const QUESTION_TYPE_CODES = Object.freeze(QUESTION_TYPES.map((item) => item.code))

export const LEGACY_QUESTION_TYPES = Object.freeze(['SINGLE', 'MULTIPLE', 'JUDGE'])

/**
 * 与后端 com.easyexam.question.domain.MediaAnswerConfig.MediaKind 完全一致。
 * 注意：后端枚举值是 DOC，不是 DOCUMENT；不得在前端自造别名。
 */
export const MEDIA_KINDS = Object.freeze([
  Object.freeze({ value: 'IMAGE', label: '图片', description: 'jpg / jpeg / png / webp', globalMaxMb: 5 }),
  Object.freeze({ value: 'AUDIO', label: '音频', description: 'mp3 / m4a / aac', globalMaxMb: 10 }),
  Object.freeze({ value: 'VIDEO', label: '视频', description: 'mp4 / mov', globalMaxMb: 20 }),
  Object.freeze({ value: 'DOC', label: '文档', description: 'pdf / doc / docx / txt / zip', globalMaxMb: 10 })
])

export const MEDIA_KIND_MAP = Object.freeze(
  Object.fromEntries(MEDIA_KINDS.map((item) => [item.value, item]))
)

export const CODE_LANGUAGES = Object.freeze([
  Object.freeze({ value: 'JAVA', label: 'Java' }),
  Object.freeze({ value: 'PYTHON', label: 'Python' }),
  Object.freeze({ value: 'C', label: 'C' }),
  Object.freeze({ value: 'CPP', label: 'C++' }),
  Object.freeze({ value: 'JAVASCRIPT', label: 'JavaScript' })
])

export const CODE_LANGUAGE_MAP = Object.freeze(
  Object.fromEntries(CODE_LANGUAGES.map((item) => [item.value, item]))
)

export const FILL_SCORING_OPTIONS = Object.freeze([
  Object.freeze({
    value: 'ALL_OR_NOTHING',
    label: '全部正确才得分',
    description: '所有空均匹配才得满分，否则 0 分（后端默认）。'
  }),
  Object.freeze({
    value: 'PER_BLANK',
    label: '按正确空数比例得分',
    description: '按正确空数占全部空数的比例计分。'
  })
])

export const FILL_WHITESPACE_OPTIONS = Object.freeze([
  Object.freeze({
    value: 'TRIM_COLLAPSE',
    label: '去除首尾空白并合并连续空格',
    description: '默认规则：trim 后把连续空白折叠为一个半角空格。'
  }),
  Object.freeze({
    value: 'TRIM',
    label: '仅去除首尾空白',
    description: '保留答案中间的原始空白。'
  }),
  Object.freeze({
    value: 'EXACT',
    label: '保留原始空白',
    description: '不做空白裁剪，仅按大小写等规则匹配。'
  })
])

export function getQuestionTypeMeta(type) {
  return QUESTION_TYPE_MAP[type] || null
}

const QUESTION_TYPE_TAG_TYPES = Object.freeze({
  SINGLE: 'primary',
  MULTIPLE: 'warning',
  JUDGE: 'success',
  FILL: 'info',
  SHORT: 'primary',
  MEDIA: 'success',
  CODE: 'danger'
})

export function getQuestionTypeLabel(type) {
  return QUESTION_TYPE_MAP[type]?.label || type || '未知题型'
}

export function getQuestionTypeTagType(type) {
  return QUESTION_TYPE_TAG_TYPES[type] || 'info'
}

export function isLegacyQuestionType(type) {
  return LEGACY_QUESTION_TYPES.includes(type)
}

export function getGradingModeForType(type) {
  return QUESTION_TYPE_MAP[type]?.gradingMode || GRADING_MODES.AUTO
}

export function getGradingModeLabel(mode) {
  return GRADING_MODE_META[mode]?.label || (mode === 'MANUAL' ? '人工阅卷' : '自动阅卷')
}

export function getGradingModeTagType(mode) {
  return mode === 'MANUAL' ? 'warning' : 'success'
}

/**
 * 后端规则：单文件大小上限取所选附件类型中最小的全局上限。
 * 未选任何有效类型时返回 20，仅用于让 UI 范围可控，仍有 allowedKinds 必填校验。
 */
export function getMediaGlobalLimitMb(kinds) {
  const valid = (Array.isArray(kinds) ? kinds : [])
    .map((kind) => MEDIA_KIND_MAP[kind]?.globalMaxMb)
    .filter((limit) => Number.isFinite(limit))
  if (valid.length === 0) {
    return 20
  }
  return Math.min(...valid)
}

export function formatDateTime(value) {
  if (!value) {
    return '-'
  }
  const text = String(value).replace('T', ' ')
  const match = text.match(/^(\d{4}-\d{2}-\d{2})[ ](\d{2}:\d{2})/)
  if (match) {
    return `${match[1]} ${match[2]}`
  }
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return text
  }
  const pad = (part) => String(part).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function summarizeContent(content, maxLength = 68) {
  const text = String(content ?? '').replace(/\s+/g, ' ').trim()
  if (!text) {
    return '（无题干）'
  }
  return text.length > maxLength ? `${text.slice(0, maxLength)}…` : text
}
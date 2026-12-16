import {
  CODE_LANGUAGE_MAP,
  FILL_SCORING_OPTIONS,
  FILL_WHITESPACE_OPTIONS,
  MEDIA_KIND_MAP,
  QUESTION_TYPE_MAP,
  QUESTION_TYPE_CODES,
  getGradingModeForType,
  getMediaGlobalLimitMb,
  isLegacyQuestionType
} from './questionTypes'

export const MAX_OPTIONS = 8
export const MIN_OPTIONS = 2
export const MAX_FILL_BLANKS = 10
export const MAX_FILL_ANSWERS = 10
export const MAX_CODE_EXAMPLES = 5

const OPTION_KEYS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']
const FILL_SCORING_VALUES = FILL_SCORING_OPTIONS.map((item) => item.value)
const FILL_WHITESPACE_VALUES = FILL_WHITESPACE_OPTIONS.map((item) => item.value)
const RUBRIC_LINE_RE = /^(?:\d+[.、)）]\s*)?(.+?)\s*[（(]\s*(\d+(?:\.\d{1,2})?)\s*分\s*[）)]\s*$/

export function createDefaultOptions() {
  return [
    { key: 'A', text: '' },
    { key: 'B', text: '' }
  ]
}

export function createDefaultForm() {
  return {
    subjectId: null,
    type: 'SINGLE',
    content: '',
    options: createDefaultOptions(),
    answerSingle: 'A',
    answerMultiple: [],
    answerJudge: 'T',
    analysis: '',
    difficulty: 3,
    defaultScore: 5,
    status: 1,
    fill: {
      blanks: [{ no: 1, acceptAnswers: [''], ignoreCase: true }],
      scoring: 'ALL_OR_NOTHING',
      whitespaceMode: 'TRIM_COLLAPSE'
    },
    short: {
      referenceAnswer: '',
      rubricItems: [],
      minWords: 0,
      maxWords: 0
    },
    media: {
      instruction: '',
      allowedKinds: ['IMAGE'],
      maxCount: 1,
      maxFileSizeMb: 5,
      textRequired: false,
      maxTextLength: 1000,
      referenceAnswer: '',
      rubric: ''
    },
    code: {
      languages: ['JAVA'],
      starterCode: '',
      ioExamples: [],
      referenceAnswer: '',
      rubric: ''
    }
  }
}

/**
 * 原地重置表单，确保 QuestionView 持有的 reactive 对象引用不变。
 */
export function resetFormInPlace(form) {
  const defaults = createDefaultForm()
  Object.keys(defaults).forEach((key) => {
    form[key] = defaults[key]
  })
  return form
}

function toStringValue(value) {
  return value === null || value === undefined ? '' : String(value)
}

function toIntegerOrDefault(value, fallback) {
  const number = Number(value)
  return Number.isFinite(number) ? Math.trunc(number) : fallback
}

export function renumberBlanks(blanks) {
  if (!Array.isArray(blanks)) {
    return []
  }
  blanks.forEach((blank, index) => {
    blank.no = index + 1
  })
  return blanks
}

export function addFillBlank(form) {
  const blanks = form.fill.blanks
  if (blanks.length >= MAX_FILL_BLANKS) {
    return false
  }
  blanks.push({ no: blanks.length + 1, acceptAnswers: [''], ignoreCase: true })
  renumberBlanks(blanks)
  return true
}

export function removeFillBlank(form, index) {
  const blanks = form.fill.blanks
  if (blanks.length <= 1 || index < 0 || index >= blanks.length) {
    return false
  }
  blanks.splice(index, 1)
  renumberBlanks(blanks)
  return true
}

export function addFillAnswer(form, blankIndex) {
  const blank = form.fill.blanks[blankIndex]
  if (!blank || blank.acceptAnswers.length >= MAX_FILL_ANSWERS) {
    return false
  }
  blank.acceptAnswers.push('')
  return true
}

export function removeFillAnswer(form, blankIndex, answerIndex) {
  const blank = form.fill.blanks[blankIndex]
  if (!blank || blank.acceptAnswers.length <= 1) {
    return false
  }
  blank.acceptAnswers.splice(answerIndex, 1)
  return true
}

function sortOptions(options) {
  options.sort((a, b) => String(a.key).localeCompare(String(b.key)))
}

export function addChoiceOption(form) {
  if (form.options.length >= MAX_OPTIONS) {
    return ''
  }
  const used = new Set(form.options.map((option) => String(option.key || '').toUpperCase()))
  const key = OPTION_KEYS.find((candidate) => !used.has(candidate))
  if (!key) {
    return ''
  }
  form.options.push({ key, text: '' })
  sortOptions(form.options)
  return key
}

export function removeChoiceOption(form, index) {
  if (form.options.length <= MIN_OPTIONS || index < 0 || index >= form.options.length) {
    return false
  }
  const [removed] = form.options.splice(index, 1)
  if (form.answerSingle === removed.key) {
    form.answerSingle = form.options[0]?.key || ''
  }
  form.answerMultiple = form.answerMultiple.filter((key) => key !== removed.key)
  return true
}

function hasScoreValue(value) {
  return value !== null && value !== undefined && String(value).trim() !== ''
}

function parseScoreCents(value) {
  if (!hasScoreValue(value)) {
    return NaN
  }
  const number = Number(value)
  if (!Number.isFinite(number)) {
    return NaN
  }
  const cents = Math.round(number * 100)
  if (Math.abs(number * 100 - cents) > 1e-6) {
    return NaN
  }
  return cents
}

function formatNumber(value) {
  const number = Number(value)
  if (!Number.isFinite(number)) {
    return toStringValue(value)
  }
  return String(Number(number.toFixed(2)))
}

/**
 * 把后端 ShortAnswerConfig.rubric（单个字符串）解析为评分项行。
 * 兼容两类数据：
 * 1. 本页面生成的“1. 评价点（5分）”结构；
 * 2. 后端任意自由文本（score 为 null，保存时原样保留文本，不强行改写）。
 */
export function parseRubricItems(raw) {
  const text = toStringValue(raw)
  if (!text.trim()) {
    return []
  }
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  if (lines.length === 0) {
    return []
  }
  return lines.map((line) => {
    const match = line.match(RUBRIC_LINE_RE)
    if (match) {
      return { point: match[1].trim(), score: Number(match[2]) }
    }
    return { point: line, score: null }
  })
}

export function hasScoredRubricItems(items) {
  return Array.isArray(items) && items.some((item) => hasScoreValue(item?.score))
}

export function getRubricScoreSummary(items) {
  const list = Array.isArray(items) ? items : []
  const scored = hasScoredRubricItems(list)
  let totalCents = 0
  let allValid = true
  list.forEach((item) => {
    if (!hasScoreValue(item?.score)) {
      allValid = false
      return
    }
    const cents = parseScoreCents(item.score)
    if (!Number.isFinite(cents) || cents <= 0) {
      allValid = false
      return
    }
    totalCents += cents
  })
  return {
    scored,
    totalCents,
    total: totalCents / 100,
    allValid
  }
}

export function formatRubricItems(items) {
  const list = Array.isArray(items) ? items : []
  if (list.length === 0) {
    return ''
  }
  const scored = hasScoredRubricItems(list)
  const parts = list
    .map((item) => {
      const point = toStringValue(item?.point).trim()
      if (!point) {
        return ''
      }
      if (!scored) {
        return point
      }
      return `${point}（${formatNumber(item.score)}分）`
    })
    .filter(Boolean)
  if (!scored) {
    return parts.join('\n')
  }
  return parts.map((part, index) => `${index + 1}. ${part}`).join('\n')
}

export function addRubricItem(form) {
  const items = form.short.rubricItems
  const summary = getRubricScoreSummary(items)
  const scoreCents = parseScoreCents(form.defaultScore)
  let nextScore = null
  if (Number.isFinite(scoreCents) && scoreCents > 0) {
    const remaining = scoreCents - (summary.allValid ? summary.totalCents : 0)
    if (remaining > 0) {
      nextScore = remaining / 100
    }
  }
  items.push({ point: '', score: nextScore })
}

export function removeRubricItem(form, index) {
  if (index >= 0 && index < form.short.rubricItems.length) {
    form.short.rubricItems.splice(index, 1)
  }
}

export function addCodeExample(form) {
  if (form.code.ioExamples.length >= MAX_CODE_EXAMPLES) {
    return false
  }
  form.code.ioExamples.push({ input: '', output: '', explanation: '' })
  return true
}

export function removeCodeExample(form, index) {
  if (index >= 0 && index < form.code.ioExamples.length) {
    form.code.ioExamples.splice(index, 1)
  }
}

/**
 * 用 QuestionView 回填表单（编辑 / 详情回显）。
 * 注意只看当前题型对应的配置区，其他题型区域保持默认值，避免串型。
 */
export function applyQuestionToForm(form, question) {
  resetFormInPlace(form)
  if (!question || typeof question !== 'object') {
    return form
  }

  const rowType = QUESTION_TYPE_MAP[question.type] ? question.type : 'SINGLE'
  form.type = rowType
  form.subjectId = question.subjectId ?? null
  form.content = toStringValue(question.content)
  form.analysis = toStringValue(question.analysis)
  form.difficulty = toIntegerOrDefault(question.difficulty, 3)
  form.defaultScore = Number.isFinite(Number(question.defaultScore)) ? Number(question.defaultScore) : 5
  form.status = Number(question.status) === 0 ? 0 : 1

  const rawOptions = Array.isArray(question.options) ? question.options : []
  if (rawOptions.length >= MIN_OPTIONS) {
    form.options = rawOptions.slice(0, MAX_OPTIONS).map((option) => ({
      key: String(option?.key ?? '').trim().toUpperCase(),
      text: toStringValue(option?.text)
    }))
  } else {
    form.options = createDefaultOptions()
  }
  const optionKeys = form.options.map((option) => option.key).filter(Boolean)
  if (rowType === 'SINGLE') {
    form.answerSingle = optionKeys.includes(question.answer) ? question.answer : (optionKeys[0] || 'A')
  } else {
    form.answerSingle = optionKeys[0] || 'A'
  }
  if (rowType === 'MULTIPLE') {
    form.answerMultiple = toStringValue(question.answer)
      .split(/[,，\s]+/)
      .map((token) => token.trim().toUpperCase())
      .filter((token) => token && optionKeys.includes(token))
  }
  if (rowType === 'JUDGE') {
    form.answerJudge = question.answer === 'F' ? 'F' : 'T'
  }

  const config = question.answerConfig && typeof question.answerConfig === 'object' ? question.answerConfig : {}

  if (rowType === 'FILL') {
    const rawBlanks = Array.isArray(config.blanks) ? config.blanks : []
    form.fill.blanks = rawBlanks.length > 0
      ? rawBlanks.map((blank, index) => ({
          no: index + 1,
          acceptAnswers: Array.isArray(blank?.acceptAnswers) && blank.acceptAnswers.length > 0
            ? blank.acceptAnswers.map((answer) => toStringValue(answer))
            : [''],
          ignoreCase: typeof blank?.ignoreCase === 'boolean' ? blank.ignoreCase : true
        }))
      : [{ no: 1, acceptAnswers: [''], ignoreCase: true }]
    form.fill.scoring = FILL_SCORING_VALUES.includes(config.scoring) ? config.scoring : 'ALL_OR_NOTHING'
    form.fill.whitespaceMode = FILL_WHITESPACE_VALUES.includes(config.whitespaceMode)
      ? config.whitespaceMode
      : 'TRIM_COLLAPSE'
  }

  if (rowType === 'SHORT') {
    form.short.referenceAnswer = toStringValue(config.referenceAnswer)
    form.short.rubricItems = parseRubricItems(config.rubric)
    form.short.minWords = toIntegerOrDefault(config.minWords, 0)
    form.short.maxWords = toIntegerOrDefault(config.maxWords, 0)
  }

  if (rowType === 'MEDIA') {
    form.media.instruction = toStringValue(config.instruction)
    if (Array.isArray(config.allowedKinds)) {
      form.media.allowedKinds = config.allowedKinds
        .map((kind) => String(kind).trim().toUpperCase())
        .filter((kind, index, list) => MEDIA_KIND_MAP[kind] && list.indexOf(kind) === index)
    } else {
      form.media.allowedKinds = ['IMAGE']
    }
    form.media.maxCount = toIntegerOrDefault(config.maxCount, 1)
    form.media.maxFileSizeMb = toIntegerOrDefault(config.maxFileSizeMb, 5)
    form.media.textRequired = config.textRequired === true
    form.media.maxTextLength = toIntegerOrDefault(config.maxTextLength, 1000)
    form.media.referenceAnswer = toStringValue(config.referenceAnswer)
    form.media.rubric = toStringValue(config.rubric)
  }

  if (rowType === 'CODE') {
    if (Array.isArray(config.languages)) {
      form.code.languages = config.languages
        .map((language) => String(language).trim().toUpperCase())
        .filter((language, index, list) => CODE_LANGUAGE_MAP[language] && list.indexOf(language) === index)
    } else {
      form.code.languages = ['JAVA']
    }
    form.code.starterCode = toStringValue(config.starterCode)
    form.code.ioExamples = Array.isArray(config.ioExamples)
      ? config.ioExamples.map((example) => ({
          input: toStringValue(example?.input),
          output: toStringValue(example?.output),
          explanation: toStringValue(example?.explanation)
        }))
      : []
    form.code.referenceAnswer = toStringValue(config.referenceAnswer)
    form.code.rubric = toStringValue(config.rubric)
  }

  return form
}

function setError(errors, field, message) {
  if (!errors[field]) {
    errors[field] = message
  }
}

function validateChoiceOptions(form, errors) {
  const options = Array.isArray(form.options) ? form.options : []
  if (options.length < MIN_OPTIONS) {
    setError(errors, 'options', `选择题至少需要 ${MIN_OPTIONS} 个选项`)
  }
  if (options.length > MAX_OPTIONS) {
    setError(errors, 'options', `选择题最多支持 ${MAX_OPTIONS} 个选项`)
  }
  const seenKeys = new Set()
  const validKeys = []
  options.forEach((option, index) => {
    const key = String(option?.key ?? '').trim().toUpperCase()
    if (!/^[A-H]$/.test(key)) {
      setError(errors, `options[${index}].key`, '选项标识只能是 A-H')
    } else if (seenKeys.has(key)) {
      setError(errors, `options[${index}].key`, '选项标识不能重复')
    } else {
      seenKeys.add(key)
      validKeys.push(key)
    }
    const text = String(option?.text ?? '').trim()
    if (!text) {
      setError(errors, `options[${index}].text`, `选项 ${key || index + 1} 内容不能为空`)
    } else if (text.length > 500) {
      setError(errors, `options[${index}].text`, '选项内容不能超过 500 个字符')
    }
  })
  return { options, validKeys }
}

function validateFill(form, errors) {
  const fill = form.fill
  const blanks = Array.isArray(fill.blanks) ? fill.blanks : []
  if (blanks.length === 0) {
    setError(errors, 'answerConfig.blanks', '填空题至少需要 1 个空')
  }
  if (blanks.length > MAX_FILL_BLANKS) {
    setError(errors, 'answerConfig.blanks', `填空题最多支持 ${MAX_FILL_BLANKS} 个空`)
  }
  blanks.forEach((blank, blankIndex) => {
    const base = `answerConfig.blanks[${blankIndex}]`
    const answers = Array.isArray(blank.acceptAnswers) ? blank.acceptAnswers : []
    if (answers.length === 0) {
      setError(errors, `${base}.acceptAnswers`, `第 ${blankIndex + 1} 空至少需要 1 个可接受答案`)
    }
    if (answers.length > MAX_FILL_ANSWERS) {
      setError(errors, `${base}.acceptAnswers`, `第 ${blankIndex + 1} 空的可接受答案最多 ${MAX_FILL_ANSWERS} 个`)
    }
    const seen = new Set()
    answers.forEach((answer, answerIndex) => {
      const path = `${base}.acceptAnswers[${answerIndex}]`
      const text = toStringValue(answer).trim()
      if (!text) {
        setError(errors, path, `第 ${blankIndex + 1} 空的可接受答案不能为空`)
        return
      }
      if (text.length > 100) {
        setError(errors, path, `第 ${blankIndex + 1} 空的可接受答案不能超过 100 个字符`)
        return
      }
      if (seen.has(text)) {
        setError(errors, path, `第 ${blankIndex + 1} 空的可接受答案不能重复`)
        return
      }
      seen.add(text)
    })
    if (typeof blank.ignoreCase !== 'boolean') {
      setError(errors, `${base}.ignoreCase`, '忽略大小写配置必须是布尔值')
    }
  })
  if (!FILL_SCORING_VALUES.includes(fill.scoring)) {
    setError(errors, 'answerConfig.scoring', '计分方式只能是 ALL_OR_NOTHING 或 PER_BLANK')
  }
  if (!FILL_WHITESPACE_VALUES.includes(fill.whitespaceMode)) {
    setError(errors, 'answerConfig.whitespaceMode', '空格处理规则只能是 TRIM_COLLAPSE、TRIM 或 EXACT')
  }
  return {
    version: 1,
    blanks: blanks.map((blank, index) => ({
      no: index + 1,
      acceptAnswers: (Array.isArray(blank.acceptAnswers) ? blank.acceptAnswers : []).map((answer) => toStringValue(answer).trim()),
      ignoreCase: Boolean(blank.ignoreCase)
    })),
    scoring: fill.scoring,
    whitespaceMode: fill.whitespaceMode
  }
}

function validateShort(form, errors, defaultScoreCents) {
  const short = form.short
  const referenceAnswer = toStringValue(short.referenceAnswer).trim()
  if (referenceAnswer.length > 5000) {
    setError(errors, 'answerConfig.referenceAnswer', '参考答案不能超过 5000 个字符')
  }

  const items = Array.isArray(short.rubricItems) ? short.rubricItems : []
  const scoredMode = hasScoredRubricItems(items)
  let allScoreValid = true
  let rubricTotalCents = 0

  items.forEach((item, index) => {
    const point = toStringValue(item?.point).trim()
    if (!point) {
      setError(errors, `answerConfig.rubricItems[${index}].point`, '请填写评分项的评价点')
    }
    if (scoredMode) {
      const cents = parseScoreCents(item?.score)
      if (!Number.isFinite(cents) || cents <= 0 || cents > 99999) {
        allScoreValid = false
        setError(errors, `answerConfig.rubricItems[${index}].score`, '评分项分值必须大于 0 且最多两位小数')
      } else {
        rubricTotalCents += cents
      }
    }
  })

  if (scoredMode && allScoreValid && Number.isFinite(defaultScoreCents) && defaultScoreCents > 0) {
    if (rubricTotalCents !== defaultScoreCents) {
      setError(
        errors,
        'answerConfig.rubricSum',
        `评分项分值合计 ${formatNumber(rubricTotalCents / 100)} 分，必须与题目分值 ${formatNumber(defaultScoreCents / 100)} 分一致`
      )
    }
  }

  const rubric = formatRubricItems(items)
  if (rubric.length > 2000) {
    setError(errors, 'answerConfig.rubric', '评分细则不能超过 2000 个字符')
  }
  if (!referenceAnswer && !rubric) {
    setError(errors, 'answerConfig.referenceAnswer', '简答题参考答案与评分细则不能同时为空')
    setError(errors, 'answerConfig.rubric', '简答题参考答案与评分细则不能同时为空')
  }

  const minWords = Number(short.minWords)
  const maxWords = Number(short.maxWords)
  const minValid = Number.isInteger(minWords) && minWords >= 0 && minWords <= 5000
  const maxValid = Number.isInteger(maxWords) && maxWords >= 0 && maxWords <= 5000
  if (!minValid) {
    setError(errors, 'answerConfig.minWords', '最低词数必须为 0-5000 的整数')
  }
  if (!maxValid) {
    setError(errors, 'answerConfig.maxWords', '最高词数必须为 0-5000 的整数')
  }
  if (minValid && maxValid && maxWords > 0 && minWords > maxWords) {
    setError(errors, 'answerConfig.maxWords', '最高词数不能小于最低词数（0 表示不限）')
  }

  return {
    version: 1,
    referenceAnswer,
    rubric,
    minWords: minValid ? minWords : 0,
    maxWords: maxValid ? maxWords : 0
  }
}

function validateMedia(form, errors) {
  const media = form.media
  const instruction = toStringValue(media.instruction).trim()
  if (!instruction) {
    setError(errors, 'answerConfig.instruction', '多媒体题作答说明不能为空')
  } else if (instruction.length > 1000) {
    setError(errors, 'answerConfig.instruction', '多媒体题作答说明不能超过 1000 个字符')
  }

  const rawKinds = Array.isArray(media.allowedKinds) ? media.allowedKinds : []
  const allowedKinds = []
  if (rawKinds.length === 0) {
    setError(errors, 'answerConfig.allowedKinds', '多媒体题至少允许一种附件类型')
  }
  rawKinds.forEach((kind) => {
    const value = String(kind ?? '').trim().toUpperCase()
    if (!MEDIA_KIND_MAP[value]) {
      setError(errors, 'answerConfig.allowedKinds', `不支持的附件类型：${value || '空值'}`)
      return
    }
    if (allowedKinds.includes(value)) {
      setError(errors, 'answerConfig.allowedKinds', '多媒体题允许的附件类型不能重复')
      return
    }
    allowedKinds.push(value)
  })

  const maxCount = Number(media.maxCount)
  if (!Number.isInteger(maxCount) || maxCount < 1 || maxCount > 3) {
    setError(errors, 'answerConfig.maxCount', '多媒体题附件数量只能为 1-3')
  }

  const maxFileSizeMb = Number(media.maxFileSizeMb)
  const globalLimit = getMediaGlobalLimitMb(allowedKinds)
  if (!Number.isInteger(maxFileSizeMb) || maxFileSizeMb < 1 || maxFileSizeMb > 20) {
    setError(errors, 'answerConfig.maxFileSizeMb', '单文件大小限制必须在 1-20 MB 之间')
  } else if (allowedKinds.length > 0 && maxFileSizeMb > globalLimit) {
    setError(errors, 'answerConfig.maxFileSizeMb', `单文件大小限制不能超过允许附件类型的全局上限 ${globalLimit} MB`)
  }

  if (typeof media.textRequired !== 'boolean') {
    setError(errors, 'answerConfig.textRequired', '是否需要文字说明配置必须是布尔值')
  }
  const maxTextLength = Number(media.maxTextLength)
  if (!Number.isInteger(maxTextLength) || maxTextLength < 1 || maxTextLength > 1000) {
    setError(errors, 'answerConfig.maxTextLength', '文字说明最大长度必须在 1-1000 之间')
  }

  const referenceAnswer = toStringValue(media.referenceAnswer).trim()
  const rubric = toStringValue(media.rubric).trim()
  if (referenceAnswer.length > 2000) {
    setError(errors, 'answerConfig.referenceAnswer', '多媒体题评分参考不能超过 2000 个字符')
  }
  if (rubric.length > 2000) {
    setError(errors, 'answerConfig.rubric', '多媒体题评分要点不能超过 2000 个字符')
  }

  return {
    version: 1,
    instruction,
    allowedKinds,
    maxCount,
    maxFileSizeMb,
    textRequired: Boolean(media.textRequired),
    maxTextLength,
    referenceAnswer,
    rubric
  }
}

function validateCode(form, errors) {
  const code = form.code
  const rawLanguages = Array.isArray(code.languages) ? code.languages : []
  const languages = []
  if (rawLanguages.length === 0) {
    setError(errors, 'answerConfig.languages', '编程题至少允许一种编程语言')
  }
  rawLanguages.forEach((language) => {
    const value = String(language ?? '').trim().toUpperCase()
    if (!CODE_LANGUAGE_MAP[value]) {
      setError(errors, 'answerConfig.languages', `不支持的编程语言：${value || '空值'}`)
      return
    }
    if (languages.includes(value)) {
      setError(errors, 'answerConfig.languages', '编程语言不能重复')
      return
    }
    languages.push(value)
  })

  const starterCode = toStringValue(code.starterCode)
  if (starterCode.length > 2000) {
    setError(errors, 'answerConfig.starterCode', '代码模板不能超过 2000 个字符')
  }

  const examples = Array.isArray(code.ioExamples) ? code.ioExamples : []
  if (examples.length > MAX_CODE_EXAMPLES) {
    setError(errors, 'answerConfig.ioExamples', `输入输出示例最多 ${MAX_CODE_EXAMPLES} 个`)
  }
  const normalizedExamples = examples.map((example, index) => {
    const base = `answerConfig.ioExamples[${index}]`
    const input = toStringValue(example?.input).trim()
    const output = toStringValue(example?.output).trim()
    const explanation = toStringValue(example?.explanation).trim()
    if (input.length > 1000) {
      setError(errors, `${base}.input`, '示例输入不能超过 1000 个字符')
    }
    if (!output) {
      setError(errors, `${base}.output`, '示例输出不能为空')
    } else if (output.length > 1000) {
      setError(errors, `${base}.output`, '示例输出不能超过 1000 个字符')
    }
    if (explanation.length > 500) {
      setError(errors, `${base}.explanation`, '示例说明不能超过 500 个字符')
    }
    return { input, output, explanation }
  })

  const referenceAnswer = toStringValue(code.referenceAnswer).trim()
  if (referenceAnswer.length > 5000) {
    setError(errors, 'answerConfig.referenceAnswer', '编程题参考答案不能超过 5000 个字符')
  }
  const rubric = toStringValue(code.rubric).trim()
  if (!rubric) {
    setError(errors, 'answerConfig.rubric', '编程题评分说明不能为空')
  } else if (rubric.length > 2000) {
    setError(errors, 'answerConfig.rubric', '编程题评分说明不能超过 2000 个字符')
  }

  return {
    version: 1,
    languages,
    starterCode,
    ioExamples: normalizedExamples,
    referenceAnswer,
    rubric
  }
}

/**
 * 校验整个表单并返回符合后端 QuestionRequest 的 payload。
 * 所有 answerConfig 只包含后端白名单字段（各题型带 version=1）。
 */
export function validateQuestionForm(form) {
  const errors = {}
  const type = form.type
  const typeMeta = QUESTION_TYPE_MAP[type]
  if (!typeMeta) {
    setError(errors, 'type', '请选择题型')
  }

  const subjectId = Number(form.subjectId)
  if (form.subjectId === null || form.subjectId === undefined || form.subjectId === '' || !Number.isInteger(subjectId) || subjectId <= 0) {
    setError(errors, 'subjectId', '请选择所属课程')
  }

  const content = toStringValue(form.content).trim()
  if (!content) {
    setError(errors, 'content', '题干不能为空')
  } else if (content.length > 5000) {
    setError(errors, 'content', '题干不能超过 5000 个字符')
  }

  const difficulty = Number(form.difficulty)
  if (!Number.isInteger(difficulty) || difficulty < 1 || difficulty > 5) {
    setError(errors, 'difficulty', '难度只能是 1-5')
  }

  const defaultScoreCents = parseScoreCents(form.defaultScore)
  if (!Number.isFinite(defaultScoreCents) || defaultScoreCents <= 0) {
    setError(errors, 'defaultScore', '默认分值必须大于 0，且最多两位小数')
  } else if (defaultScoreCents > 99999) {
    setError(errors, 'defaultScore', '默认分值不能超过 999.99')
  }

  const analysis = toStringValue(form.analysis).trim()
  if (analysis.length > 2000) {
    setError(errors, 'analysis', '解析不能超过 2000 个字符')
  }

  const status = Number(form.status)
  if (status !== 0 && status !== 1) {
    setError(errors, 'status', '状态只能是 0 或 1')
  }

  let answerConfig = null
  if (type === 'SINGLE' || type === 'MULTIPLE') {
    const { validKeys } = validateChoiceOptions(form, errors)
    if (type === 'SINGLE') {
      const answer = String(form.answerSingle ?? '').trim().toUpperCase()
      if (!validKeys.includes(answer)) {
        setError(errors, 'answer', '单选题答案必须是有效选项之一')
      }
    } else {
      const selected = [...new Set((form.answerMultiple || []).map((key) => String(key).trim().toUpperCase()).filter(Boolean))]
      if (selected.length < 2) {
        setError(errors, 'answer', '多选题至少选择 2 个正确答案')
      } else if (!selected.every((key) => validKeys.includes(key))) {
        setError(errors, 'answer', '多选题答案必须是有效选项之一')
      }
    }
  } else if (type === 'JUDGE') {
    const answer = String(form.answerJudge ?? '').trim().toUpperCase()
    if (answer !== 'T' && answer !== 'F') {
      setError(errors, 'answer', '判断题答案只能是正确（T）或错误（F）')
    }
  } else if (type === 'FILL') {
    answerConfig = validateFill(form, errors)
  } else if (type === 'SHORT') {
    answerConfig = validateShort(form, errors, defaultScoreCents)
  } else if (type === 'MEDIA') {
    answerConfig = validateMedia(form, errors)
  } else if (type === 'CODE') {
    answerConfig = validateCode(form, errors)
  }

  const valid = Object.keys(errors).length === 0
  return {
    valid,
    errors,
    payload: valid ? buildQuestionPayload(form) : null,
    answerConfigPreview: answerConfig
  }
}

export function buildQuestionPayload(form) {
  const type = form.type
  const payload = {
    subjectId: Number(form.subjectId),
    type,
    gradingMode: getGradingModeForType(type),
    content: toStringValue(form.content).trim(),
    analysis: toStringValue(form.analysis).trim(),
    difficulty: Number(form.difficulty),
    defaultScore: Number(Number(form.defaultScore).toFixed(2)),
    status: Number(form.status)
  }

  if (isLegacyQuestionType(type)) {
    if (type === 'JUDGE') {
      payload.options = null
      payload.answer = String(form.answerJudge ?? '').trim().toUpperCase()
    } else {
      payload.options = (form.options || [])
        .map((option) => ({
          key: String(option?.key ?? '').trim().toUpperCase(),
          text: String(option?.text ?? '').trim()
        }))
        .sort((a, b) => a.key.localeCompare(b.key))
      payload.answer = type === 'SINGLE'
        ? String(form.answerSingle ?? '').trim().toUpperCase()
        : [...new Set((form.answerMultiple || []).map((key) => String(key).trim().toUpperCase()).filter(Boolean))]
            .sort()
            .join(',')
    }
    // 旧三题型不发送 answerConfig（包括 null 之外的任何配置）。
    return payload
  }

  // 新四题型不发送 options / answer，仅通过 answerConfig 配置。
  if (type === 'FILL') {
    payload.answerConfig = {
      version: 1,
      blanks: (form.fill.blanks || []).map((blank, index) => ({
        no: index + 1,
        acceptAnswers: (blank.acceptAnswers || []).map((answer) => toStringValue(answer).trim()),
        ignoreCase: Boolean(blank.ignoreCase)
      })),
      scoring: form.fill.scoring,
      whitespaceMode: form.fill.whitespaceMode
    }
  } else if (type === 'SHORT') {
    payload.answerConfig = {
      version: 1,
      referenceAnswer: toStringValue(form.short.referenceAnswer).trim(),
      rubric: formatRubricItems(form.short.rubricItems),
      minWords: Number(form.short.minWords),
      maxWords: Number(form.short.maxWords)
    }
  } else if (type === 'MEDIA') {
    payload.answerConfig = {
      version: 1,
      instruction: toStringValue(form.media.instruction).trim(),
      allowedKinds: (form.media.allowedKinds || []).map((kind) => String(kind).trim().toUpperCase()),
      maxCount: Number(form.media.maxCount),
      maxFileSizeMb: Number(form.media.maxFileSizeMb),
      textRequired: Boolean(form.media.textRequired),
      maxTextLength: Number(form.media.maxTextLength),
      referenceAnswer: toStringValue(form.media.referenceAnswer).trim(),
      rubric: toStringValue(form.media.rubric).trim()
    }
  } else if (type === 'CODE') {
    payload.answerConfig = {
      version: 1,
      languages: (form.code.languages || []).map((language) => String(language).trim().toUpperCase()),
      // starterCode 保留原始空白与换行，后端要求原始文本不超过 2000 字符。
      starterCode: toStringValue(form.code.starterCode),
      ioExamples: (form.code.ioExamples || []).map((example) => ({
        input: toStringValue(example.input).trim(),
        output: toStringValue(example.output).trim(),
        explanation: toStringValue(example.explanation).trim()
      })),
      referenceAnswer: toStringValue(form.code.referenceAnswer).trim(),
      rubric: toStringValue(form.code.rubric).trim()
    }
  }
  return payload
}

export function isValidQuestionType(type) {
  return QUESTION_TYPE_CODES.includes(type)
}
/**
 * A2-3 学生七题型答题模型：恢复装饰、输入派生、答案序列化、本地预校验与答题卡状态。
 * 本模块不依赖 wx / Page，可在 Node 中直接单测。
 * 判分与成绩始终由后端负责，前端不计算对错或分数。
 */
const media = require('./answer-media')

const TYPE_LABELS = {
  SINGLE: '单选题',
  MULTIPLE: '多选题',
  JUDGE: '判断题',
  FILL: '填空题',
  SHORT: '简答题',
  MEDIA: '多媒体题',
  CODE: '编程题'
}

const TYPE_SHORTS = {
  SINGLE: '单选',
  MULTIPLE: '多选',
  JUDGE: '判断',
  FILL: '填空',
  SHORT: '简答',
  MEDIA: '媒体',
  CODE: '编程'
}

const MANUAL_TYPES = ['SHORT', 'MEDIA', 'CODE']
const AUTO_TYPES = ['SINGLE', 'MULTIPLE', 'JUDGE', 'FILL']

const LANGUAGE_LABELS = {
  JAVA: 'Java',
  PYTHON: 'Python',
  C: 'C',
  CPP: 'C++',
  JAVASCRIPT: 'JavaScript'
}

const LANGUAGE_ORDER = ['JAVA', 'PYTHON', 'C', 'CPP', 'JAVASCRIPT']

const CARD_MARKS = {
  unanswered: '○',
  answered: '✓',
  saving: '…',
  error: '!'
}

function normalizeType(type) {
  const value = String(type || '').trim().toUpperCase()
  return TYPE_LABELS[value] ? value : value
}

function typeLabel(type) {
  return TYPE_LABELS[normalizeType(type)] || '题目'
}

function typeShort(type) {
  return TYPE_SHORTS[normalizeType(type)] || '题'
}

function hasText(value) {
  return typeof value === 'string' && /[^\s\u3000\u00a0]/.test(value)
}

function trimText(value) {
  return typeof value === 'string' ? value : ''
}

function normalizeLanguage(value) {
  const lang = String(value || '').trim().toUpperCase()
  return LANGUAGE_LABELS[lang] ? lang : ''
}

function normalizeLanguages(list) {
  if (!Array.isArray(list)) {
    return []
  }
  const upper = list.map((item) => String(item || '').trim().toUpperCase())
  const out = []
  LANGUAGE_ORDER.forEach((lang) => {
    if (upper.indexOf(lang) >= 0) out.push(lang)
  })
  // 保留未知值仅用于识别异常，不用于生成可选项。
  upper.forEach((lang) => {
    if (lang && out.indexOf(lang) < 0 && LANGUAGE_LABELS[lang]) out.push(lang)
  })
  return out
}

function languageLabel(lang) {
  return LANGUAGE_LABELS[lang] || lang || ''
}

function normalizeFillBlanks(rawBlanks, savedJson, config) {
  const cfg = config || {}
  const defs = Array.isArray(cfg.blanks) ? cfg.blanks.slice() : []
  if (defs.length === 0 && Number(cfg.blankCount) > 0) {
    for (let i = 1; i <= Number(cfg.blankCount); i++) {
      defs.push({ no: i, ignoreCase: false })
    }
  }
  const savedByNo = {}
  const savedList = savedJson && Array.isArray(savedJson.blanks) ? savedJson.blanks : []
  savedList.forEach((item) => {
    if (item && typeof item.no !== 'undefined') {
      savedByNo[Number(item.no)] = item.value
    }
  })
  const seen = {}
  const out = []
  defs.forEach((def) => {
    const no = Number(def && def.no)
    if (!isFinite(no) || no <= 0 || seen[no]) return
    seen[no] = true
    const savedValue = savedByNo[no]
    out.push({
      no,
      ignoreCase: !!(def && def.ignoreCase),
      value: typeof savedValue === 'string' ? savedValue : ''
    })
  })
  out.sort((a, b) => a.no - b.no)
  return out
}

function normalizeAttachments(rawAttachments) {
  if (!Array.isArray(rawAttachments)) {
    return []
  }
  return rawAttachments.map((item, index) => media.decorateAttachment({
    localId: item && item.localId ? item.localId : 'bound-' + ((item && item.fileKey) || index) + '-' + index,
    fileKey: item && item.fileKey ? String(item.fileKey) : '',
    kind: item && item.kind ? item.kind : '',
    originalName: item && item.originalName ? String(item.originalName) : '附件',
    contentType: item && item.contentType ? String(item.contentType) : '',
    sizeBytes: item && typeof item.sizeBytes === 'number' ? item.sizeBytes : 0,
    localPath: item && item.localPath ? item.localPath : '',
    serverUrl: item && item.serverUrl ? item.serverUrl : '',
    status: item && item.status ? item.status : 'bound',
    error: item && item.error ? String(item.error) : ''
  }))
}

function normalizeCodeExamples(list) {
  if (!Array.isArray(list)) {
    return []
  }
  return list.map((item, index) => ({
    key: 'io-' + index,
    input: item && item.input != null ? String(item.input) : '',
    output: item && item.output != null ? String(item.output) : '',
    explanation: item && item.explanation != null ? String(item.explanation) : ''
  }))
}

/**
 * 将后端 StudentPaperQuestion 恢复为答题页可编辑模型。
 */
function normalizeQuestion(raw) {
  const source = raw || {}
  const type = normalizeType(source.type)
  const cfg = source.answerConfig && typeof source.answerConfig === 'object' ? source.answerConfig : null
  const needsConfig = ['FILL', 'SHORT', 'MEDIA', 'CODE'].indexOf(type) >= 0
  const configError = needsConfig && !cfg
  const gradingMode = source.gradingMode || (MANUAL_TYPES.indexOf(type) >= 0 ? 'MANUAL' : 'AUTO')
  const selectedAnswer = source.selectedAnswer == null ? '' : String(source.selectedAnswer)
  const selectedKeys = type === 'MULTIPLE' && selectedAnswer
    ? selectedAnswer.split(',').map((x) => x.trim().toUpperCase()).filter(Boolean).sort()
    : []
  const options = (Array.isArray(source.options) ? source.options : []).map((option) => Object.assign({}, option, {
    checked: type === 'MULTIPLE'
      ? selectedKeys.indexOf(String(option.key).toUpperCase()) >= 0
      : selectedAnswer === option.key
  }))

  let question = {
    questionId: source.questionId,
    type,
    typeLabel: typeLabel(type),
    typeShort: typeShort(type),
    content: source.content == null ? '' : String(source.content),
    score: source.score == null ? 0 : source.score,
    sortOrder: source.sortOrder,
    options,
    selectedAnswer,
    selectedKeys,
    gradingMode,
    gradingHint: gradingMode === 'MANUAL' ? '人工阅卷 · 交卷后待教师评分' : '自动判分 · 交卷后由系统判分',
    answerConfig: cfg,
    configError,
    savedAnswered: !!source.answered,
    answered: !!source.answered,
    saveState: 'idle',
    saveError: '',
    saveReason: '',
    cardState: 'unanswered',
    cardMark: CARD_MARKS.unanswered,
    cardLabel: '未作答',
    // FILL
    fillBlanks: [],
    fillFilledCount: 0,
    fillTotalCount: 0,
    fillPartial: false,
    fillFull: false,
    fillStatusText: '',
    // SHORT
    textAnswer: source.answerText == null ? '' : String(source.answerText),
    textLength: 0,
    shortMaxLength: 5000,
    shortMinWords: 0,
    shortMaxWords: 0,
    shortTip: '',
    // MEDIA
    mediaText: source.answerText == null ? '' : String(source.answerText),
    mediaTextLength: 0,
    attachments: normalizeAttachments(source.attachments),
    mediaActiveCount: 0,
    mediaSlotCount: 0,
    mediaMaxCount: 3,
    mediaMaxFileSizeMb: 0,
    mediaTextRequired: false,
    maxTextLength: 500,
    mediaInstruction: '',
    allowedKinds: [],
    allowedKindsText: '',
    canChooseMedia: false,
    mediaTypes: [],
    chooseMediaLabel: '',
    canChooseFile: false,
    fileExtensions: [],
    chooseFileLabel: '',
    mediaNotice: '',
    // CODE
    codeText: source.answerText == null ? '' : String(source.answerText),
    codeLength: 0,
    codeMaxLength: 20000,
    codeLanguage: '',
    languageOptions: [],
    languages: [],
    starterCode: '',
    ioExamples: [],
    // 保留原始字段用于排查，不参与页面直接渲染
    _rawAnswerText: source.answerText,
    _rawAnswerJson: source.answerJson
  }

  if (type === 'FILL') {
    question.fillBlanks = configError ? [] : normalizeFillBlanks(cfg.blanks, source.answerJson, cfg)
  } else if (type === 'SHORT') {
    const maxLength = cfg && Number(cfg.maxLength) > 0 ? Math.min(5000, Number(cfg.maxLength)) : 5000
    const maxWords = cfg && Number(cfg.maxWords) > 0 ? Number(cfg.maxWords) : 0
    question.shortMaxLength = Math.min(5000, maxWords > 0 ? Math.min(maxLength, maxWords) : maxLength)
    question.shortMinWords = cfg && Number(cfg.minWords) > 0 ? Number(cfg.minWords) : 0
    question.shortMaxWords = maxWords
    if (configError) {
      question.textAnswer = ''
      question.shortMaxLength = 5000
    }
  } else if (type === 'MEDIA') {
    const allowed = cfg ? media.normalizeAllowedKinds(cfg.allowedKinds) : []
    const maxCount = cfg && Number(cfg.maxCount) > 0 ? Math.max(1, Math.min(3, Number(cfg.maxCount))) : 3
    const maxMb = cfg && Number(cfg.maxFileSizeMb) > 0 ? Number(cfg.maxFileSizeMb) : 0
    const maxText = cfg && Number(cfg.maxTextLength) > 0 ? Number(cfg.maxTextLength) : 500
    const caps = media.pickerCapabilities(allowed)
    question.allowedKinds = allowed
    question.allowedKindsText = allowed.map((kind) => media.kindLabel(kind)).join('、')
    question.mediaMaxCount = maxCount
    question.mediaMaxFileSizeMb = maxMb
    question.mediaTextRequired = !!(cfg && cfg.textRequired)
    question.maxTextLength = maxText
    question.mediaInstruction = cfg && cfg.instruction ? String(cfg.instruction) : ''
    question.canChooseMedia = caps.canChooseMedia
    question.mediaTypes = caps.mediaTypes
    question.chooseMediaLabel = caps.chooseMediaLabel
    question.canChooseFile = caps.canChooseFile
    question.fileExtensions = caps.fileExtensions
    question.chooseFileLabel = caps.chooseFileLabel
    if (configError) {
      question.mediaText = ''
      question.attachments = []
    }
  } else if (type === 'CODE') {
    const langs = cfg ? normalizeLanguages(cfg.languages) : []
    const maxLength = cfg && Number(cfg.maxLength) > 0 ? Math.min(20000, Number(cfg.maxLength)) : 20000
    const rawLang = source.answerJson && typeof source.answerJson.language === 'string'
      ? source.answerJson.language.trim().toUpperCase()
      : ''
    const savedLang = normalizeLanguage(rawLang) || rawLang
    question.languages = langs
    question.codeLanguage = langs.indexOf(savedLang) >= 0 ? savedLang : ''
    question.codeLanguageInvalid = !!rawLang && langs.indexOf(savedLang) < 0
    question.starterCode = cfg && cfg.starterCode ? String(cfg.starterCode) : ''
    question.ioExamples = cfg ? normalizeCodeExamples(cfg.ioExamples) : []
    question.codeMaxLength = maxLength
    if (configError) {
      question.codeText = ''
      question.languages = []
    }
  }
  return decorateQuestion(question)
}

/**
 * 重新计算派生字段（输入后、附件状态变化后调用）。不改变已保存状态。
 */
function decorateQuestion(question) {
  const q = Object.assign({}, question)
  q.type = normalizeType(q.type)
  q.typeLabel = typeLabel(q.type)
  q.typeShort = typeShort(q.type)
  q.options = Array.isArray(q.options) ? q.options : []
  q.selectedKeys = Array.isArray(q.selectedKeys) ? q.selectedKeys : []
  q.fillBlanks = Array.isArray(q.fillBlanks) ? q.fillBlanks : []
  q.attachments = Array.isArray(q.attachments) ? q.attachments.map((item) => media.decorateAttachment(item)) : []
  q.ioExamples = Array.isArray(q.ioExamples) ? q.ioExamples : []
  q.languages = Array.isArray(q.languages) ? q.languages : []
  q.selectedAnswer = q.selectedAnswer == null ? '' : String(q.selectedAnswer)
  q.textAnswer = trimText(q.textAnswer)
  q.mediaText = trimText(q.mediaText)
  q.codeText = trimText(q.codeText)

  if (q.type === 'FILL') {
    q.fillBlanks = q.fillBlanks.map((blank) => ({
      no: Number(blank.no),
      ignoreCase: !!blank.ignoreCase,
      value: trimText(blank.value),
      filled: hasText(trimText(blank.value))
    }))
    q.fillTotalCount = q.fillBlanks.length
    q.fillFilledCount = q.fillBlanks.filter((blank) => blank.filled).length
    q.fillPartial = q.fillFilledCount > 0 && q.fillFilledCount < q.fillTotalCount
    q.fillFull = q.fillTotalCount > 0 && q.fillFilledCount === q.fillTotalCount
    q.fillStatusText = q.fillTotalCount > 0
      ? '已填写 ' + q.fillFilledCount + ' / ' + q.fillTotalCount + ' 空'
      : '缺少空格配置'
  } else if (q.type === 'SHORT') {
    q.textLength = q.textAnswer.length
    const trimmed = q.textAnswer.trim()
    if (q.configError) {
      q.shortTip = '题目配置异常，暂时无法作答'
    } else if (!trimmed) {
      q.shortTip = q.shortMinWords > 0
        ? '至少输入 ' + q.shortMinWords + ' 字后可自动保存'
        : '尚未作答；输入内容会自动保存'
    } else if (q.shortMinWords > 0 && trimmed.length < q.shortMinWords) {
      q.shortTip = '还差 ' + (q.shortMinWords - trimmed.length) + ' 字达到最低字数，达到后自动保存'
    } else if (q.shortMaxWords > 0 && trimmed.length >= q.shortMaxWords) {
      q.shortTip = '已达到字数上限 ' + q.shortMaxWords + ' 字'
    } else if (trimmed.length > q.shortMaxLength) {
      q.shortTip = '已超过最大长度 ' + q.shortMaxLength + ' 字'
    } else {
      q.shortTip = '已满足字数要求，将自动保存'
    }
  } else if (q.type === 'MEDIA') {
    q.mediaTextLength = q.mediaText.length
    q.mediaActiveCount = media.activeAttachments(q.attachments).length
    q.mediaSlotCount = media.slotAttachments(q.attachments).length
  } else if (q.type === 'CODE') {
    q.codeLength = q.codeText.length
    q.languageOptions = q.languages.map((lang) => ({
      value: lang,
      label: languageLabel(lang),
      selected: lang === q.codeLanguage
    }))
  }

  const card = cardStateOf(q)
  q.cardState = card.state
  q.cardMark = card.mark
  q.cardLabel = card.label
  return q
}

/**
 * 答题卡态：保存中/保存失败优先于已作答；blocked（本地校验未通过）不伪装已作答。
 */
function cardStateOf(question) {
  const q = question || {}
  if (q.saveState === 'saving' || q.saveState === 'dirty') {
    return { state: 'saving', mark: CARD_MARKS.saving, label: '保存中' }
  }
  if (q.saveState === 'error') {
    return { state: 'error', mark: CARD_MARKS.error, label: '保存失败' }
  }
  if (q.savedAnswered) {
    return { state: 'answered', mark: CARD_MARKS.answered, label: '已作答' }
  }
  return { state: 'unanswered', mark: CARD_MARKS.unanswered, label: '未作答' }
}

function checkboxSelectedKeys(question) {
  return (question.options || [])
    .filter((option) => option.checked)
    .map((option) => String(option.key).toUpperCase())
    .sort()
}

/**
 * 校验当前题型草稿并构造严格的后端答案条目；invalid 时给出可读原因，不发送请求。
 * 返回：{ valid, payload, serialized, empty, reason }
 */
function buildSaveDraft(question) {
  const q = decorateQuestion(question)
  const base = { questionId: Number(q.questionId) }
  if (q.configError) {
    return invalid('题目配置异常，请联系教师')
  }
  switch (q.type) {
    case 'SINGLE':
    case 'JUDGE': {
      const answer = q.selectedAnswer ? String(q.selectedAnswer) : ''
      const payload = Object.assign({}, base, { answer })
      return valid(payload, !answer)
    }
    case 'MULTIPLE': {
      const keys = (q.selectedKeys.length ? q.selectedKeys : checkboxSelectedKeys(q))
        .map((key) => String(key).toUpperCase())
        .filter((key, index, arr) => arr.indexOf(key) === index)
        .sort()
      const payload = Object.assign({}, base, { answer: keys.join(',') })
      return valid(payload, keys.length === 0)
    }
    case 'FILL': {
      if (q.fillBlanks.length === 0) return invalid('题目缺少空格配置，请联系教师')
      const blanks = []
      let any = false
      for (let i = 0; i < q.fillBlanks.length; i++) {
        const blank = q.fillBlanks[i]
        if (typeof blank.value !== 'string') return invalid('填空题答案格式异常')
        if (blank.value.length > 200) return invalid('第 ' + blank.no + ' 空答案不能超过 200 个字符')
        if (hasText(blank.value)) any = true
        blanks.push({ no: Number(blank.no), value: blank.value })
      }
      const payload = Object.assign({}, base, { answerJson: { blanks } })
      return valid(payload, !any)
    }
    case 'SHORT': {
      const text = q.textAnswer
      const trimmed = text.trim()
      if (!trimmed) {
        return valid(Object.assign({}, base, { answerText: '' }), true)
      }
      if (text.length > 5000 || text.length > q.shortMaxLength) {
        return invalid('简答题答案不能超过 ' + q.shortMaxLength + ' 个字符')
      }
      if (trimmed.length > 5000 || (q.shortMaxWords > 0 && trimmed.length > q.shortMaxWords)) {
        return invalid('简答题答案不能超过 ' + Math.min(5000, q.shortMaxWords || 5000) + ' 个字符')
      }
      if (q.shortMinWords > 0 && trimmed.length < q.shortMinWords) {
        return invalid('简答题答案不能少于 ' + q.shortMinWords + ' 个字符')
      }
      return valid(Object.assign({}, base, { answerText: text }), false)
    }
    case 'MEDIA': {
      const pending = media.pendingAttachments(q.attachments)
      if (pending.length > 0) {
        return invalid('附件上传中，请稍候再保存')
      }
      const failed = media.failedAttachments(q.attachments)
      if (failed.length > 0) {
        return invalid('有附件上传失败，请重试或移除后再保存')
      }
      const active = media.activeAttachments(q.attachments)
      const keys = []
      active.forEach((item) => {
        if (item.fileKey && keys.indexOf(item.fileKey) < 0) {
          keys.push(item.fileKey)
        }
      })
      if (keys.length > q.mediaMaxCount) {
        return invalid('附件数量不能超过 ' + q.mediaMaxCount + ' 个')
      }
      const text = q.mediaText
      const trimmed = text.trim()
      if (trimmed.length > q.maxTextLength) {
        return invalid('多媒体题文字说明不能超过 ' + q.maxTextLength + ' 个字符')
      }
      if (keys.length === 0 && !trimmed) {
        return valid(Object.assign({}, base, { answerText: '', attachmentKeys: [] }), true)
      }
      if (keys.length === 0 && trimmed) {
        return invalid('至少上传 1 个附件后再保存')
      }
      if (q.mediaTextRequired && !trimmed) {
        return invalid('本题要求填写文字说明')
      }
      return valid(Object.assign({}, base, { answerText: text, attachmentKeys: keys }), false)
    }
    case 'CODE': {
      const code = q.codeText
      const trimmed = code.trim()
      if (!trimmed) {
        return valid(Object.assign({}, base, { answerText: '' }), true)
      }
      if (!q.codeLanguage) {
        return invalid('请选择编程语言')
      }
      if (q.languages.indexOf(q.codeLanguage) < 0) {
        return invalid('所选编程语言不在本题允许范围内')
      }
      if (trimmed.length > q.codeMaxLength) {
        return invalid('代码不能超过 ' + q.codeMaxLength + ' 个字符')
      }
      const payload = Object.assign({}, base, {
        answerJson: { language: q.codeLanguage },
        answerText: code
      })
      return valid(payload, false)
    }
    default:
      return invalid('题目类型不支持')
  }
}

function valid(payload, empty) {
  const serialized = JSON.stringify(payload)
  return { valid: true, payload, serialized, empty: !!empty, reason: '' }
}

function invalid(reason) {
  return { valid: false, payload: null, serialized: '', empty: false, reason }
}

/**
 * 本地“是否填写了内容”的粗略判定，仅用于交卷提醒与界面提示，不用于计分/对错。
 */
function localMeaningful(question) {
  const q = decorateQuestion(question)
  switch (q.type) {
    case 'SINGLE':
    case 'JUDGE':
      return !!q.selectedAnswer
    case 'MULTIPLE':
      return q.selectedKeys.length > 0 || checkboxSelectedKeys(q).length > 0
    case 'FILL':
      return q.fillBlanks.some((blank) => hasText(blank.value))
    case 'SHORT':
      return hasText(q.textAnswer)
    case 'MEDIA':
      return media.activeAttachments(q.attachments).length > 0 || hasText(q.mediaText)
    case 'CODE':
      return hasText(q.codeText)
    default:
      return false
  }
}

function mediaPendingSummary(question) {
  const q = decorateQuestion(question)
  const pending = media.pendingAttachments(q.attachments)
  const failed = media.failedAttachments(q.attachments)
  return {
    uploading: pending.length,
    failed: failed.length,
    active: media.activeAttachments(q.attachments).length,
    textOnly: media.activeAttachments(q.attachments).length === 0 && hasText(q.mediaText)
  }
}

function applySaveResult(question, savedItem) {
  const q = decorateQuestion(question)
  if (savedItem && typeof savedItem === 'object') {
    q.savedAnswered = !!savedItem.answered
    q.answered = !!savedItem.answered
  }
  return decorateQuestion(q)
}

module.exports = {
  TYPE_LABELS,
  TYPE_SHORTS,
  MANUAL_TYPES,
  AUTO_TYPES,
  LANGUAGE_LABELS,
  LANGUAGE_ORDER,
  CARD_MARKS,
  normalizeType,
  typeLabel,
  typeShort,
  hasText,
  normalizeLanguage,
  normalizeLanguages,
  languageLabel,
  normalizeQuestion,
  decorateQuestion,
  cardStateOf,
  buildSaveDraft,
  localMeaningful,
  mediaPendingSummary,
  applySaveResult
}
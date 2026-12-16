const BASIC_FIELDS = new Set([
  'subjectId',
  'type',
  'gradingMode',
  'content',
  'options',
  'answer',
  'answerConfig',
  'analysis',
  'difficulty',
  'defaultScore',
  'status'
])

const COLON_PATH_RE = /^([A-Za-z][A-Za-z0-9_]*(?:\[\d+\])?(?:\.[A-Za-z][A-Za-z0-9_]*(?:\[\d+\])?)*)\s*[:：]\s*(.+)$/
const ANSWER_CONFIG_PATH_RE = /^(answerConfig(?:\.[A-Za-z][A-Za-z0-9_]*|\[\d+\])*)\s+(.+)$/

function cleanMessage(value) {
  return String(value ?? '')
    .split(/\r?\n/)[0]
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 500)
}

function addFieldError(fieldErrors, field, message) {
  if (!field || !message) {
    return
  }
  fieldErrors[field] = fieldErrors[field] ? `${fieldErrors[field]}；${message}` : message
}

function normalizeFieldPath(rawPath) {
  const path = String(rawPath || '').trim()
  if (!path) {
    return null
  }
  if (path === 'gradingMode') {
    return 'type'
  }
  if (path === 'answerConfig.version' || path === 'answerConfig' || path.startsWith('answerConfig.')) {
    return path === 'answerConfig.version' ? 'answerConfig' : path
  }
  if (path === 'options' || /^options\[\d+\]\.(key|text)$/.test(path)) {
    return path
  }
  return BASIC_FIELDS.has(path) ? path : null
}

function mapBusinessMessage(segment, fieldErrors) {
  const rules = [
    [/题型不能为空|不支持的题型/, () => 'type'],
    [/gradingMode/, () => 'type'],
    [/题干不能为空/, () => 'content'],
    [/选择题至少需要 2 个选项|选择题最多支持 8 个选项|选项标识|选项内容不能为空|选项不能为空|该题型不支持选项/, () => 'options'],
    [/单选题答案|多选题答案|多选题至少需要 2 个正确选项|多选题答案不能为空|判断题答案/, () => 'answer'],
    [/默认分值/, () => 'defaultScore'],
    [/难度/, () => 'difficulty'],
    [/题目状态|状态只能/, () => 'status'],
    [/解析不能超过/, () => 'analysis'],
    [/^第 (\d+) 空的 no /, (match) => `answerConfig.blanks[${Number(match[1]) - 1}].no`],
    [/^第 (\d+) 空的编号/, (match) => `answerConfig.blanks[${Number(match[1]) - 1}].no`],
    [/^第 (\d+) 空编号/, (match) => `answerConfig.blanks[${Number(match[1]) - 1}].no`],
    [/^第 (\d+) 空配置/, (match) => `answerConfig.blanks[${Number(match[1]) - 1}]`],
    [/^第 (\d+) 空的可接受答案/, (match) => `answerConfig.blanks[${Number(match[1]) - 1}].acceptAnswers`],
    [/填空题至少需要 1 个空|填空题最多支持 10 个空/, () => 'answerConfig.blanks'],
    [/scoring 只能/, () => 'answerConfig.scoring'],
    [/whitespaceMode 只能/, () => 'answerConfig.whitespaceMode'],
    [/简答题参考答案与评分细则不能同时为空/, () => {
      addFieldError(fieldErrors, 'answerConfig.referenceAnswer', segment)
      return 'answerConfig.rubric'
    }],
    [/maxWords 不能小于 minWords/, () => 'answerConfig.maxWords'],
    [/minWords 必须/, () => 'answerConfig.minWords'],
    [/maxWords 必须/, () => 'answerConfig.maxWords'],
    [/多媒体题说明不能为空/, () => 'answerConfig.instruction'],
    [/多媒体题.*附件类型|不支持的附件类型/, () => 'answerConfig.allowedKinds'],
    [/多媒体题附件数量/, () => 'answerConfig.maxCount'],
    [/单文件大小限制|多媒体题单文件/, () => 'answerConfig.maxFileSizeMb'],
    [/文字说明最大长度/, () => 'answerConfig.maxTextLength'],
    [/编程题至少允许一种编程语言|编程题允许的语言|编程语言/, () => 'answerConfig.languages'],
    [/输入输出示例最多/, () => 'answerConfig.ioExamples'],
    [/编程题评分说明不能为空/, () => 'answerConfig.rubric'],
    [/多媒体题/, () => 'answerConfig'],
    [/该题型不支持 answerConfig|answerConfig/, () => 'answerConfig']
  ]
  for (const [pattern, resolver] of rules) {
    const match = segment.match(pattern)
    if (match) {
      const field = resolver(match)
      addFieldError(fieldErrors, field, segment)
      return true
    }
  }
  return false
}

function map400(rawMessage) {
  const fieldErrors = {}
  const segments = rawMessage
    .split(/;\s*/)
    .map(cleanMessage)
    .filter(Boolean)
  const unmapped = []

  segments.forEach((segment) => {
    const colonMatch = segment.match(COLON_PATH_RE)
    if (colonMatch) {
      const field = normalizeFieldPath(colonMatch[1])
      if (field) {
        addFieldError(fieldErrors, field, cleanMessage(colonMatch[2]))
        return
      }
    }

    const configMatch = segment.match(ANSWER_CONFIG_PATH_RE)
    if (configMatch) {
      const field = normalizeFieldPath(configMatch[1])
      if (field) {
        addFieldError(fieldErrors, field, cleanMessage(configMatch[2]))
        return
      }
    }

    if (!mapBusinessMessage(segment, fieldErrors)) {
      unmapped.push(segment)
    }
  })

  let general
  if (unmapped.length > 0) {
    general = unmapped.join('；')
  } else if (Object.keys(fieldErrors).length > 0) {
    general = '后端校验未通过，请检查标红字段后重试'
  } else {
    general = rawMessage || '请求参数有误'
  }

  return { fieldErrors, general }
}

/**
 * 统一把 Question API 异常转换为页面提示与字段级错误。
 * - 400：解析 GlobalExceptionHandler 的字段/业务提示，映射到表单具体字段；
 * - 401/403/404/409：给出明确状态说明；
 * - 无响应：网络/服务不可用提示；
 * - 5xx：隐藏内部细节，提示稍后重试。
 */
export function parseQuestionApiError(error) {
  const status = Number(error?.status || error?.response?.status || 0) || null
  const raw = cleanMessage(error?.backendMessage || error?.response?.data?.message || error?.message || '')
  const code = error?.code ?? error?.response?.data?.code ?? status

  if (status === 400) {
    const { fieldErrors, general } = map400(raw)
    return {
      status,
      code,
      fieldErrors,
      general,
      rawMessage: raw
    }
  }

  let general
  if (status === 401) {
    general = '登录已失效，请重新登录'
  } else if (status === 403) {
    general = raw || '没有权限执行该操作'
  } else if (status === 404) {
    general = raw || '课程或题目不存在'
  } else if (status === 409) {
    general = raw || '操作与当前状态冲突，请刷新后重试'
  } else if (!status) {
    const isTimeout = /timeout|超时/i.test(raw)
    const isNetwork = !error?.response || /network error|failed to fetch|econnrefused|err_network|load failed/i.test(raw)
    general = isTimeout
      ? '请求超时，请检查网络或后端服务后重试'
      : isNetwork
        ? '网络异常或服务不可用，请检查网络后重试'
        : (raw || '网络异常，请稍后重试')
  } else if (status >= 500) {
    general = '服务器处理失败，请稍后重试'
  } else {
    general = raw || `请求失败（${status}）`
  }

  return {
    status,
    code,
    fieldErrors: {},
    general,
    rawMessage: raw
  }
}
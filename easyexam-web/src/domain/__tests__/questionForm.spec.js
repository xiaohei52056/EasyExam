import { describe, expect, it } from 'vitest'
import {
  QUESTION_TYPES,
  QUESTION_TYPE_MAP,
  MEDIA_KINDS,
  MEDIA_KIND_MAP,
  CODE_LANGUAGE_MAP,
  getGradingModeForType,
  getMediaGlobalLimitMb
} from '../questionTypes'
import {
  addCodeExample,
  addFillAnswer,
  addFillBlank,
  addRubricItem,
  applyQuestionToForm,
  createDefaultForm,
  formatRubricItems,
  parseRubricItems,
  removeCodeExample,
  removeFillAnswer,
  removeFillBlank,
  validateQuestionForm
} from '../questionForm'
import { parseQuestionApiError } from '../questionApiError'

function makeError(status, message) {
  const error = new Error(message)
  error.status = status
  error.code = status
  error.backendMessage = message
  if (status) {
    error.response = { status, data: { code: status, message } }
  }
  return error
}

function singleForm() {
  const form = createDefaultForm()
  form.subjectId = 1
  form.content = 'Vue 3 中用于创建响应式对象的 API 是？'
  form.options = [
    { key: 'A', text: 'reactive' },
    { key: 'B', text: 'computed' },
    { key: 'C', text: 'watch' }
  ]
  form.answerSingle = 'A'
  form.difficulty = 2
  form.defaultScore = 5
  form.status = 1
  form.analysis = '选项 A 正确'
  return form
}

function fillForm() {
  const form = createDefaultForm()
  form.subjectId = 1
  form.type = 'FILL'
  form.content = 'Vue 3 响应式 API 是 ______，组合式入口是 ______。'
  form.defaultScore = 10
  form.fill = {
    blanks: [
      { no: 1, acceptAnswers: ['reactive', '响应式对象'], ignoreCase: true },
      { no: 2, acceptAnswers: ['setup'], ignoreCase: false }
    ],
    scoring: 'PER_BLANK',
    whitespaceMode: 'TRIM_COLLAPSE'
  }
  return form
}

function shortForm() {
  const form = createDefaultForm()
  form.subjectId = 1
  form.type = 'SHORT'
  form.content = '简述 Vue 3 与 Vue 2 响应式的区别。'
  form.defaultScore = 5
  form.short = {
    referenceAnswer: 'Vue 2 使用 Object.defineProperty；Vue 3 使用 Proxy。',
    rubricItems: [
      { point: '答出 Proxy 拦截', score: 3 },
      { point: '答出 defineProperty 局限', score: 2 }
    ],
    minWords: 10,
    maxWords: 300
  }
  return form
}

function mediaForm() {
  const form = createDefaultForm()
  form.subjectId = 1
  form.type = 'MEDIA'
  form.content = '上传演示视频并说明思路。'
  form.defaultScore = 8
  form.media = {
    instruction: '上传 1-3 个图片或视频附件，并附上说明。',
    allowedKinds: ['IMAGE', 'VIDEO'],
    maxCount: 3,
    maxFileSizeMb: 5,
    textRequired: true,
    maxTextLength: 500,
    referenceAnswer: '包含接口配置与联调步骤',
    rubric: '步骤清晰得 8 分'
  }
  return form
}

function codeForm() {
  const form = createDefaultForm()
  form.subjectId = 1
  form.type = 'CODE'
  form.content = '编写函数返回两个整数之和。'
  form.defaultScore = 10
  form.code = {
    languages: ['JAVA', 'PYTHON'],
    starterCode: '  def solve(a, b):\n\treturn a + b  ',
    ioExamples: [
      { input: '1 2', output: '3', explanation: '基础示例' },
      { input: '-5 8', output: '3', explanation: '' }
    ],
    referenceAnswer: '读取两个整数并输出和',
    rubric: '结果正确得 10 分，边界处理错误酌情扣分'
  }
  return form
}

describe('七种题型编码与阅卷模式', () => {
  it('使用后端一致的题型编码和 AUTO/MANUAL 映射', () => {
    expect(QUESTION_TYPES.map((item) => item.code)).toEqual([
      'SINGLE', 'MULTIPLE', 'JUDGE', 'FILL', 'SHORT', 'MEDIA', 'CODE'
    ])
    expect(getGradingModeForType('SINGLE')).toBe('AUTO')
    expect(getGradingModeForType('MULTIPLE')).toBe('AUTO')
    expect(getGradingModeForType('JUDGE')).toBe('AUTO')
    expect(getGradingModeForType('FILL')).toBe('AUTO')
    expect(getGradingModeForType('SHORT')).toBe('MANUAL')
    expect(getGradingModeForType('MEDIA')).toBe('MANUAL')
    expect(getGradingModeForType('CODE')).toBe('MANUAL')
    expect(QUESTION_TYPE_MAP.FILL.label).toBe('填空题')
  })

  it('MEDIA 类型枚举使用 DOC 而不是 DOCUMENT，CODE 语言白名单固定', () => {
    expect(MEDIA_KINDS.map((item) => item.value)).toEqual(['IMAGE', 'AUDIO', 'VIDEO', 'DOC'])
    expect(MEDIA_KIND_MAP.DOC.globalMaxMb).toBe(10)
    expect(MEDIA_KIND_MAP.DOCUMENT).toBeUndefined()
    expect(Object.keys(CODE_LANGUAGE_MAP)).toEqual(['JAVA', 'PYTHON', 'C', 'CPP', 'JAVASCRIPT'])
    expect(getMediaGlobalLimitMb(['IMAGE', 'VIDEO'])).toBe(5)
    expect(getMediaGlobalLimitMb(['AUDIO', 'DOC'])).toBe(10)
    expect(getMediaGlobalLimitMb(['VIDEO'])).toBe(20)
    expect(getMediaGlobalLimitMb([])).toBe(20)
  })
})

describe('旧三题型 payload 与校验兼容 V1.0 语义', () => {
  it('SINGLE 只发送旧字段，不发送 answerConfig，并显式携带 gradingMode', () => {
    const result = validateQuestionForm(singleForm())
    expect(result.valid).toBe(true)
    expect(result.errors).toEqual({})
    expect(result.payload).toEqual({
      subjectId: 1,
      type: 'SINGLE',
      gradingMode: 'AUTO',
      content: 'Vue 3 中用于创建响应式对象的 API 是？',
      analysis: '选项 A 正确',
      difficulty: 2,
      defaultScore: 5,
      status: 1,
      options: [
        { key: 'A', text: 'reactive' },
        { key: 'B', text: 'computed' },
        { key: 'C', text: 'watch' }
      ],
      answer: 'A'
    })
    expect('answerConfig' in result.payload).toBe(false)
  })

  it('MULTIPLE 答案按字母排序逗号拼接，至少选择两个正确答案', () => {
    const form = singleForm()
    form.type = 'MULTIPLE'
    form.answerMultiple = ['C', 'A']
    const result = validateQuestionForm(form)
    expect(result.valid).toBe(true)
    expect(result.payload.answer).toBe('A,C')
    expect(result.payload.gradingMode).toBe('AUTO')
    expect(result.payload.answerConfig).toBeUndefined()

    form.answerMultiple = ['A']
    const invalid = validateQuestionForm(form)
    expect(invalid.valid).toBe(false)
    expect(invalid.errors.answer).toContain('至少选择 2 个')
  })

  it('判断题只接受 T/F；选择题至少 2 个有效选项且禁止重复标识', () => {
    const judge = createDefaultForm()
    judge.subjectId = 1
    judge.type = 'JUDGE'
    judge.content = '微信小程序原生开发可以使用 uni-app 替代。'
    judge.answerJudge = 'F'
    const validJudge = validateQuestionForm(judge)
    expect(validJudge.valid).toBe(true)
    expect(validJudge.payload.options).toBeNull()
    expect(validJudge.payload.answer).toBe('F')
    expect('answerConfig' in validJudge.payload).toBe(false)

    judge.answerJudge = 'X'
    expect(validateQuestionForm(judge).errors.answer).toBeTruthy()

    const single = singleForm()
    single.options = [
      { key: 'A', text: 'reactive' },
      { key: 'B', text: 'computed' }
    ]
    single.options[1].key = 'A'
    const duplicate = validateQuestionForm(single)
    expect(duplicate.valid).toBe(false)
    expect(duplicate.errors['options[1].key']).toContain('不能重复')
  })
})

describe('FILL 填空题配置', () => {
  it('提交严格白名单 answerConfig，包含连续编号、多答案、大小写与空格规则', () => {
    const result = validateQuestionForm(fillForm())
    expect(result.valid).toBe(true)
    expect(Object.keys(result.payload).sort()).toEqual([
      'analysis', 'answerConfig', 'content', 'defaultScore', 'difficulty', 'gradingMode', 'status', 'subjectId', 'type'
    ])
    expect(result.payload.answerConfig).toEqual({
      version: 1,
      blanks: [
        { no: 1, acceptAnswers: ['reactive', '响应式对象'], ignoreCase: true },
        { no: 2, acceptAnswers: ['setup'], ignoreCase: false }
      ],
      scoring: 'PER_BLANK',
      whitespaceMode: 'TRIM_COLLAPSE'
    })
    expect(Object.keys(result.payload.answerConfig).sort()).toEqual([
      'blanks', 'scoring', 'version', 'whitespaceMode'
    ])
    expect('gradingMode' in result.payload.answerConfig).toBe(false)
    expect(JSON.stringify(result.payload.answerConfig)).not.toMatch(/gradingMode|scoreOverride|executeCode/)
    expect('options' in result.payload).toBe(false)
    expect('answer' in result.payload).toBe(false)
  })

  it('动态添加/删除空位自动连续编号，并支持每空多个可接受答案', () => {
    const form = fillForm()
    expect(addFillBlank(form)).toBe(true)
    expect(form.fill.blanks.map((blank) => blank.no)).toEqual([1, 2, 3])
    expect(removeFillBlank(form, 0)).toBe(true)
    expect(form.fill.blanks.map((blank) => blank.no)).toEqual([1, 2])
    expect(form.fill.blanks.map((blank) => blank.acceptAnswers)).toEqual([['setup'], ['']])

    expect(addFillAnswer(form, 0)).toBe(true)
    form.fill.blanks[0].acceptAnswers[1] = '初始化'
    expect(form.fill.blanks[0].acceptAnswers).toEqual(['setup', '初始化'])
    expect(removeFillAnswer(form, 0, 0)).toBe(true)
    expect(form.fill.blanks[0].acceptAnswers).toEqual(['初始化'])
    expect(removeFillAnswer(form, 0, 0)).toBe(false)

    form.fill.blanks = Array.from({ length: 10 }, (_, index) => ({
      no: index + 1,
      acceptAnswers: ['a'],
      ignoreCase: true
    }))
    expect(addFillBlank(form)).toBe(false)
  })

  it('校验空答案、重复答案、空位数量与枚举规则，并校验非法编号由提交层重排', () => {
    const form = fillForm()
    form.fill.blanks[0].acceptAnswers = ['reactive', 'reactive', '']
    const result = validateQuestionForm(form)
    expect(result.valid).toBe(false)
    expect(result.errors['answerConfig.blanks[0].acceptAnswers[1]']).toContain('不能重复')
    expect(result.errors['answerConfig.blanks[0].acceptAnswers[2]']).toContain('不能为空')

    const extra = fillForm()
    extra.fill.blanks = []
    expect(validateQuestionForm(extra).errors['answerConfig.blanks']).toContain('至少需要 1 个空')

    const badEnums = fillForm()
    badEnums.fill.scoring = 'PARTIAL'
    badEnums.fill.whitespaceMode = 'KEEP'
    const badResult = validateQuestionForm(badEnums)
    expect(badResult.errors['answerConfig.scoring']).toBeTruthy()
    expect(badResult.errors['answerConfig.whitespaceMode']).toBeTruthy()

    const tampered = fillForm()
    tampered.fill.blanks[0].no = 99
    tampered.fill.blanks[1].no = 42
    const normalized = validateQuestionForm(tampered)
    expect(normalized.valid).toBe(true)
    expect(normalized.payload.answerConfig.blanks.map((blank) => blank.no)).toEqual([1, 2])
  })
})

describe('SHORT 简答题配置与评分细则桥接', () => {
  it('多条评分项带分值序列化到 rubric 字符串，并可完整回显', () => {
    const result = validateQuestionForm(shortForm())
    expect(result.valid).toBe(true)
    expect(Object.keys(result.payload.answerConfig).sort()).toEqual([
      'maxWords', 'minWords', 'referenceAnswer', 'rubric', 'version'
    ])
    expect(result.payload.answerConfig).toEqual({
      version: 1,
      referenceAnswer: 'Vue 2 使用 Object.defineProperty；Vue 3 使用 Proxy。',
      rubric: '1. 答出 Proxy 拦截（3分）\n2. 答出 defineProperty 局限（2分）',
      minWords: 10,
      maxWords: 300
    })
    expect(result.payload.gradingMode).toBe('MANUAL')
    expect('gradingMode' in result.payload.answerConfig).toBe(false)
    expect(parseRubricItems(result.payload.answerConfig.rubric)).toEqual([
      { point: '答出 Proxy 拦截', score: 3 },
      { point: '答出 defineProperty 局限', score: 2 }
    ])
  })

  it('评分项分值合计必须与题目分值一致，不一致时定位到 rubricSum', () => {
    const form = shortForm()
    form.defaultScore = 6
    const result = validateQuestionForm(form)
    expect(result.valid).toBe(false)
    expect(result.errors['answerConfig.rubricSum']).toContain('5')
    expect(result.errors['answerConfig.rubricSum']).toContain('6')

    form.defaultScore = 5
    expect(validateQuestionForm(form).valid).toBe(true)
  })

  it('最低词数不得大于最高词数；最高词数为 0 表示不限', () => {
    const form = shortForm()
    form.short.minWords = 200
    form.short.maxWords = 100
    const invalid = validateQuestionForm(form)
    expect(invalid.valid).toBe(false)
    expect(invalid.errors['answerConfig.maxWords']).toContain('不能小于最低词数')

    form.short.maxWords = 0
    expect(validateQuestionForm(form).valid).toBe(true)
  })

  it('参考答案与评分细则不能同时为空，且兼容后端自由文本评分细则回显', () => {
    const empty = createDefaultForm()
    empty.subjectId = 1
    empty.type = 'SHORT'
    empty.content = '简答题'
    const emptyResult = validateQuestionForm(empty)
    expect(emptyResult.valid).toBe(false)
    expect(emptyResult.errors['answerConfig.referenceAnswer']).toContain('不能同时为空')
    expect(emptyResult.errors['answerConfig.rubric']).toContain('不能同时为空')

    const rawRubric = '答出 Vue 2 的 Object.defineProperty 得 3 分；答出 Vue 3 的 Proxy 得 3 分；说明差异再得 2 分。'
    expect(parseRubricItems(rawRubric)).toEqual([{ point: rawRubric, score: null }])
    expect(formatRubricItems(parseRubricItems(rawRubric))).toBe(rawRubric)

    const legacy = createDefaultForm()
    legacy.subjectId = 1
    legacy.type = 'SHORT'
    legacy.content = '简答题'
    legacy.defaultScore = 8
    legacy.short.referenceAnswer = '参考答案'
    legacy.short.rubricItems = parseRubricItems(rawRubric)
    const legacyResult = validateQuestionForm(legacy)
    expect(legacyResult.valid).toBe(true)
    expect(legacyResult.payload.answerConfig.rubric).toBe(rawRubric)
  })

  it('新增评分项自动带入剩余分值，避免无意义的合计错误', () => {
    const form = shortForm()
    form.short.rubricItems = []
    form.defaultScore = 8
    addRubricItem(form)
    expect(form.short.rubricItems).toEqual([{ point: '', score: 8 }])
    addRubricItem(form)
    expect(form.short.rubricItems[1]).toEqual({ point: '', score: null })
  })
})

describe('MEDIA 多媒体题配置', () => {
  it('提交 DOC 枚举与完整附件规则白名单字段', () => {
    const result = validateQuestionForm(mediaForm())
    expect(result.valid).toBe(true)
    expect(result.payload.gradingMode).toBe('MANUAL')
    expect(result.payload.answerConfig).toEqual({
      version: 1,
      instruction: '上传 1-3 个图片或视频附件，并附上说明。',
      allowedKinds: ['IMAGE', 'VIDEO'],
      maxCount: 3,
      maxFileSizeMb: 5,
      textRequired: true,
      maxTextLength: 500,
      referenceAnswer: '包含接口配置与联调步骤',
      rubric: '步骤清晰得 8 分'
    })
    expect(Object.keys(result.payload.answerConfig).sort()).toEqual([
      'allowedKinds', 'instruction', 'maxCount', 'maxFileSizeMb', 'maxTextLength',
      'referenceAnswer', 'rubric', 'textRequired', 'version'
    ])
    expect(JSON.stringify(result.payload.answerConfig)).not.toMatch(/gradingMode|scoreOverride|executeCode/)
    expect('options' in result.payload).toBe(false)
    expect('answer' in result.payload).toBe(false)
  })

  it('附件类型只接受 IMAGE/AUDIO/VIDEO/DOC，空值与 DOCUMENT 被拒绝', () => {
    const doc = mediaForm()
    doc.media.allowedKinds = ['DOC']
    doc.media.maxFileSizeMb = 10
    expect(validateQuestionForm(doc).valid).toBe(true)

    const empty = mediaForm()
    empty.media.allowedKinds = []
    expect(validateQuestionForm(empty).errors['answerConfig.allowedKinds']).toContain('至少允许一种')

    const wrong = mediaForm()
    wrong.media.allowedKinds = ['DOCUMENT']
    const wrongResult = validateQuestionForm(wrong)
    expect(wrongResult.valid).toBe(false)
    expect(wrongResult.errors['answerConfig.allowedKinds']).toContain('不支持')
  })

  it('校验数量 1–3、单文件大小不超过所选类型最小全局上限、文字说明规则和必填 instruction', () => {
    const form = mediaForm()
    form.media.maxCount = 4
    expect(validateQuestionForm(form).errors['answerConfig.maxCount']).toContain('1-3')

    form.media.maxCount = 3
    form.media.maxFileSizeMb = 6
    const sizeResult = validateQuestionForm(form)
    expect(sizeResult.valid).toBe(false)
    expect(sizeResult.errors['answerConfig.maxFileSizeMb']).toContain('5 MB')

    form.media.allowedKinds = ['AUDIO', 'DOC']
    form.media.maxFileSizeMb = 10
    expect(validateQuestionForm(form).valid).toBe(true)
    form.media.maxFileSizeMb = 11
    expect(validateQuestionForm(form).errors['answerConfig.maxFileSizeMb']).toContain('10 MB')

    form.media.allowedKinds = ['VIDEO']
    form.media.maxFileSizeMb = 20
    expect(validateQuestionForm(form).valid).toBe(true)

    const missing = mediaForm()
    missing.media.instruction = '   '
    expect(validateQuestionForm(missing).errors['answerConfig.instruction']).toBeTruthy()

    const text = mediaForm()
    text.media.maxTextLength = 1001
    expect(validateQuestionForm(text).errors['answerConfig.maxTextLength']).toBeTruthy()
  })
})

describe('CODE 编程题配置', () => {
  it('配置多语言、原始代码模板、多组示例与评分说明，保持 MANUAL 且无执行字段', () => {
    const result = validateQuestionForm(codeForm())
    expect(result.valid).toBe(true)
    expect(result.payload.gradingMode).toBe('MANUAL')
    expect(result.payload.answerConfig).toEqual({
      version: 1,
      languages: ['JAVA', 'PYTHON'],
      starterCode: '  def solve(a, b):\n\treturn a + b  ',
      ioExamples: [
        { input: '1 2', output: '3', explanation: '基础示例' },
        { input: '-5 8', output: '3', explanation: '' }
      ],
      referenceAnswer: '读取两个整数并输出和',
      rubric: '结果正确得 10 分，边界处理错误酌情扣分'
    })
    expect(Object.keys(result.payload.answerConfig).sort()).toEqual([
      'ioExamples', 'languages', 'referenceAnswer', 'rubric', 'starterCode', 'version'
    ])
    const serialized = JSON.stringify(result.payload.answerConfig)
    expect(serialized).not.toMatch(/gradingMode|scoreOverride|executeCode/)
    expect('options' in result.payload).toBe(false)
    expect('answer' in result.payload).toBe(false)
  })

  it('语言非空且属于五语言白名单；示例最多 5 组，输出必填', () => {
    const emptyLang = codeForm()
    emptyLang.code.languages = []
    expect(validateQuestionForm(emptyLang).errors['answerConfig.languages']).toContain('至少允许一种')

    const invalidLang = codeForm()
    invalidLang.code.languages = ['RUST']
    expect(validateQuestionForm(invalidLang).errors['answerConfig.languages']).toContain('不支持')

    const form = codeForm()
    form.code.ioExamples[0].output = '   '
    expect(validateQuestionForm(form).errors['answerConfig.ioExamples[0].output']).toContain('不能为空')

    const tooMany = codeForm()
    tooMany.code.ioExamples = Array.from({ length: 6 }, () => ({ input: '1', output: '2', explanation: '' }))
    expect(validateQuestionForm(tooMany).errors['answerConfig.ioExamples']).toContain('最多 5 个')

    const noRubric = codeForm()
    noRubric.code.rubric = ''
    expect(validateQuestionForm(noRubric).errors['answerConfig.rubric']).toContain('不能为空')

    const tooLong = codeForm()
    tooLong.code.starterCode = 'x'.repeat(2001)
    expect(validateQuestionForm(tooLong).errors['answerConfig.starterCode']).toBeTruthy()
  })

  it('示例动态添加/删除受 5 组上限约束', () => {
    const form = codeForm()
    form.code.ioExamples = []
    for (let index = 0; index < 5; index += 1) {
      expect(addCodeExample(form)).toBe(true)
    }
    expect(addCodeExample(form)).toBe(false)
    expect(form.code.ioExamples).toHaveLength(5)
    removeCodeExample(form, 0)
    expect(form.code.ioExamples).toHaveLength(4)
  })
})

describe('QuestionView 回填 applyQuestionToForm', () => {
  it('旧三题型正确回显 options 与 answer', () => {
    const form = createDefaultForm()
    const row = {
      subjectId: 3,
      type: 'MULTIPLE',
      content: '以下哪些属于 Vue 3 组合式 API？',
      options: [
        { key: 'A', text: 'ref' },
        { key: 'B', text: 'computed' },
        { key: 'C', text: 'watch' }
      ],
      answer: 'A,C',
      difficulty: 4,
      defaultScore: 6,
      analysis: 'A、C',
      status: 0
    }
    applyQuestionToForm(form, row)
    expect(form.type).toBe('MULTIPLE')
    expect(form.subjectId).toBe(3)
    expect(form.options).toEqual(row.options)
    expect(form.answerMultiple).toEqual(['A', 'C'])
    expect(form.defaultScore).toBe(6)
    expect(form.status).toBe(0)
    const result = validateQuestionForm(form)
    expect(result.valid).toBe(true)
    expect(result.payload.answer).toBe('A,C')
    expect(result.payload.answerConfig).toBeUndefined()
  })

  it('新四题型从 answerConfig 完整回显并可无损重新提交', () => {
    const fill = createDefaultForm()
    applyQuestionToForm(fill, {
      subjectId: 1,
      type: 'FILL',
      content: '填空题干',
      answerConfig: {
        version: 1,
        blanks: [
          { no: 1, acceptAnswers: ['reactive', '响应式对象'], ignoreCase: true },
          { no: 2, acceptAnswers: ['setup'], ignoreCase: false }
        ],
        scoring: 'ALL_OR_NOTHING',
        whitespaceMode: 'TRIM_COLLAPSE'
      },
      difficulty: 2,
      defaultScore: 10,
      status: 1
    })
    expect(fill.fill.blanks).toHaveLength(2)
    expect(fill.fill.blanks[0].acceptAnswers).toEqual(['reactive', '响应式对象'])
    expect(fill.fill.blanks[1].ignoreCase).toBe(false)
    const fillResult = validateQuestionForm(fill)
    expect(fillResult.valid).toBe(true)
    expect(fillResult.payload.answerConfig.blanks).toHaveLength(2)

    const short = createDefaultForm()
    applyQuestionToForm(short, {
      subjectId: 1,
      type: 'SHORT',
      content: '简答题干',
      answerConfig: {
        version: 1,
        referenceAnswer: '参考答案',
        rubric: '1. 核心点（3分）\n2. 扩展点（2分）',
        minWords: 20,
        maxWords: 800
      },
      difficulty: 3,
      defaultScore: 5,
      status: 1
    })
    expect(short.short.rubricItems).toEqual([
      { point: '核心点', score: 3 },
      { point: '扩展点', score: 2 }
    ])
    const shortResult = validateQuestionForm(short)
    expect(shortResult.valid).toBe(true)
    expect(shortResult.payload.answerConfig.rubric).toBe('1. 核心点（3分）\n2. 扩展点（2分）')

    const media = createDefaultForm()
    applyQuestionToForm(media, {
      subjectId: 1,
      type: 'MEDIA',
      content: '多媒体题干',
      answerConfig: {
        version: 1,
        instruction: '上传图片',
        allowedKinds: ['IMAGE', 'VIDEO'],
        maxCount: 3,
        maxFileSizeMb: 5,
        textRequired: true,
        maxTextLength: 500,
        referenceAnswer: '参考',
        rubric: '要点'
      },
      difficulty: 3,
      defaultScore: 8,
      status: 1
    })
    expect(media.media).toEqual({
      instruction: '上传图片',
      allowedKinds: ['IMAGE', 'VIDEO'],
      maxCount: 3,
      maxFileSizeMb: 5,
      textRequired: true,
      maxTextLength: 500,
      referenceAnswer: '参考',
      rubric: '要点'
    })
    const mediaResult = validateQuestionForm(media)
    expect(mediaResult.valid).toBe(true)
    expect(mediaResult.payload.answerConfig.allowedKinds).toEqual(['IMAGE', 'VIDEO'])

    const code = createDefaultForm()
    applyQuestionToForm(code, {
      subjectId: 1,
      type: 'CODE',
      content: '编程题干',
      answerConfig: {
        version: 1,
        languages: ['JAVA', 'PYTHON'],
        starterCode: 'class Main {}',
        ioExamples: [{ input: '1 2', output: '3', explanation: '示例' }],
        referenceAnswer: '参考实现',
        rubric: '结果正确得 10 分'
      },
      difficulty: 3,
      defaultScore: 10,
      status: 1
    })
    expect(code.code.languages).toEqual(['JAVA', 'PYTHON'])
    expect(code.code.starterCode).toBe('class Main {}')
    expect(code.code.ioExamples).toHaveLength(1)
    const codeResult = validateQuestionForm(code)
    expect(codeResult.valid).toBe(true)
    expect(codeResult.payload.answerConfig).toEqual({
      version: 1,
      languages: ['JAVA', 'PYTHON'],
      starterCode: 'class Main {}',
      ioExamples: [{ input: '1 2', output: '3', explanation: '示例' }],
      referenceAnswer: '参考实现',
      rubric: '结果正确得 10 分'
    })
  })
})

describe('Question API 错误解析与字段定位', () => {
  it('400 字段校验消息映射到具体字段', () => {
    const parsed = parseQuestionApiError(makeError(400,
      'defaultScore: 默认分值最多 3 位整数、2 位小数; content: 题干不能为空'))
    expect(parsed.status).toBe(400)
    expect(parsed.fieldErrors.defaultScore).toContain('最多 3 位整数')
    expect(parsed.fieldErrors.content).toBe('题干不能为空')
    expect(parsed.general).toContain('后端校验未通过')
  })

  it('400 业务提示映射到 answerConfig 子字段，而非只显示泛化错误', () => {
    const duplicate = parseQuestionApiError(makeError(400, '第 2 空的可接受答案不能重复'))
    expect(duplicate.fieldErrors['answerConfig.blanks[1].acceptAnswers']).toContain('不能重复')

    const numbering = parseQuestionApiError(makeError(400, '第 1 空的编号必须为 1（空位编号从 1 开始连续递增）'))
    expect(numbering.fieldErrors['answerConfig.blanks[0].no']).toBeTruthy()

    const mediaCount = parseQuestionApiError(makeError(400, '多媒体题附件数量只能为 1-3'))
    expect(mediaCount.fieldErrors['answerConfig.maxCount']).toBeTruthy()

    const mediaSize = parseQuestionApiError(makeError(400, '单文件大小限制不能超过允许附件类型的全局上限 5 MB'))
    expect(mediaSize.fieldErrors['answerConfig.maxFileSizeMb']).toContain('5 MB')

    const example = parseQuestionApiError(makeError(400, 'answerConfig.ioExamples[0].output 不能为空'))
    expect(example.fieldErrors['answerConfig.ioExamples[0].output']).toBe('不能为空')

    const option = parseQuestionApiError(makeError(400, 'options[0].text: 选项内容不能为空'))
    expect(option.fieldErrors['options[0].text']).toBe('选项内容不能为空')

    const grading = parseQuestionApiError(makeError(400, 'gradingMode 与题型不匹配'))
    expect(grading.fieldErrors.type).toBe('gradingMode 与题型不匹配')

    const unknown = parseQuestionApiError(makeError(400, 'answerConfig 包含不允许的字段：gradingMode'))
    expect(unknown.fieldErrors.answerConfig).toContain('gradingMode')

    const bothEmpty = parseQuestionApiError(makeError(400, '简答题参考答案与评分细则不能同时为空'))
    expect(bothEmpty.fieldErrors['answerConfig.referenceAnswer']).toBeTruthy()
    expect(bothEmpty.fieldErrors['answerConfig.rubric']).toBeTruthy()
  })

  it('400 未匹配消息完整显示在通用提示，不丢信息', () => {
    const parsed = parseQuestionApiError(makeError(400, '这是一个未映射的后端业务提示'))
    expect(parsed.fieldErrors).toEqual({})
    expect(parsed.general).toBe('这是一个未映射的后端业务提示')
  })

  it('401/403/404/409 与网络异常、5xx 有清晰且安全的提示', () => {
    expect(parseQuestionApiError(makeError(401, 'Unauthorized')).general).toContain('登录已失效')
    expect(parseQuestionApiError(makeError(403, '没有权限')).general).toContain('没有权限')
    expect(parseQuestionApiError(makeError(404, '题目不存在')).general).toBe('题目不存在')
    expect(parseQuestionApiError(makeError(409, '题目已被试卷引用，不能删除')).general).toContain('试卷引用')

    const network = parseQuestionApiError(new Error('Network Error'))
    expect(network.status).toBeNull()
    expect(network.general).toContain('网络异常')

    const timeout = parseQuestionApiError(new Error('timeout of 10000ms exceeded'))
    expect(timeout.general).toContain('超时')

    const server = parseQuestionApiError(makeError(500, 'java.lang.NullPointerException at com.easyexam.Secret'))
    expect(server.general).toBe('服务器处理失败，请稍后重试')
    expect(server.general).not.toContain('NullPointerException')
  })
})
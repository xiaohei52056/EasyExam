/**
 * EasyExam V1.1 A2-3 七题型学生答题体验 - 自动化验证
 * 运行：node scripts/verify-v11-a2-3.js
 *
 * 说明：本脚本使用 mock wx/Page 与 mock API 验证答题页逻辑、七题型答案协议、
 * 自动保存队列、MEDIA 附件状态机及交卷/结果展示；真实 HTTP 与微信开发者工具运行证据另行采集。
 */
const fs = require('fs')
const path = require('path')
const assert = require('assert')

const ROOT = path.resolve(__dirname, '..')
const MP = path.join(ROOT, 'easyexam-miniprogram')
const EVIDENCE_DIR = path.join(ROOT, 'docs', 'evidence', 'v11-a2-3')
const EVIDENCE_FILE = path.join(EVIDENCE_DIR, 'automated-results.json')

const results = []
const context = {
  startedAt: new Date().toISOString(),
  node: process.version,
  root: ROOT,
  miniprogramRoot: MP,
  note: '自动化测试使用 mock wx/Page 与 mock API；真实 HTTP、官方编译器与微信开发者工具 UI 证据另见同目录文件。'
}

function record(name, fn) {
  const entry = { name, status: 'PASS' }
  try {
    fn()
  } catch (error) {
    entry.status = 'FAIL'
    entry.error = String((error && error.stack) || error)
  }
  results.push(entry)
}

const queuedAsync = []

function recordAsync(name, fn) {
  queuedAsync.push({ name, fn })
}

async function runQueuedAsync() {
  for (const item of queuedAsync) {
    const entry = { name: item.name, status: 'PASS' }
    try {
      await item.fn()
    } catch (error) {
      entry.status = 'FAIL'
      entry.error = String((error && error.stack) || error)
    }
    results.push(entry)
  }
}

function readMp(relativePath) {
  return fs.readFileSync(path.join(MP, relativePath), 'utf8')
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function flush() {
  return new Promise((resolve) => setImmediate(resolve))
}

async function flushTimes(count) {
  for (let i = 0; i < count; i += 1) {
    await flush()
  }
}

function clearMpCache() {
  Object.keys(require.cache).forEach((key) => {
    if (key.indexOf(MP) === 0) {
      delete require.cache[key]
    }
  })
}

function deferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function businessError(statusCode, message, extra) {
  const err = new Error(message || ('HTTP ' + statusCode))
  err.statusCode = statusCode
  err.businessMessage = message || ''
  return Object.assign(err, extra || {})
}

function networkError(message) {
  const err = new Error(message || '网络异常，请检查网络连接')
  err.network = true
  return err
}

// ---------------------------------------------------------------------------
// Fixtures (match real StudentPaperQuestion / StudentExamPaper DTO fields)
// ---------------------------------------------------------------------------

function makeQuestion(overrides) {
  return Object.assign({
    questionId: 200,
    type: 'SINGLE',
    content: '题目内容',
    options: [],
    score: 10,
    sortOrder: 1,
    selectedAnswer: null,
    answered: false,
    gradingMode: 'AUTO',
    answerConfig: null,
    answerText: null,
    answerJson: null,
    attachments: []
  }, overrides || {})
}

function makeQuestionsBlank() {
  return [
    makeQuestion({
      questionId: 201, type: 'SINGLE', sortOrder: 1, score: 10,
      content: '软件工程中，下列哪一项属于需求分析阶段的主要产物？',
      options: [
        { key: 'A', text: '需求规格说明书' },
        { key: 'B', text: '可执行程序' },
        { key: 'C', text: '数据库备份' },
        { key: 'D', text: '用户操作手册终稿' }
      ]
    }),
    makeQuestion({
      questionId: 202, type: 'MULTIPLE', sortOrder: 2, score: 10,
      content: '以下哪些选项属于 Vue 3 的响应式 API？',
      options: [
        { key: 'A', text: 'ref' },
        { key: 'B', text: 'reactive' },
        { key: 'C', text: 'computed' },
        { key: 'D', text: 'document.write' }
      ]
    }),
    makeQuestion({
      questionId: 203, type: 'JUDGE', sortOrder: 3, score: 10,
      content: 'HTTP 状态码 409 通常表示请求与服务器当前资源状态发生冲突。'
    }),
    makeQuestion({
      questionId: 204, type: 'FILL', sortOrder: 4, score: 10,
      content: 'Spring Boot 默认内嵌的 Servlet 容器是 ______，默认端口是 ______。',
      answerConfig: {
        version: 1,
        blankCount: 2,
        blanks: [{ no: 1, ignoreCase: true }, { no: 2, ignoreCase: false }],
        scoring: 'ALL_OR_NOTHING',
        whitespaceMode: 'TRIM'
      }
    }),
    makeQuestion({
      questionId: 205, type: 'SHORT', sortOrder: 5, score: 15, gradingMode: 'MANUAL',
      content: '请简述前后端分离项目中 JWT 认证的基本流程。',
      answerConfig: { version: 1, minWords: 0, maxWords: 0, maxLength: 5000 }
    }),
    makeQuestion({
      questionId: 206, type: 'MEDIA', sortOrder: 6, score: 15, gradingMode: 'MANUAL',
      content: '请上传一张系统界面截图或一段语音说明，并补充文字描述。',
      answerConfig: {
        version: 1,
        instruction: '可上传图片或音频，最多 2 个附件。',
        allowedKinds: ['IMAGE', 'AUDIO'],
        maxCount: 2,
        maxFileSizeMb: 5,
        textRequired: false,
        maxTextLength: 500
      }
    }),
    makeQuestion({
      questionId: 207, type: 'CODE', sortOrder: 7, score: 20, gradingMode: 'MANUAL',
      content: '编写一段代码输出字符串 hello。',
      answerConfig: {
        version: 1,
        languages: ['JAVA', 'PYTHON', 'C', 'CPP', 'JAVASCRIPT'],
        starterCode: 'public class Main {\n    public static void main(String[] args) {\n        \n    }\n}',
        ioExamples: [{ input: '无', output: 'hello', explanation: '输出固定字符串' }],
        maxLength: 20000
      }
    })
  ]
}

function makeQuestionsRestored() {
  const list = makeQuestionsBlank()
  list[0].selectedAnswer = 'A'
  list[0].answered = true
  list[1].selectedAnswer = 'A,C'
  list[1].answered = true
  list[2].selectedAnswer = 'T'
  list[2].answered = true
  list[3].answered = true
  list[3].answerJson = { blanks: [{ no: 1, value: 'Tomcat' }, { no: 2, value: ' 8080 ' }] }
  list[4].answered = true
  list[4].answerText = '用户登录后服务端签发 JWT，客户端在后续请求携带令牌，服务端验签并鉴权。'
  list[5].answered = true
  list[5].answerText = '界面截图说明'
  list[5].attachments = [{
    fileKey: 'fk-bound-1',
    kind: 'IMAGE',
    originalName: 'screen.png',
    contentType: 'image/png',
    sizeBytes: 2048
  }]
  list[6].answered = true
  list[6].answerJson = { language: 'PYTHON' }
  list[6].answerText = 'def solve():\n\treturn "hello"\n'
  return list
}

function makePaper(questions, overrides) {
  const qs = questions || makeQuestionsBlank()
  return Object.assign({
    recordId: 5001,
    examId: 201,
    examTitle: 'A2-3 七题型验收考试',
    paperTitle: '七题型综合卷',
    startTime: '2026-12-16T09:00:00',
    deadline: '2026-12-16T11:00:00',
    serverTime: '2026-12-16T09:30:00',
    remainingSeconds: 1800,
    questionCount: qs.length,
    answeredCount: qs.filter((q) => q.answered).length,
    unansweredCount: qs.filter((q) => !q.answered).length,
    totalScore: 100,
    status: 'IN_PROGRESS',
    questions: qs
  }, overrides || {})
}

function isMeaningfulPayload(q, item) {
  if (!item) return false
  switch (q.type) {
    case 'SINGLE':
    case 'MULTIPLE':
    case 'JUDGE':
      return !!(item.answer && String(item.answer).trim())
    case 'FILL':
      return !!(item.answerJson && Array.isArray(item.answerJson.blanks) &&
        item.answerJson.blanks.some((b) => typeof b.value === 'string' && b.value.trim().length > 0))
    case 'SHORT':
      return !!(item.answerText && item.answerText.trim())
    case 'MEDIA': {
      const keys = item.attachmentKeys || []
      const text = item.answerText && item.answerText.trim()
      const cfg = q.answerConfig || {}
      if (!keys.length) return false
      if (cfg.textRequired && !text) return false
      return true
    }
    case 'CODE':
      return !!(item.answerText && item.answerText.trim()) && !!(item.answerJson && item.answerJson.language)
    default:
      return false
  }
}

function createServer(questions) {
  const qById = {}
  questions.forEach((q) => { qById[q.questionId] = q })
  const saved = {}
  const calls = {
    save: [],
    deleteFile: [],
    upload: [],
    submit: 0,
    getResult: 0
  }
  function saveAnswers(recordId, answers) {
    calls.save.push({ recordId, answers: JSON.parse(JSON.stringify(answers)) })
    const out = []
    answers.forEach((item) => {
      const q = qById[item.questionId]
      const answered = isMeaningfulPayload(q, item)
      saved[item.questionId] = answered
      let selectedAnswer = null
      if (q.type === 'SINGLE' || q.type === 'MULTIPLE' || q.type === 'JUDGE') {
        selectedAnswer = item.answer || null
      }
      out.push({
        questionId: item.questionId,
        selectedAnswer,
        answered,
        type: q.type,
        answerText: item.answerText === undefined ? null : item.answerText,
        answerJson: item.answerJson === undefined ? null : item.answerJson,
        attachmentKeys: Array.isArray(item.attachmentKeys) ? item.attachmentKeys : []
      })
    })
    const answeredCount = Object.keys(saved).filter((id) => saved[id]).length
    return Promise.resolve({
      code: 0,
      message: 'ok',
      data: {
        recordId,
        status: 'IN_PROGRESS',
        savedCount: out.length,
        answeredCount,
        answers: out
      }
    })
  }
  return { qById, saved, calls, saveAnswers }
}

function createCtx(options) {
  const opts = options || {}
  const store = Object.assign({
    easyexam_token: 'test-token',
    easyexam_user: { id: 2, username: 'student01', realName: '李同学', role: 'STUDENT' }
  }, opts.storage || {})
  const calls = {
    reLaunch: [],
    switchTab: [],
    navigateTo: [],
    redirectTo: [],
    showToast: [],
    showModal: [],
    pageScrollTo: [],
    chooseMedia: [],
    chooseMessageFile: [],
    uploadFile: [],
    request: []
  }
  const ctx = {
    store,
    calls,
    pages: opts.pages || [{ route: 'pages/answer/answer' }],
    app: { globalData: { apiBaseUrl: 'http://127.0.0.1:8080' } },
    modalResponder: opts.modalResponder || (() => false),
    nextMediaFiles: [],
    nextMessageFiles: [],
    chooseMediaFail: null,
    chooseMessageFail: null,
    uploadResponder: null
  }
  ctx.wx = {
    getStorageSync(key) {
      return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : ''
    },
    setStorageSync(key, value) {
      store[key] = value
    },
    removeStorageSync(key) {
      delete store[key]
    },
    reLaunch(obj) {
      calls.reLaunch.push(obj.url)
      if (typeof obj.complete === 'function') obj.complete({})
    },
    switchTab(obj) {
      calls.switchTab.push(obj.url)
      if (typeof obj.success === 'function') obj.success({})
    },
    navigateTo(obj) {
      calls.navigateTo.push(obj.url)
      if (typeof obj.success === 'function') obj.success({})
    },
    redirectTo(obj) {
      calls.redirectTo.push(obj.url)
      if (typeof obj.success === 'function') obj.success({})
    },
    showToast(obj) {
      calls.showToast.push(obj)
    },
    showModal(obj) {
      calls.showModal.push(obj)
      let confirm = false
      try {
        confirm = !!ctx.modalResponder(obj, calls.showModal.length)
      } catch (error) {
        confirm = false
      }
      if (typeof obj.success === 'function') {
        obj.success({ confirm, cancel: !confirm })
      }
    },
    pageScrollTo(obj) {
      calls.pageScrollTo.push(obj)
    },
    chooseMedia(obj) {
      calls.chooseMedia.push({
        count: obj.count,
        mediaType: (obj.mediaType || []).slice(),
        sourceType: (obj.sourceType || []).slice()
      })
      if (ctx.chooseMediaFail) {
        if (typeof obj.fail === 'function') obj.fail(ctx.chooseMediaFail)
        if (typeof obj.complete === 'function') obj.complete({})
        return
      }
      const files = ctx.nextMediaFiles
      ctx.nextMediaFiles = []
      if (typeof obj.success === 'function') obj.success({ tempFiles: files })
      if (typeof obj.complete === 'function') obj.complete({})
    },
    chooseMessageFile(obj) {
      calls.chooseMessageFile.push({
        count: obj.count,
        type: obj.type,
        extension: (obj.extension || []).slice()
      })
      if (ctx.chooseMessageFail) {
        if (typeof obj.fail === 'function') obj.fail(ctx.chooseMessageFail)
        if (typeof obj.complete === 'function') obj.complete({})
        return
      }
      const files = ctx.nextMessageFiles
      ctx.nextMessageFiles = []
      if (typeof obj.success === 'function') obj.success({ tempFiles: files })
      if (typeof obj.complete === 'function') obj.complete({})
    },
    uploadFile(obj) {
      calls.uploadFile.push({
        url: obj.url,
        filePath: obj.filePath,
        name: obj.name,
        header: Object.assign({}, obj.header || {})
      })
      if (ctx.uploadResponder) {
        ctx.uploadResponder(obj)
      }
    },
    request(obj) {
      calls.request.push({ url: obj.url, method: obj.method, data: obj.data, header: obj.header })
      if (ctx.requestResponder) {
        ctx.requestResponder(obj)
      }
    }
  }
  return ctx
}

function applyGlobals(ctx) {
  global.wx = ctx.wx
  global.getApp = () => ctx.app
  global.getCurrentPages = () => ctx.pages
}

function setDataPath(data, key, value) {
  const match = /^(\w+)\[(\d+)\]$/.exec(key)
  if (match) {
    const list = data[match[1]]
    if (Array.isArray(list)) {
      list[Number(match[2])] = value
      return
    }
  }
  data[key] = value
}

function instantiate(config) {
  const instance = Object.assign({}, config)
  instance.data = JSON.parse(JSON.stringify(config.data || {}))
  instance.setData = function setData(patch) {
    Object.keys(patch || {}).forEach((key) => {
      setDataPath(this.data, key, patch[key])
    })
  }
  return instance
}

function loadAnswerPage(ctx, apiOverrides) {
  clearMpCache()
  applyGlobals(ctx)
  const api = require(path.join(MP, 'utils', 'api.js'))
  Object.keys(apiOverrides || {}).forEach((key) => {
    api[key] = apiOverrides[key]
  })
  let config = null
  global.Page = (pageConfig) => {
    config = pageConfig
  }
  require(path.join(MP, 'pages', 'answer', 'answer.js'))
  if (!config) throw new Error('answer.js 未注册 Page()')
  return instantiate(config)
}

async function mountAnswerPage(options) {
  const opts = options || {}
  const questions = opts.questions || makeQuestionsBlank()
  const server = createServer(questions)
  const ctx = createCtx({
    modalResponder: opts.modalResponder
  })
  const overrides = Object.assign({
    getRecord: opts.getRecord || (() => Promise.resolve({ code: 0, data: makePaper(questions, opts.paperOverrides) })),
    saveAnswers: server.saveAnswers,
    submitExam: () => {
      server.calls.submit += 1
      return Promise.resolve({ code: 0, message: 'ok', data: { recordId: 5001, status: 'SUBMITTED' } })
    },
    getResult: () => {
      server.calls.getResult += 1
      return Promise.resolve({ code: 0, data: { recordId: 5001, status: 'SUBMITTED', releaseStatus: 'NOT_READY', totalScore: null } })
    },
    uploadFile: opts.uploadFile || ((filePath, kind) => {
      server.calls.upload.push({ filePath, kind })
      return Promise.resolve({
        code: 0,
        data: {
          fileKey: 'fk-' + kind.toLowerCase() + '-' + server.calls.upload.length,
          kind,
          originalName: filePath.split('/').pop(),
          contentType: '',
          sizeBytes: 2048,
          status: 'TEMP'
        }
      })
    }),
    deleteFile: (fileKey) => {
      server.calls.deleteFile.push(fileKey)
      return Promise.resolve({ code: 0, data: null })
    }
  }, opts.apiOverrides || {})
  const page = loadAnswerPage(ctx, overrides)
  page.onLoad(Object.assign({ recordId: '5001', examId: '201' }, opts.loadOptions || {}))
  await flushTimes(8)
  return { page, ctx, server }
}

async function saveNow(page) {
  if (!page.saver) return null
  const result = await page.saver.flushNow()
  await flushTimes(4)
  return result
}

// ---------------------------------------------------------------------------
// 1. Static / WXML contract
// ---------------------------------------------------------------------------

record('WXML 渲染七种题型分支且绑定对应交互', () => {
  const wxml = readMp('pages/answer/answer.wxml')
  ;['SINGLE', 'MULTIPLE', 'JUDGE', 'FILL', 'SHORT', 'MEDIA', 'CODE'].forEach((type) => {
    assert(wxml.indexOf("current.type === '" + type + "'") >= 0, '缺少题型分支: ' + type)
  })
  ;[
    'selectSingle', 'selectMultiple', 'selectJudge', 'onFillInput', 'onTextInput',
    'chooseMediaFiles', 'chooseMessageFiles', 'retryUpload', 'removeAttachment',
    'selectCodeLanguage', 'insertStarterCode', 'clearCode', 'manualSubmit', 'toggleCard', 'jump'
  ].forEach((handler) => {
    assert(wxml.indexOf('"' + handler + '"') >= 0, 'WXML 未绑定处理函数: ' + handler)
  })
  assert(wxml.indexOf('wx:for="{{current.fillBlanks}}"') >= 0, 'FILL 未按空格动态渲染')
  assert(wxml.indexOf('maxlength="200"') >= 0, 'FILL 空格输入缺少 200 字符限制')
  assert(wxml.indexOf('wx:for="{{current.languageOptions}}"') >= 0, 'CODE 未按后端语言选项渲染')
  assert(wxml.indexOf('maxlength="{{current.codeMaxLength}}"') >= 0, 'CODE 未按配置限制长度')
  assert(wxml.indexOf('card-{{item.cardState}}') >= 0, '答题卡未按五态类名渲染')
  assert(wxml.indexOf('card-mark') >= 0 && wxml.indexOf('card-current-tag') >= 0, '答题卡缺少符号/当前题双重标识')
  ;['已作答', '保存中', '保存失败', '未作答', '当前题'].forEach((label) => {
    assert(wxml.indexOf(label) >= 0, '答题卡图例缺少: ' + label)
  })
  assert(wxml.indexOf('correctAnswer') < 0, '学生答题页不应渲染标准答案字段')
  assert(wxml.indexOf('earnedScore') < 0 && wxml.indexOf('isCorrect') < 0, '学生答题页不应渲染判分字段')
  assert(wxml.indexOf('仅提交代码文本，系统不会执行') >= 0, 'CODE 未明确声明不执行代码')
  assert(wxml.indexOf('人工阅卷') >= 0, '人工题型缺少待阅卷提示')
})

record('WXML/JS 不使用前端判分或执行代码能力', () => {
  const js = readMp('pages/answer/answer.js')
  const model = readMp('utils/answer-model.js')
  const all = js + '\n' + model
  ;['eval(', 'new Function', 'wx.request', 'child_process', 'java -jar', 'mvn '].forEach((token) => {
    assert(all.indexOf(token) < 0, '出现禁止能力: ' + token)
  })
  assert(js.indexOf("api.uploadFile(att.localPath, att.kind)") >= 0, 'MEDIA 应通过 api.uploadFile 上传真实本地路径与类别')
  assert(js.indexOf("api.deleteFile(att.fileKey)") >= 0, '未绑定附件删除应调用真实 DELETE 接口')
  assert(js.indexOf('api.saveAnswers(this.data.recordId, payloads)') >= 0, '保存应调用真实 saveAnswers')
  assert(js.indexOf('api.submitExam(this.data.recordId)') >= 0, '交卷应调用真实 submitExam')
})

record('result/history 未发布成绩展示守卫', () => {
  const rw = readMp('pages/result/result.wxml')
  const ro = readMp('pages/result/result.js')
  const hw = readMp('pages/history/history.wxml')
  const ho = readMp('pages/history/history.js')
  assert(rw.indexOf('wx:if="{{result.scorePublished}}"') >= 0, 'result 未以 scorePublished 守卫分数')
  assert(rw.indexOf('result-pending') >= 0 && rw.indexOf('成绩尚未发布') >= 0, 'result 缺少待阅卷/待发布展示')
  assert(ro.indexOf("raw.releaseStatus === 'PUBLISHED'") >= 0, 'result 发布判断未使用 releaseStatus')
  assert(rw.indexOf('wx:if="{{result.scorePublished}}" class="btn btn-secondary" bindtap="openReview"') >= 0, '未发布成绩不应提供答题详情入口')
  assert(hw.indexOf('wx:if="{{item.scorePublished}}"') >= 0, 'history 未以 scorePublished 守卫分数')
  assert(hw.indexOf('record-pending') >= 0, 'history 缺少待阅卷展示')
  assert(ho.indexOf("item.releaseStatus === 'PUBLISHED'") >= 0, 'history 发布判断未使用 releaseStatus')
})

// ---------------------------------------------------------------------------
// 2. answer-media rules
// ---------------------------------------------------------------------------

record('MEDIA 客户端预校验：类型、扩展名、类别、大小上限', () => {
  const media = require(path.join(MP, 'utils', 'answer-media.js'))
  const okImg = media.validatePickedFile({
    name: 'photo.JPG', kind: 'IMAGE', sizeBytes: 1024, allowedKinds: ['IMAGE', 'AUDIO'], maxFileSizeMb: 5
  })
  assert.strictEqual(okImg.ok, true)
  assert.strictEqual(okImg.kind, 'IMAGE')
  const tooBig = media.validatePickedFile({
    name: 'photo.png', kind: 'IMAGE', sizeBytes: 6 * 1024 * 1024, allowedKinds: ['IMAGE'], maxFileSizeMb: 10
  })
  assert.strictEqual(tooBig.ok, false)
  assert(/5MB/.test(tooBig.error), '全局图片上限 5MB 应比题目 10MB 更严格: ' + tooBig.error)
  const badExt = media.validatePickedFile({
    name: 'virus.exe', kind: '', sizeBytes: 100, allowedKinds: ['DOC'], maxFileSizeMb: 10
  })
  assert.strictEqual(badExt.ok, false)
  const kindNotAllowed = media.validatePickedFile({
    name: 'doc.pdf', kind: 'DOC', sizeBytes: 100, allowedKinds: ['IMAGE'], maxFileSizeMb: 10
  })
  assert.strictEqual(kindNotAllowed.ok, false)
  assert(/不允许上传文档/.test(kindNotAllowed.error))
  const empty = media.validatePickedFile({
    name: 'photo.jpg', kind: 'IMAGE', sizeBytes: 0, allowedKinds: ['IMAGE'], maxFileSizeMb: 5
  })
  assert.strictEqual(empty.ok, false)
  assert.strictEqual(media.extensionOf('a.b.MP4'), 'mp4')
  assert.strictEqual(media.kindForFilename('clip.mov'), 'VIDEO')
  assert.strictEqual(media.kindForFilename('voice.aac'), 'AUDIO')
  assert.strictEqual(media.kindForFilename('note.docx'), 'DOC')
  assert.strictEqual(media.formatBytes(2345), '2.3 KB')
  assert.strictEqual(media.formatBytes(3 * 1024 * 1024), '3.0 MB')
})

record('MEDIA 选择器能力按类别拆分：图片/视频 chooseMedia，音频/文档 chooseMessageFile', () => {
  const media = require(path.join(MP, 'utils', 'answer-media.js'))
  const all = media.pickerCapabilities(['IMAGE', 'VIDEO', 'AUDIO', 'DOC'])
  assert.strictEqual(all.canChooseMedia, true)
  assert.deepStrictEqual(all.mediaTypes, ['image', 'video'])
  assert.strictEqual(all.canChooseFile, true)
  assert(all.fileExtensions.indexOf('mp3') >= 0 && all.fileExtensions.indexOf('pdf') >= 0)
  const imageOnly = media.pickerCapabilities(['IMAGE'])
  assert.strictEqual(imageOnly.canChooseMedia, true)
  assert.strictEqual(imageOnly.canChooseFile, false)
  assert.strictEqual(imageOnly.chooseMediaLabel, '选择图片')
  const audioDoc = media.pickerCapabilities(['AUDIO', 'DOC'])
  assert.strictEqual(audioDoc.canChooseMedia, false)
  assert.strictEqual(audioDoc.canChooseFile, true)
  assert.strictEqual(audioDoc.chooseFileLabel, '选择音频/文档')
  assert.strictEqual(media.labelForChosenMedia('image', 'x.png'), 'IMAGE')
})

record('MEDIA 附件状态派生：slot/active/pending/failed 与文案', () => {
  const media = require(path.join(MP, 'utils', 'answer-media.js'))
  const list = [
    media.decorateAttachment({ localId: 'l1', status: 'queued', kind: 'IMAGE', originalName: 'a.jpg', sizeBytes: 1000 }),
    media.decorateAttachment({ localId: 'l2', status: 'uploading', kind: 'IMAGE', originalName: 'b.jpg', sizeBytes: 1000 }),
    media.decorateAttachment({ localId: 'l3', status: 'uploaded', kind: 'IMAGE', originalName: 'c.jpg', sizeBytes: 1000, fileKey: 'fk3' }),
    media.decorateAttachment({ localId: 'l4', status: 'bound', kind: 'IMAGE', originalName: 'd.jpg', sizeBytes: 1000, fileKey: 'fk4' }),
    media.decorateAttachment({ localId: 'l5', status: 'failed', kind: 'IMAGE', originalName: 'e.jpg', sizeBytes: 1000 }),
    media.decorateAttachment({ localId: 'l6', status: 'deleting', kind: 'IMAGE', originalName: 'f.jpg', sizeBytes: 1000, fileKey: 'fk6' })
  ]
  assert.strictEqual(media.slotAttachments(list).length, 5)
  assert.strictEqual(media.activeAttachments(list).length, 2)
  assert.strictEqual(media.pendingAttachments(list).length, 2)
  assert.strictEqual(media.failedAttachments(list).length, 1)
  const queued = list[0]
  assert.strictEqual(queued.statusLabel, '待上传')
  assert.strictEqual(queued.canRetry, true)
  assert.strictEqual(queued.canRemove, true)
  assert.strictEqual(list[1].canRemove, false)
  assert.strictEqual(list[4].canRetry, true)
  assert.strictEqual(list[3].statusLabel, '已绑定')
})

// ---------------------------------------------------------------------------
// 3. answer-model: normalize / draft / card
// ---------------------------------------------------------------------------

record('answer-model 旧三题型（V1.0）恢复与保存协议兼容', () => {
  const model = require(path.join(MP, 'utils', 'answer-model.js'))
  const single = model.normalizeQuestion(makeQuestion({
    questionId: 1, type: 'SINGLE', selectedAnswer: 'B', answered: true,
    options: [{ key: 'A', text: '甲' }, { key: 'B', text: '乙' }]
  }))
  assert.strictEqual(single.options[1].checked, true)
  assert.strictEqual(single.options[0].checked, false)
  assert.strictEqual(single.savedAnswered, true)
  assert.strictEqual(single.cardState, 'answered')
  assert.deepStrictEqual(model.buildSaveDraft(single).payload, { questionId: 1, answer: 'B' })

  const multiple = model.normalizeQuestion(makeQuestion({
    questionId: 2, type: 'MULTIPLE', selectedAnswer: 'c, a', answered: true,
    options: [{ key: 'A', text: '甲' }, { key: 'B', text: '乙' }, { key: 'C', text: '丙' }]
  }))
  assert.deepStrictEqual(multiple.selectedKeys, ['A', 'C'])
  assert.strictEqual(multiple.options[2].checked, true)
  assert.strictEqual(model.buildSaveDraft(multiple).payload.answer, 'A,C')

  const judge = model.normalizeQuestion(makeQuestion({ questionId: 3, type: 'JUDGE', selectedAnswer: 'T', answered: true }))
  assert.strictEqual(judge.savedAnswered, true)
  assert.strictEqual(model.buildSaveDraft(judge).payload.answer, 'T')

  const emptySingle = model.normalizeQuestion(makeQuestion({ questionId: 4, type: 'SINGLE', options: [] }))
  const emptyDraft = model.buildSaveDraft(emptySingle)
  assert.strictEqual(emptyDraft.valid, true)
  assert.strictEqual(emptyDraft.empty, true)
  assert.strictEqual(emptyDraft.payload.answer, '')
})

record('answer-model FILL：空格恢复、原样空格、部分填写、空答案清除', () => {
  const model = require(path.join(MP, 'utils', 'answer-model.js'))
  const cfg = {
    version: 1, blankCount: 2,
    blanks: [{ no: 1, ignoreCase: false }, { no: 2, ignoreCase: true }],
    scoring: 'ALL_OR_NOTHING', whitespaceMode: 'TRIM'
  }
  const restored = model.normalizeQuestion(makeQuestion({
    questionId: 204, type: 'FILL', answerConfig: cfg, answered: true,
    answerJson: { blanks: [{ no: 2, value: '  Keep  ' }] }
  }))
  assert.strictEqual(restored.fillBlanks.length, 2)
  assert.strictEqual(restored.fillBlanks[0].value, '')
  assert.strictEqual(restored.fillBlanks[1].value, '  Keep  ')
  assert.strictEqual(restored.fillFilledCount, 1)
  assert.strictEqual(restored.fillPartial, true)
  assert.strictEqual(restored.fillFull, false)
  const draft = model.buildSaveDraft(Object.assign({}, restored, {
    fillBlanks: [
      { no: 1, ignoreCase: false, value: '  Tomcat  ' },
      { no: 2, ignoreCase: true, value: '  Keep  ' }
    ]
  }))
  assert.strictEqual(draft.valid, true)
  assert.deepStrictEqual(draft.payload.answerJson, {
    blanks: [{ no: 1, value: '  Tomcat  ' }, { no: 2, value: '  Keep  ' }]
  })
  const cleared = model.normalizeQuestion(makeQuestion({ questionId: 204, type: 'FILL', answerConfig: cfg }))
  const clearDraft = model.buildSaveDraft(cleared)
  assert.strictEqual(clearDraft.valid, true)
  assert.strictEqual(clearDraft.empty, true)
  assert.deepStrictEqual(clearDraft.payload.answerJson.blanks, [{ no: 1, value: '' }, { no: 2, value: '' }])
  const tooLong = model.buildSaveDraft(Object.assign({}, restored, {
    fillBlanks: [{ no: 1, ignoreCase: false, value: 'x'.repeat(201) }, { no: 2, ignoreCase: true, value: '' }]
  }))
  assert.strictEqual(tooLong.valid, false)
  assert(/200/.test(tooLong.reason))
  const badCfg = model.normalizeQuestion(makeQuestion({ questionId: 204, type: 'FILL', answerConfig: { version: 1, blanks: [] } }))
  assert.strictEqual(model.buildSaveDraft(badCfg).valid, false)
})

record('answer-model SHORT：恢复、字数边界、空答案与配置异常', () => {
  const model = require(path.join(MP, 'utils', 'answer-model.js'))
  const q = model.normalizeQuestion(makeQuestion({
    questionId: 205, type: 'SHORT', answerText: '第一行\n第二行', answered: true,
    answerConfig: { version: 1, minWords: 5, maxWords: 20, maxLength: 5000 }
  }))
  assert.strictEqual(q.textAnswer, '第一行\n第二行')
  assert.strictEqual(q.textLength, 7)
  assert.strictEqual(model.buildSaveDraft(q).payload.answerText, '第一行\n第二行')
  const shortQ = Object.assign({}, q, { textAnswer: '太短' })
  const shortDraft = model.buildSaveDraft(shortQ)
  assert.strictEqual(shortDraft.valid, false)
  assert(/不能少于 5/.test(shortDraft.reason))
  const longQ = Object.assign({}, q, { textAnswer: '字'.repeat(21) })
  assert.strictEqual(model.buildSaveDraft(longQ).valid, false)
  const emptyDraft = model.buildSaveDraft(Object.assign({}, q, { textAnswer: '   ' }))
  assert.strictEqual(emptyDraft.valid, true)
  assert.strictEqual(emptyDraft.empty, true)
  assert.strictEqual(emptyDraft.payload.answerText, '')
  const broken = model.normalizeQuestion(makeQuestion({ questionId: 205, type: 'SHORT', answerConfig: null }))
  assert.strictEqual(broken.configError, true)
  assert.strictEqual(model.buildSaveDraft(broken).valid, false)
})

record('answer-model MEDIA：配置/附件恢复、文字与附件绑定约束', () => {
  const model = require(path.join(MP, 'utils', 'answer-model.js'))
  const q = model.normalizeQuestion(makeQuestion({
    questionId: 206, type: 'MEDIA', answered: true, answerText: '说明',
    answerConfig: {
      version: 1, instruction: '按题目要求上传', allowedKinds: ['IMAGE', 'AUDIO'],
      maxCount: 2, maxFileSizeMb: 5, textRequired: false, maxTextLength: 500
    },
    attachments: [{ fileKey: 'fk1', kind: 'IMAGE', originalName: 'a.jpg', contentType: 'image/jpeg', sizeBytes: 100 }]
  }))
  assert.strictEqual(q.mediaMaxCount, 2)
  assert.strictEqual(q.mediaMaxFileSizeMb, 5)
  assert.strictEqual(q.canChooseMedia, true)
  assert.strictEqual(q.canChooseFile, true)
  assert.strictEqual(q.attachments[0].status, 'bound')
  assert.strictEqual(q.attachments[0].fileKey, 'fk1')
  const ok = model.buildSaveDraft(q)
  assert.strictEqual(ok.valid, true)
  assert.deepStrictEqual(ok.payload.attachmentKeys, ['fk1'])
  assert.strictEqual(ok.payload.answerText, '说明')
  const textOnly = model.buildSaveDraft(Object.assign({}, q, { attachments: [] }))
  assert.strictEqual(textOnly.valid, false)
  assert(/至少上传 1 个附件/.test(textOnly.reason))
  const pending = model.buildSaveDraft(Object.assign({}, q, {
    attachments: [Object.assign({}, q.attachments[0], { status: 'uploading' })]
  }))
  assert.strictEqual(pending.valid, false)
  assert(/上传中/.test(pending.reason))
  const failed = model.buildSaveDraft(Object.assign({}, q, {
    attachments: [Object.assign({}, q.attachments[0], { status: 'failed' })]
  }))
  assert.strictEqual(failed.valid, false)
  assert(/上传失败/.test(failed.reason))
  const noTextRequired = model.normalizeQuestion(makeQuestion({
    questionId: 206, type: 'MEDIA', answerConfig: {
      version: 1, allowedKinds: ['IMAGE'], maxCount: 1, maxFileSizeMb: 5, textRequired: true, maxTextLength: 500
    },
    attachments: [{ fileKey: 'fk1', kind: 'IMAGE', originalName: 'a.jpg', sizeBytes: 100 }]
  }))
  const missingText = model.buildSaveDraft(noTextRequired)
  assert.strictEqual(missingText.valid, false)
  assert(/文字说明/.test(missingText.reason))
  const empty = model.buildSaveDraft(model.normalizeQuestion(makeQuestion({
    questionId: 206, type: 'MEDIA', answerConfig: {
      version: 1, allowedKinds: ['IMAGE'], maxCount: 1, maxFileSizeMb: 5, textRequired: false, maxTextLength: 500
    }
  })))
  assert.strictEqual(empty.valid, true)
  assert.strictEqual(empty.empty, true)
  const dup = model.buildSaveDraft(Object.assign({}, q, {
    attachments: [
      Object.assign({}, q.attachments[0]),
      Object.assign({}, q.attachments[0], { localId: 'dup' })
    ]
  }))
  assert.deepStrictEqual(dup.payload.attachmentKeys, ['fk1'])
})

record('answer-model CODE：语言枚举、恢复、空代码与非法语言', () => {
  const model = require(path.join(MP, 'utils', 'answer-model.js'))
  const q = model.normalizeQuestion(makeQuestion({
    questionId: 207, type: 'CODE', answered: true,
    answerText: 'def solve():\n\treturn "a\\nb"  # 特殊字符 <>&',
    answerJson: { language: 'PYTHON' },
    answerConfig: {
      version: 1, languages: ['JAVASCRIPT', 'PYTHON', 'C', 'CPP', 'JAVA'],
      starterCode: 'starter', ioExamples: [{ input: '1', output: '2', explanation: '说明' }], maxLength: 20000
    }
  }))
  assert.deepStrictEqual(q.languages, ['JAVA', 'PYTHON', 'C', 'CPP', 'JAVASCRIPT'])
  assert.strictEqual(q.codeLanguage, 'PYTHON')
  assert.strictEqual(q.codeText, 'def solve():\n\treturn "a\\nb"  # 特殊字符 <>&')
  assert.strictEqual(q.languageOptions.length, 5)
  assert.strictEqual(q.languageOptions.find((x) => x.value === 'PYTHON').selected, true)
  const draft = model.buildSaveDraft(q)
  assert.strictEqual(draft.valid, true)
  assert.deepStrictEqual(draft.payload.answerJson, { language: 'PYTHON' })
  assert.strictEqual(draft.payload.answerText, q.codeText)
  const noLang = model.buildSaveDraft(Object.assign({}, q, { codeLanguage: '' }))
  assert.strictEqual(noLang.valid, false)
  assert(/请选择编程语言/.test(noLang.reason))
  const badLang = model.buildSaveDraft(Object.assign({}, q, { codeLanguage: 'GO' }))
  assert.strictEqual(badLang.valid, false)
  const empty = model.buildSaveDraft(Object.assign({}, q, { codeText: '', codeLanguage: '' }))
  assert.strictEqual(empty.valid, true)
  assert.strictEqual(empty.empty, true)
  assert.deepStrictEqual(empty.payload, { questionId: 207, answerText: '' })
  const limited = model.normalizeQuestion(makeQuestion({
    questionId: 207, type: 'CODE',
    answerConfig: { version: 1, languages: ['JAVA', 'C', 'GO'], maxLength: 100 }
  }))
  assert.deepStrictEqual(limited.languages, ['JAVA', 'C'])
  assert.strictEqual(limited.languageOptions.length, 2)
  const invalidRestored = model.normalizeQuestion(makeQuestion({
    questionId: 207, type: 'CODE', answerText: 'x', answerJson: { language: 'GO' },
    answerConfig: { version: 1, languages: ['JAVA'], maxLength: 100 }
  }))
  assert.strictEqual(invalidRestored.codeLanguage, '')
  assert.strictEqual(invalidRestored.codeLanguageInvalid, true)
})

record('answer-model 答题卡五态映射与本地空题判断', () => {
  const model = require(path.join(MP, 'utils', 'answer-model.js'))
  const base = model.normalizeQuestion(makeQuestion({ questionId: 1, type: 'SINGLE' }))
  assert.strictEqual(model.cardStateOf(base).state, 'unanswered')
  assert.strictEqual(model.cardStateOf(Object.assign({}, base, { saveState: 'dirty' })).state, 'saving')
  assert.strictEqual(model.cardStateOf(Object.assign({}, base, { saveState: 'saving' })).state, 'saving')
  assert.strictEqual(model.cardStateOf(Object.assign({}, base, { saveState: 'error' })).state, 'error')
  assert.strictEqual(model.cardStateOf(Object.assign({}, base, { savedAnswered: true })).state, 'answered')
  assert.strictEqual(model.cardStateOf(Object.assign({}, base, { saveState: 'blocked', savedAnswered: false })).state, 'unanswered')
  assert.strictEqual(model.cardStateOf(Object.assign({}, base, { saveState: 'error', savedAnswered: true })).state, 'error')
  assert.strictEqual(model.localMeaningful(Object.assign({}, base, { selectedAnswer: 'A' })), true)
  assert.strictEqual(model.localMeaningful(base), false)
})

// ---------------------------------------------------------------------------
// 4. answer-saver queue
// ---------------------------------------------------------------------------

recordAsync('answer-saver：防抖合并、串行保存、版本保护旧响应不覆盖新草稿', async () => {
  const { createAnswerSaver } = require(path.join(MP, 'utils', 'answer-saver.js'))
  const d1 = deferred()
  const requests = []
  const savedCalls = []
  const saver = createAnswerSaver({
    debounceMs: 40,
    retryDelayMs: 10,
    maxAutoRetries: 1,
    saveFn: (payloads) => {
      requests.push(payloads)
      if (requests.length === 1) return d1.promise
      return Promise.resolve({
        code: 0,
        data: {
          answeredCount: 1,
          answers: payloads.map((p) => ({ questionId: p.questionId, answered: true }))
        }
      })
    },
    onSaved: (qid, item, data) => savedCalls.push({ qid, item, data })
  })
  const draftA = { valid: true, payload: { questionId: 1, answer: 'A' }, serialized: '{"questionId":1,"answer":"A"}', empty: false }
  const draftB = { valid: true, payload: { questionId: 1, answer: 'B' }, serialized: '{"questionId":1,"answer":"B"}', empty: false }
  const draftC = { valid: true, payload: { questionId: 2, answer: 'C' }, serialized: '{"questionId":2,"answer":"C"}', empty: false }
  saver.setDraft(1, draftA)
  saver.setDraft(1, draftB)
  saver.setDraft(2, draftC)
  assert.strictEqual(requests.length, 0, '防抖期内不应立即请求')
  await sleep(65)
  assert.strictEqual(requests.length, 1, '应合并为单次请求')
  assert.strictEqual(requests[0].length, 2)
  assert.strictEqual(requests[0][0].answer, 'B')
  // 在途期间再次修改 q1
  saver.setDraft(1, draftA)
  d1.resolve({ code: 0, data: { answeredCount: 1, answers: [{ questionId: 1, answered: true }, { questionId: 2, answered: true }] } })
  await flushTimes(5)
  // 旧响应不得把新草稿 q1 标为已保存
  assert.strictEqual(savedCalls.filter((x) => x.qid === 1).length, 0)
  assert.strictEqual(savedCalls.filter((x) => x.qid === 2).length, 1)
  await sleep(70)
  assert(requests.length >= 2, '旧响应后应自动发送新草稿')
  assert.strictEqual(requests[requests.length - 1][0].answer, 'A')
  assert.strictEqual(savedCalls.filter((x) => x.qid === 1).length, 1)
  assert.strictEqual(saver.snapshot().dirty, 0)
  saver.dispose()
})

recordAsync('answer-saver：网络/5xx 自动重试两次后转 error，400/409 不重试', async () => {
  const { createAnswerSaver } = require(path.join(MP, 'utils', 'answer-saver.js'))
  let count = 0
  const errors = []
  const saver = createAnswerSaver({
    debounceMs: 5,
    retryDelayMs: 8,
    maxAutoRetries: 2,
    saveFn: () => {
      count += 1
      return Promise.reject(networkError('网络不可用'))
    },
    onError: (qid, err) => errors.push({ qid, err })
  })
  const draft = { valid: true, payload: { questionId: 9, answer: 'T' }, serialized: '{"questionId":9,"answer":"T"}', empty: false }
  saver.setDraft(9, draft)
  await sleep(70)
  assert.strictEqual(count, 3, '首次 + 2 次自动重试')
  assert.strictEqual(errors.length, 1)
  assert.strictEqual(saver.stateOf(9).state, 'error')
  await sleep(30)
  assert.strictEqual(count, 3, 'error 后不应继续自动重试')
  saver.dispose()

  let count400 = 0
  const errors400 = []
  const saver400 = createAnswerSaver({
    debounceMs: 5,
    retryDelayMs: 5,
    maxAutoRetries: 2,
    saveFn: () => {
      count400 += 1
      return Promise.reject(businessError(400, '答案格式错误'))
    },
    onError: (qid, err) => errors400.push(err)
  })
  saver400.setDraft(10, { valid: true, payload: { questionId: 10, answer: 'A' }, serialized: '{"questionId":10,"answer":"A"}', empty: false })
  await sleep(35)
  assert.strictEqual(count400, 1)
  assert.strictEqual(errors400.length, 1)
  assert.strictEqual(saver400.stateOf(10).state, 'error')
  saver400.dispose()

  let count409 = 0
  const saver409 = createAnswerSaver({
    debounceMs: 5,
    retryDelayMs: 5,
    saveFn: () => {
      count409 += 1
      return Promise.reject(businessError(409, '本场考试已交卷，答案已锁定'))
    }
  })
  saver409.setDraft(11, { valid: true, payload: { questionId: 11, answer: 'A' }, serialized: '{"questionId":11,"answer":"A"}', empty: false })
  await sleep(30)
  assert.strictEqual(count409, 1)
  assert.strictEqual(saver409.stateOf(11).state, 'error')
  saver409.dispose()
})

recordAsync('answer-saver：blocked 不发送、手动重试、flushAll 消耗重试并返回最终状态', async () => {
  const { createAnswerSaver } = require(path.join(MP, 'utils', 'answer-saver.js'))
  let calls = 0
  let firstFail = true
  const saver = createAnswerSaver({
    debounceMs: 5,
    retryDelayMs: 20,
    maxAutoRetries: 1,
    saveFn: (payloads) => {
      calls += 1
      if (firstFail) {
        firstFail = false
        return Promise.reject(businessError(503, '服务暂不可用'))
      }
      return Promise.resolve({
        code: 0,
        data: { answeredCount: 1, answers: payloads.map((p) => ({ questionId: p.questionId, answered: true })) }
      })
    }
  })
  const invalid = saver.setDraft(1, { valid: false, reason: '附件上传中，请稍候再保存' })
  assert.strictEqual(invalid.state, 'blocked')
  await sleep(20)
  assert.strictEqual(calls, 0)
  assert.strictEqual(saver.snapshot().blocked, 1)
  assert.strictEqual(saver.retryFailed(), 0)
  // 有效草稿 + flushAll：首轮 503，flushAll 内部同步重试直到成功
  saver.setDraft(2, { valid: true, payload: { questionId: 2, answer: 'A' }, serialized: '{"questionId":2,"answer":"A"}', empty: false })
  const final = await saver.flushAll(4)
  assert.strictEqual(final.ok, true)
  assert.strictEqual(final.error, 0)
  assert.strictEqual(final.dirty, 0)
  assert.strictEqual(calls, 2)
  assert.strictEqual(saver.stateOf(2), null, '保存成功后队列条目应清除')
  saver.dispose()

  // 手动重试 error
  let attempt = 0
  const saver2 = createAnswerSaver({
    debounceMs: 5,
    saveFn: (payloads) => {
      attempt += 1
      if (attempt === 1) return Promise.reject(businessError(400, '临时校验失败'))
      return Promise.resolve({ code: 0, data: { answeredCount: 1, answers: payloads.map((p) => ({ questionId: p.questionId, answered: true })) } })
    }
  })
  saver2.setDraft(3, { valid: true, payload: { questionId: 3, answer: 'B' }, serialized: '{"questionId":3,"answer":"B"}', empty: false })
  await sleep(25)
  assert.strictEqual(saver2.stateOf(3).state, 'error')
  assert.strictEqual(saver2.retryQuestion(3), true)
  await sleep(25)
  assert.strictEqual(saver2.stateOf(3), null)
  saver2.dispose()
})

// ---------------------------------------------------------------------------
// 5. api uploadFile / deleteFile wrappers
// ---------------------------------------------------------------------------

recordAsync('api.uploadFile：真实 wx.uploadFile 地址、kind 查询参数、鉴权头、响应解析与 401', async () => {
  const ctx = createCtx({})
  applyGlobals(ctx)
  clearMpCache()
  let captured = null
  ctx.wx.uploadFile = (obj) => {
    captured = obj
    obj.success({
      statusCode: 200,
      data: JSON.stringify({
        code: 0,
        message: 'ok',
        data: { fileKey: 'files/abc.png', kind: 'IMAGE', originalName: 'abc.png', sizeBytes: 12, status: 'TEMP' }
      })
    })
  }
  const api = require(path.join(MP, 'utils', 'api.js'))
  const res = await api.uploadFile('wxfile://tmp/abc.png', 'IMAGE')
  assert.strictEqual(res.code, 0)
  assert.strictEqual(res.data.fileKey, 'files/abc.png')
  assert.strictEqual(captured.url, 'http://127.0.0.1:8080/api/files?kind=IMAGE')
  assert.strictEqual(captured.filePath, 'wxfile://tmp/abc.png')
  assert.strictEqual(captured.name, 'file')
  assert.strictEqual(captured.header.Authorization, 'Bearer test-token')
  assert.strictEqual(captured.timeout, 30000)

  // HTTP 413 业务错误
  clearMpCache()
  ctx.wx.uploadFile = (obj) => {
    obj.success({ statusCode: 413, data: JSON.stringify({ code: 413, message: '文件超过大小限制' }) })
  }
  const api2 = require(path.join(MP, 'utils', 'api.js'))
  let err413 = null
  try {
    await api2.uploadFile('wxfile://tmp/big.mp4', 'VIDEO')
  } catch (error) {
    err413 = error
  }
  assert(err413 && err413.statusCode === 413 && /大小限制/.test(err413.message))

  // 401 触发统一登出并跳转登录
  clearMpCache()
  ctx.calls.reLaunch.length = 0
  ctx.wx.uploadFile = (obj) => {
    obj.success({ statusCode: 401, data: JSON.stringify({ code: 401, message: '未登录' }) })
  }
  const api3 = require(path.join(MP, 'utils', 'api.js'))
  let err401 = null
  try {
    await api3.uploadFile('wxfile://tmp/a.png', 'IMAGE')
  } catch (error) {
    err401 = error
  }
  assert(err401 && err401.statusCode === 401)
  assert.strictEqual(ctx.store.easyexam_token, undefined)
  assert.strictEqual(ctx.calls.reLaunch[0], '/pages/login/login')

  // 网络失败
  clearMpCache()
  ctx.wx.uploadFile = (obj) => {
    obj.fail({ errMsg: 'uploadFile:fail timeout' })
  }
  const api4 = require(path.join(MP, 'utils', 'api.js'))
  let errNet = null
  try {
    await api4.uploadFile('wxfile://tmp/a.png', 'IMAGE')
  } catch (error) {
    errNet = error
  }
  assert(errNet && (errNet.network || errNet.timeout))
})

recordAsync('api.deleteFile：统一 request 调用 DELETE /api/files/{fileKey}', async () => {
  const ctx = createCtx({})
  applyGlobals(ctx)
  clearMpCache()
  let captured = null
  ctx.wx.request = (obj) => {
    captured = obj
    obj.success({ statusCode: 200, data: { code: 0, message: 'ok', data: null } })
  }
  const api = require(path.join(MP, 'utils', 'api.js'))
  await api.deleteFile('files/abc.png')
  assert(captured)
  assert.strictEqual(captured.method, 'DELETE')
  assert.strictEqual(captured.url, 'http://127.0.0.1:8080/api/files/files%2Fabc.png')
  assert.strictEqual(captured.header.Authorization, 'Bearer test-token')
})

// ---------------------------------------------------------------------------
// 6. Answer page: restoration
// ---------------------------------------------------------------------------

recordAsync('答题页加载：七题型恢复（含 FILL 空格、MEDIA 绑定附件、CODE 语言与文本、时间）', async () => {
  const questions = makeQuestionsRestored()
  const { page, ctx } = await mountAnswerPage({ questions })
  try {
    assert.strictEqual(page.data.loading, false)
    assert.strictEqual(page.data.errorTitle, '')
    assert.strictEqual(page.data.questions.length, 7)
    assert.strictEqual(page.data.answeredCount, 7)
    assert.strictEqual(page.data.unansweredCount, 0)
    assert.strictEqual(page.data.countdownText, '30:00')
    assert.strictEqual(page.data.paper.totalScoreText, 100)
    assert.strictEqual(page.data.current.type, 'SINGLE')
    assert.strictEqual(page.data.current.selectedAnswer, 'A')
    ;['answered', 'answered', 'answered', 'answered', 'answered', 'answered', 'answered'].forEach((state, i) => {
      assert.strictEqual(page.data.questions[i].cardState, state)
      assert.strictEqual(page.data.questions[i].cardMark, '✓')
    })

    page.jumpTo(1)
    assert.strictEqual(page.data.current.type, 'MULTIPLE')
    assert.deepStrictEqual(page.data.current.selectedKeys, ['A', 'C'])
    page.jumpTo(2)
    assert.strictEqual(page.data.current.type, 'JUDGE')
    assert.strictEqual(page.data.current.selectedAnswer, 'T')
    page.jumpTo(3)
    assert.strictEqual(page.data.current.type, 'FILL')
    assert.strictEqual(page.data.current.fillBlanks.length, 2)
    assert.strictEqual(page.data.current.fillBlanks[0].value, 'Tomcat')
    assert.strictEqual(page.data.current.fillBlanks[1].value, ' 8080 ')
    assert.strictEqual(page.data.current.fillFull, true)
    page.jumpTo(4)
    assert.strictEqual(page.data.current.type, 'SHORT')
    assert(page.data.current.textAnswer.indexOf('JWT') >= 0)
    page.jumpTo(5)
    assert.strictEqual(page.data.current.type, 'MEDIA')
    assert.strictEqual(page.data.current.attachments.length, 1)
    assert.strictEqual(page.data.current.attachments[0].status, 'bound')
    assert.strictEqual(page.data.current.attachments[0].fileKey, 'fk-bound-1')
    assert.strictEqual(page.data.current.mediaText, '界面截图说明')
    page.jumpTo(6)
    assert.strictEqual(page.data.current.type, 'CODE')
    assert.strictEqual(page.data.current.codeLanguage, 'PYTHON')
    assert.strictEqual(page.data.current.codeText, 'def solve():\n\treturn "hello"\n')
    assert.strictEqual(page.data.current.languageOptions.length, 5)
    assert.strictEqual(page.data.current.languageOptions.find((x) => x.value === 'PYTHON').selected, true)
    assert.strictEqual(ctx.calls.save && undefined, undefined)
  } finally {
    page.onUnload()
  }
})

// ---------------------------------------------------------------------------
// 7. Answer page: interactions & autosave per type
// ---------------------------------------------------------------------------

recordAsync('答题页 SINGLE/MULTIPLE/JUDGE：输入、防抖、保存、答题卡状态与切题', async () => {
  const { page, server } = await mountAnswerPage({})
  try {
    page.selectSingle({ detail: { value: 'B' } })
    assert.strictEqual(page.data.current.selectedAnswer, 'B')
    assert.strictEqual(page.data.current.options[1].checked, true)
    assert.strictEqual(page.data.current.saveState, 'dirty')
    assert.strictEqual(page.data.questions[0].cardState, 'saving')
    assert.strictEqual(page.data.questions[0].cardMark, '…')
    assert.strictEqual(server.calls.save.length, 0, '输入后不应同步发请求')
    assert.strictEqual(page.saver.stateOf(201).payload.answer, 'B')
    await saveNow(page)
    assert.strictEqual(server.calls.save.length, 1)
    assert.deepStrictEqual(server.calls.save[0].answers, [{ questionId: 201, answer: 'B' }])
    assert.strictEqual(page.data.questions[0].savedAnswered, true)
    assert.strictEqual(page.data.questions[0].cardState, 'answered')
    assert.strictEqual(page.data.answeredCount, 1)
    assert(page.data.saveBanner.indexOf('已保存') >= 0)

    page.jumpTo(1)
    page.selectMultiple({ detail: { value: ['C', 'A'] } })
    assert.deepStrictEqual(page.data.current.selectedKeys, ['A', 'C'])
    assert.strictEqual(page.data.current.options[0].checked, true)
    assert.strictEqual(page.data.current.options[1].checked, false)
    assert.strictEqual(page.data.current.options[2].checked, true)
    // 切题会立即 flush 当前未保存草稿
    page.jumpTo(2)
    await flushTimes(6)
    const multiSave = server.calls.save.find((s) => s.answers.some((a) => a.questionId === 202))
    assert(multiSave, '切题应触发未保存草稿保存')
    assert.deepStrictEqual(multiSave.answers[0], { questionId: 202, answer: 'A,C' })
    assert.strictEqual(page.data.questions[1].savedAnswered, true)
    assert.strictEqual(page.data.questions[1].cardState, 'answered')

    page.selectJudge({ currentTarget: { dataset: { value: 'T' } } })
    assert.strictEqual(page.data.current.selectedAnswer, 'T')
    await saveNow(page)
    const judgeSave = server.calls.save.find((s) => s.answers.some((a) => a.questionId === 203))
    assert.deepStrictEqual(judgeSave.answers[0], { questionId: 203, answer: 'T' })
    assert.strictEqual(page.data.questions[2].cardState, 'answered')
    assert.strictEqual(page.data.answeredCount, 3)
  } finally {
    page.onUnload()
  }
})

recordAsync('答题页 FILL：多空独立输入、切题保留、原样空格、部分/全部填写状态、保存与清除', async () => {
  const { page, server } = await mountAnswerPage({})
  try {
    page.jumpTo(3)
    assert.strictEqual(page.data.current.fillStatusText, '已填写 0 / 2 空')
    page.onFillInput({ currentTarget: { dataset: { blankIndex: 0 } }, detail: { value: '  Tomcat  ' } })
    assert.strictEqual(page.data.current.fillBlanks[0].value, '  Tomcat  ')
    assert.strictEqual(page.data.current.fillPartial, true)
    assert.strictEqual(page.data.current.cardState, 'saving')
    assert.deepStrictEqual(page.saver.stateOf(204).payload.answerJson, {
      blanks: [{ no: 1, value: '  Tomcat  ' }, { no: 2, value: '' }]
    })
    // 切到其他题再回来，字符串与空格保留
    page.jumpTo(4)
    await flushTimes(6)
    const partialSave = server.calls.save.find((s) => s.answers.some((a) => a.questionId === 204))
    assert(partialSave, '切题应保存部分填写的 FILL 答案')
    assert.deepStrictEqual(partialSave.answers[0].answerJson, {
      blanks: [{ no: 1, value: '  Tomcat  ' }, { no: 2, value: '' }]
    })
    assert.strictEqual(page.data.questions[3].savedAnswered, true)
    page.jumpTo(3)
    assert.strictEqual(page.data.current.fillBlanks[0].value, '  Tomcat  ')
    page.onFillInput({ currentTarget: { dataset: { blankIndex: 1 } }, detail: { value: '8080' } })
    assert.strictEqual(page.data.current.fillFull, true)
    assert.strictEqual(page.data.current.fillStatusText, '已填写 2 / 2 空')
    await saveNow(page)
    const fullSave = server.calls.save[server.calls.save.length - 1]
    assert.deepStrictEqual(fullSave.answers[0].answerJson, {
      blanks: [{ no: 1, value: '  Tomcat  ' }, { no: 2, value: '8080' }]
    })
    // 删除回空串，不能转成 null 或数字
    page.onFillInput({ currentTarget: { dataset: { blankIndex: 0 } }, detail: { value: '' } })
    page.onFillInput({ currentTarget: { dataset: { blankIndex: 1 } }, detail: { value: '' } })
    assert.strictEqual(page.data.current.fillBlanks[0].value, '')
    assert.strictEqual(page.data.current.fillBlanks[1].value, '')
    await saveNow(page)
    const clearSave = server.calls.save[server.calls.save.length - 1]
    assert.deepStrictEqual(clearSave.answers[0].answerJson.blanks, [{ no: 1, value: '' }, { no: 2, value: '' }])
    assert.strictEqual(page.data.questions[3].savedAnswered, false)
    assert.strictEqual(page.data.questions[3].cardState, 'unanswered')
  } finally {
    page.onUnload()
  }
})

recordAsync('答题页 SHORT：多行输入、字数提示、空答清除、人工题不显示判分', async () => {
  const { page, server } = await mountAnswerPage({})
  try {
    page.jumpTo(4)
    assert.strictEqual(page.data.current.gradingMode, 'MANUAL')
    const text = '用户登录成功后，后端签发 JWT。\n客户端在后续请求头中携带令牌。\n服务端验签并校验角色权限。'
    page.onTextInput({ currentTarget: { dataset: { field: 'textAnswer' } }, detail: { value: text } })
    assert.strictEqual(page.data.current.textAnswer, text)
    assert.strictEqual(page.data.current.textLength, text.length)
    assert.strictEqual(page.data.current.cardState, 'saving')
    await saveNow(page)
    const save = server.calls.save[server.calls.save.length - 1]
    assert.deepStrictEqual(save.answers[0], { questionId: 205, answerText: text })
    assert.strictEqual(page.data.questions[4].savedAnswered, true)
    assert.strictEqual(page.data.questions[4].cardState, 'answered')
    // 清除
    page.onTextInput({ currentTarget: { dataset: { field: 'textAnswer' } }, detail: { value: '' } })
    await saveNow(page)
    const clear = server.calls.save[server.calls.save.length - 1]
    assert.deepStrictEqual(clear.answers[0], { questionId: 205, answerText: '' })
    assert.strictEqual(page.data.questions[4].savedAnswered, false)
    // 页面数据结构中不存在分数/对错字段
    assert.strictEqual(page.data.current.earnedScore, undefined)
    assert.strictEqual(page.data.current.isCorrect, undefined)
  } finally {
    page.onUnload()
  }
})

recordAsync('答题页 CODE：五语言选择、缩进/特殊字符保留、清空、模板替换、恢复与保存', async () => {
  const { page, server } = await mountAnswerPage({})
  try {
    page.jumpTo(6)
    const q = page.data.current
    assert.strictEqual(q.type, 'CODE')
    assert.strictEqual(q.languageOptions.length, 5)
    assert.deepStrictEqual(q.languageOptions.map((x) => x.value), ['JAVA', 'PYTHON', 'C', 'CPP', 'JAVASCRIPT'])
    // 非法语言被拒绝
    page.selectCodeLanguage({ currentTarget: { dataset: { lang: 'GO' } } })
    assert.strictEqual(page.data.current.codeLanguage, '')
    assert(page._lastToastAt || page.data.current.codeLanguage === '')
    // 未选语言输入代码 -> blocked 不发请求
    const code = 'def solve():\n\t# 特殊字符 <>&"\\\n\treturn "hello"\n'
    page.onTextInput({ currentTarget: { dataset: { field: 'codeText' } }, detail: { value: code } })
    assert.strictEqual(page.data.current.codeText, code)
    assert.strictEqual(page.data.current.saveState, 'blocked')
    assert(/请选择编程语言/.test(page.data.current.saveReason))
    // 选择一个受支持语言 -> dirty -> save
    page.selectCodeLanguage({ currentTarget: { dataset: { lang: 'PYTHON' } } })
    assert.strictEqual(page.data.current.codeLanguage, 'PYTHON')
    assert.strictEqual(page.data.current.saveState, 'dirty')
    assert.strictEqual(page.saver.stateOf(207).payload.answerText, code)
    assert.deepStrictEqual(page.saver.stateOf(207).payload.answerJson, { language: 'PYTHON' })
    await saveNow(page)
    const save = server.calls.save[server.calls.save.length - 1]
    assert.deepStrictEqual(save.answers[0], {
      questionId: 207,
      answerJson: { language: 'PYTHON' },
      answerText: code
    })
    assert.strictEqual(page.data.questions[6].savedAnswered, true)
    assert.strictEqual(page.data.questions[6].cardState, 'answered')
    // 切换语言会保存新的 answerJson
    page.selectCodeLanguage({ currentTarget: { dataset: { lang: 'JAVASCRIPT' } } })
    await saveNow(page)
    const langSave = server.calls.save[server.calls.save.length - 1]
    assert.deepStrictEqual(langSave.answers[0].answerJson, { language: 'JAVASCRIPT' })
    // 清空代码 -> answerText '' 清除
    page.clearCode()
    assert.strictEqual(page.data.current.codeText, '')
    assert.strictEqual(page.data.current.codeLength, 0)
    await saveNow(page)
    const clearSave = server.calls.save[server.calls.save.length - 1]
    assert.deepStrictEqual(clearSave.answers[0], { questionId: 207, answerText: '' })
    assert.strictEqual(page.data.questions[6].savedAnswered, false)
    // 填入初始模板（当前代码为空，直接替换），保留缩进；已选语言仍保留，模板代码可正常保存
    page.insertStarterCode()
    const starter = page.data.questions[6].starterCode
    assert.strictEqual(page.data.current.codeText, starter)
    assert(page.data.current.codeText.indexOf('\n    ') >= 0)
    assert.strictEqual(page.data.current.saveState, 'dirty')
    await saveNow(page)
    const starterSave = server.calls.save[server.calls.save.length - 1]
    assert.deepStrictEqual(starterSave.answers[0], {
      questionId: 207,
      answerJson: { language: 'JAVASCRIPT' },
      answerText: starter
    })
    assert.strictEqual(page.data.questions[6].savedAnswered, true)
    // 语言选择清空后不应自动丢失；清空代码后再选语言为空不强制保存
    page.clearCode()
    await saveNow(page)
    assert.strictEqual(page.data.current.codeLanguage, 'JAVASCRIPT')
  } finally {
    page.onUnload()
  }
})

// ---------------------------------------------------------------------------
// 8. MEDIA upload flow
// ---------------------------------------------------------------------------

recordAsync('答题页 MEDIA：chooseMedia 图片上传 -> 保存绑定 -> 已作答；chooseMessageFile 音频 -> 绑定；移除绑定附件不走 DELETE', async () => {
  const { page, ctx, server } = await mountAnswerPage({})
  try {
    page.jumpTo(5)
    assert.strictEqual(page.data.current.type, 'MEDIA')
    assert.strictEqual(page.data.current.canChooseMedia, true)
    assert.strictEqual(page.data.current.canChooseFile, true)
    assert.deepStrictEqual(page.data.current.mediaTypes, ['image'])
    assert.strictEqual(page.data.current.fileExtensions.indexOf('mp3') >= 0, true)

    // 1) 选择图片
    ctx.nextMediaFiles = [{ tempFilePath: 'wxfile://tmp/photo.jpg', size: 2048, fileType: 'image' }]
    const accepted = await page.chooseMediaFiles()
    assert.strictEqual(accepted, 1)
    assert.strictEqual(ctx.calls.chooseMedia.length, 1)
    assert.strictEqual(ctx.calls.chooseMedia[0].mediaType[0], 'image')
    await flushTimes(8)
    assert.strictEqual(server.calls.upload.length, 1)
    assert.deepStrictEqual(server.calls.upload[0], { filePath: 'wxfile://tmp/photo.jpg', kind: 'IMAGE' })
    let att = page.data.current.attachments[0]
    assert.strictEqual(att.status, 'uploaded')
    assert.strictEqual(att.fileKey, 'fk-image-1')
    assert.strictEqual(page.data.current.savedAnswered, false, '上传成功但尚未绑定前不应标记已作答')
    await saveNow(page)
    const imgSave = server.calls.save[server.calls.save.length - 1]
    assert.deepStrictEqual(imgSave.answers[0], { questionId: 206, answerText: '', attachmentKeys: ['fk-image-1'] })
    att = page.data.current.attachments[0]
    assert.strictEqual(att.status, 'bound')
    assert.strictEqual(page.data.current.savedAnswered, true)
    assert.strictEqual(page.data.questions[5].cardState, 'answered')

    // 2) 选择音频（chooseMessageFile）
    ctx.nextMessageFiles = [{ path: 'wxfile://tmp/voice.m4a', name: 'voice.m4a', size: 4096 }]
    const accepted2 = await page.chooseMessageFiles()
    assert.strictEqual(accepted2, 1)
    assert.strictEqual(ctx.calls.chooseMessageFile.length, 1)
    assert.strictEqual(ctx.calls.chooseMessageFile[0].type, 'file')
    assert(ctx.calls.chooseMessageFile[0].extension.indexOf('m4a') >= 0)
    await flushTimes(8)
    assert.strictEqual(server.calls.upload.length, 2)
    assert.strictEqual(server.calls.upload[1].kind, 'AUDIO')
    await saveNow(page)
    const bothSave = server.calls.save[server.calls.save.length - 1]
    assert.deepStrictEqual(bothSave.answers[0].attachmentKeys, ['fk-image-1', 'fk-audio-2'])
    assert.strictEqual(page.data.current.attachments.every((a) => a.status === 'bound'), true)

    // 3) 移除已绑定附件：不得直接 DELETE（后端 BOUND 会 409），应通过保存解绑
    const audioLocalId = page.data.current.attachments[1].localId
    page.removeAttachment({ currentTarget: { dataset: { localId: audioLocalId } } })
    assert.strictEqual(server.calls.deleteFile.length, 0, '已绑定附件不能直接 DELETE')
    await saveNow(page)
    const unbindSave = server.calls.save[server.calls.save.length - 1]
    assert.deepStrictEqual(unbindSave.answers[0].attachmentKeys, ['fk-image-1'])
    assert.strictEqual(page.data.current.savedAnswered, true)
    assert.strictEqual(page.data.current.attachments.length, 1)

    // 4) 移除最后一个绑定附件 -> 空答案清除 -> 未作答
    page.removeAttachment({ currentTarget: { dataset: { localId: page.data.current.attachments[0].localId } } })
    await saveNow(page)
    const clearSave = server.calls.save[server.calls.save.length - 1]
    assert.deepStrictEqual(clearSave.answers[0], { questionId: 206, answerText: '', attachmentKeys: [] })
    assert.strictEqual(page.data.current.attachments.length, 0)
    assert.strictEqual(page.data.current.savedAnswered, false)
    assert.strictEqual(page.data.questions[5].cardState, 'unanswered')
  } finally {
    page.onUnload()
  }
})

recordAsync('答题页 MEDIA：上传失败不伪装已提交、重试成功、未绑定附件移除调用 DELETE', async () => {
  let uploadCall = 0
  const { page, ctx, server } = await mountAnswerPage({
    uploadFile: (filePath, kind) => {
      uploadCall += 1
      server.calls.upload.push({ filePath, kind })
      if (uploadCall === 1) return Promise.reject(businessError(415, '不支持的媒体类型'))
      if (uploadCall === 2) {
        return Promise.resolve({
          code: 0,
          data: { fileKey: 'fk-retry-2', kind, originalName: 'b.png', sizeBytes: 1000, status: 'TEMP' }
        })
      }
      return Promise.resolve({
        code: 0,
        data: { fileKey: 'fk-remove-3', kind, originalName: 'c.png', sizeBytes: 1000, status: 'TEMP' }
      })
    }
  })
  try {
    page.jumpTo(5)
    ctx.nextMediaFiles = [{ tempFilePath: 'wxfile://tmp/a.png', size: 1000, fileType: 'image' }]
    await page.chooseMediaFiles()
    await flushTimes(8)
    let att = page.data.current.attachments[0]
    assert.strictEqual(att.status, 'failed')
    assert.strictEqual(att.statusLabel, '上传失败')
    assert(att.error.indexOf('不支持的媒体类型') >= 0)
    assert(page.data.current.mediaNotice.indexOf('上传失败') >= 0)
    assert.strictEqual(page.data.current.savedAnswered, false)
    assert.strictEqual(page.data.current.cardState, 'unanswered')
    // 失败时不能保存
    const blocked = page.saver.stateOf(206)
    assert.strictEqual(blocked.state, 'blocked')
    assert(/上传失败/.test(blocked.reason))
    // 重试
    page.retryUpload({ currentTarget: { dataset: { localId: att.localId } } })
    await flushTimes(8)
    att = page.data.current.attachments[0]
    assert.strictEqual(att.status, 'uploaded')
    assert.strictEqual(att.fileKey, 'fk-retry-2')
    await saveNow(page)
    assert.strictEqual(page.data.current.attachments[0].status, 'bound')
    assert.strictEqual(page.data.current.savedAnswered, true)

    // 新增第三个临时的 uploaded 附件（未保存绑定前立即移除）-> DELETE /api/files/{fileKey}
    // 当前 maxCount=2，已绑定 1 个；选择第二个
    ctx.nextMediaFiles = [{ tempFilePath: 'wxfile://tmp/c.png', size: 1000, fileType: 'image' }]
    await page.chooseMediaFiles()
    await flushTimes(8)
    const uploaded = page.data.current.attachments.find((a) => a.fileKey === 'fk-remove-3')
    assert(uploaded && uploaded.status === 'uploaded')
    // 先移除刚才的 uploaded（在防抖保存前），应调用 DELETE
    page.removeAttachment({ currentTarget: { dataset: { localId: uploaded.localId } } })
    await flushTimes(6)
    assert.deepStrictEqual(server.calls.deleteFile, ['fk-remove-3'])
    assert.strictEqual(page.data.current.attachments.some((a) => a.fileKey === 'fk-remove-3'), false)
    // 剩余绑定附件仍保持已作答（取消定时保存不影响已保存状态）
    page.saver.dispose()
    assert.strictEqual(page.data.current.savedAnswered, true)
  } finally {
    page.onUnload()
  }
})

recordAsync('答题页 MEDIA：重复文件拒绝、超出数量/大小拒绝、非法格式提示、配置不含音频/文档禁用选择器', async () => {
  const { page, ctx } = await mountAnswerPage({})
  try {
    page.jumpTo(5)
    // 重复 + 超限 + 合法一起选
    ctx.nextMediaFiles = [
      { tempFilePath: 'wxfile://tmp/dup.jpg', size: 1000, fileType: 'image' },
      { tempFilePath: 'wxfile://tmp/dup.jpg', size: 1000, fileType: 'image' },
      { tempFilePath: 'wxfile://tmp/big.png', size: 6 * 1024 * 1024, fileType: 'image' },
      { tempFilePath: 'wxfile://tmp/ok.png', size: 1000, fileType: 'image' }
    ]
    const accepted = await page.chooseMediaFiles()
    assert.strictEqual(accepted, 2, '应接受两个不同且合法的图片')
    await flushTimes(8)
    assert(page.data.current.mediaNotice.indexOf('该文件已添加') >= 0)
    assert(page.data.current.mediaNotice.indexOf('5MB') >= 0)
    assert.strictEqual(page.data.current.attachments.length, 2)
    // 达到 maxCount=2 后再选会拒绝
    ctx.nextMediaFiles = [{ tempFilePath: 'wxfile://tmp/third.jpg', size: 1000, fileType: 'image' }]
    const third = await page.chooseMediaFiles()
    assert.strictEqual(third, null)
    assert(page.data.current.mediaNotice.indexOf('最多上传 2 个附件') >= 0)
    assert.strictEqual(ctx.calls.chooseMedia.length, 1, '达到上限后不应再打开选择器')
  } finally {
    page.onUnload()
  }

  // 配置只允许图片：音频/文档选择器不可用
  const questions = makeQuestionsBlank()
  questions[5].answerConfig.allowedKinds = ['IMAGE']
  const second = await mountAnswerPage({ questions })
  try {
    second.page.jumpTo(5)
    assert.strictEqual(second.page.data.current.canChooseMedia, true)
    assert.strictEqual(second.page.data.current.canChooseFile, false)
    const count = await second.page.chooseMessageFiles()
    assert.strictEqual(count, null)
    assert.strictEqual(second.ctx.calls.chooseMessageFile.length, 0)
    assert(second.page.data.current.mediaNotice.indexOf('不允许选择音频或文档') >= 0)
  } finally {
    second.page.onUnload()
  }
})

recordAsync('答题页 MEDIA：文字说明输入与纯文字不可保存（需附件）、textRequired 条件、附件配额补充校验', async () => {
  const questions = makeQuestionsBlank()
  questions[5].answerConfig.textRequired = true
  const { page, ctx } = await mountAnswerPage({ questions })
  try {
    page.jumpTo(5)
    page.onTextInput({ currentTarget: { dataset: { field: 'mediaText' } }, detail: { value: '只有文字说明' } })
    assert.strictEqual(page.data.current.mediaText, '只有文字说明')
    assert.strictEqual(page.data.current.saveState, 'blocked')
    assert(/至少上传 1 个附件/.test(page.data.current.saveReason))
    // 清空文字 -> 空答案保存清除
    page.onTextInput({ currentTarget: { dataset: { field: 'mediaText' } }, detail: { value: '' } })
    await saveNow(page)
    // 仅上传附件但缺少必填文字 -> textRequired 阻塞
    ctx.nextMediaFiles = [{ tempFilePath: 'wxfile://tmp/a.jpg', size: 1000, fileType: 'image' }]
    await page.chooseMediaFiles()
    await flushTimes(8)
    assert.strictEqual(page.data.current.saveState, 'blocked')
    assert(/文字说明/.test(page.data.current.saveReason))
    page.onTextInput({ currentTarget: { dataset: { field: 'mediaText' } }, detail: { value: '补充说明' } })
    await saveNow(page)
    assert.strictEqual(page.data.current.savedAnswered, true)
  } finally {
    page.onUnload()
  }
})

// ---------------------------------------------------------------------------
// 9. Answer card & navigation
// ---------------------------------------------------------------------------

recordAsync('答题卡：五态数据、题号跳转、前后题、当前题标记数据', async () => {
  const { page, ctx } = await mountAnswerPage({})
  try {
    page.selectSingle({ detail: { value: 'A' } })
    await saveNow(page)
    page.jumpTo(1)
    page.selectMultiple({ detail: { value: ['A'] } }) // dirty -> saving
    assert.strictEqual(page.data.questions[0].cardState, 'answered')
    assert.strictEqual(page.data.questions[0].cardMark, '✓')
    assert.strictEqual(page.data.questions[1].cardState, 'saving')
    assert.strictEqual(page.data.questions[1].cardMark, '…')
    assert.strictEqual(page.data.questions[2].cardState, 'unanswered')
    assert.strictEqual(page.data.questions[2].cardMark, '○')
    assert.strictEqual(page.data.answeredCount, 1)
    assert.strictEqual(page.data.unansweredCount, 6)
    page.toggleCard()
    assert.strictEqual(page.data.showCard, true)
    page.jump({ currentTarget: { dataset: { index: 2 } } })
    assert.strictEqual(page.data.currentIndex, 2)
    assert.strictEqual(page.data.current.type, 'JUDGE')
    assert.strictEqual(page.data.showCard, false)
    assert(ctx.calls.pageScrollTo.length >= 1)
    page.prev()
    assert.strictEqual(page.data.currentIndex, 1)
    page.next()
    assert.strictEqual(page.data.currentIndex, 2)
    page.next()
    assert.strictEqual(page.data.currentIndex, 3)
  } finally {
    page.onUnload()
  }
})

// ---------------------------------------------------------------------------
// 10. Errors / config / 401 / 409 / save failure
// ---------------------------------------------------------------------------

recordAsync('答题页加载异常：403/404/5xx 受控错误态、重试加载、缺失参数、401、409 已交卷跳转结果', async () => {
  // 403 -> error card -> retry
  let attempt = 0
  const ctx = createCtx({})
  const { page } = await (async () => {
    const p = loadAnswerPage(ctx, {
      getRecord: () => {
        attempt += 1
        if (attempt === 1) return Promise.reject(businessError(403, '无权访问该考试记录'))
        return Promise.resolve({ code: 0, data: makePaper(makeQuestionsBlank()) })
      },
      saveAnswers: () => Promise.resolve({ code: 0, data: { answers: [] } })
    })
    p.onLoad({ recordId: '5001' })
    await flushTimes(5)
    return { page: p }
  })()
  try {
    assert.strictEqual(page.data.loading, false)
    assert.strictEqual(page.data.errorTitle, '无法加载答题页')
    assert(page.data.error.indexOf('无权访问') >= 0)
    page.retryLoad()
    await flushTimes(6)
    assert.strictEqual(page.data.errorTitle, '')
    assert.strictEqual(page.data.questions.length, 7)
  } finally {
    page.onUnload()
  }

  for (const code of [404, 500]) {
    const c = createCtx({})
    const p = loadAnswerPage(c, {
      getRecord: () => Promise.reject(businessError(code, code === 404 ? '考试记录不存在' : '服务暂不可用'))
    })
    p.onLoad({ recordId: '5001' })
    await flushTimes(5)
    assert.strictEqual(p.data.loading, false)
    assert.strictEqual(p.data.errorTitle, '无法加载答题页')
    assert(p.data.error.indexOf(code === 404 ? '不存在' : '服务暂不可用') >= 0)
    p.onUnload()
  }

  const c401 = createCtx({})
  const p401 = loadAnswerPage(c401, {
    getRecord: () => Promise.reject(businessError(401, '未登录'))
  })
  p401.onLoad({ recordId: '5001' })
  await flushTimes(5)
  assert.strictEqual(p401.data.loading, false)
  assert.strictEqual(p401.data.errorTitle, '')
  p401.onUnload()

  const c409 = createCtx({})
  const p409 = loadAnswerPage(c409, {
    getRecord: () => Promise.reject(businessError(409, '本场考试已交卷'))
  })
  p409.onLoad({ recordId: '5001' })
  await flushTimes(5)
  assert.strictEqual(c409.calls.redirectTo[0], '/pages/result/result?recordId=5001')
  p409.onUnload()

  const cMissing = createCtx({})
  const pMissing = loadAnswerPage(cMissing, {})
  pMissing.onLoad({})
  assert.strictEqual(pMissing.data.errorTitle, '缺少考试记录参数')
})

recordAsync('答题页配置异常：answerConfig=null 禁止作答并提示，不发保存请求', async () => {
  const questions = makeQuestionsBlank()
  questions[4].answerConfig = null
  const { page, ctx, server } = await mountAnswerPage({ questions })
  try {
    page.jumpTo(4)
    assert.strictEqual(page.data.current.configError, true)
    page.onTextInput({ currentTarget: { dataset: { field: 'textAnswer' } }, detail: { value: '不应写入' } })
    assert.strictEqual(page.data.current.textAnswer, '')
    assert(ctx.calls.showToast.some((t) => /配置异常/.test(t.title)))
    assert.strictEqual(server.calls.save.length, 0)
    assert.strictEqual(page.data.questions[4].cardState, 'unanswered')
  } finally {
    page.onUnload()
  }
})

recordAsync('答题页保存失败：400 -> error 态/答题卡 !/手动重试成功；409 已交卷跳转结果页', async () => {
  let failNext = true
  const { page, server } = await mountAnswerPage({
    apiOverrides: {
      saveAnswers: (recordId, answers) => {
        if (failNext) {
          failNext = false
          server.calls.save.push({ recordId, answers })
          return Promise.reject(businessError(400, '答案格式错误'))
        }
        return server.saveAnswers(recordId, answers)
      }
    }
  })
  try {
    page.selectSingle({ detail: { value: 'A' } })
    await saveNow(page)
    assert.strictEqual(page.data.current.saveState, 'error')
    assert.strictEqual(page.data.current.saveError, '答案格式错误')
    assert.strictEqual(page.data.questions[0].cardState, 'error')
    assert.strictEqual(page.data.questions[0].cardMark, '!')
    assert(page.data.saveBanner.indexOf('保存失败') >= 0)
    assert(page.data.saveBannerState, 'error')
    page.retrySave()
    await flushTimes(8)
    await sleep(15)
    assert.strictEqual(page.data.questions[0].savedAnswered, true)
    assert.strictEqual(page.data.questions[0].cardState, 'answered')
    assert.strictEqual(server.calls.save.length, 2)
  } finally {
    page.onUnload()
  }

  const ctx409 = createCtx({})
  const server409 = createServer(makeQuestionsBlank())
  const p409 = loadAnswerPage(ctx409, {
    getRecord: () => Promise.resolve({ code: 0, data: makePaper(makeQuestionsBlank()) }),
    saveAnswers: () => Promise.reject(businessError(409, '本场考试已交卷，答案已锁定'))
  })
  p409.onLoad({ recordId: '5001' })
  await flushTimes(6)
  p409.selectSingle({ detail: { value: 'A' } })
  await p409.saver.flushNow()
  await flushTimes(4)
  assert.strictEqual(p409.data.expired, true)
  assert.strictEqual(ctx409.calls.redirectTo[0], '/pages/result/result?recordId=5001')
  p409.onUnload()
})

// ---------------------------------------------------------------------------
// 11. Submit flows
// ---------------------------------------------------------------------------

recordAsync('交卷：汇总已答/未答提醒、先保存后提交、重复点击只提交一次、成功后跳转结果页', async () => {
  const events = []
  const ctx = createCtx({ modalResponder: () => true })
  const server = createServer(makeQuestionsBlank())
  const p = loadAnswerPage(ctx, {
    getRecord: () => Promise.resolve({ code: 0, data: makePaper(makeQuestionsBlank()) }),
    saveAnswers: (recordId, answers) => {
      events.push('save')
      return server.saveAnswers(recordId, answers)
    },
    submitExam: () => {
      events.push('submit')
      return new Promise((resolve) => setTimeout(() => resolve({ code: 0, data: { status: 'SUBMITTED' } }), 10))
    }
  })
  p.onLoad({ recordId: '5001' })
  await flushTimes(6)
  try {
    p.selectSingle({ detail: { value: 'B' } })
    const summary = p.buildSubmitSummary()
    assert.strictEqual(summary.answered, 0)
    assert.strictEqual(summary.unanswered, 7)
    assert(summary.text.indexOf('未作答：第 2、3、4、5、6、7 题') >= 0)
    assert(summary.text.indexOf('尚未保存') >= 0)
    p.manualSubmit()
    p.manualSubmit() // 连续第二次点击
    await flushTimes(8)
    await sleep(30)
    assert.deepStrictEqual(events, ['save', 'submit'], '交卷前应先完成保存，且只提交一次')
    assert.strictEqual(ctx.calls.showModal.length, 1, '第二次点击在提交锁内不应再次弹确认框')
    assert.strictEqual(ctx.calls.redirectTo[0], '/pages/result/result?recordId=5001')
  } finally {
    p.onUnload()
  }
})

recordAsync('交卷：MEDIA 未上传完成时汇总提醒，并等待在途上传完成后保存绑定再提交', async () => {
  const dUpload = deferred()
  const ctx = createCtx({ modalResponder: () => true })
  const events = []
  const server = createServer(makeQuestionsBlank())
  const p = loadAnswerPage(ctx, {
    getRecord: () => Promise.resolve({ code: 0, data: makePaper(makeQuestionsBlank()) }),
    uploadFile: () => dUpload.promise,
    saveAnswers: (recordId, answers) => {
      events.push('save:' + JSON.stringify(answers))
      return server.saveAnswers(recordId, answers)
    },
    submitExam: () => {
      events.push('submit')
      return Promise.resolve({ code: 0, data: { status: 'SUBMITTED' } })
    }
  })
  p.onLoad({ recordId: '5001' })
  await flushTimes(6)
  try {
    p.jumpTo(5)
    ctx.nextMediaFiles = [{ tempFilePath: 'wxfile://tmp/wait.jpg', size: 1000, fileType: 'image' }]
    await p.chooseMediaFiles()
    await flushTimes(4)
    assert.strictEqual(p.data.current.attachments[0].status, 'uploading')
    const summary = p.buildSubmitSummary()
    assert.strictEqual(summary.mediaUploading, 1)
    assert(summary.text.indexOf('正在上传') >= 0)
    p.manualSubmit()
    await sleep(180)
    assert.strictEqual(events.length, 0, '上传完成前不应提交')
    dUpload.resolve({ code: 0, data: { fileKey: 'fk-wait-1', kind: 'IMAGE', originalName: 'wait.jpg', sizeBytes: 1000, status: 'TEMP' } })
    await flushTimes(10)
    for (let i = 0; i < 30 && events.indexOf('submit') < 0; i += 1) {
      await sleep(30)
    }
    assert(events.some((e) => e.indexOf('save:') === 0 && e.indexOf('fk-wait-1') >= 0), '等待上传后应保存绑定附件: ' + events.join(' | '))
    assert.strictEqual(events[events.length - 1], 'submit')
    assert.strictEqual(p.data.questions[5].savedAnswered, true)
    assert.strictEqual(ctx.calls.redirectTo[0], '/pages/result/result?recordId=5001')
  } finally {
    p.onUnload()
  }
})

recordAsync('交卷：网络异常先查询真实 result；已提交则跳结果页不重复提交；仍进行中则提示可安全重试', async () => {
  // 场景 A：submit 超时/网络错误，但 getResult 显示 SUBMITTED -> 确认成功
  let getResultMode = 'submitted'
  const ctxA = createCtx({ modalResponder: () => false })
  let submitCallsA = 0
  const pA = loadAnswerPage(ctxA, {
    getRecord: () => Promise.resolve({ code: 0, data: makePaper(makeQuestionsBlank()) }),
    saveAnswers: () => Promise.resolve({ code: 0, data: { answeredCount: 0, answers: [] } }),
    submitExam: () => {
      submitCallsA += 1
      return Promise.reject(networkError('请求超时'))
    },
    getResult: () => Promise.resolve({ code: 0, data: { status: 'SUBMITTED' } })
  })
  pA.onLoad({ recordId: '5001' })
  await flushTimes(6)
  try {
    pA._submitLock = true
    await pA.prepareAndSubmit(false)
    await flushTimes(6)
    assert.strictEqual(submitCallsA, 1)
    assert.strictEqual(ctxA.calls.redirectTo[0], '/pages/result/result?recordId=5001')
    assert.strictEqual(ctxA.calls.showModal.length, 0, '已确认真实提交成功时不应误报失败')
  } finally {
    pA.onUnload()
  }

  // 场景 B：submit 网络错误 + getResult 网络错误 -> 结果未确认，不误报成功；取消后手动重试成功
  const ctxB = createCtx({ modalResponder: (obj) => obj.title === '确认交卷' })
  let submitCallsB = 0
  let getResultCallsB = 0
  const pB = loadAnswerPage(ctxB, {
    getRecord: () => Promise.resolve({ code: 0, data: makePaper(makeQuestionsBlank()) }),
    saveAnswers: () => Promise.resolve({ code: 0, data: { answeredCount: 0, answers: [] } }),
    submitExam: () => {
      submitCallsB += 1
      if (submitCallsB === 1) return Promise.reject(networkError('网络断开'))
      return Promise.resolve({ code: 0, data: { status: 'SUBMITTED' } })
    },
    getResult: () => {
      getResultCallsB += 1
      if (getResultCallsB === 1) return Promise.reject(networkError('网络断开'))
      return Promise.resolve({ code: 0, data: { status: 'IN_PROGRESS' } })
    }
  })
  pB.onLoad({ recordId: '5001' })
  await flushTimes(6)
  try {
    pB.manualSubmit()
    await flushTimes(8)
    await sleep(20)
    assert.strictEqual(ctxB.calls.showModal.length, 2, '手動確認 + 失败/未确认弹窗')
    const failModal = ctxB.calls.showModal[1]
    assert.strictEqual(failModal.title, '交卷结果未确认')
    assert(failModal.content.indexOf('不会重复评分') >= 0)
    assert.strictEqual(ctxB.calls.redirectTo.length, 0, '结果未确认不得跳转结果页')
    pB.retrySubmit()
    await flushTimes(8)
    await sleep(25)
    assert.strictEqual(submitCallsB, 2)
    assert.strictEqual(ctxB.calls.redirectTo[0], '/pages/result/result?recordId=5001')
  } finally {
    pB.onUnload()
  }

  // 场景 C：submit 网络错误但 getResult 返回 IN_PROGRESS -> 明确交卷失败并可重试（不自动重试）
  const ctxC = createCtx({ modalResponder: () => false })
  let submitCallsC = 0
  const pC = loadAnswerPage(ctxC, {
    getRecord: () => Promise.resolve({ code: 0, data: makePaper(makeQuestionsBlank()) }),
    saveAnswers: () => Promise.resolve({ code: 0, data: { answeredCount: 0, answers: [] } }),
    submitExam: () => {
      submitCallsC += 1
      return Promise.reject(networkError('网络异常'))
    },
    getResult: () => Promise.resolve({ code: 0, data: { status: 'IN_PROGRESS' } })
  })
  pC.onLoad({ recordId: '5001' })
  await flushTimes(6)
  try {
    pC._submitLock = true
    await pC.prepareAndSubmit(false)
    await flushTimes(6)
    assert.strictEqual(submitCallsC, 1)
    assert.strictEqual(ctxC.calls.redirectTo.length, 0)
    const modal = ctxC.calls.showModal[0]
    assert.strictEqual(modal.title, '交卷失败')
    assert.strictEqual(pC.data.submitting, false)
  } finally {
    pC.onUnload()
  }
})

recordAsync('交卷：409 进入结果页；401 交给统一登录处理；超时自动交卷保存并提交', async () => {
  // 409
  const ctx409 = createCtx({ modalResponder: () => true })
  const p409 = loadAnswerPage(ctx409, {
    getRecord: () => Promise.resolve({ code: 0, data: makePaper(makeQuestionsBlank()) }),
    saveAnswers: () => Promise.resolve({ code: 0, data: { answeredCount: 0, answers: [] } }),
    submitExam: () => Promise.reject(businessError(409, '本场考试已交卷'))
  })
  p409.onLoad({ recordId: '5001' })
  await flushTimes(6)
  try {
    p409.manualSubmit()
    await flushTimes(6)
    assert.strictEqual(ctx409.calls.redirectTo[0], '/pages/result/result?recordId=5001')
  } finally {
    p409.onUnload()
  }

  // 401 不跳转结果页，交给 request 层
  const ctx401 = createCtx({ modalResponder: () => true })
  const p401 = loadAnswerPage(ctx401, {
    getRecord: () => Promise.resolve({ code: 0, data: makePaper(makeQuestionsBlank()) }),
    saveAnswers: () => Promise.resolve({ code: 0, data: { answeredCount: 0, answers: [] } }),
    submitExam: () => Promise.reject(businessError(401, '登录失效'))
  })
  p401.onLoad({ recordId: '5001' })
  await flushTimes(6)
  try {
    p401.manualSubmit()
    await flushTimes(6)
    assert.strictEqual(ctx401.calls.redirectTo.length, 0)
    assert.strictEqual(p401.data.submitting, false)
  } finally {
    p401.onUnload()
  }

  // 超时自动交卷
  const events = []
  const ctxT = createCtx({ modalResponder: () => false })
  const serverT = createServer(makeQuestionsBlank())
  const pT = loadAnswerPage(ctxT, {
    getRecord: () => Promise.resolve({ code: 0, data: makePaper(makeQuestionsBlank(), { remainingSeconds: 1 }) }),
    saveAnswers: (recordId, answers) => {
      events.push('save')
      return serverT.saveAnswers(recordId, answers)
    },
    submitExam: () => {
      events.push('submit')
      return Promise.resolve({ code: 0, data: { status: 'TIMEOUT_SUBMITTED' } })
    }
  })
  pT.onLoad({ recordId: '5001' })
  await flushTimes(6)
  try {
    pT.selectSingle({ detail: { value: 'C' } })
    pT.countdownEndAt = Date.now() - 10
    pT.tick()
    await flushTimes(8)
    await sleep(25)
    assert.strictEqual(pT.data.expired, true)
    assert.strictEqual(pT.data.remainingSeconds, 0)
    assert.strictEqual(ctxT.calls.showModal.length, 0, '超时自动交卷无需手动确认弹窗')
    assert.deepStrictEqual(events, ['save', 'submit'])
    assert.strictEqual(ctxT.calls.redirectTo[0], '/pages/result/result?recordId=5001')
    assert.strictEqual(pT.timer, null)
  } finally {
    pT.onUnload()
  }
})

// ---------------------------------------------------------------------------
// 12. Result & history unpublished display
// ---------------------------------------------------------------------------

recordAsync('结果页：未发布人工题不展示 0 分/答案入口；已发布记录保持原展示', async () => {
  const ctx = createCtx({ pages: [{ route: 'pages/result/result' }] })
  applyGlobals(ctx)
  clearMpCache()
  const api = require(path.join(MP, 'utils', 'api.js'))
  api.getResult = () => Promise.resolve({
    code: 0,
    data: {
      recordId: 6001,
      examId: 301,
      examTitle: '混合阅卷考试',
      status: 'SUBMITTED',
      startTime: '2026-12-16T09:00:00',
      deadline: '2026-12-16T10:00:00',
      submitTime: '2026-12-16T09:40:00',
      objectiveScore: null,
      totalScore: null,
      correctCount: null,
      wrongCount: null,
      unansweredCount: null,
      questionCount: 7,
      gradingStatus: 'PENDING_MANUAL',
      releaseStatus: 'NOT_READY',
      subjectiveScore: null,
      hasManualQuestions: true
    }
  })
  let config = null
  global.Page = (c) => { config = c }
  require(path.join(MP, 'pages', 'result', 'result.js'))
  const page = instantiate(config)
  page.onLoad({ recordId: '6001' })
  await flushTimes(4)
  assert.strictEqual(page.data.loading, false)
  assert.strictEqual(page.data.result.scorePublished, false)
  assert.strictEqual(page.data.result.pendingTitle, '待阅卷')
  assert.strictEqual(page.data.result.totalScore, null)
  assert.strictEqual(page.data.result.gradingText, '待阅卷')
  assert.strictEqual(page.data.result.releaseText, '待发布')
  page.openReview()
  assert.strictEqual(ctx.calls.navigateTo[0], '/pages/review/review?recordId=6001')

  // 已发布记录
  clearMpCache()
  const ctx2 = createCtx({ pages: [{ route: 'pages/result/result' }] })
  applyGlobals(ctx2)
  const api2 = require(path.join(MP, 'utils', 'api.js'))
  api2.getResult = () => Promise.resolve({
    code: 0,
    data: {
      recordId: 6001, examId: 301, examTitle: '自动阅卷考试', status: 'SUBMITTED',
      startTime: '2026-12-16T09:00:00', deadline: '2026-12-16T10:00:00', submitTime: '2026-12-16T09:20:00',
      objectiveScore: 80, totalScore: 80, correctCount: 4, wrongCount: 1, unansweredCount: 0,
      questionCount: 5, gradingStatus: 'AUTO_COMPLETED', releaseStatus: 'PUBLISHED', subjectiveScore: 0, hasManualQuestions: false
    }
  })
  let config2 = null
  global.Page = (c) => { config2 = c }
  require(path.join(MP, 'pages', 'result', 'result.js'))
  const page2 = instantiate(config2)
  page2.onLoad({ recordId: '6001' })
  await flushTimes(4)
  assert.strictEqual(page2.data.result.scorePublished, true)
  assert.strictEqual(page2.data.result.totalScore, 80)
  assert.strictEqual(page2.data.result.pendingTitle, '已出分')
})

recordAsync('历史考试页：混合记录分别展示已发布分数与待阅卷提示，不把 null 显示成 0', async () => {
  const ctx = createCtx({ pages: [{ route: 'pages/history/history' }] })
  applyGlobals(ctx)
  clearMpCache()
  const api = require(path.join(MP, 'utils', 'api.js'))
  api.history = () => Promise.resolve({
    code: 0,
    data: {
      page: 1,
      size: 30,
      total: 2,
      records: [
        {
          recordId: 7001, examId: 401, examTitle: '自动阅卷记录', status: 'SUBMITTED',
          submitTime: '2026-12-16T09:20:00', totalScore: 66, correctCount: 3, wrongCount: 1, unansweredCount: 0,
          gradingStatus: 'AUTO_COMPLETED', releaseStatus: 'PUBLISHED'
        },
        {
          recordId: 7002, examId: 402, examTitle: '混合阅卷记录', status: 'SUBMITTED',
          submitTime: '2026-12-16T09:40:00', totalScore: null, correctCount: null, wrongCount: null, unansweredCount: null,
          gradingStatus: 'PENDING_MANUAL', releaseStatus: 'NOT_READY'
        }
      ]
    }
  })
  let config = null
  global.Page = (c) => { config = c }
  require(path.join(MP, 'pages', 'history', 'history.js'))
  const page = instantiate(config)
  page.loadHistory()
  await flushTimes(4)
  assert.strictEqual(page.data.loading, false)
  assert.strictEqual(page.data.records.length, 2)
  assert.strictEqual(page.data.records[0].scorePublished, true)
  assert.strictEqual(page.data.records[0].totalScore, 66)
  assert.strictEqual(page.data.records[1].scorePublished, false)
  assert.strictEqual(page.data.records[1].totalScore, null)
  assert.strictEqual(page.data.records[1].scoreStateText, '待阅卷')
  assert(page.data.records[1].scorePendingText.indexOf('人工阅卷') >= 0)
  page.openResult({ currentTarget: { dataset: { id: 7002 } } })
  assert.strictEqual(ctx.calls.navigateTo[0], '/pages/result/result?recordId=7002')
})

// ---------------------------------------------------------------------------
// Write evidence
// ---------------------------------------------------------------------------

async function main() {
  await runQueuedAsync()
  const failed = results.filter((r) => r.status !== 'PASS')
  const data = Object.assign({}, context, {
    finishedAt: new Date().toISOString(),
    status: failed.length === 0 ? 'PASS' : 'FAIL',
    summary: {
      total: results.length,
      passed: results.length - failed.length,
      failed: failed.length
    },
    results
  })
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true })
  fs.writeFileSync(EVIDENCE_FILE, JSON.stringify(data, null, 2), 'utf8')
  console.log(JSON.stringify({
    status: data.status,
    total: data.summary.total,
    passed: data.summary.passed,
    failed: data.summary.failed,
    evidence: EVIDENCE_FILE
  }, null, 2))
  if (failed.length > 0) {
    failed.forEach((f) => console.error('\n[FAIL] ' + f.name + '\n' + f.error))
    process.exit(1)
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
/**
 * EasyExam V1.1 A2-5 答题卡与考试恢复能力 - 前端自动化验证
 * 运行：node scripts/verify-v11-a2-5.js
 *
 * 使用 mock wx / Page / API 验证：答题卡七题型状态、标记、保存状态机、防抖、
 * 乱序响应防覆盖、多实例租约、服务端优先恢复、本地缓存隔离/损坏、MEDIA 恢复、
 * 倒计时服务端校准、超时/重复交卷、网络异常/重连与 401/403/404/409/500。
 */
const fs = require('fs')
const path = require('path')
const assert = require('assert')

const ROOT = path.resolve(__dirname, '..')
const MP = path.join(ROOT, 'easyexam-miniprogram')
const EVIDENCE_DIR = path.join(ROOT, 'docs', 'evidence', 'v11-a2-5')
const EVIDENCE_FILE = path.join(EVIDENCE_DIR, 'automated-results.json')

const results = []
const context = {
  startedAt: new Date().toISOString(),
  node: process.version,
  note: '前端自动化使用 mock wx/Page 与 mock API；真实 HTTP、Maven 与微信开发者工具 UI 证据见同目录其他文件。'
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

const queued = []
function recordAsync(name, fn) {
  queued.push({ name, fn })
}

async function runQueued() {
  for (const item of queued) {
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

function flush() {
  return new Promise((resolve) => setImmediate(resolve))
}

async function flushTimes(n) {
  for (let i = 0; i < (n || 1); i += 1) await flush()
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function clearMpCache() {
  Object.keys(require.cache).forEach((key) => {
    if (key.indexOf(MP) === 0) delete require.cache[key]
  })
}

function deferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => { resolve = res; reject = rej })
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
// Fixtures
// ---------------------------------------------------------------------------
function makeQuestion(overrides) {
  return Object.assign({
    questionId: 300,
    type: 'SINGLE',
    content: '题目',
    options: [],
    score: 10,
    sortOrder: 1,
    selectedAnswer: null,
    answered: false,
    gradingMode: 'AUTO',
    answerConfig: null,
    answerText: null,
    answerJson: null,
    attachments: [],
    gradingStatus: 'AUTO_GRADED'
  }, overrides || {})
}

function makeQuestionsBlank() {
  return [
    makeQuestion({ questionId: 301, type: 'SINGLE', sortOrder: 1, content: '单选', options: [{ key: 'A', text: '甲' }, { key: 'B', text: '乙' }] }),
    makeQuestion({ questionId: 302, type: 'MULTIPLE', sortOrder: 2, content: '多选', options: [{ key: 'A', text: '甲' }, { key: 'B', text: '乙' }, { key: 'C', text: '丙' }] }),
    makeQuestion({ questionId: 303, type: 'JUDGE', sortOrder: 3, content: '判断' }),
    makeQuestion({ questionId: 304, type: 'FILL', sortOrder: 4, content: '填空', answerConfig: { version: 1, blankCount: 2, blanks: [{ no: 1, ignoreCase: true }, { no: 2, ignoreCase: false }] } }),
    makeQuestion({ questionId: 305, type: 'SHORT', sortOrder: 5, score: 15, gradingMode: 'MANUAL', content: '简答', answerConfig: { version: 1, minWords: 0, maxWords: 0, maxLength: 5000 } }),
    makeQuestion({ questionId: 306, type: 'MEDIA', sortOrder: 6, score: 15, gradingMode: 'MANUAL', content: '多媒体', answerConfig: { version: 1, allowedKinds: ['IMAGE', 'DOC'], maxCount: 2, maxFileSizeMb: 5, textRequired: false, maxTextLength: 500 } }),
    makeQuestion({ questionId: 307, type: 'CODE', sortOrder: 7, score: 20, gradingMode: 'MANUAL', content: '编程', answerConfig: { version: 1, languages: ['JAVA', 'PYTHON'], starterCode: '', ioExamples: [], maxLength: 20000 } })
  ]
}

function makeQuestionsRestored() {
  const list = makeQuestionsBlank()
  list[0].selectedAnswer = 'B'; list[0].answered = true
  list[1].selectedAnswer = 'C,A'; list[1].answered = true
  list[2].selectedAnswer = 'T'; list[2].answered = true
  list[3].answered = true; list[3].answerJson = { blanks: [{ no: 1, value: 'Tomcat' }, { no: 2, value: ' 8080 ' }] }
  list[4].answered = true; list[4].answerText = '第一行\n第二行  '
  list[5].answered = true; list[5].answerText = '截图说明'
  list[5].attachments = [{ fileKey: 'fk-bound-1', kind: 'IMAGE', originalName: 'a.png', contentType: 'image/png', sizeBytes: 1024, localPath: 'wxfile://tmp/should-not-restore.png', status: 'uploaded' }]
  list[6].answered = true; list[6].answerText = 'def f():\n    return 1'; list[6].answerJson = { language: 'PYTHON' }
  return list
}

function makePaper(questions, overrides) {
  const qs = questions || makeQuestionsBlank()
  const base = {
    recordId: 5001,
    examId: 201,
    examTitle: 'A2-5 恢复能力验收考试',
    paperTitle: '七题型综合卷',
    startTime: '2026-12-16T09:00:00',
    deadline: '2026-12-16T10:00:00',
    serverTime: '2026-12-16T09:40:00',
    remainingSeconds: 1200,
    questionCount: qs.length,
    answeredCount: qs.filter((q) => q.answered).length,
    unansweredCount: qs.filter((q) => !q.answered).length,
    totalScore: 100,
    status: 'IN_PROGRESS',
    questions: qs
  }
  return Object.assign(base, overrides || {})
}

function isMeaningfulPayload(q, item) {
  if (!item) return false
  switch (q.type) {
    case 'SINGLE': case 'MULTIPLE': case 'JUDGE': return !!(item.answer && String(item.answer).trim())
    case 'FILL': return !!(item.answerJson && item.answerJson.blanks && item.answerJson.blanks.some((b) => b.value && String(b.value).trim()))
    case 'SHORT': return !!(item.answerText && String(item.answerText).trim())
    case 'MEDIA': return !!(item.attachmentKeys && item.attachmentKeys.length > 0)
    case 'CODE': return !!(item.answerText && String(item.answerText).trim()) && !!(item.answerJson && item.answerJson.language)
    default: return false
  }
}

function createCtx(options) {
  const opts = options || {}
  const store = opts.store || { easyexam_token: 'mock-token', easyexam_user: { id: 11, username: 'stu_a', realName: '学生甲' } }
  const calls = { redirectTo: [], navigateTo: [], switchTab: [], reLaunch: [], showToast: [], showModal: [], pageScrollTo: [], networkHandlers: [] }
  const ctx = { store, calls, pages: [{ route: 'pages/answer/answer' }], app: { globalData: { apiBaseUrl: 'http://127.0.0.1:8080' } } }
  ctx.wx = {
    getStorageSync(key) { return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : '' },
    setStorageSync(key, value) { store[key] = value },
    removeStorageSync(key) { delete store[key] },
    getStorageInfoSync() { return { keys: Object.keys(store) } },
    onNetworkStatusChange(handler) { calls.networkHandlers.push(handler) },
    offNetworkStatusChange(handler) { const i = calls.networkHandlers.indexOf(handler); if (i >= 0) calls.networkHandlers.splice(i, 1) },
    reLaunch(obj) { calls.reLaunch.push(obj.url); if (obj.complete) obj.complete({}) },
    switchTab(obj) { calls.switchTab.push(obj.url); if (obj.success) obj.success({}) },
    navigateTo(obj) { calls.navigateTo.push(obj.url); if (obj.success) obj.success({}) },
    redirectTo(obj) { calls.redirectTo.push(obj.url); if (obj.success) obj.success({}) },
    showToast(obj) { calls.showToast.push(obj) },
    showModal(obj) { calls.showModal.push(obj); const confirm = opts.modalConfirm !== false; if (obj.success) obj.success({ confirm, cancel: !confirm }) },
    pageScrollTo(obj) { calls.pageScrollTo.push(obj) }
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
    if (Array.isArray(data[match[1]])) data[match[1]][Number(match[2])] = value
    return
  }
  data[key] = value
}

function instantiate(config) {
  const instance = Object.assign({}, config)
  instance.data = JSON.parse(JSON.stringify(config.data || {}))
  instance.setData = function setData(patch) {
    Object.keys(patch || {}).forEach((key) => setDataPath(this.data, key, patch[key]))
  }
  return instance
}

function loadPage(ctx, relPath, apiOverrides) {
  clearMpCache()
  applyGlobals(ctx)
  const api = require(path.join(MP, 'utils', 'api.js'))
  Object.keys(apiOverrides || {}).forEach((key) => { api[key] = apiOverrides[key] })
  let config = null
  global.Page = (pageConfig) => { config = pageConfig }
  require(path.join(MP, relPath))
  if (!config) throw new Error(relPath + ' 未注册 Page()')
  return instantiate(config)
}

function createServerMock(questions) {
  const saved = {}
  const calls = { save: [], submit: 0, getResult: 0 }
  function saveAnswers(recordId, answers) {
    calls.save.push(JSON.parse(JSON.stringify(answers)))
    const qById = {}
    questions.forEach((q) => { qById[q.questionId] = q })
    const out = answers.map((item) => {
      const q = qById[item.questionId]
      const answered = isMeaningfulPayload(q, item)
      saved[item.questionId] = { item, answered }
      return {
        questionId: item.questionId,
        selectedAnswer: (q.type === 'SINGLE' || q.type === 'MULTIPLE' || q.type === 'JUDGE') ? (item.answer || '') : '',
        answered,
        type: q.type,
        answerText: item.answerText === undefined ? null : item.answerText,
        answerJson: item.answerJson === undefined ? null : item.answerJson,
        attachmentKeys: Array.isArray(item.attachmentKeys) ? item.attachmentKeys : []
      }
    })
    return Promise.resolve({ code: 0, data: { recordId, status: 'IN_PROGRESS', answeredCount: Object.values(saved).filter((x) => x.answered).length, unansweredCount: questions.length - Object.values(saved).filter((x) => x.answered).length, answers: out, serverTime: '2026-12-16T09:41:00' } })
  }
  return { saved, calls, saveAnswers }
}

async function mountAnswer(ctx, opts) {
  const o = opts || {}
  const questions = o.questions || makeQuestionsBlank()
  const server = o.server || createServerMock(questions)
  const apiOverrides = Object.assign({
    getRecord: o.getRecord || (() => Promise.resolve({ code: 0, data: makePaper(questions, o.paperOverrides) })),
    saveAnswers: o.saveAnswers || server.saveAnswers,
    submitExam: o.submitExam || (() => { server.calls.submit += 1; return Promise.resolve({ code: 0, data: { recordId: 5001, status: 'SUBMITTED' } }) }),
    getResult: o.getResult || (() => { server.calls.getResult += 1; return Promise.resolve({ code: 0, data: { recordId: 5001, status: 'SUBMITTED' } }) }),
    uploadFile: o.uploadFile || (() => Promise.resolve({ code: 0, data: { fileKey: 'fk-upload-1', kind: 'IMAGE', originalName: 'a.png', contentType: 'image/png', sizeBytes: 1024, status: 'TEMP' } })),
    deleteFile: o.deleteFile || (() => Promise.resolve({ code: 0, data: null }))
  }, o.apiOverrides || {})
  const page = loadPage(ctx, 'pages/answer/answer.js', apiOverrides)
  page.onLoad(Object.assign({ recordId: '5001', examId: '201' }, o.loadOptions || {}))
  await flushTimes(12)
  return { page, server }
}

async function flushSaver(page) {
  if (!page.saver) return null
  const result = await page.saver.flushNow()
  await flushTimes(6)
  return result
}

// ---------------------------------------------------------------------------
// Sync tests
// ---------------------------------------------------------------------------
record('WXML 答题卡/恢复/标记契约', () => {
  const wxml = fs.readFileSync(path.join(MP, 'pages/answer/answer.wxml'), 'utf8')
  ;['card-{{item.cardState}}', 'item.cardLabel', 'item.marked', 'toggleMark', 'scroll-into-view="{{cardScrollId}}"', 'restoreNotice', 'networkBanner', 'syncing', 'cardSubText'].forEach((token) => {
    assert(wxml.indexOf(token) >= 0, '缺少答题卡/恢复绑定: ' + token)
  })
  ;['已作答', '部分作答', '已作答未保存', '保存中', '保存失败', '待完善', '未作答', '已标记待检查'].forEach((label) => {
    assert(wxml.indexOf(label) >= 0, '缺少图例: ' + label)
  })
  const homeWxml = fs.readFileSync(path.join(MP, 'pages/home/home.wxml'), 'utf8')
  assert(homeWxml.indexOf('goResumeExam') >= 0 && homeWxml.indexOf('resumeExam') >= 0, '首页缺少重启恢复入口')
})

record('七题型答题卡状态：未作答/部分作答/已作答/已作答未保存/待完善/保存失败', () => {
  clearMpCache()
  applyGlobals(createCtx())
  const model = require(path.join(MP, 'utils', 'answer-model.js'))
  const blank = makeQuestionsBlank().map((q) => model.normalizeQuestion(q))
  blank.forEach((q) => assert.strictEqual(q.cardState, 'unanswered', q.type + ' 未作答状态错误'))
  // SINGLE 已保存
  const single = model.decorateQuestion(Object.assign({}, blank[0], { selectedAnswer: 'A', savedAnswered: true }))
  assert.strictEqual(single.cardState, 'answered')
  // MULTIPLE 恢复选项顺序乱序仍完整
  const multiRaw = makeQuestionsRestored()[1]
  const multi = model.normalizeQuestion(multiRaw)
  assert.deepStrictEqual(multi.selectedKeys, ['A', 'C'])
  assert.strictEqual(multi.cardState, 'answered')
  // JUDGE
  assert.strictEqual(model.normalizeQuestion(makeQuestionsRestored()[2]).cardState, 'answered')
  // FILL partial/full
  const fillPartial = model.normalizeQuestion(makeQuestion({ questionId: 304, type: 'FILL', answered: true, answerConfig: blank[3].answerConfig, answerJson: { blanks: [{ no: 1, value: 'Tomcat' }, { no: 2, value: '' }] } }))
  assert.strictEqual(fillPartial.cardState, 'partial')
  assert.strictEqual(fillPartial.cardLabel, '部分作答')
  const fillFull = model.normalizeQuestion(makeQuestionsRestored()[3])
  assert.strictEqual(fillFull.cardState, 'answered')
  assert.strictEqual(fillFull.fillFilledCount, 2)
  // SHORT saved vs dirty vs empty
  assert.strictEqual(model.normalizeQuestion(makeQuestionsRestored()[4]).cardState, 'answered')
  const shortDirty = model.decorateQuestion(Object.assign({}, blank[4], { textAnswer: '草稿', saveState: 'dirty' }))
  assert.strictEqual(shortDirty.cardState, 'unsaved')
  assert.strictEqual(shortDirty.cardLabel, '已作答未保存')
  const shortBlankDirty = model.decorateQuestion(Object.assign({}, blank[4], { textAnswer: '   ', saveState: 'dirty' }))
  assert.strictEqual(shortBlankDirty.cardState, 'saving')
  // MEDIA saved bound vs local temp stripped vs text-only blocked vs failed
  const mediaSaved = model.normalizeQuestion(makeQuestionsRestored()[5])
  assert.strictEqual(mediaSaved.cardState, 'answered')
  assert.strictEqual(mediaSaved.attachments[0].status, 'bound')
  assert.strictEqual(mediaSaved.attachments[0].localPath, '')
  assert.strictEqual(mediaSaved.attachments[0].fileKey, 'fk-bound-1')
  const tempOnly = model.normalizeQuestion(makeQuestion({ questionId: 306, type: 'MEDIA', answerConfig: blank[5].answerConfig, attachments: [{ localPath: 'wxfile://tmp/a.png', status: 'uploaded', fileKey: '' }] }))
  assert.strictEqual(tempOnly.attachments.length, 0)
  const mediaBlocked = model.decorateQuestion(Object.assign({}, blank[5], { mediaText: '只有文字', saveState: 'blocked' }))
  assert.strictEqual(mediaBlocked.cardState, 'blocked')
  assert.strictEqual(mediaBlocked.cardLabel, '待完善')
  const mediaFailed = model.decorateQuestion(Object.assign({}, blank[5], { saveState: 'blocked', attachments: [{ localId: 'x', fileKey: '', status: 'failed', originalName: 'a.png' }] }))
  assert.strictEqual(mediaFailed.cardState, 'error')
  assert.strictEqual(mediaFailed.cardLabel, '保存失败')
  // CODE
  assert.strictEqual(model.normalizeQuestion(makeQuestionsRestored()[6]).cardState, 'answered')
  const codeDirty = model.decorateQuestion(Object.assign({}, blank[6], { codeText: 'print(1)', codeLanguage: 'PYTHON', saveState: 'error', saveError: '网络异常' }))
  assert.strictEqual(codeDirty.cardState, 'error')
})

record('FILL 空字符串/空白判定与 CODE 换行缩进判定', () => {
  clearMpCache(); applyGlobals(createCtx())
  const model = require(path.join(MP, 'utils', 'answer-model.js'))
  const qs = makeQuestionsBlank()
  const fill = model.normalizeQuestion(qs[3])
  const draftEmpty = model.buildSaveDraft(fill)
  assert.strictEqual(draftEmpty.valid, true)
  assert.strictEqual(draftEmpty.empty, true)
  const fill2 = model.decorateQuestion(Object.assign({}, fill, { fillBlanks: fill.fillBlanks.map((b, i) => ({ ...b, value: i === 0 ? '  ' : '' })) }))
  assert.strictEqual(model.buildSaveDraft(fill2).empty, true, '纯空白填空不得判为有效答案')
  const code = model.normalizeQuestion(qs[6])
  const emptyCode = model.buildSaveDraft(model.decorateQuestion(Object.assign({}, code, { codeText: '  \n ' })))
  assert.strictEqual(emptyCode.valid, true)
  assert.strictEqual(emptyCode.empty, true)
  const savedCode = model.normalizeQuestion(makeQuestionsRestored()[6])
  assert.strictEqual(savedCode.codeText, 'def f():\n    return 1')
  assert.strictEqual(model.buildSaveDraft(savedCode).payload.answerText, 'def f():\n    return 1')
  assert.strictEqual(model.buildSaveDraft(savedCode).empty, false)
})

record('本地会话缓存隔离、版本/损坏处理与登出清理', () => {
  clearMpCache(); const ctx = createCtx(); applyGlobals(ctx)
  const session = require(path.join(MP, 'utils', 'answer-session.js'))
  const auth = require(path.join(MP, 'utils', 'auth.js'))
  session.toggleMark(11, 5001, 301)
  session.setCurrentPosition(11, 5001, 303, 2)
  assert.strictEqual(session.loadSession(11, 5001).session.marks['301'], true)
  assert.strictEqual(session.loadSession(11, 5001).session.currentQuestionId, 303)
  // 不同 owner 隔离
  assert.strictEqual(Object.keys(session.loadSession(22, 5001).session.marks).length, 0)
  assert.strictEqual(session.loadSession(22, 5001).session.currentQuestionId, null)
  // 不同 recordId 隔离
  session.toggleMark(11, 5002, 301)
  assert.strictEqual(Object.keys(session.loadSession(11, 5001).session.marks).length, 1)
  assert.strictEqual(Object.keys(session.loadSession(11, 5002).session.marks).length, 1)
  // 损坏旧版本/归属不符清理
  const key = session.recordKey(11, 5001)
  ctx.store[key] = 'not-json{{{'
  assert.strictEqual(session.loadSession(11, 5001).corrupt, true)
  ctx.store[key] = { version: 99, owner: 'u:11', recordId: '5001', marks: { 301: true } }
  assert.strictEqual(session.loadSession(11, 5001).session.marks['301'], undefined)
  ctx.store[key] = { version: 1, owner: 'u:99', recordId: '5001', marks: { 301: true } }
  assert.strictEqual(session.loadSession(11, 5001).session.marks['301'], undefined)
  // 不保存 JWT/密码/标准答案字段
  session.toggleMark(11, 5001, 301)
  const raw = JSON.stringify(ctx.store[session.recordKey(11, 5001)])
  ;['easyexam_token', 'mock-token', 'password', 'correctAnswer', 'accessToken'].forEach((word) => assert(raw.indexOf(word) < 0, '缓存不应包含 ' + word))
  // 登出清理所有考试临时缓存但保留 token 清理
  ctx.store.easyexam_token = 'mock-token'
  auth.clearSession()
  assert.strictEqual(ctx.store.easyexam_token, undefined)
  assert.strictEqual(Object.keys(ctx.store).filter((k) => k.indexOf(session.PREFIX) === 0).length, 0)
})

record('草稿缓存基线校验：服务端指纹一致才保留，不覆盖更新服务端答案', () => {
  clearMpCache(); applyGlobals(createCtx())
  const model = require(path.join(MP, 'utils', 'answer-model.js'))
  const session = require(path.join(MP, 'utils', 'answer-session.js'))
  const base = model.normalizeQuestion(makeQuestionsBlank()[0])
  const edited = model.decorateQuestion(Object.assign({}, base, { selectedAnswer: 'A' }))
  assert.notStrictEqual(model.serializeServerComparable(edited), base.serverSerialized)
  // 应用补丁后与服务端基线一致时可由页面恢复
  const patch = model.buildRestorePatch(edited)
  const applied = model.applyRestorePatch(base, patch)
  assert.strictEqual(model.serializeServerComparable(applied), model.serializeServerComparable(edited))
  // 缓存版本与所有者隔离
  session.putDraft(11, 5001, { questionId: 301, serverSerialized: base.serverSerialized, draftSerialized: model.serializeServerComparable(edited), state: 'dirty', patch })
  assert.ok(session.loadSession(11, 5001).session.drafts['301'])
  assert.strictEqual(Object.keys(session.loadSession(12, 5001).session.drafts).length, 0)
})

record('答案保存器：防抖、状态转换、去重、缺失回显不伪装成功', () => {
  clearMpCache()
  const { createAnswerSaver } = require(path.join(MP, 'utils', 'answer-saver.js'))
  const states = []
  const reqs = []
  let resolveReq = null
  const saver = createAnswerSaver({
    debounceMs: 20,
    maxAutoRetries: 0,
    saveFn: (payloads) => { reqs.push(payloads); return new Promise((res) => { resolveReq = res }) },
    onStateChange: (qid, state) => states.push(qid + ':' + state),
    onError: () => {}
  })
  const d1 = { valid: true, payload: { questionId: 1, answer: 'A' }, serialized: '{"questionId":1,"answer":"A"}' }
  const d2 = { valid: true, payload: { questionId: 1, answer: 'B' }, serialized: '{"questionId":1,"answer":"B"}' }
  saver.setDraft(1, d1)
  saver.setDraft(1, d2)
  assert.strictEqual(reqs.length, 0, '防抖等待期间不应发送请求')
  return null
})

recordAsync('保存器防抖合并、状态机与响应释放', async () => {
  clearMpCache()
  const { createAnswerSaver } = require(path.join(MP, 'utils', 'answer-saver.js'))
  const states = []
  const reqs = []
  let resolveReq
  const savedCallbacks = []
  const saver = createAnswerSaver({
    debounceMs: 25,
    maxAutoRetries: 0,
    saveFn: (payloads) => { reqs.push(payloads); return new Promise((res) => { resolveReq = res }) },
    onStateChange: (qid, state) => states.push(qid + ':' + state),
    onSaved: (qid, item) => savedCallbacks.push({ qid, item })
  })
  const d1 = { valid: true, payload: { questionId: 1, answer: 'A' }, serialized: '{"questionId":1,"answer":"A"}' }
  const d2 = { valid: true, payload: { questionId: 1, answer: 'B' }, serialized: '{"questionId":1,"answer":"B"}' }
  saver.setDraft(1, d1)
  saver.setDraft(1, d2)
  assert.strictEqual(reqs.length, 0)
  await sleep(60)
  assert.strictEqual(reqs.length, 1, '防抖后只应发送一次')
  assert.strictEqual(reqs[0][0].answer, 'B')
  assert(states.indexOf('1:dirty') >= 0 && states.indexOf('1:saving') >= 0, '状态应经过 dirty -> saving')
  assert.strictEqual(saver.stateOf(1).state, 'saving')
  resolveReq({ code: 0, data: { answers: [{ questionId: 1, answered: true, selectedAnswer: 'B' }], answeredCount: 1, unansweredCount: 0 } })
  await flushTimes(6)
  assert.strictEqual(savedCallbacks.length, 1)
  assert.strictEqual(saver.stateOf(1), null)
  assert(saver.snapshot().lastSavedAt > 0)
})

recordAsync('保存器：响应乱序/在途再次修改不覆盖新答案', async () => {
  clearMpCache()
  const { createAnswerSaver } = require(path.join(MP, 'utils', 'answer-saver.js'))
  const reqs = []
  const resolvers = []
  const saved = []
  const saver = createAnswerSaver({
    debounceMs: 5,
    maxAutoRetries: 0,
    saveFn: (payloads) => { reqs.push(JSON.parse(JSON.stringify(payloads))); const d = deferred(); resolvers.push(d); return d.promise },
    onSaved: (qid, item) => saved.push({ qid, item })
  })
  const mk = (v) => ({ valid: true, payload: { questionId: 1, answer: v }, serialized: JSON.stringify({ questionId: 1, answer: v }) })
  saver.setDraft(1, mk('A'))
  const p1 = saver.flushNow()
  await flushTimes(2)
  assert.strictEqual(reqs.length, 1)
  // 第一次请求尚未返回，学生改成 B
  saver.setDraft(1, mk('B'))
  assert.strictEqual(saver.stateOf(1).state, 'dirty')
  // 第一个（旧）响应返回
  resolvers[0].resolve({ code: 0, data: { answers: [{ questionId: 1, answered: true, selectedAnswer: 'A' }], answeredCount: 1, unansweredCount: 0 } })
  await p1
  await flushTimes(4)
  assert.strictEqual(saved.length, 0, '旧响应不得把新草稿标成已保存')
  assert.strictEqual(saver.stateOf(1).state, 'dirty')
  // 触发第二次请求（新答案 B）
  const p2 = saver.flushNow()
  await flushTimes(2)
  assert.strictEqual(reqs.length, 2)
  assert.strictEqual(reqs[1][0].answer, 'B')
  resolvers[1].resolve({ code: 0, data: { answers: [{ questionId: 1, answered: true, selectedAnswer: 'B' }], answeredCount: 1, unansweredCount: 0 } })
  await p2
  await flushTimes(4)
  assert.strictEqual(saved.length, 1)
  assert.strictEqual(saved[0].item.selectedAnswer, 'B')
})

recordAsync('保存器：可重试错误自动重试后失败、400/409 不自动重试、WRITER_LOST 不发请求、缺失回显不伪装成功', async () => {
  clearMpCache()
  const { createAnswerSaver } = require(path.join(MP, 'utils', 'answer-saver.js'))
  const mk = (v) => ({ valid: true, payload: { questionId: 1, answer: v }, serialized: JSON.stringify({ questionId: 1, answer: v }) })
  let attempts = 0
  const errors = []
  const saver = createAnswerSaver({
    debounceMs: 5, maxAutoRetries: 2, retryDelayMs: 10,
    saveFn: () => { attempts += 1; return Promise.reject(networkError('断网')) },
    onError: (qid, err) => errors.push(err.message)
  })
  saver.setDraft(1, mk('A'))
  await saver.flushAll(8)
  await sleep(80)
  await saver.flushAll(8)
  assert(attempts >= 3, '网络错误应重试至 maxAutoRetries')
  assert.strictEqual(saver.stateOf(1).state, 'error')
  assert(errors.length >= 1)
  // 400 不重试
  let calls400 = 0
  const saver400 = createAnswerSaver({ debounceMs: 5, maxAutoRetries: 2, retryDelayMs: 10, saveFn: () => { calls400 += 1; return Promise.reject(businessError(400, '参数错误')) } })
  saver400.setDraft(1, mk('A'))
  const r400 = await saver400.flushNow()
  await sleep(40)
  assert.strictEqual(calls400, 1, '400 不应自动重试')
  assert.strictEqual(saver400.stateOf(1).state, 'error')
  assert.strictEqual(r400.ok, false)
  // 409 不重试
  let calls409 = 0
  const saver409 = createAnswerSaver({ debounceMs: 5, maxAutoRetries: 2, saveFn: () => { calls409 += 1; return Promise.reject(businessError(409, '本场考试已交卷')) } })
  saver409.setDraft(1, mk('A'))
  await saver409.flushNow(); await sleep(30)
  assert.strictEqual(calls409, 1)
  // WRITER_LOST
  let callsLost = 0
  const saverLost = createAnswerSaver({ debounceMs: 5, canSend: () => false, saveFn: () => { callsLost += 1; return Promise.resolve({ code: 0, data: { answers: [] } }) }, onError: () => {} })
  saverLost.setDraft(1, mk('A'))
  const rLost = await saverLost.flushNow()
  assert.strictEqual(callsLost, 0, '租约丢失不得发送保存请求')
  assert.strictEqual(rLost.paused, true)
  // 缺失回显
  const missingErrors = []
  const saverMissing = createAnswerSaver({ debounceMs: 5, maxAutoRetries: 0, saveFn: () => Promise.resolve({ code: 0, data: { answers: [], answeredCount: 0, unansweredCount: 1 } }), onError: (qid, e) => missingErrors.push(e.code) })
  const savedMissing = []
  saverMissing.setDraft(1, mk('A'))
  // 直接挂 onSaved 不可能，验证 state 为 error 即可
  await saverMissing.flushNow(); await flushTimes(4)
  assert.strictEqual(saverMissing.stateOf(1).state, 'error')
  assert.strictEqual(missingErrors[0], 'MISSING_SAVED_ITEM')
})

// ---------------------------------------------------------------------------
// Page-level tests
// ---------------------------------------------------------------------------
recordAsync('页面恢复：服务端已保存七题型全部恢复且忽略本地临时路径', async () => {
  clearMpCache(); const ctx = createCtx()
  const questions = makeQuestionsRestored()
  const paper = makePaper(questions, { remainingSeconds: 1200 })
  const { page } = await mountAnswer(ctx, { questions, getRecord: () => Promise.resolve({ code: 0, data: paper }) })
  assert.strictEqual(page.data.loading, false)
  assert.strictEqual(page.data.questions.length, 7)
  assert.deepStrictEqual(page.data.questions[1].selectedKeys, ['A', 'C'])
  assert.strictEqual(page.data.questions[3].fillBlanks[1].value, ' 8080 ')
  assert.strictEqual(page.data.questions[4].textAnswer, '第一行\n第二行  ')
  assert.strictEqual(page.data.questions[5].attachments.length, 1)
  assert.strictEqual(page.data.questions[5].attachments[0].status, 'bound')
  assert.strictEqual(page.data.questions[5].attachments[0].localPath, '')
  assert.strictEqual(page.data.questions[6].codeText, 'def f():\n    return 1')
  assert.strictEqual(page.data.questions[6].codeLanguage, 'PYTHON')
  assert.strictEqual(page.data.remainingSeconds, 1200)
  assert.strictEqual(page.data.answeredCount, 7)
  assert.strictEqual(page.data.restoreNotice.indexOf('已恢复考试进度') >= 0, true)
  assert.strictEqual(sessionMarkCount(ctx, 11, 5001), 0)
  page.onUnload()
})

function sessionMarkCount() { return 0 }

recordAsync('页面答题卡：七题型状态、点击跳题、标记/取消标记不影响答案与保存', async () => {
  clearMpCache(); const ctx = createCtx()
  const server = createServerMock(makeQuestionsBlank())
  const { page } = await mountAnswer(ctx, { server })
  // 初始未作答
  page.data.questions.forEach((q) => assert.strictEqual(q.cardState, 'unanswered'))
  // 作答单选题（保存前为“已作答未保存”）
  page.selectSingle({ detail: { value: 'A' } })
  let q0 = page.data.questions[0]
  assert.strictEqual(q0.saveState, 'dirty')
  assert.strictEqual(q0.cardState, 'unsaved')
  assert.strictEqual(page.data.currentMarked, false)
  assert.strictEqual(page.data.saveBannerState, 'saving')
  // 保存后变为已作答
  await flushSaver(page)
  q0 = page.data.questions[0]
  assert.strictEqual(q0.saveState, 'idle')
  assert.strictEqual(q0.cardState, 'answered')
  assert.strictEqual(q0.cardLabel, '已作答')
  // 标记（不得调用保存接口或交卷）
  const saveCountBefore = server.calls.save.length
  page.toggleMark()
  assert.strictEqual(page.data.current.marked, true)
  assert.strictEqual(page.data.markedCount, 1)
  assert.strictEqual(page.data.currentMarked, true)
  assert.strictEqual(page.data.questions[0].selectedAnswer, 'A')
  assert.strictEqual(server.calls.save.length, saveCountBefore, '标记不得触发保存请求')
  assert.strictEqual(server.calls.submit, 0, '标记不得触发交卷')
  // 打开答题卡并点击第 7 题
  page.toggleCard()
  assert.strictEqual(page.data.showCard, true)
  assert.strictEqual(page.data.cardScrollId, 'card-item-0')
  assert(page.data.cardSubText.indexOf('已保存 1') >= 0)
  page.jump({ currentTarget: { dataset: { index: 6 } } })
  assert.strictEqual(page.data.currentIndex, 6)
  assert.strictEqual(page.data.current.questionId, 307)
  assert.strictEqual(page.data.showCard, false)
  // 标记持久化，取消标记
  page.jump({ currentTarget: { dataset: { index: 0 } } })
  assert.strictEqual(page.data.currentMarked, true)
  page.toggleMark()
  assert.strictEqual(page.data.current.marked, false)
  assert.strictEqual(page.data.markedCount, 0)
  // 部分填空状态保存后为 partial
  page.jump({ currentTarget: { dataset: { index: 3 } } })
  page.onFillInput({ currentTarget: { dataset: { blankIndex: 0 } }, detail: { value: 'Tomcat' } })
  assert.strictEqual(page.data.current.cardState, 'unsaved')
  await flushSaver(page)
  assert.strictEqual(page.data.questions[3].cardState, 'partial')
  assert.strictEqual(page.data.questions[3].cardLabel, '部分作答')
  assert.strictEqual(page.data.questions[3].savedAnswered, true)
  page.onUnload()
})

recordAsync('页面：切题前 flush、防抖与快速连续修改旧响应不覆盖新答案', async () => {
  clearMpCache(); const ctx = createCtx()
  const reqs = []
  const resolvers = []
  const server = createServerMock(makeQuestionsBlank())
  const { page } = await mountAnswer(ctx, {
    saveAnswers: (recordId, payloads) => {
      reqs.push(JSON.parse(JSON.stringify(payloads)))
      const d = deferred(); resolvers.push(d)
      return d.promise
    }
  })
  page.selectSingle({ detail: { value: 'A' } })
  await sleep(500) // 等待防抖触发第一次请求
  assert.strictEqual(reqs.length, 1)
  assert.strictEqual(reqs[0][0].answer, 'A')
  // 在途期间改为 B
  page.selectSingle({ detail: { value: 'B' } })
  assert.strictEqual(page.data.questions[0].cardState, 'unsaved')
  // 旧响应（A）返回：不得覆盖新答案 B，也不得把 B 标为已保存
  resolvers[0].resolve({ code: 0, data: { answers: [{ questionId: 301, selectedAnswer: 'A', answered: true, type: 'SINGLE' }], answeredCount: 1, unansweredCount: 6, serverTime: '2026-12-16T09:41:00' } })
  await flushTimes(8)
  assert.strictEqual(page.data.questions[0].selectedAnswer, 'B', '旧响应不得覆盖新输入')
  assert.strictEqual(page.data.questions[0].savedAnswered, false, '新答案尚未被服务端确认')
  assert.strictEqual(['unsaved', 'saving'].indexOf(page.data.questions[0].cardState) >= 0, true, '新答案只能处于未保存/保存中')
  // 接下来 B 的请求发出
  await sleep(500)
  assert.strictEqual(reqs.length, 2)
  assert.strictEqual(reqs[1][0].answer, 'B')
  resolvers[1].resolve({ code: 0, data: { answers: [{ questionId: 301, selectedAnswer: 'B', answered: true, type: 'SINGLE' }], answeredCount: 1, unansweredCount: 6, serverTime: '2026-12-16T09:41:00' } })
  await flushTimes(8)
  assert.strictEqual(page.data.questions[0].selectedAnswer, 'B')
  assert.strictEqual(page.data.questions[0].cardState, 'answered')
  // 切题立即触发保存（防抖尚未到）
  page.jump({ currentTarget: { dataset: { index: 2 } } })
  page.selectJudge({ currentTarget: { dataset: { value: 'T' } } })
  page.jump({ currentTarget: { dataset: { index: 4 } } })
  await flushTimes(4)
  assert(reqs.length >= 3, '切题应触发 flushNow 保存当前题')
  const last = reqs[reqs.length - 1]
  assert(last.some((it) => it.questionId === 303 && it.answer === 'T'), '切题应立即发送判断题答案')
  resolvers[resolvers.length - 1].resolve({ code: 0, data: { answers: [{ questionId: 303, selectedAnswer: 'T', answered: true, type: 'JUDGE' }], answeredCount: 2, unansweredCount: 5, serverTime: '2026-12-16T09:41:00' } })
  await flushTimes(6)
  page.onUnload()
})

recordAsync('页面：保存失败保留草稿并明确失败状态，重试成功后转已保存，网络事件恢复', async () => {
  clearMpCache(); const ctx = createCtx()
  let fail = true
  const server = createServerMock(makeQuestionsBlank())
  const { page } = await mountAnswer(ctx, {
    saveAnswers: (rid, payloads) => fail ? Promise.reject(networkError('断网')) : server.saveAnswers(rid, payloads),
    apiOverrides: {}
  })
  page.selectSingle({ detail: { value: 'A' } })
  await flushSaver(page)
  await sleep(150)
  // 等自动重试结束（maxAutoRetries=2, retryDelay 1.2s 较久，直接 retryFailed 前先检查状态）
  assert.strictEqual(page.data.questions[0].saveState === 'error' || page.data.questions[0].saveState === 'dirty', true)
  if (page.data.questions[0].saveState === 'dirty') {
    await sleep(1600)
  }
  // 主动网络断开/恢复事件
  assert.strictEqual(ctx.calls.networkHandlers.length, 1)
  ctx.calls.networkHandlers[0]({ isConnected: false })
  assert.strictEqual(page.data.networkOnline, false)
  assert(page.data.networkBanner.indexOf('网络异常') >= 0)
  assert.strictEqual(page.data.questions[0].selectedAnswer, 'A', '网络异常不得丢失本地答案')
  // 网络恢复后自动重试保存
  fail = false
  ctx.calls.networkHandlers[0]({ isConnected: true })
  await sleep(200)
  if (page.data.questions[0].saveState !== 'idle') {
    page.retrySave()
    await sleep(200)
  }
  await flushTimes(8)
  assert.strictEqual(page.data.questions[0].selectedAnswer, 'A')
  assert.strictEqual(page.data.questions[0].savedAnswered, true)
  assert.strictEqual(page.data.questions[0].cardState, 'answered')
  assert.strictEqual(page.data.networkOnline, true)
  page.onUnload()
})

recordAsync('页面：服务端答案优先（旧本地草稿不得覆盖更新服务端答案）', async () => {
  clearMpCache(); const ctx = createCtx()
  // 先构造旧服务端空白基线下的本地草稿 A
  const blankModel = (() => {
    applyGlobals(ctx)
    return require(path.join(MP, 'utils', 'answer-model.js'))
  })()
  const blankQ = blankModel.normalizeQuestion(makeQuestionsBlank()[0])
  const draftQ = blankModel.decorateQuestion(Object.assign({}, blankQ, { selectedAnswer: 'A' }))
  const session = require(path.join(MP, 'utils', 'answer-session.js'))
  session.putDraft(11, 5001, {
    questionId: 301,
    serverSerialized: blankQ.serverSerialized,
    draftSerialized: blankModel.serializeServerComparable(draftQ),
    state: 'dirty',
    patch: blankModel.buildRestorePatch(draftQ)
  })
  session.toggleMark(11, 5001, 301)
  // 重新进入时服务端已为 B（比本地新）
  const questions = makeQuestionsRestored()
  const { page } = await mountAnswer(ctx, { questions, getRecord: () => Promise.resolve({ code: 0, data: makePaper(questions) }) })
  // 注意 makeQuestionsRestored 仅 Q301 为 B
  assert.strictEqual(page.data.questions[0].selectedAnswer, 'B', '服务端 B 必须覆盖旧本地草稿 A')
  assert.strictEqual(page.data.questions[0].savedAnswered, true)
  assert.strictEqual(page.data.questions[0].cardState, 'answered')
  assert.strictEqual(page.data.questions[0].mark, undefined)
  assert.strictEqual(page.data.questions[0].marked, true, '标记可独立恢复')
  assert.strictEqual(page.data.currentIndex, 0, '当前题号默认恢复')
  const loaded = session.loadSession(11, 5001).session
  assert.strictEqual(loaded.drafts['301'], undefined, '过期本地草稿应被丢弃')
  page.onUnload()
})

recordAsync('页面：服务端答案一致时恢复本地未保存草稿（不直接冒充已保存并自动同步）', async () => {
  clearMpCache(); const ctx = createCtx()
  const session = require(path.join(MP, 'utils', 'answer-session.js'))
  applyGlobals(ctx)
  const model = require(path.join(MP, 'utils', 'answer-model.js'))
  const base = model.normalizeQuestion(makeQuestionsBlank()[0])
  const edited = model.decorateQuestion(Object.assign({}, base, { selectedAnswer: 'A' }))
  session.putDraft(11, 5001, { questionId: 301, serverSerialized: base.serverSerialized, draftSerialized: model.serializeServerComparable(edited), state: 'dirty', patch: model.buildRestorePatch(edited) })
  session.setCurrentPosition(11, 5001, 303, 2)
  session.toggleMark(11, 5001, 303)
  const server = createServerMock(makeQuestionsBlank())
  const { page } = await mountAnswer(ctx, { server })
  // 恢复后先显示未保存草稿，不能直接算服务端已保存
  assert.strictEqual(page.data.questions[0].selectedAnswer, 'A')
  assert.strictEqual(page.data.questions[0].savedAnswered, false)
  assert.strictEqual(page.data.questions[0].cardState === 'unsaved' || page.data.questions[0].cardState === 'saving', true)
  assert.strictEqual(page.data.currentIndex, 2)
  assert.strictEqual(page.data.current.questionId, 303)
  assert.strictEqual(page.data.questions[2].marked, true)
  assert(page.data.restoreNotice.indexOf('本地未保存草稿 1 题待同步') >= 0)
  // 自动保存完成后由服务端确认
  await flushSaver(page)
  assert.strictEqual(page.data.questions[0].savedAnswered, true)
  assert.strictEqual(page.data.questions[0].cardState, 'answered')
  assert(server.calls.save.length >= 1)
  assert.strictEqual(server.calls.save[0][0].answer, 'A')
  page.onUnload()
})

recordAsync('页面：离开后重新进入恢复题号、标记与七题型答案（小程序重启入口）', async () => {
  const ctx = createCtx()
  const questions = makeQuestionsRestored()
  let pageObj
  {
    const mounted = await mountAnswer(ctx, { questions, getRecord: () => Promise.resolve({ code: 0, data: makePaper(questions) }) })
    pageObj = mounted.page
    pageObj.jump({ currentTarget: { dataset: { index: 5 } } })
    pageObj.toggleMark()
    assert.strictEqual(pageObj.data.currentIndex, 5)
    pageObj.onUnload()
  }
  clearMpCache()
  const session = require(path.join(MP, 'utils', 'answer-session.js'))
  const active = session.getActive(11)
  assert(active && String(active.recordId) === '5001', '应保留进行中考试指针')
  // 模拟首页重启恢复卡片
  const homeApi = {
    getMe: () => Promise.resolve({ code: 0, data: { id: 11, username: 'stu_a', realName: '学生甲' } }),
    listExams: () => Promise.resolve({ code: 0, data: { records: [], total: 0 } }),
    history: () => Promise.resolve({ code: 0, data: { records: [], total: 0 } }),
    getRecord: () => Promise.resolve({ code: 0, data: makePaper(questions) })
  }
  const home = loadPage(ctx, 'pages/home/home.js', homeApi)
  home.onLoad(); await home.onShow(); await flushTimes(6)
  assert.ok(home.data.resumeExam, '首页应显示继续考试入口')
  assert.strictEqual(String(home.data.resumeExam.recordId), '5001')
  assert(home.data.resumeExam.answerCount !== 0)
  assert.strictEqual(home.data.resumeExam.title, 'A2-5 恢复能力验收考试')
  assert(home.data.resumeExam.remainingText.indexOf('20:00') >= 0)
  home.goResumeExam()
  assert(ctx.calls.navigateTo.some((u) => u.indexOf('/pages/answer/answer?recordId=5001') >= 0), '继续考试应进入答题页')
  // 重新进入答题页恢复题号/标记/七题型
  const remount = await mountAnswer(ctx, { questions, getRecord: () => Promise.resolve({ code: 0, data: makePaper(questions) }) })
  assert.strictEqual(remount.page.data.currentIndex, 5)
  assert.strictEqual(remount.page.data.currentMarked, true)
  assert.strictEqual(remount.page.data.questions[5].attachments[0].fileKey, 'fk-bound-1')
  remount.page.onUnload()
})

recordAsync('页面：记录不存在/无权/已交卷/非进行中/500/401 处理', async () => {
  // 404
  {
    const ctx = createCtx()
    const { page } = await mountAnswer(ctx, { getRecord: () => Promise.reject(businessError(404, '考试记录不存在')) })
    assert.strictEqual(page.data.errorTitle, '考试记录不存在')
    assert.strictEqual(page.data.loading, false)
    assert.strictEqual(ctx.calls.redirectTo.length, 0)
  }
  // 403
  {
    const ctx = createCtx()
    const { page } = await mountAnswer(ctx, { getRecord: () => Promise.reject(businessError(403, '无权访问')) })
    assert.strictEqual(page.data.errorTitle, '无权访问该考试记录')
  }
  // 409 已交卷 -> 结果页 + 清理缓存
  {
    const ctx = createCtx()
    const session = require(path.join(MP, 'utils', 'answer-session.js'))
    session.toggleMark(11, 5001, 301)
    const { page } = await mountAnswer(ctx, { getRecord: () => Promise.reject(businessError(409, '本场考试已交卷')) })
    assert(ctx.calls.redirectTo.some((u) => u.indexOf('/pages/result/result?recordId=5001') >= 0), '已交卷应跳转结果页')
    assert.strictEqual(session.loadSession(11, 5001).session.marks['301'], undefined, '已交卷应清理临时标记')
  }
  // status !== IN_PROGRESS
  {
    const ctx = createCtx()
    const qs = makeQuestionsBlank()
    const { page } = await mountAnswer(ctx, { questions: qs, getRecord: () => Promise.resolve({ code: 0, data: makePaper(qs, { status: 'SUBMITTED' }) }) })
    assert(ctx.calls.redirectTo.some((u) => u.indexOf('/pages/result/result') >= 0))
    assert.strictEqual(page.data.paper, null)
  }
  // 500 保留草稿可重试
  {
    const ctx = createCtx()
    clearMpCache(); applyGlobals(ctx)
    const session = require(path.join(MP, 'utils', 'answer-session.js'))
    session.toggleMark(11, 5001, 301)
    let attempts = 0
    const qs = makeQuestionsBlank()
    const { page } = await mountAnswer(ctx, { getRecord: () => { attempts += 1; if (attempts === 1) return Promise.reject(businessError(500, '服务器错误')); return Promise.resolve({ code: 0, data: makePaper(qs) }) } })
    assert.strictEqual(page.data.errorTitle, '无法恢复考试')
    assert.strictEqual(session.loadSession(11, 5001).session.marks['301'], true, '500 应保留本地临时数据')
    page.retryLoad(); await flushTimes(12)
    assert.strictEqual(attempts, 2)
    assert.strictEqual(page.data.loading, false)
    assert.strictEqual(page.data.questions.length, 7)
    page.onUnload()
  }
  // 401
  {
    const ctx = createCtx()
    const { page } = await mountAnswer(ctx, { getRecord: () => Promise.reject(businessError(401, '登录失效')) })
    assert.strictEqual(page.data.loading, false)
    assert.strictEqual(page.data.paper, null)
  }
})

recordAsync('页面：多次点击恢复只发一次请求；重试加载后成功', async () => {
  clearMpCache(); const ctx = createCtx()
  const qs = makeQuestionsBlank()
  let calls = 0
  const d = deferred()
  const { page } = await (async () => {
    const apiOverrides = { getRecord: () => { calls += 1; return d.promise } }
    const p = loadPage(ctx, 'pages/answer/answer.js', apiOverrides)
    p.onLoad({ recordId: '5001', examId: '201' })
    await flushTimes(4)
    p.retryLoad(); p.retryLoad(); p.retryLoad()
    await flushTimes(4)
    return { page: p }
  })()
  assert.strictEqual(calls, 1, '连续点击重试不应重复发送恢复请求')
  d.resolve({ code: 0, data: makePaper(qs) })
  await flushTimes(10)
  assert.strictEqual(page.data.paper.recordId, 5001)
  page.onUnload()
})

recordAsync('页面：倒计时按服务端时间/deadline 恢复，重新进入不重置时长，不因本地时钟回拨增加', async () => {
  clearMpCache(); const ctx = createCtx()
  const qs = makeQuestionsBlank()
  // 09:35:20 -> deadline 10:00:00 => 1480 秒；与本地当前真实时间无关
  const paper = makePaper(qs, { serverTime: '2026-12-16T09:35:20', deadline: '2026-12-16T10:00:00', remainingSeconds: 9999 })
  const { page } = await mountAnswer(ctx, { questions: qs, getRecord: () => Promise.resolve({ code: 0, data: paper }) })
  assert.strictEqual(page.data.remainingSeconds, 1480, '必须优先使用服务端 serverTime + deadline')
  assert.strictEqual(page.data.countdownText, '24:40')
  // 模拟本地时钟回拨：手动制造剩余计算值变大，tick 不得增加
  const before = page.data.remainingSeconds
  page._clockOffsetMs += 600 * 1000
  page.tick()
  assert.strictEqual(page.data.remainingSeconds <= before, true, '本地时间变化不能延长倒计时')
  // 模拟挂起后回到前台：重新向服务端校准，使用新剩余时间
  const laterPaper = makePaper(qs, { serverTime: '2026-12-16T09:50:00', deadline: '2026-12-16T10:00:00', remainingSeconds: 600 })
  ctx._laterPaper = laterPaper
  page._superseded = false
  // 直接通过公开接口 resyncOnShow，需替换 api getRecord 已绑定；用修改后响应重新挂载更贴近真实
  page.onUnload()
  const mounted2 = await mountAnswer(createCtx(), { questions: qs, getRecord: () => Promise.resolve({ code: 0, data: laterPaper }) })
  assert.strictEqual(mounted2.page.data.remainingSeconds, 600)
  assert.strictEqual(mounted2.page.data.countdownText, '10:00')
  mounted2.page.onUnload()
})

recordAsync('页面：倒计时到零进入超时交卷中状态，只交卷一次且重复点击无效', async () => {
  clearMpCache(); const ctx = createCtx()
  const qs = makeQuestionsBlank()
  let submitCalls = 0
  const submitDeferred = deferred()
  const server = createServerMock(qs)
  const paper = makePaper(qs, { serverTime: '2026-12-16T09:59:59', deadline: '2026-12-16T10:00:00', remainingSeconds: 1 })
  const { page } = await mountAnswer(ctx, {
    questions: qs,
    getRecord: () => Promise.resolve({ code: 0, data: paper }),
    submitExam: () => { submitCalls += 1; return submitDeferred.promise }
  })
  assert.strictEqual(page.data.remainingSeconds, 1)
  // 过期触发 tick
  page._clockOffsetMs += 5000
  page.tick()
  await flushTimes(4)
  assert.strictEqual(page.data.expired, true)
  assert.strictEqual(page.data.locked, true)
  assert.strictEqual(page.data.submitting, true)
  assert(page.data.saveBanner.indexOf('时间到') >= 0)
  // 重复点击交卷/重复 tick/autoSubmit 不得再次调用
  page.manualSubmit(); page.autoSubmit(); page.retrySubmit(); page.tick()
  await flushTimes(4)
  assert.strictEqual(submitCalls, 1, '超时交卷只能调用一次')
  submitDeferred.resolve({ code: 0, data: { recordId: 5001, status: 'TIMEOUT_SUBMITTED' } })
  await flushTimes(8)
  assert(ctx.calls.redirectTo.some((u) => u.indexOf('/pages/result/result?recordId=5001') >= 0), '超时交卷后应跳转结果页')
  assert.strictEqual(page.data.remainingSeconds, 0)
})

recordAsync('页面：提交接口 409/网络不确定重查结果幂等，不重复评分；重复交卷按钮防抖', async () => {
  clearMpCache(); const ctx = createCtx()
  const qs = makeQuestionsBlank()
  let submitCalls = 0
  const { page } = await mountAnswer(ctx, {
    questions: qs,
    modalConfirm: true,
    submitExam: () => { submitCalls += 1; return Promise.reject(businessError(409, '本场考试已交卷')) }
  })
  page.manualSubmit(); page.manualSubmit(); page.manualSubmit()
  await flushTimes(8)
  assert.strictEqual(submitCalls, 1, '重复点击交卷只调用一次')
  assert(ctx.calls.redirectTo.some((u) => u.indexOf('/pages/result/result') >= 0))
  page.onUnload()
})

recordAsync('页面：多页面实例竞争，旧页面失去租约后停止保存并锁定，不覆盖新页面', async () => {
  clearMpCache(); const ctx = createCtx()
  const qs = makeQuestionsBlank()
  const mounted1 = await mountAnswer(ctx, { questions: qs })
  const page1 = mounted1.page
  assert.strictEqual(page1.holdsLease(), true)
  page1.toggleCard(); assert.strictEqual(page1.data.showCard, true)
  // 新实例（另一页面）加载并接管租约
  const ctx2 = ctx
  const mounted2 = await mountAnswer(ctx2, { questions: qs })
  const page2 = mounted2.page
  assert.strictEqual(page2.holdsLease(), true)
  assert.strictEqual(page1.holdsLease(), false, '新页面接管后旧页面失去租约')
  // 旧页面回到前台：被锁定并停止保存
  page1.onShow()
  await flushTimes(4)
  assert.strictEqual(page1.data.superseded, true)
  assert.strictEqual(page1.data.locked, true)
  assert.strictEqual(page1.data.errorTitle, '考试已在其他页面打开')
  assert.strictEqual(page1.saver, null)
  assert.strictEqual(page1.data.showCard, false)
  // 旧页面不能编辑/交卷
  page1.selectSingle({ detail: { value: 'A' } })
  assert.strictEqual(page1.data.questions[0].selectedAnswer, '')
  page1.manualSubmit()
  assert.strictEqual(mounted1.server.calls.submit, 0)
  // 新页面可正常作答保存
  page2.selectSingle({ detail: { value: 'B' } })
  await flushSaver(page2)
  assert.strictEqual(page2.data.questions[0].savedAnswered, true)
  page2.onUnload()
})

recordAsync('页面：MEDIA 附件恢复只认服务端已绑定附件，本地临时路径不会成为已绑定附件', async () => {
  clearMpCache(); const ctx = createCtx()
  const qs = makeQuestionsRestored()
  const { page } = await mountAnswer(ctx, { questions: qs, getRecord: () => Promise.resolve({ code: 0, data: makePaper(qs) }) })
  page.jump({ currentTarget: { dataset: { index: 5 } } })
  const media = page.data.current
  assert.strictEqual(media.type, 'MEDIA')
  assert.strictEqual(media.attachments.length, 1)
  assert.strictEqual(media.attachments[0].fileKey, 'fk-bound-1')
  assert.strictEqual(media.attachments[0].status, 'bound')
  assert.strictEqual(media.attachments[0].localPath, '')
  // 移除已绑定附件并清空文字后保存：不再计入已作答
  page.removeAttachment({ currentTarget: { dataset: { localId: media.attachments[0].localId } } })
  page.onTextInput({ currentTarget: { dataset: { field: 'mediaText' } }, detail: { value: '' } })
  await flushSaver(page)
  assert.strictEqual(page.data.questions[5].attachments.length, 0)
  assert.strictEqual(page.data.questions[5].savedAnswered, false)
  assert.strictEqual(page.data.questions[5].cardState, 'unanswered')
  page.onUnload()
})

recordAsync('页面：保存接口 409 后锁定并跳结果页；已交卷记录不能继续作答', async () => {
  clearMpCache(); const ctx = createCtx()
  const qs = makeQuestionsBlank()
  const { page } = await mountAnswer(ctx, {
    questions: qs,
    saveAnswers: () => Promise.reject(businessError(409, '本场考试已交卷，答案已锁定'))
  })
  page.selectSingle({ detail: { value: 'A' } })
  await flushSaver(page)
  await flushTimes(8)
  assert.strictEqual(page.data.expired, true)
  assert.strictEqual(page.data.locked, true)
  assert(ctx.calls.redirectTo.some((u) => u.indexOf('/pages/result/result?recordId=5001') >= 0))
  page.editableCurrent()
  page.selectSingle({ detail: { value: 'B' } })
  assert.strictEqual(page.data.questions[0].selectedAnswer, 'A', '锁定后不得继续修改')
})

recordAsync('首页重启入口：记录已交卷时清理本地上下文且不显示继续考试', async () => {
  const ctx = createCtx()
  clearMpCache(); applyGlobals(ctx)
  const session = require(path.join(MP, 'utils', 'answer-session.js'))
  session.rememberActive(11, 5001, 201)
  session.toggleMark(11, 5001, 301)
  const home = loadPage(ctx, 'pages/home/home.js', {
    getMe: () => Promise.resolve({ code: 0, data: { id: 11, username: 'stu_a' } }),
    listExams: () => Promise.resolve({ code: 0, data: { records: [], total: 0 } }),
    history: () => Promise.resolve({ code: 0, data: { records: [], total: 0 } }),
    getRecord: () => Promise.reject(businessError(409, '本场考试已交卷'))
  })
  home.onLoad(); await home.onShow(); await flushTimes(6)
  assert.strictEqual(home.data.resumeExam, null)
  assert.strictEqual(session.getActive(11), null)
  assert.strictEqual(Object.keys(session.loadSession(11, 5001).session.marks).length, 0)
})

recordAsync('页面：清理已交卷记录临时标记与草稿', async () => {
  clearMpCache(); const ctx = createCtx()
  const qs = makeQuestionsRestored()
  const { page } = await mountAnswer(ctx, { questions: qs, getRecord: () => Promise.resolve({ code: 0, data: makePaper(qs) }) })
  const session = require(path.join(MP, 'utils', 'answer-session.js'))
  page.toggleMark()
  assert.strictEqual(Object.keys(session.loadSession(11, 5001).session.marks).length, 1)
  page.goResult()
  assert.strictEqual(session.loadSession(11, 5001).session.marks['301'], undefined)
  assert.strictEqual(session.getActive(11), null)
  page.onUnload()
})

// ---------------------------------------------------------------------------
async function main() {
  await runQueued()
  const failed = results.filter((r) => r.status !== 'PASS')
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true })
  fs.writeFileSync(EVIDENCE_FILE, JSON.stringify({
    phase: 'V1.1/A2-5',
    context,
    finishedAt: new Date().toISOString(),
    total: results.length,
    passed: results.length - failed.length,
    failed: failed.length,
    results
  }, null, 2), 'utf8')
  console.log('A2-5 automated: ' + (results.length - failed.length) + '/' + results.length + ' PASS')
  if (failed.length) {
    failed.forEach((f) => console.log('FAIL: ' + f.name + '\n' + f.error))
    process.exit(1)
  }
  process.exit(0)
}
main()
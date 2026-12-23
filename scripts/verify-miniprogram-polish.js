/**
 * 小程序学生端体验完善验证脚本
 * 运行：node scripts/verify-miniprogram-polish.js
 *
 * 覆盖：消息提醒聚合与异常处理、历史成绩分页与异常、首页/考试/学习中心职责去重、
 * 我的页面帮助/清缓存/关于/退出、以及学生可见文案与占位入口清理。
 */
const fs = require('fs')
const path = require('path')
const assert = require('assert')

const ROOT = path.resolve(__dirname, '..')
const MP = path.join(ROOT, 'easyexam-miniprogram')
const EVIDENCE_DIR = path.join(ROOT, 'docs', 'evidence', 'miniprogram-polish')
const EVIDENCE_FILE = path.join(EVIDENCE_DIR, 'automated-results.json')

const results = []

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

function flush() {
  return new Promise((resolve) => setImmediate(resolve))
}

async function flushTimes(n) {
  for (let i = 0; i < (n || 1); i += 1) await flush()
}

function clearMpCache() {
  Object.keys(require.cache).forEach((key) => {
    if (key.indexOf(MP) === 0) delete require.cache[key]
  })
}

function readMp(relPath) {
  return fs.readFileSync(path.join(MP, relPath), 'utf8')
}

function listFiles(dir, suffix) {
  const out = []
  if (!fs.existsSync(dir)) return out
  fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push.apply(out, listFiles(full, suffix))
    else if (entry.name.endsWith(suffix)) out.push(full)
  })
  return out
}

function createCtx(options) {
  const opts = options || {}
  const store = opts.store || {
    easyexam_token: 'mock-token',
    easyexam_user: { id: 2, username: 'student01', realName: '张三', role: 'STUDENT' }
  }
  const calls = {
    navigateTo: [],
    switchTab: [],
    reLaunch: [],
    showToast: [],
    showModal: [],
    stopPullDownRefresh: 0
  }
  const ctx = { store, calls, pages: [{ route: opts.route || 'pages/messages/messages' }], app: { globalData: {} } }
  ctx.modalConfirm = opts.modalConfirm !== false
  ctx.wx = {
    getStorageSync(key) { return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : '' },
    setStorageSync(key, value) { store[key] = value },
    removeStorageSync(key) { delete store[key] },
    getStorageInfoSync() { return { keys: Object.keys(store) } },
    reLaunch(obj) { calls.reLaunch.push(obj.url); if (obj.complete) obj.complete({}); if (obj.success) obj.success({}) },
    switchTab(obj) { calls.switchTab.push(obj.url); if (obj.success) obj.success({}); if (obj.complete) obj.complete({}) },
    navigateTo(obj) { calls.navigateTo.push(obj.url); if (obj.success) obj.success({}); if (obj.complete) obj.complete({}) },
    redirectTo(obj) { calls.navigateTo.push(obj.url); if (obj.complete) obj.complete({}) },
    showToast(obj) { calls.showToast.push(obj) },
    showModal(obj) {
      calls.showModal.push(obj)
      if (obj.success) obj.success({ confirm: ctx.modalConfirm, cancel: !ctx.modalConfirm })
    },
    stopPullDownRefresh() { calls.stopPullDownRefresh += 1 }
  }
  global.wx = ctx.wx
  global.getApp = () => ctx.app
  global.getCurrentPages = () => ctx.pages
  return ctx
}

function instantiate(config) {
  const instance = Object.assign({}, config)
  instance.data = JSON.parse(JSON.stringify(config.data || {}))
  instance.setData = function setData(patch) {
    Object.keys(patch || {}).forEach((key) => {
      this.data[key] = patch[key]
    })
  }
  return instance
}

function loadPage(ctx, relPath, apiOverrides) {
  clearMpCache()
  global.wx = ctx.wx
  global.getApp = () => ctx.app
  global.getCurrentPages = () => ctx.pages
  const api = require(path.join(MP, 'utils', 'api.js'))
  Object.keys(apiOverrides || {}).forEach((key) => { api[key] = apiOverrides[key] })
  let config = null
  global.Page = (pageConfig) => { config = pageConfig }
  if (relPath === 'app') require(path.join(MP, 'app.js'))
  else require(path.join(MP, relPath))
  if (!config) throw new Error(relPath + ' 未注册 Page()')
  return instantiate(config)
}

function businessError(statusCode, message) {
  const err = new Error(message || ('HTTP ' + statusCode))
  err.statusCode = statusCode
  return err
}

// ---------------------------------------------------------------------------
// Static checks
// ---------------------------------------------------------------------------
record('静态：学生可见 WXML 不包含开发措辞、占位入口与内部编号', () => {
  const files = []
    .concat(listFiles(path.join(MP, 'pages'), '.wxml'))
    .concat(listFiles(path.join(MP, 'components'), '.wxml'))
  const forbidden = [
    '服务端', '后端', '接口', '快照', '幂等', 'HTTP', '已加载', '演示账号',
    '建设中', '用户编号', '本地临时', '从服务器恢复', '同步服务器状态', '开发说明'
  ]
  const hits = []
  files.forEach((file) => {
    const text = fs.readFileSync(file, 'utf8')
    forbidden.forEach((term) => {
      if (text.indexOf(term) >= 0) hits.push(path.relative(MP, file).replace(/\\/g, '/') + ' -> ' + term)
    })
  })
  assert.deepStrictEqual(hits, [])
})

record('静态：登录页移除默认演示账号与本地环境提示', () => {
  const js = readMp('pages/login/login.js')
  const wxml = readMp('pages/login/login.wxml')
  assert.ok(js.indexOf('student01') === -1)
  assert.ok(wxml.indexOf('演示账号') === -1)
  assert.ok(wxml.indexOf('.env.local') === -1)
  assert.ok(wxml.indexOf('教师发放的学生账号') >= 0)
  assert.ok(wxml.indexOf('联系任课教师') >= 0)
})

record('静态：首页、考试、学习中心职责清晰且无重复入口', () => {
  const homeWxml = readMp('pages/home/home.wxml')
  const homeJs = readMp('pages/home/home.js')
  const hallWxml = readMp('pages/hall/hall.wxml')
  const hallJs = readMp('pages/hall/hall.js')
  const learningJs = readMp('pages/learning-center/learning-center.js')
  const learningWxml = readMp('pages/learning-center/learning-center.wxml')

  // 首页：仅个人概览、继续考试与两个主行动按钮，不放考试列表/四宫格/其它 Tab 功能。
  assert.ok(homeWxml.indexOf('bindtap="goHall"') >= 0 && homeWxml.indexOf('bindtap="goLearning"') >= 0)
  ;['goHistory', 'goCalendar', 'goProfile', 'recent-exam', 'quick-grid', 'quick-history', '常用入口', '最近考试'].forEach((term) => {
    assert.ok(homeWxml.indexOf(term) === -1, '首页仍含重复入口/列表：' + term)
  })
  assert.ok(homeWxml.indexOf('我的待办') >= 0 && homeWxml.indexOf('resumeExam') >= 0)
  ;['goHistory', 'goCalendar', 'goProfile'].forEach((handler) => {
    assert.ok(homeJs.indexOf(handler + '(') === -1, '首页仍保留重复处理方法：' + handler)
  })

  // 考试 Tab：只负责发现与参加考试，保留考试日历，不再放历史成绩入口。
  assert.ok(hallWxml.indexOf('bindtap="goCalendar"') >= 0)
  assert.ok(hallWxml.indexOf('考试日历') >= 0)
  assert.ok(hallWxml.indexOf('goHistory') === -1 && hallWxml.indexOf('历史考试') === -1)
  assert.ok(hallJs.indexOf('goHistory') === -1)

  // 学习中心：只保留成绩记录与答题详情入口，移除常用入口四宫格及重复功能。
  assert.ok(learningJs.indexOf('showBuilding') === -1)
  assert.ok(learningWxml.indexOf('错题本') === -1)
  assert.ok(learningWxml.indexOf('学习记录') === -1)
  ;['goHistory', 'goCalendar', 'goHall', 'goProfile', '常用入口', '考试日历', '考试大厅', '个人中心'].forEach((term) => {
    assert.ok(learningWxml.indexOf(term) === -1, '学习中心仍含重复入口：' + term)
    if (term.indexOf('go') === 0) {
      assert.ok(learningJs.indexOf(term + '(') === -1, '学习中心仍保留重复处理方法：' + term)
    }
  })
  assert.ok(learningWxml.indexOf('成绩记录') >= 0 && learningWxml.indexOf('openRecord') >= 0)
})

record('静态：我的页面无假入口/用户编号，消息页支持下拉刷新', () => {
  const profileJs = readMp('pages/profile/profile.js')
  const profileWxml = readMp('pages/profile/profile.wxml')
  assert.ok(profileJs.indexOf('showProfileBuilding') === -1)
  assert.ok(profileJs.indexOf('showHelpBuilding') === -1)
  assert.ok(profileWxml.indexOf('用户编号') === -1)
  assert.ok(profileWxml.indexOf('功能建设中') === -1)
  ;['showHelp', 'clearLocalCache', 'showAbout'].forEach((handler) => {
    assert.ok(profileWxml.indexOf('bindtap="' + handler + '"') >= 0, '缺少我的入口 ' + handler)
  })
  const messagesJson = JSON.parse(readMp('pages/messages/messages.json'))
  assert.strictEqual(messagesJson.enablePullDownRefresh, true)
  const messagesWxml = readMp('pages/messages/messages.wxml')
  assert.ok(messagesWxml.indexOf('考试提醒') >= 0 && messagesWxml.indexOf('成绩通知') >= 0)
  assert.ok(messagesWxml.indexOf('不会发送系统推送') >= 0)
})

record('静态：答题页清理服务器/幂等提示与填空矛盾提示', () => {
  const wxml = readMp('pages/answer/answer.wxml')
  ;['服务器', '服务端', '后端', '幂等', '本地临时', '保留原始空格与大小写'].forEach((term) => {
    assert.ok(wxml.indexOf(term) === -1, '答题页仍含文案：' + term)
  })
  assert.ok(wxml.indexOf('按题目规则判分，请认真填写') >= 0)
  assert.ok(wxml.indexOf('交卷成功后答案锁定，不能修改') >= 0)
})

// ---------------------------------------------------------------------------
// Async runtime checks
// ---------------------------------------------------------------------------
function makeExams() {
  return [
    { examId: 1, title: '进行中考试', state: 'IN_PROGRESS', startTime: '2026-12-17T09:00:00', endTime: '2026-12-17T10:00:00' },
    { examId: 2, title: '可参加考试', state: 'AVAILABLE', startTime: '2026-12-17T09:00:00', endTime: '2026-12-17T11:00:00' },
    { examId: 3, title: '尚未开始考试', state: 'NOT_STARTED', startTime: '2026-12-18T09:00:00', endTime: '2026-12-18T10:00:00' },
    { examId: 4, title: '已结束考试', state: 'ENDED', startTime: '2026-12-15T09:00:00', endTime: '2026-12-15T10:00:00' },
    { examId: 5, title: '已交卷考试', state: 'SUBMITTED', startTime: '2026-12-15T09:00:00', endTime: '2026-12-15T10:00:00' }
  ]
}

function makeHistory() {
  return [
    { recordId: 11, examTitle: '已发布考试', releaseStatus: 'PUBLISHED', gradingStatus: 'AUTO_COMPLETED', totalScore: 88, submitTime: '2026-12-16T09:55:00' },
    { recordId: 12, examTitle: '待阅卷考试', releaseStatus: 'NOT_READY', gradingStatus: 'PENDING_MANUAL', totalScore: null, submitTime: '2026-12-16T10:25:00' },
    { recordId: 13, examTitle: '待发布考试', releaseStatus: 'READY', gradingStatus: 'AUTO_COMPLETED', totalScore: null, submitTime: '2026-12-16T11:05:00' }
  ]
}

async function testMessages() {
  const ctx = createCtx({ route: 'pages/messages/messages' })
  const calls = { listExams: [], history: [] }
  const page = loadPage(ctx, 'pages/messages/messages.js', {
    listExams: (p, s) => {
      calls.listExams.push([p, s])
      return Promise.resolve({ code: 0, data: { total: 5, records: makeExams() } })
    },
    history: (p, s) => {
      calls.history.push([p, s])
      return Promise.resolve({ code: 0, data: { total: 3, records: makeHistory() } })
    }
  })
  page.onLoad()
  await page.onShow()
  assert.deepStrictEqual(calls.listExams, [[1, 20]])
  assert.deepStrictEqual(calls.history, [[1, 10]])
  assert.strictEqual(page.data.loading, false)
  assert.strictEqual(page.data.error, '')
  assert.strictEqual(page.data.partialError, '')
  assert.strictEqual(page.data.examReminders.length, 3)
  assert.deepStrictEqual(page.data.examReminders.map((x) => x.targetId), [1, 2, 3])
  assert.deepStrictEqual(page.data.examReminders.map((x) => x.kindLabel), ['进行中', '可参加', '即将开始'])
  assert.ok(page.data.examReminders[0].title.indexOf('继续完成：') === 0)
  assert.ok(page.data.examReminders[2].timeText.indexOf('开始 ') === 0)
  assert.strictEqual(page.data.scoreNotices.length, 3)
  assert.deepStrictEqual(page.data.scoreNotices.map((x) => x.action), ['score', 'result', 'result'])
  assert.deepStrictEqual(page.data.scoreNotices.map((x) => x.kindLabel), ['成绩已发布', '待阅卷', '待发布'])
  assert.ok(page.data.scoreNotices[0].digest.indexOf('88') >= 0)
  assert.strictEqual(page.data.hasAny, true)

  page.openReminder({ currentTarget: { dataset: { action: 'exam', id: 1 } } })
  page.openReminder({ currentTarget: { dataset: { action: 'score', id: 11 } } })
  page.openReminder({ currentTarget: { dataset: { action: 'result', id: 12 } } })
  page.openReminder({ currentTarget: { dataset: { action: '', id: 99 } } })
  assert.deepStrictEqual(ctx.calls.navigateTo, [
    '/pages/detail/detail?examId=1',
    '/pages/score-detail/score-detail?recordId=11',
    '/pages/result/result?recordId=12'
  ])

  await page.onPullDownRefresh()
  assert.strictEqual(ctx.calls.stopPullDownRefresh, 1)
}

async function testMessagesPartialFailure() {
  const ctx = createCtx({ route: 'pages/messages/messages' })
  let failExams = true
  let failHistory = false
  const page = loadPage(ctx, 'pages/messages/messages.js', {
    listExams: () => failExams
      ? Promise.reject(new Error('网络异常，请检查网络连接'))
      : Promise.resolve({ code: 0, data: { total: 1, records: makeExams().slice(1, 2) } }),
    history: () => failHistory
      ? Promise.reject(new Error('成绩记录暂时不可用'))
      : Promise.resolve({ code: 0, data: { total: 3, records: makeHistory() } })
  })
  page.onLoad()
  await page.onShow()
  assert.strictEqual(page.data.error, '')
  assert.ok(page.data.partialError.indexOf('考试提醒暂时无法更新') >= 0)
  assert.ok(page.data.partialError.indexOf('网络异常，请检查网络连接') >= 0)
  assert.strictEqual(page.data.examReminders.length, 0)
  assert.strictEqual(page.data.scoreNotices.length, 3)
  assert.strictEqual(page.data.hasAny, true)

  failExams = false
  failHistory = true
  await page.onRetry()
  assert.strictEqual(page.data.error, '')
  assert.ok(page.data.partialError.indexOf('成绩通知暂时无法更新') >= 0)
  assert.strictEqual(page.data.examReminders.length, 1)
  assert.strictEqual(page.data.scoreNotices.length, 0)
  assert.strictEqual(page.data.hasAny, true)

  failExams = true
  failHistory = true
  await page.onRetry()
  assert.strictEqual(page.data.error, '网络异常，请检查网络连接')
  assert.strictEqual(page.data.partialError, '')
  assert.strictEqual(page.data.examReminders.length, 0)
  assert.strictEqual(page.data.scoreNotices.length, 0)
  assert.strictEqual(page.data.hasAny, false)

  const ctx401 = createCtx({ route: 'pages/messages/messages' })
  const page401 = loadPage(ctx401, 'pages/messages/messages.js', {
    listExams: () => Promise.reject(businessError(401, '登录已失效')),
    history: () => Promise.resolve({ code: 0, data: { total: 0, records: [] } })
  })
  page401.onLoad()
  await page401.onShow()
  assert.strictEqual(page401.data.loading, false)
  assert.strictEqual(page401.data.error, '')
}

async function testHistory() {
  const ctx = createCtx({ route: 'pages/history/history' })
  const calls = []
  let failNext = false
  let failLoadMore = false
  const page1 = []
  for (let i = 1; i <= 20; i += 1) {
    page1.push({
      recordId: 100 + i,
      examTitle: '历史考试 ' + i,
      releaseStatus: i % 2 === 0 ? 'PUBLISHED' : 'NOT_READY',
      gradingStatus: i % 4 === 0 ? 'PENDING_MANUAL' : 'AUTO_COMPLETED',
      totalScore: i % 2 === 0 ? 60 + i : null,
      submitTime: '2026-12-16T10:00:00',
      status: 'SUBMITTED'
    })
  }
  const page2 = []
  for (let i = 21; i <= 25; i += 1) {
    page2.push({
      recordId: 100 + i,
      examTitle: '历史考试 ' + i,
      releaseStatus: 'NOT_READY',
      gradingStatus: 'AUTO_COMPLETED',
      totalScore: null,
      submitTime: '2026-12-15T10:00:00',
      status: 'TIMEOUT_SUBMITTED'
    })
  }
  const page = loadPage(ctx, 'pages/history/history.js', {
    history: (p, s) => {
      calls.push([p, s])
      if (p === 1 && failNext) return Promise.reject(new Error('加载历史考试失败，请稍后重试'))
      if (p === 1) return Promise.resolve({ code: 0, data: { total: 25, records: page1 } })
      if (failLoadMore) return Promise.reject(new Error('加载更多失败，请重试'))
      return Promise.resolve({ code: 0, data: { total: 25, records: page2 } })
    }
  })
  page.onLoad()
  await page.onShow()
  assert.deepStrictEqual(calls, [[1, 20]])
  assert.strictEqual(page.data.loading, false)
  assert.strictEqual(page.data.records.length, 20)
  assert.strictEqual(page.data.total, 25)
  assert.strictEqual(page.data.hasMore, true)
  assert.strictEqual(page.data.records[0].scoreStateText, '待发布')
  assert.strictEqual(page.data.records[1].scoreStateText, '已出分')
  assert.strictEqual(page.data.records[0].statusLabel, '已交卷')

  failLoadMore = true
  await page.onReachBottom()
  assert.strictEqual(page.data.loadingMore, false)
  assert.ok(page.data.loadMoreError.indexOf('加载更多失败') >= 0)
  assert.strictEqual(page.data.records.length, 20)
  assert.strictEqual(page.data.hasMore, true)

  failLoadMore = false
  await page.onRetryLoadMore()
  assert.strictEqual(page.data.loadMoreError, '')
  assert.strictEqual(page.data.records.length, 25)
  assert.strictEqual(page.data.page, 2)
  assert.strictEqual(page.data.total, 25)
  assert.strictEqual(page.data.hasMore, false)
  assert.strictEqual(page.data.records[24].statusLabel, '超时交卷')
  await page.onReachBottom()
  assert.deepStrictEqual(calls, [[1, 20], [2, 20], [2, 20]])

  page.openResult({ currentTarget: { dataset: { id: '125' } } })
  assert.deepStrictEqual(ctx.calls.navigateTo, ['/pages/result/result?recordId=125'])

  const beforeRefresh = calls.length
  failNext = true
  await page.onPullDownRefresh()
  assert.strictEqual(ctx.calls.stopPullDownRefresh, 1)
  assert.strictEqual(calls.length, beforeRefresh + 1)
  assert.strictEqual(page.data.records.length, 25, '刷新失败应保留已有列表')
  assert.strictEqual(ctx.calls.showToast[ctx.calls.showToast.length - 1].title, '刷新失败，请稍后重试')

  failNext = false
  await page.onPullDownRefresh()
  assert.strictEqual(page.data.records.length, 20)
  assert.strictEqual(page.data.page, 1)
  assert.deepStrictEqual(calls[calls.length - 1], [1, 20])
}

async function testHistoryErrorAndRetry() {
  const ctx = createCtx({ route: 'pages/history/history' })
  let fail = true
  const page = loadPage(ctx, 'pages/history/history.js', {
    history: () => fail
      ? Promise.reject(new Error('加载历史考试失败，请稍后重试'))
      : Promise.resolve({ code: 0, data: { total: 1, records: [{ recordId: 7, examTitle: '重试成功考试', releaseStatus: 'PUBLISHED', gradingStatus: 'AUTO_COMPLETED', totalScore: 90, submitTime: '2026-12-16T09:00:00', status: 'SUBMITTED' }] } })
  })
  page.onLoad()
  await page.onShow()
  assert.strictEqual(page.data.loading, false)
  assert.strictEqual(page.data.error, '加载历史考试失败，请稍后重试')
  assert.strictEqual(page.data.records.length, 0)
  assert.strictEqual(page.data.hasMore, false)
  fail = false
  await page.onRetry()
  assert.strictEqual(page.data.error, '')
  assert.strictEqual(page.data.records.length, 1)
  assert.strictEqual(page.data.hasMore, false)
  assert.strictEqual(page.data.records[0].scorePublished, true)
}

async function testLearningCenter() {
  const ctx = createCtx({
    route: 'pages/learning-center/learning-center',
    store: {
      easyexam_token: 'mock-token',
      easyexam_user: { id: 2, username: 'student01', realName: '张三', role: 'STUDENT' }
    }
  })
  const calls = []
  const page = loadPage(ctx, 'pages/learning-center/learning-center.js', {
    history: (p, s) => {
      calls.push([p, s])
      return Promise.resolve({ code: 0, data: { total: 2, records: makeHistory().slice(0, 2) } })
    }
  })
  page.onLoad()
  await page.onShow()
  assert.deepStrictEqual(calls, [[1, 10]])
  assert.strictEqual(page.data.loading, false)
  assert.strictEqual(page.data.records.length, 2)
  assert.strictEqual(page.data.hasMore, false)
  assert.ok(!Object.prototype.hasOwnProperty.call(page.data, 'user'))
  ;['goHistory', 'goCalendar', 'goHall', 'goProfile'].forEach((handler) => {
    assert.strictEqual(typeof page[handler], 'undefined', '学习中心不应再提供 ' + handler)
  })
  page.openRecord({ currentTarget: { dataset: { id: 11 } } })
  page.openRecord({ currentTarget: { dataset: { id: 12 } } })
  assert.deepStrictEqual(ctx.calls.navigateTo, [
    '/pages/score-detail/score-detail?recordId=11',
    '/pages/result/result?recordId=12'
  ])
  assert.deepStrictEqual(ctx.calls.switchTab, [])
  await flushTimes(1)
}

async function testHome() {
  const ctx = createCtx({ route: 'pages/home/home' })
  const calls = { me: 0, exams: [], history: [] }
  const page = loadPage(ctx, 'pages/home/home.js', {
    getMe: () => {
      calls.me += 1
      return Promise.resolve({ code: 0, data: { id: 2, username: 'student01', realName: '李同学', role: 'STUDENT' } })
    },
    listExams: (p, s) => {
      calls.exams.push([p, s])
      return Promise.resolve({ code: 0, data: { total: 5, records: makeExams() } })
    },
    history: (p, s) => {
      calls.history.push([p, s])
      return Promise.resolve({ code: 0, data: { total: 3, records: makeHistory() } })
    }
  })
  page.onLoad()
  await page.onShow()
  assert.strictEqual(calls.me, 1)
  assert.deepStrictEqual(calls.exams, [[1, 20]])
  assert.deepStrictEqual(calls.history, [[1, 30]])
  assert.strictEqual(page.data.loading, false)
  assert.strictEqual(page.data.error, '')
  assert.strictEqual(page.data.displayName, '李同学')
  assert.deepStrictEqual(page.data.summary, { availableCount: 1, inProgressCount: 1, pendingScoreCount: 2 })
  assert.strictEqual(page.data.examsTotal, 5)
  assert.strictEqual(page.data.historyTotal, 3)
  assert.ok(!Object.prototype.hasOwnProperty.call(page.data, 'recentExams'))
  ;['goHistory', 'goCalendar', 'goProfile'].forEach((handler) => {
    assert.strictEqual(typeof page[handler], 'undefined', '首页不应再提供 ' + handler)
  })
  page.goHall()
  page.goLearning()
  assert.deepStrictEqual(ctx.calls.switchTab, ['/pages/hall/hall', '/pages/learning-center/learning-center'])
}

async function testHallExclusiveActions() {
  const ctx = createCtx({ route: 'pages/hall/hall' })
  const page = loadPage(ctx, 'pages/hall/hall.js')
  assert.strictEqual(typeof page.goHistory, 'undefined')
  assert.strictEqual(typeof page.goCalendar, 'function')
  page.goCalendar()
  assert.deepStrictEqual(ctx.calls.navigateTo, ['/pages/exam-calendar/exam-calendar'])
  assert.deepStrictEqual(ctx.calls.switchTab, [])
}

async function testProfile() {
  const ctx = createCtx({
    route: 'pages/profile/profile',
    store: {
      easyexam_token: 'mock-token',
      easyexam_user: { id: 2, username: 'student01', realName: '旧姓名', role: 'STUDENT' },
      'easyexam_a2_5_record_v1:u:2:5001': { version: 1, drafts: {} },
      'easyexam_a2_5_active_v1:u:2': { recordId: '5001' },
      easyexam_keep_me: 'keep'
    }
  })
  const page = loadPage(ctx, 'pages/profile/profile.js', {
    getMe: () => Promise.resolve({ code: 0, data: { id: 2, username: 'student01', realName: '张三', role: 'STUDENT' } }),
    logout: () => Promise.resolve({ code: 0, data: null })
  })
  await page.onShow()
  assert.strictEqual(page.data.loadingMe, false)
  assert.strictEqual(page.data.hasUser, true)
  assert.strictEqual(page.data.userView.displayName, '张三')
  assert.strictEqual(page.data.userView.avatarText, '张')
  assert.strictEqual(page.data.userView.username, 'student01')
  assert.strictEqual(page.data.userView.roleLabel, '学生')
  assert.ok(!Object.prototype.hasOwnProperty.call(page.data.userView, 'userId'))
  assert.strictEqual(ctx.store.easyexam_user.realName, '张三')

  page.showHelp()
  page.showAbout()
  assert.strictEqual(ctx.calls.showModal[0].title, '使用帮助')
  assert.strictEqual(ctx.calls.showModal[0].showCancel, false)
  assert.ok(ctx.calls.showModal[0].content.indexOf('自动保存') >= 0)
  assert.strictEqual(ctx.calls.showModal[1].title, '关于考易通')
  assert.ok(ctx.calls.showModal[1].content.indexOf('1.1.0') >= 0)

  ctx.modalConfirm = false
  page.clearLocalCache()
  assert.ok(Object.prototype.hasOwnProperty.call(ctx.store, 'easyexam_a2_5_record_v1:u:2:5001'))
  assert.strictEqual(ctx.calls.showToast.length, 0)

  ctx.modalConfirm = true
  page.clearLocalCache()
  assert.ok(!Object.prototype.hasOwnProperty.call(ctx.store, 'easyexam_a2_5_record_v1:u:2:5001'))
  assert.ok(!Object.prototype.hasOwnProperty.call(ctx.store, 'easyexam_a2_5_active_v1:u:2'))
  assert.strictEqual(ctx.store.easyexam_token, 'mock-token')
  assert.ok(ctx.store.easyexam_user)
  assert.strictEqual(ctx.store.easyexam_keep_me, 'keep')
  assert.strictEqual(ctx.calls.showToast[ctx.calls.showToast.length - 1].title, '本地缓存已清除')

  page.logout()
  await flushTimes(2)
  assert.strictEqual(ctx.store.easyexam_token, undefined)
  assert.strictEqual(ctx.store.easyexam_user, undefined)
  assert.strictEqual(page.data.loggingOut, false)
  assert.strictEqual(page.data.hasUser, false)
  assert.ok(ctx.calls.reLaunch.indexOf('/pages/login/login') >= 0)
}

async function main() {
  recordAsync('消息：聚合考试提醒/成绩通知、真实接口调用、跳转与下拉刷新', testMessages)
  recordAsync('消息：单接口失败部分展示、全部失败错误态与 401 静默', testMessagesPartialFailure)
  recordAsync('历史考试：分页、加载更多、去重边界、刷新保留数据与错误重试', testHistory)
  recordAsync('历史考试：首屏失败错误态与重试恢复', testHistoryErrorAndRetry)
  recordAsync('学习中心：仅展示真实成绩记录与跳转详情，无重复入口', testLearningCenter)
  recordAsync('首页：个人待办概览与继续考试，入口仅引导考试大厅/学习中心', testHome)
  recordAsync('考试大厅：仅保留考试日历入口，已移除历史考试入口', testHallExclusiveActions)
  recordAsync('我的：真实字段、使用帮助、清除本地缓存、关于与退出', testProfile)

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

  const failed = results.filter((item) => item.status !== 'PASS')
  const summary = {
    status: failed.length ? 'FAIL' : 'PASS',
    total: results.length,
    passed: results.length - failed.length,
    failed: failed.length,
    startedAt: context.startedAt,
    finishedAt: new Date().toISOString(),
    node: process.version,
    note: '使用 mock wx/Page/API 的纯 Node 自动化验证；不替代微信开发者工具编译与真机 UI 验证。',
    results
  }
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true })
  fs.writeFileSync(EVIDENCE_FILE, JSON.stringify(summary, null, 2), 'utf8')
  console.log(JSON.stringify({
    status: summary.status,
    total: summary.total,
    passed: summary.passed,
    failed: summary.failed,
    evidenceFile: path.relative(ROOT, EVIDENCE_FILE).replace(/\\/g, '/'),
    failures: failed.map((item) => ({ name: item.name, error: item.error }))
  }, null, 2))
  if (failed.length) process.exitCode = 1
}

const context = { startedAt: new Date().toISOString() }

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
/**
 * EasyExam V1.1 A2-2 考试大厅与考前体验升级 - 自动化验证
 * 运行：node scripts/verify-v11-a2-2.js
 *
 * 说明：本脚本使用 mock 小程序 Page/Component/wx 环境验证页面逻辑与共享纯函数，
 * 不等同于真实微信开发者工具运行与真实 HTTP 联调；真实验收证据另行采集。
 */
const fs = require('fs')
const path = require('path')
const assert = require('assert')
const { execFileSync } = require('child_process')

const ROOT = path.resolve(__dirname, '..')
const MP = path.join(ROOT, 'easyexam-miniprogram')
const EVIDENCE_DIR = path.join(ROOT, 'docs', 'evidence', 'v11-a2-2')
const EVIDENCE_FILE = path.join(EVIDENCE_DIR, 'automated-results.json')

const results = []
const context = {
  startedAt: new Date().toISOString(),
  node: process.version,
  root: ROOT,
  miniprogramRoot: MP,
  note: '自动化测试使用 mock wx/Page/Component 与 mock API；真实运行、真实 HTTP 与真实 UI 证据另见同目录文件。'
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

async function recordAsync(name, fn) {
  const entry = { name, status: 'PASS' }
  try {
    await fn()
  } catch (error) {
    entry.status = 'FAIL'
    entry.error = String((error && error.stack) || error)
  }
  results.push(entry)
}

function readMp(relativePath) {
  return fs.readFileSync(path.join(MP, relativePath), 'utf8')
}

function clearMpCache() {
  Object.keys(require.cache).forEach((key) => {
    if (key.indexOf(MP) === 0) {
      delete require.cache[key]
    }
  })
}

function createCtx(options) {
  const opts = options || {}
  const store = Object.assign({
    easyexam_token: 'test-token',
    easyexam_user: { id: 2, username: 'student01', realName: '李同学', role: 'STUDENT' }
  }, opts.storage || {})
  if (opts.anonymous) {
    delete store.easyexam_token
    delete store.easyexam_user
  }
  const calls = {
    reLaunch: [],
    switchTab: [],
    navigateTo: [],
    redirectTo: [],
    navigateBack: [],
    showToast: [],
    showModal: [],
    request: [],
    stopPullDownRefresh: 0
  }
  const ctx = {
    store,
    calls,
    pages: opts.pages || [{ route: 'pages/hall/hall' }],
    app: { globalData: { apiBaseUrl: 'http://127.0.0.1:8080', examListDirty: false } },
    redirectToShouldFail: false,
    navigateBackShouldFail: false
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
      if (ctx.redirectToShouldFail) {
        if (typeof obj.fail === 'function') obj.fail({ errMsg: 'redirectTo:fail mock' })
        return
      }
      if (typeof obj.success === 'function') obj.success({})
    },
    navigateBack(obj) {
      calls.navigateBack.push(obj && obj.delta)
      if (ctx.navigateBackShouldFail) {
        if (typeof obj.fail === 'function') obj.fail({ errMsg: 'navigateBack:fail mock' })
        return
      }
      if (typeof obj.success === 'function') obj.success({})
    },
    showToast(obj) {
      calls.showToast.push(obj)
    },
    showModal(obj) {
      calls.showModal.push(obj)
    },
    stopPullDownRefresh() {
      calls.stopPullDownRefresh += 1
    },
    request(obj) {
      calls.request.push(obj)
    }
  }
  return ctx
}

function applyGlobals(ctx) {
  global.wx = ctx.wx
  global.getApp = () => ctx.app
  global.getCurrentPages = () => ctx.pages
}

function loadPage(relativePath, ctx, apiOverrides) {
  clearMpCache()
  applyGlobals(ctx)
  const api = require(path.join(MP, 'utils', 'api.js'))
  if (apiOverrides) {
    Object.keys(apiOverrides).forEach((key) => {
      api[key] = apiOverrides[key]
    })
  }
  const auth = require(path.join(MP, 'utils', 'auth.js'))
  let config = null
  global.Page = (pageConfig) => {
    config = pageConfig
  }
  require(path.join(MP, relativePath))
  if (!config) {
    throw new Error('页面未注册 Page(): ' + relativePath)
  }
  return { config, api, auth }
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

function loadComponent(relativePath, ctx, props, apiOverrides) {
  clearMpCache()
  applyGlobals(ctx)
  const api = require(path.join(MP, 'utils', 'api.js'))
  if (apiOverrides) {
    Object.keys(apiOverrides).forEach((key) => {
      api[key] = apiOverrides[key]
    })
  }
  let config = null
  global.Component = (componentConfig) => {
    config = componentConfig
  }
  require(path.join(MP, relativePath))
  if (!config) {
    throw new Error('组件未注册 Component(): ' + relativePath)
  }
  const instance = {}
  Object.keys(config.methods || {}).forEach((name) => {
    instance[name] = config.methods[name]
  })
  instance.data = JSON.parse(JSON.stringify(config.data || {}))
  const propertyDefs = config.properties || {}
  Object.keys(propertyDefs).forEach((key) => {
    instance.data[key] = propertyDefs[key].value
  })
  Object.keys(props || {}).forEach((key) => {
    instance.data[key] = props[key]
  })
  instance.__events = []
  instance.setData = function setData(patch) {
    Object.keys(patch || {}).forEach((key) => {
      this.data[key] = patch[key]
    })
  }
  instance.triggerEvent = function triggerEvent(name, detail) {
    this.__events.push({ name, detail })
  }
  instance.setProperty = function setProperty(key, value) {
    const def = propertyDefs[key]
    this.data[key] = value
    if (def && typeof def.observer === 'function') {
      def.observer.call(this, value, undefined)
    }
  }
  if (config.lifetimes && typeof config.lifetimes.attached === 'function') {
    config.lifetimes.attached.call(instance)
  }
  return { config, instance, api }
}

function flush() {
  return new Promise((resolve) => setImmediate(resolve))
}

async function flushTimes(count) {
  for (let i = 0; i < count; i += 1) {
    await flush()
  }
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

function makeExam(overrides) {
  return Object.assign({
    examId: 100,
    title: '测试考试',
    paperTitle: '测试试卷 A',
    subjectName: '软件工程',
    startTime: '2026-12-20T09:00:00',
    endTime: '2026-12-20T11:00:00',
    durationMinutes: 90,
    totalScore: 100,
    questionCount: 30,
    examStatus: 'PUBLISHED',
    state: 'AVAILABLE',
    recordId: null,
    recordStatus: null,
    deadline: null,
    remainingSeconds: null,
    gradingStatus: null,
    releaseStatus: null
  }, overrides || {})
}

function makeDetail(overrides) {
  const exam = makeExam(overrides)
  return {
    examId: exam.examId,
    title: exam.title,
    description: overrides && overrides.description !== undefined ? overrides.description : '请诚信考试，独立完成作答。',
    paperTitle: exam.paperTitle,
    subjectName: exam.subjectName,
    startTime: exam.startTime,
    endTime: exam.endTime,
    durationMinutes: exam.durationMinutes,
    totalScore: exam.totalScore,
    questionCount: exam.questionCount,
    examStatus: 'PUBLISHED',
    state: exam.state,
    recordId: exam.recordId,
    recordStatus: exam.recordStatus,
    deadline: exam.deadline,
    remainingSeconds: exam.remainingSeconds,
    serverTime: '2026-12-16T10:00:00'
  }
}

function makeFixtureExams() {
  const list = [
    makeExam({ examId: 201, title: '软件工程期末考试', subjectName: '软件工程', paperTitle: '软件工程 A 卷', state: 'NOT_STARTED', startTime: '2026-12-25T09:00:00', endTime: '2026-12-25T11:00:00' }),
    makeExam({ examId: 202, title: '数据结构随堂测验', subjectName: '计算机基础', paperTitle: '数据结构测验卷', state: 'AVAILABLE', startTime: '2026-12-10T09:00:00', endTime: '2026-12-30T23:59:00' }),
    makeExam({ examId: 203, title: '数据库原理期中考试', subjectName: '数据库', paperTitle: '数据库期中卷', state: 'IN_PROGRESS', recordId: 31, deadline: '2026-12-16T10:45:00', remainingSeconds: 2700 }),
    makeExam({ examId: 204, title: '大学英语期末考试', subjectName: '大学英语', paperTitle: '英语期末卷', state: 'SUBMITTED', recordId: 32, gradingStatus: 'AUTO_COMPLETED', releaseStatus: 'PUBLISHED' }),
    makeExam({ examId: 205, title: '高等数学期末考试', subjectName: '高等数学', paperTitle: '高数期末卷', state: 'SUBMITTED', recordId: 33, gradingStatus: 'PENDING_MANUAL', releaseStatus: 'NOT_READY' }),
    makeExam({ examId: 206, title: '计算机网络期末考试', subjectName: '计算机网络', paperTitle: '计网期末卷', state: 'ENDED', startTime: '2026-11-01T09:00:00', endTime: '2026-11-01T11:00:00' }),
    makeExam({ examId: 207, title: '操作系统期末考试', subjectName: '操作系统', paperTitle: '操作系统期末卷', state: 'ENDED', startTime: '2026-11-02T09:00:00', endTime: '2026-11-02T11:00:00' })
  ]
  for (let i = 8; i <= 25; i += 1) {
    list.push(makeExam({
      examId: 200 + i,
      title: '课程考试 ' + i + '（软件工程）',
      subjectName: i % 2 === 0 ? '软件工程' : '计算机基础',
      paperTitle: '综合试卷 ' + i,
      state: i <= 12 ? 'AVAILABLE' : i <= 18 ? 'SUBMITTED' : 'ENDED',
      recordId: i > 12 && i <= 18 ? 300 + i : null,
      releaseStatus: i > 12 && i <= 18 ? (i % 2 === 0 ? 'PUBLISHED' : 'NOT_READY') : null,
      gradingStatus: i > 12 && i <= 18 ? 'AUTO_COMPLETED' : null
    }))
  }
  return list
}

const fixtureExams = makeFixtureExams()
const fixtureRawMap = {}
fixtureExams.forEach((exam) => {
  fixtureRawMap[String(exam.examId)] = exam
})

function pageOne(total) {
  return { data: { page: 1, size: 20, total, records: fixtureExams.slice(0, 20) } }
}

function pageTwoWithOverlap(total) {
  return { data: { page: 2, size: 20, total, records: fixtureExams.slice(18) } }
}

const tests = []
function add(name, fn) {
  tests.push({ name, fn })
}
function addAsync(name, fn) {
  tests.push({ name, fn, async: true })
}

// ---------- 静态与路由 ----------
add('静态检查 check-miniprogram.js 通过，新页面文件完整', () => {
  const out = execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'check-miniprogram.js')], { encoding: 'utf8' })
  const parsed = JSON.parse(out)
  assert.strictEqual(parsed.status, 'PASS')
  assert.ok(parsed.pages.includes('pages/exam-category/exam-category'))
  assert.ok(parsed.pages.includes('pages/exam-confirm/exam-confirm'))
  assert.strictEqual(parsed.pages[0], 'pages/login/login')
})

add('app.json 保留五 Tab、旧页面与全局 state-view，并注册新页面', () => {
  const appJson = JSON.parse(readMp('app.json'))
  assert.deepStrictEqual(appJson.tabBar.list.map((i) => i.text), ['首页', '考试', '学习', '消息', '我的'])
  assert.deepStrictEqual(appJson.tabBar.list.map((i) => i.pagePath), [
    'pages/home/home', 'pages/hall/hall', 'pages/learning-center/learning-center', 'pages/messages/messages', 'pages/profile/profile'
  ])
  ;['pages/detail/detail', 'pages/answer/answer', 'pages/result/result', 'pages/review/review', 'pages/history/history', 'pages/exam-calendar/exam-calendar', 'pages/index/index']
    .forEach((page) => assert.ok(appJson.pages.includes(page), '旧页面缺失: ' + page))
  assert.ok(appJson.pages.includes('pages/exam-category/exam-category'))
  assert.ok(appJson.pages.includes('pages/exam-confirm/exam-confirm'))
  assert.ok(appJson.usingComponents['state-view'])
  appJson.tabBar.list.forEach((item) => {
    assert.ok(fs.existsSync(path.join(MP, item.iconPath)), 'Tab 图标缺失: ' + item.iconPath)
    assert.ok(fs.existsSync(path.join(MP, item.selectedIconPath)), 'Tab 选中图标缺失: ' + item.selectedIconPath)
  })
  const hallJson = JSON.parse(readMp('pages/hall/hall.json'))
  assert.strictEqual(hallJson.enablePullDownRefresh, true)
  assert.ok(hallJson.usingComponents['exam-browser'])
  const categoryJson = JSON.parse(readMp('pages/exam-category/exam-category.json'))
  assert.strictEqual(categoryJson.enablePullDownRefresh, true)
  assert.ok(categoryJson.usingComponents['exam-browser'])
  assert.ok(JSON.parse(readMp('pages/detail/detail.json')))
  assert.strictEqual(JSON.parse(readMp('pages/exam-confirm/exam-confirm.json')).navigationBarTitleText, '考试确认')
})

add('详情页不再直接调用 start 接口，确认页使用后端 recordId 跳转答题页', () => {
  const detailText = readMp('pages/detail/detail.js')
  const confirmText = readMp('pages/exam-confirm/exam-confirm.js')
  const answerText = readMp('pages/answer/answer.js')
  assert.strictEqual(detailText.indexOf('api.startExam'), -1)
  assert.ok(detailText.indexOf('/pages/exam-confirm/exam-confirm?examId=') >= 0)
  assert.ok(confirmText.indexOf('api.startExam') >= 0)
  assert.ok(confirmText.indexOf('/pages/answer/answer?recordId=') >= 0)
  assert.ok(confirmText.indexOf('data.recordId') >= 0)
  assert.strictEqual(confirmText.indexOf('Date.now'), -1)
  assert.strictEqual(confirmText.indexOf('Math.random'), -1)
  assert.ok(answerText.indexOf('options.recordId') >= 0)
})

// ---------- 纯函数 exam-list ----------
add('exam-list 分类定义、状态映射与计数正确', () => {
  clearMpCache()
  const examList = require(path.join(MP, 'utils', 'exam-list.js'))
  assert.deepStrictEqual(examList.CATEGORY_DEFS.map((i) => i.key), ['all', 'notStarted', 'available', 'inProgress', 'submitted', 'ended'])
  assert.strictEqual(examList.normalizeCategory('bad'), 'all')
  assert.strictEqual(examList.categoryTitle('available'), '可参加考试')
  assert.strictEqual(examList.categoryForState('TIMEOUT_SUBMITTED'), '')
  assert.strictEqual(examList.categoryForState('SUBMITTED'), 'submitted')
  const overview = examList.buildOverview(fixtureExams.slice(0, 7))
  assert.deepStrictEqual(overview, { all: 7, notStarted: 1, available: 1, inProgress: 1, submitted: 2, ended: 2 })
  const opts = examList.buildCategoryOptions(fixtureExams.slice(0, 7))
  assert.strictEqual(opts[0].count, 7)
  assert.strictEqual(opts.find((i) => i.key === 'submitted').count, 2)
})

add('exam-list 卡片字段缺省、操作按钮与成绩状态不泄漏分数', () => {
  clearMpCache()
  const examList = require(path.join(MP, 'utils', 'exam-list.js'))
  const avail = examList.decorateExam(makeExam({ examId: 1, state: 'AVAILABLE', subjectName: '', paperTitle: '', durationMinutes: null, questionCount: undefined, totalScore: null }))
  assert.strictEqual(avail.action, 'detail')
  assert.strictEqual(avail.subjectPaperText, '课程与试卷信息未提供')
  assert.strictEqual(avail.durationText, '时长未提供')
  assert.strictEqual(avail.questionCountText, '题量未提供')
  assert.strictEqual(avail.totalScoreText, '总分未提供')
  const pub = examList.decorateExam(makeExam({ examId: 2, state: 'SUBMITTED', recordId: 9, releaseStatus: 'PUBLISHED', gradingStatus: 'AUTO_COMPLETED' }))
  assert.strictEqual(pub.action, 'result')
  assert.strictEqual(pub.actionLabel, '查看成绩')
  const pending = examList.decorateExam(makeExam({ examId: 3, state: 'SUBMITTED', recordId: 10, releaseStatus: 'NOT_READY', gradingStatus: 'PENDING_MANUAL' }))
  assert.strictEqual(pending.action, 'detail')
  assert.ok(pending.actionLabel.indexOf('查看详情') >= 0)
  assert.strictEqual(pending.scoreStateText, '待阅卷')
  const inProgress = examList.decorateExam(makeExam({ examId: 4, state: 'IN_PROGRESS', recordId: 11 }))
  assert.strictEqual(inProgress.action, 'answer')
  assert.strictEqual(inProgress.actionLabel, '继续答题')
  const ended = examList.decorateExam(makeExam({ examId: 5, state: 'ENDED' }))
  assert.strictEqual(ended.action, 'detail')
})

add('exam-list 分类/搜索仅基于已加载数据并生成明确范围提示', () => {
  clearMpCache()
  const examList = require(path.join(MP, 'utils', 'exam-list.js'))
  const loaded = fixtureExams.slice(0, 20).map(examList.decorateExam)
  const available = examList.filterExams(loaded, 'available', '')
  assert.ok(available.length > 0)
  assert.ok(available.every((item) => item.state === 'AVAILABLE'))
  const submitted = examList.filterExams(loaded, 'submitted', '')
  assert.ok(submitted.every((item) => item.state === 'SUBMITTED'))
  assert.strictEqual(examList.filterExams(loaded, 'all', '软件工程').length > 0, true)
  assert.ok(examList.filterExams(loaded, 'all', '软件工程').every((item) => item.searchSource.indexOf('软件工程') >= 0))
  assert.strictEqual(examList.filterExams(loaded, 'available', '不存在的关键词').length, 0)
  const scope = examList.buildScopeNote(20, 25)
  assert.ok(scope.indexOf('20') >= 0 && scope.indexOf('25') >= 0 && scope.indexOf('不代表全部考试') >= 0)
  const fullScope = examList.buildScopeNote(25, 25)
  assert.ok(fullScope.indexOf('已加载全部 25 场') >= 0)
  const searchScope = examList.buildSearchScope(20, 25, '高数')
  assert.ok(searchScope.indexOf('搜索范围') >= 0 && searchScope.indexOf('当前已加载的 20 场') >= 0 && searchScope.indexOf('不代表全部考试') >= 0)
  const summary = examList.buildListSummary(20, 25, 7, 'submitted', 'x')
  assert.ok(summary.indexOf('已加载 20/25 场') >= 0 && summary.indexOf('已交卷 7 场') >= 0)
  assert.strictEqual(examList.hasMorePages(20, 25), true)
  assert.strictEqual(examList.hasMorePages(25, 25), false)
})

add('exam-list mergeExamPages 去重且保持已有顺序', () => {
  clearMpCache()
  const examList = require(path.join(MP, 'utils', 'exam-list.js'))
  const merged = examList.mergeExamPages(
    [{ examId: 1 }, { examId: 2 }],
    [{ examId: 2 }, { examId: 3 }, { examId: 1 }, { examId: 4 }]
  )
  assert.deepStrictEqual(merged.map((i) => i.examId), [1, 2, 3, 4])
})

// ---------- 纯函数 exam-flow ----------
add('exam-flow 详情状态映射覆盖 5 种真实状态与未发布结果规则', () => {
  clearMpCache()
  const examFlow = require(path.join(MP, 'utils', 'exam-flow.js'))
  const notStarted = examFlow.decorateDetail(makeDetail({ state: 'NOT_STARTED' }))
  assert.strictEqual(notStarted.primaryAction, 'none')
  assert.strictEqual(notStarted.primaryDisabled, true)
  assert.strictEqual(notStarted.primaryLabel, '尚未开始')
  assert.ok(notStarted.statusText.indexOf('开考时间') >= 0)
  const available = examFlow.decorateDetail(makeDetail({ state: 'AVAILABLE' }))
  assert.strictEqual(available.primaryAction, 'confirm')
  assert.strictEqual(available.primaryLabel, '前往考试确认')
  assert.strictEqual(available.primaryDisabled, false)
  const inProgress = examFlow.decorateDetail(makeDetail({ state: 'IN_PROGRESS', recordId: 8, deadline: '2026-12-16T10:45:00', remainingSeconds: 120 }))
  assert.strictEqual(inProgress.primaryAction, 'answer')
  assert.strictEqual(inProgress.primaryLabel, '继续答题')
  assert.ok(inProgress.statusText.indexOf('答题截止') >= 0 && inProgress.statusText.indexOf('服务端') >= 0)
  const ended = examFlow.decorateDetail(makeDetail({ state: 'ENDED' }))
  assert.strictEqual(ended.primaryAction, 'none')
  assert.strictEqual(ended.primaryLabel, '考试已结束')
  const pending = examFlow.decorateDetailWithResult(
    examFlow.decorateDetail(makeDetail({ state: 'SUBMITTED', recordId: 12 })),
    { recordId: 12, releaseStatus: 'NOT_READY', gradingStatus: 'PENDING_MANUAL', totalScore: null },
    null
  )
  assert.strictEqual(pending.primaryAction, 'none')
  assert.strictEqual(pending.primaryDisabled, true)
  assert.ok(pending.statusText.indexOf('成绩尚未开放') >= 0 && pending.statusText.indexOf('待阅卷') >= 0)
  assert.strictEqual(pending.secondaryAction, 'history')
  const published = examFlow.decorateDetailWithResult(
    examFlow.decorateDetail(makeDetail({ state: 'SUBMITTED', recordId: 13 })),
    { recordId: 13, releaseStatus: 'PUBLISHED', gradingStatus: 'AUTO_COMPLETED', totalScore: 88 },
    null
  )
  assert.strictEqual(published.primaryAction, 'result')
  assert.strictEqual(published.primaryLabel, '查看结果')
  assert.strictEqual(published.primaryDisabled, false)
  assert.strictEqual(published.totalScoreText, '100 分')
  assert.strictEqual('earnedScore' in published, false)
  const resultError = examFlow.decorateDetailWithResult(
    examFlow.decorateDetail(makeDetail({ state: 'SUBMITTED', recordId: 14 })),
    null,
    { message: '网络连接失败' }
  )
  assert.strictEqual(resultError.primaryAction, 'result')
  assert.strictEqual(resultError.primaryLabel, '查看成绩状态')
})

add('exam-flow 确认页状态映射覆盖 5 种状态与成绩发布规则', () => {
  clearMpCache()
  const examFlow = require(path.join(MP, 'utils', 'exam-flow.js'))
  const available = examFlow.decorateConfirm(makeDetail({ state: 'AVAILABLE' }))
  assert.strictEqual(available.primaryAction, 'start')
  assert.strictEqual(available.primaryLabel, '确认并开始考试')
  assert.strictEqual(available.primaryDisabled, false)
  assert.strictEqual(available.secondaryAction, 'detailBack')
  const resume = examFlow.decorateConfirm(makeDetail({ state: 'IN_PROGRESS', recordId: 7, deadline: '2026-12-16T11:00:00' }))
  assert.strictEqual(resume.primaryAction, 'resume')
  assert.strictEqual(resume.primaryLabel, '继续答题')
  assert.ok(resume.statusText.indexOf('不会') >= 0 || resume.statusText.indexOf('原记录') >= 0)
  const notStarted = examFlow.decorateConfirm(makeDetail({ state: 'NOT_STARTED' }))
  assert.strictEqual(notStarted.primaryAction, 'none')
  assert.strictEqual(notStarted.primaryDisabled, true)
  assert.strictEqual(notStarted.secondaryAction, 'refresh')
  const ended = examFlow.decorateConfirm(makeDetail({ state: 'ENDED' }))
  assert.strictEqual(ended.primaryDisabled, true)
  assert.strictEqual(ended.primaryLabel, '考试已结束')
  const pending = examFlow.decorateConfirmWithResult(
    examFlow.decorateConfirm(makeDetail({ state: 'SUBMITTED', recordId: 15 })),
    { recordId: 15, releaseStatus: 'NOT_READY', gradingStatus: 'PENDING_MANUAL', totalScore: 99 },
    null
  )
  assert.strictEqual(pending.primaryAction, 'none')
  assert.strictEqual(pending.primaryDisabled, true)
  assert.strictEqual(pending.primaryLabel, '成绩尚未开放')
  assert.strictEqual(pending.secondaryAction, 'hall')
  assert.strictEqual(JSON.stringify(pending).indexOf('99 分'), -1)
  const published = examFlow.decorateConfirmWithResult(
    examFlow.decorateConfirm(makeDetail({ state: 'SUBMITTED', recordId: 16 })),
    { recordId: 16, releaseStatus: 'PUBLISHED', gradingStatus: 'AUTO_COMPLETED', totalScore: 77 },
    null
  )
  assert.strictEqual(published.primaryAction, 'result')
  assert.strictEqual(published.primaryLabel, '查看结果')
})

add('exam-flow classifyStartError 映射 403/404/409/5xx/断网/超时/401', () => {
  clearMpCache()
  const examFlow = require(path.join(MP, 'utils', 'exam-flow.js'))
  assert.strictEqual(examFlow.classifyStartError({ statusCode: 401, message: '未登录' }).kind, 'unauthorized')
  const forbidden = examFlow.classifyStartError({ statusCode: 403, message: '无权访问' })
  assert.strictEqual(forbidden.title, '无权参加该考试')
  assert.strictEqual(forbidden.canRetry, false)
  const notFound = examFlow.classifyStartError({ statusCode: 404, message: '考试不存在' })
  assert.strictEqual(notFound.title, '考试不存在或不可见')
  const conflictCases = [
    ['考试尚未开始', 'not_started'],
    ['考试已结束', 'ended'],
    ['本场考试已交卷', 'submitted'],
    ['考试已超时，系统已自动交卷', 'timeout'],
    ['考试未发布或已关闭', 'closed'],
    ['考试试卷快照缺失，请联系教师', 'snapshot'],
    ['考试试卷没有题目', 'empty']
  ]
  conflictCases.forEach(([message, kind]) => {
    const info = examFlow.classifyStartError({ statusCode: 409, message })
    assert.strictEqual(info.kind, 'conflict')
    assert.strictEqual(info.conflictKind, kind)
    assert.strictEqual(info.message, message)
    assert.strictEqual(info.canRetry, false)
    assert.strictEqual(info.canRefresh, true)
    assert.strictEqual(info.showResult, kind === 'submitted' || kind === 'timeout')
  })
  const server = examFlow.classifyStartError({ statusCode: 503, message: '服务维护中' })
  assert.strictEqual(server.title, '服务暂不可用')
  assert.strictEqual(server.canRetry, true)
  assert.ok(server.note.indexOf('不会重复创建') >= 0)
  const timeout = examFlow.classifyStartError({ timeout: true, message: '请求超时' })
  assert.strictEqual(timeout.kind, 'timeout')
  assert.strictEqual(timeout.canRetry, true)
  assert.ok(timeout.note.indexOf('不会重复创建') >= 0)
  const network = examFlow.classifyStartError({ network: true, message: '网络连接失败' })
  assert.strictEqual(network.kind, 'network')
  assert.strictEqual(network.canRetry, true)
  const load404 = examFlow.buildLoadError({ statusCode: 404, message: 'x' })
  assert.strictEqual(load404.retryable, false)
  const load500 = examFlow.buildLoadError({ statusCode: 500, message: 'x' }, '加载失败')
  assert.strictEqual(load500.retryable, true)
})

// ---------- 组件 exam-browser ----------
addAsync('exam-browser：首次加载真实分页、概览/分类计数、范围提示与加载事件', async () => {
  const ctx = createCtx()
  const calls = []
  const { instance } = loadComponent('components/exam-browser/exam-browser.js', ctx, {
    showOverview: true, showCategoryBar: true, showSearch: true
  }, {
    listExams(page, size) {
      calls.push([page, size])
      return Promise.resolve(pageOne(25))
    }
  })
  assert.strictEqual(calls.length, 0, 'attached 不应直接发起请求')
  await instance.ensureLoaded()
  assert.deepStrictEqual(calls, [[1, 20]])
  assert.strictEqual(instance.data.loaded, true)
  assert.strictEqual(instance.data.loading, false)
  assert.strictEqual(instance.data.loadedCount, 20)
  assert.strictEqual(instance.data.total, 25)
  assert.strictEqual(instance.data.hasMore, true)
  assert.strictEqual(instance.data.filteredExams.length, 20)
  assert.strictEqual(instance.data.overview.all, 20)
  assert.strictEqual(instance.data.overview.available, 6)
  assert.strictEqual(instance.data.overview.submitted, 8)
  assert.strictEqual(instance.data.categories.find((i) => i.key === 'available').count, 6)
  assert.ok(instance.data.scopeNote.indexOf('20') >= 0 && instance.data.scopeNote.indexOf('25') >= 0)
  assert.ok(instance.data.searchScopeNote.indexOf('当前已加载的 20 场') >= 0)
  assert.ok(instance.data.listSummary.indexOf('已加载 20/25 场') >= 0)
  const ev = instance.__events.find((i) => i.name === 'loaded')
  assert.ok(ev && ev.detail.total === 25 && ev.detail.loadedCount === 20)
  assert.strictEqual(instance.data.page, 1)
})

addAsync('exam-browser：分类筛选基于真实 state，切换分类触发 change 且不重复请求', async () => {
  const ctx = createCtx()
  let apiCalls = 0
  const { instance } = loadComponent('components/exam-browser/exam-browser.js', ctx, { showCategoryBar: true }, {
    listExams() {
      apiCalls += 1
      return Promise.resolve(pageOne(25))
    }
  })
  await instance.ensureLoaded()
  instance.selectCategory({ currentTarget: { dataset: { key: 'available' } } })
  assert.strictEqual(instance.data.activeCategory, 'available')
  assert.ok(instance.data.filteredExams.length > 0)
  assert.ok(instance.data.filteredExams.every((item) => item.state === 'AVAILABLE'))
  assert.strictEqual(apiCalls, 1)
  const change = instance.__events.filter((i) => i.name === 'change').pop()
  assert.ok(change && change.detail.category === 'available' && change.detail.title === '可参加考试')
  instance.selectCategory({ currentTarget: { dataset: { key: 'ended' } } })
  assert.ok(instance.data.filteredExams.every((item) => item.state === 'ENDED'))
  instance.openCategoryPage()
  const openCat = instance.__events.filter((i) => i.name === 'opencategory').pop()
  assert.ok(openCat && openCat.detail.category === 'ended' && openCat.detail.title === '已结束考试')
})

addAsync('exam-browser：搜索范围明确，关键词匹配名称/课程/试卷，空结果与清空恢复', async () => {
  const ctx = createCtx()
  const { instance } = loadComponent('components/exam-browser/exam-browser.js', ctx, { showCategoryBar: true }, {
    listExams() { return Promise.resolve(pageOne(25)) }
  })
  await instance.ensureLoaded()
  instance.onKeywordInput({ detail: { value: '高数' } })
  assert.ok(instance.data.filteredExams.length >= 1)
  assert.ok(instance.data.searchScopeNote.indexOf('搜索范围') >= 0 && instance.data.searchScopeNote.indexOf('高数') === -1)
  assert.ok(instance.data.searchScopeNote.indexOf('不代表全部考试') >= 0)
  instance.onKeywordInput({ detail: { value: '完全不存在' } })
  assert.strictEqual(instance.data.filteredExams.length, 0)
  instance.selectCategory({ currentTarget: { dataset: { key: 'available' } } })
  assert.strictEqual(instance.data.filteredExams.length, 0)
  instance.clearKeyword()
  assert.strictEqual(instance.data.keyword, '')
  assert.ok(instance.data.filteredExams.length > 0)
  instance.onKeywordInput({ detail: { value: '不存在' } })
  instance.resetFilters()
  assert.strictEqual(instance.data.keyword, '')
  assert.strictEqual(instance.data.activeCategory, 'all')
  assert.strictEqual(instance.data.filteredExams.length, 20)
  const resetEvent = instance.__events.filter((i) => i.name === 'reset').pop()
  assert.ok(resetEvent && resetEvent.detail.categoryReset === true)
})

addAsync('exam-browser：分页加载去重、并发点击保护与无更多数据状态', async () => {
  const ctx = createCtx()
  const calls = []
  const second = deferred()
  const { instance } = loadComponent('components/exam-browser/exam-browser.js', ctx, { showCategoryBar: true }, {
    listExams(page, size) {
      calls.push([page, size])
      if (page === 1) return Promise.resolve(pageOne(25))
      return second.promise
    }
  })
  await instance.ensureLoaded()
  const p1 = instance.loadMore()
  const p2 = instance.loadMore()
  assert.strictEqual(calls.length, 2, '并发 loadMore 只应触发一次下一页请求')
  assert.strictEqual(instance.data.loadingMore, true)
  second.resolve(pageTwoWithOverlap(25))
  const [r1, r2] = await Promise.all([p1, p2])
  assert.strictEqual(r1, true)
  assert.strictEqual(r2, false)
  assert.strictEqual(instance.data.loadedCount, 25)
  assert.strictEqual(instance.data.filteredExams.length, 25)
  assert.strictEqual(new Set(instance.data.filteredExams.map((i) => i.examId)).size, 25)
  assert.strictEqual(instance.data.hasMore, false)
  assert.strictEqual(instance.data.page, 2)
  assert.strictEqual(instance.data.scopeNote.indexOf('已加载全部 25 场') >= 0, true)
  const r3 = await instance.loadMore()
  assert.strictEqual(r3, false)
  assert.strictEqual(calls.length, 2)
  assert.strictEqual(instance.data.loadingMore, false)
})

addAsync('exam-browser：加载更多失败独立错误态保留已加载数据，重试成功', async () => {
  const ctx = createCtx()
  let page2Calls = 0
  let shouldFail = true
  const { instance } = loadComponent('components/exam-browser/exam-browser.js', ctx, { showCategoryBar: true }, {
    listExams(page) {
      if (page === 1) return Promise.resolve(pageOne(25))
      page2Calls += 1
      if (shouldFail) return Promise.reject({ statusCode: 500, message: '加载更多暂时失败' })
      return Promise.resolve(pageTwoWithOverlap(25))
    }
  })
  await instance.ensureLoaded()
  await instance.loadMore()
  assert.strictEqual(instance.data.loadedCount, 20)
  assert.strictEqual(instance.data.hasMore, true)
  assert.strictEqual(instance.data.moreError, '加载更多暂时失败')
  assert.strictEqual(instance.data.loadingMore, false)
  shouldFail = false
  await instance.retryLoadMore()
  assert.strictEqual(page2Calls, 2)
  assert.strictEqual(instance.data.loadedCount, 25)
  assert.strictEqual(instance.data.moreError, '')
})

addAsync('exam-browser：下拉刷新第一页，失败保留上次数据并显示刷新错误', async () => {
  const ctx = createCtx()
  let mode = 'ok'
  const calls = []
  const { instance } = loadComponent('components/exam-browser/exam-browser.js', ctx, { showCategoryBar: true }, {
    listExams(page, size) {
      calls.push([page, size])
      if (mode === 'fail') return Promise.reject({ statusCode: 503, message: '刷新服务不可用' })
      return Promise.resolve(pageOne(mode === 'ok' ? 25 : 20))
    }
  })
  await instance.ensureLoaded()
  instance.onKeywordInput({ detail: { value: '高数' } })
  const before = instance.data.filteredExams.map((i) => i.examId)
  mode = 'fail'
  const ok = await instance.refresh()
  assert.strictEqual(ok, false)
  assert.strictEqual(instance.data.refreshing, false)
  assert.strictEqual(instance.data.refreshError, '刷新服务不可用')
  assert.strictEqual(instance.data.loadedCount, 20)
  assert.deepStrictEqual(instance.data.filteredExams.map((i) => i.examId), before)
  assert.strictEqual(calls[calls.length - 1][0], 1)
  mode = 'full'
  const ok2 = await instance.refresh()
  assert.strictEqual(ok2, true)
  assert.strictEqual(instance.data.loadedCount, 20)
  assert.strictEqual(instance.data.total, 20)
  assert.strictEqual(instance.data.hasMore, false)
  assert.strictEqual(instance.data.refreshError, '')
  assert.strictEqual(instance.data.keyword, '高数')
})

addAsync('exam-browser：首次加载失败错误态可重试；401 不误报业务错误；空列表状态', async () => {
  const ctx = createCtx()
  let state = 'fail'
  const { instance } = loadComponent('components/exam-browser/exam-browser.js', ctx, { showCategoryBar: true }, {
    listExams() {
      if (state === 'fail') return Promise.reject({ statusCode: 500, message: '考试服务暂不可用' })
      if (state === '401') return Promise.reject({ statusCode: 401, message: '登录已失效' })
      if (state === 'empty') return Promise.resolve({ data: { page: 1, size: 20, total: 0, records: [] } })
      return Promise.resolve(pageOne(25))
    }
  })
  await instance.ensureLoaded()
  assert.strictEqual(instance.data.loaded, false)
  assert.strictEqual(instance.data.error, '考试服务暂不可用')
  assert.strictEqual(instance.data.rawCount, 0)
  assert.strictEqual(instance.data.loading, false)
  state = 'ok'
  const ok = await instance.refresh()
  assert.strictEqual(ok, true)
  assert.strictEqual(instance.data.loaded, true)
  assert.strictEqual(instance.data.error, '')
  state = '401'
  await instance.refresh()
  assert.strictEqual(instance.data.loading, false)
  assert.strictEqual(instance.data.refreshing, false)
  const fresh = loadComponent('components/exam-browser/exam-browser.js', ctx, { showCategoryBar: true }, {
    listExams() { return Promise.resolve({ data: { page: 1, size: 20, total: 0, records: [] } }) }
  }).instance
  await fresh.ensureLoaded()
  assert.strictEqual(fresh.data.loaded, true)
  assert.strictEqual(fresh.data.rawCount, 0)
  assert.strictEqual(fresh.data.filteredExams.length, 0)
  assert.ok(fresh.data.scopeNote.indexOf('暂无') >= 0)
  assert.strictEqual(fresh.data.overview.all, 0)
})

addAsync('exam-browser：卡片操作按真实状态跳转 detail/answer/result，未发布成绩不直达结果页', async () => {
  const ctx = createCtx()
  const { instance } = loadComponent('components/exam-browser/exam-browser.js', ctx, { showCategoryBar: true }, {
    listExams() { return Promise.resolve(pageOne(25)) }
  })
  await instance.ensureLoaded()
  instance.openExam({ currentTarget: { dataset: { id: 202 } } })
  instance.openExam({ currentTarget: { dataset: { id: 203 } } })
  instance.openExam({ currentTarget: { dataset: { id: 204 } } })
  instance.openExam({ currentTarget: { dataset: { id: 205 } } })
  instance.openExam({ currentTarget: { dataset: { id: 201 } } })
  assert.deepStrictEqual(ctx.calls.navigateTo, [
    '/pages/detail/detail?examId=202',
    '/pages/answer/answer?recordId=31&examId=203',
    '/pages/result/result?recordId=32',
    '/pages/detail/detail?examId=205',
    '/pages/detail/detail?examId=201'
  ])
})

addAsync('exam-browser：独立分类页通过 category 属性固定客户端筛选，不显示分类栏与概览', async () => {
  const ctx = createCtx()
  const { instance } = loadComponent('components/exam-browser/exam-browser.js', ctx, { category: 'available', showCategoryBar: false, showOverview: false }, {
    listExams() { return Promise.resolve(pageOne(25)) }
  })
  await instance.ensureLoaded()
  assert.strictEqual(instance.data.activeCategory, 'available')
  assert.ok(instance.data.filteredExams.length > 0)
  assert.ok(instance.data.filteredExams.every((item) => item.state === 'AVAILABLE'))
  instance.setProperty('category', 'submitted')
  assert.strictEqual(instance.data.activeCategory, 'submitted')
  assert.ok(instance.data.filteredExams.every((item) => item.state === 'SUBMITTED'))
  instance.onKeywordInput({ detail: { value: '不存在' } })
  instance.resetFilters()
  assert.strictEqual(instance.data.keyword, '')
  assert.strictEqual(instance.data.activeCategory, 'submitted', '固定分类页清空搜索不应改变分类属性')
})

// ---------- 大厅页 ----------
addAsync('hall 页面：登录守卫、真实用户展示、onShow/onReady 只触发一次 ensureLoaded', async () => {
  const ctx = createCtx()
  const { config, auth } = loadPage('pages/hall/hall.js', ctx)
  const page = instantiate(config)
  let ensureCalls = 0
  let refreshCalls = 0
  const browser = {
    ensureLoaded() { ensureCalls += 1; return Promise.resolve(true) },
    refresh() { refreshCalls += 1; return Promise.resolve(true) }
  }
  page.selectComponent = () => browser
  page.onLoad()
  assert.strictEqual(ensureCalls, 0)
  page.onShow()
  assert.strictEqual(ensureCalls, 0, 'onReady 前不请求，避免首屏渲染缺失')
  assert.strictEqual(page.data.displayName, '李同学')
  await page.onReady()
  assert.strictEqual(ensureCalls, 1)
  await page.onShow()
  assert.strictEqual(ensureCalls, 2, '已加载组件 onShow 调用 ensureLoaded，由其内部去重')
  auth.resetRedirectState()
})

addAsync('hall 页面：未登录跳转登录页且不加载数据；dirty 标记触发刷新并复位', async () => {
  const anonCtx = createCtx({ anonymous: true })
  const anonLoaded = loadPage('pages/hall/hall.js', anonCtx)
  const anonPage = instantiate(anonLoaded.config)
  let selected = 0
  anonPage.selectComponent = () => { selected += 1; return { ensureLoaded() {}, refresh() {} } }
  anonPage.onLoad()
  anonPage.onShow()
  await anonPage.onReady()
  assert.ok(anonCtx.calls.reLaunch.includes('/pages/login/login'))
  assert.strictEqual(selected, 0)
  anonLoaded.auth.resetRedirectState()

  const ctx = createCtx()
  const { config, auth } = loadPage('pages/hall/hall.js', ctx)
  const page = instantiate(config)
  let refreshCalls = 0
  let ensureCalls = 0
  const browser = { ensureLoaded() { ensureCalls += 1 }, refresh() { refreshCalls += 1; return Promise.resolve(true) } }
  page.selectComponent = () => browser
  page.onLoad()
  page.onShow()
  await page.onReady()
  assert.strictEqual(ensureCalls, 1)
  ctx.app.globalData.examListDirty = true
  await page.onShow()
  assert.strictEqual(refreshCalls, 1)
  assert.strictEqual(ctx.app.globalData.examListDirty, false)
  await page.onShow()
  assert.strictEqual(refreshCalls, 1)
  assert.strictEqual(ensureCalls, 2)
  auth.resetRedirectState()
})

addAsync('hall 页面：下拉刷新停止动画、独立分类页入口参数、历史/日历导航保留', async () => {
  const ctx = createCtx()
  const { config } = loadPage('pages/hall/hall.js', ctx)
  const page = instantiate(config)
  let refreshResolve
  let refreshCalls = 0
  const browser = {
    refresh() {
      refreshCalls += 1
      return new Promise((resolve) => { refreshResolve = resolve })
    },
    ensureLoaded() { return Promise.resolve(true) }
  }
  page.selectComponent = () => browser
  page.onLoad()
  page.onShow()
  page.onReady()
  const p = page.onPullDownRefresh()
  assert.strictEqual(refreshCalls, 1)
  refreshResolve(true)
  await p
  assert.strictEqual(ctx.calls.stopPullDownRefresh, 1)
  page.onCategoryChange({ detail: { category: 'available' } })
  page.onOpenCategory({ detail: { category: 'available', title: '可参加考试' } })
  page.onOpenCategory({ detail: { category: 'invalid', title: '' } })
  page.goHistory()
  page.goCalendar()
  assert.strictEqual(ctx.calls.navigateTo[0], '/pages/exam-category/exam-category?category=available&title=' + encodeURIComponent('可参加考试'))
  assert.strictEqual(ctx.calls.navigateTo[1], '/pages/exam-category/exam-category?category=all&title=' + encodeURIComponent('全部考试'))
  assert.strictEqual(ctx.calls.navigateTo[2], '/pages/history/history')
  assert.strictEqual(ctx.calls.navigateTo[3], '/pages/exam-calendar/exam-calendar')
  const failing = {
    refresh() { return Promise.reject(new Error('mock fail')) },
    ensureLoaded() { return Promise.resolve(true) }
  }
  page.selectComponent = () => failing
  await page.onPullDownRefresh()
  assert.strictEqual(ctx.calls.stopPullDownRefresh, 2)
})

// ---------- 分类页 ----------
addAsync('exam-category 页面：query 分类/标题解析、登录守卫、返回大厅、刷新与脏标记消费', async () => {
  const ctx = createCtx()
  const loaded = loadPage('pages/exam-category/exam-category.js', ctx)
  const page = instantiate(loaded.config)
  let ensureCalls = 0
  let refreshCalls = 0
  const browser = { ensureLoaded() { ensureCalls += 1 }, refresh() { refreshCalls += 1; return Promise.resolve(true) } }
  page.selectComponent = () => browser
  page.onLoad({ category: 'available', title: encodeURIComponent('可参加考试') })
  assert.strictEqual(page.data.category, 'available')
  assert.strictEqual(page.data.title, '可参加考试')
  assert.strictEqual(ensureCalls, 0)
  await page.onShow()
  await page.onReady()
  assert.strictEqual(ensureCalls, 1)
  await page.onShow()
  assert.strictEqual(ensureCalls, 2)
  ctx.app.globalData.examListDirty = true
  await page.onShow()
  assert.strictEqual(refreshCalls, 1)
  assert.strictEqual(ctx.app.globalData.examListDirty, true)
  await page.refreshList()
  assert.strictEqual(refreshCalls, 2)
  page.goHall()
  assert.ok(ctx.calls.switchTab.includes('/pages/hall/hall'))
  loaded.auth.resetRedirectState()

  const ctx2 = createCtx()
  const loaded2 = loadPage('pages/exam-category/exam-category.js', ctx2)
  const page2 = instantiate(loaded2.config)
  page2.selectComponent = () => ({ ensureLoaded() {} })
  page2.onLoad({ category: 'bogus', title: '伪造标题' })
  assert.strictEqual(page2.data.category, 'all')
  assert.strictEqual(page2.data.title, '全部考试')
  page2.onLoad({ category: 'submitted', title: encodeURIComponent('已交卷考试') })
  assert.strictEqual(page2.data.title, '已交卷考试')
  loaded2.auth.resetRedirectState()

  const anonCtx = createCtx({ anonymous: true })
  const anon = loadPage('pages/exam-category/exam-category.js', anonCtx)
  const anonPage = instantiate(anon.config)
  let selected = 0
  anonPage.selectComponent = () => { selected += 1; return { ensureLoaded() {} } }
  anonPage.onLoad({ category: 'available' })
  anonPage.onShow()
  await anonPage.onReady()
  assert.ok(anonCtx.calls.reLaunch.includes('/pages/login/login'))
  assert.strictEqual(selected, 0)
  anon.auth.resetRedirectState()
})

// ---------- 详情页 ----------
async function loadDetailPage(examId, rawDetail, extraApi, ctxOptions) {
  const ctx = createCtx(ctxOptions)
  const calls = { examDetail: [], getResult: [], startExam: [] }
  const overrides = Object.assign({
    examDetail(id) {
      calls.examDetail.push(id)
      if (rawDetail && rawDetail.__reject) return Promise.reject(rawDetail.__reject)
      return Promise.resolve({ data: rawDetail })
    },
    getResult(recordId) {
      calls.getResult.push(recordId)
      return Promise.resolve({ data: { recordId, releaseStatus: 'PUBLISHED', gradingStatus: 'AUTO_COMPLETED', totalScore: 88 } })
    },
    startExam() {
      calls.startExam.push(true)
      return Promise.resolve({ data: { recordId: 999 } })
    }
  }, extraApi || {})
  const loaded = loadPage('pages/detail/detail.js', ctx, overrides)
  const page = instantiate(loaded.config)
  page.onLoad({ examId })
  await flushTimes(4)
  return { ctx, page, calls, auth: loaded.auth }
}

addAsync('detail 页面：AVAILABLE 展示真实详情并进入考试确认页，不直接调用 start', async () => {
  const raw = makeDetail({ examId: 301, state: 'AVAILABLE', description: '考试说明来自后端 DTO。' })
  const { ctx, page, calls } = await loadDetailPage(301, raw)
  assert.deepStrictEqual(calls.examDetail, ['301'])
  assert.strictEqual(calls.startExam.length, 0)
  assert.strictEqual(page.data.loading, false)
  assert.strictEqual(page.data.exam.title, raw.title)
  assert.strictEqual(page.data.exam.description, '考试说明来自后端 DTO。')
  assert.strictEqual(page.data.exam.stateLabel, '可参加')
  assert.strictEqual(page.data.exam.primaryAction, 'confirm')
  assert.strictEqual(page.data.exam.primaryLabel, '前往考试确认')
  assert.strictEqual(page.data.exam.subjectText, raw.subjectName)
  assert.strictEqual(page.data.exam.paperText, raw.paperTitle)
  assert.strictEqual(page.data.exam.durationText, '90 分钟')
  assert.strictEqual(page.data.exam.questionCountText, '30 题')
  assert.strictEqual(page.data.exam.totalScoreText, '100 分')
  assert.strictEqual(page.data.exam.serverText, '2026-12-16 10:00')
  page.onPrimaryTap()
  assert.strictEqual(calls.startExam.length, 0)
  assert.deepStrictEqual(ctx.calls.navigateTo, ['/pages/exam-confirm/exam-confirm?examId=301'])
  page.onShow()
  assert.strictEqual(calls.examDetail.length, 1, 'onLoad 后首次 onShow 不重复请求')
  await page.onShow()
  assert.strictEqual(calls.examDetail.length, 2, '再次 onShow 执行静默刷新')
})

addAsync('detail 页面：NOT_STARTED/ENDED 展示不可参加原因且无开始入口', async () => {
  const notStarted = await loadDetailPage(302, makeDetail({ examId: 302, state: 'NOT_STARTED', startTime: '2026-12-28T09:00:00' }))
  assert.strictEqual(notStarted.page.data.exam.primaryDisabled, true)
  assert.strictEqual(notStarted.page.data.exam.primaryLabel, '尚未开始')
  assert.ok(notStarted.page.data.exam.statusText.indexOf('2026-12-28 09:00') >= 0)
  assert.strictEqual(notStarted.calls.startExam.length, 0)
  notStarted.page.onSecondaryTap()
  await flushTimes(3)
  assert.strictEqual(notStarted.calls.examDetail.length, 2)

  const ended = await loadDetailPage(303, makeDetail({ examId: 303, state: 'ENDED', endTime: '2026-11-01T11:00:00' }))
  assert.strictEqual(ended.page.data.exam.primaryDisabled, true)
  assert.strictEqual(ended.page.data.exam.primaryLabel, '考试已结束')
  assert.ok(ended.page.data.exam.statusText.indexOf('考试已结束') >= 0)
  assert.strictEqual(ended.calls.startExam.length, 0)
  ended.page.onSecondaryTap()
  assert.ok(ended.ctx.calls.switchTab.includes('/pages/hall/hall'))
  notStarted.auth.resetRedirectState()
  ended.auth.resetRedirectState()
})

addAsync('detail 页面：IN_PROGRESS 恢复入口携带 recordId 与 examId 进入旧答题页', async () => {
  const raw = makeDetail({ examId: 304, state: 'IN_PROGRESS', recordId: 61, deadline: '2026-12-16T10:45:00', remainingSeconds: 2700 })
  const { ctx, page } = await loadDetailPage(304, raw)
  assert.strictEqual(page.data.exam.primaryAction, 'answer')
  assert.strictEqual(page.data.exam.primaryLabel, '继续答题')
  assert.ok(page.data.exam.statusText.indexOf('45:00') >= 0)
  page.onPrimaryTap()
  assert.deepStrictEqual(ctx.calls.navigateTo, ['/pages/answer/answer?recordId=61&examId=304'])
})

addAsync('detail 页面：SUBMITTED 查询真实发布状态，PUBLISHED 展示结果入口且不复制分数', async () => {
  const raw = makeDetail({ examId: 305, state: 'SUBMITTED', recordId: 62 })
  const resultCalls = []
  const { ctx, page, calls } = await loadDetailPage(305, raw, {
    getResult(recordId) {
      resultCalls.push(recordId)
      return Promise.resolve({ data: { recordId, releaseStatus: 'PUBLISHED', gradingStatus: 'AUTO_COMPLETED', totalScore: 88, earnedScore: 88 } })
    }
  })
  assert.deepStrictEqual(calls.examDetail, ['305'])
  assert.deepStrictEqual(resultCalls, [62])
  assert.strictEqual(page.data.exam.resultStatusChecked, true)
  assert.strictEqual(page.data.exam.primaryAction, 'result')
  assert.strictEqual(page.data.exam.primaryLabel, '查看结果')
  assert.strictEqual(page.data.exam.secondaryAction, 'history')
  assert.strictEqual(page.data.exam.totalScoreText, '100 分')
  assert.strictEqual(JSON.stringify(page.data.exam).indexOf('"earnedScore":88'), -1)
  page.onPrimaryTap()
  assert.deepStrictEqual(ctx.calls.navigateTo, ['/pages/result/result?recordId=62'])
  page.onSecondaryTap()
  assert.deepStrictEqual(ctx.calls.navigateTo[1], '/pages/history/history')
})

addAsync('detail 页面：SUBMITTED 未发布（待阅卷/待发布）不展示分数且禁用查分入口', async () => {
  const cases = [
    { gradingStatus: 'PENDING_MANUAL', releaseStatus: 'NOT_READY', expect: '待阅卷' },
    { gradingStatus: 'AUTO_COMPLETED', releaseStatus: 'NOT_READY', expect: '待发布' }
  ]
  for (const item of cases) {
    const raw = makeDetail({ examId: 306, state: 'SUBMITTED', recordId: 63 })
    const ctx = createCtx()
    const loaded = loadPage('pages/detail/detail.js', ctx, {
      examDetail() { return Promise.resolve({ data: raw }) },
      getResult() { return Promise.resolve({ data: { recordId: 63, releaseStatus: item.releaseStatus, gradingStatus: item.gradingStatus, totalScore: 88, earnedScore: 88 } }) }
    })
    const page = instantiate(loaded.config)
    page.onLoad({ examId: 306 })
    await flushTimes(4)
    assert.strictEqual(page.data.exam.primaryAction, 'none')
    assert.strictEqual(page.data.exam.primaryDisabled, true)
    assert.strictEqual(page.data.exam.primaryLabel, item.expect)
    assert.ok(page.data.exam.statusText.indexOf('成绩尚未开放') >= 0)
    assert.ok(page.data.exam.statusText.indexOf('教师') >= 0 || page.data.exam.statusText.indexOf('待阅卷') >= 0)
    assert.strictEqual(page.data.exam.secondaryAction, 'history')
    assert.strictEqual(JSON.stringify(page.data.exam).indexOf('88'), -1, '未发布详情 DTO 不应包含分数')
    page.onPrimaryTap()
    assert.strictEqual(ctx.calls.navigateTo.length, 0)
    loaded.auth.resetRedirectState()
  }
})

addAsync('detail 页面：SUBMITTED 结果状态接口失败时显示待确认入口，不误报已开放', async () => {
  const raw = makeDetail({ examId: 307, state: 'SUBMITTED', recordId: 64 })
  const resultCalls = []
  const { page, calls, auth } = await loadDetailPage(307, raw, {
    getResult(recordId) {
      resultCalls.push(recordId)
      return Promise.reject({ network: true, message: '网络连接失败' })
    }
  })
  assert.strictEqual(page.data.exam.resultStatusChecked, false)
  assert.strictEqual(page.data.exam.resultStatusError, '网络连接失败')
  assert.strictEqual(page.data.exam.primaryAction, 'result')
  assert.strictEqual(page.data.exam.primaryLabel, '查看成绩状态')
  assert.ok(page.data.exam.statusText.indexOf('暂无法确认') >= 0)
  assert.deepStrictEqual(resultCalls, [64])
  assert.strictEqual(calls.examDetail.length, 1)
  auth.resetRedirectState()
})

addAsync('detail 页面：加载错误 404/403/500 与 401 语义正确，重试可恢复', async () => {
  const notFound = await loadDetailPage(308, { __reject: { statusCode: 404, message: '考试不存在' } })
  assert.strictEqual(notFound.page.data.loading, false)
  assert.strictEqual(notFound.page.data.errorTitle, '考试不存在或不可见')
  assert.strictEqual(notFound.page.data.retryable, false)
  assert.strictEqual(notFound.page.data.exam, null)
  notFound.auth.resetRedirectState()

  const forbidden = await loadDetailPage(309, { __reject: { statusCode: 403, message: '无权访问' } })
  assert.strictEqual(forbidden.page.data.errorTitle, '无权访问该考试')
  assert.strictEqual(forbidden.page.data.retryable, false)
  forbidden.auth.resetRedirectState()

  let failOnce = true
  const ctx = createCtx()
  const loaded = loadPage('pages/detail/detail.js', ctx, {
    examDetail() {
      if (failOnce) return Promise.reject({ statusCode: 500, message: '服务暂不可用' })
      return Promise.resolve({ data: makeDetail({ examId: 310, state: 'AVAILABLE' }) })
    }
  })
  const page = instantiate(loaded.config)
  page.onLoad({ examId: 310 })
  await flushTimes(3)
  assert.strictEqual(page.data.errorTitle, '考试详情加载失败')
  assert.strictEqual(page.data.retryable, true)
  assert.strictEqual(page.data.errorMessage, '服务暂不可用')
  failOnce = false
  await page.onRetry()
  assert.strictEqual(page.data.error, '')
  assert.strictEqual(page.data.exam.state, 'AVAILABLE')
  loaded.auth.resetRedirectState()

  const unauth = await loadDetailPage(311, { __reject: { statusCode: 401, message: '登录已失效' } })
  assert.strictEqual(unauth.page.data.loading, false)
  assert.strictEqual(unauth.page.data.error, '')
  assert.strictEqual(unauth.page.data.exam, null)
  unauth.auth.resetRedirectState()
})

addAsync('detail 页面：静默刷新失败保留已展示详情并给出刷新错误，返回按钮与未登录守卫正确', async () => {
  const raw = makeDetail({ examId: 312, state: 'AVAILABLE' })
  let count = 0
  const ctx = createCtx()
  const loaded = loadPage('pages/detail/detail.js', ctx, {
    examDetail() {
      count += 1
      if (count === 1) return Promise.resolve({ data: raw })
      return Promise.reject({ network: true, message: '网络不可用' })
    }
  })
  const page = instantiate(loaded.config)
  page.onLoad({ examId: 312 })
  await flushTimes(3)
  page.onShow()
  await page.onShow()
  assert.strictEqual(count, 2)
  assert.strictEqual(page.data.exam.examId, 312)
  assert.strictEqual(page.data.refreshError, '网络不可用')
  assert.strictEqual(page.data.refreshing, false)
  loaded.auth.resetRedirectState()

  const missing = loadPage('pages/detail/detail.js', createCtx())
  const missingPage = instantiate(missing.config)
  missingPage.onLoad({})
  assert.strictEqual(missingPage.data.errorTitle, '考试不存在')
  assert.strictEqual(missingPage.data.retryable, false)
  missing.auth.resetRedirectState()

  const anonCtx = createCtx({ anonymous: true })
  const anon = loadPage('pages/detail/detail.js', anonCtx, { examDetail() { throw new Error('不应请求') } })
  const anonPage = instantiate(anon.config)
  anonPage.onLoad({ examId: 312 })
  anonPage.onShow()
  assert.ok(anonCtx.calls.reLaunch.includes('/pages/login/login'))
  anon.auth.resetRedirectState()
})

// ---------- 确认页 ----------
async function loadConfirmPage(examId, rawDetail, extraApi, ctxOptions) {
  const ctx = createCtx(ctxOptions)
  const calls = { examDetail: [], getResult: [], startExam: [] }
  const overrides = Object.assign({
    examDetail(id) {
      calls.examDetail.push(id)
      if (rawDetail && rawDetail.__reject) return Promise.reject(rawDetail.__reject)
      return Promise.resolve({ data: rawDetail })
    },
    getResult(recordId) {
      calls.getResult.push(recordId)
      return Promise.resolve({ data: { recordId, releaseStatus: 'PUBLISHED', gradingStatus: 'AUTO_COMPLETED', totalScore: 88 } })
    },
    startExam(examId) {
      calls.startExam.push(examId)
      return Promise.resolve({ data: { recordId: 77, examId, title: '测试考试' } })
    }
  }, extraApi || {})
  const loaded = loadPage('pages/exam-confirm/exam-confirm.js', ctx, overrides)
  const page = instantiate(loaded.config)
  page.onLoad({ examId })
  await flushTimes(4)
  return { ctx, page, calls, auth: loaded.auth }
}

addAsync('exam-confirm：AVAILABLE 展示确认信息，确认后调用真实 start 并使用返回 recordId 进入答题页', async () => {
  const raw = makeDetail({ examId: 401, state: 'AVAILABLE', description: '确认页说明' })
  const { ctx, page, calls, auth } = await loadConfirmPage(401, raw)
  assert.strictEqual(page.data.loading, false)
  assert.strictEqual(page.data.exam.examId, 401)
  assert.strictEqual(page.data.exam.title, raw.title)
  assert.strictEqual(page.data.exam.primaryAction, 'start')
  assert.strictEqual(page.data.exam.primaryLabel, '确认并开始考试')
  assert.strictEqual(page.data.exam.primaryDisabled, false)
  assert.strictEqual(page.data.exam.durationText, '90 分钟')
  assert.strictEqual(page.data.exam.questionCountText, '30 题')
  assert.strictEqual(page.data.exam.totalScoreText, '100 分')
  assert.strictEqual(calls.startExam.length, 0)
  page.onShow()
  assert.strictEqual(calls.examDetail.length, 1)
  const ok = await page.confirmStart()
  assert.strictEqual(ok, true)
  assert.deepStrictEqual(calls.startExam, [401])
  assert.deepStrictEqual(ctx.calls.redirectTo, ['/pages/answer/answer?recordId=77&examId=401'])
  assert.strictEqual(ctx.app.globalData.examListDirty, true)
  assert.strictEqual(page.data.submitting, false)
  assert.strictEqual(page.data.submitError, null)
  auth.resetRedirectState()
})

addAsync('exam-confirm：连续点击只触发一次 start，不重复创建考试记录', async () => {
  const raw = makeDetail({ examId: 402, state: 'AVAILABLE' })
  const gate = deferred()
  let startCalls = 0
  const ctx = createCtx()
  const loaded = loadPage('pages/exam-confirm/exam-confirm.js', ctx, {
    examDetail() { return Promise.resolve({ data: raw }) },
    startExam(examId) {
      startCalls += 1
      return gate.promise.then(() => ({ data: { recordId: 88, examId } }))
    }
  })
  const page = instantiate(loaded.config)
  page.onLoad({ examId: 402 })
  await flushTimes(3)
  const p1 = page.confirmStart()
  const p2 = page.confirmStart()
  page.onPrimaryTap()
  assert.strictEqual(startCalls, 1)
  assert.strictEqual(page.data.submitting, true)
  gate.resolve()
  const [r1, r2] = await Promise.all([p1, p2])
  assert.strictEqual(r1, true)
  assert.strictEqual(r2, false)
  await flush()
  assert.strictEqual(startCalls, 1)
  assert.deepStrictEqual(ctx.calls.redirectTo, ['/pages/answer/answer?recordId=88&examId=402'])
  loaded.auth.resetRedirectState()
})

addAsync('exam-confirm：start 返回缺少 recordId 时不进入答题页并给出受控错误', async () => {
  const raw = makeDetail({ examId: 403, state: 'AVAILABLE' })
  const { ctx, page, calls, auth } = await loadConfirmPage(403, raw, {
    startExam(examId) {
      calls.startExam.push(examId)
      return Promise.resolve({ data: { examId, title: '缺少记录编号' } })
    }
  })
  const ok = await page.confirmStart()
  assert.strictEqual(ok, false)
  assert.strictEqual(ctx.calls.redirectTo.length, 0)
  assert.strictEqual(page.data.submitting, false)
  assert.strictEqual(page.data.submitError.title, '开始结果异常')
  assert.strictEqual(page.data.submitError.kind, 'invalid_response')
  assert.strictEqual(page.data.submitError.canRetry, true)
  auth.resetRedirectState()
})

addAsync('exam-confirm：redirectTo 失败给出未进入答题页提示，重试恢复同一真实记录', async () => {
  const raw = makeDetail({ examId: 404, state: 'AVAILABLE' })
  const ctx = createCtx()
  ctx.redirectToShouldFail = true
  let startCalls = 0
  const loaded = loadPage('pages/exam-confirm/exam-confirm.js', ctx, {
    examDetail() { return Promise.resolve({ data: raw }) },
    startExam(examId) {
      startCalls += 1
      return Promise.resolve({ data: { recordId: 91, examId } })
    }
  })
  const page = instantiate(loaded.config)
  page.onLoad({ examId: 404 })
  await flushTimes(3)
  const ok = await page.confirmStart()
  assert.strictEqual(ok, true)
  assert.strictEqual(page.data.submitError.title, '页面跳转失败')
  assert.strictEqual(page.data.submitError.canRetry, true)
  assert.strictEqual(page.data.submitting, false)
  assert.strictEqual(ctx.calls.redirectTo.length, 1)
  ctx.redirectToShouldFail = false
  const retried = await page.confirmStart()
  assert.strictEqual(retried, true)
  assert.strictEqual(startCalls, 2)
  assert.strictEqual(ctx.calls.redirectTo[1], '/pages/answer/answer?recordId=91&examId=404')
  loaded.auth.resetRedirectState()
})

addAsync('exam-confirm：401 交给统一认证处理，不展示业务错误；403/404/5xx 错误语义与重试正确', async () => {
  const unauthorized = await loadConfirmPage(405, makeDetail({ examId: 405, state: 'AVAILABLE' }), {
    startExam() { return Promise.reject({ statusCode: 401, message: '登录已失效' }) }
  })
  await unauthorized.page.confirmStart()
  assert.strictEqual(unauthorized.page.data.submitting, false)
  assert.strictEqual(unauthorized.page.data.submitError, null)
  assert.strictEqual(unauthorized.ctx.calls.redirectTo.length, 0)
  unauthorized.auth.resetRedirectState()

  const forbidden = await loadConfirmPage(406, makeDetail({ examId: 406, state: 'AVAILABLE' }), {
    startExam() { return Promise.reject({ statusCode: 403, message: '无权参加该考试' }) }
  })
  await forbidden.page.confirmStart()
  assert.strictEqual(forbidden.page.data.submitError.title, '无权参加该考试')
  assert.strictEqual(forbidden.page.data.submitError.canRetry, false)
  assert.strictEqual(forbidden.page.data.submitError.canBack, true)
  forbidden.auth.resetRedirectState()

  const notFound = await loadConfirmPage(407, makeDetail({ examId: 407, state: 'AVAILABLE' }), {
    startExam() { return Promise.reject({ statusCode: 404, message: '考试不存在' }) }
  })
  await notFound.page.confirmStart()
  assert.strictEqual(notFound.page.data.submitError.title, '考试不存在或不可见')
  assert.strictEqual(notFound.page.data.submitError.canRetry, false)
  notFound.auth.resetRedirectState()

  let fail = true
  const server = await loadConfirmPage(408, makeDetail({ examId: 408, state: 'AVAILABLE' }), {
    startExam(examId) {
      if (fail) {
        fail = false
        return Promise.reject({ statusCode: 503, message: '服务正在维护' })
      }
      return Promise.resolve({ data: { recordId: 101, examId } })
    }
  })
  await server.page.confirmStart()
  assert.strictEqual(server.page.data.submitError.title, '服务暂不可用')
  assert.strictEqual(server.page.data.submitError.message, '服务正在维护')
  assert.strictEqual(server.page.data.submitError.canRetry, true)
  assert.ok(server.page.data.submitError.note.indexOf('不会重复创建') >= 0)
  const retried = await server.page.confirmStart()
  assert.strictEqual(retried, true)
  assert.deepStrictEqual(server.ctx.calls.redirectTo, ['/pages/answer/answer?recordId=101&examId=408'])
  assert.strictEqual(server.page.data.submitError, null)
  server.auth.resetRedirectState()
})

addAsync('exam-confirm：409 按后端真实语义展示冲突，不重试、不误报成功，可重新核对状态', async () => {
  const raw = makeDetail({ examId: 409, state: 'AVAILABLE' })
  const cases = [
    ['考试尚未开始', 'not_started'],
    ['考试已结束', 'ended'],
    ['本场考试已交卷', 'submitted'],
    ['考试已超时，系统已自动交卷', 'timeout']
  ]
  for (const [message, conflictKind] of cases) {
    const { ctx, page, auth } = await loadConfirmPage(409, raw, {
      startExam() { return Promise.reject({ statusCode: 409, message }) }
    })
    const ok = await page.confirmStart()
    assert.strictEqual(ok, false)
    assert.strictEqual(ctx.calls.redirectTo.length, 0)
    assert.strictEqual(page.data.submitting, false)
    assert.strictEqual(page.data.submitError.title, '无法开始考试')
    assert.strictEqual(page.data.submitError.message, message)
    assert.strictEqual(page.data.submitError.conflictKind, conflictKind)
    assert.strictEqual(page.data.submitError.canRetry, false)
    assert.strictEqual(page.data.submitError.canRefresh, true)
    assert.strictEqual(page.data.submitError.showResult, false, '前端状态为 AVAILABLE 时未确认成绩发布，不展示查分按钮')
    auth.resetRedirectState()
  }
})

addAsync('exam-confirm：断网与超时结果不确定，不进入答题页，显式重试走幂等恢复', async () => {
  const raw = makeDetail({ examId: 410, state: 'AVAILABLE' })
  for (const error of [
    { network: true, message: '网络连接失败，请检查网络' },
    { timeout: true, message: '请求超时' }
  ]) {
    let attempts = 0
    const { ctx, page, auth } = await loadConfirmPage(410, raw, {
      startExam(examId) {
        attempts += 1
        if (attempts === 1) return Promise.reject(error)
        return Promise.resolve({ data: { recordId: 120, examId } })
      }
    })
    await page.confirmStart()
    assert.strictEqual(ctx.calls.redirectTo.length, 0)
    assert.strictEqual(page.data.submitting, false)
    assert.strictEqual(page.data.submitError.kind, error.timeout ? 'timeout' : 'network')
    assert.strictEqual(page.data.submitError.title, '网络异常，开始结果未确认')
    assert.strictEqual(page.data.submitError.canRetry, true)
    assert.ok(page.data.submitError.note.indexOf('未进入答题页') >= 0)
    assert.ok(page.data.submitError.note.indexOf('不会重复创建') >= 0)
    const retried = await page.confirmStart()
    assert.strictEqual(retried, true)
    assert.strictEqual(attempts, 2)
    assert.deepStrictEqual(ctx.calls.redirectTo, ['/pages/answer/answer?recordId=120&examId=410'])
    auth.resetRedirectState()
  }
})

addAsync('exam-confirm：NOT_STARTED/ENDED 不允许 start；IN_PROGRESS 继续答题恢复原记录', async () => {
  const notStarted = await loadConfirmPage(411, makeDetail({ examId: 411, state: 'NOT_STARTED', startTime: '2026-12-29T09:00:00' }))
  assert.strictEqual(notStarted.page.data.exam.primaryDisabled, true)
  assert.strictEqual(notStarted.page.data.exam.primaryLabel, '尚未开始')
  await notStarted.page.confirmStart()
  notStarted.page.onPrimaryTap()
  assert.strictEqual(notStarted.calls.startExam.length, 0)
  assert.strictEqual(notStarted.ctx.calls.redirectTo.length, 0)
  notStarted.page.onSecondaryTap()
  await flushTimes(3)
  assert.strictEqual(notStarted.calls.examDetail.length, 2)
  notStarted.auth.resetRedirectState()

  const ended = await loadConfirmPage(412, makeDetail({ examId: 412, state: 'ENDED' }))
  assert.strictEqual(ended.page.data.exam.primaryDisabled, true)
  assert.strictEqual(ended.page.data.exam.primaryLabel, '考试已结束')
  await ended.page.confirmStart()
  assert.strictEqual(ended.calls.startExam.length, 0)
  assert.strictEqual(ended.ctx.calls.redirectTo.length, 0)
  ended.auth.resetRedirectState()

  const resume = await loadConfirmPage(413, makeDetail({ examId: 413, state: 'IN_PROGRESS', recordId: 130, deadline: '2026-12-16T10:50:00' }), {
    startExam(examId) {
      return Promise.resolve({ data: { recordId: 130, examId } })
    }
  })
  assert.strictEqual(resume.page.data.exam.primaryAction, 'resume')
  assert.strictEqual(resume.page.data.exam.primaryLabel, '继续答题')
  assert.ok(resume.page.data.exam.statusText.indexOf('原记录') >= 0)
  const ok = await resume.page.confirmStart()
  assert.strictEqual(ok, true)
  assert.deepStrictEqual(resume.ctx.calls.redirectTo, ['/pages/answer/answer?recordId=130&examId=413'])
  resume.auth.resetRedirectState()
})

addAsync('exam-confirm：SUBMITTED 已发布可查结果、未发布禁用查分且不展示分数、不重复创建考试', async () => {
  const published = await loadConfirmPage(414, makeDetail({ examId: 414, state: 'SUBMITTED', recordId: 140 }), {
    getResult() { return Promise.resolve({ data: { recordId: 140, releaseStatus: 'PUBLISHED', gradingStatus: 'AUTO_COMPLETED', totalScore: 88 } }) }
  })
  assert.strictEqual(published.page.data.exam.primaryAction, 'result')
  assert.strictEqual(published.page.data.exam.primaryLabel, '查看结果')
  await published.page.confirmStart()
  assert.strictEqual(published.calls.startExam.length, 0)
  published.page.onPrimaryTap()
  assert.deepStrictEqual(published.ctx.calls.navigateTo, ['/pages/result/result?recordId=140'])
  published.page.onSecondaryTap()
  assert.ok(published.ctx.calls.switchTab.includes('/pages/hall/hall'))
  published.auth.resetRedirectState()

  const pending = await loadConfirmPage(415, makeDetail({ examId: 415, state: 'SUBMITTED', recordId: 141 }), {
    getResult() { return Promise.resolve({ data: { recordId: 141, releaseStatus: 'NOT_READY', gradingStatus: 'PENDING_MANUAL', totalScore: 88 } }) }
  })
  assert.strictEqual(pending.page.data.exam.primaryAction, 'none')
  assert.strictEqual(pending.page.data.exam.primaryDisabled, true)
  assert.strictEqual(pending.page.data.exam.primaryLabel, '成绩尚未开放')
  assert.ok(pending.page.data.exam.statusText.indexOf('成绩尚未开放') >= 0)
  assert.ok(pending.page.data.exam.statusText.indexOf('待阅卷') >= 0)
  assert.strictEqual(JSON.stringify(pending.page.data.exam).indexOf('"totalScore":88'), -1)
  await pending.page.confirmStart()
  pending.page.onPrimaryTap()
  assert.strictEqual(pending.calls.startExam.length, 0)
  assert.strictEqual(pending.ctx.calls.navigateTo.length, 0)
  pending.auth.resetRedirectState()
})

addAsync('exam-confirm：详情加载错误 404/500、静默刷新失败、返回详情与返回大厅行为正确', async () => {
  const notFound = await loadConfirmPage(416, { __reject: { statusCode: 404, message: '考试不存在' } })
  assert.strictEqual(notFound.page.data.errorTitle, '考试不存在或不可见')
  assert.strictEqual(notFound.page.data.retryable, false)
  assert.strictEqual(notFound.page.data.exam, null)
  notFound.auth.resetRedirectState()

  let fail = true
  const ctx = createCtx()
  const loaded = loadPage('pages/exam-confirm/exam-confirm.js', ctx, {
    examDetail() {
      if (fail) return Promise.reject({ statusCode: 500, message: '服务暂不可用' })
      return Promise.resolve({ data: makeDetail({ examId: 417, state: 'AVAILABLE' }) })
    }
  })
  const page = instantiate(loaded.config)
  page.onLoad({ examId: 417 })
  await flushTimes(3)
  assert.strictEqual(page.data.errorTitle, '考试确认信息加载失败')
  assert.strictEqual(page.data.retryable, true)
  fail = false
  await page.onRetry()
  assert.strictEqual(page.data.exam.examId, 417)
  assert.strictEqual(page.data.error, '')
  page.onShow()
  page.goDetailBack()
  assert.deepStrictEqual(ctx.calls.navigateBack, [1])
  ctx.navigateBackShouldFail = true
  page.goDetailBack()
  assert.ok(ctx.calls.redirectTo.includes('/pages/detail/detail?examId=417'))
  page.goHall()
  assert.ok(ctx.calls.switchTab.includes('/pages/hall/hall'))
  loaded.auth.resetRedirectState()

  const raw = makeDetail({ examId: 418, state: 'AVAILABLE' })
  let count = 0
  const ctx2 = createCtx()
  const loaded2 = loadPage('pages/exam-confirm/exam-confirm.js', ctx2, {
    examDetail() {
      count += 1
      if (count === 1) return Promise.resolve({ data: raw })
      return Promise.reject({ network: true, message: '网络不可用' })
    }
  })
  const page2 = instantiate(loaded2.config)
  page2.onLoad({ examId: 418 })
  await flushTimes(3)
  page2.onShow()
  await page2.onShow()
  assert.strictEqual(count, 2)
  assert.strictEqual(page2.data.refreshError, '网络不可用')
  assert.strictEqual(page2.data.exam.examId, 418)
  loaded2.auth.resetRedirectState()
})

addAsync('exam-confirm：未登录守卫、缺少 examId 参数受控错误', async () => {
  const missing = loadPage('pages/exam-confirm/exam-confirm.js', createCtx())
  const missingPage = instantiate(missing.config)
  missingPage.onLoad({})
  assert.strictEqual(missingPage.data.errorTitle, '考试不存在')
  assert.strictEqual(missingPage.data.retryable, false)
  missing.auth.resetRedirectState()

  const anonCtx = createCtx({ anonymous: true })
  const anon = loadPage('pages/exam-confirm/exam-confirm.js', anonCtx, { examDetail() { throw new Error('不应请求') } })
  const anonPage = instantiate(anon.config)
  anonPage.onLoad({ examId: 419 })
  anonPage.onShow()
  assert.ok(anonCtx.calls.reLaunch.includes('/pages/login/login'))
  anon.auth.resetRedirectState()
})

// ---------- 旧页面兼容 ----------
addAsync('旧页面兼容：answer 仍按 recordId 加载，忽略额外 examId 参数；result/review/history 入口保持', async () => {
  const answerCtx = createCtx()
  const answerRec = []
  const answerLoaded = loadPage('pages/answer/answer.js', answerCtx, {
    getRecord(recordId) {
      answerRec.push(recordId)
      return new Promise(() => {})
    }
  })
  const answerPage = instantiate(answerLoaded.config)
  answerPage.onLoad({ recordId: '55', examId: '202' })
  assert.deepStrictEqual(answerRec, ['55'])
  assert.strictEqual(answerPage.data.recordId, '55')
  answerPage.onUnload()
  answerLoaded.auth.resetRedirectState()

  const resultCtx = createCtx()
  const resultCalls = []
  const resultLoaded = loadPage('pages/result/result.js', resultCtx, {
    getResult(recordId) {
      resultCalls.push(recordId)
      return Promise.resolve({ data: { recordId, status: 'SUBMITTED', submitTime: '2026-12-16T09:10:00', startTime: '2026-12-16T09:00:00', deadline: '2026-12-16T10:00:00' } })
    }
  })
  const resultPage = instantiate(resultLoaded.config)
  resultPage.onLoad({ recordId: '56' })
  await flushTimes(3)
  assert.deepStrictEqual(resultCalls, ['56'])
  assert.strictEqual(resultPage.data.loading, false)
  assert.strictEqual(resultPage.data.result.statusLabel, '已交卷')
  resultPage.openReview()
  resultPage.goHall()
  assert.deepStrictEqual(resultCtx.calls.navigateTo, ['/pages/review/review?recordId=56'])
  assert.ok(resultCtx.calls.switchTab.includes('/pages/hall/hall'))
  resultLoaded.auth.resetRedirectState()

  const reviewCtx = createCtx()
  const reviewCalls = []
  const reviewLoaded = loadPage('pages/review/review.js', reviewCtx, {
    getReview(recordId) {
      reviewCalls.push(recordId)
      return Promise.resolve({
        data: {
          recordId,
          reviewStatus: 'COMPLETED',
          questionCount: 1,
          questions: [{ questionNo: 1, questionType: 'SINGLE', options: [{ key: 'A', text: '选项A' }, { key: 'B', text: '选项B' }], studentAnswer: 'A', correctAnswer: 'A', isCorrect: true, earnedScore: 5, totalScore: 5 }]
        }
      })
    }
  })
  const reviewPage = instantiate(reviewLoaded.config)
  reviewPage.onLoad({ recordId: '56' })
  await flushTimes(3)
  assert.deepStrictEqual(reviewCalls, ['56'])
  assert.strictEqual(reviewPage.data.review.questions.length, 1)
  assert.strictEqual(reviewPage.data.review.questions[0].statusLabel === undefined, true)
  assert.strictEqual(reviewPage.data.review.questions[0].statusText, '正确')
  reviewPage.goHistory()
  assert.ok(reviewCtx.calls.redirectTo.includes('/pages/history/history'))
  reviewLoaded.auth.resetRedirectState()

  const historyCtx = createCtx()
  const historyCalls = []
  const historyLoaded = loadPage('pages/history/history.js', historyCtx, {
    history(page, size) {
      historyCalls.push([page, size])
      return Promise.resolve({ data: { records: [{ recordId: 56, examId: 202, title: '历史考试', status: 'SUBMITTED', submitTime: '2026-12-16T09:10:00' }] } })
    }
  })
  const historyPage = instantiate(historyLoaded.config)
  await historyPage.onShow()
  await flushTimes(2)
  assert.deepStrictEqual(historyCalls, [[1, 30]])
  assert.strictEqual(historyPage.data.records.length, 1)
  assert.strictEqual(historyPage.data.records[0].statusLabel, '已交卷')
  historyPage.openResult({ currentTarget: { dataset: { id: 56 } } })
  assert.deepStrictEqual(historyCtx.calls.navigateTo, ['/pages/result/result?recordId=56'])
  historyLoaded.auth.resetRedirectState()
})

addAsync('旧页面兼容：result/review 对 401 与 409 的原有受控错误保持', async () => {
  const resultCtx = createCtx()
  const resultLoaded = loadPage('pages/result/result.js', resultCtx, {
    getResult() { return Promise.reject({ statusCode: 401, message: '登录已失效' }) }
  })
  const resultPage = instantiate(resultLoaded.config)
  resultPage.onLoad({ recordId: '57' })
  await flushTimes(2)
  assert.strictEqual(resultPage.data.loading, false)
  assert.strictEqual(resultPage.data.error, '')
  resultLoaded.auth.resetRedirectState()

  const reviewCtx = createCtx()
  const reviewLoaded = loadPage('pages/review/review.js', reviewCtx, {
    getReview() { return Promise.reject({ statusCode: 409, message: '成绩尚未开放' }) }
  })
  const reviewPage = instantiate(reviewLoaded.config)
  reviewPage.onLoad({ recordId: '57' })
  await flushTimes(2)
  assert.strictEqual(reviewPage.data.loading, false)
  assert.strictEqual(reviewPage.data.error, '成绩尚未开放，暂不能查看答题详情')
  reviewLoaded.auth.resetRedirectState()
})

async function main() {
  for (const item of tests) {
    if (item.async) {
      await recordAsync(item.name, item.fn)
    } else {
      record(item.name, item.fn)
    }
  }
  const passed = results.filter((i) => i.status === 'PASS').length
  const failed = results.filter((i) => i.status === 'FAIL').length
  const summary = {
    stage: 'A2-2',
    status: failed === 0 ? 'PASS' : 'FAIL',
    total: results.length,
    passed,
    failed,
    startedAt: context.startedAt,
    finishedAt: new Date().toISOString(),
    environment: context,
    results
  }
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true })
  fs.writeFileSync(EVIDENCE_FILE, JSON.stringify(summary, null, 2), 'utf8')
  console.log(JSON.stringify({ status: summary.status, total: summary.total, passed: summary.passed, failed: summary.failed, evidence: EVIDENCE_FILE }, null, 2))
  if (failed > 0) {
    results.filter((i) => i.status === 'FAIL').forEach((i) => {
      console.error('\nFAIL: ' + i.name + '\n' + i.error)
    })
    process.exit(1)
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
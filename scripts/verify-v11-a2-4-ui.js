/**
 * A2-4 学生成绩结果与详情页面 —— 微信开发者工具真实 UI 主流程验收（390×844）
 * 前置：
 *   1. 真实后端 127.0.0.1:8080 + MySQL 已运行；
 *   2. 微信开发者工具已打开 easyexam-miniprogram，cli auto --auto-port 9420 就绪；
 *   3. 模拟器设备为 iPhone 12/13 (Pro) 390×844（index 1）；
 *   4. docs/evidence/v11-a2-4/a2-4-fixtures.json 夹具存在（记录 A/B/G/C/D/U，其中 U 未交卷）。
 * 说明：本脚本不修改 main 学生夹具记录；动态刷新测试使用其他学生 a2_4_other 在一场混合考试上新建独立答卷，
 *       通过真实教师 API 完成评分/发布，再在真实小程序中 reLaunch 观察状态从待阅卷→待发布→已发布。
 */
const path = require('path')
const fs = require('fs')

const ROOT = 'D:\\vibe coding\\EasyExam'
const UI_DIR = path.join(ROOT, 'docs', 'evidence', 'v11-a2-4', 'ui')
const EVIDENCE_FILE = path.join(UI_DIR, 'ui-a2-4.json')
const API_BASE = 'http://127.0.0.1:8080'
const WS = 'ws://127.0.0.1:9420'
const FIXTURES = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs', 'evidence', 'v11-a2-4', 'a2-4-fixtures.json'), 'utf8'))

const evidence = {
  phase: 'A2_4_REAL_UI_MAIN',
  startedAt: new Date().toISOString(),
  runtime: null,
  fixtures: { accounts: FIXTURES.accounts, exams: FIXTURES.exams, records: FIXTURES.records, mediaKeyD: FIXTURES.mediaKeyD },
  checks: [],
  shots: [],
  layoutIssues: [],
  pages: {},
  dynamicReentry: null,
  error: null
}

function persist() {
  fs.mkdirSync(UI_DIR, { recursive: true })
  fs.writeFileSync(EVIDENCE_FILE, JSON.stringify(evidence, null, 2), 'utf8')
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function loadEnv() {
  const env = {}
  const envFile = path.join(ROOT, 'scripts', '.env.local')
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([^#][^=]*)=(.*)$/)
    if (m) env[m[1].trim()] = m[2].trim()
  }
  return env
}

function requireAutomator() {
  return require(path.join(ROOT, 'logs', 'mp-auto', 'node_modules', 'miniprogram-automator'))
}

async function connect() {
  const automator = requireAutomator()
  return automator.connect({ wsEndpoint: WS })
}

function pngInfo(file) {
  const b = fs.readFileSync(file)
  if (b.toString('ascii', 1, 4) !== 'PNG') throw new Error('not PNG: ' + file)
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20), bytes: b.length }
}

async function safeCurrentPage(mp) {
  try { return await mp.currentPage() } catch (_) { return null }
}

async function waitPath(mp, target, timeoutMs = 30000) {
  const started = Date.now()
  let current = null
  while (Date.now() - started < timeoutMs) {
    const page = await safeCurrentPage(mp)
    current = page && page.path
    if (current === target) return page
    await sleep(350)
  }
  throw new Error('等待页面超时: ' + target + '，当前: ' + current)
}

async function waitFor(fn, timeoutMs, label, interval = 280) {
  const started = Date.now()
  let lastErr = null
  while (Date.now() - started < timeoutMs) {
    try {
      if (await fn()) return true
    } catch (e) { lastErr = e }
    await sleep(interval)
  }
  throw new Error('等待条件超时: ' + label + (lastErr ? ' (' + lastErr.message + ')' : ''))
}

async function getPage(mp) {
  for (let i = 0; i < 12; i++) {
    try { return await mp.currentPage() } catch (_) { await sleep(300) }
  }
  throw new Error('currentPage 超时')
}

async function getData(page) {
  for (let i = 0; i < 12; i++) {
    try { return await page.data() } catch (_) { await sleep(250) }
  }
  throw new Error('page.data 超时')
}

async function reLaunch(mp, url) {
  await mp.evaluate((u) => { wx.reLaunch({ url: u }) }, url)
  await sleep(650)
}

async function navigateBack(mp, delta = 1) {
  await mp.evaluate((d) => { wx.navigateBack({ delta: d }) }, delta)
  await sleep(450)
}

async function clearSession(mp) {
  for (let i = 0; i < 4; i++) {
    try {
      await mp.callWxMethod('removeStorageSync', 'easyexam_token')
      await mp.callWxMethod('removeStorageSync', 'easyexam_user')
      return
    } catch (_) { await sleep(300) }
  }
}

async function shot(mp, name, meta) {
  const file = path.join(UI_DIR, name)
  let last = null
  for (let i = 0; i < 4; i++) {
    try {
      await mp.screenshot({ path: file })
      const info = pngInfo(file)
      const rel = path.relative(ROOT, file).replace(/\\/g, '/')
      const entry = Object.assign({ file: rel, width: info.width, height: info.height, bytes: info.bytes }, meta || {})
      evidence.shots.push(entry)
      return entry
    } catch (e) { last = e; await sleep(600) }
  }
  throw last
}

async function scroll(mp, top) {
  await mp.evaluate((y) => { wx.pageScrollTo({ scrollTop: y, duration: 0 }) }, top)
  await sleep(360)
}

async function tapText(page, selector, keyword) {
  const els = await page.$$(selector)
  for (const el of els) {
    const text = (await el.text()) || ''
    if (text.indexOf(keyword) >= 0) { await el.tap(); return text }
  }
  throw new Error('未找到包含文本「' + keyword + '」的元素: ' + selector)
}

async function tapBottomButton(mp, keyword, selector = '.btn') {
  await scroll(mp, 99999)
  const page = await getPage(mp)
  return tapText(page, selector, keyword)
}

async function waitPageData(mp, pathname, predicate, label, timeoutMs = 25000) {
  await waitPath(mp, pathname, 15000)
  await waitFor(async () => {
    const p = await getPage(mp)
    if (!p || p.path !== pathname) return false
    const d = await getData(p)
    return d && d.loading === false && predicate(d)
  }, timeoutMs, label, 350)
  const page = await getPage(mp)
  return { page, data: await getData(page) }
}

async function loginUI(mp, username, password) {
  await waitFor(async () => {
    const p = await safeCurrentPage(mp)
    if (!p || p.path !== 'pages/login/login') return false
    try {
      const els = await p.$$('.field-input')
      return els.length >= 2
    } catch (_) { return false }
  }, 35000, '登录页输入框就绪', 500)
  const page = await getPage(mp)
  const inputs = await page.$$('.field-input')
  if (inputs.length < 2) throw new Error('登录页输入框不足: ' + inputs.length)
  await inputs[0].input(username)
  await inputs[1].input(password)
  await sleep(150)
  await (await page.$('.btn')).tap()
  await waitPath(mp, 'pages/home/home', 30000)
}

async function layoutBoundsCheck(page, selectors, viewportWidth) {
  const issues = []
  let checked = 0
  for (const selector of selectors) {
    let els = []
    try { els = await page.$$(selector) } catch (_) { continue }
    for (const el of els) {
      let off = null
      let sz = null
      try { off = await el.offset() } catch (_) { off = null }
      try { sz = await el.size() } catch (_) { sz = null }
      if (!off || !sz || typeof off.left !== 'number' || typeof sz.width !== 'number') continue
      const width = Number(sz.width)
      const height = Number(sz.height)
      if (!(width > 0 && height > 0)) continue
      checked++
      const right = off.left + width
      if (off.left < -1 || right > viewportWidth + 1) {
        issues.push({ selector, left: off.left, width, height, right })
      }
    }
  }
  return { checked, issues }
}

async function audit(mp, selectors, tag, viewportWidth = 390) {
  const page = await getPage(mp)
  let bounds = { checked: 0, issues: [] }
  try { bounds = await layoutBoundsCheck(page, selectors, viewportWidth) } catch (e) { bounds = { checked: 0, issues: [], error: String(e.message || e) } }
  if (bounds.issues && bounds.issues.length) evidence.layoutIssues.push({ tag, issues: bounds.issues })
  return { tag, checked: bounds.checked, issues: bounds.issues || [] }
}

function check(name, cond, detail) {
  evidence.checks.push({ name, status: cond ? 'PASS' : 'FAIL', detail: detail || null })
  if (!cond) {
    evidence.error = name + ': ' + JSON.stringify(detail || null)
    persist()
    throw new Error(evidence.error)
  }
  persist()
}

async function cardRects(mp, selector) {
  return mp.evaluate((sel) => new Promise((resolve) => {
    const q = wx.createSelectorQuery()
    q.selectAll(sel).boundingClientRect()
    q.selectViewport().scrollOffset()
    q.exec((res) => {
      const rects = res[0] || []
      const scrollTop = (res[1] && res[1].scrollTop) || 0
      resolve(rects.map((r) => ({ top: r.top + scrollTop, left: r.left, width: r.width, height: r.height })))
    })
  }), selector)
}

async function tapLearningCard(mp, prefix) {
  const p = await getPage(mp)
  const d = await getData(p)
  const idx = (d.records || []).findIndex((r) => String(r.examTitle || '').indexOf(prefix) >= 0)
  if (idx < 0) throw new Error('成绩中心未找到标题包含「' + prefix + '」的记录: ' + (d.records || []).map((r) => r.examTitle).join(','))
  const rects = await cardRects(mp, '.learning-record-card')
  if (!rects[idx]) throw new Error('成绩中心卡片数量与数据不一致')
  await scroll(mp, Math.max(0, Math.round(rects[idx].top - 100)))
  const page = await getPage(mp)
  const cards = await page.$$('.learning-record-card')
  if (!cards[idx]) throw new Error('未找到成绩卡片索引 ' + idx)
  await cards[idx].tap()
}

async function api(method, pathname, token, body) {
  const headers = {}
  if (token) headers.Authorization = 'Bearer ' + token
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const res = await fetch(API_BASE + pathname, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  })
  const text = await res.text()
  let json = null
  try { json = JSON.parse(text) } catch (_) { json = null }
  return { status: res.status, json, text }
}

async function apiLogin(username, password) {
  const r = await api('POST', '/api/auth/login', null, { username, password })
  if (r.status !== 200 || !r.json || r.json.code !== 0) throw new Error('API 登录失败: ' + username + ' status=' + r.status)
  return { token: r.json.data.token, user: r.json.data.user }
}

async function uploadTempImage(token, marker) {
  const bytes = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('A2-4 png ' + marker, 'utf8')])
  const form = new FormData()
  form.append('file', new Blob([bytes], { type: 'image/png' }), 'a2-4-dynamic-' + marker + '.png')
  const res = await fetch(API_BASE + '/api/files?kind=IMAGE', { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: form })
  const text = await res.text()
  let json = null
  try { json = JSON.parse(text) } catch (_) { json = null }
  if (res.status !== 200 || !json || !json.data || !json.data.fileKey) throw new Error('动态记录上传附件失败: ' + res.status + ' ' + text.slice(0, 200))
  return { fileKey: json.data.fileKey, kind: json.data.kind, status: json.data.status, originalName: json.data.originalName, sizeBytes: json.data.sizeBytes }
}
async function ensureDynamicRecord(otherToken, teacherToken) {
  const hist = await api('GET', '/api/student/history?page=1&size=50', otherToken)
  const records = (hist.json && hist.json.data && hist.json.data.records) || []
  // 按顺序挑选其他学生尚未参加过的混合题型考试，避免复用已发布记录。
  const candidateExams = [FIXTURES.exams.C, FIXTURES.exams.D, FIXTURES.exams.B, FIXTURES.exams.G]
  // 若上次运行已创建且尚未发布的动态记录（如脚本中途失败），直接复用，避免重复造数。
  for (const r of records) {
    if (candidateExams.indexOf(Number(r.examId)) < 0) continue
    const rr = await api('GET', '/api/student/exam-records/' + r.recordId + '/result', otherToken)
    const rd = rr.json && rr.json.data
    if (rr.status === 200 && rd && rd.releaseStatus !== 'PUBLISHED') {
      return {
        recordId: r.recordId, examId: r.examId, resumed: true,
        questionIds: { SHORT: 286, MEDIA: 287, CODE: 288 },
        afterSubmit: { gradingStatus: rd.gradingStatus, releaseStatus: rd.releaseStatus, totalScore: rd.totalScore },
        teacherToken
      }
    }
  }
  let examId = null
  for (const id of candidateExams) {
    const used = records.some((r) => Number(r.examId) === Number(id))
    if (!used) { examId = id; break }
  }
  if (!examId) throw new Error('其他学生可用动态刷新考试均已消耗: ' + JSON.stringify(records.map((r) => ({ recordId: r.recordId, examId: r.examId }))))
  const start = await api('POST', '/api/student/exams/' + examId + '/start', otherToken)
  const startData = start.json && start.json.data
  const recordId = startData && startData.recordId
  if (start.status !== 200 || !recordId) throw new Error('动态记录开始考试失败: ' + start.status + ' ' + start.text.slice(0, 200))
  const qByType = {}
  ;(startData.questions || []).forEach((q) => { qByType[q.type] = q.questionId })
  const uploaded = await uploadTempImage(otherToken, 'dynamic-' + Date.now())
  const answerBody = {
    answers: [
      { questionId: qByType.SINGLE, answer: 'A' },
      { questionId: qByType.MULTIPLE, answer: 'A,C' },
      { questionId: qByType.JUDGE, answer: 'T' },
      { questionId: qByType.FILL, answerJson: { blanks: [{ no: 1, value: 'Tomcat' }, { no: 2, value: '8081' }] } },
      { questionId: qByType.SHORT, answerText: '动态刷新验证：第一行。\n  第二行：重新进入应刷新状态。' },
      { questionId: qByType.MEDIA, answerText: '动态刷新验证：媒体题文字说明（带真实上传附件）。', attachmentKeys: [uploaded.fileKey] },
      { questionId: qByType.CODE, answerJson: { language: 'PYTHON' }, answerText: 'def add(a, b):\n    return a + b' }
    ]
  }
  const saved = await api('PUT', '/api/student/exam-records/' + recordId + '/answers', otherToken, answerBody)
  if (saved.status !== 200 || !saved.json || saved.json.code !== 0) throw new Error('动态记录保存答案失败: ' + saved.status + ' ' + saved.text.slice(0, 200))
  const submitted = await api('POST', '/api/student/exam-records/' + recordId + '/submit', otherToken)
  const sr = submitted.json && submitted.json.data
  if (submitted.status !== 200 || !sr || sr.gradingStatus !== 'PENDING_MANUAL' || sr.releaseStatus !== 'NOT_READY') {
    throw new Error('动态记录交卷状态异常: ' + submitted.status + ' ' + submitted.text.slice(0, 200))
  }
  return {
    recordId, examId, resumed: false,
    questionIds: {
      SINGLE: qByType.SINGLE, MULTIPLE: qByType.MULTIPLE, JUDGE: qByType.JUDGE, FILL: qByType.FILL,
      SHORT: qByType.SHORT, MEDIA: qByType.MEDIA, CODE: qByType.CODE
    },
    mediaKey: uploaded.fileKey,
    afterSubmit: { gradingStatus: sr.gradingStatus, releaseStatus: sr.releaseStatus, totalScore: sr.totalScore }
  }
}

;(async () => {
  fs.mkdirSync(UI_DIR, { recursive: true })
  const env = loadEnv()
  const studentUser = FIXTURES.accounts.student
  const otherUser = FIXTURES.accounts.otherStudent
  const studentPass = env.DEMO_STUDENT_PASSWORD
  const teacherUser = env.DEMO_TEACHER_USERNAME
  const teacherPass = env.DEMO_TEACHER_PASSWORD
  const rec = FIXTURES.records
  const exp = FIXTURES.expected

  const mp = await connect()
  const info = await mp.systemInfo()
  const win = await mp.evaluate(() => {
    const i = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
    return { windowWidth: i.windowWidth, windowHeight: i.windowHeight, screenWidth: i.screenWidth, screenHeight: i.screenHeight, statusBarHeight: i.statusBarHeight, pixelRatio: i.pixelRatio }
  }).catch(() => null)
  evidence.runtime = { model: info.model, screenWidth: info.screenWidth, screenHeight: info.screenHeight, pixelRatio: info.pixelRatio, SDKVersion: info.SDKVersion, windowInfo: win }
  check('模拟器真实运行时为 390×844（iPhone 12/13 Pro）', Number(info.screenWidth) === 390 && Number(info.screenHeight) === 844,
    { model: info.model, screenWidth: info.screenWidth, screenHeight: info.screenHeight, pixelRatio: info.pixelRatio, SDKVersion: info.SDKVersion, windowInfo: win })

  // 0. 真实 UI 登录 a2_4_student
  await clearSession(mp)
  await reLaunch(mp, '/pages/login/login')
  await loginUI(mp, studentUser, studentPass)
  const tokenStore = await mp.callWxMethod('getStorageSync', 'easyexam_token')
  check('真实 UI 登录 a2_4_student 成功并进入首页', !!tokenStore, { tokenStored: !!tokenStore })

  // 1. 首页快捷入口 → 学习中心成绩中心
  await waitFor(async () => {
    const p = await safeCurrentPage(mp)
    if (!p || p.path !== 'pages/home/home') return false
    return !!(await p.$('#quick-learning'))
  }, 20000, '首页学习中心快捷入口就绪', 400)
  let page = await getPage(mp)
  const quick = await page.$('#quick-learning')
  check('首页存在学习中心快捷入口', !!quick)
  await quick.tap()
  let loaded = await waitPageData(mp, 'pages/learning-center/learning-center', (d) => Array.isArray(d.records) && d.records.length > 0 && d.hasMore === false, '学习中心成绩中心加载')
  page = loaded.page
  let d = loaded.data
  evidence.pages.learningCenter = {
    total: d.total,
    recordIds: d.records.map((r) => r.recordId),
    records: d.records.map((r) => ({
      recordId: r.recordId, examTitle: r.examTitle, published: r.published, scoreText: r.scoreText,
      stageCode: r.stage && r.stage.code, stageLabel: r.stage && r.stage.label,
      stageTitle: r.stage && r.stage.title, actionLabel: r.actionLabel, submitTimeText: r.submitTimeText, questionCountText: r.questionCountText
    }))
  }
  const hcRecords = d.records
  check('成绩中心展示真实 history 接口 5 条记录（A/B/G/C/D），未交卷 U 不出现',
    d.total === 5 && hcRecords.length === 5 && !hcRecords.some((r) => Number(r.recordId) === rec.U) &&
    [rec.A, rec.B, rec.G, rec.C, rec.D].every((id) => hcRecords.some((r) => Number(r.recordId) === id)),
    { total: d.total, ids: hcRecords.map((r) => r.recordId) })
  const byId = {}
  hcRecords.forEach((r) => { byId[Number(r.recordId)] = r })
  check('成绩中心：已发布记录 A/D 展示真实分数，未发布记录 B/G/C 不展示分数（空字符串而非 0）',
    byId[rec.A].published === true && byId[rec.A].scoreText === String(exp.A.totalScore) &&
    byId[rec.D].published === true && byId[rec.D].scoreText === String(exp.D.totalScore) &&
    [rec.B, rec.G, rec.C].every((id) => byId[id].published === false && byId[id].scoreText === '' && String(byId[id].stage && byId[id].stage.label).indexOf('已发布') < 0),
    { A: { published: byId[rec.A].published, scoreText: byId[rec.A].scoreText }, D: { published: byId[rec.D].published, scoreText: byId[rec.D].scoreText }, B: { published: byId[rec.B].published, scoreText: byId[rec.B].scoreText, stage: byId[rec.B].stage }, G: { published: byId[rec.G].published, scoreText: byId[rec.G].scoreText, stage: byId[rec.G].stage }, C: { published: byId[rec.C].published, scoreText: byId[rec.C].scoreText, stage: byId[rec.C].stage } })
  check('成绩中心：未发布记录区分待阅卷/阅卷中/待发布，且操作入口文案为查看处理进度',
    byId[rec.B].stage.label === '待阅卷' && byId[rec.G].stage.label === '阅卷中' && byId[rec.C].stage.label === '待发布' &&
    byId[rec.B].actionLabel === '查看处理进度' && byId[rec.G].actionLabel === '查看处理进度' && byId[rec.C].actionLabel === '查看处理进度' &&
    byId[rec.A].actionLabel === '查看成绩详情' && byId[rec.D].actionLabel === '查看成绩详情',
    { labels: [byId[rec.B].stage.label, byId[rec.G].stage.label, byId[rec.C].stage.label], actions: [byId[rec.B].actionLabel, byId[rec.A].actionLabel] })
  await scroll(mp, 0)
  await shot(mp, '01-learning-center-top.png', { page: 'learning-center', state: 'top', result: 'PASS', note: '学习中心顶部：历史考试入口与成绩中心标题' })
  await scroll(mp, 470)
  await shot(mp, '02-learning-center-scores.png', { page: 'learning-center', state: 'scores', result: 'PASS', note: '成绩中心列表：已发布显示真实分数，未发布显示待阅卷/阅卷中/待发布且无分数' })
  const learningAudits = []
  learningAudits.push(await audit(mp, ['.page', '.learning-hero', '.learning-menu', '.learning-item', '.learning-record-card', '.score-published-row', '.score-pending-box', '.score-action-row'], 'learning-scores'))
  evidence.pages.learningCenter.audits = learningAudits

  // 2. 成绩中心点击待阅卷 B → 结果页 B（待阅卷）
  await tapLearningCard(mp, exp.B.titlePrefix)
  loaded = await waitPageData(mp, 'pages/result/result', (x) => !!x.result, '待阅卷结果页 B')
  page = loaded.page
  d = loaded.data
  evidence.pages.resultB = {
    examTitle: d.result.examTitle, published: d.result.published, isWaitingManual: d.result.isWaitingManual,
    totalScoreText: d.result.totalScoreText, showFullScore: d.result.showFullScore, showCorrectCount: d.result.showCorrectCount,
    canViewReview: d.result.canViewReview, canViewScoreDetail: d.result.canViewScoreDetail,
    stage: d.result.stage, scoreStateLabel: d.result.scoreStateLabel, submitTimeText: d.result.submitTimeText
  }
  check('状态B 待阅卷 result：显示等待教师阅卷，不展示总分/满分/正确题数，无答题与成绩详情入口',
    Number(d.result.recordId) === rec.B && d.result.published === false && d.result.isWaitingManual === true &&
    d.result.totalScoreText === '' && d.result.showFullScore === false && d.result.showCorrectCount === false &&
    d.result.canViewReview === false && d.result.canViewScoreDetail === false &&
    d.result.stage.title === '等待教师阅卷' && String(d.result.stage.description).indexOf('主观题需要教师评分') >= 0 &&
    !/SECRET_|graderComment|correctAnswer|referenceAnswer|rubric/i.test(JSON.stringify(d.result)),
    evidence.pages.resultB)
  await scroll(mp, 0)
  check('状态B result 页面 DOM 不渲染 .result-score / .result-full 分数元素', (await page.$('.result-score')) === null && (await page.$('.result-full')) === null)
  await shot(mp, '03-result-B-waiting-manual.png', { page: 'result', state: 'B PENDING_MANUAL/NOT_READY', result: 'PASS', note: '状态B 待阅卷结果页：等待教师阅卷、当前状态待阅卷、无分数卡片' })
  const resultBAudits = [await audit(mp, ['.page', '.result-hero', '.result-pending', '.card', '.pending-tip', '.btn'], 'result-B-top')]
  await scroll(mp, 99999)
  await shot(mp, '04-result-B-bottom.png', { page: 'result', state: 'B bottom', result: 'PASS', note: '状态B 底部：成绩尚未发布说明、返回考试大厅/成绩中心/刷新状态' })
  resultBAudits.push(await audit(mp, ['.pending-tip', '.btn'], 'result-B-bottom'))
  evidence.pages.resultB.audits = resultBAudits
  await tapBottomButton(mp, '返回成绩中心')
  await waitPageData(mp, 'pages/learning-center/learning-center', (x) => Array.isArray(x.records) && x.records.length > 0, 'B 返回成绩中心')
  check('状态B 结果页点击返回成绩中心回到学习中心', (await getPage(mp)).path === 'pages/learning-center/learning-center')

  // 3. 成绩中心点击部分评分 G → 结果页 G（阅卷中）
  await tapLearningCard(mp, exp.G.titlePrefix)
  loaded = await waitPageData(mp, 'pages/result/result', (x) => !!x.result, '部分评分结果页 G')
  d = loaded.data
  evidence.pages.resultG = {
    published: d.result.published, isGrading: d.result.isGrading, totalScoreText: d.result.totalScoreText,
    stage: d.result.stage, scoreStateLabel: d.result.scoreStateLabel, canViewReview: d.result.canViewReview
  }
  check('部分评分 G result：阅卷中/成绩尚未开放，不展示分数与答案入口',
    Number(d.result.recordId) === rec.G && d.result.published === false && d.result.isGrading === true &&
    d.result.totalScoreText === '' && d.result.stage.title === '教师正在阅卷' && d.result.scoreStateLabel === '阅卷中' &&
    d.result.canViewReview === false && !/SECRET_|graderComment|correctAnswer/i.test(JSON.stringify(d.result)),
    evidence.pages.resultG)
  await scroll(mp, 0)
  await shot(mp, '05-result-G-grading.png', { page: 'result', state: 'G GRADING/NOT_READY', result: 'PASS', note: '部分评分结果页：教师正在阅卷、无分数、无标准答案/评语' })
  await tapBottomButton(mp, '返回成绩中心')
  await waitPageData(mp, 'pages/learning-center/learning-center', (x) => Array.isArray(x.records) && x.records.length > 0, 'G 返回成绩中心')

  // 4. 成绩中心点击待发布 C → 结果页 C（阅卷完成待发布）
  await tapLearningCard(mp, exp.C.titlePrefix)
  loaded = await waitPageData(mp, 'pages/result/result', (x) => !!x.result, '待发布结果页 C')
  page = loaded.page
  d = loaded.data
  evidence.pages.resultC = {
    published: d.result.published, isWaitingRelease: d.result.isWaitingRelease, totalScoreText: d.result.totalScoreText,
    stage: d.result.stage, scoreStateLabel: d.result.scoreStateLabel, canViewReview: d.result.canViewReview, canViewScoreDetail: d.result.canViewScoreDetail
  }
  check('状态C 待发布 result：阅卷已完成，等待成绩发布；不展示总分与人工题得分',
    Number(d.result.recordId) === rec.C && d.result.published === false && d.result.isWaitingRelease === true &&
    d.result.totalScoreText === '' && d.result.showFullScore === false && d.result.showCorrectCount === false &&
    d.result.canViewReview === false && d.result.canViewScoreDetail === false &&
    d.result.stage.title === '阅卷已完成，等待成绩发布' && d.result.scoreStateLabel === '待发布' &&
    !/SECRET_|graderComment|correctAnswer/i.test(JSON.stringify(d.result)),
    evidence.pages.resultC)
  await scroll(mp, 0)
  check('状态C result 页面 DOM 不渲染分数元素', (await page.$('.result-score')) === null && (await page.$('.result-full')) === null)
  await shot(mp, '06-result-C-waiting-release.png', { page: 'result', state: 'C COMPLETED/READY', result: 'PASS', note: '状态C 待发布结果页：阅卷已完成等待成绩发布、不展示总分' })
  const resultCAudits = [await audit(mp, ['.page', '.result-hero', '.result-pending', '.card', '.pending-tip', '.btn'], 'result-C-top')]
  await scroll(mp, 99999)
  await shot(mp, '07-result-C-bottom.png', { page: 'result', state: 'C bottom', result: 'PASS', note: '状态C 底部：成绩尚未发布说明与返回入口' })
  resultCAudits.push(await audit(mp, ['.pending-tip', '.btn'], 'result-C-bottom'))
  evidence.pages.resultC.audits = resultCAudits
  await tapBottomButton(mp, '返回成绩中心')
  await waitPageData(mp, 'pages/learning-center/learning-center', (x) => Array.isArray(x.records) && x.records.length > 0, 'C 返回成绩中心')

  // 5. 成绩中心点击已发布纯客观 A → 单次成绩详情 A
  await tapLearningCard(mp, exp.A.titlePrefix)
  loaded = await waitPageData(mp, 'pages/score-detail/score-detail', (x) => !!x.detail, '成绩详情 A')
  page = loaded.page
  d = loaded.data
  evidence.pages.scoreDetailA = {
    recordId: d.detail.recordId, published: d.detail.published, totalScoreText: d.detail.totalScoreText, fullScoreText: d.detail.fullScoreText,
    showFullScore: d.detail.showFullScore, showObjectiveScore: d.detail.showObjectiveScore, objectiveScoreText: d.detail.objectiveScoreText,
    showSubjectiveScore: d.detail.showSubjectiveScore, questionCountText: d.detail.questionCountText, examTimeText: d.detail.examTimeText,
    showCorrectCount: d.detail.showCorrectCount, correctCountText: d.detail.correctCountText, scoreStateLabel: d.detail.scoreStateLabel,
    isPurePublished: d.detail.isPurePublished, isMixedPublished: d.detail.isMixedPublished
  }
  check('成绩中心已发布记录 A 进入成绩详情：总分 30 / 满分 30，客观题 30，无人工分项，3 题，含真实考试时间窗',
    Number(d.detail.recordId) === rec.A && d.detail.published === true && d.detail.totalScoreText === '30' && d.detail.fullScoreText === '30' &&
    d.detail.showFullScore === true && d.detail.showObjectiveScore === true && d.detail.objectiveScoreText === '30' &&
    d.detail.showSubjectiveScore === false && d.detail.questionCountText === '3' &&
    d.detail.examTimeText !== '未提供' && String(d.detail.examTimeText).indexOf(' 至 ') > 0 &&
    d.detail.isPurePublished === true && d.detail.isMixedPublished === false && d.detail.scoreStateLabel === '已发布',
    evidence.pages.scoreDetailA)
  await scroll(mp, 0)
  await shot(mp, '08-score-detail-A-pure.png', { page: 'score-detail', state: 'A pure published', result: 'PASS', note: '纯客观已发布成绩详情：30 / 30、客观题得分 30、题目数量 3、成绩已发布' })
  const sdAAudits = [await audit(mp, ['.page', '.detail-hero', '.card', '.detail-score', '.btn'], 'score-detail-A-top')]
  await scroll(mp, 99999)
  await shot(mp, '09-score-detail-A-bottom.png', { page: 'score-detail', state: 'A bottom', result: 'PASS', note: '纯客观成绩详情底部：成绩概览与返回成绩中心/考试大厅入口' })
  sdAAudits.push(await audit(mp, ['.tip-card', '.btn'], 'score-detail-A-bottom'))
  evidence.pages.scoreDetailA.audits = sdAAudits
  await tapBottomButton(mp, '返回成绩中心')
  await waitPageData(mp, 'pages/learning-center/learning-center', (x) => Array.isArray(x.records) && x.records.length > 0, '详情 A 返回成绩中心')
  check('成绩详情 A 点击返回成绩中心回到学习中心', (await getPage(mp)).path === 'pages/learning-center/learning-center')

  // 6. 直接进入已发布结果页 D（模拟交卷后进入结果页）
  await reLaunch(mp, '/pages/result/result?recordId=' + rec.D)
  loaded = await waitPageData(mp, 'pages/result/result', (x) => !!x.result, '已发布混合结果页 D')
  page = loaded.page
  d = loaded.data
  evidence.pages.resultD = {
    recordId: d.result.recordId, published: d.result.published, isMixedPublished: d.result.isMixedPublished,
    totalScoreText: d.result.totalScoreText, fullScoreText: d.result.fullScoreText, showFullScore: d.result.showFullScore,
    showCorrectCount: d.result.showCorrectCount, correctCountText: d.result.correctCountText,
    scoreStateLabel: d.result.scoreStateLabel, stage: d.result.stage, submitTimeText: d.result.submitTimeText
  }
  check('状态D 已发布结果页：75.5 / 90，正确题数由后端提供并展示，含人工题说明，提供答题详情与成绩详情入口',
    Number(d.result.recordId) === rec.D && d.result.published === true && d.result.isMixedPublished === true &&
    d.result.totalScoreText === '75.5' && d.result.fullScoreText === '90' && d.result.showFullScore === true &&
    d.result.showCorrectCount === true && d.result.correctCountText === '4' &&
    d.result.scoreStateLabel === '已发布' && d.result.stage.title === '成绩已发布' &&
    d.result.canViewReview === true && d.result.canViewScoreDetail === true,
    evidence.pages.resultD)
  await scroll(mp, 0)
  await shot(mp, '10-result-D-published.png', { page: 'result', state: 'D COMPLETED/PUBLISHED', result: 'PASS', note: '状态D 已发布结果页：75.5 / 90 分、已发布、含人工题说明' })
  const resultDAudits = [await audit(mp, ['.page', '.result-hero', '.result-score', '.card', '.btn'], 'result-D-top')]
  await scroll(mp, 99999)
  await shot(mp, '11-result-D-published-bottom.png', { page: 'result', state: 'D bottom', result: 'PASS', note: '已发布结果页底部：考试名称/交卷时间/成绩状态/试卷满分/正确题数及查看详情按钮' })
  resultDAudits.push(await audit(mp, ['.card', '.tip-card', '.btn'], 'result-D-bottom'))
  evidence.pages.resultD.audits = resultDAudits

  // 6.1 结果页 D → 查看成绩详情 → 原生返回 → 再次查看成绩详情
  await tapBottomButton(mp, '查看成绩详情')
  loaded = await waitPageData(mp, 'pages/score-detail/score-detail', (x) => !!x.detail && Number(x.detail.recordId) === rec.D, '结果页 D 进入成绩详情 D')
  d = loaded.data
  evidence.pages.scoreDetailD = {
    recordId: d.detail.recordId, published: d.detail.published, totalScoreText: d.detail.totalScoreText, fullScoreText: d.detail.fullScoreText,
    showFullScore: d.detail.showFullScore, showObjectiveScore: d.detail.showObjectiveScore, objectiveScoreText: d.detail.objectiveScoreText,
    showSubjectiveScore: d.detail.showSubjectiveScore, subjectiveScoreText: d.detail.subjectiveScoreText,
    showQuestionCount: d.detail.showQuestionCount, questionCountText: d.detail.questionCountText,
    showCorrectCount: d.detail.showCorrectCount, correctCountText: d.detail.correctCountText,
    showWrongCount: d.detail.showWrongCount, wrongCountText: d.detail.wrongCountText,
    showUnansweredCount: d.detail.showUnansweredCount, unansweredCountText: d.detail.unansweredCountText,
    examTimeText: d.detail.examTimeText, submitTimeText: d.detail.submitTimeText, isMixedPublished: d.detail.isMixedPublished,
    scoreStateLabel: d.detail.scoreStateLabel
  }
  check('状态D 成绩详情：总分 75.5 / 满分 90、客观 30、人工 45.5、7 题、正确 4/错误 3/未作答 0，都是后端字段',
    Number(d.detail.recordId) === rec.D && d.detail.published === true && d.detail.totalScoreText === '75.5' && d.detail.fullScoreText === '90' &&
    d.detail.showObjectiveScore === true && d.detail.objectiveScoreText === '30' &&
    d.detail.showSubjectiveScore === true && d.detail.subjectiveScoreText === '45.5' &&
    d.detail.showQuestionCount === true && d.detail.questionCountText === '7' &&
    d.detail.showCorrectCount === true && d.detail.correctCountText === '4' &&
    d.detail.showWrongCount === true && d.detail.wrongCountText === '3' &&
    d.detail.showUnansweredCount === true && d.detail.unansweredCountText === '0' &&
    d.detail.examTimeText !== '未提供' && String(d.detail.examTimeText).indexOf(' 至 ') > 0 && d.detail.isMixedPublished === true &&
    d.detail.scoreStateLabel === '已发布',
    evidence.pages.scoreDetailD)
  await scroll(mp, 0)
  await shot(mp, '12-score-detail-D-mixed.png', { page: 'score-detail', state: 'D mixed published', result: 'PASS', note: '含人工题已发布成绩详情：75.5 / 90、客观题 30、人工题 45.5、7 题、已发布' })
  const sdDAudits = [await audit(mp, ['.page', '.detail-hero', '.card', '.detail-score', '.btn'], 'score-detail-D-top')]
  await scroll(mp, 99999)
  await shot(mp, '13-score-detail-D-bottom.png', { page: 'score-detail', state: 'D bottom', result: 'PASS', note: '混合成绩详情底部：成绩概览（总分/满分/客观/人工/正确/错误/未作答）与查看历史答题详情入口' })
  sdDAudits.push(await audit(mp, ['.card', '.tip-card', '.btn'], 'score-detail-D-bottom'))
  evidence.pages.scoreDetailD.audits = sdDAudits

  // 6.2 原生返回路径：score-detail D → result D
  await navigateBack(mp, 1)
  await sleep(500)
  const backPage = await waitPath(mp, 'pages/result/result', 10000)
  await waitFor(async () => {
    const p = await getPage(mp); const dd = await getData(p)
    return p.path === 'pages/result/result' && dd.loading === false && !!dd.result && Number(dd.result.recordId) === rec.D
  }, 20000, '返回结果页 D 并重新加载', 350)
  check('从成绩详情原生返回结果页 D，结果页重新加载且仍展示 75.5 / 90', Number((await getData(backPage)).result.totalScoreText) === 75.5 || (await getData(backPage)).result.totalScoreText === '75.5')
  await tapBottomButton(mp, '查看成绩详情')
  await waitPageData(mp, 'pages/score-detail/score-detail', (x) => !!x.detail && Number(x.detail.recordId) === rec.D, '再次进入成绩详情 D')

  // 7. 成绩详情 D → 历史答题详情 review D
  await tapBottomButton(mp, '查看历史答题详情')
  loaded = await waitPageData(mp, 'pages/review/review', (x) => !!x.review && x.blocked === false, '七题型历史答题详情 D')
  page = loaded.page
  d = loaded.data
  const rv = d.review
  evidence.pages.reviewD = {
    examTitle: rv.examTitle, showScore: rv.showScore, earnedScoreText: rv.earnedScoreText, totalScoreText: rv.totalScoreText,
    subjectiveScoreText: rv.subjectiveScoreText, correctCountText: rv.correctCountText, wrongCountText: rv.wrongCountText,
    unansweredCountText: rv.unansweredCountText, questionCountText: rv.questionCountText, statusLabel: rv.statusLabel,
    questions: rv.questions.map((q) => ({
      questionId: q.questionId, questionNo: q.questionNo, questionType: q.questionType, typeLabel: q.typeLabel,
      earnedScoreText: q.earnedScoreText, totalScoreText: q.totalScoreText, statusText: q.statusText, statusClass: q.statusClass,
      isManual: q.isManual, hasCorrectAnswer: q.hasCorrectAnswer, hasAnalysis: q.hasAnalysis,
      optionCount: q.options.length, optionSelected: q.options.filter((o) => o.selected).map((o) => o.key),
      optionCorrect: q.options.filter((o) => o.correct).map((o) => o.key),
      fillRows: q.fillRows, studentAnswerText: q.studentAnswerText, shortAnswerDisplay: q.shortAnswerDisplay,
      mediaTextDisplay: q.mediaTextDisplay, codeText: q.codeText, codeLanguageLabel: q.codeLanguageLabel,
      attachments: q.attachments.map((a) => ({ fileKey: a.fileKey, kindLabel: a.kindLabel, originalName: a.originalName, contentType: a.contentType, sizeText: a.sizeText })),
      manual: q.manual, analysisText: q.analysisText
    }))
  }
  check('review 概览：75.5 / 90 分、人工题得分 45.5、答对 4 / 答错 3 / 未作答 0、7 题、已发布',
    rv.showScore === true && rv.earnedScoreText === '75.5' && rv.totalScoreText === '90' && rv.subjectiveScoreText === '45.5' &&
    rv.correctCountText === '4' && rv.wrongCountText === '3' && rv.unansweredCountText === '0' && rv.questionCountText === '7' &&
    rv.statusLabel === '成绩已发布',
    { earned: rv.earnedScoreText, total: rv.totalScoreText, subjective: rv.subjectiveScoreText, counts: [rv.correctCountText, rv.wrongCountText, rv.unansweredCountText, rv.questionCountText] })
  check('review 返回七题型且顺序为 SINGLE, MULTIPLE, JUDGE, FILL, SHORT, MEDIA, CODE',
    rv.questions.map((q) => q.questionType).join(',') === 'SINGLE,MULTIPLE,JUDGE,FILL,SHORT,MEDIA,CODE' &&
    rv.questions.map((q) => q.typeLabel).join(',') === '单选题,多选题,判断题,填空题,简答题,多媒体题,编程题' &&
    rv.questions.every((q) => q.hasAnalysis === true && q.hasCorrectAnswer === true && String(q.analysisText).length > 0),
    { types: rv.questions.map((q) => q.questionType), labels: rv.questions.map((q) => q.typeLabel) })
  const q0 = rv.questions[0]
  const q1 = rv.questions[1]
  const q2 = rv.questions[2]
  const q3 = rv.questions[3]
  const q4 = rv.questions[4]
  const q5 = rv.questions[5]
  const q6 = rv.questions[6]
  check('SINGLE 单选题：4 选项、我的选择 A / 标准答案 A、10/10、正确、解析可见',
    q0.options.length === 4 && q0.options.filter((o) => o.selected).map((o) => o.key).join(',') === 'A' &&
    q0.options.filter((o) => o.correct).map((o) => o.key).join(',') === 'A' && q0.earnedScoreText === '10' && q0.totalScoreText === '10' &&
    q0.statusText === '正确' && q0.studentAnswerText.indexOf('A. reactive') === 0 && q0.correctAnswerText.indexOf('A. reactive') === 0,
    { selected: q0.options.filter((o) => o.selected).map((o) => o.key), correct: q0.options.filter((o) => o.correct).map((o) => o.key), earned: q0.earnedScoreText + '/' + q0.totalScoreText })
  check('MULTIPLE 多选题：4 选项、我的选择 A,C / 标准答案 A,C、10/10、正确',
    q1.options.length === 4 && q1.options.filter((o) => o.selected).map((o) => o.key).join(',') === 'A,C' &&
    q1.options.filter((o) => o.correct).map((o) => o.key).join(',') === 'A,C' && q1.earnedScoreText === '10' && q1.totalScoreText === '10' && q1.statusText === '正确',
    { selected: q1.options.filter((o) => o.selected).map((o) => o.key), correct: q1.options.filter((o) => o.correct).map((o) => o.key) })
  check('JUDGE 判断题：正确/错误 2 选项、我的答案 正确 / 标准答案 正确、10/10、正确',
    q2.options.length === 2 && q2.studentAnswerText === '正确' && q2.correctAnswerText === '正确' &&
    q2.earnedScoreText === '10' && q2.totalScoreText === '10' && q2.statusText === '正确',
    { student: q2.studentAnswerText, correct: q2.correctAnswerText, options: q2.options.map((o) => o.key) })
  check('FILL 填空题：2 空逐空对应，Tomcat 正确 / 8081 错误，标准答案 Spring Boot 与 8080，得分 0/10',
    q3.fillRows.length === 2 &&
    q3.fillRows[0].label === '第 1 空' && q3.fillRows[0].studentDisplay === 'Tomcat' && q3.fillRows[0].correct === true && q3.fillRows[0].correctLabel === '正确' && q3.fillRows[0].acceptedText.indexOf('Spring Boot') >= 0 &&
    q3.fillRows[1].label === '第 2 空' && q3.fillRows[1].studentDisplay === '8081' && q3.fillRows[1].correct === false && q3.fillRows[1].correctLabel === '错误' && q3.fillRows[1].acceptedText.indexOf('8080') >= 0 &&
    q3.earnedScoreText === '0' && q3.totalScoreText === '10' && q3.statusText === '错误',
    { fillRows: q3.fillRows, earned: q3.earnedScoreText + '/' + q3.totalScoreText })
  check('SHORT 简答题：展示主观答案（保留换行缩进）、人工得分 12.5/15、教师评语、参考答案与解析',
    q4.shortAnswerDisplay.indexOf('\n  第二行') >= 0 && q4.earnedScoreText === '12.5' && q4.totalScoreText === '15' &&
    q4.isManual === true && q4.manual.show === true && q4.manual.scoreText === '12.5 / 15 分' && q4.manual.statusLabel === '教师已评分' &&
    q4.manual.hasComment === true && q4.manual.comment === '要点完整，表述清晰（A2-4 验收）' &&
    q4.correctAnswerText.indexOf('SECRET_SHORT_REF_A24') >= 0 && q4.statusText === '错误',
    { earned: q4.earnedScoreText + '/' + q4.totalScoreText, comment: q4.manual.comment, status: q4.statusText })
  check('MEDIA 多媒体题：文字说明、已绑定 1 个图片附件元数据（无物理路径）、人工 15/15 与评语',
    q5.mediaTextDisplay.indexOf('A2-4 媒体说明（状态D）') >= 0 && q5.attachments.length === 1 &&
    q5.attachments[0].fileKey === FIXTURES.mediaKeyD && q5.attachments[0].originalName === 'a2-4-media-状态D.png' &&
    q5.attachments[0].contentType === 'image/png' && q5.attachments[0].kindLabel === '图片' && q5.attachments[0].isImage === true &&
    q5.attachments[0].localPath === '' && q5.earnedScoreText === '15' && q5.totalScoreText === '15' &&
    q5.manual.hasComment === true && q5.manual.comment === '附件已核验，说明完整（A2-4 验收）' && q5.statusText === '正确' &&
    !/storedPath|gradedBy|referenceAnswer/i.test(JSON.stringify(rv)),
    { attachment: { fileKey: q5.attachments[0].fileKey, name: q5.attachments[0].originalName, kind: q5.attachments[0].kindLabel, size: q5.attachments[0].sizeText }, earned: q5.earnedScoreText + '/' + q5.totalScoreText })
  check('CODE 编程题：展示提交代码文本、保留换行与 4 空格缩进、语言 Python、不执行声明、人工 18/20 与评语',
    q6.codeText === 'def add(a, b):\n    return a + b' && q6.codeText.indexOf('\n    return a + b') >= 0 &&
    q6.codeLanguageLabel === 'Python' && q6.earnedScoreText === '18' && q6.totalScoreText === '20' &&
    q6.manual.hasComment === true && q6.manual.comment === '实现正确，缩进规范（A2-4 验收）' &&
    q6.correctAnswerText.indexOf('SECRET_CODE_REF_A24') >= 0 && q6.statusText === '错误',
    { codeText: q6.codeText, language: q6.codeLanguageLabel, earned: q6.earnedScoreText + '/' + q6.totalScoreText })
  await scroll(mp, 0)
  await shot(mp, '14-review-D-top.png', { page: 'review', state: 'D published top', result: 'PASS', note: '历史答题详情顶部：考试标题、学生、75.5 / 90、成绩已发布、概览卡' })

  // 7.1 七题型逐题截图 + 布局检查
  const reviewAudits = []
  const questionShots = [
    { idx: 0, file: '15-review-01-single.png', note: '单选题：4 选项选中 A 与标准答案 A、10/10 正确、解析' },
    { idx: 1, file: '16-review-02-multiple.png', note: '多选题：4 选项选中 A/C 与标准答案 A/C、10/10 正确' },
    { idx: 2, file: '17-review-03-judge.png', note: '判断题：正确/错误 2 选项、我的答案正确、10/10' },
    { idx: 3, file: '18-review-04-fill.png', note: '填空题：第 1 空 Tomcat 正确 / Spring Boot，第 2 空 8081 错误 / 8080，0/10' },
    { idx: 4, file: '19-review-05-short.png', note: '简答题：多行主观答案、人工评分 12.5/15、教师评语、参考答案' },
    { idx: 5, file: '20-review-06-media.png', note: '多媒体题：文字说明、提交附件卡片、人工 15/15、教师评语、参考要点' },
    { idx: 6, file: '21-review-07-code.png', note: '编程题：提交代码保留换行缩进、语言 Python、不执行不编译声明、人工 18/20、评语' }
  ]
  for (const item of questionShots) {
    const rects = await cardRects(mp, '.question-card')
    if (!rects[item.idx]) throw new Error('未找到第 ' + (item.idx + 1) + ' 张题目卡片')
    await scroll(mp, Math.max(0, Math.round(rects[item.idx].top - 12)))
    await shot(mp, item.file, { page: 'review', state: 'question-' + (item.idx + 1) + '-' + rv.questions[item.idx].questionType, result: 'PASS', note: item.note })
    reviewAudits.push(await audit(mp, ['.page', '.review-hero', '.question-card', '.question-head', '.question-meta', '.question-content', '.option-row', '.answer-row', '.fill-row', '.text-block', '.attachment-card', '.code-block', '.manual-box', '.comment-box', '.analysis'], 'review-q' + (item.idx + 1)))
  }

  // 7.2 MEDIA 附件真实鉴权下载 + 字节校验 + 内联图片展示
  const attRect = await cardRects(mp, '.attachment-card')
  if (!attRect[0]) throw new Error('未找到 MEDIA 附件卡片')
  await scroll(mp, Math.max(0, Math.round(attRect[0].top - 150)))
  await shot(mp, '22-review-media-attachments-before.png', { page: 'review', state: 'MEDIA attachment before download', result: 'PASS', note: 'MEDIA 附件卡片：图片 kind、原文件名、大小与类型，下载查看入口，尚无本地路径' })
  reviewAudits.push(await audit(mp, ['.attachment-section', '.attachment-card', '.attachment-head', '.attachment-name', '.attachment-meta', '.attachment-btn'], 'review-media-attachment-before'))
  page = await getPage(mp)
  const attBtn = await page.$('.attachment-btn')
  check('MEDIA 附件按钮真实存在且初始为「下载查看」', !!attBtn && (await attBtn.text()).indexOf('下载查看') >= 0, { text: attBtn ? await attBtn.text() : null })
  await attBtn.tap()
  await sleep(300)
  await waitFor(async () => {
    const p = await getPage(mp)
    const dd = await getData(p)
    const att = dd.review && dd.review.questions && dd.review.questions[5] && dd.review.questions[5].attachments && dd.review.questions[5].attachments[0]
    return !!att && att.downloaded === true && att.downloading === false && !!att.localPath && att.errorText === ''
  }, 20000, 'MEDIA 附件真实下载完成', 350)
  d = await getData(await getPage(mp))
  const attAfter = d.review.questions[5].attachments[0]
  evidence.pages.reviewD.attachmentDownload = {
    localPathPrefix: String(attAfter.localPath || '').slice(0, 12) + '...',
    localPathIsTemp: /^(wxfile:|http:\/\/usr|wxfile:\/\/tmp)/.test(String(attAfter.localPath || '')) || String(attAfter.localPath || '').length > 0,
    downloaded: attAfter.downloaded, downloading: attAfter.downloading, downloadText: attAfter.downloadText, statusText: attAfter.statusText, errorText: attAfter.errorText
  }
  check('MEDIA 附件真实下载成功：状态已下载、无错误提示、生成小程序本地临时路径',
    attAfter.downloaded === true && attAfter.downloading === false && attAfter.errorText === '' &&
    String(attAfter.localPath || '').length > 0 && attAfter.downloadText === '已下载' &&
    String(attAfter.statusText).indexOf('附件已下载') >= 0,
    evidence.pages.reviewD.attachmentDownload)
  const expectedBytes = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.from('A2-4 png ' + '状态D-' + FIXTURES.suffix, 'utf8')
  ])
  const expectedB64 = expectedBytes.toString('base64')
  const localB64 = await mp.evaluate((p) => {
    const fsm = wx.getFileSystemManager()
    return fsm.readFileSync(p, 'base64')
  }, attAfter.localPath)
  check('MEDIA 附件下载内容与后端真实文件字节完全一致（base64 校验）', localB64 === expectedB64,
    { expectedBytes: expectedBytes.length, expectedShaLikePrefix: expectedB64.slice(0, 24), actualPrefix: String(localB64).slice(0, 24), actualLength: String(localB64).length })
  await sleep(400)
  await shot(mp, '23-review-media-downloaded.png', { page: 'review', state: 'MEDIA attachment downloaded', result: 'PASS', note: 'MEDIA 附件下载完成：已下载状态、可点击图片内联展示（真实鉴权下载的临时文件）' })
  reviewAudits.push(await audit(mp, ['.attachment-section', '.attachment-card', '.attachment-image', '.attachment-status', '.attachment-btn'], 'review-media-attachment-after'))
  evidence.pages.reviewD.audits = reviewAudits
  evidence.pages.reviewD.attachmentBytesVerified = true

  // 7.3 review 返回成绩中心
  await tapBottomButton(mp, '返回成绩中心')
  await waitPageData(mp, 'pages/learning-center/learning-center', (x) => Array.isArray(x.records) && x.records.length > 0, 'review 返回成绩中心')
  check('历史答题详情点击返回成绩中心回到学习中心', (await getPage(mp)).path === 'pages/learning-center/learning-center')

  // 8. 未发布记录 C 直接进入 review → 后端 409 → 整页阻断「成绩尚未开放」
  await reLaunch(mp, '/pages/review/review?recordId=' + rec.C)
  loaded = await waitPageData(mp, 'pages/review/review', (x) => x.blocked === true || !!x.error, '未发布 record C 的 review 409 阻断')
  page = loaded.page
  d = loaded.data
  evidence.pages.reviewBlockedC = { blocked: d.blocked, blockedMessage: d.blockedMessage, reviewIsNull: d.review === null, error: d.error }
  check('未发布记录 review 返回 409：整页阻断「成绩尚未开放」，review 数据为 null，不渲染任何题目/答案/评语',
    d.blocked === true && d.review === null && d.error === '' && !!d.blockedMessage &&
    !/SECRET_|graderComment|correctAnswer|referenceAnswer|rubric/i.test(JSON.stringify(d)) &&
    (await page.$('.question-card')) === null && (await page.$('.blocked-title')) !== null,
    evidence.pages.reviewBlockedC)
  await scroll(mp, 0)
  await shot(mp, '24-review-blocked-409.png', { page: 'review', state: 'C READY -> 409 blocked', result: 'PASS', note: '未发布成绩 review 409 阻断页：成绩尚未开放、无题目/答案/评语，返回成绩中心/查看当前进度' })
  await tapBottomButton(mp, '返回成绩中心')
  await waitPageData(mp, 'pages/learning-center/learning-center', (x) => Array.isArray(x.records) && x.records.length > 0, '409 阻断页返回成绩中心')
  check('review 409 阻断页点击返回成绩中心回到学习中心', (await getPage(mp)).path === 'pages/learning-center/learning-center')

  // 9. 动态刷新：其他学生新建独立答卷，真实教师 API 推进状态，真实小程序重新进入页面刷新
  const teacher = await apiLogin(teacherUser, teacherPass)
  const otherLogin = await apiLogin(otherUser, studentPass)
  const dyn = await ensureDynamicRecord(otherLogin.token, teacher.token)
  evidence.dynamicReentry = Object.assign({}, dyn, { stages: {} })
  // 清理会话并真实 UI 登录其他学生
  await clearSession(mp)
  await reLaunch(mp, '/pages/login/login')
  await loginUI(mp, otherUser, studentPass)
  await waitFor(async () => {
    const p = await safeCurrentPage(mp)
    if (!p || p.path !== 'pages/home/home') return false
    return !!(await p.$('#quick-learning'))
  }, 20000, '其他学生首页学习中心快捷入口就绪', 400)
  const otherQuick = await (await getPage(mp)).$('#quick-learning')
  await otherQuick.tap()
  loaded = await waitPageData(mp, 'pages/learning-center/learning-center', (x) => Array.isArray(x.records) && x.records.some((r) => Number(r.recordId) === Number(dyn.recordId)), '其他学生成绩中心加载动态记录')
  await tapLearningCard(mp, '')
  // tapLearningCard 按标题前缀匹配；直接点击唯一条目
  await sleep(200)
  loaded = await waitPageData(mp, 'pages/result/result', (x) => !!x.result && Number(x.result.recordId) === Number(dyn.recordId), '动态记录待阅卷结果页')
  d = loaded.data
  evidence.dynamicReentry.stages.pending = {
    published: d.result.published, stageTitle: d.result.stage.title, scoreStateLabel: d.result.scoreStateLabel,
    totalScoreText: d.result.totalScoreText, showScoreInDom: (await loaded.page.$('.result-score')) !== null
  }
  check('动态刷新初始：其他学生待阅卷 result 展示「等待教师阅卷」且无分数',
    d.result.published === false && d.result.isWaitingManual === true && d.result.stage.title === '等待教师阅卷' &&
    d.result.totalScoreText === '' && evidence.dynamicReentry.stages.pending.showScoreInDom === false,
    evidence.dynamicReentry.stages.pending)
  await scroll(mp, 0)
  await shot(mp, '25-dynamic-result-pending.png', { page: 'result', state: 'dynamic other student PENDING', result: 'PASS', note: '动态刷新验证：其他学生记录初始待阅卷，无分数' })

  // 9.1 教师完成全部人工题评分（真实 API）→ 记录 READY（未发布）
  const gradeSpecs = [
    { q: 286, score: 12.5, comment: '动态刷新简答评语（待发布不可见）' },
    { q: 287, score: 15, comment: '动态刷新媒体评语（待发布不可见）' },
    { q: 288, score: 18, comment: '动态刷新代码评语（待发布不可见）' }
  ]
  const gradeResults = []
  for (const spec of gradeSpecs) {
    const g = await api('PUT', '/api/exams/' + dyn.examId + '/records/' + dyn.recordId + '/answers/' + spec.q + '/grade', teacher.token, { score: spec.score, comment: spec.comment })
    gradeResults.push({ questionId: spec.q, status: g.status, gradingStatus: g.json && g.json.data && g.json.data.gradingStatus, releaseStatus: g.json && g.json.data && g.json.data.releaseStatus })
    if (g.status !== 200) throw new Error('动态记录评分失败: ' + spec.q + ' ' + g.status + ' ' + g.text.slice(0, 200))
  }
  evidence.dynamicReentry.stages.gradeResults = gradeResults
  check('动态刷新：教师全部人工题评分后后端记录为 COMPLETED/READY（未发布）',
    gradeResults[2].gradingStatus === 'COMPLETED' && gradeResults[2].releaseStatus === 'READY', gradeResults[2])
  // 未发布时学生 API 仍被隔离（review 409、result 分数 null）
  const dynReviewReady = await api('GET', '/api/student/exam-records/' + dyn.recordId + '/review', otherLogin.token)
  const dynResultReady = await api('GET', '/api/student/exam-records/' + dyn.recordId + '/result', otherLogin.token)
  check('动态刷新：READY 未发布时真实 HTTP review=409、result 分数为 null 且无泄漏',
    dynReviewReady.status === 409 && dynResultReady.status === 200 && dynResultReady.json.data.totalScore === null &&
    dynResultReady.json.data.releaseStatus === 'READY' && !/SECRET_|graderComment|正确/i.test(dynResultReady.text + dynReviewReady.text),
    { reviewStatus: dynReviewReady.status, resultStatus: dynResultReady.status, releaseStatus: dynResultReady.json && dynResultReady.json.data && dynResultReady.json.data.releaseStatus })
  // 重新进入同一 result 页面（reLaunch 触发真实重新请求）
  await reLaunch(mp, '/pages/result/result?recordId=' + dyn.recordId)
  loaded = await waitPageData(mp, 'pages/result/result', (x) => !!x.result && Number(x.result.recordId) === Number(dyn.recordId), '动态记录重新进入待发布结果页')
  d = loaded.data
  evidence.dynamicReentry.stages.ready = {
    published: d.result.published, isWaitingRelease: d.result.isWaitingRelease, stageTitle: d.result.stage.title,
    scoreStateLabel: d.result.scoreStateLabel, totalScoreText: d.result.totalScoreText, showScoreInDom: (await loaded.page.$('.result-score')) !== null
  }
  check('动态刷新：页面重新进入后刷新为「阅卷已完成，等待成绩发布」，不展示总分/评语',
    d.result.published === false && d.result.isWaitingRelease === true && d.result.stage.title === '阅卷已完成，等待成绩发布' &&
    d.result.scoreStateLabel === '待发布' && d.result.totalScoreText === '' && evidence.dynamicReentry.stages.ready.showScoreInDom === false &&
    !/SECRET_|graderComment|正确/i.test(JSON.stringify(d.result)),
    evidence.dynamicReentry.stages.ready)
  await scroll(mp, 0)
  await shot(mp, '26-dynamic-reenter-ready.png', { page: 'result', state: 'dynamic reenter READY', result: 'PASS', note: '动态刷新验证：重新进入页面后状态刷新为待发布，仍不展示分数/评语/标准答案' })

  // 9.2 教师发布成绩（真实 API）→ PUBLISHED
  const release = await api('POST', '/api/exams/' + dyn.examId + '/records/' + dyn.recordId + '/release', teacher.token)
  check('动态刷新：教师发布成绩后后端记录为 COMPLETED/PUBLISHED、总分 75.5',
    release.status === 200 && release.json.data.gradingStatus === 'COMPLETED' && release.json.data.releaseStatus === 'PUBLISHED' && Number(release.json.data.totalScore) === 75.5,
    { status: release.status, gradingStatus: release.json && release.json.data && release.json.data.gradingStatus, releaseStatus: release.json && release.json.data && release.json.data.releaseStatus, totalScore: release.json && release.json.data && release.json.data.totalScore })
  await reLaunch(mp, '/pages/result/result?recordId=' + dyn.recordId)
  loaded = await waitPageData(mp, 'pages/result/result', (x) => !!x.result && Number(x.result.recordId) === Number(dyn.recordId), '动态记录重新进入已发布结果页')
  d = loaded.data
  evidence.dynamicReentry.stages.published = {
    published: d.result.published, stageTitle: d.result.stage.title, scoreStateLabel: d.result.scoreStateLabel,
    totalScoreText: d.result.totalScoreText, fullScoreText: d.result.fullScoreText, showFullScore: d.result.showFullScore
  }
  check('动态刷新：页面重新进入后刷新为已发布真实成绩 75.5 / 90，不再显示旧的待发布状态',
    d.result.published === true && d.result.stage.title === '成绩已发布' && d.result.scoreStateLabel === '已发布' &&
    d.result.totalScoreText === '75.5' && d.result.fullScoreText === '90' && d.result.showFullScore === true,
    evidence.dynamicReentry.stages.published)
  await scroll(mp, 0)
  await shot(mp, '27-dynamic-reenter-published.png', { page: 'result', state: 'dynamic reenter PUBLISHED', result: 'PASS', note: '动态刷新验证：重新进入页面后刷新为已发布 75.5 / 90' })
  await tapBottomButton(mp, '查看成绩详情')
  loaded = await waitPageData(mp, 'pages/score-detail/score-detail', (x) => !!x.detail && Number(x.detail.recordId) === Number(dyn.recordId), '动态记录已发布成绩详情')
  d = loaded.data
  check('动态刷新：发布后成绩详情展示后端真实总分/满分/客观/人工/题目数 75.5、90、30、45.5、7',
    d.detail.published === true && d.detail.totalScoreText === '75.5' && d.detail.fullScoreText === '90' &&
    d.detail.objectiveScoreText === '30' && d.detail.subjectiveScoreText === '45.5' && d.detail.questionCountText === '7',
    { total: d.detail.totalScoreText, full: d.detail.fullScoreText, obj: d.detail.objectiveScoreText, sub: d.detail.subjectiveScoreText, count: d.detail.questionCountText })
  await scroll(mp, 0)
  await shot(mp, '28-dynamic-score-detail-published.png', { page: 'score-detail', state: 'dynamic published detail', result: 'PASS', note: '动态刷新验证：发布后由结果页进入成绩详情，展示真实总分与分项' })
  await tapBottomButton(mp, '返回成绩中心')
  loaded = await waitPageData(mp, 'pages/learning-center/learning-center', (x) => Array.isArray(x.records) && x.records.some((r) => Number(r.recordId) === Number(dyn.recordId)), '动态记录成绩中心刷新')
  const dynCard = (loaded.data.records || []).find((r) => Number(r.recordId) === Number(dyn.recordId))
  check('动态刷新：其他学生成绩中心重新加载后该记录显示已发布 75.5',
    !!dynCard && dynCard.published === true && dynCard.scoreText === '75.5' && dynCard.stage.label === '已发布',
    dynCard ? { recordId: dynCard.recordId, published: dynCard.published, scoreText: dynCard.scoreText, stage: dynCard.stage && dynCard.stage.label } : null)
  await scroll(mp, 470)
  await shot(mp, '29-dynamic-learning-center-published.png', { page: 'learning-center', state: 'dynamic other student published', result: 'PASS', note: '动态刷新验证：其他学生成绩中心刷新后仅 1 条记录，显示已发布 75.5' })

  evidence.layoutIssuesSummary = { count: evidence.layoutIssues.length }
  check('主流程 390×844 无明显横向溢出/按钮裁切（布局边界检查）', evidence.layoutIssues.length === 0, { layoutIssues: evidence.layoutIssues })
  evidence.status = 'PASS'
  evidence.finishedAt = new Date().toISOString()
  persist()
  await mp.disconnect()
  console.log(JSON.stringify({ status: 'PASS', checks: evidence.checks.length, shots: evidence.shots.length, layoutIssues: evidence.layoutIssues.length, dynamicRecordId: dyn.recordId }, null, 2))
})().catch((error) => {
  evidence.status = 'FAIL'
  evidence.error = String((error && error.message) || error)
  evidence.finishedAt = new Date().toISOString()
  persist()
  console.error(JSON.stringify({ status: 'FAIL', error: evidence.error, checks: evidence.checks, shots: evidence.shots.map((s) => s.file), layoutIssues: evidence.layoutIssues }, null, 2))
  process.exit(1)
})
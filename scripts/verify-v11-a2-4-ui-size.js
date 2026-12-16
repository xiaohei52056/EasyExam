/**
 * A2-4 真实微信开发者工具 UI 四档尺寸视觉与布局验收
 * 用法：node scripts/verify-v11-a2-4-ui-size.js 375 667
 * 前置：模拟器设备已切换到目标逻辑尺寸；后端 8080 + a2-4 夹具（A/B/C/D）真实存在。
 * 证据输出：docs/evidence/v11-a2-4/ui/ui-size-<W>x<H>.json 与 ui/<W>x<H>/*.png
 */
const path = require('path')
const fs = require('fs')

const ROOT = 'D:\\vibe coding\\EasyExam'
const UI_DIR = path.join(ROOT, 'docs', 'evidence', 'v11-a2-4', 'ui')
const FIXTURES = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs', 'evidence', 'v11-a2-4', 'a2-4-fixtures.json'), 'utf8'))
const WS = 'ws://127.0.0.1:9420'
const W = Number(process.argv[2])
const H = Number(process.argv[3])
if (!W || !H) { console.error('usage: node verify-v11-a2-4-ui-size.js <width> <height>'); process.exit(2) }
const SIZE = W + 'x' + H
const SHOT_DIR = path.join(UI_DIR, SIZE)
const EV_FILE = path.join(UI_DIR, 'ui-size-' + SIZE + '.json')

const evidence = {
  phase: 'A2_4_REAL_UI_SIZE_' + SIZE,
  startedAt: new Date().toISOString(),
  runtime: null,
  checks: [],
  shots: [],
  layoutIssues: [],
  pages: {},
  error: null
}

function persist() {
  fs.mkdirSync(SHOT_DIR, { recursive: true })
  fs.writeFileSync(EV_FILE, JSON.stringify(evidence, null, 2), 'utf8')
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function loadEnv() {
  const env = {}
  for (const line of fs.readFileSync(path.join(ROOT, 'scripts', '.env.local'), 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([^#][^=]*)=(.*)$/)
    if (m) env[m[1].trim()] = m[2].trim()
  }
  return env
}

async function connect() {
  const automator = require(path.join(ROOT, 'logs', 'mp-auto', 'node_modules', 'miniprogram-automator'))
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

async function waitPath(mp, target, timeoutMs = 25000) {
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

async function waitFor(fn, timeoutMs, label, interval = 320) {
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

async function scroll(mp, top) {
  await mp.evaluate((y) => { wx.pageScrollTo({ scrollTop: y, duration: 0 }) }, top)
  await sleep(360)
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

async function loginUI(mp, username, password) {
  await waitFor(async () => {
    const p = await safeCurrentPage(mp)
    if (!p || p.path !== 'pages/login/login') return false
    try { return (await p.$$('.field-input')).length >= 2 } catch (_) { return false }
  }, 35000, '登录页输入框就绪', 500)
  const page = await getPage(mp)
  const inputs = await page.$$('.field-input')
  await inputs[0].input(username)
  await inputs[1].input(password)
  await sleep(150)
  await (await page.$('.btn')).tap()
  await waitPath(mp, 'pages/home/home', 30000)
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

async function shot(mp, name, meta) {
  const file = path.join(SHOT_DIR, name)
  let last = null
  for (let i = 0; i < 4; i++) {
    try {
      await mp.screenshot({ path: file })
      const info = pngInfo(file)
      const rel = path.relative(ROOT, file).replace(/\\/g, '/')
      const entry = Object.assign({ file: rel, width: info.width, height: info.height, bytes: info.bytes, size: SIZE }, meta || {})
      evidence.shots.push(entry)
      return entry
    } catch (e) { last = e; await sleep(600) }
  }
  throw last
}

async function audit(mp, selectors, tag) {
  const page = await getPage(mp)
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
      if (off.left < -1 || right > W + 1) issues.push({ selector, left: off.left, width, height, right })
    }
  }
  if (issues.length) evidence.layoutIssues.push({ tag, issues })
  return { tag, checked, issues }
}

function check(name, cond, detail) {
  evidence.checks.push({ name, status: cond ? 'PASS' : 'FAIL', detail: detail || null })
  if (!cond) { evidence.error = name + ': ' + JSON.stringify(detail || null); persist(); throw new Error(evidence.error) }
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

;(async () => {
  fs.mkdirSync(SHOT_DIR, { recursive: true })
  const env = loadEnv()
  const student = FIXTURES.accounts.student
  const pass = env.DEMO_STUDENT_PASSWORD
  const rec = FIXTURES.records
  const mp = await connect()
  const info = await mp.systemInfo()
  const win = await mp.evaluate(() => {
    const i = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
    return { windowWidth: i.windowWidth, windowHeight: i.windowHeight, screenWidth: i.screenWidth, screenHeight: i.screenHeight, statusBarHeight: i.statusBarHeight, pixelRatio: i.pixelRatio }
  }).catch(() => null)
  evidence.runtime = { model: info.model, screenWidth: info.screenWidth, screenHeight: info.screenHeight, pixelRatio: info.pixelRatio, SDKVersion: info.SDKVersion, windowInfo: win }
  check('真实模拟器运行时尺寸匹配目标 ' + SIZE, Number(info.screenWidth) === W && Number(info.screenHeight) === H,
    { model: info.model, screenWidth: info.screenWidth, screenHeight: info.screenHeight, pixelRatio: info.pixelRatio, SDKVersion: info.SDKVersion, windowInfo: win })

  // 登录并进入成绩中心
  await clearSession(mp)
  await reLaunch(mp, '/pages/login/login')
  await loginUI(mp, student, pass)
  await waitFor(async () => {
    const p = await safeCurrentPage(mp)
    if (!p || p.path !== 'pages/home/home') return false
    return !!(await p.$('#quick-learning'))
  }, 20000, SIZE + ' 首页快捷入口就绪', 400)
  await (await (await getPage(mp)).$('#quick-learning')).tap()
  let loaded = await waitPageData(mp, 'pages/learning-center/learning-center', (d) => Array.isArray(d.records) && d.records.length === 5 && d.hasMore === false, SIZE + ' 成绩中心加载')
  check(SIZE + ' 成绩中心加载 5 条真实记录', loaded.data.records.length === 5, { total: loaded.data.total, ids: loaded.data.records.map((r) => r.recordId) })
  await scroll(mp, 470)
  await shot(mp, '01-learning-center-scores.png', { page: 'learning-center', state: 'scores', note: '成绩中心列表：已发布分数与待阅卷/待发布状态（' + SIZE + '）' })
  const audits = []
  audits.push(await audit(mp, ['.page', '.learning-hero', '.learning-menu', '.learning-item', '.learning-record-card', '.score-published-row', '.score-pending-box', '.score-action-row'], 'learning-scores'))

  // 待阅卷结果页 B
  await reLaunch(mp, '/pages/result/result?recordId=' + rec.B)
  loaded = await waitPageData(mp, 'pages/result/result', (d) => !!d.result && d.result.published === false, SIZE + ' 待阅卷结果页')
  check(SIZE + ' 待阅卷结果页不展示分数', loaded.data.result.totalScoreText === '' && loaded.data.result.isWaitingManual === true && (await loaded.page.$('.result-score')) === null,
    { stage: loaded.data.result.stage, totalScoreText: loaded.data.result.totalScoreText })
  await scroll(mp, 0)
  await shot(mp, '02-result-waiting.png', { page: 'result', state: 'B waiting manual', note: '待阅卷结果页：等待教师阅卷，无分数（' + SIZE + '）' })
  audits.push(await audit(mp, ['.page', '.result-hero', '.result-pending', '.card', '.pending-tip', '.btn'], 'result-waiting-top'))
  await scroll(mp, 99999)
  await shot(mp, '03-result-waiting-bottom.png', { page: 'result', state: 'B bottom', note: '待阅卷结果页底部：返回考试大厅/成绩中心/刷新状态按钮（' + SIZE + '）' })
  audits.push(await audit(mp, ['.pending-tip', '.btn'], 'result-waiting-bottom'))

  // 待发布结果页 C
  await reLaunch(mp, '/pages/result/result?recordId=' + rec.C)
  loaded = await waitPageData(mp, 'pages/result/result', (d) => !!d.result && d.result.published === false, SIZE + ' 待发布结果页')
  check(SIZE + ' 待发布结果页不展示分数', loaded.data.result.totalScoreText === '' && loaded.data.result.isWaitingRelease === true && loaded.data.result.stage.label === '待发布',
    { stage: loaded.data.result.stage, totalScoreText: loaded.data.result.totalScoreText })
  await scroll(mp, 0)
  await shot(mp, '04-result-ready.png', { page: 'result', state: 'C ready unpublished', note: '阅卷完成待发布结果页：待发布、无总分（' + SIZE + '）' })
  audits.push(await audit(mp, ['.page', '.result-hero', '.result-pending', '.card', '.pending-tip', '.btn'], 'result-ready-top'))

  // 已发布结果页 D
  await reLaunch(mp, '/pages/result/result?recordId=' + rec.D)
  loaded = await waitPageData(mp, 'pages/result/result', (d) => !!d.result && d.result.published === true, SIZE + ' 已发布结果页')
  check(SIZE + ' 已发布结果页展示 75.5 / 90', loaded.data.result.totalScoreText === '75.5' && loaded.data.result.fullScoreText === '90' && loaded.data.result.scoreStateLabel === '已发布',
    { total: loaded.data.result.totalScoreText, full: loaded.data.result.fullScoreText })
  await scroll(mp, 0)
  await shot(mp, '05-result-published.png', { page: 'result', state: 'D published', note: '已发布结果页：75.5 / 90 与成绩信息（' + SIZE + '）' })
  audits.push(await audit(mp, ['.page', '.result-hero', '.result-score', '.card', '.tip-card', '.btn'], 'result-published-top'))
  await scroll(mp, 99999)
  await shot(mp, '06-result-published-bottom.png', { page: 'result', state: 'D bottom', note: '已发布结果页底部：信息卡、成绩说明与查看详情按钮（' + SIZE + '）' })
  audits.push(await audit(mp, ['.card', '.tip-card', '.btn'], 'result-published-bottom'))

  // 单次成绩详情 D
  await reLaunch(mp, '/pages/score-detail/score-detail?recordId=' + rec.D)
  loaded = await waitPageData(mp, 'pages/score-detail/score-detail', (d) => !!d.detail && d.detail.published === true, SIZE + ' 成绩详情页')
  check(SIZE + ' 成绩详情展示后端真实总分/分项', loaded.data.detail.totalScoreText === '75.5' && loaded.data.detail.fullScoreText === '90' &&
    loaded.data.detail.objectiveScoreText === '30' && loaded.data.detail.subjectiveScoreText === '45.5' && loaded.data.detail.questionCountText === '7',
    { total: loaded.data.detail.totalScoreText, full: loaded.data.detail.fullScoreText, obj: loaded.data.detail.objectiveScoreText, sub: loaded.data.detail.subjectiveScoreText, count: loaded.data.detail.questionCountText })
  await scroll(mp, 0)
  await shot(mp, '07-score-detail-published.png', { page: 'score-detail', state: 'D published top', note: '单次成绩详情：成绩头部与考试信息（' + SIZE + '）' })
  audits.push(await audit(mp, ['.page', '.detail-hero', '.card', '.detail-score', '.btn'], 'score-detail-top'))
  await scroll(mp, 99999)
  await shot(mp, '08-score-detail-bottom.png', { page: 'score-detail', state: 'D bottom', note: '单次成绩详情底部：成绩概览分项与返回入口（' + SIZE + '）' })
  audits.push(await audit(mp, ['.card', '.tip-card', '.btn'], 'score-detail-bottom'))

  // 历史答题详情 D：顶部 + MEDIA 附件 + CODE 代码
  await reLaunch(mp, '/pages/review/review?recordId=' + rec.D)
  loaded = await waitPageData(mp, 'pages/review/review', (d) => !!d.review && d.blocked === false, SIZE + ' 历史答题详情页')
  check(SIZE + ' 历史答题详情七题型数据就绪', loaded.data.review.questions.length === 7 &&
    loaded.data.review.questions.map((q) => q.questionType).join(',') === 'SINGLE,MULTIPLE,JUDGE,FILL,SHORT,MEDIA,CODE',
    { types: loaded.data.review.questions.map((q) => q.questionType) })
  await scroll(mp, 0)
  await shot(mp, '09-review-top.png', { page: 'review', state: 'top', note: '历史答题详情顶部：75.5 / 90、概览卡与第 1 题（' + SIZE + '）' })
  audits.push(await audit(mp, ['.page', '.review-hero', '.question-card', '.question-head', '.question-content', '.option-row'], 'review-top'))
  const rects = await cardRects(mp, '.question-card')
  if (rects.length !== 7) throw new Error('题目卡片数量不为 7: ' + rects.length)
  await scroll(mp, Math.max(0, Math.round(rects[5].top - 12)))
  await shot(mp, '10-review-media.png', { page: 'review', state: 'question 6 MEDIA', note: '多媒体题：文字说明、附件卡片、人工评分与教师评语（' + SIZE + '）' })
  audits.push(await audit(mp, ['.question-card', '.text-block', '.attachment-card', '.attachment-btn', '.manual-box', '.comment-box', '.analysis'], 'review-media'))
  await scroll(mp, Math.max(0, Math.round(rects[6].top - 12)))
  await shot(mp, '11-review-code.png', { page: 'review', state: 'question 7 CODE', note: '编程题：代码文本、不执行声明、人工评分与评语（' + SIZE + '）' })
  audits.push(await audit(mp, ['.question-card', '.code-head', '.code-block', '.code-note', '.manual-box', '.comment-box', '.analysis'], 'review-code'))

  evidence.pages.audits = audits
  const totalChecked = audits.reduce((sum, a) => sum + a.checked, 0)
  check(SIZE + ' 全页面布局边界检查无横向溢出/裁切（检查元素 ' + totalChecked + ' 个）', evidence.layoutIssues.length === 0, { layoutIssues: evidence.layoutIssues })
  evidence.status = 'PASS'
  evidence.finishedAt = new Date().toISOString()
  persist()
  await mp.disconnect()
  console.log(JSON.stringify({ status: 'PASS', size: SIZE, model: info.model, checks: evidence.checks.length, shots: evidence.shots.length, layoutIssues: evidence.layoutIssues.length, checkedElements: totalChecked }, null, 2))
})().catch((error) => {
  evidence.status = 'FAIL'
  evidence.error = String((error && error.message) || error)
  evidence.finishedAt = new Date().toISOString()
  persist()
  console.error(JSON.stringify({ status: 'FAIL', size: SIZE, error: evidence.error, checks: evidence.checks, layoutIssues: evidence.layoutIssues }, null, 2))
  process.exit(1)
})
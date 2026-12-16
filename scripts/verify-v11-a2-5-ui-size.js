/**
 * A2-5 真实微信开发者工具 UI 四档尺寸视觉与布局验收（375×667 / 430×932 / 768×1024；390×844 见主流程）
 * 用法：node scripts/verify-v11-a2-5-ui-size.js 375 667
 * 前置：模拟器设备已切换到目标逻辑尺寸；后端 8080 + A2-5 UI 夹具（recordId/examId）真实存在且未交卷。
 * 证据：docs/evidence/v11-a2-5/ui/ui-size-<W>x<H>.json 与 ui/<W>x<H>/*.png
 */
const path = require('path')
const fs = require('fs')

const ROOT = 'D:\\vibe coding\\EasyExam'
const UI_DIR = path.join(ROOT, 'docs', 'evidence', 'v11-a2-5', 'ui')
const FIX = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs', 'evidence', 'v11-a2-5', 'ui-fixtures.json'), 'utf8'))
const WS = 'ws://127.0.0.1:9420'
const W = Number(process.argv[2])
const H = Number(process.argv[3])
if (!W || !H) { console.error('usage: node verify-v11-a2-5-ui-size.js <width> <height>'); process.exit(2) }
const SIZE = W + 'x' + H
const SHOT_DIR = path.join(UI_DIR, SIZE)
const EV_FILE = path.join(UI_DIR, 'ui-size-' + SIZE + '.json')

const evidence = {
  phase: 'A2_5_REAL_UI_SIZE_' + SIZE,
  startedAt: new Date().toISOString(),
  runtime: null,
  checks: [],
  shots: [],
  layoutIssues: [],
  error: null
}
function persist() {
  fs.mkdirSync(SHOT_DIR, { recursive: true })
  fs.writeFileSync(EV_FILE, JSON.stringify(evidence, null, 2), 'utf8')
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
function loadEnv() {
  const env = {}
  fs.readFileSync(path.join(ROOT, 'scripts', '.env.local'), 'utf8').split(/\r?\n/).forEach((line) => {
    const m = line.match(/^\s*([^#=]+)=(.*)$/)
    if (m) env[m[1].trim()] = m[2].trim()
  })
  return env
}
const env = loadEnv()
async function connect() {
  return require(path.join(ROOT, 'logs', 'mp-auto', 'node_modules', 'miniprogram-automator')).connect({ wsEndpoint: WS })
}
function pngInfo(file) {
  const b = fs.readFileSync(file)
  if (b.toString('ascii', 1, 4) !== 'PNG') throw new Error('not PNG: ' + file)
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20), bytes: b.length }
}
async function safeCurrentPage(mp) { try { return await mp.currentPage() } catch (_) { return null } }
async function getPage(mp) {
  for (let i = 0; i < 15; i++) { try { return await mp.currentPage() } catch (_) { await sleep(300) } }
  throw new Error('currentPage 超时')
}
async function getData(page) {
  for (let i = 0; i < 15; i++) { try { return await page.data() } catch (_) { await sleep(250) } }
  throw new Error('page.data 超时')
}
async function waitPath(mp, target, timeoutMs = 30000) {
  const started = Date.now()
  let current = null
  while (Date.now() - started < timeoutMs) {
    const p = await safeCurrentPage(mp)
    current = p && p.path
    if (current === target) return p
    await sleep(300)
  }
  throw new Error('等待页面超时: ' + target + '，当前: ' + current)
}
async function waitFor(fn, timeoutMs, label, interval = 250) {
  const started = Date.now(); let lastErr = null
  while (Date.now() - started < timeoutMs) {
    try { if (await fn()) return true } catch (e) { lastErr = e }
    await sleep(interval)
  }
  throw new Error('等待条件超时: ' + label + (lastErr ? ' (' + lastErr.message + ')' : ''))
}
async function reLaunch(mp, url) {
  await mp.evaluate((u) => { wx.reLaunch({ url: u }) }, url)
  await sleep(650)
}
async function resetLocalState(mp) {
  await mp.evaluate(() => new Promise((resolve) => {
    try {
      const info = wx.getStorageInfoSync()
      ;(info.keys || []).forEach((k) => {
        if (k === 'easyexam_token' || k === 'easyexam_user' || k.indexOf('easyexam_a2_5_') === 0) {
          try { wx.removeStorageSync(k) } catch (_) {}
        }
      })
    } catch (_) {}
    resolve(true)
  }))
  await sleep(150)
}
async function loginUI(mp, username, password) {
  await waitFor(async () => {
    const p = await safeCurrentPage(mp)
    if (!p || p.path !== 'pages/login/login') return false
    try { return (await p.$$('.field-input')).length >= 2 } catch (_) { return false }
  }, 30000, '登录页输入框就绪', 400)
  const page = await getPage(mp)
  const inputs = await page.$$('.field-input')
  await inputs[0].input(username)
  await inputs[1].input(password)
  await sleep(150)
  await (await page.$('.btn')).tap()
  await waitPath(mp, 'pages/home/home', 30000)
  await sleep(500)
}
async function scroll(mp, top) {
  await mp.evaluate((y) => { wx.pageScrollTo({ scrollTop: y, duration: 0 }) }, top)
  await sleep(320)
}
async function shot(mp, name, meta) {
  const file = path.join(SHOT_DIR, name)
  let last = null
  for (let i = 0; i < 4; i++) {
    try {
      await mp.screenshot({ path: file })
      const info = pngInfo(file)
      const entry = Object.assign({ file: path.relative(ROOT, file).replace(/\\/g, '/'), width: info.width, height: info.height, bytes: info.bytes }, meta || {})
      evidence.shots.push(entry)
      persist()
      return entry
    } catch (e) { last = e; await sleep(500) }
  }
  throw last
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
async function layoutBoundsCheck(page, selectors, viewportWidth) {
  const issues = []; let checked = 0
  for (const selector of selectors) {
    let els = []
    try { els = await page.$$(selector) } catch (_) { continue }
    for (const el of els) {
      let off = null; let sz = null
      try { off = await el.offset() } catch (_) {}
      try { sz = await el.size() } catch (_) {}
      if (!off || !sz || typeof off.left !== 'number' || typeof sz.width !== 'number') continue
      if (!(sz.width > 0 && sz.height > 0)) continue
      checked++
      if (off.left < -1 || off.left + sz.width > viewportWidth + 1) {
        issues.push({ selector, left: off.left, width: sz.width, height: sz.height, right: off.left + sz.width })
      }
    }
  }
  return { checked, issues }
}
async function audit(mp, selectors, tag, viewportWidth) {
  const page = await getPage(mp)
  const bounds = await layoutBoundsCheck(page, selectors, viewportWidth)
  if (bounds.issues.length) evidence.layoutIssues.push({ tag, issues: bounds.issues })
  return { tag, checked: bounds.checked, issues: bounds.issues }
}

async function main() {
  const mp = await connect()
  const sys = await mp.systemInfo()
  const win = await mp.evaluate(() => {
    const i = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
    return { windowWidth: i.windowWidth, windowHeight: i.windowHeight, screenWidth: i.screenWidth, screenHeight: i.screenHeight, statusBarHeight: i.statusBarHeight, pixelRatio: i.pixelRatio }
  }).catch(() => null)
  evidence.runtime = { model: sys.model, screenWidth: sys.screenWidth, screenHeight: sys.screenHeight, pixelRatio: sys.pixelRatio, SDKVersion: sys.SDKVersion, windowInfo: win }
  persist()
  check('真实模拟器运行时尺寸匹配目标 ' + SIZE, Number(sys.screenWidth) === W && Number(sys.screenHeight) === H,
    { model: sys.model, screenWidth: sys.screenWidth, screenHeight: sys.screenHeight, pixelRatio: sys.pixelRatio, SDKVersion: sys.SDKVersion, windowInfo: win })

  // 先清本地 token 与临时缓存，再进入登录页（避免 token 触发 login 自动跳首页导致页面重入竞态）
  await resetLocalState(mp)
  if ((await getPage(mp)).path !== 'pages/login/login') await reLaunch(mp, '/pages/login/login')
  await loginUI(mp, FIX.student.username, env.DEMO_STUDENT_PASSWORD)
  check('真实登录并进入首页', (await getPage(mp)).path === 'pages/home/home')

  await reLaunch(mp, '/pages/answer/answer?recordId=' + FIX.recordId + '&examId=' + FIX.examId)
  await waitPath(mp, 'pages/answer/answer', 15000)
  await waitFor(async () => {
    const p = await getPage(mp)
    if (!p || p.path !== 'pages/answer/answer') return false
    const d = await getData(p)
    return d && d.loading === false && d.paper && d.questions && d.questions.length === 7
  }, 25000, '答题页恢复就绪', 300)
  const page = await getPage(mp)
  const data = await getData(page)
  check('答题页恢复：七题型、服务端已保存状态与剩余时间', data.questions.length === 7 && data.questions[0].savedAnswered === true && data.questions[0].selectedAnswer === FIX.initialAnswers.single && data.questions[3].cardState === 'partial' && data.questions[5].attachments.length === 1 && data.questions[5].attachments[0].status === 'bound' && Number(data.remainingSeconds) > 0, {
    restoreNotice: data.restoreNotice, remainingSeconds: data.remainingSeconds, states: data.questions.map((q) => q.cardState + '/' + q.cardLabel)
  })
  await shot(mp, '01-answer-restored.png', { page: 'answer', state: 'restored', result: 'PASS', note: SIZE + ' 答题页恢复首屏' })
  const audit1 = await audit(mp, ['.sticky-bar', '.question-card', '.restore-banner', '.q-mark-btn', '.options-wrap', '.pager-btn'], 'answer-restored', W)
  check('答题页恢复首屏无横向溢出（' + SIZE + '）', audit1.issues.length === 0 && audit1.checked > 0, audit1)

  await scroll(mp, 0)
  await (await page.$('.card-open-btn')).tap()
  await waitFor(async () => (await getData(await getPage(mp))).showCard === true, 6000, '答题卡打开')
  await sleep(350)
  const cardData = await getData(await getPage(mp))
  const legendCount = (await page.$$('.legend-item')).length
  const cardItems = (await page.$$('.card-item')).length
  check('答题卡弹层：八项图例、七道题、状态文字与汇总（' + SIZE + '）', cardData.showCard === true && legendCount === 8 && cardItems === 7 && String(cardData.cardSubText || '').indexOf('已保存') >= 0, {
    legendCount, cardItems, cardSubText: cardData.cardSubText
  })
  await shot(mp, '02-answer-card.png', { page: 'answer', state: 'answer-card', result: 'PASS', note: SIZE + ' 答题卡弹层' })
  const audit2 = await audit(mp, ['.card-panel', '.card-panel-head', '.card-legend', '.card-grid-scroll', '.card-item', '.card-panel-foot'], 'answer-card', W)
  check('答题卡弹层无横向溢出（' + SIZE + '）', audit2.issues.length === 0 && audit2.checked > 0, audit2)

  evidence.finishedAt = new Date().toISOString()
  evidence.status = 'PASS'
  persist()
  console.log(JSON.stringify({ status: 'PASS', size: SIZE, checks: evidence.checks.length, shots: evidence.shots.length, layoutIssues: evidence.layoutIssues.length, audit: { answer: audit1, card: audit2 }, evidence: EV_FILE }, null, 2))
  process.exit(0)
}
main().catch((e) => {
  evidence.status = 'FAIL'
  evidence.error = evidence.error || String(e && e.stack || e)
  persist()
  console.error(evidence.error)
  process.exit(1)
})
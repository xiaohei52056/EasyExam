/**
 * Day 3-F 成绩尚未开放 409 页面真实运行截图
 * 前置：微信开发者工具已打开 easyexam-miniprogram，自动化端口 9420 可用。
 * 夹具：logs/day3f-409-fixture.json（真实考试、真实 exam_record，状态 SUBMITTED 且 submit_time=NULL）
 * 用法：node scripts/verify-day3f-409-ui.js
 */
const path = require('path')
const fs = require('fs')
const automator = require('miniprogram-automator')

const ROOT = path.resolve(__dirname, '..')
const EVID = path.join(ROOT, 'docs', 'evidence')
const FIXTURE = path.join(ROOT, 'logs', 'day3f-409-fixture.json')
const OUT = path.join(EVID, 'day3f-ui-409.json')
const WS = process.env.MP_AUTO_WS || 'ws://127.0.0.1:9420'
const envFile = path.join(__dirname, '.env.local')
const env = {}
for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
  const m = line.match(/^\s*([^#][^=]*)=(.*)$/)
  if (m) env[m[1].trim()] = m[2].trim()
}
const fixture = JSON.parse(fs.readFileSync(FIXTURE, 'utf8'))
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const evidence = {
  startedAt: new Date().toISOString(),
  fixture,
  phase: 'START',
  http: null,
  page: null,
  screenshots: [],
  error: null
}
fs.mkdirSync(EVID, { recursive: true })
function persist () { fs.writeFileSync(OUT, JSON.stringify(evidence, null, 2), 'utf8') }
function step (name, data) { evidence.steps = evidence.steps || []; evidence.steps.push({ at: new Date().toISOString(), name, data }); persist() }
async function waitPath (mp, target, timeoutMs = 20000) {
  const started = Date.now()
  let current = null
  while (Date.now() - started < timeoutMs) {
    const page = await mp.currentPage()
    current = page && page.path
    if (current === target) return page
    await sleep(400)
  }
  throw new Error('等待页面超时: ' + target + '，当前: ' + current)
}
async function waitFor (fn, timeoutMs, label) {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    if (await fn()) return true
    await sleep(300)
  }
  throw new Error('等待条件超时: ' + label)
}
async function tapText (page, selector, keyword) {
  const elements = await page.$$(selector)
  for (const element of elements) {
    const text = (await element.text()) || ''
    if (text.indexOf(keyword) >= 0) { await element.tap(); return text }
  }
  throw new Error('未找到包含文本「' + keyword + '」的元素: ' + selector)
}
async function shot (mp, name) {
  const file = path.join(EVID, name + '.png')
  await mp.screenshot({ path: file })
  const relative = path.relative(ROOT, file).replace(/\\/g, '/')
  evidence.screenshots.push(relative)
  persist()
}
async function loginToken (username, password) {
  const response = await fetch('http://127.0.0.1:8080/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password })
  })
  const body = await response.json()
  if (!response.ok || !body?.data?.token) throw new Error('HTTP 登录失败: ' + response.status)
  return body.data.token
}
async function run () {
  if (!env.DEMO_STUDENT_PASSWORD) throw new Error('缺少 DEMO_STUDENT_PASSWORD')
  const token = await loginToken(fixture.username, env.DEMO_STUDENT_PASSWORD)
  const httpResponse = await fetch('http://127.0.0.1:8080/api/student/exam-records/' + fixture.recordId + '/review', {
    headers: { Authorization: 'Bearer ' + token }
  })
  const httpRaw = await httpResponse.text()
  let httpJson = null
  try { httpJson = JSON.parse(httpRaw) } catch { /* keep raw */ }
  evidence.http = { status: httpResponse.status, body: httpJson || httpRaw }
  step('http-409', evidence.http)
  if (httpResponse.status !== 409) throw new Error('接口未返回 409，实际 ' + httpResponse.status)

  const mp = await automator.connect({ wsEndpoint: WS })
  step('automator-connected', { ws: WS })
  const info = await mp.systemInfo()
  evidence.runtime = { platform: info.platform, model: info.model, SDKVersion: info.SDKVersion }
  step('system-info', evidence.runtime)
  await mp.callWxMethod('clearStorageSync')
  await mp.reLaunch('/pages/login/login')
  let page = await waitPath(mp, 'pages/login/login')
  await page.waitFor('.field-input', 15000)
  const inputs = await page.$$('.field-input')
  if (inputs.length < 2) throw new Error('登录输入框不足')
  await inputs[0].input(fixture.username)
  await inputs[1].input(env.DEMO_STUDENT_PASSWORD)
  step('login-filled', { username: fixture.username })
  await page.$('.btn').then((b) => b.tap())
  page = await waitPath(mp, 'pages/hall/hall', 25000)
  await waitFor(async () => !(await page.data()).loading, 15000, '大厅加载')

  await tapText(page, '.pill', '历史考试')
  page = await waitPath(mp, 'pages/history/history', 20000)
  await waitFor(async () => {
    const d = await page.data()
    return !!(d && d.records && d.records.length)
  }, 20000, '历史列表')
  const history = await page.data()
  const index = history.records.findIndex((item) => Number(item.recordId) === Number(fixture.recordId))
  evidence.history = { count: history.records.length, index, recordId: fixture.recordId }
  step('history', evidence.history)
  if (index < 0) throw new Error('历史中未找到夹具记录 ' + fixture.recordId)

  const cards = await page.$$('.record-card')
  await cards[index].tap()
  page = await waitPath(mp, 'pages/result/result', 20000)
  await waitFor(async () => !!(await page.data()).result, 20000, '成绩页')
  const resultData = await page.data()
  evidence.result = {
    recordId: resultData.result.recordId,
    status: resultData.result.status,
    totalScore: resultData.result.totalScore
  }
  step('result', evidence.result)
  await shot(mp, 'day3f-review-409-result')

  await tapText(page, '.btn', '查看答题详情')
  page = await waitPath(mp, 'pages/review/review', 20000)
  await waitFor(async () => !!(await page.data()).error, 20000, '409 页面错误')
  const reviewData = await page.data()
  evidence.page = { path: page.path, error: reviewData.error, review: reviewData.review }
  step('review-409-page', evidence.page)
  if (!reviewData.error || reviewData.error.indexOf('成绩尚未开放') < 0) {
    throw new Error('页面未显示成绩尚未开放: ' + reviewData.error)
  }
  await shot(mp, 'day3f-review-409')
  evidence.phase = 'DONE'
  evidence.finishedAt = new Date().toISOString()
  persist()
  console.log(JSON.stringify({
    phase: evidence.phase,
    fixture: { examId: fixture.examId, recordId: fixture.recordId, title: fixture.title },
    http: evidence.http,
    page: evidence.page,
    screenshots: evidence.screenshots
  }, null, 2))
  await mp.disconnect()
}
run().then(() => process.exit(0)).catch((error) => {
  evidence.phase = 'ERROR'
  evidence.error = String((error && error.stack) || error)
  persist()
  console.error('UI_409_FAILED: ' + evidence.error)
  process.exit(1)
})

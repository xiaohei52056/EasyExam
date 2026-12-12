/**
 * Day 3-D 小程序历史答题详情真实运行验收
 * 用法：node scripts/verify-day3d-ui.js [recordId] [username]
 * 前置：
 *   1. 微信开发者工具已打开 easyexam-miniprogram，且已执行 `cli auto --auto-port 9420`
 *   2. 后端 127.0.0.1:8080 与 MySQL 正常
 *   3. recordId 为 username 本人已交卷且阅卷完成的记录（默认 27 / student02）
 * 运行目录需能 require('miniprogram-automator')：本机安装在 logs/mp-auto/node_modules
 */
const path = require('path')
const fs = require('fs')
const automator = require('miniprogram-automator')

const ROOT = path.resolve(__dirname, '..')
const EVID = path.join(ROOT, 'docs', 'evidence')
const LOGS = path.join(ROOT, 'logs')
const OUT = path.join(EVID, 'day3d-ui.json')
const STATUS = path.join(LOGS, 'day3d-ui-status.json')
const ENV_FILE = path.join(__dirname, '.env.local')
const WS = process.env.MP_AUTO_WS || 'ws://127.0.0.1:9420'

function loadEnv () {
  const env = {}
  if (fs.existsSync(ENV_FILE)) {
    for (const line of fs.readFileSync(ENV_FILE, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([^#][^=]*)=(.*)$/)
      if (m) env[m[1].trim()] = m[2].trim()
    }
  }
  return env
}

const env = loadEnv()
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const evidence = {
  startedAt: new Date().toISOString(),
  recordId: Number(process.argv[2] || 27),
  username: process.argv[3] || 'student02',
  phase: 'START',
  steps: [],
  screenshots: [],
  history: null,
  result: null,
  review: null,
  denied: null,
  error: null
}

fs.mkdirSync(EVID, { recursive: true })
fs.mkdirSync(LOGS, { recursive: true })

function persist () {
  fs.writeFileSync(OUT, JSON.stringify(evidence, null, 2), 'utf8')
  fs.writeFileSync(STATUS, JSON.stringify({
    phase: evidence.phase,
    recordId: evidence.recordId,
    updatedAt: new Date().toISOString(),
    error: evidence.error
  }, null, 2), 'utf8')
}

function step (name, data) {
  evidence.steps.push({ at: new Date().toISOString(), name, data })
  persist()
}

async function shot (mp, name) {
  const file = path.join(EVID, 'day3d-' + name + '.png')
  await mp.screenshot({ path: file })
  const relative = path.relative(ROOT, file).replace(/\\/g, '/')
  if (evidence.screenshots.indexOf(relative) < 0) evidence.screenshots.push(relative)
  persist()
}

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

async function tapSelector (page, selector) {
  const element = await page.$(selector)
  if (!element) throw new Error('未找到元素: ' + selector)
  await element.tap()
}

async function tapText (page, selector, keyword) {
  const elements = await page.$$(selector)
  for (const element of elements) {
    const text = (await element.text()) || ''
    if (text.indexOf(keyword) >= 0) {
      await element.tap()
      return text
    }
  }
  throw new Error('未找到包含文本「' + keyword + '」的元素: ' + selector)
}

async function run () {
  const password = env.DEMO_STUDENT_PASSWORD
  if (!password) throw new Error('缺少 DEMO_STUDENT_PASSWORD（scripts/.env.local）')

  const mp = await automator.connect({ wsEndpoint: WS })
  step('automator-connected', { ws: WS })
  const info = await mp.systemInfo()
  evidence.runtime = { platform: info.platform, model: info.model, SDKVersion: info.SDKVersion, ws: WS }
  step('system-info', evidence.runtime)

  await mp.callWxMethod('clearStorageSync')
  await mp.reLaunch('/pages/login/login')
  let page = await waitPath(mp, 'pages/login/login')
  await page.waitFor('.field-input', 15000)
  step('login-page-ready', { path: page.path })
  const inputs = await page.$$('.field-input')
  if (inputs.length < 2) throw new Error('登录输入框数量不足: ' + inputs.length)
  await inputs[0].input(evidence.username)
  await inputs[1].input(password)
  await shot(mp, 'login')
  await tapSelector(page, '.btn')
  page = await waitPath(mp, 'pages/hall/hall', 25000)
  await waitFor(async () => {
    const d = await page.data()
    return !!(d && !d.loading)
  }, 15000, '考试大厅加载完成')
  const hall = await page.data()
  step('login-and-hall', { username: evidence.username, examCount: hall.exams.length })

  await tapText(page, '.pill', '历史考试')
  page = await waitPath(mp, 'pages/history/history', 20000)
  await waitFor(async () => {
    const d = await page.data()
    return !!(d && d.records && d.records.length)
  }, 20000, '历史考试列表')
  const history = await page.data()
  const index = history.records.findIndex((item) => Number(item.recordId) === evidence.recordId)
  if (index < 0) throw new Error('历史考试中未找到记录 ' + evidence.recordId)
  const target = history.records[index]
  evidence.history = {
    count: history.records.length,
    index,
    target: {
      recordId: target.recordId,
      examId: target.examId,
      totalScore: target.totalScore,
      status: target.status,
      correctCount: target.correctCount,
      wrongCount: target.wrongCount,
      unansweredCount: target.unansweredCount
    }
  }
  step('history', evidence.history)
  await shot(mp, 'history')

  const cards = await page.$$('.record-card')
  if (!cards[index]) throw new Error('历史记录卡片不存在: ' + index)
  await cards[index].tap()
  page = await waitPath(mp, 'pages/result/result', 20000)
  await waitFor(async () => {
    const d = await page.data()
    return !!(d && d.result)
  }, 20000, '成绩页数据')
  const result = await page.data()
  evidence.result = {
    recordId: result.result.recordId,
    totalScore: result.result.totalScore,
    correctCount: result.result.correctCount,
    wrongCount: result.result.wrongCount,
    unansweredCount: result.result.unansweredCount,
    status: result.result.status
  }
  step('result', evidence.result)
  await shot(mp, 'result')

  await tapText(page, '.btn', '查看答题详情')
  page = await waitPath(mp, 'pages/review/review', 20000)
  await waitFor(async () => {
    const d = await page.data()
    return !!(d && d.review && d.review.questions && d.review.questions.length)
  }, 20000, '答题详情数据')
  const review = await page.data()
  const questions = review.review.questions
  evidence.review = {
    examTitle: review.review.examTitle,
    studentName: review.review.studentName,
    earnedScoreText: review.review.earnedScoreText,
    totalScoreText: review.review.totalScoreText,
    reviewStatusText: review.review.reviewStatusText,
    questionCount: review.review.questionCount,
    correctCount: review.review.correctCount,
    wrongCount: review.review.wrongCount,
    unansweredCount: review.review.unansweredCount,
    questions: questions.map((item) => ({
      questionNo: item.questionNo,
      type: item.questionType,
      typeLabel: item.typeLabel,
      statusText: item.statusText,
      studentAnswerText: item.studentAnswerText,
      correctAnswerText: item.correctAnswerText,
      earnedScoreText: item.earnedScoreText,
      totalScoreText: item.totalScoreText,
      analysisText: item.analysisText
    }))
  }
  step('review', evidence.review)

  if (Number(review.review.earnedScoreText) !== Number(result.result.totalScore)) {
    throw new Error('详情得分与成绩页不一致: ' + review.review.earnedScoreText + ' != ' + result.result.totalScore)
  }
  if (review.review.reviewStatusText !== '成绩已开放') throw new Error('成绩开放状态错误')
  if (questions.length !== 5) throw new Error('题目数量错误: ' + questions.length)
  if (questions[0].statusText !== '正确') throw new Error('Q1 状态错误: ' + questions[0].statusText)
  if (questions[2].statusText !== '错误') throw new Error('Q3 状态错误: ' + questions[2].statusText)
  if (questions[4].statusText !== '未作答') throw new Error('Q5 状态错误: ' + questions[4].statusText)
  if (questions[4].studentAnswerText !== '未作答') throw new Error('Q5 学生答案文案错误: ' + questions[4].studentAnswerText)
  if (questions[2].studentAnswerText.indexOf('A. setup') < 0) throw new Error('Q3 学生答案未格式化')
  if (questions[2].correctAnswerText.indexOf('D. computed') < 0) throw new Error('Q3 标准答案未格式化')
  if (!questions[4].analysisText) throw new Error('Q5 解析为空')
  await shot(mp, 'review-top')

  await mp.pageScrollTo(900)
  await sleep(600)
  step('review-scroll-mid', { scrollTop: await page.scrollTop() })
  await shot(mp, 'review-mid')

  await mp.pageScrollTo(1700)
  await sleep(600)
  step('review-scroll-bottom', { scrollTop: await page.scrollTop() })
  await shot(mp, 'review-bottom')

  await mp.reLaunch('/pages/review/review?recordId=26')
  page = await waitPath(mp, 'pages/review/review', 20000)
  await waitFor(async () => {
    const d = await page.data()
    return !!(d && d.error)
  }, 20000, '越权错误提示')
  const denied = await page.data()
  evidence.denied = { error: denied.error, review: denied.review }
  step('review-denied', evidence.denied)
  if (!denied.error || denied.error.indexOf('无权访问') < 0) {
    throw new Error('他人记录未显示无权访问提示: ' + denied.error)
  }
  await shot(mp, 'review-denied')

  evidence.phase = 'DONE'
  evidence.finishedAt = new Date().toISOString()
  persist()
  console.log(JSON.stringify({
    phase: evidence.phase,
    recordId: evidence.recordId,
    history: evidence.history,
    result: evidence.result,
    review: evidence.review && {
      earnedScoreText: evidence.review.earnedScoreText,
      correctCount: evidence.review.correctCount,
      wrongCount: evidence.review.wrongCount,
      unansweredCount: evidence.review.unansweredCount
    },
    denied: evidence.denied
  }, null, 2))
  await mp.disconnect()
}

run().then(() => process.exit(0)).catch((error) => {
  evidence.phase = 'ERROR'
  evidence.error = String((error && error.stack) || error)
  persist()
  console.error('UI_FLOW_FAILED: ' + evidence.error)
  process.exit(1)
})

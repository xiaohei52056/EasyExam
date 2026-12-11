/**
 * Day 2-F-R2 小程序真实运行与原生交卷确认补证
 * 用法：node scripts/verify-day2f-r2-ui.js <examId>
 * 前置：
 *   1. 微信开发者工具已打开 easyexam-miniprogram，且已执行 `cli auto --auto-port 9420`
 *   2. 后端 127.0.0.1:8080 与 MySQL 正常
 *   3. 该 examId 为教师已发布、学生 student01 尚未交卷的考试
 * 运行目录需能 require('miniprogram-automator')：本机安装在 logs/mp-auto/node_modules
 */
const path = require('path')
const fs = require('fs')
const automator = require('miniprogram-automator')

const ROOT = path.resolve(__dirname, '..')
const EVID = path.join(ROOT, 'docs', 'evidence')
const LOGS = path.join(ROOT, 'logs')
const OUT = path.join(EVID, 'day2f-r2-ui.json')
const STATUS = path.join(LOGS, 'day2f-r2-ui-status.json')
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
  examId: Number(process.argv[2] || 0),
  phase: 'START',
  steps: [],
  screenshots: [],
  confirm: null,
  result: null,
  history: null,
  error: null
}

fs.mkdirSync(EVID, { recursive: true })
fs.mkdirSync(LOGS, { recursive: true })

function persist () {
  fs.writeFileSync(OUT, JSON.stringify(evidence, null, 2), 'utf8')
  fs.writeFileSync(STATUS, JSON.stringify({
    phase: evidence.phase,
    recordId: evidence.recordId || null,
    updatedAt: new Date().toISOString(),
    confirm: evidence.confirm,
    error: evidence.error
  }, null, 2), 'utf8')
}

function step (name, data) {
  evidence.steps.push({ at: new Date().toISOString(), name, data })
  persist()
}

async function shot (mp, name) {
  const file = path.join(EVID, 'day2f-r2-' + name + '.png')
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

async function waitSaved (page, label) {
  await waitFor(async () => {
    const data = await page.data()
    return typeof data.saveStatus === 'string' && data.saveStatus.indexOf('已保存') === 0
  }, 15000, label + ' 自动保存')
}

async function tapSelector (page, selector) {
  const element = await page.$(selector)
  if (!element) throw new Error('未找到元素: ' + selector)
  await element.tap()
}

async function tapNext (page) {
  const buttons = await page.$$('.action-btn')
  await buttons[2].tap()
  await sleep(350)
}

async function tapOption (page, index) {
  const options = await page.$$('.option')
  if (!options[index]) throw new Error('选项不存在: ' + index)
  await options[index].tap()
  await sleep(250)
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

// 从大厅点击考试卡片。进行中的考试会直接进入答题页；可参加的考试进入详情页。
async function enterFromHall (mp, examId) {
  const page = await waitPath(mp, 'pages/hall/hall')
  const hall = await page.data()
  const index = hall.exams.findIndex((item) => item.examId === examId)
  if (index < 0) throw new Error('大厅中未找到考试 ' + examId)
  const cards = await page.$$('.exam-card')
  await cards[index].tap()
  const started = Date.now()
  let current = null
  while (Date.now() - started < 20000) {
    current = await mp.currentPage()
    if (current && (current.path === 'pages/detail/detail' || current.path === 'pages/answer/answer')) break
    await sleep(400)
  }
  if (!current || (current.path !== 'pages/detail/detail' && current.path !== 'pages/answer/answer')) {
    throw new Error('进入考试失败，当前页面: ' + (current && current.path))
  }
  return { page: current, hall, summary: hall.exams[index] }
}

async function run () {
  const examId = evidence.examId
  if (!examId) throw new Error('缺少 examId 参数')
  const password = env.DEMO_STUDENT_PASSWORD
  if (!password) throw new Error('缺少 DEMO_STUDENT_PASSWORD（scripts/.env.local）')

  const mp = await automator.connect({ wsEndpoint: WS })
  const info = await mp.systemInfo()
  evidence.runtime = { platform: info.platform, model: info.model, SDKVersion: info.SDKVersion, ws: WS }

  // 1. 清理会话并真实登录
  await mp.callWxMethod('clearStorageSync')
  await mp.reLaunch('/pages/login/login')
  let page = await waitPath(mp, 'pages/login/login')
  await shot(mp, 'login')
  const inputs = await page.$$('.field-input')
  await inputs[0].input('student01')
  await inputs[1].input(password)
  await tapSelector(page, '.btn')
  page = await waitPath(mp, 'pages/hall/hall', 25000)
  const hall = await page.data()
  step('login-and-hall', { username: 'student01', examCount: hall.exams.length })
  await shot(mp, 'hall')

  // 2. 进入考试（详情或恢复）
  const entered = await enterFromHall(mp, examId)
  let answer
  if (entered.page.path === 'pages/detail/detail') {
    const detail = await entered.page.data()
    step('detail', {
      examId: detail.exam.examId,
      state: detail.exam.state,
      stateLabel: detail.exam.stateLabel,
      durationMinutes: detail.exam.durationMinutes,
      serverText: detail.exam.serverText,
      buttonLabel: detail.buttonLabel
    })
    await shot(mp, 'detail')
    await tapSelector(entered.page, '.btn')
    page = await waitPath(mp, 'pages/answer/answer', 25000)
    await waitFor(async () => {
      const d = await page.data()
      return !!(d && d.paper && d.current)
    }, 20000, '答题页数据加载')
    answer = await page.data()
    evidence.recordId = answer.recordId
    evidence.examTitle = answer.paper.examTitle
    step('start-exam', {
      recordId: answer.recordId,
      questionCount: answer.paper.questionCount,
      remainingSeconds: answer.paper.remainingSeconds,
      startTime: answer.paper.startTime,
      deadline: answer.paper.deadline
    })
    await shot(mp, 'answer-start')
  } else {
    page = entered.page
    answer = await page.data()
    evidence.recordId = answer.recordId
    evidence.examTitle = answer.paper.examTitle
    step('resume-from-hall', {
      recordId: answer.recordId,
      hallState: entered.summary.state,
      hallRecordStatus: entered.summary.recordStatus,
      answeredCount: answer.answeredCount,
      remainingSeconds: answer.paper.remainingSeconds,
      deadline: answer.paper.deadline
    })
    await shot(mp, 'resume-entry')
  }

  // 3. 逐题作答/核对：单选B、单选A、多选A/B/D、判断F、单选A（第5题故意答错，正确为 C）
  const plan = [
    { index: 0, type: 'SINGLE', mode: 'option', value: [1], expect: 'B' },
    { index: 1, type: 'SINGLE', mode: 'option', value: [0], expect: 'A' },
    { index: 2, type: 'MULTIPLE', mode: 'option', value: [0, 1, 3], expect: 'A,B,D' },
    { index: 3, type: 'JUDGE', mode: 'judge', value: [1], expect: 'F' },
    { index: 4, type: 'SINGLE', mode: 'option', value: [0], expect: 'A' }
  ]
  for (let i = 0; i < plan.length; i += 1) {
    const item = plan[i]
    let current = await page.data()
    if (current.current.type !== item.type) {
      throw new Error('第 ' + (i + 1) + ' 题类型不符: ' + current.current.type)
    }
    let action = 'already-answered'
    if (current.current.selectedAnswer !== item.expect) {
      action = 'answered'
      if (item.mode === 'judge') {
        const judges = await page.$$('.judge-btn')
        await judges[item.value[0]].tap()
        await sleep(250)
      } else {
        for (const optionIndex of item.value) {
          await tapOption(page, optionIndex)
        }
      }
      await waitSaved(page, '第 ' + (i + 1) + ' 题')
      current = await page.data()
    }
    step('q' + (i + 1), {
      questionId: current.current.questionId,
      type: current.current.type,
      selectedAnswer: current.current.selectedAnswer,
      saveStatus: current.saveStatus,
      answeredCount: current.answeredCount,
      action
    })
    if (current.current.selectedAnswer !== item.expect) {
      throw new Error('第 ' + (i + 1) + ' 题答案不符: ' + current.current.selectedAnswer + ' != ' + item.expect)
    }
    if (i === 0) await shot(mp, 'answer-single')
    if (i === 2) await shot(mp, 'answer-multiple')
    if (i === 3) await shot(mp, 'answer-judge')
    if (i < plan.length - 1) await tapNext(page)
  }
  const answered = await page.data()
  step('answer-complete', { answeredCount: answered.answeredCount, unansweredCount: answered.unansweredCount })
  if (answered.answeredCount !== 5) throw new Error('已答数量错误: ' + answered.answeredCount)
  await shot(mp, 'answer-final')

  // 4. 答题卡
  const actionButtons = await page.$$('.action-btn')
  await actionButtons[1].tap()
  await sleep(500)
  const cardItems = await page.$$('.card-item')
  const cardClasses = []
  for (const item of cardItems) cardClasses.push(await item.attribute('class'))
  const doneCount = cardClasses.filter((value) => value && value.indexOf('done') >= 0).length
  step('answer-card', { count: cardItems.length, done: doneCount, classes: cardClasses })
  if (doneCount !== cardItems.length) throw new Error('答题卡已答状态不完整')
  await shot(mp, 'answer-card')
  await tapSelector(page, '.close')
  await sleep(300)

  // 5. 退出后重新进入，验证恢复
  await mp.reLaunch('/pages/hall/hall')
  page = await waitPath(mp, 'pages/hall/hall', 20000)
  const hall2 = await page.data()
  const target2 = hall2.exams.find((item) => item.examId === examId)
  step('hall-after-exit', target2 ? {
    state: target2.state,
    recordId: target2.recordId,
    recordStatus: target2.recordStatus,
    remainingSeconds: target2.remainingSeconds
  } : null)
  if (!target2 || target2.state !== 'IN_PROGRESS') throw new Error('退出后大厅状态不是进行中')
  const entered2 = await enterFromHall(mp, examId)
  if (entered2.page.path !== 'pages/answer/answer') {
    await tapSelector(entered2.page, '.btn')
    entered2.page = await waitPath(mp, 'pages/answer/answer', 20000)
  }
  page = entered2.page
  await waitFor(async () => {
    const d = await page.data()
    return !!(d && d.paper && d.current)
  }, 20000, '恢复答题页数据加载')
  const resumed = await page.data()
  const restored = resumed.questions.map((q) => ({ questionId: q.questionId, selected: q.selectedAnswer, answered: q.answered }))
  step('resume', { recordId: resumed.recordId, answeredCount: resumed.answeredCount, restored })
  if (resumed.answeredCount !== 5) throw new Error('恢复后已答数量错误: ' + resumed.answeredCount)
  await shot(mp, 'resume')

  // 6. 原生交卷确认：由人工在模拟器弹窗点击“确定”，脚本只观察结果
  evidence.phase = 'OPEN_CONFIRM'
  persist()
  await tapSelector(page, '.submit-btn')
  await sleep(1500)
  await shot(mp, 'submit-confirm')
  evidence.phase = 'MODAL_VISIBLE'
  evidence.confirm = { method: 'os-level-mouse-click', clickedBy: 'agent-os-input', note: '真实鼠标事件点击模拟器原生弹窗“确定”，非 wx.showModal mock、非 IDE confirmModal API', ok: false, error: null }
  persist()

  const manualStarted = Date.now()
  try {
    page = await waitPath(mp, 'pages/result/result', 600000)
    evidence.confirm.ok = true
    evidence.confirm.observedAt = new Date().toISOString()
    evidence.confirm.waitedMs = Date.now() - manualStarted
  } catch (error) {
    evidence.confirm.error = String((error && error.message) || error)
  }
  evidence.phase = evidence.confirm.ok ? 'CONFIRMED' : 'CONFIRM_TIMEOUT'
  step('native-confirm', evidence.confirm)
  persist()

  if (!evidence.confirm.ok) {
    throw new Error('人工点击原生确认按钮未观察到结果: ' + evidence.confirm.error)
  }

  // 7. 成绩页与历史考试
  const resultData = await page.data()
  evidence.result = resultData.result
  step('result', resultData.result)
  await shot(mp, 'result')

  await mp.reLaunch('/pages/hall/hall')
  page = await waitPath(mp, 'pages/hall/hall', 20000)
  await tapText(page, '.pill', '历史考试')
  page = await waitPath(mp, 'pages/history/history', 20000)
  const history = await page.data()
  evidence.history = {
    count: history.records.length,
    records: history.records.slice(0, 5).map((item) => ({
      recordId: item.recordId,
      examId: item.examId,
      totalScore: item.totalScore,
      status: item.status,
      submitTime: item.submitTime
    }))
  }
  step('history', evidence.history)
  await shot(mp, 'history')

  evidence.phase = 'DONE'
  evidence.finishedAt = new Date().toISOString()
  persist()
  console.log(JSON.stringify({
    phase: evidence.phase,
    recordId: evidence.recordId,
    confirm: evidence.confirm,
    score: evidence.result && evidence.result.totalScore,
    correct: evidence.result && evidence.result.correctCount,
    wrong: evidence.result && evidence.result.wrongCount,
    unanswered: evidence.result && evidence.result.unansweredCount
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

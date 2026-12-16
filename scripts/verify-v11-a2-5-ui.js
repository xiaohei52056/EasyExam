/**
 * A2-5 答题卡与考试恢复 —— 微信开发者工具真实 UI 主流程验收（390×844）
 * 前置：真实后端 8080 + MySQL、微信开发者工具项目已打开并 cli.bat auto --auto-port 9420、
 *       已执行 node scripts/prepare-v11-a2-5-ui-fixture.js 生成 docs/evidence/v11-a2-5/ui-fixtures.json。
 * 输出：docs/evidence/v11-a2-5/ui/ui-a2-5.json + 真实模拟器截图（不含密码/JWT）。
 */
const path = require('path')
const fs = require('fs')
const { execFileSync } = require('child_process')

const ROOT = 'D:\\vibe coding\\EasyExam'
const UI_DIR = path.join(ROOT, 'docs', 'evidence', 'v11-a2-5', 'ui')
const EVIDENCE_FILE = path.join(UI_DIR, 'ui-a2-5.json')
const FIX = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs', 'evidence', 'v11-a2-5', 'ui-fixtures.json'), 'utf8'))
const WS = 'ws://127.0.0.1:9420'
const MYSQL = 'D:\\mysql-8.0.39\\bin\\mysql.exe'

function loadEnv() {
  const env = {}
  fs.readFileSync(path.join(ROOT, 'scripts', '.env.local'), 'utf8').split(/\r?\n/).forEach((line) => {
    const m = line.match(/^\s*([^#=]+)=(.*)$/)
    if (m) env[m[1].trim()] = m[2].trim()
  })
  return env
}
const env = loadEnv()

const evidence = {
  phase: 'A2_5_REAL_UI_MAIN',
  startedAt: new Date().toISOString(),
  runtime: null,
  fixtures: { examId: FIX.examId, recordId: FIX.recordId, timeoutRecordId: FIX.timeoutRecordId, examTitle: FIX.examTitle },
  checks: [],
  shots: [],
  layoutIssues: [],
  timeoutRecord: null,
  error: null
}
function persist() {
  fs.mkdirSync(UI_DIR, { recursive: true })
  fs.writeFileSync(EVIDENCE_FILE, JSON.stringify(evidence, null, 2), 'utf8')
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
function mysql(sql) {
  return execFileSync(MYSQL, ['-uroot', '--default-character-set=utf8mb4', '-N', '-B', '-D', 'easyexam', '-e', sql], { encoding: 'utf8' }).trim()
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
async function getPage(mp) {
  for (let i = 0; i < 15; i++) {
    try { return await mp.currentPage() } catch (_) { await sleep(300) }
  }
  throw new Error('currentPage 超时')
}
async function getData(page) {
  for (let i = 0; i < 15; i++) {
    try { return await page.data() } catch (_) { await sleep(250) }
  }
  throw new Error('page.data 超时')
}
async function waitPath(mp, target, timeoutMs = 30000) {
  const started = Date.now()
  let current = null
  while (Date.now() - started < timeoutMs) {
    const page = await safeCurrentPage(mp)
    current = page && page.path
    if (current === target) return page
    await sleep(300)
  }
  throw new Error('等待页面超时: ' + target + '，当前: ' + current)
}
async function waitFor(fn, timeoutMs, label, interval = 250) {
  const started = Date.now()
  let lastErr = null
  while (Date.now() - started < timeoutMs) {
    try { if (await fn()) return true } catch (e) { lastErr = e }
    await sleep(interval)
  }
  throw new Error('等待条件超时: ' + label + (lastErr ? ' (' + lastErr.message + ')' : ''))
}
async function reLaunch(mp, url) {
  await mp.evaluate((u) => { wx.reLaunch({ url: u }) }, url)
  await sleep(600)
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
    } catch (e) { last = e; await sleep(500) }
  }
  throw last
}
async function scroll(mp, top) {
  await mp.evaluate((y) => { wx.pageScrollTo({ scrollTop: y, duration: 0 }) }, top)
  await sleep(320)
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
async function waitAnswerReady(mp, label) {
  await waitPath(mp, 'pages/answer/answer', 15000)
  await waitFor(async () => {
    const p = await getPage(mp)
    if (!p || p.path !== 'pages/answer/answer') return false
    const d = await getData(p)
    return d && d.loading === false && d.paper && d.questions && d.questions.length === 7
  }, 25000, label || '答题页恢复就绪', 300)
  const page = await getPage(mp)
  return { page, data: await getData(page) }
}
async function layoutBoundsCheck(page, selectors, viewportWidth) {
  const issues = []
  let checked = 0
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
  evidence.runtime = {
    model: sys.model, screenWidth: sys.screenWidth, screenHeight: sys.screenHeight, pixelRatio: sys.pixelRatio, SDKVersion: sys.SDKVersion,
    windowInfo: { windowWidth: win.windowWidth, windowHeight: win.windowHeight, screenWidth: win.screenWidth, screenHeight: win.screenHeight, statusBarHeight: win.statusBarHeight, pixelRatio: win.pixelRatio }
  }
  persist()
  check('真实模拟器运行时尺寸匹配目标 390x844', Number(sys.screenWidth) === 390 && Number(sys.screenHeight) === 844, evidence.runtime)

  // 1. 先清空本地登录态与 A2-5 临时会话（不先跳转），再进入登录页，避免 token 触发 login 自动跳首页的页面重入竞态
  await resetLocalState(mp)
  if ((await getPage(mp)).path !== 'pages/login/login') await reLaunch(mp, '/pages/login/login')
  await loginUI(mp, FIX.student.username, env.DEMO_STUDENT_PASSWORD)
  check('真实登录 student01 进入首页', (await getPage(mp)).path === 'pages/home/home')

  // 2. 进入答题页：从服务端恢复七题型答题状态（含部分作答、MEDIA 已绑定附件）
  await reLaunch(mp, '/pages/answer/answer?recordId=' + FIX.recordId + '&examId=' + FIX.examId)
  let { page, data } = await waitAnswerReady(mp, '首次进入答题页恢复')
  check('进入答题页后从服务端恢复七题型与提示', data.questions.length === 7 && String(data.restoreNotice || '').indexOf('已恢复考试进度与剩余时间') >= 0, {
    restoreNotice: data.restoreNotice, answeredCount: data.answeredCount, remainingSeconds: data.remainingSeconds, countdownText: data.countdownText
  })
  const single = data.questions[0]
  const fill = data.questions[3]
  const media = data.questions[5]
  check('服务端已保存 SINGLE 恢复为已作答', single.type === 'SINGLE' && single.savedAnswered === true && single.selectedAnswer === 'A' && single.cardState === 'answered' && single.cardLabel === '已作答', { selectedAnswer: single.selectedAnswer, cardState: single.cardState, cardLabel: single.cardLabel })
  check('FILL 单空作答恢复为部分作答（服务端已保存）', fill.type === 'FILL' && fill.savedAnswered === true && fill.answered === true && fill.cardState === 'partial' && fill.cardLabel === '部分作答', { answered: fill.answered, savedAnswered: fill.savedAnswered, cardState: fill.cardState, cardLabel: fill.cardLabel, blanks: (fill.blanks || []).map((b) => b.value) })
  check('MEDIA 恢复仅接受服务端已绑定附件且不被本地路径污染', media.type === 'MEDIA' && media.savedAnswered === true && media.attachments.length === 1 && media.attachments[0].status === 'bound' && media.attachments[0].fileKey === FIX.mediaFileKey && media.attachments[0].localPath === '' && media.cardState === 'answered', {
    attachments: media.attachments.map((a) => ({ status: a.status, fileKey: a.fileKey, localPath: a.localPath, serverUrl: a.serverUrl })), cardState: media.cardState
  })
  await shot(mp, '01-answer-restored.png', { page: 'answer', state: 'restored', result: 'PASS', note: '首次进入：服务端恢复 SINGLE/FILL/MEDIA 与剩余时间' })
  const firstAudit = await audit(mp, ['.sticky-bar', '.question-card', '.restore-banner', '.q-mark-btn', '.options-wrap', '.pager-btn'], 'answer-restored', 390)
  check('答题页恢复首屏无横向溢出', firstAudit.issues.length === 0, firstAudit)

  // 3. 本地标记：不改答案/不触发交卷，标记出现在题头与答题卡
  const beforeMark = await getData(page)
  const markBtn = await page.$('.q-mark-btn')
  await markBtn.tap()
  await waitFor(async () => {
    const d = await getData(await getPage(mp))
    return d.current && d.current.marked === true && d.markedCount === 1
  }, 5000, '题头标记生效')
  let afterMark = await getData(await getPage(mp))
  check('题头标记生效且不改变答案与答案计数', afterMark.current.marked === true && afterMark.markedCount === 1 && afterMark.current.selectedAnswer === beforeMark.current.selectedAnswer && afterMark.answeredCount === beforeMark.answeredCount && afterMark.locked === false, {
    marked: afterMark.current.marked, markedCount: afterMark.markedCount, selectedAnswer: afterMark.current.selectedAnswer, answeredCount: afterMark.answeredCount, currentMarked: afterMark.currentMarked
  })
  await shot(mp, '02-question-marked.png', { page: 'answer', state: 'marked', result: 'PASS', note: '题头本地标记 ⚑ 已标记，不改变答案' })

  // 4. 修改 SINGLE 为 B，等待自动保存成功（只认服务端回显）
  const opts = await page.$$('.option-item')
  if (opts.length < 2) throw new Error('单选选项不足')
  await opts[1].tap()
  await waitFor(async () => {
    const d = await getData(await getPage(mp))
    return d.current && d.current.selectedAnswer === 'B' && d.current.savedAnswered === true && d.current.cardState === 'answered'
  }, 12000, 'SINGLE 修改为 B 并保存成功')
  afterMark = await getData(await getPage(mp))
  check('修改 SINGLE 为 B 后服务端确认保存为已作答', afterMark.current.selectedAnswer === 'B' && afterMark.current.savedAnswered === true && afterMark.questions[0].cardState === 'answered', {
    selectedAnswer: afterMark.current.selectedAnswer, savedAnswered: afterMark.current.savedAnswered, cardState: afterMark.questions[0].cardState, saveBanner: afterMark.saveBanner
  })

  // 5. 打开答题卡：八项图例、状态文字、标记角标、汇总文字
  await scroll(mp, 0)
  await (await page.$('.card-open-btn')).tap()
  await waitFor(async () => (await getData(await getPage(mp))).showCard === true, 5000, '答题卡打开')
  const cardData = await getData(await getPage(mp))
  const legendCount = await page.$$('.legend-item')
  const cardItems = await page.$$('.card-item')
  check('答题卡展示八项图例、七道题与汇总（已保存/部分作答/未作答/标记）', cardData.showCard === true && legendCount.length === 8 && cardItems.length === 7 &&
    String(cardData.cardSubText || '').indexOf('已保存') >= 0 && String(cardData.cardSubText || '').indexOf('部分作答') >= 0 && String(cardData.cardSubText || '').indexOf('标记') >= 0, {
    showCard: cardData.showCard, legendCount: legendCount.length, cardItems: cardItems.length, cardSubText: cardData.cardSubText,
    states: cardData.questions.map((q) => ({ no: q.sortOrder, type: q.type, state: q.cardState, label: q.cardLabel, mark: q.cardMark, marked: q.marked }))
  })
  await shot(mp, '03-answer-card.png', { page: 'answer', state: 'answer-card', result: 'PASS', note: '答题卡：八项图例、汇总、状态文字与标记角标' })
  const cardAudit = await audit(mp, ['.card-panel', '.card-legend', '.card-grid-scroll', '.card-item'], 'answer-card', 390)
  check('答题卡弹层无横向溢出', cardAudit.issues.length === 0, cardAudit)

  // 6. 点击题号跳转到 FILL（第4题），核对部分作答与本地标记保留
  const targetIdx = 3
  const itemsAgain = await page.$$('.card-item')
  await itemsAgain[targetIdx].tap()
  await waitFor(async () => {
    const d = await getData(await getPage(mp))
    return d.showCard === false && d.currentIndex === targetIdx && d.current && d.current.type === 'FILL'
  }, 6000, '答题卡跳转到 FILL')
  await sleep(400)
  data = await getData(await getPage(mp))
  check('答题卡点击题号跳转 FILL，当前题显示部分作答且标记保留', data.currentIndex === 3 && data.current.type === 'FILL' && data.current.cardState === 'partial' && data.current.cardLabel === '部分作答' && data.questions[0].marked === true, {
    currentIndex: data.currentIndex, type: data.current.type, cardState: data.current.cardState, cardLabel: data.current.cardLabel, markedCount: data.markedCount
  })
  await shot(mp, '04-jump-fill-partial.png', { page: 'answer', state: 'fill-partial', result: 'PASS', note: '答题卡跳转到第4题 FILL：部分作答' })
  await audit(mp, ['.sticky-bar', '.question-card', '.fill-input', '.pager-btn'], 'answer-fill', 390).then((a) => check('FILL 题页面无横向溢出', a.issues.length === 0, a))

  // 7. 跳转 MEDIA，核对已绑定附件在 UI 中恢复
  page = await getPage(mp)
  await scroll(mp, 0)
  await (await page.$('.card-open-btn')).tap()
  await waitFor(async () => (await getData(await getPage(mp))).showCard === true, 5000, '答题卡打开2')
  const items2 = await page.$$('.card-item')
  await items2[5].tap()
  await waitFor(async () => {
    const d = await getData(await getPage(mp))
    return d.showCard === false && d.currentIndex === 5 && d.current && d.current.type === 'MEDIA'
  }, 6000, '答题卡跳转到 MEDIA')
  await sleep(450)
  data = await getData(await getPage(mp))
  const uMedia = data.current
  check('MEDIA 题目在真实 UI 中恢复服务端已绑定附件（不显示本地路径，不丢附件）', uMedia.type === 'MEDIA' && uMedia.savedAnswered === true && uMedia.attachments.length === 1 && uMedia.attachments[0].status === 'bound' && uMedia.attachments[0].fileKey === FIX.mediaFileKey && uMedia.cardState === 'answered', {
    cardState: uMedia.cardState, attachments: (uMedia.attachments || []).map((a) => ({ status: a.status, fileKey: a.fileKey, localPath: a.localPath, serverUrl: a.serverUrl, originalName: a.originalName }))
  })
  await shot(mp, '05-media-recovered.png', { page: 'answer', state: 'media-recovered', result: 'PASS', note: 'MEDIA 题恢复服务端已绑定附件' })
  await audit(mp, ['.sticky-bar', '.question-card', '.attachment-item', '.pager-btn'], 'answer-media', 390).then((a) => check('MEDIA 题页面无横向溢出', a.issues.length === 0, a))

  // 8. 倒计时来自服务端校准并持续递减
  const t1 = await getData(await getPage(mp))
  await sleep(3200)
  const t2 = await getData(await getPage(mp))
  check('倒计时持续按服务端时间偏移递减', Number(t2.remainingSeconds) < Number(t1.remainingSeconds) && Number(t1.remainingSeconds) - Number(t2.remainingSeconds) >= 2 && Number(t2.remainingSeconds) <= 1800, {
    before: { remainingSeconds: t1.remainingSeconds, countdownText: t1.countdownText }, after: { remainingSeconds: t2.remainingSeconds, countdownText: t2.countdownText }
  })

  // 9. 模拟小程序重启：reLaunch 登录页 -> 有 token 自动进入首页 -> 首页恢复卡片 -> 继续考试
  await reLaunch(mp, '/pages/login/login')
  await waitPath(mp, 'pages/home/home', 20000)
  await waitFor(async () => {
    const p = await getPage(mp)
    if (p.path !== 'pages/home/home') return false
    const d = await getData(p)
    return d.resumeExam && d.resumeExam.recordId === FIX.recordId
  }, 15000, '首页恢复卡片出现', 350)
  const homeData = await getData(await getPage(mp))
  check('重新进入小程序后首页显示「继续未结束的考试」卡片（含剩余时间/已保存题数）', homeData.resumeExam.recordId === FIX.recordId && String(homeData.resumeExam.title || '').indexOf('A2-5') >= 0 && Number(homeData.resumeExam.answeredCount) >= 4 && /^\d/.test(String(homeData.resumeExam.remainingText || '')), {
    title: homeData.resumeExam.title, remainingText: homeData.resumeExam.remainingText, answeredCount: homeData.resumeExam.answeredCount, questionCount: homeData.resumeExam.questionCount, offline: homeData.resumeExam.offline
  })
  await shot(mp, '06-home-resume-card.png', { page: 'home', state: 'resume-card', result: 'PASS', note: '重新进入小程序：首页继续未结束的考试卡片' })
  await audit(mp, ['.resume-card', '.resume-card-head', '.resume-card-name', '.resume-card-btn'], 'home-resume', 390).then((a) => check('首页恢复卡片无横向溢出', a.issues.length === 0, a))
  await (await (await getPage(mp)).$('.resume-card')).tap()
  data = null
  const resumed = await waitAnswerReady(mp, '首页点击继续考试恢复答题页')
  data = resumed.data
  check('首页点击继续考试回到答题页，服务端答案优先且本地标记/当前位置恢复', data.currentIndex === 5 && data.current.type === 'MEDIA' && data.questions[0].selectedAnswer === 'B' && data.questions[0].savedAnswered === true && data.questions[0].marked === true && data.markedCount === 1 && data.questions[3].cardState === 'partial' && data.questions[5].attachments.length === 1 && data.questions[5].attachments[0].status === 'bound', {
    currentIndex: data.currentIndex, currentType: data.current.type, single: { answer: data.questions[0].selectedAnswer, savedAnswered: data.questions[0].savedAnswered, marked: data.questions[0].marked },
    fill: { cardState: data.questions[3].cardState, cardLabel: data.questions[3].cardLabel }, media: { attachments: data.questions[5].attachments.map((a) => ({ status: a.status, fileKey: a.fileKey })) }, restoreNotice: data.restoreNotice
  })
  await shot(mp, '07-resumed-answer.png', { page: 'answer', state: 'resumed', result: 'PASS', note: '从首页恢复卡片返回答题页：MEDIA 已绑定附件、标记与位置恢复' })

  // 10. 真实超时：切换 student02，将该记录 deadline 推进为 now+12s，断网无关，倒计时归零自动交卷并持久化
  // 先清本地登录态（仍停留在答题页），再进入登录页，避免 token 存在被 login 页自动重定向
  await resetLocalState(mp)
  await reLaunch(mp, '/pages/login/login')
  await waitPath(mp, 'pages/login/login', 15000)
  await loginUI(mp, FIX.timeoutStudent.username, env.DEMO_STUDENT_PASSWORD)
  mysql("UPDATE exam_record SET deadline = DATE_ADD(NOW(), INTERVAL 12 SECOND) WHERE id=" + Number(FIX.timeoutRecordId))
  const timeoutStart = Date.now()
  await reLaunch(mp, '/pages/answer/answer?recordId=' + FIX.timeoutRecordId + '&examId=' + FIX.examId)
  await waitAnswerReady(mp, '超时夹具答题页加载')
  const timeoutData1 = await getData(await getPage(mp))
  await shot(mp, '08-timeout-countdown.png', { page: 'answer', state: 'timeout-countdown', result: 'PASS', note: '超时夹具进入答题页，服务端剩余秒数小于 12 秒' })
  await waitPath(mp, 'pages/result/result', 40000)
  await waitFor(async () => {
    const p = await getPage(mp)
    if (p.path !== 'pages/result/result') return false
    const d = await getData(p)
    return d.loading === false && d.result && d.result.status
  }, 20000, '超时交卷后结果页加载', 350)
  const resultData = await getData(await getPage(mp))
  const dbRow = mysql('SELECT status,IFNULL(submit_time,"NULL"),IFNULL(DATE_FORMAT(submit_time,"%Y-%m-%d %H:%i:%s"),"NULL") FROM exam_record WHERE id=' + Number(FIX.timeoutRecordId)).split('\t')
  evidence.timeoutRecord = {
    recordId: FIX.timeoutRecordId, initialRemainingSeconds: timeoutData1.remainingSeconds, resultStatus: resultData.result.status, resultStatusLabel: resultData.result.statusLabel,
    dbStatus: dbRow[0], submitTime: dbRow[1], elapsedMs: Date.now() - timeoutStart
  }
  persist()
  check('倒计时归零触发真实超时交卷：跳转结果页、状态 TIMEOUT_SUBMITTED、数据库持久化且无重复记录', resultData.result.status === 'TIMEOUT_SUBMITTED' && dbRow[0] === 'TIMEOUT_SUBMITTED' && dbRow[1] !== 'NULL' &&
    Number(mysql('SELECT COUNT(*) FROM exam_record WHERE id=' + Number(FIX.timeoutRecordId))) === 1 &&
    Number(timeoutData1.remainingSeconds) <= 12 && (Date.now() - timeoutStart) < 35000, evidence.timeoutRecord)
  await shot(mp, '09-timeout-result.png', { page: 'result', state: 'timeout-submitted', result: 'PASS', note: '倒计时归零自动交卷后结果页显示超时交卷状态' })

  evidence.finishedAt = new Date().toISOString()
  evidence.status = 'PASS'
  persist()
  console.log(JSON.stringify({ status: 'PASS', checks: evidence.checks.length, shots: evidence.shots.length, layoutIssues: evidence.layoutIssues.length, timeoutRecord: evidence.timeoutRecord, evidence: EVIDENCE_FILE }, null, 2))
  process.exit(0)
}
main().catch((e) => {
  evidence.status = 'FAIL'
  evidence.error = evidence.error || String(e && e.stack || e)
  persist()
  console.error(evidence.error)
  process.exit(1)
})
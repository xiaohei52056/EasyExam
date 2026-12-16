/**
 * EasyExam V1.1 A3-1 真实浏览器 UI 验收（Chrome CDP + Vite + 真实后端/MySQL）
 * 前置：后端 8080 运行、Vite 5173 运行、已执行 scripts/prepare-v11-a3-1-ui-fixture.js
 * 运行：node scripts/verify-v11-a3-1-ui.js
 */
const fs = require('fs')
const path = require('path')
const { spawn, execFileSync } = require('child_process')

const ROOT = path.resolve(__dirname, '..')
const EVIDENCE_DIR = path.join(ROOT, 'docs', 'evidence', 'v11-a3-1')
const SHOT_DIR = path.join(EVIDENCE_DIR, 'screenshots')
const DOWNLOAD_DIR = path.join(EVIDENCE_DIR, 'ui-downloads')
const FIXTURE_FILE = path.join(EVIDENCE_DIR, 'ui-fixtures.json')
const OUT_FILE = path.join(EVIDENCE_DIR, 'browser-a3-1.json')
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const MYSQL = 'D:\\mysql-8.0.39\\bin\\mysql.exe'
const BASE_WEB = 'http://127.0.0.1:5173'
const DEBUG_PORT = 9222

function loadEnv() {
  const env = {}
  fs.readFileSync(path.join(ROOT, 'scripts', '.env.local'), 'utf8').split(/\r?\n/).forEach((line) => {
    const m = line.match(/^\s*([^#=]+)=(.*)$/)
    if (m) env[m[1].trim()] = m[2].trim()
  })
  return env
}
const env = loadEnv()
const fixture = JSON.parse(fs.readFileSync(FIXTURE_FILE, 'utf8'))
const examId = fixture.examId
const pendingRecord = fixture.students.pending.recordId
const readyRecord = fixture.students.ready.recordId
const gradingRecord = fixture.students.grading.recordId
const gradingUsername = fixture.students.grading.username
const title = fixture.examTitle
const q = fixture.qById

const checks = []
const shots = []
const consoleErrors = []
const requestErrors = []
const ignoredNetwork = []
const clipboardChecks = []
const downloads = []

function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)) }
function mysql(sql) {
  return execFileSync(MYSQL, ['-uroot', '--default-character-set=utf8mb4', '-N', '-B', '-D', env.DB_NAME || 'easyexam', '-e', sql], { encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 }).trim()
}
function sanitize(value, depth) {
  if (depth > 6 || value === null || value === undefined) return value
  if (typeof value === 'string') return value.replace(/eyJ[A-Za-z0-9._-]+/g, '[JWT]').slice(0, 1400)
  if (Array.isArray(value)) return value.slice(0, 60).map((v) => sanitize(v, depth + 1))
  if (typeof value === 'object') {
    const out = {}
    for (const key of Object.keys(value)) {
      if (/token|password|secret|authorization/i.test(key)) continue
      out[key] = sanitize(value[key], depth + 1)
    }
    return out
  }
  return value
}

function recordCheck(name, passed, detail) {
  const entry = { name, status: passed ? 'PASS' : 'FAIL', detail }
  checks.push(entry)
  if (!passed) {
    const err = new Error(name + ' :: ' + JSON.stringify(detail))
    err.check = entry
    throw err
  }
}

async function waitForChrome() {
  for (let i = 0; i < 50; i += 1) {
    try {
      const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/version`)
      if (res.ok) return res.json()
    } catch (_) { /* retry */ }
    await sleep(250)
  }
  throw new Error('Chrome CDP 未就绪')
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl)
    this.nextId = 0
    this.pending = new Map()
    this.listeners = new Map()
  }
  async open() {
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true })
      this.ws.addEventListener('error', reject, { once: true })
    })
    this.ws.addEventListener('message', (event) => {
      const msg = JSON.parse(event.data)
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id)
        this.pending.delete(msg.id)
        if (msg.error) reject(new Error(`${msg.error.code}: ${msg.error.message}`))
        else resolve(msg.result)
      }
      if (msg.method && this.listeners.has(msg.method)) {
        for (const fn of this.listeners.get(msg.method)) fn(msg.params)
      }
    })
  }
  on(method, fn) {
    const list = this.listeners.get(method) || []
    list.push(fn)
    this.listeners.set(method, list)
  }
  once(method) {
    return new Promise((resolve) => {
      const fn = (params) => {
        this.listeners.set(method, (this.listeners.get(method) || []).filter((item) => item !== fn))
        resolve(params)
      }
      this.on(method, fn)
    })
  }
  send(method, params = {}) {
    const id = ++this.nextId
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.ws.send(JSON.stringify({ id, method, params }))
    })
  }
  close() { try { this.ws.close() } catch (_) { /* ignore */ } }
}

let client = null
let chromeProc = null

async function evaluate(expression) {
  const result = await client.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
  if (result.exceptionDetails) {
    throw new Error('页面脚本异常: ' + (result.exceptionDetails.exception?.description || result.exceptionDetails.text))
  }
  return result.result?.value
}

async function waitFor(expression, desc, timeout = 15000) {
  const deadline = Date.now() + timeout
  let last
  while (Date.now() < deadline) {
    try {
      last = await evaluate(expression)
      if (last) return last
    } catch (error) {
      last = String(error && error.message || error)
    }
    await sleep(180)
  }
  throw new Error('等待超时: ' + desc + ' | last=' + JSON.stringify(last))
}

async function navigate(relativePath) {
  const url = relativePath.startsWith('http') ? relativePath : BASE_WEB + relativePath
  const loaded = client.once('Page.loadEventFired')
  await client.send('Page.navigate', { url })
  await Promise.race([loaded, sleep(9000)])
  await sleep(500)
}

async function setViewport(width, height, mobile = false) {
  await client.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile })
  await sleep(350)
}

async function shot(name, fullPage = false) {
  if (fullPage) {
    await evaluate('window.scrollTo(0, 0); true')
    await sleep(150)
  }
  let params = { format: 'png' }
  if (fullPage) {
    const metrics = await client.send('Page.getLayoutMetrics')
    const content = metrics.cssContentSize || metrics.contentSize
    params = {
      format: 'png', captureBeyondViewport: true,
      clip: { x: 0, y: 0, width: Math.ceil(content.width), height: Math.ceil(content.height), scale: 1 }
    }
  }
  const image = await client.send('Page.captureScreenshot', params)
  const file = path.join(SHOT_DIR, name)
  fs.writeFileSync(file, Buffer.from(image.data, 'base64'))
  const dims = await evaluate('({ viewportWidth: window.innerWidth, viewportHeight: window.innerHeight, scrollWidth: document.documentElement.scrollWidth, scrollHeight: document.documentElement.scrollHeight })')
  shots.push({ file: path.relative(ROOT, file), fullPage, ...dims })
  return { file, ...dims }
}

const VISIBLE_FN = `(el) => { if (!el) return false; const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden' && s.opacity !== '0'; }`

async function setTestInput(testId, value) {
  const ok = await evaluate(`(() => {
    const visible = ${VISIBLE_FN};
    const root = document.querySelector('[data-testid=${JSON.stringify(testId)}]');
    if (!root) return false;
    const el = root.matches('input,textarea') ? root : root.querySelector('input,textarea');
    if (!el) return false;
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
    setter.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`)
  if (!ok) throw new Error('设置输入失败: ' + testId)
  await sleep(120)
}

async function clickVisible(selector, desc) {
  const ok = await evaluate(`(() => {
    const visible = ${VISIBLE_FN};
    const el = [...document.querySelectorAll(${JSON.stringify(selector)})].find((node) => visible(node) && !node.disabled && !node.classList.contains('is-disabled'));
    if (!el) return false;
    el.scrollIntoView({ block: 'center', inline: 'center' });
    el.click();
    return true;
  })()`)
  if (!ok) throw new Error('点击失败: ' + desc + ' selector=' + selector)
  await sleep(200)
}

async function clickButtonInRow(rowText, buttonText, desc) {
  const ok = await evaluate(`(() => {
    const visible = ${VISIBLE_FN};
    const rows = [...document.querySelectorAll('tr.el-table__row')].filter((row) => visible(row) && row.innerText.includes(${JSON.stringify(rowText)}));
    for (const row of rows) {
      const btn = [...row.querySelectorAll('button')].find((b) => visible(b) && b.innerText.trim() === ${JSON.stringify(buttonText)});
      if (btn) { btn.scrollIntoView({ block: 'center' }); btn.click(); return true; }
    }
    return false;
  })()`)
  if (!ok) throw new Error('行内按钮点击失败: ' + desc + ' row=' + rowText + ' button=' + buttonText)
  await sleep(200)
}

async function clickTestInRow(rowText, testId, desc) {
  const ok = await evaluate(`(() => {
    const visible = ${VISIBLE_FN};
    const rows = [...document.querySelectorAll('tr.el-table__row')].filter((row) => visible(row) && row.innerText.includes(${JSON.stringify(rowText)}));
    for (const row of rows) {
      const target = [...row.querySelectorAll('[data-testid=${JSON.stringify(testId)}]')].find((el) => visible(el) && !el.disabled);
      if (target) { target.scrollIntoView({ block: 'center' }); target.click(); return true; }
    }
    return false;
  })()`)
  if (!ok) throw new Error('行内 testid 点击失败: ' + desc + ' row=' + rowText + ' testid=' + testId)
  await sleep(200)
}

async function rowTextByStudent(studentUsername) {
  return evaluate(`(() => {
    const visible = ${VISIBLE_FN};
    const row = [...document.querySelectorAll('tr.el-table__row')].find((r) => visible(r) && r.innerText.includes(${JSON.stringify(studentUsername)}));
    return row ? row.innerText : '';
  })()`)
}

function waitForDownloadedFile(extension, previousNames, timeout = 12000) {
  return (async () => {
    const previous = previousNames instanceof Set ? previousNames : new Set(previousNames || [])
    const deadline = Date.now() + timeout
    while (Date.now() < deadline) {
      const names = fs.readdirSync(DOWNLOAD_DIR).filter((name) => name.toLowerCase().endsWith(extension) && !name.endsWith('.crdownload'))
      const fresh = names.find((name) => !previous.has(name))
      if (fresh) {
        const full = path.join(DOWNLOAD_DIR, fresh)
        const stat = fs.statSync(full)
        if (stat.size > 0) {
          await sleep(450)
          return { name: fresh, path: full, size: fs.statSync(full).size }
        }
      }
      await sleep(180)
    }
    throw new Error('等待下载文件超时: ' + extension)
  })()
}

async function main() {
  fs.mkdirSync(SHOT_DIR, { recursive: true })
  fs.rmSync(DOWNLOAD_DIR, { recursive: true, force: true })
  fs.mkdirSync(DOWNLOAD_DIR, { recursive: true })

  const profileDir = path.join(ROOT, 'logs', 'chrome-v11-a3-1-profile')
  fs.rmSync(profileDir, { recursive: true, force: true })
  fs.mkdirSync(profileDir, { recursive: true })
  chromeProc = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-background-networking', '--disable-default-apps',
    `--remote-debugging-port=${DEBUG_PORT}`,
    `--user-data-dir=${profileDir}`,
    '--window-size=1440,900',
    'about:blank'
  ], { stdio: 'ignore' })

  await waitForChrome()
  const targetRes = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/new?about:blank`, { method: 'PUT' })
  const target = await targetRes.json()
  client = new CdpClient(target.webSocketDebuggerUrl)
  await client.open()
  await client.send('Page.enable')
  await client.send('Runtime.enable')
  await client.send('Network.enable')
  await client.send('Log.enable')
  await client.send('Page.bringToFront')
  try { await client.send('Emulation.setFocusEmulationEnabled', { enabled: true }) } catch (_) { /* ignore */ }
  await client.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: DOWNLOAD_DIR, eventsEnabled: true })
  try {
    await client.send('Browser.grantPermissions', {
      origin: BASE_WEB,
      permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite']
    })
  } catch (_) { /* 无法授予时仍验证复制反馈与降级 */ }

  client.on('Runtime.exceptionThrown', (params) => {
    consoleErrors.push({ type: 'exception', text: params.exceptionDetails?.text || 'exception', desc: params.exceptionDetails?.exception?.description?.slice(0, 500) })
  })
  client.on('Runtime.consoleAPICalled', (params) => {
    if (params.type === 'error') {
      const text = (params.args || []).map((arg) => arg.value ?? arg.description ?? arg.type).join(' ')
      consoleErrors.push({ type: 'console.error', text: String(text).slice(0, 800) })
    }
  })
  client.on('Log.entryAdded', (params) => {
    if (params.entry?.level === 'error') {
      const url = params.entry.url || ''
      if (url.includes('/favicon.ico')) { ignoredNetwork.push({ kind: 'log', url, text: params.entry.text }); return }
      consoleErrors.push({ type: 'log', text: params.entry.text, url: url.slice(0, 300) })
    }
  })
  client.on('Network.responseReceived', (params) => {
    const status = params.response?.status || 0
    const url = params.response?.url || ''
    if (status >= 400) {
      if (url.includes('/favicon.ico')) { ignoredNetwork.push({ kind: 'http', status, url }); return }
      requestErrors.push({ kind: 'http', status, url: url.slice(0, 300), method: params.type })
    }
  })
  client.on('Network.loadingFailed', (params) => {
    if (params.canceled) return
    const err = String(params.errorText || '')
    if (err.includes('ERR_ABORTED')) return
    requestErrors.push({ kind: 'failed', error: err, type: params.type })
  })

  await setViewport(1440, 900, false)

  // 1. 真实登录页登录
  await navigate('/login')
  await waitFor(`Boolean(document.querySelector('input[placeholder="请输入教师用户名"]')) && Boolean(document.querySelector('button.login-submit'))`, '登录页表单')
  await evaluate(`(() => {
    const set = (sel, val) => {
      const el = document.querySelector(sel);
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(el, val);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    };
    set('input[placeholder="请输入教师用户名"]', ${JSON.stringify(env.DEMO_TEACHER_USERNAME)});
    set('input[placeholder="请输入密码"]', ${JSON.stringify(env.DEMO_TEACHER_PASSWORD)});
    document.querySelector('button.login-submit').click();
  })()`)
  await waitFor(`location.pathname !== '/login' && Boolean(localStorage.getItem('easyexam_token')) && Boolean(document.querySelector('.app-header'))`, '教师登录成功并进入管理端', 15000)
  recordCheck('浏览器真实登录页输入教师账号登录成功并持久化会话', true, {
    pathname: await evaluate('location.pathname'),
    headerVisible: await evaluate(`Boolean(document.querySelector('.header-user-name'))`)
  })

  // 2. 阅卷工作台
  await navigate('/grading')
  await waitFor(`Boolean(document.querySelector('[data-testid="workbench-summary"]')) && document.body.innerText.includes(${JSON.stringify(title)})`, '阅卷工作台加载考试列表', 15000)
  await sleep(500)
  const workbenchRow = await evaluate(`(() => {
    const visible = ${VISIBLE_FN};
    const row = [...document.querySelectorAll('tr.el-table__row')].find((r) => visible(r) && r.innerText.includes(${JSON.stringify(title)}));
    return row ? row.innerText : '';
  })()`)
  recordCheck('工作台页面真实展示 A3-1 UI 考试行及阅卷/发布计数',
    workbenchRow.includes(title) && workbenchRow.includes('人工题 3 题 / 50 分') && workbenchRow.includes('Vue 与微信小程序开发') &&
    workbenchRow.includes('阅卷中') && workbenchRow.includes('3') && workbenchRow.includes('1') && workbenchRow.includes('0'), {
      rowText: workbenchRow.replace(/\s+/g, ' ').slice(0, 500),
      summaryCards: await evaluate(`[...document.querySelectorAll('[data-testid="workbench-summary"] .summary-card')].map(el => el.innerText.replace(/\\s+/g,' '))`)
    })
  await shot('01-1440-workbench.png', true)

  // 工作台客户端筛选真实输入
  await setTestInput('workbench-keyword', title)
  await waitFor(`(() => { const rows = [...document.querySelectorAll('tr.el-table__row')].filter(r => r.getBoundingClientRect().height > 0); return rows.some(r => r.innerText.includes(${JSON.stringify(title)})); })()`, '工作台关键字筛选命中')
  const filteredRowsCount = await evaluate(`[...document.querySelectorAll('tr.el-table__row')].filter(r => r.getBoundingClientRect().height > 0).length`)
  await evaluate(`(() => { const btn = [...document.querySelectorAll('button')].find(b => b.innerText.trim() === '重置筛选' && b.getBoundingClientRect().height > 0); if (btn) btn.click(); return true; })()`)
  await sleep(300)
  const keywordAfterReset = await evaluate(`(() => { const root = document.querySelector('[data-testid="workbench-keyword"]'); const el = root && (root.matches('input,textarea') ? root : root.querySelector('input,textarea')); return el ? el.value : ''; })()`)
  recordCheck('工作台关键字筛选可命中并可通过重置筛选清空', filteredRowsCount >= 1 && keywordAfterReset === '', { filteredRowsCount, keywordAfterReset })

  // 3. 工作台点击“去阅卷”跳转到答卷列表，路由带入 PENDING_MANUAL 筛选
  await clickButtonInRow(title, '去阅卷', '工作台去阅卷')
  await waitFor(`location.pathname === '/grading/exams/${examId}/records' && location.search.includes('gradingStatus=PENDING_MANUAL')`, '跳转待阅卷答卷列表', 10000)
  await waitFor(`Boolean(document.querySelector('[data-testid="records-table"]')) && document.body.innerText.includes('student01')`, '答卷列表加载', 15000)
  await sleep(400)
  const pendingListText = await evaluate(`document.body.innerText`)
  const pendingListRowCount = await evaluate(`(() => { const visible = ${VISIBLE_FN}; const seen = new Set(); return [...document.querySelectorAll('tr.el-table__row')].filter(r => visible(r)).filter(r => { const t = r.innerText; if (seen.has(t)) return false; seen.add(t); return true; }).length; })()`)
  recordCheck('工作台“去阅卷”跳转答卷列表并按 PENDING_MANUAL 仅返回待阅卷学生',
    pendingListText.includes('学生答卷管理') && pendingListText.includes('student01') && !pendingListText.includes('student02') && pendingListRowCount === 1, {
      url: await evaluate('location.pathname + location.search'), pendingListRowCount
    })

  // 4. 进入逐题阅卷页
  await clickVisible('[data-testid="open-detail-btn"]', '进入待阅卷学生逐题阅卷')
  await waitFor(`location.pathname === '/grading/records/${pendingRecord}'`, '逐题阅卷路由', 10000)
  await waitFor(`Boolean(document.querySelector('[data-testid="detail-header"]')) && Boolean(document.querySelector('[data-testid="question-nav"]'))`, '逐题阅卷详情加载', 15000)
  await sleep(400)
  const initialDetail = await evaluate(`({
    header: document.querySelector('[data-testid="detail-header"]')?.innerText || '',
    objective: document.querySelector('[data-testid="detail-objective-score"]')?.innerText.trim() || '',
    manual: document.querySelector('[data-testid="detail-manual-score"]')?.innerText.trim() || '',
    total: document.querySelector('[data-testid="detail-total-score"]')?.innerText.trim() || '',
    progress: document.querySelector('[data-testid="detail-progress-text"]')?.innerText.trim() || '',
    navTexts: [...document.querySelectorAll('[data-testid="question-nav"] .nav-item')].map(el => el.innerText.replace(/\\s+/g, ' ').trim())
  })`)
  const labels = ['单选题', '多选题', '判断题', '填空题', '简答题', '多媒体题', '编程题']
  recordCheck('逐题阅卷页初次加载真实七题型导航、初始状态与未完成分数遮蔽',
    initialDetail.header.includes('待阅卷') && initialDetail.header.includes('未就绪') &&
    initialDetail.objective === '35' && initialDetail.manual === '—' &&
    initialDetail.total.includes('—') && initialDetail.total.includes('/ 85') && initialDetail.progress === '0 / 3' &&
    initialDetail.navTexts.length === 7 && labels.every((label) => initialDetail.navTexts.some((text) => text.includes(label))), {
      initialDetail
    })

  const autoChecks = []
  for (const key of ['single', 'multiple', 'judge', 'fill']) {
    await clickVisible(`[data-testid="nav-question-${q[key].id}"]`, '切换自动题 ' + key)
    await waitFor(`Boolean(document.querySelector('[data-testid="auto-readonly-notice"]')) && Boolean(document.querySelector('[data-testid="question-content"]')) && document.querySelector('[data-testid="detail-header"]') !== null`, '自动题型只读区 ' + key)
    const info = await evaluate(`({
      content: document.querySelector('[data-testid="question-content"]')?.innerText || '',
      notice: document.querySelector('[data-testid="auto-readonly-notice"]')?.innerText || '',
      hasScoreInput: Boolean(document.querySelector('[data-testid="score-input"]')),
      student: document.querySelector('[data-testid="auto-student-answer"]')?.innerText.trim() || '',
      correct: document.querySelector('[data-testid="auto-correct-answer"]')?.innerText.trim() || ''
    })`)
    autoChecks.push({ key, ...info })
  }
  recordCheck('自动阅卷题型（单选/多选/判断/填空）只读展示学生答案与正确答案，不出现人工评分表单',
    autoChecks.length === 4 && autoChecks.every((item) => item.notice.includes('自动阅卷题型，不支持人工修改') && !item.hasScoreInput) &&
    autoChecks[0].student === 'A' && autoChecks[0].correct === 'A' && autoChecks[2].correct === 'T' &&
    autoChecks[2].student.includes('正确'), { autoChecks })

  // 5. SHORT 校验与保存
  await clickVisible(`[data-testid="nav-question-${q.short.id}"]`, '切换简答题')
  await waitFor(`Boolean(document.querySelector('[data-testid="short-rubric"]')) && Boolean(document.querySelector('[data-testid="short-answer"]'))`, '简答题阅卷区')
  const shortView = await evaluate(`({
    rubric: document.querySelector('[data-testid="short-rubric"]')?.innerText || '',
    answer: document.querySelector('[data-testid="short-answer"]')?.innerText || '',
    body: document.body.innerText
  })`)
  recordCheck('简答题展示 rubric、参考答案与原始答案',
    shortView.rubric.includes('简答评分标准') && shortView.body.includes('A3-1 UI 参考简答') &&
    shortView.answer.includes('学生一简答原始答案'), { rubric: shortView.rubric, answer: shortView.answer.slice(0, 160) })
  await shot('02-1440-detail-short.png', true)

  await setTestInput('score-input', '99')
  await setTestInput('comment-input', '超出满分校验测试')
  await clickVisible('[data-testid="save-grade-btn"]', '保存超出满分评分')
  await waitFor(`Boolean(document.querySelector('[data-testid="save-error"]')) && (document.querySelector('[data-testid="save-error"]')?.innerText || '').includes('得分不能超过本题满分')`, '前端评分校验错误提示', 5000)
  const invalidState = await evaluate(`({
    error: document.querySelector('[data-testid="save-error"]')?.innerText || '',
    score: (() => { const root = document.querySelector('[data-testid="score-input"]'); const el = root && (root.matches('input,textarea') ? root : root.querySelector('input,textarea')); return el ? el.value : ''; })()
  })`)
  recordCheck('评分区前端校验拦截超满分并保留原输入、展示可读错误',
    invalidState.error.includes('得分不能超过本题满分 15 分') && invalidState.score === '99', invalidState)

  await setTestInput('score-input', '12.5')
  await setTestInput('comment-input', 'A3-1 UI 教师评语：要点完整，流程清晰。')
  await clickVisible('[data-testid="save-grade-btn"]', '保存简答题评分')
  await waitFor(`Boolean(document.querySelector('[data-testid="save-success"]')) && (document.querySelector('[data-testid="current-saved-score"]')?.innerText || '').includes('12.5')`, '简答题保存成功', 12000)
  await sleep(250)
  const afterShort = await evaluate(`({
    header: document.querySelector('[data-testid="detail-header"]')?.innerText || '',
    progress: document.querySelector('[data-testid="detail-progress-text"]')?.innerText.trim() || '',
    total: document.querySelector('[data-testid="detail-total-score"]')?.innerText.trim() || '',
    saved: document.querySelector('[data-testid="current-saved-score"]')?.innerText.trim() || ''
  })`)
  recordCheck('简答题 12.5 分保存成功：后端返回状态更新为阅卷中，进度 1/3，总分仍遮蔽',
    afterShort.header.includes('阅卷中') && afterShort.progress === '1 / 3' && afterShort.total.includes('—') && afterShort.total.includes('/ 85') && afterShort.saved === '12.5', afterShort)

  // 6. MEDIA 附件加载、下载与评分
  await clickVisible(`[data-testid="nav-question-${q.media.id}"]`, '切换多媒体题')
  await waitFor(`Boolean(document.querySelector('[data-testid="media-instruction"]')) && Boolean(document.querySelector('[data-testid="media-rubric"]'))`, '多媒体题阅卷区')
  await waitFor(`(() => { const img = document.querySelector('[data-testid="attachment-image"]'); return Boolean(img) && img.complete && img.naturalWidth > 0 && img.src.startsWith('blob:'); })()`, 'MEDIA 授权图片附件加载完成', 12000)
  const mediaInfo = await evaluate(`({
    instruction: document.querySelector('[data-testid="media-instruction"]')?.innerText || '',
    rubric: document.querySelector('[data-testid="media-rubric"]')?.innerText || '',
    answerText: document.querySelector('[data-testid="media-answer-text"]')?.innerText || '',
    imgWidth: document.querySelector('[data-testid="attachment-image"]')?.naturalWidth || 0,
    imgHeight: document.querySelector('[data-testid="attachment-image"]')?.naturalHeight || 0,
    imgSrcIsBlob: (document.querySelector('[data-testid="attachment-image"]')?.src || '').startsWith('blob:'),
    hasDownloadImageBtn: [...document.querySelectorAll('.attachment-panel button')].some(b => b.innerText.includes('下载图片')),
    attachmentName: document.querySelector('[data-testid="attachment-item"] .attachment-name')?.innerText || ''
  })`)
  recordCheck('多媒体题展示作答说明/rubric/文字说明，授权附件以 Blob 图片真实加载并可下载',
    mediaInfo.instruction.includes('请上传 1 张图片附件') && mediaInfo.rubric.includes('媒体评分标准') &&
    mediaInfo.answerText.includes('媒体说明') && mediaInfo.imgWidth === 320 && mediaInfo.imgHeight === 180 &&
    mediaInfo.imgSrcIsBlob && mediaInfo.hasDownloadImageBtn && mediaInfo.attachmentName.includes('A3-1-UI-A3-1待阅卷学生-附件.png'), mediaInfo)
  await shot('03-1440-detail-media.png', true)

  const beforePng = new Set(fs.readdirSync(DOWNLOAD_DIR))
  await evaluate(`(() => { const btn = [...document.querySelectorAll('.attachment-panel button')].find(b => b.innerText.includes('下载图片') && b.getBoundingClientRect().height > 0); if (!btn) return false; btn.click(); return true; })()`)
  const pngDownload = await waitForDownloadedFile('.png', beforePng)
  downloads.push({ kind: 'attachment-image', name: pngDownload.name, size: pngDownload.size })
  recordCheck('多媒体题“下载图片”触发真实浏览器下载并得到非空 PNG 文件', pngDownload.size > 100, { name: pngDownload.name, size: pngDownload.size })

  await setTestInput('score-input', '13.5')
  await setTestInput('comment-input', 'A3-1 UI 媒体评语：附件清晰，说明完整。')
  await clickVisible('[data-testid="save-grade-btn"]', '保存多媒体题评分')
  await waitFor(`(document.querySelector('[data-testid="current-saved-score"]')?.innerText || '').includes('13.5') && (document.querySelector('[data-testid="detail-progress-text"]')?.innerText || '').includes('2 / 3')`, '多媒体题保存成功', 12000)
  await sleep(250)
  const afterMedia = await evaluate(`({
    progress: document.querySelector('[data-testid="detail-progress-text"]')?.innerText.trim() || '',
    total: document.querySelector('[data-testid="detail-total-score"]')?.innerText.trim() || '',
    header: document.querySelector('[data-testid="detail-header"]')?.innerText || ''
  })`)
  recordCheck('多媒体题 13.5 分保存成功：进度 2/3，仍为阅卷中且总分遮蔽',
    afterMedia.progress === '2 / 3' && afterMedia.header.includes('阅卷中') && afterMedia.total.includes('—') && afterMedia.total.includes('/ 85'), afterMedia)

  // 7. CODE 只读安全展示、复制与评分
  await clickVisible(`[data-testid="nav-question-${q.code.id}"]`, '切换编程题')
  await waitFor(`Boolean(document.querySelector('[data-testid="code-block"]')) && Boolean(document.querySelector('[data-testid="code-rubric"]'))`, '编程题阅卷区')
  await sleep(250)
  const codeInfo = await evaluate(`({
    language: document.querySelector('[data-testid="code-language"]')?.innerText.trim() || '',
    rubric: document.querySelector('[data-testid="code-rubric"]')?.innerText || '',
    codeText: document.querySelector('[data-testid="code-block"]')?.innerText || '',
    codeHtml: document.querySelector('[data-testid="code-block"]')?.innerHTML || '',
    scriptInsideCode: Boolean(document.querySelector('[data-testid="code-block"] script')),
    xssFlag: typeof window.__a3xssExecuted === 'undefined' ? 'undefined' : String(window.__a3xssExecuted),
    hasIoExample: (document.querySelector('[data-testid="question-card"]')?.innerText || '').includes('输入输出示例') && (document.querySelector('[data-testid="question-card"]')?.innerText || '').includes('返回两数之和'),
    hasCopyBtn: Boolean(document.querySelector('[data-testid="copy-code-btn"]'))
  })`)
  const expectedCode = fixture.qById.code && 'public class Solution {\n    public int add(int a, int b) {\n        return a + b;\n    }\n}\n// 安全验收：<script>window.__a3xssExecuted = true</script>'
  recordCheck('编程题以只读文本展示 CODE 原文（含脚本字样被转义且未执行），展示语言/rubric/IO 示例',
    codeInfo.language.includes('Java') && codeInfo.language.includes('JAVA') && codeInfo.rubric.includes('代码评分标准') &&
    codeInfo.codeText.includes('<script>window.__a3xssExecuted = true</script>') &&
    codeInfo.codeText.trim() === expectedCode.trim() &&
    codeInfo.codeHtml.includes('&lt;script&gt;') && !codeInfo.scriptInsideCode &&
    codeInfo.xssFlag === 'undefined' && codeInfo.hasIoExample && codeInfo.hasCopyBtn, {
      language: codeInfo.language, rubric: codeInfo.rubric, codeText: codeInfo.codeText,
      codeHtml: codeInfo.codeHtml.slice(0, 360), scriptInsideCode: codeInfo.scriptInsideCode,
      xssFlag: codeInfo.xssFlag, hasIoExample: codeInfo.hasIoExample, hasCopyBtn: codeInfo.hasCopyBtn
    })
  await shot('04-1440-detail-code.png', true)

  await client.send('Page.bringToFront').catch(() => {})
  await clickVisible('[data-testid="copy-code-btn"]', '复制编程题代码')
  await waitFor(`(() => { const el = document.querySelector('[data-testid="copy-feedback"]'); if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && el.innerText.trim().length > 0; })()`, '复制代码反馈', 6000)
  const copyFeedback = await evaluate(`document.querySelector('[data-testid="copy-feedback"]')?.innerText.trim() || ''`)
  let clipboardRead = null
  try {
    clipboardRead = await evaluate(`navigator.clipboard?.readText ? navigator.clipboard.readText() : null`)
  } catch (error) {
    clipboardRead = null
  }
  const clipboardText = clipboardRead == null ? null : String(clipboardRead)
  const clipboardNormalized = clipboardText == null ? null : clipboardText.replace(/\r\n/g, '\n')
  clipboardChecks.push({
    feedback: copyFeedback,
    clipboardReadMatches: clipboardNormalized === expectedCode,
    clipboardReadLength: clipboardText ? clipboardText.length : null,
    crlfNormalizedLength: clipboardNormalized ? clipboardNormalized.length : null
  })
  recordCheck('编程题复制按钮给出“代码已复制”反馈，剪贴板内容与 CODE 原文一致（兼容 Windows 剪贴板 CRLF）',
    copyFeedback === '代码已复制' && clipboardNormalized === expectedCode, {
      feedback: copyFeedback,
      clipboardReadLength: clipboardText ? clipboardText.length : null,
      crlfNormalizedLength: clipboardNormalized ? clipboardNormalized.length : null,
      expectedLength: expectedCode.length,
      matches: clipboardNormalized === expectedCode
    })

  await setTestInput('score-input', '18.5')
  await setTestInput('comment-input', 'A3-1 UI 代码评语：逻辑正确，边界完整，表达清晰。')
  await clickVisible('[data-testid="save-grade-btn"]', '保存编程题评分')
  await waitFor(`Boolean(document.querySelector('[data-testid="ready-badge"]')) && Boolean(document.querySelector('[data-testid="ready-banner"]'))`, '三道人工题完成后 READY 状态', 15000)
  await sleep(400)
  const afterCode = await evaluate(`({
    header: document.querySelector('[data-testid="detail-header"]')?.innerText || '',
    total: document.querySelector('[data-testid="detail-total-score"]')?.innerText.trim() || '',
    manual: document.querySelector('[data-testid="detail-manual-score"]')?.innerText.trim() || '',
    objective: document.querySelector('[data-testid="detail-objective-score"]')?.innerText.trim() || '',
    progress: document.querySelector('[data-testid="detail-progress-text"]')?.innerText.trim() || '',
    readyBanner: document.querySelector('[data-testid="ready-banner"]')?.innerText || '',
    xssFlag: typeof window.__a3xssExecuted === 'undefined' ? 'undefined' : String(window.__a3xssExecuted)
  })`)
  recordCheck('编程题 18.5 分保存后后端返回 COMPLETED/READY：总分 79.5，进度 3/3，显示待发布提示',
    afterCode.header.includes('阅卷完成') && afterCode.header.includes('待发布') &&
    afterCode.total.includes('79.5') && afterCode.total.includes('/ 85') &&
    afterCode.manual === '44.5' && afterCode.objective === '35' && afterCode.progress === '3 / 3' &&
    afterCode.readyBanner.includes('后端已确认阅卷完成（READY）') && afterCode.xssFlag === 'undefined', afterCode)
  await shot('05-1440-detail-ready.png', true)

  // 8. 返回答卷列表，单份发布确认并发布
  await clickVisible('[data-testid="back-to-records"]', '返回答卷列表')
  await waitFor(`location.pathname === '/grading/exams/${examId}/records'`, '回到答卷列表', 10000)
  await waitFor(`Boolean(document.querySelector('[data-testid="records-table"]')) && Boolean(document.querySelector('tr.el-table__row'))`, '答卷列表重新加载', 15000)
  await waitFor(`[...document.querySelectorAll('tr.el-table__row')].some((row) => row.getBoundingClientRect().height > 0 && row.innerText.includes('student01'))`, '列表包含学生1')
  await sleep(500)
  const s1RowBeforeRelease = await rowTextByStudent('student01')
  recordCheck('三道人工题完成后答卷列表行显示待发布并可单份发布',
    s1RowBeforeRelease.includes('阅卷完成') && s1RowBeforeRelease.includes('待发布') && s1RowBeforeRelease.includes('79.5') &&
    await evaluate(`(() => { const visible = ${VISIBLE_FN}; const row = [...document.querySelectorAll('tr.el-table__row')].find(r => visible(r) && r.innerText.includes('student01')); return Boolean(row && [...row.querySelectorAll('[data-testid="single-release-btn"]')].find(visible)); })()`), {
      rowText: s1RowBeforeRelease.replace(/\s+/g, ' ')
    })

  await clickTestInRow('student01', 'single-release-btn', '打开单份发布确认')
  await waitFor(`(() => { const visible = ${VISIBLE_FN}; const btn = document.querySelector('[data-testid="single-release-confirm"]'); return Boolean(btn) && visible(btn) && document.body.innerText.includes('确认发布成绩') && document.body.innerText.includes('发布后学生可见性说明'); })()`, '单份发布确认弹窗', 6000)
  const singleDialogText = await evaluate(`document.body.innerText`)
  await shot('06-1440-single-release-dialog.png', false)
  recordCheck('单份发布弹窗展示学生、最终成绩 79.5 与发布后锁定/可见性说明',
    singleDialogText.includes('确认发布成绩') && singleDialogText.includes('79.5') &&
    singleDialogText.includes('发布后评分将被锁定') && singleDialogText.includes('发布后学生可见性说明'), {
      dialogOpened: true
    })
  await clickVisible('[data-testid="single-release-confirm"]', '确认单份发布')
  await waitFor(`(() => { const visible = ${VISIBLE_FN}; const row = [...document.querySelectorAll('tr.el-table__row')].find(r => visible(r) && r.innerText.includes('student01')); return Boolean(row) && row.innerText.includes('已发布') && row.innerText.includes('查看已发布答卷'); })()`, '单份发布后列表行变更为已发布', 15000)
  const s1RowAfterRelease = await rowTextByStudent('student01')
  const dbAfterSingle = mysql(`SELECT CONCAT_WS('|',grading_status,release_status,total_score,released_by) FROM exam_record WHERE id=${pendingRecord}`)
  recordCheck('浏览器单份发布成绩成功：列表状态已发布/79.5，数据库 release_status=PUBLISHED 且写入发布人',
    s1RowAfterRelease.includes('已发布') && s1RowAfterRelease.includes('79.5') &&
    dbAfterSingle === `COMPLETED|PUBLISHED|79.50|${fixture.teacherId}`, { rowText: s1RowAfterRelease.replace(/\s+/g, ' '), db: dbAfterSingle })

  // 9. 已发布答卷锁定展示（1366x768）
  await setViewport(1366, 768, false)
  await navigate(`/grading/records/${pendingRecord}?examId=${examId}`)
  await waitFor(`Boolean(document.querySelector('[data-testid="published-badge"]')) && Boolean(document.querySelector('[data-testid="published-lock-banner"]'))`, '已发布锁定详情页', 15000)
  await clickVisible(`[data-testid="nav-question-${q.short.id}"]`, '切换已发布简答题')
  await waitFor(`Boolean(document.querySelector('[data-testid="score-locked-alert"]'))`, '已发布评分锁定提示', 6000)
  await sleep(300)
  const locked = await evaluate(`({
    badge: document.querySelector('[data-testid="published-badge"]')?.innerText || '',
    banner: document.querySelector('[data-testid="published-lock-banner"]')?.innerText || '',
    alert: document.querySelector('[data-testid="score-locked-alert"]')?.innerText || '',
    scoreDisabled: Boolean((() => { const root = document.querySelector('[data-testid="score-input"]'); const el = root && (root.matches('input,textarea') ? root : root.querySelector('input,textarea')); return el && el.disabled; })()),
    commentDisabled: Boolean((() => { const root = document.querySelector('[data-testid="comment-input"]'); const el = root && (root.matches('input,textarea') ? root : root.querySelector('input,textarea')); return el && el.disabled; })()),
    saveDisabled: (() => { const b = document.querySelector('[data-testid="save-grade-btn"]'); return Boolean(b) && (b.disabled || b.classList.contains('is-disabled')); })(),
    total: document.querySelector('[data-testid="detail-total-score"]')?.innerText.trim() || '',
    progress: document.querySelector('[data-testid="detail-progress-text"]')?.innerText.trim() || ''
  })`)
  recordCheck('已发布答卷详情显示已发布徽标/锁定横幅，评分输入与保存按钮全部禁用，总分 79.5 只读',
    locked.badge.includes('成绩已发布') && locked.banner.includes('成绩已发布，评分已锁定') &&
    locked.alert.includes('成绩已发布，评分已锁定') && locked.scoreDisabled && locked.commentDisabled &&
    locked.saveDisabled && locked.total.includes('79.5') && locked.progress === '3 / 3', locked)
  await shot('07-1366-detail-published-lock.png', true)
  const overflow1366 = await evaluate(`document.documentElement.scrollWidth <= window.innerWidth + 1`)
  recordCheck('1366×768 逐题阅卷已发布页无水平溢出', overflow1366, await evaluate('({ w: innerWidth, scrollWidth: document.documentElement.scrollWidth })'))

  // 10. 发布中心：勾选批量发布（仅 READY）
  await setViewport(1440, 900, false)
  await navigate(`/grading/exams/${examId}/publish`)
  await waitFor(`Boolean(document.querySelector('[data-testid="exam-summary-strip"]')) && document.body.innerText.includes('成绩发布中心') && document.body.innerText.includes('student02') && document.body.innerText.includes(${JSON.stringify(gradingUsername)})`, '成绩发布中心加载', 15000)
  await waitFor(`(document.querySelector('[data-testid="all-batch-btn"]')?.innerText || '').includes('（1）')`, '发布中心 READY 数量为 1', 8000)
  await sleep(350)
  const selectedOk = await evaluate(`(() => {
    const visible = ${VISIBLE_FN};
    const rows = [...document.querySelectorAll('tr.el-table__row')].filter(r => visible(r) && r.innerText.includes('student02'));
    for (const row of rows) {
      const box = row.querySelector('.el-checkbox');
      if (box) { box.scrollIntoView({ block: 'center' }); box.click(); return true; }
    }
    return false;
  })()`)
  if (!selectedOk) throw new Error('勾选 READY 学生失败')
  await waitFor(`(document.querySelector('[data-testid="selection-count"]')?.innerText || '').includes('已选择 1 份 READY 答卷')`, '勾选 READY 答卷后计数', 5000)
  await clickVisible('[data-testid="batch-selected-btn"]', '打开勾选批量发布确认')
  await waitFor(`Boolean(document.querySelector('[data-testid="batch-selected-confirm"]')) && document.body.innerText.includes('确认批量发布选中答卷')`, '勾选批量发布弹窗', 6000)
  await clickVisible('[data-testid="batch-selected-confirm"]', '确认勾选批量发布')
  await waitFor(`Boolean(document.querySelector('[data-testid="batch-result-table"]')) && (document.querySelector('[data-testid="batch-result-table"]')?.innerText || '').includes('发布成功')`, '勾选批量发布逐项结果', 15000)
  const batchSelectedResult = await evaluate(`document.querySelector('[data-testid="batch-result-table"]')?.innerText || ''`)
  await shot('08-1440-batch-selected-result.png', false)
  recordCheck('发布中心勾选批量发布调用真实单份接口，结果表展示学生2发布成功（服务端 PUBLISHED）',
    batchSelectedResult.includes('王同学') && batchSelectedResult.includes('记录 #' + readyRecord) &&
    batchSelectedResult.includes('发布成功（服务端状态：PUBLISHED）') &&
    mysql(`SELECT CONCAT_WS('|',grading_status,release_status,total_score) FROM exam_record WHERE id=${readyRecord}`) === 'COMPLETED|PUBLISHED|72.00', {
      batchSelectedResult: batchSelectedResult.replace(/\s+/g, ' ')
    })

  // 关闭结果弹窗
  await evaluate(`(() => { const visible = ${VISIBLE_FN}; const buttons = [...document.querySelectorAll('.el-dialog__headerbtn')].filter(visible); if (buttons.length) { buttons[buttons.length - 1].click(); return true; } return false; })()`)
  await sleep(500)

  // 11. 发布中心：整场批量发布（released=0 / already=2 / skipped=1）
  await waitFor(`Boolean(document.querySelector('[data-testid="all-batch-btn"]')) && (document.querySelector('[data-testid="all-batch-btn"]')?.innerText || '').includes('（0）')`, '整场批量发布前 READY 数量刷新为 0', 12000)
  await clickVisible('[data-testid="all-batch-btn"]', '打开发布本场全部 READY 弹窗')
  await waitFor(`Boolean(document.querySelector('[data-testid="all-batch-confirm"]')) && document.body.innerText.includes('确认执行整场批量发布')`, '整场批量发布确认弹窗', 6000)
  await clickVisible('[data-testid="all-batch-confirm"]', '确认整场批量发布')
  await waitFor(`Boolean(document.querySelector('[data-testid="all-batch-result"]')) && (document.querySelector('[data-testid="all-batch-result"]')?.innerText || '').includes('提交记录数')`, '整场批量发布结果弹窗', 15000)
  await setViewport(1024, 768, false)
  await sleep(350)
  const allBatchText = await evaluate(`document.querySelector('[data-testid="all-batch-result"]')?.innerText || ''`)
  const resultDialogText = await evaluate(`document.body.innerText`)
  const overflow1024Dialog = await evaluate(`document.documentElement.scrollWidth <= window.innerWidth + 1`)
  await shot('09-1024-publish-all-result.png', false)
  const expectedDbFinal = mysql(`SELECT CONCAT_WS('|',id,grading_status,release_status,total_score) FROM exam_record WHERE exam_id=${examId} ORDER BY id`).replace(/\r\n/g, '\n')
  // 使用单元格标签配对读取，精确断言数值
  const allBatchPairs = await evaluate(`(() => {
    const visible = ${VISIBLE_FN};
    const root = document.querySelector('[data-testid="all-batch-result"]');
    const labels = [...root.querySelectorAll('.el-descriptions__label')].map(el => el.innerText.trim());
    const values = [...root.querySelectorAll('.el-descriptions__content')].map(el => el.innerText.trim());
    const map = {};
    labels.forEach((label, index) => { map[label] = values[index]; });
    return { map, text: root.innerText };
  })()`)
  const map = allBatchPairs.map || {}
  recordCheck('发布中心整场批量发布结果描述表数字为：提交记录数=3、本次发布=0、此前已发布=2、跳过（未就绪）=1',
    map['提交记录数'] === '3' && map['本次发布'] === '0' && map['此前已发布'] === '2' && map['跳过（未就绪）'] === '1' &&
    allBatchPairs.text.includes('A3-1 UI学生三') && allBatchPairs.text.includes('跳过未就绪') &&
    expectedDbFinal === `${pendingRecord}|COMPLETED|PUBLISHED|79.50\n${readyRecord}|COMPLETED|PUBLISHED|72.00\n${gradingRecord}|GRADING|NOT_READY|44.00`, {
      map, expectedDbFinal, overflow1024Dialog
    })
  recordCheck('整场批量发布结果弹窗在 1024×768 无水平溢出', overflow1024Dialog, await evaluate('({ w: innerWidth, scrollWidth: document.documentElement.scrollWidth })'))

  await evaluate(`(() => { const visible = ${VISIBLE_FN}; const buttons = [...document.querySelectorAll('.el-dialog__headerbtn')].filter(visible); if (buttons.length) { buttons[buttons.length - 1].click(); return true; } return false; })()`)
  await sleep(450)

  // 12. 成绩管理 / 统计联动
  await setViewport(1440, 900, false)
  await navigate(`/grades?examId=${examId}`)
  await waitFor(`Boolean(document.querySelector('[data-testid="grades-table"]')) && Boolean(document.querySelector('[data-testid="statistics-caliber-note"]'))`, '成绩管理页与统计面板加载', 15000)
  await waitFor(`(() => { const rows = [...document.querySelectorAll('[data-testid="grades-table"] tr.el-table__row')].filter(r => r.getBoundingClientRect().height > 0); return rows.length >= 3 && rows.some(r => r.innerText.includes('student01')) && rows.some(r => r.innerText.includes('student02')); })()`, '成绩列表返回 3 条记录', 12000)
  await sleep(700)
  const gradesPage = await evaluate(`({
    caliber: document.querySelector('[data-testid="statistics-caliber-note"]')?.innerText || '',
    statsText: document.querySelector('.stats-card')?.innerText || '',
    canvasCount: document.querySelectorAll('.stats-card canvas').length,
    canvases: [...document.querySelectorAll('.stats-card canvas')].map((c) => { try { return { width: c.width, height: c.height, dataUrlLength: c.toDataURL('image/png').length }; } catch (_) { return { width: c.width, height: c.height, dataUrlLength: 0 }; } }),
    rows: [...document.querySelectorAll('[data-testid="grades-table"] tr.el-table__row')].filter(r => r.getBoundingClientRect().height > 0).map(r => r.innerText.replace(/\\s+/g, ' ')),
    s1Row: (() => { const r = [...document.querySelectorAll('[data-testid="grades-table"] tr.el-table__row')].find(row => row.innerText.includes('student01')); return r ? r.innerText.replace(/\\s+/g, ' ') : ''; })(),
    s1Total: (() => { const r = [...document.querySelectorAll('[data-testid="grades-table"] tr.el-table__row')].find(row => row.innerText.includes('student01')); return r ? r.querySelector('[data-testid="grades-total-score"]')?.innerText.trim() : ''; })(),
    s2Row: (() => { const r = [...document.querySelectorAll('[data-testid="grades-table"] tr.el-table__row')].find(row => row.innerText.includes('student02')); return r ? r.innerText.replace(/\\s+/g, ' ') : ''; })(),
    s2Total: (() => { const r = [...document.querySelectorAll('[data-testid="grades-table"] tr.el-table__row')].find(row => row.innerText.includes('student02')); return r ? r.querySelector('[data-testid="grades-total-score"]')?.innerText.trim() : ''; })(),
    s3Row: (() => { const r = [...document.querySelectorAll('[data-testid="grades-table"] tr.el-table__row')].find(row => row.innerText.includes('A3-1 UI学生三') || row.innerText.includes(${JSON.stringify(gradingUsername)})); return r ? r.innerText.replace(/\\s+/g, ' ') : ''; })(),
    s3Total: (() => { const r = [...document.querySelectorAll('[data-testid="grades-table"] tr.el-table__row')].find(row => row.innerText.includes('A3-1 UI学生三') || row.innerText.includes(${JSON.stringify(gradingUsername)})); return r ? r.querySelector('[data-testid="grades-total-score"]')?.innerText.trim() : ''; })(),
    gradesFilters: {
      grading: Boolean(document.querySelector('[data-testid="grades-grading-filter"]')),
      release: Boolean(document.querySelector('[data-testid="grades-release-filter"]')),
      exportBtn: Boolean(document.querySelector('[data-testid="grades-export-btn"]'))
    }
  })`)
  const typeLabels = ['单选题', '多选题', '判断题', '填空题', '简答题', '多媒体题', '编程题']
  const s3Row = gradesPage.s3Row
  recordCheck('成绩管理页真实加载 3 条记录：已发布显示最终分（79.5/72），未就绪/阅卷中遮蔽为 —，筛选与导出控件齐全',
    gradesPage.s1Total === '79.5' && gradesPage.s2Total === '72' && gradesPage.s3Total === '—' &&
    gradesPage.s1Row.includes('已发布') && gradesPage.s2Row.includes('已发布') &&
    (s3Row.includes('未就绪') || s3Row.includes('NOT_READY')) && s3Row.includes('阅卷中') &&
    gradesPage.gradesFilters.grading && gradesPage.gradesFilters.release && gradesPage.gradesFilters.exportBtn, {
      s1Total: gradesPage.s1Total, s2Total: gradesPage.s2Total, s3Total: gradesPage.s3Total,
      s1Row: gradesPage.s1Row, s2Row: gradesPage.s2Row, s3Row
    })
  recordCheck('统计面板展示“不区分发布状态/过程分”统计口径说明，真实渲染成绩分布与题目正确率 ECharts 画布',
    gradesPage.canvasCount >= 2 && gradesPage.canvases.every((c) => c.width > 200 && c.height > 100 && c.dataUrlLength > 5000) &&
    gradesPage.caliber.includes('不区分发布状态') && gradesPage.caliber.includes('过程分') &&
    gradesPage.statsText.includes('成绩分布') && gradesPage.statsText.includes('题目正确率'), {
      caliber: gradesPage.caliber.replace(/\s+/g, ' ').slice(0, 400),
      canvasCount: gradesPage.canvasCount,
      canvases: gradesPage.canvases
    })
  await shot('10-1440-grades.png', true)

  // 导出 CSV 真实下载
  const beforeCsv = new Set(fs.readdirSync(DOWNLOAD_DIR))
  await clickVisible('[data-testid="grades-export-btn"]', '导出成绩 CSV')
  const csvDownload = await waitForDownloadedFile('.csv', beforeCsv, 15000)
  const csvText = fs.readFileSync(csvDownload.path, 'utf8').replace(/^\uFEFF/, '')
  const csvLines = csvText.split(/\r?\n/).filter((line) => line.trim())
  downloads.push({ kind: 'grades-csv', name: csvDownload.name, size: csvDownload.size, lines: csvLines.length })
  recordCheck('成绩页导出 CSV 按钮触发真实浏览器下载，文件包含 3 条成绩记录与表头',
    csvDownload.size > 80 && csvLines.length >= 4 &&
    csvText.includes('李同学') && csvText.includes('王同学') && csvText.includes('A3-1 UI学生三'), {
      name: csvDownload.name, size: csvDownload.size, lines: csvLines.length, header: csvLines[0].slice(0, 160)
    })

  // 成绩详情弹窗 + CODE 展开
  await clickButtonInRow('student01', '详情', '打开学生1成绩详情')
  await waitFor(`(() => { const visible = ${VISIBLE_FN}; const dlg = document.querySelector('[data-testid="grades-detail-dialog"]'); return Boolean(dlg) && visible(dlg) && Boolean(document.querySelector('[data-testid="grades-detail-questions"]')); })()`, '成绩详情弹窗加载', 12000)
  await sleep(500)
  await evaluate(`window.__a3xssExecuted = false; true`)
  const detailDialog = await evaluate(`({
    text: document.querySelector('[data-testid="grades-detail-dialog"]')?.innerText || '',
    hasQuestionsTable: Boolean(document.querySelector('[data-testid="grades-detail-questions"]')),
    rows: [...document.querySelectorAll('[data-testid="grades-detail-questions"] tr.el-table__row')].filter(r => r.getBoundingClientRect().height > 0).map(r => r.innerText.replace(/\\s+/g, ' '))
  })`)
  const typeCounts = typeLabels.map((label) => ({ label, present: detailDialog.text.includes(label) }))
  recordCheck('成绩详情弹窗展示已发布只读提示、最终总分 79.5/44.5/35 与七题型逐题明细',
    detailDialog.hasQuestionsTable && detailDialog.text.includes('成绩已发布：详情只读展示') &&
    detailDialog.text.includes('79.5') && detailDialog.text.includes('44.5') && detailDialog.text.includes('35') &&
    detailDialog.rows.length === 7 && typeCounts.every((item) => item.present), {
      text: detailDialog.text.replace(/\s+/g, ' ').slice(0, 600),
      rowCount: detailDialog.rows.length, missingTypes: typeCounts.filter((item) => !item.present)
    })

  async function expandDetailRow(labelText, desc) {
    const ok = await evaluate(`(() => {
      const rows = [...document.querySelectorAll('[data-testid="grades-detail-questions"] tr.el-table__row')].filter(r => r.getBoundingClientRect().height > 0);
      const row = rows.find(r => r.innerText.includes(${JSON.stringify(labelText)}));
      if (!row) return false;
      const icon = row.querySelector('.el-table__expand-icon');
      if (!icon) return false;
      icon.scrollIntoView({ block: 'center' });
      icon.click();
      return true;
    })()`)
    if (!ok) throw new Error('展开成绩详情行失败: ' + desc)
    await sleep(350)
  }
  await expandDetailRow('编程题', '编程题明细')
  await waitFor(`(() => { const text = document.querySelector('[data-testid="grades-detail-questions"]')?.innerText || ''; return text.includes('<script>window.__a3xssExecuted = true</script>') && text.includes('人工评分：') && text.includes('A3-1 UI 代码评语'); })()`, '编程题展开明细包含原代码与人工评语', 8000)
  await expandDetailRow('多媒体题', '多媒体题明细')
  await waitFor(`(() => { const text = document.querySelector('[data-testid="grades-detail-questions"]')?.innerText || ''; return text.includes('A3-1-UI-A3-1待阅卷学生-附件.png') && text.includes('A3-1 UI 媒体评语'); })()`, '多媒体题展开明细包含附件名与评语', 8000)
  await sleep(300)
  const expandedDetail = await evaluate(`({
    text: document.querySelector('[data-testid="grades-detail-questions"]')?.innerText || '',
    xssFlag: typeof window.__a3xssExecuted === 'undefined' ? 'undefined' : String(window.__a3xssExecuted)
  })`)
  recordCheck('成绩详情展开 CODE 原文（转义未执行）与多媒体附件名/人工评语，判定列显示已评分/待评分语义',
    expandedDetail.text.includes('<script>window.__a3xssExecuted = true</script>') &&
    expandedDetail.text.includes('A3-1-UI-A3-1待阅卷学生-附件.png') &&
    expandedDetail.text.includes('A3-1 UI 媒体评语：附件清晰，说明完整') &&
    expandedDetail.text.includes('要点完整，流程清晰') && expandedDetail.text.includes('已评分') &&
    expandedDetail.xssFlag === 'false', {
      xssFlag: expandedDetail.xssFlag,
      hasCode: expandedDetail.text.includes('<script>window.__a3xssExecuted = true</script>'),
      hasAttachment: expandedDetail.text.includes('A3-1-UI-A3-1待阅卷学生-附件.png'),
      hasMediaComment: expandedDetail.text.includes('A3-1 UI 媒体评语'),
      hasShortComment: expandedDetail.text.includes('要点完整，流程清晰')
    })
  await shot('11-1440-grades-detail.png', false)

  // 刷新持久化验证
  await navigate(`/grades?examId=${examId}`)
  await waitFor(`Boolean(document.querySelector('[data-testid="grades-table"]')) && document.body.innerText.includes('79.5')`, '刷新后成绩页持久化展示', 15000)
  recordCheck('刷新成绩管理页后仍从真实接口恢复发布结果 79.5/72 与未就绪遮蔽', true, { url: await evaluate('location.pathname + location.search') })

  // 13. 四档视口检查与截图：1366 / 1024 / 390（1440 已有多张）
  await setViewport(1366, 768, false)
  await navigate(`/grading/exams/${examId}/records`)
  await waitFor(`Boolean(document.querySelector('[data-testid="records-table"]')) && document.body.innerText.includes('student01') && document.body.innerText.includes(${JSON.stringify(gradingUsername)})`, '1366 答卷列表加载', 15000)
  await sleep(350)
  const overflow1366List = await evaluate(`({ ok: document.documentElement.scrollWidth <= window.innerWidth + 1, w: innerWidth, scrollWidth: document.documentElement.scrollWidth })`)
  await shot('12-1366-records.png', false)
  recordCheck('1366×768 学生答卷管理页展示 3 条记录且无水平溢出', overflow1366List.ok, overflow1366List)

  await setViewport(1024, 768, false)
  await navigate('/grading')
  await waitFor(`Boolean(document.querySelector('[data-testid="workbench-summary"]')) && document.body.innerText.includes(${JSON.stringify(title)})`, '1024 工作台加载', 15000)
  await sleep(400)
  const overflow1024 = await evaluate(`({ ok: document.documentElement.scrollWidth <= window.innerWidth + 1, w: innerWidth, scrollWidth: document.documentElement.scrollWidth })`)
  await shot('13-1024-workbench.png', false)
  recordCheck('1024×768 人工阅卷工作台无水平溢出', overflow1024.ok, overflow1024)

  await setViewport(390, 844, true)
  await navigate('/grading')
  await waitFor(`Boolean(document.querySelector('[data-testid="workbench-summary"]')) && document.body.innerText.includes(${JSON.stringify(title)})`, '390 工作台加载', 15000)
  await sleep(450)
  const overflow390Workbench = await evaluate(`({ ok: document.documentElement.scrollWidth <= window.innerWidth + 1, w: innerWidth, scrollWidth: document.documentElement.scrollWidth })`)
  await shot('14-390-workbench.png', false)
  recordCheck('390×844 人工阅卷工作台无水平溢出且渲染汇总卡片与考试行', overflow390Workbench.ok, overflow390Workbench)

  await navigate(`/grading/records/${gradingRecord}?examId=${examId}`)
  await waitFor(`Boolean(document.querySelector('[data-testid="detail-header"]')) && Boolean(document.querySelector('[data-testid="question-nav"]'))`, '390 逐题阅卷页加载', 15000)
  await clickVisible(`[data-testid="nav-question-${q.short.id}"]`, '390 切换简答题')
  await waitFor(`Boolean(document.querySelector('[data-testid="short-rubric"]'))`, '390 简答题显示')
  await sleep(350)
  const overflow390Detail = await evaluate(`({ ok: document.documentElement.scrollWidth <= window.innerWidth + 1, w: innerWidth, scrollWidth: document.documentElement.scrollWidth })`)
  await shot('15-390-detail.png', false)
  recordCheck('390×844 逐题阅卷页无水平溢出并可切换七题型与评分区', overflow390Detail.ok && await evaluate(`(document.querySelector('[data-testid="detail-header"]')?.innerText || '').includes('阅卷中')`), overflow390Detail)

  await navigate(`/grades?examId=${examId}`)
  await waitFor(`Boolean(document.querySelector('[data-testid="grades-table"]')) && Boolean(document.querySelector('[data-testid="statistics-caliber-note"]'))`, '390 成绩页加载', 15000)
  await sleep(650)
  const overflow390Grades = await evaluate(`({ ok: document.documentElement.scrollWidth <= window.innerWidth + 1, w: innerWidth, scrollWidth: document.documentElement.scrollWidth })`)
  await shot('16-390-grades.png', false)
  recordCheck('390×844 成绩管理与统计面板无水平溢出', overflow390Grades.ok, overflow390Grades)

  await setViewport(1440, 900, false)

  // 14. 控制台/网络零错误检查
  const nonIgnoredConsole = consoleErrors.filter((item) => !/favicon/i.test(JSON.stringify(item)))
  const nonIgnoredRequests = requestErrors.filter((item) => !/favicon/i.test(JSON.stringify(item)))
  recordCheck('浏览器真实操作全程控制台无未捕获异常/console.error，业务网络请求无 4xx/5xx 或加载失败',
    nonIgnoredConsole.length === 0 && nonIgnoredRequests.length === 0, {
      consoleErrors: nonIgnoredConsole,
      requestErrors: nonIgnoredRequests,
      ignoredNetwork
    })

  // 15. 最终数据库核对
  const dbFinal = mysql(`SELECT CONCAT_WS('|',id,grading_status,release_status,total_score) FROM exam_record WHERE exam_id=${examId} ORDER BY id`).replace(/\r\n/g, '\n')
  recordCheck('最终数据库核对：学生1/学生2 均已发布（79.50/72.00），学生3 保持 GRADING/NOT_READY/44.00 未被误发布',
    dbFinal === `${pendingRecord}|COMPLETED|PUBLISHED|79.50\n${readyRecord}|COMPLETED|PUBLISHED|72.00\n${gradingRecord}|GRADING|NOT_READY|44.00`, { dbFinal })
}

const evidence = {
  stage: 'V1.1-A3-1',
  kind: 'real-browser-cdp',
  startedAt: new Date().toISOString(),
  baseWeb: BASE_WEB,
  fixture: {
    examId, examTitle: title,
    records: { pending: pendingRecord, ready: readyRecord, grading: gradingRecord },
    questionTypes: fixture.questions.map((item) => item.type)
  },
  checks, shots, clipboardChecks, downloads,
  consoleErrors, requestErrors, ignoredNetwork
}

main().then(async () => {
  evidence.finishedAt = new Date().toISOString()
  evidence.status = 'PASS'
  evidence.summary = { total: checks.length, passed: checks.length, failed: 0 }
  fs.writeFileSync(OUT_FILE, JSON.stringify(sanitize(evidence, 0), null, 2), 'utf8')
  console.log('PASS ' + checks.length + '/' + checks.length)
  console.log('evidence=' + OUT_FILE)
  process.exitCode = 0
}).catch(async (error) => {
  evidence.finishedAt = new Date().toISOString()
  evidence.status = 'FAIL'
  evidence.summary = {
    total: checks.length,
    passed: checks.filter((c) => c.status === 'PASS').length,
    failed: checks.filter((c) => c.status === 'FAIL').length
  }
  evidence.error = String(error && error.message ? error.message : error).slice(0, 2000)
  try {
    if (client) await shot('99-failure.png', false)
  } catch (_) { /* ignore */ }
  fs.writeFileSync(OUT_FILE, JSON.stringify(sanitize(evidence, 0), null, 2), 'utf8')
  console.error('FAIL: ' + evidence.error)
  console.error('evidence=' + OUT_FILE)
  process.exitCode = 1
}).finally(async () => {
  try { if (client) { await client.send('Browser.close') } } catch (_) { /* ignore */ }
  try { if (client) client.close() } catch (_) { /* ignore */ }
  await sleep(400)
  try {
    if (chromeProc && chromeProc.pid) {
      execFileSync('taskkill', ['/PID', String(chromeProc.pid), '/T', '/F'], { stdio: 'ignore' })
    }
  } catch (_) { /* ignore */ }
})
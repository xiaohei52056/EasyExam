// Day 3-A 教师端成绩页真实渲染截图（Chrome CDP，无新增依赖）
// 用法：node scripts/capture-day3a.js
const fs = require('fs')
const path = require('path')
const { spawn, execSync } = require('child_process')

const root = path.resolve(__dirname, '..')
const evidenceDir = path.join(root, 'docs', 'evidence')
const httpEvidence = path.join(evidenceDir, 'day3a-http.json')
const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const debugPort = 9222
const baseWeb = 'http://127.0.0.1:5173'

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function loadEnv() {
  const envPath = path.join(root, 'scripts', '.env.local')
  const env = {}
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([^#][^=]*)=(.*)$/)
    if (match) {
      env[match[1].trim()] = match[2].trim()
    }
  }
  return env
}

async function login(username, password) {
  const response = await fetch('http://127.0.0.1:8080/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password })
  })
  const body = await response.json()
  if (!response.ok || !body?.data?.token) {
    throw new Error(`登录失败: ${response.status} ${JSON.stringify(body)}`)
  }
  return body.data
}

async function waitForChrome() {
  for (let i = 0; i < 40; i += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${debugPort}/json/version`)
      if (response.ok) {
        return await response.json()
      }
    } catch {
      // retry
    }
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
      const message = JSON.parse(event.data)
      if (message.id && this.pending.has(message.id)) {
        const { resolve, reject } = this.pending.get(message.id)
        this.pending.delete(message.id)
        if (message.error) {
          reject(new Error(`${message.error.code}: ${message.error.message}`))
        } else {
          resolve(message.result)
        }
      }
      if (message.method && this.listeners.has(message.method)) {
        for (const listener of this.listeners.get(message.method)) {
          listener(message.params)
        }
      }
    })
  }

  send(method, params = {}) {
    const id = ++this.nextId
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.ws.send(JSON.stringify({ id, method, params }))
    })
  }

  once(method) {
    return new Promise((resolve) => {
      const listener = (params) => {
        const list = this.listeners.get(method) || []
        this.listeners.set(method, list.filter((item) => item !== listener))
        resolve(params)
      }
      const list = this.listeners.get(method) || []
      list.push(listener)
      this.listeners.set(method, list)
    })
  }

  close() {
    try {
      this.ws.close()
    } catch {
      // ignore
    }
  }
}

async function navigate(client, url) {
  const loaded = client.once('Page.loadEventFired')
  await client.send('Page.navigate', { url })
  await Promise.race([loaded, sleep(8000)])
  await sleep(1200)
}

async function evaluate(client, expression) {
  const result = await client.send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true
  })
  if (result.exceptionDetails) {
    throw new Error(`页面脚本异常: ${result.exceptionDetails.text}`)
  }
  return result.result?.value
}

async function screenshot(client, filePath) {
  const metrics = await client.send('Page.getLayoutMetrics')
  const content = metrics.cssContentSize || metrics.contentSize
  const clip = {
    x: 0,
    y: 0,
    width: Math.ceil(content.width),
    height: Math.ceil(content.height),
    scale: 1
  }
  const shot = await client.send('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: true,
    clip
  })
  fs.writeFileSync(filePath, Buffer.from(shot.data, 'base64'))
}

async function main() {
  const env = loadEnv()
  const session = await login('teacher01', env.DEMO_TEACHER_PASSWORD)
  const httpData = JSON.parse(fs.readFileSync(httpEvidence, 'utf8'))
  const examA = httpData.fixtures.examA
  if (!examA) {
    throw new Error('day3a-http.json 缺少 fixtures.examA')
  }

  const profileDir = path.join(root, 'logs', 'chrome-day3a-profile')
  const chrome = spawn(chromePath, [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${profileDir}`,
    '--window-size=1600,1200',
    'about:blank'
  ], { stdio: 'ignore' })

  try {
    await waitForChrome()
    const targetResponse = await fetch(`http://127.0.0.1:${debugPort}/json/new?about:blank`, { method: 'PUT' })
    const target = await targetResponse.json()
    const client = new CdpClient(target.webSocketDebuggerUrl)
    await client.open()
    await client.send('Page.enable')
    await client.send('Runtime.enable')
    await client.send('Emulation.setDeviceMetricsOverride', {
      width: 1600,
      height: 1200,
      deviceScaleFactor: 1,
      mobile: false
    })

    await navigate(client, `${baseWeb}/login`)
    await evaluate(client, `localStorage.setItem('easyexam_token', ${JSON.stringify(session.token)});
      localStorage.setItem('easyexam_user', ${JSON.stringify(JSON.stringify(session.user))}); true`)

    await navigate(client, `${baseWeb}/grades?examId=${examA}`)
    await sleep(1800)
    const bodyText = await evaluate(client, 'document.body.innerText')
    const checks = {
      hasTitle: bodyText.includes('成绩管理'),
      hasStudent1: bodyText.includes('李同学'),
      hasStudent2: bodyText.includes('王同学'),
      hasScore100: bodyText.includes('100'),
      hasScore80: bodyText.includes('80')
    }
    await screenshot(client, path.join(evidenceDir, 'day3a-grades.png'))

    const clicked = await evaluate(client, `(() => {
      const buttons = Array.from(document.querySelectorAll('button'))
      const target = buttons.find((button) => button.textContent.trim() === '详情')
      if (!target) { return false }
      target.click()
      return true
    })()`)
    await sleep(1500)
    const detailText = await evaluate(client, 'document.body.innerText')
    const detailChecks = {
      dialogOpened: clicked === true,
      hasDetailTitle: detailText.includes('学生成绩详情'),
      hasQuestionDetail: detailText.includes('逐题明细'),
      hasCorrectAnswer: detailText.includes('正确答案')
    }
    await screenshot(client, path.join(evidenceDir, 'day3a-grade-detail.png'))

    await navigate(client, `${baseWeb}/exams`)
    const examsText = await evaluate(client, 'document.body.innerText')
    const examChecks = {
      hasGradesButton: examsText.includes('成绩'),
      hasExamList: examsText.includes('考试管理')
    }
    await screenshot(client, path.join(evidenceDir, 'day3a-exams-entry.png'))

    // 空状态：exam 13 无任何考试记录
    await navigate(client, `${baseWeb}/grades?examId=13`)
    await sleep(1200)
    const emptyText = await evaluate(client, 'document.body.innerText')
    const emptyChecks = {
      emptyShown: emptyText.includes('暂无符合条件的成绩记录')
    }
    await screenshot(client, path.join(evidenceDir, 'day3a-grades-empty.png'))

    // 错误状态：仅阻断成绩查询接口，验证页面给出可读错误而不是白屏
    await client.send('Network.enable')
    await client.send('Network.setBlockedURLs', { urls: ['*://127.0.0.1:5173/api/exams/*/records*'] })
    await navigate(client, `${baseWeb}/grades?examId=${examA}`)
    await sleep(1500)
    const errorText = await evaluate(client, 'document.body.innerText')
    const errorChecks = {
      errorShown: errorText.includes('Network Error') || errorText.includes('成绩加载失败') || errorText.includes('网络请求失败')
    }
    await screenshot(client, path.join(evidenceDir, 'day3a-grades-error.png'))
    await client.send('Network.setBlockedURLs', { urls: [] })

    const evidence = {
      generatedAt: new Date().toISOString(),
      baseWeb,
      examA,
      checks,
      detailChecks,
      examChecks,
      emptyChecks,
      errorChecks,
      screenshots: [
        'docs/evidence/day3a-grades.png',
        'docs/evidence/day3a-grade-detail.png',
        'docs/evidence/day3a-exams-entry.png',
        'docs/evidence/day3a-grades-empty.png',
        'docs/evidence/day3a-grades-error.png'
      ]
    }
    fs.writeFileSync(path.join(evidenceDir, 'day3a-ui.json'), JSON.stringify(evidence, null, 2), 'utf8')
    console.log(JSON.stringify(evidence, null, 2))

    const failed = [
      ...Object.values(checks),
      ...Object.values(detailChecks),
      ...Object.values(examChecks),
      ...Object.values(emptyChecks),
      ...Object.values(errorChecks)
    ].some((value) => value !== true)
    client.close()
    if (failed) {
      process.exitCode = 1
    }
  } finally {
    try {
      execSync(`taskkill /PID ${chrome.pid} /T /F`, { stdio: 'ignore' })
    } catch {
      // ignore
    }
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})

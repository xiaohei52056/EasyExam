// Day 3-B 教师成绩统计真实渲染截图（Chrome CDP，无新增依赖）
// 用法：node scripts/capture-day3b.js
const fs = require('fs')
const path = require('path')
const { spawn, execSync } = require('child_process')

const root = path.resolve(__dirname, '..')
const evidenceDir = path.join(root, 'docs', 'evidence')
const httpEvidence = path.join(evidenceDir, 'day3b-http.json')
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
  await sleep(1800)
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
  const { examA, examB, examC } = httpData.fixtures
  if (!examA || !examB || !examC) {
    throw new Error('day3b-http.json 缺少 fixtures.examA/examB/examC')
  }

  const profileDir = path.join(root, 'logs', 'chrome-day3b-profile')
  const chrome = spawn(chromePath, [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${profileDir}`,
    '--window-size=1600,1500',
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
      height: 1500,
      deviceScaleFactor: 1,
      mobile: false
    })

    await navigate(client, `${baseWeb}/login`)
    await evaluate(client, `localStorage.setItem('easyexam_token', ${JSON.stringify(session.token)});
      localStorage.setItem('easyexam_user', ${JSON.stringify(JSON.stringify(session.user))}); true`)

    await navigate(client, `${baseWeb}/grades?examId=${examA}`)
    await sleep(1800)
    const bodyText = await evaluate(client, 'document.body.innerText')
    const chartState = await evaluate(client, `(() => {
      const canvases = Array.from(document.querySelectorAll('canvas'))
      return {
        count: canvases.length,
        widths: canvases.map((canvas) => canvas.width),
        heights: canvases.map((canvas) => canvas.height),
        dataLengths: canvases.map((canvas) => canvas.toDataURL().length)
      }
    })()`)
    const checks = {
      hasPageTitle: bodyText.includes('成绩管理'),
      hasStatisticsTitle: bodyText.includes('考试统计'),
      hasReferenceCount: bodyText.includes('参考人数'),
      hasSubmitted: bodyText.includes('已交卷'),
      hasUnsubmitted: bodyText.includes('未交卷'),
      hasAverage: bodyText.includes('平均分'),
      hasPassRate: bodyText.includes('及格率'),
      hasExcellentRate: bodyText.includes('优秀率'),
      hasDistribution: bodyText.includes('成绩分布'),
      hasQuestionAccuracy: bodyText.includes('题目正确率'),
      hasAverage80: bodyText.includes('80'),
      hasExcellent50: bodyText.includes('50%'),
      hasStudent1: bodyText.includes('李同学'),
      hasStudent2: bodyText.includes('王同学'),
      hasTwoCharts: chartState.count >= 2,
      chartsHavePixels: chartState.count >= 2
        && chartState.dataLengths.filter((length) => length > 1000).length >= 2
    }
    await screenshot(client, path.join(evidenceDir, 'day3b-statistics.png'))

    // 响应式：缩窄视口后 ECharts 应随容器重算宽度
    await client.send('Emulation.setDeviceMetricsOverride', {
      width: 1200,
      height: 1500,
      deviceScaleFactor: 1,
      mobile: false
    })
    await sleep(900)
    const resizedState = await evaluate(client, `(() => {
      const canvases = Array.from(document.querySelectorAll('canvas'))
      return { count: canvases.length, widths: canvases.map((canvas) => canvas.width) }
    })()`)
    const resizeChecks = {
      keepsTwoCharts: resizedState.count === 2,
      canvasWidthChanged: resizedState.count === 2
        && resizedState.widths.every((width, index) => width > 0 && width < chartState.widths[index])
    }
    await client.send('Emulation.setDeviceMetricsOverride', {
      width: 1600,
      height: 1500,
      deviceScaleFactor: 1,
      mobile: false
    })
    await sleep(600)

    // 进行中考试：概览应显示 0 已交卷、1 未交卷，图表为空状态
    await navigate(client, `${baseWeb}/grades?examId=${examB}`)
    await sleep(1200)
    const examBText = await evaluate(client, 'document.body.innerText')
    const examBChecks = {
      hasOneUnsubmitted: examBText.includes('未交卷') && examBText.includes('1'),
      hasNoDistributionData: examBText.includes('暂无已交卷的有效成绩'),
      hasNoQuestionData: examBText.includes('暂无已交卷答卷')
    }
    await screenshot(client, path.join(evidenceDir, 'day3b-statistics-inprogress.png'))

    // 空考试：统计仍为合法空状态，不出现 NaN/Infinity
    await navigate(client, `${baseWeb}/grades?examId=${examC}`)
    await sleep(1200)
    const examCText = await evaluate(client, 'document.body.innerText')
    const examCChecks = {
      hasEmptyDistribution: examCText.includes('暂无已交卷的有效成绩'),
      hasEmptyQuestions: examCText.includes('暂无已交卷答卷'),
      noNaN: !examCText.includes('NaN') && !examCText.includes('Infinity')
    }
    await screenshot(client, path.join(evidenceDir, 'day3b-statistics-empty.png'))

    // 错误状态：仅阻断统计接口，成绩列表仍应正常显示
    await client.send('Network.enable')
    await client.send('Network.setBlockedURLs', { urls: ['*://127.0.0.1:5173/api/exams/*/statistics*'] })
    await navigate(client, `${baseWeb}/grades?examId=${examA}`)
    await sleep(1600)
    const errorText = await evaluate(client, 'document.body.innerText')
    const errorChecks = {
      errorShown: errorText.includes('统计数据加载失败，请稍后重试'),
      listStillWorks: errorText.includes('李同学') && errorText.includes('王同学')
    }
    await screenshot(client, path.join(evidenceDir, 'day3b-statistics-error.png'))
    await client.send('Network.setBlockedURLs', { urls: [] })

    // 恢复后重新进入：验证图表实例没有重复累积
    await navigate(client, `${baseWeb}/grades?examId=${examA}`)
    await sleep(1400)
    const revisitState = await evaluate(client, `(() => {
      const canvases = Array.from(document.querySelectorAll('canvas'))
      return {
        text: document.body.innerText,
        count: canvases.length,
        uniqueParents: new Set(canvases.map((canvas) => canvas.parentElement)).size
      }
    })()`)
    const revisitChecks = {
      statisticsReloaded: revisitState.text.includes('成绩分布') && revisitState.text.includes('题目正确率'),
      noDuplicateCharts: revisitState.count === 2 && revisitState.uniqueParents === 2
    }

    const evidence = {
      generatedAt: new Date().toISOString(),
      baseWeb,
      examA,
      examB,
      examC,
      chartState,
      resizeChecks,
      checks,
      examBChecks,
      examCChecks,
      errorChecks,
      revisitChecks,
      screenshots: [
        'docs/evidence/day3b-statistics.png',
        'docs/evidence/day3b-statistics-inprogress.png',
        'docs/evidence/day3b-statistics-empty.png',
        'docs/evidence/day3b-statistics-error.png'
      ]
    }
    fs.writeFileSync(path.join(evidenceDir, 'day3b-ui.json'), JSON.stringify(evidence, null, 2), 'utf8')
    console.log(JSON.stringify(evidence, null, 2))

    const failed = [
      ...Object.values(checks),
      ...Object.values(resizeChecks),
      ...Object.values(examBChecks),
      ...Object.values(examCChecks),
      ...Object.values(errorChecks),
      ...Object.values(revisitChecks)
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

// Day 3-C 教师 CSV 导出真实页面与下载验收（Chrome CDP，无新增依赖）
// 用法：node scripts/capture-day3c.js
const fs = require('fs')
const path = require('path')
const { spawn, execSync } = require('child_process')

const root = path.resolve(__dirname, '..')
const evidenceDir = path.join(root, 'docs', 'evidence')
const downloadDir = path.join(evidenceDir, 'day3c-downloads')
const httpEvidence = path.join(evidenceDir, 'day3c-http.json')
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

  close() {
    try {
      this.ws.close()
    } catch {
      // ignore
    }
  }
}

async function navigate(client, url) {
  const loaded = new Promise((resolve) => {
    const listener = () => resolve()
    const list = client.listeners.get('Page.loadEventFired') || []
    list.push(listener)
    client.listeners.set('Page.loadEventFired', list)
  })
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
  const shot = await client.send('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: true,
    clip: {
      x: 0,
      y: 0,
      width: Math.ceil(content.width),
      height: Math.ceil(content.height),
      scale: 1
    }
  })
  fs.writeFileSync(filePath, Buffer.from(shot.data, 'base64'))
}

function findDownloadedCsv() {
  return fs.readdirSync(downloadDir)
    .filter((name) => name.toLowerCase().endsWith('.csv'))
    .map((name) => ({
      name,
      path: path.join(downloadDir, name),
      size: fs.statSync(path.join(downloadDir, name)).size
    }))
    .sort((left, right) => right.size - left.size)[0]
}

async function waitForDownload() {
  for (let i = 0; i < 40; i += 1) {
    const file = findDownloadedCsv()
    if (file) {
      return file
    }
    await sleep(250)
  }
  return null
}

function readCsv(filePath) {
  const bytes = fs.readFileSync(filePath)
  let text = bytes.toString('utf8')
  const hasBom = bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf
  if (hasBom) {
    text = text.slice(1)
  }
  const rows = text.trim() ? text.trim().split(/\r\n/) : []
  return { bytes, hasBom, text, header: rows[0] || '', dataRows: rows.slice(1), rows }
}

async function main() {
  const env = loadEnv()
  const session = await login('teacher01', env.DEMO_TEACHER_PASSWORD)
  const httpData = JSON.parse(fs.readFileSync(httpEvidence, 'utf8'))
  const examId = Number(httpData.fixtures.uiExamId || 25)
  if (!Number.isFinite(examId)) {
    throw new Error('day3c-http.json 缺少 fixtures.uiExamId')
  }

  fs.rmSync(downloadDir, { recursive: true, force: true })
  fs.mkdirSync(downloadDir, { recursive: true })

  const profileDir = path.join(root, 'logs', 'chrome-day3c-profile')
  const chrome = spawn(chromePath, [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${profileDir}`,
    '--window-size=1600,1400',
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
    await client.send('Network.enable')
    await client.send('Emulation.setDeviceMetricsOverride', {
      width: 1600,
      height: 1400,
      deviceScaleFactor: 1,
      mobile: false
    })
    try {
      await client.send('Browser.setDownloadBehavior', {
        behavior: 'allow',
        downloadPath: downloadDir,
        eventsEnabled: true
      })
    } catch {
      await client.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: downloadDir })
    }

    await navigate(client, `${baseWeb}/login`)
    await evaluate(client, `localStorage.setItem('easyexam_token', ${JSON.stringify(session.token)});
      localStorage.setItem('easyexam_user', ${JSON.stringify(JSON.stringify(session.user))}); true`)
    await navigate(client, `${baseWeb}/grades?examId=${examId}`)
    await sleep(1800)

    const initialText = await evaluate(client, 'document.body.innerText')
    const initialChecks = {
      pageLoaded: initialText.includes('成绩管理'),
      exportButtonVisible: initialText.includes('导出 CSV'),
      examSelected: initialText.includes('DAY3-B 统计验收考试A'),
      listHasStudent1: initialText.includes('李同学'),
      listHasStudent2: initialText.includes('王同学'),
      noErrorAlert: !initialText.includes('成绩加载失败')
    }
    await screenshot(client, path.join(evidenceDir, 'day3c-export-page.png'))

    // 输入姓名筛选，导出当前筛选结果，且不受分页影响
    await evaluate(client, `(() => {
      const input = document.querySelector('input[placeholder="学生姓名 / 用户名"]');
      if (!input) return false;
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(input, '李同学');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`)
    await evaluate(client, `(() => {
      const button = Array.from(document.querySelectorAll('button')).find((item) => item.textContent.trim() === '查询');
      if (!button) return false;
      button.click();
      return true;
    })()`)
    await sleep(1200)
    const filteredText = await evaluate(client, 'document.body.innerText')
    const filterChecks = {
      oneRecord: filteredText.includes('共 1 条记录'),
      onlyStudent1: filteredText.includes('李同学') && !filteredText.includes('王同学'),
      exportButtonStillVisible: filteredText.includes('导出 CSV')
    }
    await screenshot(client, path.join(evidenceDir, 'day3c-export-filtered.png'))

    await evaluate(client, `(() => {
      const button = Array.from(document.querySelectorAll('button')).find((item) => item.textContent.includes('导出 CSV'));
      if (!button) return false;
      button.click();
      return true;
    })()`)
    const downloaded = await waitForDownload()
    const downloadEvidence = downloaded ? readCsv(downloaded.path) : null
    const downloadChecks = {
      fileDownloaded: Boolean(downloaded),
      utf8Bom: Boolean(downloadEvidence?.hasBom),
      headerCorrect: downloadEvidence?.header === '考试名称,学生姓名,学生成绩,试卷总分,正确题数,错误题数,未答题数,考试状态,开始时间,交卷时间',
      oneDataRow: downloadEvidence?.dataRows.length === 1,
      studentNameCorrect: downloadEvidence?.text.includes('李同学'),
      scoreCorrect: downloadEvidence?.text.includes('100'),
      chineseFileName: Boolean(downloaded?.name.includes('考试成绩_')),
      noStandardAnswer: !downloadEvidence?.text.includes('正确答案')
    }
    const successText = await evaluate(client, 'document.body.innerText')
    const successToast = successText.includes('成绩 CSV 已开始下载')
    let uiDownloadPath = null
    if (downloaded) {
      uiDownloadPath = path.join(evidenceDir, 'day3c-ui-download.csv')
      fs.copyFileSync(downloaded.path, uiDownloadPath)
      fs.rmSync(downloadDir, { recursive: true, force: true })
    }
    await evaluate(client, `document.querySelectorAll('.el-message').forEach((item) => item.remove()); true`)
    await sleep(800)

    await evaluate(client, `document.querySelectorAll('.el-message').forEach((item) => item.remove()); true`)

    // 导错错误：阻断导出接口，重新进入页面，按钮要恢复且显示明确错误
    await client.send('Network.setBlockedURLs', {
      urls: ['*://127.0.0.1:5173/api/exams/*/records/export*']
    })
    await navigate(client, `${baseWeb}/grades?examId=${examId}`)
    await sleep(1200)
    await evaluate(client, `(() => {
      const button = Array.from(document.querySelectorAll('button')).find((item) => item.textContent.includes('导出 CSV'));
      if (!button) return false;
      button.click();
      return true;
    })()`)
    await sleep(1400)
    const errorText = await evaluate(client, 'document.body.innerText')
    const buttonState = await evaluate(client, `(() => {
      const button = Array.from(document.querySelectorAll('button')).find((item) => item.textContent.includes('导出 CSV'));
      return button ? { disabled: button.disabled, loading: button.classList.contains('is-loading') } : null;
    })()`)
    const errorChecks = {
      errorShown: errorText.includes('成绩导出失败，请稍后重试'),
      listStillVisible: errorText.includes('李同学'),
      buttonRecovered: Boolean(buttonState) && !buttonState.disabled && !buttonState.loading
    }
    await screenshot(client, path.join(evidenceDir, 'day3c-export-error.png'))
    await client.send('Network.setBlockedURLs', { urls: [] })

    const evidence = {
      generatedAt: new Date().toISOString(),
      baseWeb,
      examId,
      initialChecks,
      filterChecks,
      downloadChecks,
      successToast,
      errorChecks,
      downloaded: downloaded
        ? {
            name: downloaded.name,
            size: downloaded.size,
            hasBom: downloadEvidence.hasBom,
            header: downloadEvidence.header,
            dataRows: downloadEvidence.dataRows.length,
            text: downloadEvidence.text
          }
        : null,
      downloadedSavedAs: uiDownloadPath ? 'docs/evidence/day3c-ui-download.csv' : null,
      screenshots: [
        'docs/evidence/day3c-export-page.png',
        'docs/evidence/day3c-export-filtered.png',
        'docs/evidence/day3c-export-error.png'
      ]
    }
    fs.writeFileSync(path.join(evidenceDir, 'day3c-ui.json'), JSON.stringify(evidence, null, 2), 'utf8')
    console.log(JSON.stringify(evidence, null, 2))

    const failed = [
      ...Object.values(initialChecks),
      ...Object.values(filterChecks),
      ...Object.values(downloadChecks),
      successToast,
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

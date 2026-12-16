/**
 * EasyExam V1.1 A2-1 学生端五 Tab 主框架与首页 - 自动化验证
 * 运行：node scripts/verify-v11-a2-1.js
 *
 * 覆盖：
 * 1. 静态检查（scripts/check-miniprogram.js）
 * 2. app.json / tabBar / 图标资源 / 页面路由 / 旧页面协议
 * 3. utils/auth.js 401 统一清理与单次跳转
 * 4. utils/request.js 请求封装、错误语义、并发 401、网络失败
 * 5. utils/api.js 复用与新增 getMe/logout
 * 6. utils/format.js 状态文案、utils/calendar.js 日历纯逻辑
 * 7. 页面逻辑（mock 小程序 Page/wx 环境，验证数据聚合、导航与错误状态）
 */
const fs = require('fs')
const path = require('path')
const zlib = require('zlib')
const assert = require('assert')
const { execFileSync } = require('child_process')

const ROOT = path.resolve(__dirname, '..')
const MP = path.join(ROOT, 'easyexam-miniprogram')
const EVIDENCE_DIR = path.join(ROOT, 'docs', 'evidence', 'v11-a2-1')
const EVIDENCE_FILE = path.join(EVIDENCE_DIR, 'automated-results.json')

const results = []
const staticChecks = {}
const context = {
  startedAt: new Date().toISOString(),
  node: process.version,
  root: ROOT,
  miniprogramRoot: MP
}

function record(name, fn) {
  results.push({ name, status: 'PASS' })
  try {
    fn()
  } catch (error) {
    results[results.length - 1].status = 'FAIL'
    results[results.length - 1].error = String((error && error.stack) || error)
  }
}

async function recordAsync(name, fn) {
  results.push({ name, status: 'PASS' })
  try {
    await fn()
  } catch (error) {
    results[results.length - 1].status = 'FAIL'
    results[results.length - 1].error = String((error && error.stack) || error)
  }
}

function readText(relativePath) {
  return fs.readFileSync(path.join(MP, relativePath), 'utf8')
}

function clearMpCache() {
  Object.keys(require.cache).forEach((key) => {
    if (key.indexOf(MP) === 0) {
      delete require.cache[key]
    }
  })
}

function createCtx(options = {}) {
  const store = Object.assign({}, options.storage || {})
  const calls = {
    reLaunch: [],
    switchTab: [],
    navigateTo: [],
    redirectTo: [],
    showToast: [],
    showModal: [],
    request: [],
    stopPullDownRefresh: 0
  }
  const ctx = {
    store,
    calls,
    pages: options.pages || [{ route: 'pages/home/home' }],
    app: { globalData: { apiBaseUrl: 'http://127.0.0.1:8080' } }
  }
  ctx.wx = {
    getStorageSync(key) {
      return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : ''
    },
    setStorageSync(key, value) {
      store[key] = value
    },
    removeStorageSync(key) {
      delete store[key]
    },
    reLaunch(opts) {
      calls.reLaunch.push(opts.url)
      if (typeof opts.complete === 'function') {
        opts.complete({})
      }
    },
    switchTab(opts) {
      calls.switchTab.push(opts.url)
      if (typeof opts.success === 'function') opts.success({})
    },
    navigateTo(opts) {
      calls.navigateTo.push(opts.url)
      if (typeof opts.success === 'function') opts.success({})
    },
    redirectTo(opts) {
      calls.redirectTo.push(opts.url)
      if (typeof opts.success === 'function') opts.success({})
    },
    showToast(opts) {
      calls.showToast.push(opts)
    },
    showModal(opts) {
      calls.showModal.push(opts)
    },
    stopPullDownRefresh() {
      calls.stopPullDownRefresh += 1
    },
    request(opts) {
      calls.request.push(opts)
    }
  }
  return ctx
}

function applyGlobals(ctx) {
  global.wx = ctx.wx
  global.getApp = () => ctx.app
  global.getCurrentPages = () => ctx.pages
}

function loadAuthAndRequest(ctx) {
  clearMpCache()
  applyGlobals(ctx)
  const auth = require(path.join(MP, 'utils', 'auth.js'))
  const requestModule = require(path.join(MP, 'utils', 'request.js'))
  return { auth, request: requestModule.request, requestModule }
}

function loadPage(relativePath, ctx, apiOverrides) {
  clearMpCache()
  applyGlobals(ctx)
  const api = require(path.join(MP, 'utils', 'api.js'))
  if (apiOverrides) {
    Object.keys(apiOverrides).forEach((key) => {
      api[key] = apiOverrides[key]
    })
  }
  const auth = require(path.join(MP, 'utils', 'auth.js'))
  let config = null
  global.Page = (pageConfig) => {
    config = pageConfig
  }
  require(path.join(MP, relativePath))
  if (!config) {
    throw new Error('页面未注册 Page(): ' + relativePath)
  }
  return { config, api, auth }
}

function instantiate(config) {
  const instance = Object.assign({}, config)
  instance.data = JSON.parse(JSON.stringify(config.data || {}))
  instance.setData = function setData(patch) {
    Object.keys(patch || {}).forEach((key) => {
      this.data[key] = patch[key]
    })
  }
  return instance
}

function flush() {
  return new Promise((resolve) => setImmediate(resolve))
}

async function flushTimes(count) {
  for (let i = 0; i < count; i += 1) {
    await flush()
  }
}

function rejected(promise, predicate, label) {
  return promise.then(
    () => {
      throw new Error((label || '请求') + ' 不应成功')
    },
    (error) => {
      if (predicate) {
        assert.ok(predicate(error), (label || '请求') + ' 错误不符合预期: ' + JSON.stringify({
          message: error.message,
          statusCode: error.statusCode,
          code: error.code,
          network: error.network,
          timeout: error.timeout,
          handled401: error.handled401
        }))
      }
      return error
    }
  )
}

// ---------- PNG 解码（仅用于校验图标 81x81 RGBA 透明底与颜色） ----------
function decodePng(file) {
  const buf = fs.readFileSync(file)
  assert.strictEqual(buf.slice(0, 8).toString('hex'), '89504e470d0a1a0a', 'PNG 签名错误: ' + file)
  let offset = 8
  let width = 0
  let height = 0
  let bitDepth = 0
  let colorType = 0
  const idatChunks = []
  while (offset < buf.length) {
    const length = buf.readUInt32BE(offset)
    const type = buf.slice(offset + 4, offset + 8).toString('ascii')
    const data = buf.slice(offset + 8, offset + 8 + length)
    if (type === 'IHDR') {
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      bitDepth = data[8]
      colorType = data[9]
    } else if (type === 'IDAT') {
      idatChunks.push(data)
    }
    offset += 12 + length
  }
  assert.strictEqual(bitDepth, 8, '仅支持 8bit PNG: ' + file)
  assert.strictEqual(colorType, 6, '图标必须为 RGBA PNG: ' + file)
  const raw = zlib.inflateSync(Buffer.concat(idatChunks))
  const bpp = 4
  const stride = width * bpp
  const pixels = Buffer.alloc(height * stride)

  function paeth(a, b, c) {
    const p = a + b - c
    const pa = Math.abs(p - a)
    const pb = Math.abs(p - b)
    const pc = Math.abs(p - c)
    if (pa <= pb && pa <= pc) return a
    if (pb <= pc) return b
    return c
  }

  let pos = 0
  for (let y = 0; y < height; y += 1) {
    const filter = raw[pos]
    pos += 1
    const row = Buffer.alloc(stride)
    for (let x = 0; x < stride; x += 1) {
      const rawByte = raw[pos]
      pos += 1
      const left = x >= bpp ? row[x - bpp] : 0
      const up = y > 0 ? pixels[(y - 1) * stride + x] : 0
      const upLeft = y > 0 && x >= bpp ? pixels[(y - 1) * stride + x - bpp] : 0
      let value
      if (filter === 0) value = rawByte
      else if (filter === 1) value = (rawByte + left) & 0xff
      else if (filter === 2) value = (rawByte + up) & 0xff
      else if (filter === 3) value = (rawByte + Math.floor((left + up) / 2)) & 0xff
      else if (filter === 4) value = (rawByte + paeth(left, up, upLeft)) & 0xff
      else throw new Error('未知 PNG filter: ' + filter)
      row[x] = value
    }
    row.copy(pixels, y * stride)
  }

  return {
    width,
    height,
    pixel(x, y) {
      const index = y * stride + x * 4
      return [pixels[index], pixels[index + 1], pixels[index + 2], pixels[index + 3]]
    }
  }
}

function colorClose(pixel, rgb, tolerance) {
  return pixel[3] > 100 &&
    Math.abs(pixel[0] - rgb[0]) <= tolerance &&
    Math.abs(pixel[1] - rgb[1]) <= tolerance &&
    Math.abs(pixel[2] - rgb[2]) <= tolerance
}

async function run() {
  // ---------- 1. 静态检查 ----------
  record('静态检查 scripts/check-miniprogram.js 通过', () => {
    const out = execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'check-miniprogram.js')], {
      encoding: 'utf8',
      cwd: ROOT
    })
    const parsed = JSON.parse(out)
    assert.strictEqual(parsed.status, 'PASS')
    staticChecks.checkMiniprogram = parsed
  })

  // ---------- 2. app.json / 路由 / 图标 ----------
  record('app.json 注册五 Tab 原生 tabBar 与全部页面', () => {
    const appJson = JSON.parse(readText('app.json'))
    const requiredPages = [
      'pages/login/login',
      'pages/home/home',
      'pages/hall/hall',
      'pages/learning-center/learning-center',
      'pages/messages/messages',
      'pages/profile/profile',
      'pages/exam-calendar/exam-calendar',
      'pages/detail/detail',
      'pages/answer/answer',
      'pages/result/result',
      'pages/review/review',
      'pages/history/history',
      'pages/index/index'
    ]
    assert.strictEqual(appJson.pages[0], 'pages/login/login', 'pages[0] 必须保留登录页')
    requiredPages.forEach((page) => {
      assert.ok(appJson.pages.includes(page), '缺少页面注册: ' + page)
    })
    assert.ok(!appJson.custom, '不得启用自定义 tabBar')
    assert.ok(!fs.existsSync(path.join(MP, 'custom-tab-bar')), '不得存在 custom-tab-bar 目录')
    assert.strictEqual(appJson.tabBar.color, '#667085')
    assert.strictEqual(appJson.tabBar.selectedColor, '#1f6feb')
    assert.strictEqual(appJson.tabBar.backgroundColor, '#ffffff')
    assert.deepStrictEqual(appJson.tabBar.list, [
      { pagePath: 'pages/home/home', text: '首页', iconPath: 'assets/tabbar/home.png', selectedIconPath: 'assets/tabbar/home-active.png' },
      { pagePath: 'pages/hall/hall', text: '考试', iconPath: 'assets/tabbar/exam.png', selectedIconPath: 'assets/tabbar/exam-active.png' },
      { pagePath: 'pages/learning-center/learning-center', text: '学习', iconPath: 'assets/tabbar/learning.png', selectedIconPath: 'assets/tabbar/learning-active.png' },
      { pagePath: 'pages/messages/messages', text: '消息', iconPath: 'assets/tabbar/messages.png', selectedIconPath: 'assets/tabbar/messages-active.png' },
      { pagePath: 'pages/profile/profile', text: '我的', iconPath: 'assets/tabbar/profile.png', selectedIconPath: 'assets/tabbar/profile-active.png' }
    ])
    staticChecks.tabBarPages = appJson.tabBar.list.map((item) => item.pagePath)
  })

  record('10 张 TabBar 图标存在、81x81、透明底、普通灰/选中蓝且视觉居中', () => {
    const kinds = ['home', 'exam', 'learning', 'messages', 'profile']
    const inactiveColor = [0x66, 0x70, 0x85]
    const activeColor = [0x1f, 0x6f, 0xeb]
    const iconSummary = []
    kinds.forEach((kind) => {
      ;[false, true].forEach((active) => {
        const name = kind + (active ? '-active' : '') + '.png'
        const file = path.join(MP, 'assets', 'tabbar', name)
        assert.ok(fs.existsSync(file), '缺少图标: ' + name)
        const png = decodePng(file)
        assert.strictEqual(png.width, 81, name + ' 宽度不是 81')
        assert.strictEqual(png.height, 81, name + ' 高度不是 81')
        assert.strictEqual(png.pixel(0, 0)[3], 0, name + ' 左上角不是透明')
        assert.strictEqual(png.pixel(80, 0)[3], 0, name + ' 右上角不是透明')
        assert.strictEqual(png.pixel(0, 80)[3], 0, name + ' 左下角不是透明')
        assert.strictEqual(png.pixel(80, 80)[3], 0, name + ' 右下角不是透明')
        let opaque = 0
        let colorPixels = 0
        let minX = 81
        let maxX = -1
        let minY = 81
        let maxY = -1
        for (let y = 0; y < 81; y += 1) {
          for (let x = 0; x < 81; x += 1) {
            const pixel = png.pixel(x, y)
            if (pixel[3] > 100) {
              opaque += 1
              if (x < minX) minX = x
              if (x > maxX) maxX = x
              if (y < minY) minY = y
              if (y > maxY) maxY = y
            }
            if (colorClose(pixel, active ? activeColor : inactiveColor, 40)) {
              colorPixels += 1
            }
          }
        }
        assert.ok(opaque > 150, name + ' 有效像素过少: ' + opaque)
        assert.ok(colorPixels > 60, name + ' 主色像素过少: ' + colorPixels)
        const centerX = (minX + maxX + 1) / 2
        const centerY = (minY + maxY + 1) / 2
        assert.ok(Math.abs(centerX - 40.5) <= 4.5, name + ' 水平视觉中心偏移: ' + centerX)
        assert.ok(Math.abs(centerY - 40.5) <= 4.5, name + ' 垂直视觉中心偏移: ' + centerY)
        iconSummary.push({ name, width: 81, height: 81, transparent: true, opaquePixels: opaque, center: [centerX, centerY] })
      })
    })
    staticChecks.icons = iconSummary
  })

  record('旧页面路由与参数协议保持、无新增伪造 API 或重复请求层', () => {
    assert.ok(readText('pages/detail/detail.js').includes('options.examId'), 'detail examId 参数协议丢失')
    assert.ok(readText('pages/answer/answer.js').includes('options.recordId'), 'answer recordId 参数协议丢失')
    assert.ok(readText('pages/result/result.js').includes('options.recordId'), 'result recordId 参数协议丢失')
    assert.ok(readText('pages/review/review.js').includes('options.recordId'), 'review recordId 参数协议丢失')
    const answerSource = readText('pages/answer/answer.js')
    assert.ok(answerSource.includes('attempt < 3'), 'answer 保存重试逻辑被破坏')
    assert.ok(answerSource.includes('1500'), 'answer 保存重试间隔被破坏')
    assert.ok(answerSource.includes('saveAnswers'), 'answer 保存接口调用丢失')

    const jsFiles = []
    function walk(dir) {
      fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) walk(full)
        else if (entry.name.endsWith('.js')) jsFiles.push(full)
      })
    }
    walk(MP)
    jsFiles.forEach((file) => {
      const source = fs.readFileSync(file, 'utf8')
      const rel = path.relative(MP, file).replace(/\\/g, '/')
      assert.ok(source.indexOf('/api/student/overview') < 0, '发现不允许的 overview API: ' + rel)
      assert.ok(source.indexOf('/api/announcements') < 0, '发现不存在的公告 API: ' + rel)
      if (rel !== 'utils/request.js') {
        assert.ok(source.indexOf('wx.request(') < 0, '页面/模块不得绕过 utils/request.js: ' + rel)
        assert.ok(!/Authorization\s*:/.test(source), '不得在页面/模块散落 Token 注入: ' + rel)
      }
    })
    assert.ok(readText('utils/api.js').includes('function getMe()'))
    assert.ok(readText('utils/api.js').includes("url: '/api/auth/me'"))
    assert.ok(readText('utils/api.js').includes('function logout()'))
    assert.ok(readText('utils/api.js').includes("url: '/api/auth/logout'"))
    const messagesSource = readText('pages/messages/messages.js')
    assert.ok(messagesSource.indexOf('/api/') < 0, '消息页不应调用不存在的接口')
    assert.ok(messagesSource.indexOf('require(') < 0 || messagesSource.indexOf('api') < 0, '消息页不应依赖 API 模块')
  })

  // ---------- 3. auth / request / api ----------
  record('auth.requireLogin：无 Token 清理会话并跳登录，有 Token 放行', () => {
    const ctx = createCtx({ pages: [{ route: 'pages/hall/hall' }] })
    const { auth } = loadAuthAndRequest(ctx)
    assert.strictEqual(auth.requireLogin(), false)
    assert.deepStrictEqual(ctx.calls.reLaunch, ['/pages/login/login'])
    auth.resetRedirectState()

    const ctx2 = createCtx({
      storage: { easyexam_token: 'token-1', easyexam_user: { username: 'student01' } },
      pages: [{ route: 'pages/hall/hall' }]
    })
    const loaded2 = loadAuthAndRequest(ctx2)
    assert.strictEqual(loaded2.auth.requireLogin(), true)
    assert.strictEqual(ctx2.calls.reLaunch.length, 0)
  })

  record('auth 并发 401 单次跳登录、登录页不重复重定向', () => {
    const ctx = createCtx({
      storage: { easyexam_token: 'token-1', easyexam_user: { username: 'student01' } },
      pages: [{ route: 'pages/hall/hall' }]
    })
    const { auth } = loadAuthAndRequest(ctx)
    assert.strictEqual(auth.handleUnauthorized(), true)
    assert.strictEqual(auth.handleUnauthorized(), false)
    assert.strictEqual(ctx.calls.reLaunch.length, 1)
    assert.strictEqual(ctx.store.easyexam_token, undefined)
    assert.strictEqual(ctx.store.easyexam_user, undefined)

    ctx.pages = [{ route: 'pages/login/login' }]
    assert.strictEqual(auth.isLoginPage(), true)
    auth.handleUnauthorized()
    assert.strictEqual(ctx.calls.reLaunch.length, 1)
    assert.strictEqual(auth.requireLogin(), false)
    assert.strictEqual(ctx.calls.reLaunch.length, 1)
    auth.resetRedirectState()
  })

  record('auth.setSession / clearSession 保留原存储键并兼容旧流程', () => {
    const ctx = createCtx({ pages: [{ route: 'pages/login/login' }] })
    const { auth } = loadAuthAndRequest(ctx)
    auth.setSession({ token: 'abc', user: { id: 2, role: 'STUDENT' } })
    assert.strictEqual(ctx.store.easyexam_token, 'abc')
    assert.deepStrictEqual(ctx.store.easyexam_user, { id: 2, role: 'STUDENT' })
    auth.setUser({ id: 2, username: 'student01', role: 'STUDENT' })
    assert.strictEqual(auth.getUser().username, 'student01')
    auth.clearSession()
    assert.strictEqual(auth.getToken(), '')
    assert.strictEqual(auth.getUser(), null)
    assert.throws(() => auth.setSession({ user: {} }), /缺少令牌/)
  })

  async function testRequestSuccess() {
    const ctx = createCtx({ storage: { easyexam_token: 'token-abc' } })
    const { request } = loadAuthAndRequest(ctx)
    let captured = null
    ctx.wx.request = (opts) => {
      captured = opts
      opts.success({ statusCode: 200, data: { code: 0, message: 'OK', data: { id: 2 } } })
    }
    const result = await request({ url: '/api/auth/me' })
    assert.strictEqual(result.data.id, 2)
    assert.strictEqual(captured.url, 'http://127.0.0.1:8080/api/auth/me')
    assert.strictEqual(captured.method, 'GET')
    assert.strictEqual(captured.header.Authorization, 'Bearer token-abc')
    assert.strictEqual(captured.timeout, 10000)
  }
  await recordAsync('request 注入 Token 并解析 code=0 响应', testRequestSuccess)

  async function testErrorMapping() {
    const ctx = createCtx({ pages: [{ route: 'pages/home/home' }] })
    const { request } = loadAuthAndRequest(ctx)
    const cases = [
      { status: 400, body: { code: 400, message: '标题不能为空' }, expected: '标题不能为空' },
      { status: 403, body: { code: 403 }, expected: '无权访问该内容' },
      { status: 404, body: { code: 404 }, expected: '请求的内容不存在' },
      { status: 409, body: { code: 409 }, expected: '当前操作与业务状态冲突' },
      { status: 500, body: { code: 500 }, expected: '服务器开小差了，请稍后重试' },
      { status: 503, body: { code: 503 }, expected: '服务器开小差了，请稍后重试' }
    ]
    for (const item of cases) {
      ctx.wx.request = (opts) => {
        opts.success({ statusCode: item.status, data: item.body })
      }
      const error = await rejected(request({ url: '/api/test' }), (err) => err.statusCode === item.status, 'HTTP ' + item.status)
      assert.strictEqual(error.message, item.expected)
    }
    ctx.wx.request = (opts) => opts.fail({ errMsg: 'request:fail timeout' })
    const timeoutError = await rejected(request({ url: '/api/test' }), (err) => err.timeout === true, '超时')
    assert.strictEqual(timeoutError.network, true)
    assert.strictEqual(timeoutError.message, '网络连接超时，请检查网络后重试')
    ctx.wx.request = (opts) => opts.fail({ errMsg: 'request:fail' })
    const networkError = await rejected(request({ url: '/api/test' }), (err) => err.network === true && !err.timeout, '网络失败')
    assert.strictEqual(networkError.message, '网络连接失败，请检查网络或服务是否可用')
  }
  await recordAsync('request 统一错误语义：400/403/404/409/5xx/超时/断网', testErrorMapping)

  async function testRequest401() {
    const ctx = createCtx({
      storage: { easyexam_token: 'token-1', easyexam_user: { username: 'student01' } },
      pages: [{ route: 'pages/hall/hall' }]
    })
    const { request, auth } = loadAuthAndRequest(ctx)
    ctx.wx.request = (opts) => opts.success({ statusCode: 401, data: { code: 401, message: '登录已失效，请重新登录' } })
    const error = await rejected(request({ url: '/api/student/exams' }), (err) => err.statusCode === 401, '401')
    assert.strictEqual(error.handled401, true)
    assert.strictEqual(ctx.store.easyexam_token, undefined)
    assert.strictEqual(ctx.store.easyexam_user, undefined)
    assert.deepStrictEqual(ctx.calls.reLaunch, ['/pages/login/login'])
    auth.resetRedirectState()
  }
  await recordAsync('request 401 统一清理本地登录态并跳转登录页', testRequest401)

  async function testConcurrent401() {
    const ctx = createCtx({
      storage: { easyexam_token: 'token-1', easyexam_user: { username: 'student01' } },
      pages: [{ route: 'pages/profile/profile' }]
    })
    const { request, auth } = loadAuthAndRequest(ctx)
    const pending = []
    ctx.wx.request = (opts) => pending.push(opts)
    const promises = [
      request({ url: '/api/auth/me' }),
      request({ url: '/api/student/exams?page=1&size=20' }),
      request({ url: '/api/student/history?page=1&size=30' })
    ]
    assert.strictEqual(pending.length, 3)
    pending.forEach((opts) => opts.success({ statusCode: 401, data: { code: 401, message: '登录已失效' } }))
    const settled = await Promise.allSettled(promises)
    assert.ok(settled.every((item) => item.status === 'rejected'))
    assert.deepStrictEqual(ctx.calls.reLaunch, ['/pages/login/login'], '并发 401 应只触发一次 reLaunch')
    assert.strictEqual(ctx.store.easyexam_token, undefined)
    auth.resetRedirectState()
  }
  await recordAsync('并发 401 不产生重复登录页跳转', testConcurrent401)

  async function test401OnLoginPage() {
    const ctx = createCtx({ pages: [{ route: 'pages/login/login' }] })
    const { request } = loadAuthAndRequest(ctx)
    ctx.wx.request = (opts) => opts.success({ statusCode: 401, data: { code: 401, message: '用户名或密码错误' } })
    const error = await rejected(request({ url: '/api/auth/login', method: 'POST', data: {} }), (err) => err.statusCode === 401, '登录失败 401')
    assert.strictEqual(error.message, '用户名或密码错误')
    assert.strictEqual(ctx.calls.reLaunch.length, 0, '登录页自身 401 不应再次跳转登录页')
  }
  await recordAsync('登录页自身 401 不重复重定向并保留业务文案', test401OnLoginPage)

  async function testApiEndpoints() {
    const ctx = createCtx({ storage: { easyexam_token: 'token-abc' }, pages: [{ route: 'pages/home/home' }] })
    loadAuthAndRequest(ctx)
    const api = require(path.join(MP, 'utils', 'api.js'))
    const captured = []
    ctx.wx.request = (opts) => {
      captured.push({ url: opts.url, method: opts.method, data: opts.data, header: opts.header })
      opts.success({ statusCode: 200, data: { code: 0, message: 'OK', data: {} } })
    }
    await api.login('student01', 'secret')
    await api.getMe()
    await api.logout()
    await api.listExams(2, 5)
    await api.examDetail(9)
    await api.startExam(9)
    await api.getRecord(21)
    await api.saveAnswers(21, [{ questionId: 1, answer: 'A' }])
    await api.submitExam(21)
    await api.getResult(21)
    await api.getReview(21)
    await api.history(1, 30)

    const brief = captured.map((item) => item.method + ' ' + item.url.replace('http://127.0.0.1:8080', ''))
    assert.deepStrictEqual(brief, [
      'POST /api/auth/login',
      'GET /api/auth/me',
      'POST /api/auth/logout',
      'GET /api/student/exams?page=2&size=5',
      'GET /api/student/exams/9',
      'POST /api/student/exams/9/start',
      'GET /api/student/exam-records/21',
      'PUT /api/student/exam-records/21/answers',
      'POST /api/student/exam-records/21/submit',
      'GET /api/student/exam-records/21/result',
      'GET /api/student/exam-records/21/review',
      'GET /api/student/history?page=1&size=30'
    ])
    assert.deepStrictEqual(captured[7].data, { answers: [{ questionId: 1, answer: 'A' }] })
    assert.strictEqual(captured[1].header.Authorization, 'Bearer token-abc')
  }
  await recordAsync('utils/api.js 复用 request 层且原接口路径/方法保持兼容', testApiEndpoints)

  // ---------- 4. format / calendar ----------
  record('format 状态映射符合 A2-PRE-1 发布状态约定（不泄露未发布分数）', () => {
    clearMpCache()
    const format = require(path.join(MP, 'utils', 'format.js'))
    assert.strictEqual(format.stateLabel('AVAILABLE'), '可参加')
    assert.strictEqual(format.stateLabel('IN_PROGRESS'), '进行中')
    assert.strictEqual(format.stateClass('AVAILABLE'), 'state-ready')
    assert.strictEqual(format.examScoreState({ state: 'AVAILABLE', releaseStatus: 'PUBLISHED' }), null)
    assert.strictEqual(format.examScoreState({ state: 'SUBMITTED', gradingStatus: 'PENDING_MANUAL', releaseStatus: 'NOT_READY' }).text, '待阅卷')
    assert.strictEqual(format.examScoreState({ state: 'SUBMITTED', gradingStatus: 'GRADING', releaseStatus: 'READY' }).text, '阅卷中')
    assert.strictEqual(format.examScoreState({ state: 'SUBMITTED', gradingStatus: 'AUTO_COMPLETED', releaseStatus: 'READY' }).text, '待发布')
    assert.strictEqual(format.examScoreState({ state: 'SUBMITTED', gradingStatus: 'AUTO_COMPLETED', releaseStatus: 'PUBLISHED' }).text, '已出分')
    const scoreStateKeys = Object.keys(format.scoreState({ releaseStatus: 'PUBLISHED' })).sort()
    assert.deepStrictEqual(scoreStateKeys, ['className', 'text'], 'scoreState 只能返回文案与样式，不得带分数字段')
    assert.strictEqual(format.roleLabel('STUDENT'), '学生')
  })

  record('calendar 纯逻辑：日期范围标记、月切换、默认月份、日期文案', () => {
    clearMpCache()
    const calendar = require(path.join(MP, 'utils', 'calendar.js'))
    const map = calendar.buildMarkedMap([
      { examId: 1, startTime: '2026-12-30T10:00:00', endTime: '2027-01-02T09:00:00' },
      { examId: 2, startTime: '2026-12-16T09:00:00', endTime: '2026-12-16T11:00:00' },
      { examId: 3, startTime: 'bad-time', endTime: '2026-12-20T11:00:00' },
      { examId: 4, startTime: '2026-12-25T09:00:00', endTime: '2026-12-20T11:00:00' }
    ])
    assert.deepStrictEqual(map['2026-12-30'], [1])
    assert.deepStrictEqual(map['2026-12-31'], [1])
    assert.deepStrictEqual(map['2027-01-01'], [1])
    assert.deepStrictEqual(map['2027-01-02'], [1])
    assert.deepStrictEqual(map['2026-12-16'], [2])
    assert.deepStrictEqual(map['2026-12-25'], [4], '结束早于开始时仅标记开始日期')
    assert.strictEqual(Object.keys(map).some((key) => key.indexOf('bad') === 0), false)
    assert.strictEqual(calendar.firstMarkedDateInMonth(map, 2026, 12), '2026-12-16')
    assert.strictEqual(calendar.firstMarkedDateInMonth(map, 2027, 1), '2027-01-01')
    assert.strictEqual(calendar.firstMarkedDateInMonth(map, 2026, 11), '')

    const cells = calendar.buildMonthCells(2026, 12, map, '2026-12-16', '2026-12-16')
    assert.strictEqual(cells.length % 7, 0)
    const day16 = cells.find((cell) => cell.key === '2026-12-16')
    assert.strictEqual(day16.selected, true)
    assert.strictEqual(day16.isToday, true)
    assert.strictEqual(day16.hasExam, true)
    assert.strictEqual(day16.examCount, 1)
    const day17 = cells.find((cell) => cell.key === '2026-12-17')
    assert.strictEqual(day17.hasExam, false)
    assert.strictEqual(cells.filter((cell) => cell.empty).length, cells.length - 31)

    assert.deepStrictEqual(calendar.shiftMonth(2026, 12, 1), { year: 2027, month: 1 })
    assert.deepStrictEqual(calendar.shiftMonth(2027, 1, -1), { year: 2026, month: 12 })
    assert.deepStrictEqual(calendar.pickDefaultMonth([{ examId: 1, startTime: '2027-02-03T09:00:00', endTime: '2027-02-03T10:00:00' }], new Date(2026, 11, 16)), { year: 2027, month: 2 })
    assert.deepStrictEqual(calendar.pickDefaultMonth([{ examId: 2, startTime: '2026-12-16T09:00:00', endTime: '2026-12-16T10:00:00' }], new Date(2026, 11, 16)), { year: 2026, month: 12 })
    assert.strictEqual(calendar.formatDateLabel('2026-12-16'), '2026年12月16日 周三')
    assert.strictEqual(calendar.parseDateTime('2026-02-30T09:00:00'), null)
  })

  // ---------- 5. 页面逻辑 ----------
  const studentCached = { id: 2, username: 'student01', realName: '李同学', role: 'STUDENT' }
  const baseStorage = { easyexam_token: 'token-ui-test', easyexam_user: studentCached }

  function sampleExamRecords() {
    return [
      { examId: 1, title: '可参加考试', subjectName: 'Vue', paperTitle: 'Vue 期末考试', state: 'AVAILABLE', startTime: '2026-12-18T09:00:00', endTime: '2026-12-18T11:00:00', durationMinutes: 60, totalScore: 100, questionCount: 5, recordId: null },
      { examId: 2, title: '进行中考试', subjectName: '小程序', paperTitle: '小程序实验卷', state: 'IN_PROGRESS', startTime: '2026-12-16T09:00:00', endTime: '2026-12-16T18:00:00', durationMinutes: 90, totalScore: 50, questionCount: 4, recordId: 101 },
      { examId: 3, title: '已出分考试', subjectName: 'Vue', paperTitle: 'Vue 阶段卷', state: 'SUBMITTED', startTime: '2026-12-12T09:00:00', endTime: '2026-12-12T11:00:00', durationMinutes: 60, totalScore: 100, questionCount: 5, recordId: 102, gradingStatus: 'AUTO_COMPLETED', releaseStatus: 'PUBLISHED' },
      { examId: 4, title: '待阅卷考试', subjectName: '小程序', paperTitle: '小程序综合卷', state: 'SUBMITTED', startTime: '2026-12-11T09:00:00', endTime: '2026-12-11T11:00:00', durationMinutes: 60, totalScore: 100, questionCount: 5, recordId: 103, gradingStatus: 'PENDING_MANUAL', releaseStatus: 'NOT_READY' },
      { examId: 5, title: '已结束考试', subjectName: 'Vue', paperTitle: '旧卷', state: 'ENDED', startTime: '2026-12-01T09:00:00', endTime: '2026-12-01T11:00:00', durationMinutes: 60, totalScore: 100, questionCount: 5, recordId: null },
      { examId: 6, title: '另一场可参加考试', subjectName: 'Vue', paperTitle: '补考卷', state: 'AVAILABLE', startTime: '2026-12-20T09:00:00', endTime: '2026-12-20T11:00:00', durationMinutes: 45, totalScore: 50, questionCount: 3, recordId: null }
    ]
  }

  async function testHomeData() {
    const ctx = createCtx({ storage: baseStorage, pages: [{ route: 'pages/home/home' }] })
    const calls = { me: 0, examsArgs: null, historyArgs: null }
    const overrides = {
      getMe: () => {
        calls.me += 1
        return Promise.resolve({ code: 0, data: studentCached })
      },
      listExams: (page, size) => {
        calls.examsArgs = [page, size]
        return Promise.resolve({ code: 0, data: { total: 43, records: sampleExamRecords() } })
      },
      history: (page, size) => {
        calls.historyArgs = [page, size]
        return Promise.resolve({
          code: 0,
          data: {
            total: 29,
            records: [
              { recordId: 102, examTitle: '已出分考试', status: 'SUBMITTED', gradingStatus: 'AUTO_COMPLETED', releaseStatus: 'PUBLISHED', submitTime: '2026-12-12T10:30:00' },
              { recordId: 103, examTitle: '待阅卷考试', status: 'SUBMITTED', gradingStatus: 'PENDING_MANUAL', releaseStatus: 'NOT_READY', submitTime: '2026-12-11T10:30:00' }
            ]
          }
        })
      }
    }
    const { config, auth } = loadPage('pages/home/home.js', ctx, overrides)
    const page = instantiate(config)
    page.onLoad()
    await page.onShow()

    assert.strictEqual(calls.me, 1)
    assert.deepStrictEqual(calls.examsArgs, [1, 20])
    assert.deepStrictEqual(calls.historyArgs, [1, 30])
    assert.strictEqual(page.data.loading, false)
    assert.strictEqual(page.data.hasLoaded, true)
    assert.strictEqual(page.data.error, '')
    assert.strictEqual(page.data.displayName, '李同学')
    assert.strictEqual(page.data.roleLabel, '学生')
    assert.strictEqual(page.data.username, '账号 student01')
    assert.strictEqual(page.data.recentExams.length, 4)
    assert.deepStrictEqual(page.data.summary, { availableCount: 2, inProgressCount: 1, submittedCount: 2 })
    assert.strictEqual(page.data.examsTotal, 43)
    assert.strictEqual(page.data.historyTotal, 29)
    assert.strictEqual(page.data.historySummaryText, '共 29 条历史记录')
    assert.ok(page.data.scopeNote.includes('6'))
    assert.strictEqual(page.data.recentExams[2].scoreStateText, '已出分')
    assert.strictEqual(page.data.recentExams[3].scoreStateText, '待阅卷')
    assert.ok(page.data.recentExams[0].title === '可参加考试')

    page.openExam({ currentTarget: { dataset: { id: 1 } } })
    page.goHall()
    page.goLearning()
    page.goHistory()
    page.goCalendar()
    page.goProfile()
    assert.deepStrictEqual(ctx.calls.navigateTo, ['/pages/detail/detail?examId=1', '/pages/history/history', '/pages/exam-calendar/exam-calendar'])
    assert.deepStrictEqual(ctx.calls.switchTab, ['/pages/hall/hall', '/pages/learning-center/learning-center', '/pages/profile/profile'])

    page.onPullDownRefresh()
    await flushTimes(3)
    assert.strictEqual(ctx.calls.stopPullDownRefresh, 1)
    assert.strictEqual(calls.me, 2)
    auth.resetRedirectState()
  }
  await recordAsync('首页：并行调用 me/exams(1,20)/history(1,30)，真实聚合且交互跳转正确', testHomeData)

  async function testHomeErrorAndRetry() {
    const ctx = createCtx({ storage: baseStorage, pages: [{ route: 'pages/home/home' }] })
    let fail = true
    const overrides = {
      getMe: () => Promise.resolve({ code: 0, data: studentCached }),
      listExams: () => fail
        ? Promise.reject(Object.assign(new Error('考试服务不可用'), { statusCode: 500 }))
        : Promise.resolve({ code: 0, data: { total: 1, records: sampleExamRecords().slice(0, 1) } }),
      history: () => Promise.resolve({ code: 0, data: { total: 0, records: [] } })
    }
    const { config } = loadPage('pages/home/home.js', ctx, overrides)
    const page = instantiate(config)
    page.onLoad()
    await page.onShow()
    assert.strictEqual(page.data.error, '考试服务不可用')
    assert.strictEqual(page.data.loading, false)
    assert.strictEqual(page.data.recentExams.length, 0)
    assert.ok(!page.data.summary || page.data.summary.availableCount === 0, '错误状态不得展示伪造统计')

    fail = false
    page.onRetry()
    await flushTimes(3)
    assert.strictEqual(page.data.error, '')
    assert.strictEqual(page.data.hasLoaded, true)
    assert.strictEqual(page.data.recentExams.length, 1)
    assert.strictEqual(page.data.scopeNote, '基于已加载的最近 1 场考试')
  }
  await recordAsync('首页：接口失败展示真实错误与重试入口，不静默显示 0', testHomeErrorAndRetry)

  async function testTabLoginGuards() {
    const tabs = [
      { route: 'pages/home/home', file: 'pages/home/home.js' },
      { route: 'pages/hall/hall', file: 'pages/hall/hall.js' },
      { route: 'pages/learning-center/learning-center', file: 'pages/learning-center/learning-center.js' },
      { route: 'pages/messages/messages', file: 'pages/messages/messages.js' },
      { route: 'pages/profile/profile', file: 'pages/profile/profile.js' }
    ]
    for (const tab of tabs) {
      const ctx = createCtx({ pages: [{ route: tab.route }] })
      const { config, auth } = loadPage(tab.file, ctx)
      const page = instantiate(config)
      page.onShow()
      assert.deepStrictEqual(ctx.calls.reLaunch, ['/pages/login/login'], tab.route + ' 未登录时必须跳转登录页')
      auth.resetRedirectState()
    }
  }
  await recordAsync('五个 Tab 页面 onShow 均校验登录态，未登录跳转登录页', testTabLoginGuards)

  async function testLoginFlow() {
    let loginCalls = 0
    const ctx = createCtx({ pages: [{ route: 'pages/login/login' }] })
    const overrides = {
      login: (username, password) => {
        loginCalls += 1
        assert.strictEqual(username, 'student01')
        assert.strictEqual(password, 'pw')
        return Promise.resolve({ code: 0, data: { token: 'fresh-token', user: { id: 2, username: 'student01', realName: '李同学', role: 'STUDENT' } } })
      }
    }
    const { config } = loadPage('pages/login/login.js', ctx, overrides)
    const page = instantiate(config)
    page.data.username = 'student01'
    page.data.password = 'pw'
    page.submit()
    page.submit()
    await flushTimes(3)
    assert.strictEqual(loginCalls, 1, '登录中重复点击不应重复提交')
    assert.strictEqual(ctx.store.easyexam_token, 'fresh-token')
    assert.deepStrictEqual(ctx.calls.switchTab, ['/pages/home/home'])

    const ctxToken = createCtx({ storage: { easyexam_token: 'existing' }, pages: [{ route: 'pages/login/login' }] })
    const loadedToken = loadPage('pages/login/login.js', ctxToken)
    const loginWithToken = instantiate(loadedToken.config)
    loginWithToken.onLoad()
    assert.deepStrictEqual(ctxToken.calls.switchTab, ['/pages/home/home'])
    assert.strictEqual(ctxToken.calls.reLaunch.length, 0)

    const ctxTeacher = createCtx({ pages: [{ route: 'pages/login/login' }] })
    const loadedTeacher = loadPage('pages/login/login.js', ctxTeacher, {
      login: () => Promise.resolve({ code: 0, data: { token: 'teacher-token', user: { role: 'TEACHER' } } })
    })
    const teacherPage = instantiate(loadedTeacher.config)
    teacherPage.data.username = 'teacher01'
    teacherPage.data.password = 'pw'
    teacherPage.submit()
    await flushTimes(3)
    assert.strictEqual(teacherPage.data.error, '该账号不是学生账号')
    assert.strictEqual(ctxTeacher.store.easyexam_token, undefined)
    assert.strictEqual(ctxTeacher.calls.switchTab.length, 0)
  }
  await recordAsync('登录页：成功后进入 home、已登录不循环、非学生账号拦截、防重复提交', testLoginFlow)

  record('index 旧入口兼容：按登录态跳 home 或 login', () => {
    const ctxToken = createCtx({ storage: { easyexam_token: 't' }, pages: [{ route: 'pages/index/index' }] })
    const loadedToken = loadPage('pages/index/index.js', ctxToken)
    instantiate(loadedToken.config).onLoad()
    assert.deepStrictEqual(ctxToken.calls.switchTab, ['/pages/home/home'])

    const ctxAnon = createCtx({ pages: [{ route: 'pages/index/index' }] })
    const loadedAnon = loadPage('pages/index/index.js', ctxAnon)
    instantiate(loadedAnon.config).onLoad()
    assert.deepStrictEqual(ctxAnon.calls.reLaunch, ['/pages/login/login'])
    loadedAnon.auth.resetRedirectState()
  })

  async function testHall() {
    const ctx = createCtx({ storage: baseStorage, pages: [{ route: 'pages/hall/hall' }] })
    const overrides = {
      listExams: () => Promise.resolve({ code: 0, data: { total: 3, records: sampleExamRecords().slice(0, 3) } })
    }
    const { config } = loadPage('pages/hall/hall.js', ctx, overrides)
    const page = instantiate(config)
    await page.onShow()
    assert.strictEqual(page.data.loading, false)
    assert.strictEqual(page.data.total, 3)
    assert.strictEqual(page.data.exams.length, 3)
    assert.strictEqual(page.data.exams[0].stateLabel, '可参加')
    assert.strictEqual(page.data.exams[1].actionLabel, '继续答题')
    assert.strictEqual(page.data.exams[2].scoreStateText, '已出分')

    page.openExam({ currentTarget: { dataset: { id: 1 } } })
    page.openExam({ currentTarget: { dataset: { id: 2 } } })
    page.openExam({ currentTarget: { dataset: { id: 3 } } })
    page.goHistory()
    assert.deepStrictEqual(ctx.calls.navigateTo, [
      '/pages/detail/detail?examId=1',
      '/pages/answer/answer?recordId=101',
      '/pages/result/result?recordId=102',
      '/pages/history/history'
    ])
    page.onPullDownRefresh()
    await flushTimes(3)
    assert.strictEqual(ctx.calls.stopPullDownRefresh, 1)
  }
  await recordAsync('考试 Tab：保留大厅列表/状态/详情/继续/成绩入口与下拉刷新', testHall)

  async function testHallErrorState() {
    const ctx = createCtx({ storage: baseStorage, pages: [{ route: 'pages/hall/hall' }] })
    let fail = true
    const overrides = {
      listExams: () => fail
        ? Promise.reject(Object.assign(new Error('考试列表暂时不可用'), { statusCode: 500 }))
        : Promise.resolve({ code: 0, data: { total: 1, records: sampleExamRecords().slice(0, 1) } })
    }
    const { config } = loadPage('pages/hall/hall.js', ctx, overrides)
    const page = instantiate(config)
    await page.onShow()
    assert.strictEqual(page.data.error, '考试列表暂时不可用')
    fail = false
    page.onRetry()
    await flushTimes(3)
    assert.strictEqual(page.data.error, '')
    assert.strictEqual(page.data.exams.length, 1)
  }
  await recordAsync('考试 Tab：加载失败展示错误重试并可恢复', testHallErrorState)

  async function testLearning() {
    const ctx = createCtx({ storage: baseStorage, pages: [{ route: 'pages/learning-center/learning-center' }] })
    let historyArgs = null
    const overrides = {
      history: (page, size) => {
        historyArgs = [page, size]
        return Promise.resolve({
          code: 0,
          data: {
            total: 29,
            records: [
              { recordId: 102, examTitle: '已出分考试', status: 'SUBMITTED', gradingStatus: 'AUTO_COMPLETED', releaseStatus: 'PUBLISHED', submitTime: '2026-12-12T10:30:00' },
              { recordId: 103, examTitle: '待阅卷考试', status: 'SUBMITTED', gradingStatus: 'PENDING_MANUAL', releaseStatus: 'NOT_READY', submitTime: '2026-12-11T10:30:00' },
              { recordId: 104, examTitle: '超时考试', status: 'TIMEOUT_SUBMITTED', gradingStatus: 'AUTO_COMPLETED', releaseStatus: 'PUBLISHED', submitTime: '2026-12-10T10:30:00' }
            ]
          }
        })
      }
    }
    const { config } = loadPage('pages/learning-center/learning-center.js', ctx, overrides)
    const page = instantiate(config)
    await page.onShow()
    assert.deepStrictEqual(historyArgs, [1, 3])
    assert.strictEqual(page.data.records.length, 3)
    assert.strictEqual(page.data.records[0].scoreStateText, '已出分')
    assert.strictEqual(page.data.records[1].scoreStateText, '待阅卷')
    assert.strictEqual(page.data.records[2].statusLabel, '超时交卷')
    page.goHistory()
    page.openRecord({ currentTarget: { dataset: { id: 102 } } })
    page.showBuilding()
    assert.deepStrictEqual(ctx.calls.navigateTo, ['/pages/history/history', '/pages/result/result?recordId=102'])
    assert.ok(ctx.calls.showToast[0].title.includes('功能建设中'))
    const wxml = readText('pages/learning-center/learning-center.wxml')
    assert.ok(wxml.includes('错题本') && wxml.includes('学习记录') && wxml.includes('功能建设中'))
    assert.deepStrictEqual(Object.keys(page.data).sort(), ['error', 'loading', 'records', 'user'], '学习页不得持有伪造的错题数量/掌握程度等统计数据')
  }
  await recordAsync('学习 Tab：接入真实 history(1,3) 入口，错题本/学习记录仅建设占位', testLearning)

  record('消息 Tab：不调接口、不伪造消息，展示真实空状态并预留列表结构', () => {
    const ctx = createCtx({ storage: baseStorage, pages: [{ route: 'pages/messages/messages' }] })
    const { config } = loadPage('pages/messages/messages.js', ctx)
    const page = instantiate(config)
    page.onShow()
    assert.deepStrictEqual(page.data.messages, [])
    assert.strictEqual(ctx.calls.request.length, 0)
    const wxml = readText('pages/messages/messages.wxml')
    assert.ok(wxml.includes('暂无消息'))
    assert.ok(wxml.includes('当前版本暂未开放通知与公告功能'))
    assert.ok(wxml.includes('wx:for="{{messages}}"'), '应保留未来消息列表接入位置')
  })

  async function testProfile() {
    const ctx = createCtx({ storage: baseStorage, pages: [{ route: 'pages/profile/profile' }] })
    const overrides = {
      getMe: () => Promise.resolve({ code: 0, data: { id: 2, username: 'student01', realName: '李同学', role: 'STUDENT' } })
    }
    const { config, api, auth } = loadPage('pages/profile/profile.js', ctx, overrides)
    const page = instantiate(config)
    await page.onShow()
    assert.strictEqual(page.data.hasUser, true)
    assert.strictEqual(page.data.loadingMe, false)
    assert.strictEqual(page.data.error, '')
    assert.strictEqual(page.data.userView.displayName, '李同学')
    assert.strictEqual(page.data.userView.realName, '李同学')
    assert.strictEqual(page.data.userView.username, 'student01')
    assert.strictEqual(page.data.userView.roleLabel, '学生')
    assert.strictEqual(page.data.userView.userId, '2')
    assert.strictEqual(ctx.store.easyexam_user.realName, '李同学')
    assert.strictEqual(JSON.stringify(page.data).toLowerCase().includes('password'), false)
    assert.strictEqual(JSON.stringify(page.data).toLowerCase().includes('token'), false)

    // getMe 失败保留缓存并显示可重试错误；重试后恢复
    api.getMe = () => Promise.reject(Object.assign(new Error('个人信息服务暂不可用'), { statusCode: 500 }))
    await page.loadMe()
    assert.strictEqual(page.data.error, '个人信息服务暂不可用')
    assert.strictEqual(page.data.hasUser, true)
    assert.strictEqual(page.data.userView.displayName, '李同学')
    api.getMe = () => Promise.resolve({ code: 0, data: { id: 2, username: 'student01', realName: '李小同', role: 'STUDENT' } })
    await page.loadMe()
    assert.strictEqual(page.data.error, '')
    assert.strictEqual(page.data.userView.displayName, '李小同')

    page.showProfileBuilding()
    page.showHelpBuilding()
    assert.ok(ctx.calls.showToast.length === 2)

    // 退出登录：防重复点击 + 调 logout + 本地清理 + 回 login
    let logoutCalls = 0
    let resolveLogout = null
    api.logout = () => {
      logoutCalls += 1
      return new Promise((resolve) => {
        resolveLogout = resolve
      })
    }
    page.logout()
    page.logout()
    assert.strictEqual(logoutCalls, 1, '退出中重复点击不应重复调用')
    assert.strictEqual(page.data.loggingOut, true)
    resolveLogout({ code: 0, data: null })
    await flushTimes(3)
    assert.strictEqual(ctx.store.easyexam_token, undefined)
    assert.strictEqual(ctx.store.easyexam_user, undefined)
    assert.deepStrictEqual(ctx.calls.reLaunch, ['/pages/login/login'])
    assert.strictEqual(page.data.loggingOut, false)
    auth.resetRedirectState()

    // logout 接口失败也必须可靠清理本地会话
    const ctx2 = createCtx({ storage: baseStorage, pages: [{ route: 'pages/profile/profile' }] })
    const loaded2 = loadPage('pages/profile/profile.js', ctx2, {
      getMe: () => Promise.resolve({ code: 0, data: studentCached }),
      logout: () => Promise.reject(Object.assign(new Error('网络连接失败'), { network: true }))
    })
    const page2 = instantiate(loaded2.config)
    await page2.onShow()
    page2.logout()
    await flushTimes(3)
    assert.strictEqual(ctx2.store.easyexam_token, undefined)
    assert.strictEqual(ctx2.store.easyexam_user, undefined)
    assert.deepStrictEqual(ctx2.calls.reLaunch, ['/pages/login/login'])
    assert.strictEqual(page2.data.loggingOut, false)
    loaded2.auth.resetRedirectState()
  }
  await recordAsync('我的 Tab：调用 me 展示真实字段、错误重试、退出调用 logout 并可靠清理本地会话', testProfile)

  function dt(year, month, day, hour) {
    const p = (n) => (n < 10 ? '0' + n : String(n))
    return year + '-' + p(month) + '-' + p(day) + 'T' + p(hour) + ':00:00'
  }

  async function testCalendarPage() {
    const now = new Date()
    const y = now.getFullYear()
    const m = now.getMonth() + 1
    const nextTotal = y * 12 + m
    const nextYear = Math.floor(nextTotal / 12)
    const nextMonth = (nextTotal % 12) + 1
    const records = [
      { examId: 101, title: '跨月考试', subjectName: 'Vue', paperTitle: '期末卷', state: 'SUBMITTED', startTime: dt(y, m, 10, 9), endTime: dt(nextYear, nextMonth, 5, 18), durationMinutes: 60, totalScore: 100, questionCount: 5, recordId: 201, gradingStatus: 'AUTO_COMPLETED', releaseStatus: 'PUBLISHED' },
      { examId: 102, title: '本月考试', subjectName: '小程序', paperTitle: '实验卷', state: 'AVAILABLE', startTime: dt(y, m, 20, 9), endTime: dt(y, m, 20, 11), durationMinutes: 45, totalScore: 50, questionCount: 3, recordId: null },
      { examId: 103, title: '下月考试', subjectName: 'Vue', paperTitle: '补考卷', state: 'IN_PROGRESS', startTime: dt(nextYear, nextMonth, 15, 9), endTime: dt(nextYear, nextMonth, 15, 11), durationMinutes: 30, totalScore: 30, questionCount: 2, recordId: 202 }
    ]
    let examsArgs = null
    const ctx = createCtx({ storage: baseStorage, pages: [{ route: 'pages/exam-calendar/exam-calendar' }] })
    const overrides = {
      listExams: (page, size) => {
        examsArgs = [page, size]
        return Promise.resolve({ code: 0, data: { total: 43, records } })
      }
    }
    const { config } = loadPage('pages/exam-calendar/exam-calendar.js', ctx, overrides)
    const page = instantiate(config)
    page.onLoad()
    await page.onShow()
    assert.deepStrictEqual(examsArgs, [1, 20])
    assert.strictEqual(page.data.loaded, true)
    assert.strictEqual(page.data.loading, false)
    assert.strictEqual(page.data.error, '')
    assert.strictEqual(page.data.total, 43)
    assert.strictEqual(page.data.scopePartial, true)
    assert.ok(page.data.scopeNote.includes('当前仅加载最近 3 场考试（共 43 场）'))
    assert.ok(page.data.scopeNote.includes('未加载的考试不会显示在日历中'))
    assert.strictEqual(page.data.year, y)
    assert.strictEqual(page.data.month, m)
    assert.strictEqual(page.data.monthLabel, y + '年' + m + '月')
    assert.strictEqual(page.data.cells.length % 7, 0)
    assert.ok(page.data.cells.some((cell) => cell.hasExam))
    assert.ok(page.data.selectedDate)
    assert.ok(page.data.selectedExams.length >= 1)
    assert.ok(page.data.selectedDateLabel)

    const pad = (n) => (n < 10 ? '0' + n : String(n))
    const day20Key = y + '-' + pad(m) + '-20'
    assert.ok(page._markedMap[day20Key].includes(102), '本月考试应标记在开始日期')
    assert.ok(page._markedMap[day20Key].includes(101), '跨月考试应覆盖开始至结束日期区间')
    const nextDay5Key = nextYear + '-' + pad(nextMonth) + '-05'
    assert.ok(page._markedMap[nextDay5Key].includes(101), '跨月考试应标记结束日期所在月日期')

    // 点击有考试日期 -> 显示当天考试 -> 点击考试进入 detail
    page.selectDate({ currentTarget: { dataset: { key: day20Key } } })
    assert.strictEqual(page.data.selectedDate, day20Key)
    assert.ok(page.data.selectedExams.some((item) => item.examId === 102), '当天考试应包含 102')
    assert.ok(page.data.selectedExams.some((item) => item.examId === 101), '当天考试应包含跨月考试 101')
    page.openExam({ currentTarget: { dataset: { id: 102 } } })
    assert.deepStrictEqual(ctx.calls.navigateTo, ['/pages/detail/detail?examId=102'])

    // 点击无考试日期 -> 当天暂无考试
    const emptyCell = page.data.cells.find((cell) => !cell.empty && !cell.hasExam)
    assert.ok(emptyCell, '当前月应存在无考试日期')
    page.selectDate({ currentTarget: { dataset: { key: emptyCell.key } } })
    assert.strictEqual(page.data.selectedDate, emptyCell.key)
    assert.strictEqual(page.data.selectedExams.length, 0)
    // 点击空白占位格不改变选中日期
    page.selectDate({ currentTarget: { dataset: { key: 'blank-0' } } })
    assert.strictEqual(page.data.selectedDate, emptyCell.key)

    // 月份切换
    page.nextMonth()
    assert.strictEqual(page.data.year, nextYear)
    assert.strictEqual(page.data.month, nextMonth)
    assert.strictEqual(page.data.monthLabel, nextYear + '年' + nextMonth + '月')
    assert.strictEqual(page.data.monthHasExam, true)
    assert.ok(page.data.selectedExams.length >= 1, '切换到有考试的月份应自动选中首个有考试日期')
    page.prevMonth()
    assert.strictEqual(page.data.year, y)
    assert.strictEqual(page.data.month, m)
    page.prevMonth()
    const prevTotal = y * 12 + (m - 1) - 1
    const prevYear = Math.floor(prevTotal / 12)
    const prevMonth = ((prevTotal % 12) + 12) % 12 + 1
    assert.strictEqual(page.data.year, prevYear)
    assert.strictEqual(page.data.month, prevMonth)
    assert.strictEqual(page.data.monthHasExam, false)
    assert.strictEqual(page.data.monthSummaryText, '本月暂无考试')
    assert.strictEqual(page.data.selectedDate, '')
    assert.strictEqual(page.data.selectedExams.length, 0)

    page.onPullDownRefresh()
    await flushTimes(3)
    assert.strictEqual(ctx.calls.stopPullDownRefresh, 1)
  }
  await recordAsync('考试日历：真实考试日期标记、月份切换、点击日期/考试、部分加载说明', testCalendarPage)

  async function testCalendarCompleteScope() {
    const now = new Date()
    const p = (n) => (n < 10 ? '0' + n : String(n))
    const y = now.getFullYear()
    const m = now.getMonth() + 1
    const records = [
      { examId: 301, title: '完整加载考试', subjectName: 'Vue', paperTitle: '卷', state: 'AVAILABLE', startTime: y + '-' + p(m) + '-10T09:00:00', endTime: y + '-' + p(m) + '-10T11:00:00', durationMinutes: 60, totalScore: 100, questionCount: 5 }
    ]
    const ctx = createCtx({ storage: baseStorage, pages: [{ route: 'pages/exam-calendar/exam-calendar' }] })
    const { config } = loadPage('pages/exam-calendar/exam-calendar.js', ctx, {
      listExams: () => Promise.resolve({ code: 0, data: { total: 1, records } })
    })
    const page = instantiate(config)
    page.onLoad()
    await page.onShow()
    assert.strictEqual(page.data.scopePartial, false)
    assert.strictEqual(page.data.scopeNote, '已加载全部 1 场考试。')
    assert.ok(page.data.selectedExams.length === 1)
    assert.strictEqual(page.data.selectedExams[0].examId, 301)
  }
  await recordAsync('考试日历：全部考试已加载时显示完整范围说明', testCalendarCompleteScope)

  async function testCalendarError() {
    const ctx = createCtx({ storage: baseStorage, pages: [{ route: 'pages/exam-calendar/exam-calendar' }] })
    let fail = true
    const { config } = loadPage('pages/exam-calendar/exam-calendar.js', ctx, {
      listExams: () => fail
        ? Promise.reject(Object.assign(new Error('日历数据服务不可用'), { statusCode: 500 }))
        : Promise.resolve({ code: 0, data: { total: 0, records: [] } })
    })
    const page = instantiate(config)
    page.onLoad()
    await page.onShow()
    assert.strictEqual(page.data.error, '日历数据服务不可用')
    fail = false
    await page.onRetry()
    assert.strictEqual(page.data.error, '')
    assert.strictEqual(page.data.loaded, true)
    assert.strictEqual(page.data.scopeNote, '已加载全部 0 场考试。')
    assert.strictEqual(page.data.monthHasExam, false)
  }
  await recordAsync('考试日历：接口失败可重试；无考试数据时展示正常空状态', testCalendarError)

  record('WXML 页面状态结构检查（首页/大厅/学习/消息/我的/日历）', () => {
    const home = readText('pages/home/home.wxml')
    assert.ok(home.includes('state="loading"') && home.includes('state="error"') && home.includes('show-retry="{{true}}"'))
    assert.ok(home.includes('bindtap="goHall"') && home.includes('bindtap="goLearning"') && home.includes('bindtap="goHistory"') && home.includes('bindtap="goCalendar"') && home.includes('bindtap="goProfile"'))
    assert.ok(home.includes('bindtap="openExam"'))
    const hall = readText('pages/hall/hall.wxml')
    assert.ok(hall.includes('state="loading"') && hall.includes('state="error"') && hall.includes('state="empty"'))
    assert.ok(hall.includes('历史考试') && hall.includes('bindtap="openExam"'))
    const profile = readText('pages/profile/profile.wxml')
    assert.ok(profile.includes('bindtap="logout"') && profile.includes('loggingOut') && profile.includes('disabled="{{loggingOut}}"'))
    assert.ok(profile.includes('个人资料') && profile.includes('设置与帮助'))
    const calendar = readText('pages/exam-calendar/exam-calendar.wxml')
    assert.ok(calendar.includes('bindtap="prevMonth"') && calendar.includes('bindtap="nextMonth"') && calendar.includes('bindtap="selectDate"'))
    assert.ok(calendar.includes('scopeNote') && calendar.includes('当天暂无考试'))
    const messages = readText('pages/messages/messages.wxml')
    assert.ok(messages.includes('state="empty"'))
  })

  const failed = results.filter((item) => item.status !== 'PASS')
  const summary = {
    status: failed.length ? 'FAIL' : 'PASS',
    total: results.length,
    passed: results.length - failed.length,
    failed: failed.length,
    finishedAt: new Date().toISOString()
  }
  const report = Object.assign({}, context, summary, { staticChecks, results })
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true })
  fs.writeFileSync(EVIDENCE_FILE, JSON.stringify(report, null, 2), 'utf8')
  console.log(JSON.stringify({
    status: summary.status,
    total: summary.total,
    passed: summary.passed,
    failed: summary.failed,
    evidenceFile: path.relative(ROOT, EVIDENCE_FILE).replace(/\\/g, '/'),
    failures: failed.map((item) => ({ name: item.name, error: item.error }))
  }, null, 2))
  if (failed.length) {
    process.exitCode = 1
  }
}

run().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
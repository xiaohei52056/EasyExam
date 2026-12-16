// V1.1 A1-3 教师端七题型题库真实 HTTP + 浏览器验收
// 用法：node scripts/verify-v11-a1-3.js
// 前置条件：后端以隔离库 easyexam_a1_3_test 运行在 127.0.0.1:8080，Vite 管理端运行在 127.0.0.1:5173。
const fs = require('fs')
const path = require('path')
const { spawn, execSync } = require('child_process')

const root = path.resolve(__dirname, '..')
const evidenceDir = path.join(root, 'docs', 'evidence', 'v11-a1-3')
const baseApi = 'http://127.0.0.1:8080'
const baseWeb = 'http://127.0.0.1:5173'
const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const debugPort = 9223
const profileDir = path.join(root, 'logs', 'chrome-a1-3-profile')
const viewport = { width: 1366, height: 768 }

const TYPE_LABELS = {
  SINGLE: '单选题',
  MULTIPLE: '多选题',
  JUDGE: '判断题',
  FILL: '填空题',
  SHORT: '简答题',
  MEDIA: '多媒体题',
  CODE: '编程题'
}
const EXPECTED_MODE = {
  SINGLE: 'AUTO',
  MULTIPLE: 'AUTO',
  JUDGE: 'AUTO',
  FILL: 'AUTO',
  SHORT: 'MANUAL',
  MEDIA: 'MANUAL',
  CODE: 'MANUAL'
}
const PREFIX = '[A1-3 验收]'
const TEST_COURSE_NAME = `${PREFIX} 七题型隔离测试课程`
const OTHER_COURSE_NAME = `${PREFIX} 非本人课程`

const QUESTION_DATA = {
  SINGLE: {
    content: `${PREFIX} 单选题：Vue 3 中用于创建响应式对象的 API 是？`,
    options: ['reactive', 'defineComponent'],
    editOptionB: 'defineComponent（已改）'
  },
  MULTIPLE: {
    content: `${PREFIX} 多选题：以下属于 Vue 3 组合式 API 的有？`,
    options: ['ref', 'computed', 'document.querySelector']
  },
  JUDGE: {
    content: `${PREFIX} 判断题：v-if 与 v-show 的渲染行为完全相同。`
  },
  FILL: {
    content: `${PREFIX} 填空题：Vue 3 使用 ______ 与 ______ 实现响应式。`,
    answers: ['Proxy', 'Proxy 对象', 'Reflect', 'Reflect API'],
    editThirdAnswer: 'ES6 Proxy'
  },
  SHORT: {
    content: `${PREFIX} 简答题：简述 Vue 3 Proxy 响应式原理及与 defineProperty 的区别。`,
    reference: 'Vue 3 使用 Proxy 拦截对象的 get/set 等操作，结合 Reflect 完成读写。\n依赖收集由 track 完成，触发更新由 trigger 完成。',
    rubricPoints: ['答出 Proxy 拦截 get/set 并说明依赖收集', '答出 defineProperty 的局限性（无法监听新增/删除属性）'],
    rubricScores: [4, 6],
    editReferenceSuffix: '\n（已修订说明：track 收集，trigger 触发更新。）',
    editFirstPoint: '答出 Proxy 拦截 get/set 并说明依赖收集（已修订）'
  },
  MEDIA: {
    content: `${PREFIX} 多媒体题：提交一段展示 Vue 页面布局与联调过程的录屏或截图。`,
    instruction: '请上传演示视频或截图，并简要说明页面布局与前后端联调步骤。'
  },
  CODE: {
    content: `${PREFIX} 编程题：实现两数之和，配置 Java/Python 模板及输入输出示例。`,
    starterCode: 'public class Main {\n  public static void main(String[] args) {\n    // 读取两个整数并输出它们的和\n  }\n}',
    examples: [
      { input: '1 2', output: '3', explanation: '返回两数之和' },
      { input: '', output: '0', explanation: '无输入边界' }
    ],
    thirdExample: { input: '5 7', output: '12', explanation: '普通样例' },
    rubric: '能正确读取输入并输出结果得满分；边界处理错误酌情扣分；不执行学生代码。'
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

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

async function api(method, urlPath, { token, body } = {}) {
  const headers = {}
  if (token) {
    headers.Authorization = `Bearer ${token}`
  }
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
  }
  const response = await fetch(`${baseApi}${urlPath}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  })
  const text = await response.text()
  let json = null
  try {
    json = JSON.parse(text)
  } catch {
    json = null
  }
  return { status: response.status, body: json, text }
}

async function login(username, password) {
  const response = await api('POST', '/api/auth/login', { body: { username, password } })
  if (response.status !== 200 || !response.body?.data?.token) {
    throw new Error(`登录失败 ${username}: HTTP ${response.status} ${JSON.stringify(response.body)}`)
  }
  return {
    token: response.body.data.token,
    user: response.body.data.user
  }
}

function questionPayload(overrides = {}) {
  return {
    subjectId: null,
    type: 'SINGLE',
    gradingMode: 'AUTO',
    content: `${PREFIX} HTTP 冒烟题`,
    options: null,
    answer: null,
    answerConfig: null,
    analysis: '',
    difficulty: 3,
    defaultScore: 5,
    status: 1,
    ...overrides
  }
}

function baseLegacyPayload(subjectId, overrides = {}) {
  return questionPayload({
    subjectId,
    type: 'SINGLE',
    gradingMode: 'AUTO',
    options: [{ key: 'A', text: '选项A' }, { key: 'B', text: '选项B' }],
    answer: 'A',
    ...overrides
  })
}

function sameJson(a, b) {
  return JSON.stringify(a) === JSON.stringify(b)
}

// ------------------------------ Chrome CDP ------------------------------

async function waitForChrome() {
  for (let i = 0; i < 50; i += 1) {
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
        for (const listener of [...this.listeners.get(message.method)]) {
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

  on(method, listener) {
    const list = this.listeners.get(method) || []
    list.push(listener)
    this.listeners.set(method, list)
    return () => {
      this.listeners.set(method, (this.listeners.get(method) || []).filter((item) => item !== listener))
    }
  }

  once(method) {
    return new Promise((resolve) => {
      const listener = (params) => {
        this.listeners.set(method, (this.listeners.get(method) || []).filter((item) => item !== listener))
        resolve(params)
      }
      this.on(method, listener)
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

async function evaluate(client, expression) {
  const result = await client.send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true
  })
  if (result.exceptionDetails) {
    const detail = result.exceptionDetails.exception?.description || result.exceptionDetails.text
    throw new Error(`页面脚本异常: ${detail}`)
  }
  return result.result?.value
}

async function waitFor(client, expression, timeout = 12000, interval = 150) {
  const start = Date.now()
  let last = null
  while (Date.now() - start < timeout) {
    try {
      const value = await evaluate(client, expression)
      if (value) {
        return value
      }
      last = value
    } catch (error) {
      last = error.message
    }
    await sleep(interval)
  }
  throw new Error(`waitFor 超时: ${expression.slice(0, 200)} (last=${JSON.stringify(last)})`)
}

async function installHelpers(client) {
  await evaluate(client, `(() => {
    const A = {};
    A.isVisible = (el) => {
      if (!el) return false;
      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 && style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity) !== 0;
    };
    A.findVisible = (sel) => Array.from(document.querySelectorAll(sel)).find(A.isVisible) || null;
    A.byTestId = (id, index = 0) => Array.from(document.querySelectorAll('[data-testid="' + id + '"]'))[index] || null;
    A.inputOf = (host) => {
      if (!host) return null;
      if (host.matches('input, textarea')) return host;
      return host.querySelector('input, textarea');
    };
    A.setValueEl = (el, value) => {
      if (!el) throw new Error('setValueEl: element null');
      const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    };
    A.set = (id, value, index = 0) => {
      const host = A.byTestId(id, index);
      if (!host) throw new Error('missing testid ' + id + ' #' + index);
      A.setValueEl(A.inputOf(host), value);
      return true;
    };
    A.setAll = (id, values) => {
      values.forEach((value, index) => A.set(id, value, index));
      return true;
    };
    A.setNumber = (id, value, index = 0) => {
      const host = A.byTestId(id, index);
      if (!host) throw new Error('missing number ' + id + ' #' + index);
      const input = A.inputOf(host);
      input.focus();
      A.setValueEl(input, String(value));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      input.blur();
      return input.value;
    };
    A.get = (id, index = 0) => {
      const input = A.inputOf(A.byTestId(id, index));
      return input ? input.value : null;
    };
    A.getMany = (id) => Array.from(document.querySelectorAll('[data-testid="' + id + '"]')).map((host) => {
      const input = A.inputOf(host);
      return input ? input.value : null;
    });
    A.click = (sel, index = 0) => {
      const all = Array.from(document.querySelectorAll(sel));
      const visible = all.filter(A.isVisible);
      const el = visible[index] || all[index];
      if (!el) throw new Error('click missing ' + sel);
      el.scrollIntoView({ block: 'center' });
      el.click();
      return true;
    };
    A.clickTestId = (id, index = 0) => {
      const el = A.byTestId(id, index);
      if (!el) throw new Error('clickTestId missing ' + id);
      el.scrollIntoView({ block: 'center' });
      el.click();
      return true;
    };
    A.dialogOpen = () => {
      const dlg = document.querySelector('.question-dialog');
      return Boolean(dlg && A.isVisible(dlg));
    };
    A.detailOpen = () => {
      const dlg = document.querySelector('.question-detail-dialog');
      return Boolean(dlg && A.isVisible(dlg));
    };
    A.rowAction = (marker, action) => {
      const rows = Array.from(document.querySelectorAll('[data-testid="question-table"] tr'));
      for (const row of rows) {
        if (!row.innerText.includes(marker)) continue;
        const btn = Array.from(row.querySelectorAll('[data-testid="' + action + '"]')).find(A.isVisible);
        if (btn) {
          btn.scrollIntoView({ block: 'center' });
          btn.click();
          return true;
        }
      }
      return false;
    };
    A.scrollForm = (testId, block = 'start') => {
      const el = document.querySelector('[data-testid="' + testId + '"]');
      if (!el) return false;
      el.scrollIntoView({ block });
      return true;
    };
    window.__a13 = A;
    return true;
  })()`)
}

async function navigate(client, url) {
  const loaded = client.once('Page.loadEventFired')
  await client.send('Page.navigate', { url })
  await Promise.race([loaded, sleep(10000)])
  await sleep(900)
  await installHelpers(client)
}

async function capture(client, name, options = {}) {
  if (options.scrollTestId) {
    await evaluate(client, `__a13.scrollForm(${JSON.stringify(options.scrollTestId)}, ${JSON.stringify(options.block || 'start')})`)
    await sleep(300)
  }
  if (options.scrollSelector) {
    await evaluate(client, `(() => { const el = document.querySelector(${JSON.stringify(options.scrollSelector)}); if (el) el.scrollIntoView({ block: ${JSON.stringify(options.block || 'start')} }); return true; })()`)
    await sleep(300)
  }
  const shot = await client.send('Page.captureScreenshot', { format: 'png', fromSurface: true })
  fs.writeFileSync(path.join(evidenceDir, name), Buffer.from(shot.data, 'base64'))
  screenshots.push(name)
}

async function selectOption(client, rootTestId, optionMatch) {
  await evaluate(client, `(() => {
    const root = document.querySelector('[data-testid="${rootTestId}"]');
    if (!root) throw new Error('select root missing: ${rootTestId}');
    const trigger = root.querySelector('.el-select__wrapper') || root;
    trigger.scrollIntoView({ block: 'center' });
    trigger.click();
    return true;
  })()`)
  await sleep(350)
  const result = await evaluate(client, `(() => {
    const items = Array.from(document.querySelectorAll('.el-select-dropdown__item')).filter(__a13.isVisible);
    const item = items.find((el) => el.innerText.includes(${JSON.stringify(optionMatch)}));
    if (!item) return { ok: false, items: items.map((el) => el.innerText) };
    item.click();
    return { ok: true };
  })()`)
  if (!result.ok) {
    throw new Error(`下拉选项未找到 ${rootTestId} -> ${optionMatch}; 可见项=${JSON.stringify(result.items)}`)
  }
  await sleep(500)
}

async function waitDialogOpen(client, mode) {
  const expectedTitle = mode === 'edit' ? '编辑题目' : '新增题目'
  await waitFor(client, `(() => {
    if (!window.__a13 || !__a13.dialogOpen()) return false;
    const title = document.querySelector('.question-dialog .el-dialog__title');
    return Boolean(title && title.innerText.includes(${JSON.stringify(expectedTitle)}));
  })()`, 10000)
  await sleep(450)
}

async function waitDialogClosed(client) {
  await waitFor(client, `!window.__a13 || !__a13.dialogOpen()`, 10000)
  await sleep(450)
}

async function openCreate(client, type) {
  await evaluate(client, `document.querySelector('[data-testid="create-question-button"]').click(); true`)
  await waitDialogOpen(client, 'create')
  await evaluate(client, `(() => {
    const input = document.querySelector('[data-testid="question-type-group"] input[value="${type}"]');
    if (!input) throw new Error('type radio missing ${type}');
    input.click();
    return true;
  })()`)
  await sleep(350)
  await waitFor(client, `__a13.findVisible('[data-testid="${type.toLowerCase()}-form"]')`, 5000)
  const subjectText = await evaluate(client, `document.querySelector('[data-testid="subject-select"]').innerText`)
  if (!subjectText.includes('七题型隔离测试课程')) {
    await selectOption(client, 'subject-select', '七题型隔离测试课程')
  }
  await evaluate(client, `(() => {
    __a13.set('content-input', ${JSON.stringify(QUESTION_DATA[type].content)});
    return true;
  })()`)
  await sleep(200)
}

async function saveQuestion(client) {
  await evaluate(client, `document.querySelector('[data-testid="save-question-button"]').click(); true`)
  const start = Date.now()
  while (Date.now() - start < 12000) {
    const state = await evaluate(client, `(() => {
      const err = __a13.findVisible('[data-testid="form-server-error"]');
      return { open: __a13.dialogOpen(), error: err ? err.innerText : '' };
    })()`)
    if (!state.open) {
      await sleep(800)
      return true
    }
    if (state.error) {
      throw new Error(`保存被拒绝或校验失败: ${state.error}`)
    }
    await sleep(200)
  }
  throw new Error('保存超时，弹窗仍未关闭')
}

async function clickRadioValue(client, groupTestId, value) {
  await evaluate(client, `(() => {
    const input = document.querySelector('[data-testid="${groupTestId}"] input[value="${value}"]');
    if (!input) throw new Error('radio missing ${groupTestId}=${value}');
    input.click();
    return true;
  })()`)
  await sleep(250)
}

async function clickCheckboxInput(client, selector) {
  await evaluate(client, `(() => {
    const input = document.querySelector(${JSON.stringify(selector)});
    if (!input) throw new Error('checkbox missing ' + ${JSON.stringify(selector)});
    input.click();
    return true;
  })()`)
  await sleep(250)
}

const PAGE_TYPES = ['SINGLE', 'MULTIPLE', 'JUDGE', 'FILL', 'SHORT', 'MEDIA', 'CODE']

async function createTypeViaUi(client, type) {
  const data = QUESTION_DATA[type]
  await openCreate(client, type)
  if (type === 'SINGLE') {
    await evaluate(client, `__a13.setAll('single-option-input', ${JSON.stringify(data.options)}); true`)
    await clickRadioValue(client, 'single-answer', 'A')
    const state = await evaluate(client, `({ options: __a13.getMany('single-option-input'), answer: (document.querySelector('[data-testid="single-answer"] input:checked') || {}).value || '' })`)
    if (!sameJson(state.options, data.options) || state.answer !== 'A') {
      throw new Error(`SINGLE 表单回读失败: ${JSON.stringify(state)}`)
    }
    await capture(client, 'create-single.png', { scrollTestId: 'single-form' })
  } else if (type === 'MULTIPLE') {
    await evaluate(client, `__a13.clickTestId('add-multiple-option'); true`)
    await sleep(300)
    await evaluate(client, `__a13.setAll('multiple-option-input', ${JSON.stringify(data.options)}); true`)
    await clickCheckboxInput(client, '[data-testid="multiple-answer"] input[value="A"]')
    await clickCheckboxInput(client, '[data-testid="multiple-answer"] input[value="B"]')
    const state = await evaluate(client, `({ options: __a13.getMany('multiple-option-input'), checked: Array.from(document.querySelectorAll('[data-testid="multiple-answer"] input:checked')).map((i) => i.value) })`)
    if (!sameJson(state.options, data.options) || !sameJson(state.checked, ['A', 'B'])) {
      throw new Error(`MULTIPLE 表单回读失败: ${JSON.stringify(state)}`)
    }
    await capture(client, 'create-multiple.png', { scrollTestId: 'multiple-form' })
  } else if (type === 'JUDGE') {
    await clickRadioValue(client, 'judge-answer', 'F')
    const checked = await evaluate(client, `(document.querySelector('[data-testid="judge-answer"] input:checked') || {}).value || ''`)
    if (checked !== 'F') {
      throw new Error(`JUDGE 表单回读失败: ${checked}`)
    }
    await capture(client, 'create-judge.png', { scrollTestId: 'judge-form' })
  } else if (type === 'FILL') {
    await evaluate(client, `__a13.clickTestId('add-fill-blank'); true`)
    await sleep(300)
    await evaluate(client, `__a13.clickTestId('add-fill-answer', 0); true`)
    await sleep(200)
    await evaluate(client, `__a13.clickTestId('add-fill-answer', 1); true`)
    await sleep(250)
    await evaluate(client, `__a13.setAll('fill-answer-input', ${JSON.stringify(data.answers)}); true`)
    await selectOption(client, 'fill-scoring', '按正确空数比例得分')
    await selectOption(client, 'fill-whitespace', '仅去除首尾空白')
    const state = await evaluate(client, `({ blanks: document.querySelectorAll('[data-blank-index]').length, answers: __a13.getMany('fill-answer-input'), text: document.querySelector('[data-testid="fill-form"]').innerText })`)
    if (state.blanks !== 2 || !sameJson(state.answers, data.answers) || !state.text.includes('按正确空数比例得分') || !state.text.includes('仅去除首尾空白')) {
      throw new Error(`FILL 表单回读失败: ${JSON.stringify(state)}`)
    }
    await capture(client, 'create-fill.png', { scrollTestId: 'fill-form' })
    await capture(client, 'fill-multiblank.png', { scrollSelector: '.blank-list' })
  } else if (type === 'SHORT') {
    await evaluate(client, `__a13.setNumber('default-score-input', 10); true`)
    await sleep(300)
    await evaluate(client, `__a13.set('short-reference-input', ${JSON.stringify(data.reference)}); true`)
    await evaluate(client, `__a13.clickTestId('add-rubric-item'); true`)
    await sleep(250)
    await evaluate(client, `__a13.clickTestId('add-rubric-item'); true`)
    await sleep(300)
    await evaluate(client, `__a13.setAll('rubric-point-input', ${JSON.stringify(data.rubricPoints)}); true`)
    await evaluate(client, `__a13.setNumber('rubric-score-input', ${data.rubricScores[0]}, 0); true`)
    await sleep(250)
    await evaluate(client, `__a13.setNumber('rubric-score-input', ${data.rubricScores[1]}, 1); true`)
    await evaluate(client, `__a13.setNumber('short-min-words', 50); true`)
    await evaluate(client, `__a13.setNumber('short-max-words', 300); true`)
    await sleep(350)
    const state = await evaluate(client, `({ reference: __a13.get('short-reference-input'), points: __a13.getMany('rubric-point-input'), scores: __a13.getMany('rubric-score-input'), min: __a13.get('short-min-words'), max: __a13.get('short-max-words'), summary: document.querySelector('[data-testid="rubric-summary"]').innerText, text: document.querySelector('[data-testid="short-form"]').innerText })`)
    const numericScores = state.scores.map((value) => Number(value))
    if (state.reference !== data.reference || !sameJson(state.points, data.rubricPoints) || !sameJson(numericScores, data.rubricScores) || Number(state.min) !== 50 || Number(state.max) !== 300 || !state.summary.includes('合计') || !state.summary.includes('题目分值 10') || state.summary.includes('不一致')) {
      throw new Error(`SHORT 表单回读失败: ${JSON.stringify(state)}`)
    }
    await capture(client, 'create-short.png', { scrollTestId: 'short-form' })
    await capture(client, 'short-rubric.png', { scrollSelector: '.rubric-list' })
  } else if (type === 'MEDIA') {
    await evaluate(client, `__a13.set('media-instruction-input', ${JSON.stringify(data.instruction)}); true`)
    await clickCheckboxInput(client, '[data-testid="media-kinds"] [data-kind="VIDEO"] input[type="checkbox"]')
    await evaluate(client, `__a13.setNumber('media-max-count', 2); true`)
    await evaluate(client, `__a13.setNumber('media-max-text-length', 300); true`)
    await evaluate(client, `(() => { const root = document.querySelector('[data-testid="media-text-required"]'); const sw = root.classList.contains('el-switch') ? root : root.querySelector('.el-switch'); sw.click(); return true; })()`)
    await sleep(350)
    const state = await evaluate(client, `(() => {
      const kinds = Array.from(document.querySelectorAll('[data-testid="media-kinds"] input:checked')).map((i) => i.value);
      const swRoot = document.querySelector('[data-testid="media-text-required"]');
      const sw = swRoot.classList.contains('el-switch') ? swRoot : swRoot.querySelector('.el-switch');
      return {
        instruction: __a13.get('media-instruction-input'),
        kinds,
        maxCount: __a13.get('media-max-count'),
        maxSize: __a13.get('media-max-size'),
        maxTextLength: __a13.get('media-max-text-length'),
        textRequired: Boolean(sw && sw.classList.contains('is-checked')),
        summary: document.querySelector('[data-testid="media-summary"]').innerText,
        fileInputs: document.querySelectorAll('input[type="file"]').length
      };
    })()`)
    if (state.instruction !== data.instruction || !sameJson(state.kinds, ['IMAGE', 'VIDEO']) || Number(state.maxCount) !== 2 || Number(state.maxSize) !== 5 || Number(state.maxTextLength) !== 300 || !state.textRequired || !state.summary.includes('最多 2 个附件') || !state.summary.includes('单文件 ≤5 MB') || !state.summary.includes('文字说明必填') || state.fileInputs !== 0) {
      throw new Error(`MEDIA 表单回读失败: ${JSON.stringify(state)}`)
    }
    await capture(client, 'create-media.png', { scrollTestId: 'media-form' })
    await capture(client, 'media-config.png', { scrollSelector: '.media-rules-card' })
  } else if (type === 'CODE') {
    await clickCheckboxInput(client, '[data-testid="code-languages"] [data-language="PYTHON"] input[type="checkbox"]')
    await evaluate(client, `__a13.set('code-starter-input', ${JSON.stringify(data.starterCode)}); true`)
    await evaluate(client, `__a13.clickTestId('add-code-example'); true`)
    await sleep(250)
    await evaluate(client, `__a13.clickTestId('add-code-example'); true`)
    await sleep(300)
    await evaluate(client, `__a13.setAll('code-example-input', ${JSON.stringify(data.examples.map((item) => item.input))}); true`)
    await evaluate(client, `__a13.setAll('code-example-output', ${JSON.stringify(data.examples.map((item) => item.output))}); true`)
    await evaluate(client, `__a13.setAll('code-example-explanation', ${JSON.stringify(data.examples.map((item) => item.explanation))}); true`)
    await evaluate(client, `__a13.set('code-rubric-input', ${JSON.stringify(data.rubric)}); true`)
    await sleep(300)
    const state = await evaluate(client, `({ languages: Array.from(document.querySelectorAll('[data-testid="code-languages"] input:checked')).map((i) => i.value), starter: __a13.get('code-starter-input'), inputs: __a13.getMany('code-example-input'), outputs: __a13.getMany('code-example-output'), explanations: __a13.getMany('code-example-explanation'), rubric: __a13.get('code-rubric-input'), buttons: Array.from(document.querySelectorAll('[data-testid="code-form"] button')).map((b) => b.innerText) })`)
    if (!sameJson(state.languages, ['JAVA', 'PYTHON']) || state.starter !== data.starterCode || !sameJson(state.inputs, data.examples.map((x) => x.input)) || !sameJson(state.outputs, data.examples.map((x) => x.output)) || !sameJson(state.explanations, data.examples.map((x) => x.explanation)) || state.rubric !== data.rubric || state.buttons.some((text) => /运行|执行代码|编译/.test(text))) {
      throw new Error(`CODE 表单回读失败: ${JSON.stringify(state)}`)
    }
    await capture(client, 'create-code.png', { scrollTestId: 'code-form' })
    await capture(client, 'code-config.png', { scrollSelector: '.io-example-list' })
  }
  await saveQuestion(client)
}

async function verifyEditFields(client, type) {
  const data = QUESTION_DATA[type]
  if (type === 'SINGLE') {
    const state = await evaluate(client, `({ content: __a13.get('content-input'), options: __a13.getMany('single-option-input'), answer: (document.querySelector('[data-testid="single-answer"] input:checked') || {}).value || '' })`)
    if (state.content !== data.content || !sameJson(state.options, data.options) || state.answer !== 'A') throw new Error(`SINGLE 编辑回显失败: ${JSON.stringify(state)}`)
  } else if (type === 'MULTIPLE') {
    const state = await evaluate(client, `({ content: __a13.get('content-input'), options: __a13.getMany('multiple-option-input'), checked: Array.from(document.querySelectorAll('[data-testid="multiple-answer"] input:checked')).map((i) => i.value) })`)
    if (state.content !== data.content || !sameJson(state.options, data.options) || !sameJson(state.checked, ['A', 'B'])) throw new Error(`MULTIPLE 编辑回显失败: ${JSON.stringify(state)}`)
  } else if (type === 'JUDGE') {
    const state = await evaluate(client, `({ content: __a13.get('content-input'), answer: (document.querySelector('[data-testid="judge-answer"] input:checked') || {}).value || '' })`)
    if (state.content !== data.content || state.answer !== 'F') throw new Error(`JUDGE 编辑回显失败: ${JSON.stringify(state)}`)
  } else if (type === 'FILL') {
    const state = await evaluate(client, `({ content: __a13.get('content-input'), blanks: document.querySelectorAll('[data-blank-index]').length, answers: __a13.getMany('fill-answer-input'), text: document.querySelector('[data-testid="fill-form"]').innerText })`)
    if (state.content !== data.content || state.blanks !== 2 || !sameJson(state.answers, data.answers) || !state.text.includes('按正确空数比例得分') || !state.text.includes('仅去除首尾空白')) throw new Error(`FILL 编辑回显失败: ${JSON.stringify(state)}`)
  } else if (type === 'SHORT') {
    const state = await evaluate(client, `({ content: __a13.get('content-input'), score: __a13.get('default-score-input'), reference: __a13.get('short-reference-input'), points: __a13.getMany('rubric-point-input'), scores: __a13.getMany('rubric-score-input'), min: __a13.get('short-min-words'), max: __a13.get('short-max-words'), summary: document.querySelector('[data-testid="rubric-summary"]').innerText })`)
    if (state.content !== data.content || Number(state.score) !== 10 || state.reference !== data.reference || !sameJson(state.points, data.rubricPoints) || !sameJson(state.scores.map((v) => Number(v)), data.rubricScores) || Number(state.min) !== 50 || Number(state.max) !== 300 || state.summary.includes('不一致')) throw new Error(`SHORT 编辑回显失败: ${JSON.stringify(state)}`)
  } else if (type === 'MEDIA') {
    const state = await evaluate(client, `(() => {
      const swRoot = document.querySelector('[data-testid="media-text-required"]');
      const sw = swRoot.classList.contains('el-switch') ? swRoot : swRoot.querySelector('.el-switch');
      return { content: __a13.get('content-input'), instruction: __a13.get('media-instruction-input'), kinds: Array.from(document.querySelectorAll('[data-testid="media-kinds"] input:checked')).map((i) => i.value), maxCount: __a13.get('media-max-count'), maxSize: __a13.get('media-max-size'), textRequired: Boolean(sw && sw.classList.contains('is-checked')), maxTextLength: __a13.get('media-max-text-length') };
    })()`)
    if (state.content !== data.content || state.instruction !== data.instruction || !sameJson(state.kinds, ['IMAGE', 'VIDEO']) || Number(state.maxCount) !== 2 || Number(state.maxSize) !== 5 || !state.textRequired || Number(state.maxTextLength) !== 300) throw new Error(`MEDIA 编辑回显失败: ${JSON.stringify(state)}`)
  } else if (type === 'CODE') {
    const state = await evaluate(client, `({ content: __a13.get('content-input'), languages: Array.from(document.querySelectorAll('[data-testid="code-languages"] input:checked')).map((i) => i.value), starter: __a13.get('code-starter-input'), inputs: __a13.getMany('code-example-input'), outputs: __a13.getMany('code-example-output'), explanations: __a13.getMany('code-example-explanation'), rubric: __a13.get('code-rubric-input') })`)
    if (state.content !== data.content || !sameJson(state.languages, ['JAVA', 'PYTHON']) || state.starter !== data.starterCode || !sameJson(state.inputs, data.examples.map((x) => x.input)) || !sameJson(state.outputs, data.examples.map((x) => x.output)) || !sameJson(state.explanations, data.examples.map((x) => x.explanation)) || state.rubric !== data.rubric) throw new Error(`CODE 编辑回显失败: ${JSON.stringify(state)}`)
  }
}

async function applyEditsViaUi(client, type) {
  const data = QUESTION_DATA[type]
  const editedContent = `${data.content}（已编辑）`
  await evaluate(client, `__a13.set('content-input', ${JSON.stringify(editedContent)}); true`)
  if (type === 'SINGLE') {
    await evaluate(client, `__a13.set('single-option-input', ${JSON.stringify(data.editOptionB)}, 1); true`)
  } else if (type === 'MULTIPLE') {
    await clickCheckboxInput(client, '[data-testid="multiple-answer"] input[value="C"]')
  } else if (type === 'JUDGE') {
    await clickRadioValue(client, 'judge-answer', 'T')
  } else if (type === 'FILL') {
    await evaluate(client, `__a13.clickTestId('add-fill-answer', 0); true`)
    await sleep(250)
    await evaluate(client, `__a13.set('fill-answer-input', ${JSON.stringify(data.editThirdAnswer)}, 2); true`)
  } else if (type === 'SHORT') {
    await evaluate(client, `__a13.set('short-reference-input', ${JSON.stringify(data.reference + data.editReferenceSuffix)}); true`)
    await evaluate(client, `__a13.set('rubric-point-input', ${JSON.stringify(data.editFirstPoint)}, 0); true`)
  } else if (type === 'MEDIA') {
    await clickCheckboxInput(client, '[data-testid="media-kinds"] [data-kind="AUDIO"] input[type="checkbox"]')
    await evaluate(client, `__a13.setNumber('media-max-count', 3); true`)
    await evaluate(client, `__a13.setNumber('media-max-text-length', 400); true`)
  } else if (type === 'CODE') {
    await clickCheckboxInput(client, '[data-testid="code-languages"] [data-language="C"] input[type="checkbox"]')
    await evaluate(client, `__a13.clickTestId('add-code-example'); true`)
    await sleep(300)
    await evaluate(client, `__a13.set('code-example-input', ${JSON.stringify(data.thirdExample.input)}, 2); true`)
    await evaluate(client, `__a13.set('code-example-output', ${JSON.stringify(data.thirdExample.output)}, 2); true`)
    await evaluate(client, `__a13.set('code-example-explanation', ${JSON.stringify(data.thirdExample.explanation)}, 2); true`)
  }
  await sleep(350)
}

async function verifyDetailViaUi(client, type) {
  const detail = await evaluate(client, `(() => {
    const el = document.querySelector('[data-testid="question-detail"]');
    if (!el) return null;
    return {
      text: el.innerText,
      codeStarter: (document.querySelector('[data-testid="detail-code-starter"]') || {}).innerText || '',
      answerConfig: Boolean(document.querySelector('[data-testid="detail-answer-config"]')),
      legacy: Boolean(document.querySelector('[data-testid="detail-legacy-config"]'))
    };
  })()`)
  if (!detail) throw new Error('详情内容未渲染')
  const text = detail.text
  const checks = {
    SINGLE: [detail.legacy, text.includes('标准答案'), text.includes('A'), text.includes('defineComponent（已改）'), text.includes('已编辑')],
    MULTIPLE: [detail.legacy, text.includes('标准答案'), text.includes('A、B、C'), text.includes('document.querySelector'), text.includes('已编辑')],
    JUDGE: [detail.legacy, text.includes('标准答案'), text.includes('正确（T）'), text.includes('已编辑')],
    FILL: [detail.answerConfig, text.includes('按正确空数比例得分'), text.includes('仅去除首尾空白'), text.includes('第 1 空'), text.includes('ES6 Proxy'), text.includes('Reflect API'), text.includes('已编辑')],
    SHORT: [detail.answerConfig, text.includes('答出 Proxy 拦截 get/set 并说明依赖收集（已修订）'), text.includes('track 收集，trigger 触发更新'), text.includes('（4分）'), text.includes('（6分）'), text.includes('MIN') === false, text.includes('50'), text.includes('300'), text.includes('已编辑')],
    MEDIA: [detail.answerConfig, text.includes('IMAGE'), text.includes('VIDEO'), text.includes('AUDIO'), text.includes('3 个'), text.includes('5 MB'), text.includes('必填'), text.includes('400 字'), text.includes('已编辑')],
    CODE: [detail.answerConfig, text.includes('JAVA'), text.includes('PYTHON'), text.includes('C ·'), text.includes('public class Main'), text.includes('5 7'), text.includes('12'), text.includes('普通样例'), text.includes('不执行、不编译、不运行学生代码'), text.includes('已编辑')]
  }
  const failed = checks[type].filter((value) => value !== true)
  if (failed.length > 0) {
    throw new Error(`${type} 详情回显校验失败，失败项=${failed.length}; 文本片段=${text.slice(0, 400)}`)
  }
  return detail
}

function checkAnswerConfigWhitelist(type, config) {
  if (!config || typeof config !== 'object') {
    return false
  }
  const common = ['version']
  const allowed = {
    FILL: [...common, 'blanks', 'scoring', 'whitespaceMode'],
    SHORT: [...common, 'referenceAnswer', 'rubric', 'minWords', 'maxWords'],
    MEDIA: [...common, 'instruction', 'allowedKinds', 'maxCount', 'maxFileSizeMb', 'textRequired', 'maxTextLength', 'referenceAnswer', 'rubric'],
    CODE: [...common, 'languages', 'starterCode', 'ioExamples', 'referenceAnswer', 'rubric']
  }[type]
  const keys = Object.keys(config)
  if (keys.some((key) => !allowed.includes(key))) {
    return false
  }
  if (type === 'FILL') {
    return config.blanks.every((blank) => Object.keys(blank).every((key) => ['no', 'acceptAnswers', 'ignoreCase'].includes(key)))
  }
  if (type === 'CODE') {
    return (config.ioExamples || []).every((example) => Object.keys(example).every((key) => ['input', 'output', 'explanation'].includes(key)))
  }
  return true
}

let screenshots = []

async function main() {
  fs.mkdirSync(evidenceDir, { recursive: true })
  screenshots = []
  const env = loadEnv()
  const httpLines = []
  const httpJson = { generatedAt: new Date().toISOString(), baseUrl: baseApi, isolatedDatabase: 'easyexam_a1_3_test', results: [], fixtures: {} }
  const uiChecks = {}
  const filterResults = []
  const layoutChecks = {}

  const httpRecord = (name, pass, detail = '') => {
    const line = `${pass ? 'PASS' : 'FAIL'} | ${name} | ${detail}`
    httpLines.push(line)
    httpJson.results.push({ name, pass: Boolean(pass), detail })
    if (!pass) {
      throw new Error(`HTTP 验收失败: ${line}`)
    }
  }

  // ------------------------------ HTTP 验收 ------------------------------
  const health = await api('GET', '/api/health')
  httpRecord('health', health.status === 200, `HTTP ${health.status}`)

  const teacher = await login('teacher01', env.DEMO_TEACHER_PASSWORD)
  const student = await login('student01', env.DEMO_STUDENT_PASSWORD)
  const teacher2 = await login('teacher02_a13', env.DEMO_TEACHER_PASSWORD)
  httpRecord('login-three-accounts', Boolean(teacher.token && student.token && teacher2.token), 'teacher01/student01/teacher02_a13 tokens issued (redacted)')

  const courseResp = await api('POST', '/api/subjects', {
    token: teacher.token,
    body: { name: TEST_COURSE_NAME, code: 'a13_test_course', description: 'A1-3 真实 HTTP 与浏览器验收隔离课程', status: 1 }
  })
  const testCourseId = courseResp.body?.data?.id
  httpRecord('create-isolated-test-course', courseResp.status === 200 && Number.isFinite(Number(testCourseId)), `HTTP ${courseResp.status} id=${testCourseId} name=${TEST_COURSE_NAME}`)

  const otherCourseResp = await api('POST', '/api/subjects', {
    token: teacher2.token,
    body: { name: OTHER_COURSE_NAME, code: 'a13_other_teacher_course', description: 'A1-3 非本人课程权限验收', status: 1 }
  })
  const otherCourseId = otherCourseResp.body?.data?.id
  httpRecord('create-second-teacher-course', otherCourseResp.status === 200 && Number.isFinite(Number(otherCourseId)), `HTTP ${otherCourseResp.status} id=${otherCourseId}`)

  const teacher2QuestionResp = await api('POST', '/api/questions', {
    token: teacher2.token,
    body: baseLegacyPayload(otherCourseId, { content: `${PREFIX} 第二教师私有题目（用于越权验收）` })
  })
  const teacher2QuestionId = teacher2QuestionResp.body?.data?.id
  httpRecord('create-second-teacher-question', teacher2QuestionResp.status === 200 && Number.isFinite(Number(teacher2QuestionId)), `HTTP ${teacher2QuestionResp.status} id=${teacher2QuestionId}`)

  // 权限边界
  const crossCreate = await api('POST', '/api/questions', {
    token: teacher.token,
    body: baseLegacyPayload(otherCourseId, { content: `${PREFIX} 跨教师课程创建应失败` })
  })
  httpRecord('cross-teacher-subject-create-404', crossCreate.status === 404, `HTTP ${crossCreate.status} message=${crossCreate.body?.message}`)

  const crossDetail = await api('GET', `/api/questions/${teacher2QuestionId}`, { token: teacher.token })
  httpRecord('cross-teacher-question-detail-404', crossDetail.status === 404, `HTTP ${crossDetail.status} message=${crossDetail.body?.message}`)

  const crossUpdate = await api('PUT', `/api/questions/${teacher2QuestionId}`, {
    token: teacher.token,
    body: baseLegacyPayload(otherCourseId, { content: `${PREFIX} 跨教师修改应失败` })
  })
  httpRecord('cross-teacher-question-update-404', crossUpdate.status === 404, `HTTP ${crossUpdate.status} message=${crossUpdate.body?.message}`)

  const crossDelete = await api('DELETE', `/api/questions/${teacher2QuestionId}`, { token: teacher.token })
  httpRecord('cross-teacher-question-delete-404', crossDelete.status === 404, `HTTP ${crossDelete.status} message=${crossDelete.body?.message}`)

  const listOwn = await api('GET', `/api/questions?page=1&size=20&subjectId=${testCourseId}`, { token: teacher.token })
  httpRecord('list-own-course-excludes-other-teacher', listOwn.status === 200 && listOwn.body?.data?.total === 0, `HTTP ${listOwn.status} total=${listOwn.body?.data?.total}`)

  // 角色权限与登录失效
  const studentList = await api('GET', '/api/questions', { token: student.token })
  httpRecord('student-list-questions-403', studentList.status === 403, `HTTP ${studentList.status}`)
  const studentCreate = await api('POST', '/api/questions', {
    token: student.token,
    body: baseLegacyPayload(testCourseId, { content: `${PREFIX} 学生创建应失败` })
  })
  httpRecord('student-create-question-403', studentCreate.status === 403, `HTTP ${studentCreate.status}`)
  const noToken = await api('GET', '/api/questions')
  httpRecord('no-token-list-questions-401', noToken.status === 401, `HTTP ${noToken.status}`)
  const badToken = await api('GET', '/api/questions', { token: 'invalid.token.value' })
  httpRecord('invalid-token-list-questions-401', badToken.status === 401, `HTTP ${badToken.status}`)

  // 错误配置由真实后端拒绝（均为 400）
  const fillConfig = (overrides = {}) => ({
    version: 1,
    blanks: [
      { no: 1, acceptAnswers: ['Proxy', 'Proxy 对象'], ignoreCase: true },
      { no: 2, acceptAnswers: ['Reflect'], ignoreCase: false }
    ],
    scoring: 'PER_BLANK',
    whitespaceMode: 'TRIM',
    ...overrides
  })
  const shortConfig = (overrides = {}) => ({
    version: 1,
    referenceAnswer: 'Proxy 拦截读写并配合 track/trigger。',
    rubric: '1. 评价点一（3分）\n2. 评价点二（2分）',
    minWords: 10,
    maxWords: 200,
    ...overrides
  })
  const mediaConfig = (overrides = {}) => ({
    version: 1,
    instruction: '请上传图片或视频并说明。',
    allowedKinds: ['IMAGE', 'VIDEO'],
    maxCount: 2,
    maxFileSizeMb: 5,
    textRequired: true,
    maxTextLength: 200,
    referenceAnswer: '',
    rubric: '',
    ...overrides
  })
  const codeConfig = (overrides = {}) => ({
    version: 1,
    languages: ['JAVA', 'PYTHON'],
    starterCode: 'public class Main {}',
    ioExamples: [{ input: '1 2', output: '3', explanation: '两数之和' }],
    referenceAnswer: '',
    rubric: '按功能正确性人工评分。',
    ...overrides
  })
  const invalidCases = [
    ['reject-gradingMode-mismatch-short-auto', questionPayload({ subjectId: testCourseId, type: 'SHORT', gradingMode: 'AUTO', answerConfig: shortConfig() }), 400],
    ['reject-legacy-single-with-answerConfig', questionPayload({ subjectId: testCourseId, type: 'SINGLE', gradingMode: 'AUTO', options: [{ key: 'A', text: 'A' }, { key: 'B', text: 'B' }], answer: 'A', answerConfig: { version: 1 } }), 400],
    ['reject-fill-non-contiguous-blank-no', questionPayload({ subjectId: testCourseId, type: 'FILL', gradingMode: 'AUTO', answerConfig: fillConfig({ blanks: [{ no: 2, acceptAnswers: ['x'], ignoreCase: true }] }) }), 400],
    ['reject-fill-duplicate-answers', questionPayload({ subjectId: testCourseId, type: 'FILL', gradingMode: 'AUTO', answerConfig: fillConfig({ blanks: [{ no: 1, acceptAnswers: ['dup', 'dup'], ignoreCase: true }] }) }), 400],
    ['reject-fill-unknown-field-executeCode', questionPayload({ subjectId: testCourseId, type: 'FILL', gradingMode: 'AUTO', answerConfig: fillConfig({ executeCode: true }) }), 400],
    ['reject-short-empty-reference-and-rubric', questionPayload({ subjectId: testCourseId, type: 'SHORT', gradingMode: 'MANUAL', answerConfig: shortConfig({ referenceAnswer: '', rubric: '' }) }), 400],
    ['reject-short-maxWords-less-than-minWords', questionPayload({ subjectId: testCourseId, type: 'SHORT', gradingMode: 'MANUAL', answerConfig: shortConfig({ minWords: 100, maxWords: 50 }) }), 400],
    ['reject-media-enum-DOCUMENT', questionPayload({ subjectId: testCourseId, type: 'MEDIA', gradingMode: 'MANUAL', answerConfig: mediaConfig({ allowedKinds: ['DOCUMENT'] }) }), 400],
    ['reject-media-maxCount-out-of-range', questionPayload({ subjectId: testCourseId, type: 'MEDIA', gradingMode: 'MANUAL', answerConfig: mediaConfig({ maxCount: 4 }) }), 400],
    ['reject-media-file-size-over-global-limit', questionPayload({ subjectId: testCourseId, type: 'MEDIA', gradingMode: 'MANUAL', answerConfig: mediaConfig({ allowedKinds: ['IMAGE'], maxFileSizeMb: 20 }) }), 400],
    ['reject-code-empty-languages', questionPayload({ subjectId: testCourseId, type: 'CODE', gradingMode: 'MANUAL', answerConfig: codeConfig({ languages: [] }) }), 400],
    ['reject-code-example-empty-output', questionPayload({ subjectId: testCourseId, type: 'CODE', gradingMode: 'MANUAL', answerConfig: codeConfig({ ioExamples: [{ input: '1 2', output: '', explanation: '' }] }) }), 400],
    ['reject-code-unknown-field-executeCode', questionPayload({ subjectId: testCourseId, type: 'CODE', gradingMode: 'MANUAL', answerConfig: codeConfig({ executeCode: true }) }), 400]
  ]
  for (const [name, payload, expectedStatus] of invalidCases) {
    const response = await api('POST', '/api/questions', { token: teacher.token, body: payload })
    httpRecord(name, response.status === expectedStatus && response.body?.code === expectedStatus, `HTTP ${response.status} message=${response.body?.message}`)
  }

  httpJson.fixtures = { testCourseId, otherCourseId, teacher2QuestionId }

  // ------------------------------ 浏览器验收 ------------------------------
  if (fs.existsSync(profileDir)) {
    fs.rmSync(profileDir, { recursive: true, force: true })
  }
  const chrome = spawn(chromePath, [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars',
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${profileDir}`,
    `--window-size=${viewport.width},${viewport.height}`,
    'about:blank'
  ], { stdio: 'ignore' })
  let client = null

  try {
    await waitForChrome()
    const targetResponse = await fetch(`http://127.0.0.1:${debugPort}/json/new?about:blank`, { method: 'PUT' })
    const target = await targetResponse.json()
    client = new CdpClient(target.webSocketDebuggerUrl)
    await client.open()
    await client.send('Page.enable')
    await client.send('Runtime.enable')
    await client.send('Network.enable')
    await client.send('Emulation.setDeviceMetricsOverride', {
      width: viewport.width,
      height: viewport.height,
      deviceScaleFactor: 1,
      mobile: false
    })

    // 使用真实教师账号通过登录页面登录
    await navigate(client, `${baseWeb}/login`)
    await waitFor(client, `Boolean(document.querySelector('.login-page input'))`, 8000)
    await evaluate(client, `(() => {
      const inputs = Array.from(document.querySelectorAll('.login-page input'));
      if (inputs.length < 2) throw new Error('登录输入框不足');
      const set = (el, value) => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, value);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      };
      set(inputs[0], ${JSON.stringify('teacher01')});
      set(inputs[1], ${JSON.stringify(env.DEMO_TEACHER_PASSWORD)});
      document.querySelector('.login-submit').click();
      return true;
    })()`)
    await waitFor(client, `location.pathname !== '/login'`, 10000)
    await sleep(1200)
    await installHelpers(client)
    await navigate(client, `${baseWeb}/questions`)
    await waitFor(client, `window.__a13 && __a13.findVisible('[data-testid="question-table"]') && __a13.findVisible('[data-testid="create-question-button"]')`, 10000)
    await sleep(900)
    const pageHeading = await evaluate(client, `document.body.innerText`)
    uiChecks.realTeacherLoginAndOpenQuestionPage = pageHeading.includes('题库管理') && pageHeading.includes('新增题目')

    // 筛选到隔离测试课程，后续新建默认归属该课程
    await selectOption(client, 'filter-subject', TEST_COURSE_NAME)
    await waitFor(client, `document.querySelector('[data-testid="question-table"]').innerText.includes('暂无符合条件的题目')`, 8000)
    await sleep(500)
    uiChecks.isolatedTestCourseFilter = await evaluate(client, `document.querySelector('.question-subject-select').innerText.includes('七题型隔离测试课程')`)

    // 七种题型创建
    for (const type of PAGE_TYPES) {
      await createTypeViaUi(client, type)
    }
    await sleep(2600)

    // 列表截图与列表约束检查
    const listState = await evaluate(client, `(() => {
      const table = document.querySelector('[data-testid="question-table"]');
      return { text: table.innerText, rows: table.querySelectorAll('tbody tr').length, bodyText: document.body.innerText };
    })()`)
    uiChecks.listHasSevenRows = listState.rows === 7
    uiChecks.listHasSevenTypeLabels = PAGE_TYPES.every((type) => listState.text.includes(TYPE_LABELS[type]))
    uiChecks.listShowsAutoAndManual = listState.text.includes('AUTO · 自动阅卷') && listState.text.includes('MANUAL · 人工阅卷')
    uiChecks.listHasNoAnswerOrRubricLeak = !['Reflect API', '答出 Proxy', 'public class Main', '评分要点', 'Proxy 对象'].some((secret) => listState.bodyText.includes(secret))
    uiChecks.listShowsSubjectAndTime = listState.text.includes('七题型隔离测试课程') && /\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(listState.text)
    await capture(client, 'question-list.png')

    // 七种题型筛选
    for (const type of PAGE_TYPES) {
      await selectOption(client, 'filter-type', `${TYPE_LABELS[type]}（${type}）`)
      await waitFor(client, `document.body.innerText.includes('共 1 道题') && document.querySelector('[data-testid="question-table"]').innerText.includes(${JSON.stringify(`${PREFIX} ${TYPE_LABELS[type]}：`)})`, 8000)
      await sleep(350)
      const filterState = await evaluate(client, `(() => {
        const table = document.querySelector('[data-testid="question-table"]');
        return { text: table.innerText, rows: table.querySelectorAll('tbody tr').length };
      })()`)
      const pass = filterState.rows === 1 && filterState.text.includes(TYPE_LABELS[type]) && filterState.text.includes(`${EXPECTED_MODE[type]} · ${EXPECTED_MODE[type] === 'AUTO' ? '自动阅卷' : '人工阅卷'}`)
      filterResults.push({ type, pass, ...filterState })
      if (!pass) {
        throw new Error(`题型筛选失败 ${type}: ${JSON.stringify(filterState)}`)
      }
      await sleep(250)
    }
    uiChecks.allSevenTypeFiltersWork = filterResults.every((item) => item.pass)
    await capture(client, 'question-list-filter-code.png')

    // 刷新页面验证数据持久化
    await navigate(client, `${baseWeb}/questions`)
    await waitFor(client, `window.__a13 && __a13.findVisible('[data-testid="question-table"]')`, 10000)
    await sleep(1200)
    await selectOption(client, 'filter-subject', TEST_COURSE_NAME)
    await waitFor(client, `document.querySelectorAll('[data-testid="question-table"] tbody tr').length === 7 && document.querySelector('[data-testid="question-table"]').innerText.includes('编程题')`, 10000)
    await sleep(600)
    const afterReload = await evaluate(client, `(() => {
      const table = document.querySelector('[data-testid="question-table"]');
      return { rows: table.querySelectorAll('tbody tr').length, text: table.innerText, totalText: document.body.innerText };
    })()`)
    uiChecks.persistedAfterReload = afterReload.rows === 7 && PAGE_TYPES.every((type) => afterReload.text.includes(TYPE_LABELS[type])) && afterReload.totalText.includes('共 7 道题')
    uiChecks.modesAfterReload = PAGE_TYPES.every((type) => afterReload.text.includes(`${EXPECTED_MODE[type]} · ${EXPECTED_MODE[type] === 'AUTO' ? '自动阅卷' : '人工阅卷'}`))

    // 七种题型编辑：先校验回显、截图、修改并保存
    for (const type of PAGE_TYPES) {
      const marker = `${PREFIX} ${TYPE_LABELS[type]}：`
      const clicked = await evaluate(client, `__a13.rowAction(${JSON.stringify(marker)}, 'edit-question-button')`)
      if (!clicked) {
        throw new Error(`未找到编辑按钮: ${type}`)
      }
      await waitDialogOpen(client, 'edit')
      await waitFor(client, `__a13.findVisible('[data-testid="${type.toLowerCase()}-form"]')`, 5000)
      await verifyEditFields(client, type)
      await capture(client, `edit-${type.toLowerCase()}.png`, { scrollTestId: `${type.toLowerCase()}-form` })
      await applyEditsViaUi(client, type)
      await saveQuestion(client)
      await waitFor(client, `document.querySelectorAll('[data-testid="question-table"] tbody tr').length === 7`, 8000)
      // 等成功提示消失，确保下一题型编辑截图干净，同时确认列表刷新稳定
      await sleep(2800)
    }
    uiChecks.sevenTypeEditUiFlow = true

    // HTTP 重新拉取 UI 保存并编辑后的数据，核对持久化与契约
    await sleep(600)
    const persistedResp = await api('GET', `/api/questions?page=1&size=20&keyword=${encodeURIComponent(PREFIX)}&subjectId=${testCourseId}`, { token: teacher.token })
    if (persistedResp.status !== 200 || persistedResp.body?.data?.records?.length !== 7) {
      throw new Error(`UI 保存后的持久化数据数量异常: HTTP ${persistedResp.status} records=${persistedResp.body?.data?.records?.length}`)
    }
    const records = persistedResp.body.data.records
    const byType = Object.fromEntries(records.map((item) => [item.type, item]))
    httpJson.uiPersistedRecords = records.map((item) => ({
      id: item.id,
      type: item.type,
      gradingMode: item.gradingMode,
      subjectId: item.subjectId,
      defaultScore: item.defaultScore,
      answerConfigKeys: item.answerConfig ? Object.keys(item.answerConfig) : null
    }))

    const single = byType.SINGLE
    httpRecord('ui-persisted-SINGLE', Boolean(single && single.gradingMode === 'AUTO' && single.subjectId === testCourseId && single.options?.length === 2 && single.options[1].text === QUESTION_DATA.SINGLE.editOptionB && single.options[1].text !== QUESTION_DATA.SINGLE.options[1] && single.answer === 'A' && single.content.endsWith('（已编辑）') && single.answerConfig == null), `id=${single?.id} mode=${single?.gradingMode} options=${JSON.stringify(single?.options)} answer=${single?.answer}`)

    const multiple = byType.MULTIPLE
    const multipleAnswerParts = String(multiple?.answer || '').split(/[,，\s]+/).filter(Boolean).sort()
    httpRecord('ui-persisted-MULTIPLE', Boolean(multiple && multiple.gradingMode === 'AUTO' && multiple.options?.length === 3 && sameJson(multipleAnswerParts, ['A', 'B', 'C']) && multiple.answerConfig == null && multiple.content.endsWith('（已编辑）')), `id=${multiple?.id} options=${multiple?.options?.length} answer=${multiple?.answer}`)

    const judge = byType.JUDGE
    httpRecord('ui-persisted-JUDGE', Boolean(judge && judge.gradingMode === 'AUTO' && judge.answer === 'T' && judge.answerConfig == null && judge.content.endsWith('（已编辑）')), `id=${judge?.id} answer=${judge?.answer}`)

    const fill = byType.FILL
    const fillConfigOk = Boolean(fill && fill.gradingMode === 'AUTO' && fill.answerConfig?.version === 1 && fill.answerConfig.blanks?.length === 2 && sameJson(fill.answerConfig.blanks.map((b) => b.no), [1, 2]) && sameJson(fill.answerConfig.blanks[0].acceptAnswers, ['Proxy', 'Proxy 对象', 'ES6 Proxy']) && sameJson(fill.answerConfig.blanks[1].acceptAnswers, ['Reflect', 'Reflect API']) && fill.answerConfig.blanks[0].ignoreCase === true && fill.answerConfig.blanks[1].ignoreCase === true && fill.answerConfig.scoring === 'PER_BLANK' && fill.answerConfig.whitespaceMode === 'TRIM' && checkAnswerConfigWhitelist('FILL', fill.answerConfig) && fill.content.endsWith('（已编辑）'))
    httpRecord('ui-persisted-FILL', fillConfigOk, `id=${fill?.id} blanks=${JSON.stringify(fill?.answerConfig?.blanks)} scoring=${fill?.answerConfig?.scoring} whitespace=${fill?.answerConfig?.whitespaceMode}`)

    const short = byType.SHORT
    const shortConfigOk = Boolean(short && short.gradingMode === 'MANUAL' && short.answerConfig?.version === 1 && short.answerConfig.referenceAnswer === QUESTION_DATA.SHORT.reference + QUESTION_DATA.SHORT.editReferenceSuffix && short.answerConfig.rubric.includes(QUESTION_DATA.SHORT.editFirstPoint) && short.answerConfig.rubric.includes('（4分）') && short.answerConfig.rubric.includes('（6分）') && short.answerConfig.minWords === 50 && short.answerConfig.maxWords === 300 && checkAnswerConfigWhitelist('SHORT', short.answerConfig) && short.content.endsWith('（已编辑）'))
    httpRecord('ui-persisted-SHORT', shortConfigOk, `id=${short?.id} minWords=${short?.answerConfig?.minWords} maxWords=${short?.answerConfig?.maxWords} rubric=${JSON.stringify(short?.answerConfig?.rubric)}`)

    const media = byType.MEDIA
    const mediaConfigOk = Boolean(media && media.gradingMode === 'MANUAL' && media.answerConfig?.version === 1 && media.answerConfig.instruction === QUESTION_DATA.MEDIA.instruction && sameJson(media.answerConfig.allowedKinds, ['IMAGE', 'VIDEO', 'AUDIO']) && media.answerConfig.maxCount === 3 && media.answerConfig.maxFileSizeMb === 5 && media.answerConfig.textRequired === true && media.answerConfig.maxTextLength === 400 && checkAnswerConfigWhitelist('MEDIA', media.answerConfig) && media.content.endsWith('（已编辑）'))
    httpRecord('ui-persisted-MEDIA', mediaConfigOk, `id=${media?.id} kinds=${JSON.stringify(media?.answerConfig?.allowedKinds)} maxCount=${media?.answerConfig?.maxCount} maxSize=${media?.answerConfig?.maxFileSizeMb} textRequired=${media?.answerConfig?.textRequired} maxTextLength=${media?.answerConfig?.maxTextLength}`)

    const code = byType.CODE
    const thirdExample = code?.answerConfig?.ioExamples?.[2]
    const codeConfigOk = Boolean(code && code.gradingMode === 'MANUAL' && code.answerConfig?.version === 1 && sameJson(code.answerConfig.languages, ['JAVA', 'PYTHON', 'C']) && code.answerConfig.starterCode === QUESTION_DATA.CODE.starterCode && code.answerConfig.ioExamples?.length === 3 && thirdExample?.input === QUESTION_DATA.CODE.thirdExample.input && thirdExample?.output === QUESTION_DATA.CODE.thirdExample.output && thirdExample?.explanation === QUESTION_DATA.CODE.thirdExample.explanation && code.answerConfig.rubric === QUESTION_DATA.CODE.rubric && checkAnswerConfigWhitelist('CODE', code.answerConfig) && code.content.endsWith('（已编辑）'))
    httpRecord('ui-persisted-CODE', codeConfigOk, `id=${code?.id} languages=${JSON.stringify(code?.answerConfig?.languages)} examples=${code?.answerConfig?.ioExamples?.length} starterMatch=${code?.answerConfig?.starterCode === QUESTION_DATA.CODE.starterCode} rubricMatch=${code?.answerConfig?.rubric === QUESTION_DATA.CODE.rubric}`)

    // 详情弹窗回显（含 7 种题型）
    for (const type of PAGE_TYPES) {
      const marker = `${PREFIX} ${TYPE_LABELS[type]}：`
      const clicked = await evaluate(client, `__a13.rowAction(${JSON.stringify(marker)}, 'detail-question-button')`)
      if (!clicked) {
        throw new Error(`未找到详情按钮: ${type}`)
      }
      await waitFor(client, `__a13.detailOpen() && Boolean(document.querySelector('[data-testid="question-detail"]'))`, 8000)
      await sleep(450)
      await verifyDetailViaUi(client, type)
      await capture(client, `detail-${type.toLowerCase()}.png`)
      await evaluate(client, `(() => { const dlg = document.querySelector('.question-detail-dialog'); const btn = Array.from(dlg.querySelectorAll('.el-dialog__footer button')).find(__a13.isVisible) || dlg.querySelector('.el-dialog__footer button'); btn.click(); return true; })()`)
      await waitFor(client, `!__a13.detailOpen()`, 8000)
      await sleep(350)
    }
    uiChecks.sevenTypeDetailUiVerified = true

    // 非法 answerConfig 真实后端拒绝 + 浏览器 400 展示（拦截请求篡改 payload，不落库）
    await client.send('Fetch.enable', {
      patterns: [{ urlPattern: '*://127.0.0.1:5173/api/questions', requestStage: 'Request' }]
    })
    let intercepted = false
    const offFetch = client.on('Fetch.requestPaused', async (params) => {
      try {
        if (params.request.method === 'POST' && /\/api\/questions$/.test(params.request.url)) {
          const parsed = JSON.parse(params.request.postData || '{}')
          parsed.answerConfig = { ...(parsed.answerConfig || {}), executeCode: true }
          intercepted = true
          await client.send('Fetch.continueRequest', {
            requestId: params.requestId,
            postData: Buffer.from(JSON.stringify(parsed), 'utf8').toString('base64')
          })
        } else {
          await client.send('Fetch.continueRequest', { requestId: params.requestId })
        }
      } catch (error) {
        try {
          await client.send('Fetch.continueRequest', { requestId: params.requestId })
        } catch {
          // ignore
        }
        console.error('Fetch 拦截处理异常:', error.message)
      }
    })

    await openCreate(client, 'FILL')
    await evaluate(client, `__a13.set('content-input', '${PREFIX} 应被后端拒绝的非法 answerConfig（不落库）'); __a13.set('fill-answer-input', 'Proxy', 0); true`)
    await sleep(250)
    await evaluate(client, `document.querySelector('[data-testid="save-question-button"]').click(); true`)
    await waitFor(client, `Boolean(__a13.findVisible('[data-testid="form-server-error"]'))`, 10000)
    await sleep(350)
    const errorState = await evaluate(client, `(() => {
      const banner = __a13.findVisible('[data-testid="form-server-error"]');
      const field = __a13.findVisible('[data-error-for="answerConfig"]');
      return { banner: banner ? banner.innerText : '', field: field ? field.innerText : '', open: __a13.dialogOpen(), content: __a13.get('content-input') };
    })()`)
    uiChecks.realBackend400RejectedInterceptedPayload = intercepted && errorState.open && errorState.banner.includes('后端校验未通过') && errorState.banner.includes('executeCode') === false && errorState.content === `${PREFIX} 应被后端拒绝的非法 answerConfig（不落库）`
    uiChecks.realBackend400FieldLocalized = errorState.field.includes('包含不允许的字段') && errorState.field.includes('executeCode')
    if (!uiChecks.realBackend400RejectedInterceptedPayload || !uiChecks.realBackend400FieldLocalized) {
      throw new Error(`真实后端 400 展示校验失败: ${JSON.stringify(errorState)} intercepted=${intercepted}`)
    }
    await capture(client, 'backend-400-error.png')
    offFetch()
    await client.send('Fetch.disable')

    // 放弃未保存临时表单（需要确认放弃修改）
    await evaluate(client, `document.querySelector('[data-testid="cancel-question-button"]').click(); true`)
    await waitFor(client, `Boolean(__a13.findVisible('.el-message-box'))`, 5000)
    await sleep(300)
    await evaluate(client, `(() => { const box = document.querySelector('.el-message-box'); const btn = box.querySelector('.el-message-box__btns .el-button--primary') || Array.from(box.querySelectorAll('button')).find((b) => b.innerText.includes('放弃修改')); btn.click(); return true; })()`)
    await waitDialogClosed(client)
    await waitFor(client, `document.querySelectorAll('[data-testid="question-table"] tbody tr').length === 7`, 8000)
    await sleep(500)

    // 较小屏幕布局检查：按钮不得被遮挡/超出视口
    const measureLayout = async () => evaluate(client, `(() => {
      const getRect = (sel) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { visible: __a13.isVisible(el), left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
      };
      const dialog = document.querySelector('.question-dialog');
      const dr = dialog ? dialog.getBoundingClientRect() : null;
      return {
        innerWidth: window.innerWidth,
        innerHeight: window.innerHeight,
        save: getRect('[data-testid="save-question-button"]'),
        cancel: getRect('[data-testid="cancel-question-button"]'),
        dialog: dr ? { left: dr.left, top: dr.top, right: dr.right, bottom: dr.bottom, width: dr.width } : null
      };
    })()`)
    const layoutViewports = [
      { width: 1024, height: 768, name: 'layout-1024x768.png', key: 'layout1024x768' },
      { width: 768, height: 600, name: 'layout-768x600.png', key: 'layout768x600' }
    ]
    for (const item of layoutViewports) {
      await client.send('Emulation.setDeviceMetricsOverride', { width: item.width, height: item.height, deviceScaleFactor: 1, mobile: false })
      await sleep(600)
      const clicked = await evaluate(client, `__a13.rowAction('${PREFIX} 编程题：', 'edit-question-button')`)
      if (!clicked) throw new Error('布局检查未找到编程题编辑按钮')
      await waitDialogOpen(client, 'edit')
      await sleep(500)
      const metrics = await measureLayout()
      const inViewport = (rect) => Boolean(rect && rect.visible && rect.left >= 0 && rect.top >= 0 && rect.right <= metrics.innerWidth && rect.bottom <= metrics.innerHeight)
      const pass = inViewport(metrics.save) && inViewport(metrics.cancel) && metrics.dialog && metrics.dialog.left >= 0 && metrics.dialog.right <= metrics.innerWidth
      layoutChecks[item.key] = { ...metrics, pass, viewport: `${item.width}x${item.height}` }
      if (!pass) {
        throw new Error(`较小屏幕布局检查失败 ${item.viewport}: ${JSON.stringify(metrics)}`)
      }
      await capture(client, item.name)
      await evaluate(client, `document.querySelector('[data-testid="cancel-question-button"]').click(); true`)
      await waitDialogClosed(client)
      await sleep(350)
    }
    await client.send('Emulation.setDeviceMetricsOverride', { width: viewport.width, height: viewport.height, deviceScaleFactor: 1, mobile: false })
    await sleep(500)
    uiChecks.smallerViewportsKeepActionButtonsVisible = Object.values(layoutChecks).every((item) => item.pass)

    // 最终数据库/列表没有因为 400 临时表单增加记录
    const finalListResp = await api('GET', `/api/questions?page=1&size=20&subjectId=${testCourseId}`, { token: teacher.token })
    httpRecord('invalid-ui-submit-not-persisted', finalListResp.status === 200 && finalListResp.body?.data?.total === 7, `total=${finalListResp.body?.data?.total}`)

    const failedUi = Object.entries(uiChecks).filter(([, value]) => value !== true)
    if (failedUi.length > 0) {
      throw new Error(`UI 验收存在失败项: ${JSON.stringify(failedUi)}`)
    }

    // 写证据文件
    const uiJson = {
      generatedAt: new Date().toISOString(),
      baseWeb,
      browser: 'Chrome headless',
      viewport: `${viewport.width}x${viewport.height}`,
      uiChecks,
      filterResults: filterResults.map((item) => ({ type: item.type, pass: item.pass, rows: item.rows })),
      layoutChecks,
      realBackend400: errorState,
      persistedSummary: httpJson.uiPersistedRecords,
      screenshots
    }
    fs.writeFileSync(path.join(evidenceDir, 'ui-acceptance.json'), JSON.stringify(uiJson, null, 2), 'utf8')
    fs.writeFileSync(path.join(evidenceDir, 'http-acceptance.json'), JSON.stringify(httpJson, null, 2), 'utf8')

    const header = [
      '# A1-3 Real HTTP + Browser Acceptance Summary',
      `Generated: ${new Date().toISOString()}`,
      `BaseApi: ${baseApi}`,
      `BaseWeb: ${baseWeb}`,
      'IsolatedDatabase: easyexam_a1_3_test',
      'Browser: Chrome headless 1366x768 (layout checks 1024x768 / 768x600)',
      ''
    ]
    fs.writeFileSync(path.join(evidenceDir, 'http-acceptance-summary.txt'), [...header, ...httpLines, ''].join('\n'), 'utf8')

    console.log(JSON.stringify({ httpPassed: httpJson.results.filter((r) => r.pass).length, httpTotal: httpJson.results.length, uiChecks, screenshots: screenshots.length }, null, 2))
  } catch (error) {
    try {
      if (client) {
        const bodyText = await evaluate(client, 'document.body.innerText')
        const shot = await client.send('Page.captureScreenshot', { format: 'png', fromSurface: true })
        fs.writeFileSync(path.join(evidenceDir, 'failure.png'), Buffer.from(shot.data, 'base64'))
        fs.writeFileSync(path.join(evidenceDir, 'failure-page-text.txt'), bodyText, 'utf8')
      }
    } catch {
      // ignore
    }
    throw error
  } finally {
    if (client) {
      client.close()
    }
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
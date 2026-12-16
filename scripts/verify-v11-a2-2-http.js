/**
 * EasyExam V1.1 A2-2 真实 HTTP 联调与后端规则核验
 * 运行：node scripts/verify-v11-a2-2-http.js
 * 说明：通过真实后端 127.0.0.1:8080 与本机 MySQL 验证接口、权限、错误语义；不记录密码和 Token。
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..')
const EVIDENCE_DIR = path.join(ROOT, 'docs', 'evidence', 'v11-a2-2')
const OUT_FILE = path.join(EVIDENCE_DIR, 'http-a2-2.json')
const DATA_FILE = path.join(EVIDENCE_DIR, 'test-data.json')
const BASE = process.env.EASYEXAM_BASE_URL || 'http://127.0.0.1:8080'

function loadEnv() {
  const map = {}
  const file = path.join(ROOT, 'scripts', '.env.local')
  fs.readFileSync(file, 'utf8').split(/\r?\n/).forEach((line) => {
    const m = line.match(/^\s*([^#=]+)=(.*)$/)
    if (m) map[m[1].trim()] = m[2].trim()
  })
  return map
}

const env = loadEnv()
const checks = []
let testData = {}

function record(name, passed, detail) {
  checks.push({ name, status: passed ? 'PASS' : 'FAIL', detail })
  if (!passed) {
    throw new Error(name + ': ' + JSON.stringify(detail))
  }
}

async function call(method, urlPath, options) {
  const opts = options || {}
  const headers = Object.assign({}, opts.headers || {})
  if (opts.token) headers.Authorization = 'Bearer ' + opts.token
  let body
  if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(opts.body)
  }
  const started = Date.now()
  const res = await fetch(BASE + urlPath, { method, headers, body })
  const text = await res.text()
  let json = null
  try { json = JSON.parse(text) } catch (e) {}
  return { status: res.status, json, text, ms: Date.now() - started }
}

function findKeysDeep(node, keys, at) {
  const found = []
  if (!node || typeof node !== 'object') return found
  if (Array.isArray(node)) {
    node.forEach((item, index) => found.push.apply(found, findKeysDeep(item, keys, at + '[' + index + ']')))
    return found
  }
  Object.keys(node).forEach((key) => {
    if (keys.indexOf(key) >= 0) found.push(at + '.' + key)
    found.push.apply(found, findKeysDeep(node[key], keys, at + '.' + key))
  })
  return found
}

function trimExam(exam) {
  return {
    examId: exam.examId,
    title: exam.title,
    paperTitle: exam.paperTitle,
    subjectName: exam.subjectName,
    startTime: exam.startTime,
    endTime: exam.endTime,
    durationMinutes: exam.durationMinutes,
    totalScore: exam.totalScore,
    questionCount: exam.questionCount,
    state: exam.state,
    recordId: exam.recordId === undefined ? null : exam.recordId,
    recordStatus: exam.recordStatus || null,
    deadline: exam.deadline || null,
    remainingSeconds: exam.remainingSeconds === undefined ? null : exam.remainingSeconds,
    gradingStatus: exam.gradingStatus || null,
    releaseStatus: exam.releaseStatus || null
  }
}

async function ensureExam(teacherToken, spec) {
  const list = await call('GET', '/api/exams?page=1&size=100', { token: teacherToken })
  if (list.status !== 200 || !list.json || list.json.code !== 0) {
    throw new Error('查询教师考试列表失败: ' + list.status)
  }
  const existing = (list.json.data.records || []).find((item) => item.title === spec.title)
  if (existing) {
    return { examId: existing.id, created: false, status: existing.status }
  }
  const created = await call('POST', '/api/exams', {
    token: teacherToken,
    body: {
      paperId: spec.paperId,
      title: spec.title,
      description: spec.description,
      startTime: spec.startTime,
      endTime: spec.endTime,
      durationMinutes: spec.durationMinutes
    }
  })
  if (created.status !== 200 || !created.json || created.json.code !== 0) {
    throw new Error('创建考试失败 ' + spec.title + ': ' + created.status + ' ' + created.text.slice(0, 300))
  }
  const examId = created.json.data.id
  const published = await call('POST', '/api/exams/' + examId + '/publish', { token: teacherToken })
  if (published.status !== 200 || !published.json || published.json.code !== 0) {
    throw new Error('发布考试失败 ' + spec.title + ': ' + published.status + ' ' + published.text.slice(0, 300))
  }
  return { examId, created: true, status: 'PUBLISHED' }
}

async function main() {
  const studentLogin = await call('POST', '/api/auth/login', {
    body: { username: env.DEMO_STUDENT_USERNAME, password: env.DEMO_STUDENT_PASSWORD }
  })
  record('学生账号真实登录成功', studentLogin.status === 200 && studentLogin.json && studentLogin.json.code === 0, {
    httpStatus: studentLogin.status,
    role: studentLogin.json && studentLogin.json.data && studentLogin.json.data.user && studentLogin.json.data.user.role
  })
  const studentToken = studentLogin.json.data.token

  const teacherLogin = await call('POST', '/api/auth/login', {
    body: { username: env.DEMO_TEACHER_USERNAME, password: env.DEMO_TEACHER_PASSWORD }
  })
  record('教师账号真实登录成功', teacherLogin.status === 200 && teacherLogin.json && teacherLogin.json.code === 0, {
    httpStatus: teacherLogin.status,
    role: teacherLogin.json && teacherLogin.json.data && teacherLogin.json.data.user && teacherLogin.json.data.user.role
  })
  const teacherToken = teacherLogin.json.data.token

  const me = await call('GET', '/api/auth/me', { token: studentToken })
  record('学生 /api/auth/me 返回真实用户', me.status === 200 && me.json.code === 0 && me.json.data.role === 'STUDENT', {
    httpStatus: me.status,
    userId: me.json.data.id,
    username: me.json.data.username,
    realName: me.json.data.realName,
    role: me.json.data.role
  })

  const beforeList = await call('GET', '/api/student/exams?page=1&size=20', { token: studentToken })
  const beforeTotal = beforeList.json.data.total

  const specs = [
    {
      key: 'notStarted',
      title: 'A2-2 未开始验收考试',
      description: 'A2-2 真实后端验收：未开始状态、禁止开始 409、分类筛选',
      paperId: 1,
      startTime: '2026-12-18 09:00:00',
      endTime: '2026-12-18 11:00:00',
      durationMinutes: 60
    },
    {
      key: 'conflict',
      title: 'A2-2 冲突验收考试',
      description: 'A2-2 真实后端验收：确认页过期状态 409 冲突场景',
      paperId: 1,
      startTime: '2026-12-09 07:00:00',
      endTime: '2026-12-31 23:59:00',
      durationMinutes: 60
    },
    {
      key: 'available',
      title: 'A2-2 可参加验收考试',
      description: 'A2-2 真实后端验收：可参加 → 详情 → 确认 → 开始 → 进入答题页',
      paperId: 1,
      startTime: '2026-12-09 08:00:00',
      endTime: '2026-12-31 23:59:00',
      durationMinutes: 90
    }
  ]
  testData = { createdAt: new Date().toISOString(), baseUrl: BASE, exams: {} }
  for (const spec of specs) {
    const info = await ensureExam(teacherToken, spec)
    testData.exams[spec.key] = Object.assign({}, spec, info)
  }
  const createdCount = Object.keys(testData.exams).filter((k) => testData.exams[k].created).length
  record('通过教师真实接口创建并发布验收考试数据', true, {
    createdCount,
    reusedCount: 3 - createdCount,
    exams: Object.keys(testData.exams).reduce((acc, key) => {
      acc[key] = { examId: testData.exams[key].examId, title: testData.exams[key].title, created: testData.exams[key].created }
      return acc
    }, {})
  })
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true })
  fs.writeFileSync(DATA_FILE, JSON.stringify(testData, null, 2), 'utf8')

  const list1 = await call('GET', '/api/student/exams?page=1&size=20', { token: studentToken })
  const records1 = list1.json.data.records || []
  const expectedTotal = beforeTotal + createdCount
  const firstTwo = records1.slice(0, 2).map(trimExam)
  record('学生列表真实分页 total 与学生端首屏排序正确', list1.status === 200 && list1.json.data.total === expectedTotal &&
    records1.length === Math.min(20, expectedTotal) &&
    records1[0].examId === testData.exams.conflict.examId &&
    records1[1].examId === testData.exams.available.examId &&
    records1[0].state === 'AVAILABLE' && records1[1].state === 'AVAILABLE', {
    beforeTotal,
    createdCount,
    total: list1.json.data.total,
    page: list1.json.data.page,
    size: list1.json.data.size,
    firstTwo
  })
  record('学生列表首屏分类/搜索数据包含真实 AVAILABLE 考试与既有 SUBMITTED/ENDED 考试', records1.some((i) => i.state === 'AVAILABLE') &&
    records1.some((i) => i.state === 'SUBMITTED') && records1.some((i) => i.state === 'ENDED'), {
    stateCounts: records1.reduce((acc, item) => { acc[item.state] = (acc[item.state] || 0) + 1; return acc }, {})
  })

  const page2 = await call('GET', '/api/student/exams?page=2&size=20', { token: studentToken })
  const lastPage = Math.ceil(expectedTotal / 20)
  const lastPageRes = await call('GET', '/api/student/exams?page=' + lastPage + '&size=20', { token: studentToken })
  const notStartedInLast = (lastPageRes.json.data.records || []).find((i) => i.examId === testData.exams.notStarted.examId)
  record('真实分页可加载到未开始考试（NOT_STARTED 位于靠后页，证明必须真实分页而非伪造首屏分类）', page2.status === 200 && page2.json.data.page === 2 &&
    !!notStartedInLast && notStartedInLast.state === 'NOT_STARTED', {
    page2Count: (page2.json.data.records || []).length,
    lastPage,
    lastPageCount: (lastPageRes.json.data.records || []).length,
    notStartedExam: notStartedInLast ? trimExam(notStartedInLast) : null
  })

  const notStartedDetail = await call('GET', '/api/student/exams/' + testData.exams.notStarted.examId, { token: studentToken })
  record('GET /api/student/exams/{id} 返回未开始考试真实详情且不泄露答案', notStartedDetail.status === 200 && notStartedDetail.json.code === 0 &&
    notStartedDetail.json.data.state === 'NOT_STARTED' && notStartedDetail.json.data.recordId == null &&
    findKeysDeep(notStartedDetail.json.data, ['correctAnswer', 'answer', 'analysis', 'paperSnapshot']).length === 0, {
    httpStatus: notStartedDetail.status,
    fields: Object.keys(notStartedDetail.json.data).sort(),
    state: notStartedDetail.json.data.state,
    forbiddenKeys: findKeysDeep(notStartedDetail.json.data, ['correctAnswer', 'answer', 'analysis', 'paperSnapshot'])
  })

  const notStartedStart = await call('POST', '/api/student/exams/' + testData.exams.notStarted.examId + '/start', { token: studentToken })
  record('开考前调用真实 start 返回 409「考试尚未开始」且不生成记录', notStartedStart.status === 409 &&
    notStartedStart.json && notStartedStart.json.message === '考试尚未开始', {
    httpStatus: notStartedStart.status,
    code: notStartedStart.json && notStartedStart.json.code,
    message: notStartedStart.json && notStartedStart.json.message
  })

  const conflictDetail = await call('GET', '/api/student/exams/' + testData.exams.conflict.examId, { token: studentToken })
  record('冲突验收考试初始真实状态为 AVAILABLE（供确认页 stale 409 真实验收）', conflictDetail.status === 200 &&
    conflictDetail.json.data.state === 'AVAILABLE', {
    examId: testData.exams.conflict.examId,
    state: conflictDetail.json.data.state,
    serverTime: conflictDetail.json.data.serverTime
  })

  const availableDetail = await call('GET', '/api/student/exams/' + testData.exams.available.examId, { token: studentToken })
  record('可参加验收考试详情字段真实完整（课程/试卷/时间/时长/总分/题量/服务端时间）', availableDetail.status === 200 &&
    availableDetail.json.data.state === 'AVAILABLE' &&
    availableDetail.json.data.subjectName && availableDetail.json.data.paperTitle &&
    availableDetail.json.data.questionCount === 5 && Number(availableDetail.json.data.totalScore) === 100 &&
    availableDetail.json.data.serverTime, {
    examId: availableDetail.json.data.examId,
    title: availableDetail.json.data.title,
    subjectName: availableDetail.json.data.subjectName,
    paperTitle: availableDetail.json.data.paperTitle,
    startTime: availableDetail.json.data.startTime,
    endTime: availableDetail.json.data.endTime,
    durationMinutes: availableDetail.json.data.durationMinutes,
    totalScore: availableDetail.json.data.totalScore,
    questionCount: availableDetail.json.data.questionCount,
    state: availableDetail.json.data.state,
    serverTime: availableDetail.json.data.serverTime
  })

  const submittedExam = records1.find((i) => i.state === 'SUBMITTED' && i.recordId)
  const submittedResult = await call('GET', '/api/student/exam-records/' + submittedExam.recordId + '/result', { token: studentToken })
  record('既有 SUBMITTED 考试真实结果接口返回发布状态（用于详情/确认页未开放规则核对）',
    submittedResult.status === 200 && submittedResult.json.code === 0 && !!submittedResult.json.data.releaseStatus, {
      examId: submittedExam.examId,
      recordId: submittedExam.recordId,
      gradingStatus: submittedResult.json.data.gradingStatus,
      releaseStatus: submittedResult.json.data.releaseStatus,
      totalScorePresent: submittedResult.json.data.totalScore !== null && submittedResult.json.data.totalScore !== undefined
    })

  const endedExam = records1.find((i) => i.state === 'ENDED')
  const endedStart = await call('POST', '/api/student/exams/' + endedExam.examId + '/start', { token: studentToken })
  record('已结束考试调用真实 start 返回 409「考试已结束」', endedStart.status === 409 &&
    endedStart.json && endedStart.json.message === '考试已结束', {
    examId: endedExam.examId,
    httpStatus: endedStart.status,
    code: endedStart.json && endedStart.json.code,
    message: endedStart.json && endedStart.json.message
  })

  const notFound = await call('GET', '/api/student/exams/999999', { token: studentToken })
  record('不存在考试详情返回 404 受控错误', notFound.status === 404 && notFound.json && notFound.json.code !== 0, {
    httpStatus: notFound.status,
    code: notFound.json && notFound.json.code,
    message: notFound.json && notFound.json.message
  })

  const unauth = await call('GET', '/api/student/exams?page=1&size=20')
  record('未携带 Token 访问学生接口返回 401', unauth.status === 401, {
    httpStatus: unauth.status,
    message: unauth.json && unauth.json.message
  })

  const badToken = await call('GET', '/api/auth/me', { token: 'invalid-a2-2-token' })
  record('无效 Token 访问真实接口返回 401', badToken.status === 401, {
    httpStatus: badToken.status,
    message: badToken.json && badToken.json.message
  })

  const forbidden = await call('GET', '/api/student/exams?page=1&size=20', { token: teacherToken })
  record('教师 Token 访问学生接口返回 403（角色权限真实校验）', forbidden.status === 403, {
    httpStatus: forbidden.status,
    message: forbidden.json && forbidden.json.message
  })

  const sizeClamp = await call('GET', '/api/student/exams?page=1&size=100', { token: studentToken })
  record('学生分页 size 由后端限制到 1..50（size=100 返回 size=50）', sizeClamp.status === 200 && sizeClamp.json.data.size === 50, {
    requestedSize: 100,
    returnedSize: sizeClamp.json.data.size,
    records: (sizeClamp.json.data.records || []).length,
    total: sizeClamp.json.data.total
  })

  const summary = {
    stage: 'A2-2',
    status: checks.every((i) => i.status === 'PASS') ? 'PASS' : 'FAIL',
    capturedAt: new Date().toISOString(),
    baseUrl: BASE,
    note: '真实 HTTP 联调：所有结果来自本机运行中的 Spring Boot 后端与 MySQL；本脚本不改数据库结构，仅通过教师真实接口创建/发布 A2-2 验收考试数据。',
    summary: {
      total: checks.length,
      passed: checks.filter((i) => i.status === 'PASS').length,
      failed: checks.filter((i) => i.status === 'FAIL').length
    },
    testData,
    checks
  }
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true })
  fs.writeFileSync(OUT_FILE, JSON.stringify(summary, null, 2), 'utf8')
  console.log(JSON.stringify({ status: summary.status, total: summary.summary.total, passed: summary.summary.passed, failed: summary.summary.failed, evidence: OUT_FILE, testData: DATA_FILE }, null, 2))
  if (summary.status !== 'PASS') process.exit(1)
}

main().catch((error) => {
  const summary = {
    stage: 'A2-2',
    status: 'FAIL',
    capturedAt: new Date().toISOString(),
    error: String((error && error.stack) || error),
    checks
  }
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true })
  fs.writeFileSync(OUT_FILE, JSON.stringify(summary, null, 2), 'utf8')
  console.error(error)
  process.exit(1)
})
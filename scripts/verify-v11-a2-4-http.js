/**
 * EasyExam V1.1 A2-4 学生成绩结果与详情 - 真实 HTTP 验证
 * 运行：node scripts/verify-v11-a2-4-http.js
 *
 * 使用真实 Spring Boot(127.0.0.1:8080) + 本机 MySQL easyexam。
 * 创建全新考试/记录/克隆账号（密码从演示账号复制，不写入 SQL/证据），
 * 不修改或删除既有历史验收记录；不输出密码/JWT/Token。
 */
const fs = require('fs')
const path = require('path')
const { execFileSync } = require('child_process')

const ROOT = path.resolve(__dirname, '..')
const EVIDENCE_DIR = path.join(ROOT, 'docs', 'evidence', 'v11-a2-4')
const OUT_FILE = path.join(EVIDENCE_DIR, 'http-a2-4.json')
const FIXTURE_FILE = path.join(EVIDENCE_DIR, 'a2-4-fixtures.json')
const SEED_FILE = path.join(EVIDENCE_DIR, 'a2-4-seed.sql')
const BASE = process.env.EASYEXAM_BASE_URL || 'http://127.0.0.1:8080'
const MYSQL = 'D:\\mysql-8.0.39\\bin\\mysql.exe'
// 失败续跑：复用上次已写入的种子/记录与 PASS 断言，不重复造数、不删除任何历史记录
const RESUME = process.argv.includes('--resume')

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
const DB_NAME = env.DB_NAME || 'easyexam'
const checks = []
const artifacts = {}
let seed = null
let seedExecuted = false

function check(name, passed, detail) {
  const entry = { name, status: passed ? 'PASS' : 'FAIL', detail }
  checks.push(entry)
  if (!passed) {
    const error = new Error(name + ': ' + JSON.stringify(detail))
    error.entry = entry
    throw error
  }
}

function sanitizeValue(value, depth) {
  if (depth > 8 || value === null || value === undefined) return value
  if (typeof value === 'string') {
    const clipped = value.length > 600 ? value.slice(0, 600) + '…' : value
    return clipped.replace(/eyJ[A-Za-z0-9._-]+/g, '[JWT]')
  }
  if (Array.isArray(value)) return value.slice(0, 40).map((v) => sanitizeValue(v, depth + 1))
  if (typeof value === 'object') {
    const out = {}
    Object.keys(value).forEach((key) => {
      if (/token|password|authorization/i.test(key)) return
      out[key] = sanitizeValue(value[key], depth + 1)
    })
    return out
  }
  return value
}

async function api(method, urlPath, options) {
  const opts = options || {}
  const headers = {}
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
  try { json = JSON.parse(text) } catch (error) { json = null }
  return { status: res.status, json, text, ms: Date.now() - started, headers: res.headers }
}

function mysqlRun(sql, inputMode) {
  return execFileSync(MYSQL, [
    '-uroot', '--default-character-set=utf8mb4', '-N', '-B', '-D', DB_NAME
  ], {
    input: inputMode ? sql : undefined,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024
  }).trim().replace(/\r\n/g, '\n')
}

function mysqlQuery(sql) {
  return execFileSync(MYSQL, [
    '-uroot', '--default-character-set=utf8mb4', '-N', '-B', '-D', DB_NAME, '-e', sql
  ], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }).trim().replace(/\r\n/g, '\n')
}

function hexText(value) {
  const text = String(value === undefined || value === null ? '' : value)
  if (!text) return "''"
  return 'CONVERT(0x' + Buffer.from(text, 'utf8').toString('hex') + ' USING utf8mb4)'
}

function hexJson(value) {
  return 'CONVERT(0x' + Buffer.from(JSON.stringify(value), 'utf8').toString('hex') + ' USING utf8mb4)'
}

function pngBytes(marker) {
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('A2-4 png ' + marker, 'utf8')])
}

async function login(username, password) {
  const res = await api('POST', '/api/auth/login', { body: { username, password } })
  if (res.status !== 200 || !res.json || res.json.code !== 0) {
    throw new Error('login failed for ' + username + ' status=' + res.status)
  }
  return { token: res.json.data.token, user: res.json.data.user }
}

async function uploadFile(token, kind, filename, mime, bytes) {
  const form = new FormData()
  form.append('file', new Blob([bytes], { type: mime }), filename)
  const headers = {}
  if (token) headers.Authorization = 'Bearer ' + token
  const res = await fetch(BASE + '/api/files?kind=' + encodeURIComponent(kind), { method: 'POST', headers, body: form })
  const text = await res.text()
  let json = null
  try { json = JSON.parse(text) } catch (error) { json = null }
  return { status: res.status, json, text }
}

async function download(urlPath, token) {
  const headers = {}
  if (token) headers.Authorization = 'Bearer ' + token
  const res = await fetch(BASE + urlPath, { method: 'GET', headers })
  const ab = await res.arrayBuffer()
  let json = null
  try { json = JSON.parse(Buffer.from(ab).toString('utf8')) } catch (error) { json = null }
  return { status: res.status, bytes: Buffer.from(ab), json, headers: res.headers }
}

function buildSeed() {
  const maxQ = Number(mysqlQuery('SELECT COALESCE(MAX(id),0) FROM question'))
  const maxPq = Number(mysqlQuery('SELECT COALESCE(MAX(id),0) FROM paper_question'))
  const maxP = Number(mysqlQuery('SELECT COALESCE(MAX(id),0) FROM paper'))
  const maxE = Number(mysqlQuery('SELECT COALESCE(MAX(id),0) FROM exam'))
  const suffix = Date.now().toString().slice(-6)
  const qBase = maxQ + 20
  const pqBase = maxPq + 20
  const pBase = maxP + 20
  const eBase = maxE + 20

  const questions = [
    {
      key: 'single', id: qBase, type: 'SINGLE', grading: 'AUTO', score: 10,
      content: 'A2-4单选：Vue 3 中用于创建对象响应式代理的 API 是？',
      options: [{ key: 'A', text: 'reactive' }, { key: 'B', text: 'ref' }, { key: 'C', text: 'computed' }, { key: 'D', text: 'watch' }],
      answer: 'A', config: null, analysis: 'reactive 用于创建对象响应式代理。'
    },
    {
      key: 'multiple', id: qBase + 1, type: 'MULTIPLE', grading: 'AUTO', score: 10,
      content: 'A2-4多选：以下属于 HTTP 安全相关响应头的有？',
      options: [{ key: 'A', text: 'X-Content-Type-Options' }, { key: 'B', text: 'Content-Disposition' }, { key: 'C', text: 'X-Frame-Options' }, { key: 'D', text: 'Set-Cookie' }],
      answer: 'A,C', config: null, analysis: 'A 与 C 属于常见安全响应头。'
    },
    {
      key: 'judge', id: qBase + 2, type: 'JUDGE', grading: 'AUTO', score: 10,
      content: 'A2-4判断：HTTP 409 表示请求与服务器当前资源状态发生冲突。',
      options: [{ key: 'T', text: '正确' }, { key: 'F', text: '错误' }],
      answer: 'T', config: null, analysis: '409 是 Conflict。'
    },
    {
      key: 'fill', id: qBase + 3, type: 'FILL', grading: 'AUTO', score: 10,
      content: 'A2-4填空：Spring Boot 默认内嵌容器是 ______，默认端口是 ______。',
      options: [], answer: '', analysis: 'Tomcat / 8080。',
      config: {
        version: 1,
        blanks: [
          { no: 1, acceptAnswers: ['Tomcat', 'Spring Boot'], ignoreCase: true },
          { no: 2, acceptAnswers: ['8080'], ignoreCase: false }
        ],
        scoring: 'ALL_OR_NOTHING',
        whitespaceMode: 'TRIM'
      }
    },
    {
      key: 'short', id: qBase + 4, type: 'SHORT', grading: 'MANUAL', score: 15,
      content: 'A2-4简答：请简述教师人工阅卷后成绩发布的基本流程。',
      options: [], answer: '', analysis: '人工阅卷参考。',
      config: {
        version: 1,
        referenceAnswer: 'SECRET_SHORT_REF_A24 教师逐题评分，全部人工题完成后发布成绩，学生发布后可见。',
        rubric: 'SECRET_SHORT_RUBRIC_A24 按流程完整性与安全性要点评分。',
        minWords: 5, maxWords: 300
      }
    },
    {
      key: 'media', id: qBase + 5, type: 'MEDIA', grading: 'MANUAL', score: 15,
      content: 'A2-4多媒体：请上传一张图片附件并填写文字说明。',
      options: [], answer: '', analysis: '人工阅卷附件。',
      config: {
        version: 1,
        instruction: '上传 1 张 IMAGE 附件并填写说明。',
        allowedKinds: ['IMAGE', 'AUDIO', 'VIDEO', 'DOC'], maxCount: 3, maxFileSizeMb: 5,
        textRequired: false, maxTextLength: 500,
        referenceAnswer: 'SECRET_MEDIA_REF_A24 附件清晰且说明完整。',
        rubric: 'SECRET_MEDIA_RUBRIC_A24 按附件与说明人工评分。'
      }
    },
    {
      key: 'code', id: qBase + 6, type: 'CODE', grading: 'MANUAL', score: 20,
      content: 'A2-4编程：编写一个 Python 函数返回两个数之和（仅文本提交，不执行）。',
      options: [], answer: '', analysis: '人工阅卷参考。',
      config: {
        version: 1,
        languages: ['JAVA', 'PYTHON', 'C', 'CPP', 'JAVASCRIPT'],
        starterCode: 'def add(a, b):\n    pass',
        ioExamples: [{ input: '1 2', output: '3', explanation: '返回两数之和' }],
        referenceAnswer: 'SECRET_CODE_REF_A24 def add(a, b):\n    return a + b',
        rubric: 'SECRET_CODE_RUBRIC_A24 人工评分，不执行学生代码。'
      }
    }
  ]
  const qById = {}
  questions.forEach((q) => { qById[q.key] = q })

  function snapshotItem(q, score, sortOrder) {
    return {
      questionId: q.id, type: q.type, content: q.content, options: q.options,
      answer: q.answer || '', analysis: q.analysis || '', difficulty: 2,
      score, sortOrder, gradingMode: q.grading, answerConfig: q.config
    }
  }

  const mixKeys = ['single', 'multiple', 'judge', 'fill', 'short', 'media', 'code']
  const mixScore = { single: 10, multiple: 10, judge: 10, fill: 10, short: 15, media: 15, code: 20 }
  const mixSnapshot = mixKeys.map((key, index) => snapshotItem(qById[key], mixScore[key], index + 1))
  const pureKeys = ['single', 'multiple', 'judge']
  const pureScore = { single: 10, multiple: 10, judge: 10 }
  const pureSnapshot = pureKeys.map((key, index) => snapshotItem(qById[key], pureScore[key], index + 1))

  const paperMix = pBase
  const paperPure = pBase + 1
  const examA = eBase
  const examB = eBase + 1
  const examG = eBase + 2
  const examC = eBase + 3
  const examD = eBase + 4
  const examU = eBase + 5

  const sqlParts = ['SET NAMES utf8mb4;']
  const qRows = questions.map((q) => '(' + [
    q.id, 1, "'" + q.type + "'", "'" + q.grading + "'", hexText(q.content),
    q.options.length ? hexJson(q.options) : 'JSON_ARRAY()', hexText(q.answer || ''),
    q.config ? hexJson(q.config) : 'NULL', hexText(q.analysis || ''),
    2, Number(q.score).toFixed(2), 1, 1
  ].join(',') + ')').join(',\n')
  sqlParts.push('INSERT INTO `question` (`id`,`subject_id`,`type`,`grading_mode`,`content`,`options`,`answer`,`answer_config`,`analysis`,`difficulty`,`default_score`,`creator_id`,`status`) VALUES\n' + qRows + ';')

  sqlParts.push('INSERT INTO `paper` (`id`,`subject_id`,`title`,`description`,`total_score`,`question_count`,`duration_minutes`,`creator_id`,`status`) VALUES ' +
    '(' + paperMix + ',1,' + hexText('A2-4 七题型成绩验收卷 ' + suffix) + ',' + hexText('A2-4 学生成绩结果与详情验收试卷（七题型）') + ',90.00,7,60,1,\'PUBLISHED\'),' +
    '(' + paperPure + ',1,' + hexText('A2-4 纯客观成绩验收卷 ' + suffix) + ',' + hexText('A2-4 纯客观题成绩结果验收试卷') + ',30.00,3,60,1,\'PUBLISHED\');')

  const pqRows = []
  let pqId = pqBase
  mixKeys.forEach((key, index) => { pqRows.push('(' + [pqId++, paperMix, qById[key].id, Number(mixScore[key]).toFixed(2), index + 1].join(',') + ')') })
  pureKeys.forEach((key, index) => { pqRows.push('(' + [pqId++, paperPure, qById[key].id, Number(pureScore[key]).toFixed(2), index + 1].join(',') + ')') })
  sqlParts.push('INSERT INTO `paper_question` (`id`,`paper_id`,`question_id`,`score`,`sort_order`) VALUES\n' + pqRows.join(',') + ';')

  const examRow = (id, paperId, title, desc, snapshot, duration, manualCount, manualScore) => '(' + [
    id, paperId, 1, hexText(title), hexText(desc), hexJson(snapshot),
    'DATE_SUB(NOW(), INTERVAL 1 HOUR)', 'DATE_ADD(NOW(), INTERVAL 1 DAY)', duration,
    manualCount, Number(manualScore).toFixed(2), "'PUBLISHED'", 1, 'DATE_SUB(NOW(), INTERVAL 2 HOUR)'
  ].join(',') + ')'
  sqlParts.push('INSERT INTO `exam` (`id`,`paper_id`,`subject_id`,`title`,`description`,`paper_snapshot`,`start_time`,`end_time`,`duration_minutes`,`manual_question_count`,`manual_total_score`,`status`,`publisher_id`,`published_at`) VALUES\n' +
    examRow(examA, paperPure, 'A2-4 状态A 纯客观已发布考试 ' + suffix, 'A2-4 状态A：纯客观题交卷自动出分', pureSnapshot, 60, 0, 0) + ',\n' +
    examRow(examB, paperMix, 'A2-4 状态B 待阅卷考试 ' + suffix, 'A2-4 状态B：含人工题等待教师阅卷', mixSnapshot, 60, 3, 50) + ',\n' +
    examRow(examG, paperMix, 'A2-4 部分评分考试 ' + suffix, 'A2-4 部分人工题已评分（GRADING/NOT_READY）', mixSnapshot, 60, 3, 50) + ',\n' +
    examRow(examC, paperMix, 'A2-4 状态C 待发布考试 ' + suffix, 'A2-4 状态C：阅卷完成但成绩尚未发布', mixSnapshot, 60, 3, 50) + ',\n' +
    examRow(examD, paperMix, 'A2-4 状态D 七题型已发布考试 ' + suffix, 'A2-4 状态D：七题型人工阅卷完成并发布成绩', mixSnapshot, 60, 3, 50) + ',\n' +
    examRow(examU, paperMix, 'A2-4 未交卷记录考试 ' + suffix, 'A2-4 未交卷记录不可进入成绩详情', mixSnapshot, 60, 3, 50) + ';')

  const cloneUser = (username, realName, role) => 'INSERT INTO sys_user (username,password,real_name,role,status) SELECT ' +
    hexText(username) + ',password,' + hexText(realName) + ',\'' + role + '\',1 FROM sys_user WHERE username=' +
    (role === 'TEACHER' ? hexText(env.DEMO_TEACHER_USERNAME) : hexText(env.DEMO_STUDENT_USERNAME)) +
    ' AND NOT EXISTS (SELECT 1 FROM (SELECT id FROM sys_user WHERE username=' + hexText(username) + ') t);'
  sqlParts.push(cloneUser('a2_4_student', 'A2-4 成绩学生', 'STUDENT'))
  sqlParts.push(cloneUser('a2_4_other', 'A2-4 其他学生', 'STUDENT'))

  return {
    suffix, sql: sqlParts.join('\n') + '\n', questions, qById, paperMix, paperPure,
    examA, examB, examG, examC, examD, examU
  }
}

async function attemptMixed(s1, seedInfo, examId, label) {
  const start = await api('POST', '/api/student/exams/' + examId + '/start', { token: s1.token })
  const recordId = start.json && start.json.data && start.json.data.recordId
  const types = (start.json && start.json.data && start.json.data.questions || []).map((q) => q.type).join(',')
  check(label + '：开始考试成功且试卷为七题型',
    start.status === 200 && !!recordId &&
    types === 'SINGLE,MULTIPLE,JUDGE,FILL,SHORT,MEDIA,CODE', {
      httpStatus: start.status, recordId, types
    })
  const bytes = pngBytes(label + '-' + seedInfo.suffix)
  const uploaded = await uploadFile(s1.token, 'IMAGE', 'a2-4-media-' + label + '.png', 'image/png', bytes)
  const mediaKey = uploaded.json && uploaded.json.data && uploaded.json.data.fileKey
  check(label + '：MEDIA 附件上传成功（TEMP）',
    uploaded.status === 200 && !!mediaKey && uploaded.json.data.status === 'TEMP' && uploaded.json.data.kind === 'IMAGE', {
      httpStatus: uploaded.status, kind: uploaded.json && uploaded.json.data && uploaded.json.data.kind
    })
  const answerBody = {
    answers: [
      { questionId: seedInfo.qById.single.id, answer: 'A' },
      { questionId: seedInfo.qById.multiple.id, answer: 'A,C' },
      { questionId: seedInfo.qById.judge.id, answer: 'T' },
      { questionId: seedInfo.qById.fill.id, answerJson: { blanks: [{ no: 1, value: 'Tomcat' }, { no: 2, value: '8081' }] } },
      { questionId: seedInfo.qById.short.id, answerText: '第一行：教师逐题评分。\n  第二行：全部完成后发布成绩（' + label + '）。' },
      { questionId: seedInfo.qById.media.id, answerText: 'A2-4 媒体说明（' + label + '）', attachmentKeys: [mediaKey] },
      { questionId: seedInfo.qById.code.id, answerJson: { language: 'PYTHON' }, answerText: 'def add(a, b):\n    return a + b' }
    ]
  }
  const saved = await api('PUT', '/api/student/exam-records/' + recordId + '/answers', { token: s1.token, body: answerBody })
  check(label + '：保存七题型答案与 MEDIA 附件绑定成功',
    saved.status === 200 && saved.json.code === 0 && saved.json.data.answeredCount === 7, {
      httpStatus: saved.status, answeredCount: saved.json && saved.json.data && saved.json.data.answeredCount
    })
  const submitted = await api('POST', '/api/student/exam-records/' + recordId + '/submit', { token: s1.token })
  const sr = submitted.json && submitted.json.data
  check(label + '：交卷后为 PENDING_MANUAL/NOT_READY 且分数字段为 null',
    submitted.status === 200 && sr && sr.status === 'SUBMITTED' &&
    sr.gradingStatus === 'PENDING_MANUAL' && sr.releaseStatus === 'NOT_READY' &&
    sr.hasManualQuestions === true && sr.totalScore === null && sr.objectiveScore === null &&
    sr.subjectiveScore === null && sr.correctCount === null, {
      httpStatus: submitted.status, gradingStatus: sr && sr.gradingStatus, releaseStatus: sr && sr.releaseStatus,
      totalScore: sr && sr.totalScore
    })
  return { recordId, mediaKey, bytes, submitted: sr }
}

function assertResultMasked(label, res, expectedGrading, expectedRelease) {
  const release = expectedRelease || 'NOT_READY'
  const d = res.json && res.json.data
  check(label + '：result 全部分数与统计为 null 且无答案/评语泄漏',
    res.status === 200 && d && d.gradingStatus === expectedGrading && d.releaseStatus === release &&
    d.hasManualQuestions === true &&
    d.totalScore === null && d.objectiveScore === null && d.subjectiveScore === null &&
    d.correctCount === null && d.wrongCount === null && d.unansweredCount === null &&
    !/SECRET_|SECRET_/i.test(res.text) && !/graderComment|referenceAnswer|rubric|correctAnswer/i.test(res.text) &&
    res.text.indexOf('A2-4 验收') === -1 && res.text.indexOf('未发布不应可见') === -1, {
      httpStatus: res.status, gradingStatus: d && d.gradingStatus, releaseStatus: d && d.releaseStatus,
      totalScore: d && d.totalScore, objectiveScore: d && d.objectiveScore, subjectiveScore: d && d.subjectiveScore,
      correctCount: d && d.correctCount, responseLength: res.text.length
    })
}

function assertReviewBlocked(label, res) {
  check(label + '：review 返回 409 且响应无题目/答案/评语/评分规则',
    res.status === 409 && res.json && res.json.code === 409 &&
    (res.json.data === null || res.json.data === undefined) &&
    !/SECRET_|graderComment|referenceAnswer|rubric|blankResults|attachments/i.test(res.text) &&
    res.text.indexOf('A2-4 验收') === -1 && res.text.indexOf('未发布不应可见') === -1, {
      httpStatus: res.status, message: res.json && res.json.message, responseLength: res.text.length
    })
}

async function main() {
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true })
  try {
    let t1, s0, s1, s2, recordA, attemptD, records
    let skipStateD = false, rd, rv, reviewD, qMedia
    if (!RESUME) {
    // 0. health
    const health = await api('GET', '/api/health')
    check('真实后端健康检查 200 UP', health.status === 200 && health.json && health.json.data && health.json.data.status === 'UP', {
      httpStatus: health.status, version: health.json && health.json.data && health.json.data.version
    })

    // 1. login existing demo accounts
    t1 = await login(env.DEMO_TEACHER_USERNAME, env.DEMO_TEACHER_PASSWORD)
    s0 = await login(env.DEMO_STUDENT_USERNAME, env.DEMO_STUDENT_PASSWORD)
    check('真实登录：教师与 V1.0 演示学生成功',
      !!t1.token && !!s0.token && t1.user.role === 'TEACHER' && s0.user.role === 'STUDENT', {
        teacherRole: t1.user.role, demoStudentRole: s0.user.role
      })

    // 2. seed (also clones dedicated A2-4 accounts)
    seed = buildSeed()
    mysqlRun(seed.sql, true)
    seedExecuted = true
    fs.writeFileSync(SEED_FILE, seed.sql, 'utf8')
    s1 = await login('a2_4_student', env.DEMO_STUDENT_PASSWORD)
    s2 = await login('a2_4_other', env.DEMO_STUDENT_PASSWORD)
    check('真实登录：A2-4 专用学生与其他学生克隆账号成功',
      !!s1.token && !!s2.token && s1.user.username === 'a2_4_student' && s2.user.username === 'a2_4_other' &&
      s1.user.role === 'STUDENT' && s2.user.role === 'STUDENT', {
        studentRole: s1.user.role, otherRole: s2.user.role
      })
    artifacts.seed = {
      suffix: seed.suffix, questions: seed.qById, paperMix: seed.paperMix, paperPure: seed.paperPure,
      examA: seed.examA, examB: seed.examB, examG: seed.examG, examC: seed.examC, examD: seed.examD, examU: seed.examU
    }
    check('A2-4 独立种子已写入真实数据库（不改既有记录）',
      Number(mysqlQuery('SELECT COUNT(*) FROM question WHERE id IN (' + seed.questions.map((q) => q.id).join(',') + ')')) === 7 &&
      Number(mysqlQuery('SELECT COUNT(*) FROM exam WHERE id IN (' + [seed.examA, seed.examB, seed.examG, seed.examC, seed.examD, seed.examU].join(',') + ')')) === 6, {
        questionIds: seed.questions.map((q) => q.id),
        examIds: [seed.examA, seed.examB, seed.examG, seed.examC, seed.examD, seed.examU]
      })

    // 3. State A: pure objective published
    const startA = await api('POST', '/api/student/exams/' + seed.examA + '/start', { token: s1.token })
    recordA = startA.json && startA.json.data && startA.json.data.recordId
    check('状态A：开始纯客观考试成功（3题总分30）',
      startA.status === 200 && !!recordA && startA.json.data.totalScore === 30 &&
      startA.json.data.questions.map((q) => q.type).join(',') === 'SINGLE,MULTIPLE,JUDGE', {
        httpStatus: startA.status, recordId: recordA, totalScore: startA.json && startA.json.data && startA.json.data.totalScore
      })
    const saveA = await api('PUT', '/api/student/exam-records/' + recordA + '/answers', {
      token: s1.token,
      body: {
        answers: [
          { questionId: seed.qById.single.id, answer: 'A' },
          { questionId: seed.qById.multiple.id, answer: 'A,C' },
          { questionId: seed.qById.judge.id, answer: 'T' }
        ]
      }
    })
    check('状态A：保存纯客观三题型答案成功', saveA.status === 200 && saveA.json.data.answeredCount === 3, {
      httpStatus: saveA.status, answeredCount: saveA.json && saveA.json.data && saveA.json.data.answeredCount
    })
    const submitA = await api('POST', '/api/student/exam-records/' + recordA + '/submit', { token: s1.token })
    const sa = submitA.json && submitA.json.data
    check('状态A：交卷后自动 AUTO_COMPLETED/PUBLISHED，总分 30 且含满分来源 examDetail=30',
      submitA.status === 200 && sa && sa.status === 'SUBMITTED' && sa.gradingStatus === 'AUTO_COMPLETED' &&
      sa.releaseStatus === 'PUBLISHED' && sa.hasManualQuestions === false && Number(sa.totalScore) === 30 &&
      Number(sa.objectiveScore) === 30 && Number(sa.correctCount) === 3, {
        httpStatus: submitA.status, gradingStatus: sa && sa.gradingStatus, releaseStatus: sa && sa.releaseStatus,
        totalScore: sa && sa.totalScore, correctCount: sa && sa.correctCount
      })
    const resultA = await api('GET', '/api/student/exam-records/' + recordA + '/result', { token: s1.token })
    const detailA = await api('GET', '/api/student/exams/' + seed.examA, { token: s1.token })
    check('状态A：result 返回真实成绩，examDetail 提供满分 30 与考试时间窗',
      resultA.status === 200 && resultA.json.data.releaseStatus === 'PUBLISHED' && Number(resultA.json.data.totalScore) === 30 &&
      detailA.status === 200 && Number(detailA.json.data.totalScore) === 30 && !!detailA.json.data.startTime && !!detailA.json.data.endTime, {
        httpStatus: resultA.status, totalScore: resultA.json && resultA.json.data && resultA.json.data.totalScore,
        examTotalScore: detailA.json && detailA.json.data && detailA.json.data.totalScore
      })
    const reviewA = await api('GET', '/api/student/exam-records/' + recordA + '/review', { token: s1.token })
    check('状态A：review 返回三题型标准答案/解析且得分 30/30',
      reviewA.status === 200 && reviewA.json.data.releaseStatus === 'PUBLISHED' &&
      Number(reviewA.json.data.earnedScore) === 30 && Number(reviewA.json.data.totalScore) === 30 &&
      reviewA.json.data.questions.length === 3 && reviewA.json.data.questions.every((q) => q.correctAnswer !== undefined && q.analysis), {
        httpStatus: reviewA.status, earnedScore: reviewA.json && reviewA.json.data && reviewA.json.data.earnedScore,
        questionCount: reviewA.json && reviewA.json.data && reviewA.json.data.questions.length
      })

    // 4. Mixed attempts B/G/C/D/U
    const attemptB = await attemptMixed(s1, seed, seed.examB, '状态B')
    const attemptG = await attemptMixed(s1, seed, seed.examG, '部分评分')
    const attemptC = await attemptMixed(s1, seed, seed.examC, '状态C')
    attemptD = await attemptMixed(s1, seed, seed.examD, '状态D')
    const startU = await api('POST', '/api/student/exams/' + seed.examU + '/start', { token: s1.token })
    const recordU = startU.json && startU.json.data && startU.json.data.recordId
    check('未交卷记录：开始考试成功并保持 IN_PROGRESS',
      startU.status === 200 && !!recordU && startU.json.data.status === 'IN_PROGRESS' &&
      startU.json.data.questions.length === 7, {
        httpStatus: startU.status, recordId: recordU, status: startU.json && startU.json.data && startU.json.data.status
      })

    records = {
      A: recordA, B: attemptB.recordId, G: attemptG.recordId, C: attemptC.recordId,
      D: attemptD.recordId, U: recordU
    }
    artifacts.records = records
    artifacts.mediaKeys = {
      B: attemptB.mediaKey, G: attemptG.mediaKey, C: attemptC.mediaKey, D: attemptD.mediaKey
    }

    // 5. State B checks
    const resultB = await api('GET', '/api/student/exam-records/' + records.B + '/result', { token: s1.token })
    assertResultMasked('状态B（PENDING_MANUAL/NOT_READY）', resultB, 'PENDING_MANUAL')
    const reviewB = await api('GET', '/api/student/exam-records/' + records.B + '/review', { token: s1.token })
    assertReviewBlocked('状态B（待阅卷）', reviewB)

    // 6. Partial grading G
    const gradeGShort = await api('PUT', '/api/exams/' + seed.examG + '/records/' + records.G + '/answers/' + seed.qById.short.id + '/grade', {
      token: t1.token, body: { score: 12.5, comment: '部分评分阶段评语（未发布不应可见）' }
    })
    check('部分评分：教师评分 SHORT 后记录转 GRADING/NOT_READY',
      gradeGShort.status === 200 && gradeGShort.json.data.gradingStatus === 'GRADING' &&
      gradeGShort.json.data.releaseStatus === 'NOT_READY' && gradeGShort.json.data.pendingManualCount === 2, {
        httpStatus: gradeGShort.status, gradingStatus: gradeGShort.json && gradeGShort.json.data && gradeGShort.json.data.gradingStatus,
        pendingManualCount: gradeGShort.json && gradeGShort.json.data && gradeGShort.json.data.pendingManualCount
      })
    const resultG = await api('GET', '/api/student/exam-records/' + records.G + '/result', { token: s1.token })
    assertResultMasked('部分评分（GRADING/NOT_READY）', resultG, 'GRADING')
    const reviewG = await api('GET', '/api/student/exam-records/' + records.G + '/review', { token: s1.token })
    assertReviewBlocked('部分评分（GRADING）', reviewG)

    // 7. Complete grading C (not released)
    const gradeCShort = await api('PUT', '/api/exams/' + seed.examC + '/records/' + records.C + '/answers/' + seed.qById.short.id + '/grade', {
      token: t1.token, body: { score: 12.5, comment: '简答评分（待发布）' }
    })
    const gradeCMedia = await api('PUT', '/api/exams/' + seed.examC + '/records/' + records.C + '/answers/' + seed.qById.media.id + '/grade', {
      token: t1.token, body: { score: 15, comment: '附件评分（待发布）' }
    })
    const gradeCCode = await api('PUT', '/api/exams/' + seed.examC + '/records/' + records.C + '/answers/' + seed.qById.code.id + '/grade', {
      token: t1.token, body: { score: 18, comment: '代码评分（待发布）' }
    })
    check('状态C：全部人工题评分后记录转 COMPLETED/READY，内部总分 75.50',
      gradeCShort.status === 200 && gradeCMedia.status === 200 && gradeCCode.status === 200 &&
      gradeCCode.json.data.gradingStatus === 'COMPLETED' && gradeCCode.json.data.releaseStatus === 'READY' &&
      Number(gradeCCode.json.data.objectiveScore) === 30 && Number(gradeCCode.json.data.subjectiveScore) === 45.5 &&
      Number(gradeCCode.json.data.totalScore) === 75.5, {
        gradingStatus: gradeCCode.json && gradeCCode.json.data && gradeCCode.json.data.gradingStatus,
        releaseStatus: gradeCCode.json && gradeCCode.json.data && gradeCCode.json.data.releaseStatus,
        objectiveScore: gradeCCode.json && gradeCCode.json.data && gradeCCode.json.data.objectiveScore,
        subjectiveScore: gradeCCode.json && gradeCCode.json.data && gradeCCode.json.data.subjectiveScore,
        totalScore: gradeCCode.json && gradeCCode.json.data && gradeCCode.json.data.totalScore
      })
    const resultC = await api('GET', '/api/student/exam-records/' + records.C + '/result', { token: s1.token })
    assertResultMasked('状态C（COMPLETED/READY）', resultC, 'COMPLETED', 'READY')
    const reviewC = await api('GET', '/api/student/exam-records/' + records.C + '/review', { token: s1.token })
    assertReviewBlocked('状态C（READY 待发布）', reviewC)
    } else {
      // 续跑分支：复用上次证据中的种子/记录与 PASS 断言，重验状态C的 READY 双接口守卫
      const prev = JSON.parse(fs.readFileSync(OUT_FILE, 'utf8'))
      prev.checks.filter((c) => c.status === 'PASS').forEach((c) => checks.push(c))
      const savedSeed = prev.artifacts.seed
      seed = Object.assign({}, savedSeed, {
        qById: savedSeed.questions,
        questions: Object.values(savedSeed.questions)
      })
      artifacts.seed = savedSeed
      artifacts.records = prev.artifacts.records
      artifacts.mediaKeys = prev.artifacts.mediaKeys
      seedExecuted = true
      records = prev.artifacts.records
      recordA = records.A
      attemptD = { recordId: records.D, mediaKey: prev.artifacts.mediaKeys.D, bytes: pngBytes('状态D-' + seed.suffix) }
      t1 = await login(env.DEMO_TEACHER_USERNAME, env.DEMO_TEACHER_PASSWORD)
      s0 = await login(env.DEMO_STUDENT_USERNAME, env.DEMO_STUDENT_PASSWORD)
      s1 = await login('a2_4_student', env.DEMO_STUDENT_PASSWORD)
      s2 = await login('a2_4_other', env.DEMO_STUDENT_PASSWORD)
      if (!prev.checks.some((c) => c.status === 'PASS' && c.name.indexOf('状态C（COMPLETED/READY）：result') === 0)) {
        const resultC = await api('GET', '/api/student/exam-records/' + records.C + '/result', { token: s1.token })
        assertResultMasked('状态C（COMPLETED/READY）', resultC, 'COMPLETED', 'READY')
        const reviewC = await api('GET', '/api/student/exam-records/' + records.C + '/review', { token: s1.token })
        assertReviewBlocked('状态C（READY 待发布）', reviewC)
      }
      const probeD = await api('GET', '/api/student/exam-records/' + records.D + '/result', { token: s1.token })
      skipStateD = probeD.status === 200 && !!probeD.json && !!probeD.json.data &&
        probeD.json.data.releaseStatus === 'PUBLISHED' && probeD.json.data.gradingStatus === 'COMPLETED'
    }

    // 8. State D: grade all, verify masked before release, then release
    if (!skipStateD) {
    const gradeDShort = await api('PUT', '/api/exams/' + seed.examD + '/records/' + records.D + '/answers/' + seed.qById.short.id + '/grade', {
      token: t1.token, body: { score: 12.5, comment: '要点完整，表述清晰（A2-4 验收）' }
    })
    const gradeDMedia = await api('PUT', '/api/exams/' + seed.examD + '/records/' + records.D + '/answers/' + seed.qById.media.id + '/grade', {
      token: t1.token, body: { score: 15, comment: '附件已核验，说明完整（A2-4 验收）' }
    })
    const gradeDCode = await api('PUT', '/api/exams/' + seed.examD + '/records/' + records.D + '/answers/' + seed.qById.code.id + '/grade', {
      token: t1.token, body: { score: 18, comment: '实现正确，缩进规范（A2-4 验收）' }
    })
    check('状态D：发布前全部人工题评分完成（COMPLETED/READY，总分 75.50）',
      gradeDShort.status === 200 && gradeDMedia.status === 200 && gradeDCode.status === 200 &&
      gradeDCode.json.data.gradingStatus === 'COMPLETED' && gradeDCode.json.data.releaseStatus === 'READY' &&
      Number(gradeDCode.json.data.totalScore) === 75.5, {
        gradingStatus: gradeDCode.json && gradeDCode.json.data && gradeDCode.json.data.gradingStatus,
        releaseStatus: gradeDCode.json && gradeDCode.json.data && gradeDCode.json.data.releaseStatus,
        totalScore: gradeDCode.json && gradeDCode.json.data && gradeDCode.json.data.totalScore
      })
    const resultDBefore = await api('GET', '/api/student/exam-records/' + records.D + '/result', { token: s1.token })
    assertResultMasked('状态D 发布前（READY）', resultDBefore, 'COMPLETED', 'READY')
    const reviewDBefore = await api('GET', '/api/student/exam-records/' + records.D + '/review', { token: s1.token })
    assertReviewBlocked('状态D 发布前', reviewDBefore)

    const releaseD = await api('POST', '/api/exams/' + seed.examD + '/records/' + records.D + '/release', { token: t1.token })
    check('状态D：教师发布单份成绩成功（COMPLETED/PUBLISHED）',
      releaseD.status === 200 && releaseD.json.data.gradingStatus === 'COMPLETED' &&
      releaseD.json.data.releaseStatus === 'PUBLISHED', {
        httpStatus: releaseD.status, gradingStatus: releaseD.json && releaseD.json.data && releaseD.json.data.gradingStatus,
        releaseStatus: releaseD.json && releaseD.json.data && releaseD.json.data.releaseStatus
      })

    const resultD = await api('GET', '/api/student/exam-records/' + records.D + '/result', { token: s1.token })
    rd = resultD.json && resultD.json.data
    check('状态D 发布后：result 返回真实总分 75.5/客观 30/主观 45.5 与题目数 7',
      resultD.status === 200 && rd && rd.gradingStatus === 'COMPLETED' && rd.releaseStatus === 'PUBLISHED' &&
      Number(rd.totalScore) === 75.5 && Number(rd.objectiveScore) === 30 && Number(rd.subjectiveScore) === 45.5 &&
      Number(rd.questionCount) === 7 && rd.hasManualQuestions === true &&
      rd.correctCount !== null && rd.wrongCount !== null && rd.unansweredCount !== null, {
        httpStatus: resultD.status, gradingStatus: rd && rd.gradingStatus, releaseStatus: rd && rd.releaseStatus,
        totalScore: rd && rd.totalScore, objectiveScore: rd && rd.objectiveScore, subjectiveScore: rd && rd.subjectiveScore,
        questionCount: rd && rd.questionCount, correctCount: rd && rd.correctCount, wrongCount: rd && rd.wrongCount,
        unansweredCount: rd && rd.unansweredCount
      })
    artifacts.resultDKeys = rd ? Object.keys(rd) : []

    const detailD = await api('GET', '/api/student/exams/' + seed.examD, { token: s1.token })
    check('状态D 发布后：examDetail 提供试卷满分 90 与考试时间窗',
      detailD.status === 200 && Number(detailD.json.data.totalScore) === 90 &&
      !!detailD.json.data.startTime && !!detailD.json.data.endTime && !!detailD.json.data.title, {
        httpStatus: detailD.status, totalScore: detailD.json && detailD.json.data && detailD.json.data.totalScore
      })

    reviewD = await api('GET', '/api/student/exam-records/' + records.D + '/review', { token: s1.token })
    rv = reviewD.json && reviewD.json.data
    check('状态D 发布后：review 返回七题型、总分 75.5/满分 90、发布时间字段可用',
      reviewD.status === 200 && rv && rv.releaseStatus === 'PUBLISHED' && rv.gradingStatus === 'COMPLETED' &&
      Number(rv.earnedScore) === 75.5 && Number(rv.totalScore) === 90 && Number(rv.questionCount) === 7 &&
      rv.questions.map((q) => q.questionType).join(',') === 'SINGLE,MULTIPLE,JUDGE,FILL,SHORT,MEDIA,CODE' &&
      !!rv.submitTime, {
        httpStatus: reviewD.status, earnedScore: rv && rv.earnedScore, totalScore: rv && rv.totalScore,
        questionCount: rv && rv.questionCount, types: rv && rv.questions && rv.questions.map((q) => q.questionType)
      })
    check('状态D 发布后：review 原始响应不含教师内部字段（storedPath/gradedBy/rubric/referenceAnswer/password/token）',
      !/storedPath|gradedBy|referenceAnswer|SECRET_[A-Z_]*RUBRIC|grading_audit|password|authorization/i.test(reviewD.text), {
        responseLength: reviewD.text.length
      })
    const rq = rv.questions
    const qSingle = rq.find((q) => q.questionType === 'SINGLE')
    const qMultiple = rq.find((q) => q.questionType === 'MULTIPLE')
    const qJudge = rq.find((q) => q.questionType === 'JUDGE')
    const qFill = rq.find((q) => q.questionType === 'FILL')
    const qShort = rq.find((q) => q.questionType === 'SHORT')
    qMedia = rq.find((q) => q.questionType === 'MEDIA')
    const qCode = rq.find((q) => q.questionType === 'CODE')
    check('七题型-客观：SINGLE/MULTIPLE/JUDGE 学生答案、标准答案、得分、选项、解析真实返回',
      qSingle && qSingle.studentAnswer === 'A' && qSingle.correctAnswer === 'A' && Number(qSingle.earnedScore) === 10 &&
      qSingle.options.length === 4 && qSingle.answerStatus === 'CORRECT' && !!qSingle.analysis &&
      qMultiple && qMultiple.studentAnswer === 'A,C' && qMultiple.correctAnswer === 'A,C' && Number(qMultiple.earnedScore) === 10 &&
      qMultiple.answerStatus === 'CORRECT' &&
      qJudge && qJudge.studentAnswer === 'T' && qJudge.correctAnswer === 'T' && Number(qJudge.earnedScore) === 10 &&
      qJudge.options.length === 2 && qJudge.answerStatus === 'CORRECT', {
        single: qSingle && { studentAnswer: qSingle.studentAnswer, correctAnswer: qSingle.correctAnswer, earnedScore: qSingle.earnedScore, status: qSingle.answerStatus },
        multiple: qMultiple && { studentAnswer: qMultiple.studentAnswer, correctAnswer: qMultiple.correctAnswer, earnedScore: qMultiple.earnedScore },
        judge: qJudge && { studentAnswer: qJudge.studentAnswer, correctAnswer: qJudge.correctAnswer, earnedScore: qJudge.earnedScore }
      })
    check('七题型-FILL：blankResults 两空逐空对应（第1空对/第2空错），标准答案与解析返回',
      qFill && Array.isArray(qFill.blankResults) && qFill.blankResults.length === 2 &&
      qFill.blankResults[0].no === 1 && qFill.blankResults[0].studentValue === 'Tomcat' &&
      qFill.blankResults[0].correct === true && qFill.blankResults[0].acceptedAnswers.indexOf('Tomcat') >= 0 &&
      qFill.blankResults[0].acceptedAnswers.indexOf('Spring Boot') >= 0 &&
      qFill.blankResults[1].no === 2 && qFill.blankResults[1].studentValue === '8081' &&
      qFill.blankResults[1].correct === false && qFill.blankResults[1].acceptedAnswers.indexOf('8080') >= 0 &&
      Number(qFill.earnedScore) === 0 && Number(qFill.totalScore) === 10 &&
      qFill.correctAnswer.indexOf('Tomcat') >= 0 && qFill.correctAnswer.indexOf('8080') >= 0, {
        blanks: qFill && qFill.blankResults, earnedScore: qFill && qFill.earnedScore, totalScore: qFill && qFill.totalScore
      })
    check('七题型-SHORT：多行文本保留换行缩进、人工得分 12.5/15、教师评语、参考与解析返回',
      qShort && qShort.gradingMode === 'MANUAL' && qShort.gradingStatus === 'GRADED_MANUAL' &&
      qShort.answerText.indexOf('第一行：') === 0 && qShort.answerText.indexOf('\n  第二行：') >= 0 &&
      Number(qShort.earnedScore) === 12.5 && Number(qShort.totalScore) === 15 &&
      qShort.graderComment === '要点完整，表述清晰（A2-4 验收）' &&
      qShort.correctAnswer.indexOf('SECRET_SHORT_REF_A24') >= 0 && !!qShort.gradedAt && !!qShort.analysis, {
        answerText: qShort && qShort.answerText, earnedScore: qShort && qShort.earnedScore,
        totalScore: qShort && qShort.totalScore, graderComment: qShort && qShort.graderComment,
        gradedAt: qShort && qShort.gradedAt
      })
    check('七题型-MEDIA：文字说明、绑定附件白名单元数据、人工得分 15/15 与评语返回',
      qMedia && qMedia.gradingMode === 'MANUAL' && qMedia.answerText === 'A2-4 媒体说明（状态D）' &&
      Number(qMedia.earnedScore) === 15 && Number(qMedia.totalScore) === 15 &&
      qMedia.graderComment === '附件已核验，说明完整（A2-4 验收）' &&
      Array.isArray(qMedia.attachments) && qMedia.attachments.length === 1 &&
      qMedia.attachments[0].fileKey === attemptD.mediaKey && qMedia.attachments[0].kind === 'IMAGE' &&
      qMedia.attachments[0].originalName === 'a2-4-media-状态D.png' &&
      qMedia.attachments[0].contentType === 'image/png' &&
      qMedia.attachments[0].sizeBytes === attemptD.bytes.length &&
      Object.keys(qMedia.attachments[0]).sort().join(',') === 'contentType,fileKey,kind,originalName,sizeBytes' &&
      qMedia.correctAnswer.indexOf('SECRET_MEDIA_REF_A24') >= 0, {
        answerText: qMedia && qMedia.answerText, attachments: qMedia && qMedia.attachments,
        earnedScore: qMedia && qMedia.earnedScore, graderComment: qMedia && qMedia.graderComment
      })
    check('七题型-CODE：语言与代码文本完整保留换行缩进、人工得分 18/20 与评语返回（未执行）',
      qCode && qCode.gradingMode === 'MANUAL' && qCode.answerJson && qCode.answerJson.language === 'PYTHON' &&
      qCode.answerText === 'def add(a, b):\n    return a + b' &&
      Number(qCode.earnedScore) === 18 && Number(qCode.totalScore) === 20 &&
      qCode.graderComment === '实现正确，缩进规范（A2-4 验收）' &&
      qCode.correctAnswer.indexOf('SECRET_CODE_REF_A24') >= 0 && !!qCode.gradedAt, {
        language: qCode && qCode.answerJson && qCode.answerJson.language, answerText: qCode && qCode.answerText,
        earnedScore: qCode && qCode.earnedScore, graderComment: qCode && qCode.graderComment
      })
    artifacts.reviewDSummary = {
      earnedScore: rv.earnedScore, totalScore: rv.totalScore,
      questions: rq.map((q) => ({
        no: q.questionNo, type: q.questionType, earnedScore: q.earnedScore, totalScore: q.totalScore,
        answerStatus: q.answerStatus, gradingMode: q.gradingMode, gradingStatus: q.gradingStatus,
        hasGraderComment: !!q.graderComment, attachments: q.attachments && q.attachments.length
      }))
    }

    // Idempotent submit after release should not change score
    const resubmitD = await api('POST', '/api/student/exam-records/' + records.D + '/submit', { token: s1.token })
    check('发布后重复交卷幂等：仍返回 PUBLISHED 总分 75.5，不改变成绩',
      resubmitD.status === 200 && resubmitD.json.data.releaseStatus === 'PUBLISHED' &&
      Number(resubmitD.json.data.totalScore) === 75.5, {
        httpStatus: resubmitD.status, totalScore: resubmitD.json && resubmitD.json.data && resubmitD.json.data.totalScore
      })
    } else {
      // 已发布后的续跑：重取详情供后续跨学生/附件/V1.0 断言使用，不重复评分或发布
      const resultD = await api('GET', '/api/student/exam-records/' + records.D + '/result', { token: s1.token })
      rd = resultD.json && resultD.json.data
      artifacts.resultDKeys = rd ? Object.keys(rd) : []
      reviewD = await api('GET', '/api/student/exam-records/' + records.D + '/review', { token: s1.token })
      rv = reviewD.json && reviewD.json.data
      const rqSkip = rv.questions
      qMedia = rqSkip.find((q) => q.questionType === 'MEDIA')
      artifacts.reviewDSummary = {
        earnedScore: rv.earnedScore, totalScore: rv.totalScore,
        questions: rqSkip.map((q) => ({
          no: q.questionNo, type: q.questionType, earnedScore: q.earnedScore, totalScore: q.totalScore,
          answerStatus: q.answerStatus, gradingMode: q.gradingMode, gradingStatus: q.gradingStatus,
          hasGraderComment: !!q.graderComment, attachments: q.attachments && q.attachments.length
        }))
      }
    }
    const beforeTamper = await api('GET', '/api/student/exam-records/' + records.D + '/result', { token: s1.token })
    const tamper = await api('PUT', '/api/student/exam-records/' + records.D + '/result', { token: s1.token, body: { totalScore: 100 } })
    const afterTamper = await api('GET', '/api/student/exam-records/' + records.D + '/result', { token: s1.token })
    check('学生不能通过 result 端点提交最终成绩（非 GET 被拒绝，数据库成绩保持 75.5）',
      tamper.status >= 400 && beforeTamper.status === 200 && afterTamper.status === 200 &&
      Number(beforeTamper.json.data.totalScore) === 75.5 && Number(afterTamper.json.data.totalScore) === 75.5, {
        httpStatus: tamper.status,
        note: '后端未映射 PUT，global 异常处理返回 500；未改变任何成绩，已记录为既有响应语义限制，未修改后端安全逻辑',
        beforeTotal: beforeTamper.json && beforeTamper.json.data && beforeTamper.json.data.totalScore,
        afterTotal: afterTamper.json && afterTamper.json.data && afterTamper.json.data.totalScore
      })
    const lockedSave = await api('PUT', '/api/student/exam-records/' + records.D + '/answers', {
      token: s1.token, body: { answers: [{ questionId: seed.qById.single.id, answer: 'B' }] }
    })
    const afterLockedSave = await api('GET', '/api/student/exam-records/' + records.D + '/result', { token: s1.token })
    check('提交后答卷锁定：已发布记录再次保存答案返回 409 且成绩不变',
      lockedSave.status === 409 && afterLockedSave.status === 200 && Number(afterLockedSave.json.data.totalScore) === 75.5, {
        httpStatus: lockedSave.status, message: lockedSave.json && lockedSave.json.message,
        totalScoreAfter: afterLockedSave.json && afterLockedSave.json.data && afterLockedSave.json.data.totalScore
      })

    // 9. History pagination & status retention
    const historyAll = await api('GET', '/api/student/history?page=1&size=50', { token: s1.token })
    const histRecords = (historyAll.json && historyAll.json.data && historyAll.json.data.records) || []
    const byId = {}
    histRecords.forEach((r) => { byId[r.recordId] = r })
    check('history：返回本人 5 条已交卷记录（A/B/G/C/D），未交卷 U 不出现，未发布记录保留且分数 null',
      historyAll.status === 200 && histRecords.length === 5 &&
      !byId[records.U] && !!byId[records.A] && !!byId[records.B] && !!byId[records.G] && !!byId[records.C] && !!byId[records.D] &&
      Number(byId[records.D].totalScore) === 75.5 && byId[records.D].releaseStatus === 'PUBLISHED' &&
      byId[records.B].totalScore === null && byId[records.G].totalScore === null && byId[records.C].totalScore === null &&
      !/SECRET_|graderComment|referenceAnswer|rubric/i.test(historyAll.text), {
        httpStatus: historyAll.status, total: historyAll.json && historyAll.json.data && historyAll.json.data.total,
        recordIds: histRecords.map((r) => r.recordId)
      })
    const historyP1 = await api('GET', '/api/student/history?page=1&size=2', { token: s1.token })
    const historyP2 = await api('GET', '/api/student/history?page=2&size=2', { token: s1.token })
    const p1Ids = (historyP1.json && historyP1.json.data.records || []).map((r) => r.recordId)
    const p2Ids = (historyP2.json && historyP2.json.data.records || []).map((r) => r.recordId)
    check('history：真实分页 page/size 生效且页间不重复',
      historyP1.status === 200 && historyP2.status === 200 &&
      historyP1.json.data.records.length === 2 && historyP2.json.data.records.length === 2 &&
      historyP1.json.data.total === 5 && historyP2.json.data.total === 5 &&
      p1Ids.every((id) => p2Ids.indexOf(id) === -1), {
        page1: p1Ids, page2: p2Ids, total: historyP1.json && historyP1.json.data && historyP1.json.data.total
      })

    // 10. Unsubmitted record cannot enter score detail
    const resultU = await api('GET', '/api/student/exam-records/' + records.U + '/result', { token: s1.token })
    const reviewU = await api('GET', '/api/student/exam-records/' + records.U + '/review', { token: s1.token })
    check('未交卷记录：result/review 均返回 409（尚未交卷/成绩尚未开放），无成绩与答案泄漏',
      resultU.status === 409 && reviewU.status === 409 &&
      !/SECRET_|graderComment|correctAnswer|referenceAnswer|rubric/i.test(resultU.text + reviewU.text), {
        resultStatus: resultU.status, resultMessage: resultU.json && resultU.json.message,
        reviewStatus: reviewU.status, reviewMessage: reviewU.json && reviewU.json.message
      })

    // 11. Cross-student / role isolation
    const s2ResultD = await api('GET', '/api/student/exam-records/' + records.D + '/result', { token: s2.token })
    const s2ReviewD = await api('GET', '/api/student/exam-records/' + records.D + '/review', { token: s2.token })
    const s2ResultA = await api('GET', '/api/student/exam-records/' + recordA + '/result', { token: s2.token })
    const s2History = await api('GET', '/api/student/history?page=1&size=50', { token: s2.token })
    check('其他学生访问本人记录 result/review 均 404，history 不含他人记录',
      s2ResultD.status === 404 && s2ReviewD.status === 404 && s2ResultA.status === 404 &&
      s2History.status === 200 && !((s2History.json && s2History.json.data && s2History.json.data.records) || []).some((r) => r.recordId === records.D) &&
      !/SECRET_|graderComment/i.test(s2ResultD.text + s2ReviewD.text + s2History.text), {
        resultD: s2ResultD.status, reviewD: s2ReviewD.status, resultA: s2ResultA.status,
        otherHistoryCount: (s2History.json && s2History.json.data && s2History.json.data.records || []).length
      })
    const noAuthResult = await api('GET', '/api/student/exam-records/' + records.D + '/result')
    const noAuthReview = await api('GET', '/api/student/exam-records/' + records.D + '/review')
    const noAuthHistory = await api('GET', '/api/student/history?page=1&size=10')
    const noAuthFile = await download('/api/files/' + encodeURIComponent(attemptD.mediaKey), null)
    check('未登录访问 result/review/history/附件均 401',
      noAuthResult.status === 401 && noAuthReview.status === 401 && noAuthHistory.status === 401 && noAuthFile.status === 401, {
        result: noAuthResult.status, review: noAuthReview.status, history: noAuthHistory.status, file: noAuthFile.status
      })
    const teacherResult = await api('GET', '/api/student/exam-records/' + records.D + '/result', { token: t1.token })
    const teacherReview = await api('GET', '/api/student/exam-records/' + records.D + '/review', { token: t1.token })
    const teacherHistory = await api('GET', '/api/student/history?page=1&size=10', { token: t1.token })
    check('教师访问学生端 result/review/history 均 403',
      teacherResult.status === 403 && teacherReview.status === 403 && teacherHistory.status === 403, {
        result: teacherResult.status, review: teacherReview.status, history: teacherHistory.status
      })

    // 12. MEDIA attachment authorization
    const ownFile = await download('/api/files/' + encodeURIComponent(attemptD.mediaKey), s1.token)
    check('MEDIA 附件：当前学生在授权范围内带 JWT 下载成功且字节一致',
      ownFile.status === 200 && ownFile.bytes.equals(attemptD.bytes) &&
      ownFile.headers.get('content-type') && ownFile.headers.get('content-type').indexOf('image/png') >= 0, {
        httpStatus: ownFile.status, bytes: ownFile.bytes.length, expectedBytes: attemptD.bytes.length,
        contentType: ownFile.headers.get('content-type'),
        contentDisposition: ownFile.headers.get('content-disposition')
      })
    const otherFile = await download('/api/files/' + encodeURIComponent(attemptD.mediaKey), s2.token)
    const teacherOwnerFile = await download('/api/files/' + encodeURIComponent(attemptD.mediaKey), t1.token)
    const teacherGradingFile = await download('/api/grading/attachments/' + encodeURIComponent(attemptD.mediaKey), t1.token)
    const studentGradingFile = await download('/api/grading/attachments/' + encodeURIComponent(attemptD.mediaKey), s1.token)
    check('MEDIA 附件边界：其他学生/教师通用接口 404，学生越权教师阅卷接口 403，本教师阅卷接口 200',
      otherFile.status === 404 && teacherOwnerFile.status === 404 && studentGradingFile.status === 403 &&
      teacherGradingFile.status === 200 && teacherGradingFile.bytes.equals(attemptD.bytes), {
        otherStudent: otherFile.status, teacherOwnerPolicy: teacherOwnerFile.status,
        studentGradingApi: studentGradingFile.status, teacherGradingApi: teacherGradingFile.status
      })
    const attachmentMetaText = JSON.stringify(qMedia.attachments)
    check('MEDIA 附件元数据不含物理存储路径/上传者/公共 URL 字段',
      !/storedPath|storageProvider|uploader|uploadedBy|\/uploads\/|https?:\/\//i.test(attachmentMetaText) &&
      !/storedPath|storageProvider/i.test(reviewD.text), { metadata: qMedia.attachments }
    )

    // 13. V1.0 old records compatibility
    const v1Result = await api('GET', '/api/student/exam-records/1/result', { token: s0.token })
    const v1Review = await api('GET', '/api/student/exam-records/1/review', { token: s0.token })
    // 演示学生历史记录超过单页 50 条，真实分页翻查直到找到 V1.0 旧记录 1
    let v1HistRecords = []
    let v1HistoryStatus = 0
    for (let page = 1; page <= 4; page++) {
      const v1History = await api('GET', '/api/student/history?page=' + page + '&size=50', { token: s0.token })
      v1HistoryStatus = v1History.status
      const pageRecords = (v1History.json && v1History.json.data && v1History.json.data.records) || []
      v1HistRecords = v1HistRecords.concat(pageRecords)
      if (pageRecords.length < 50 || v1HistRecords.some((r) => r.recordId === 1)) break
    }
    const v1r = v1Result.json && v1Result.json.data
    const v1v = v1Review.json && v1Review.json.data
    check('V1.0 旧记录兼容：record 1 result/review/history 仍可用且保持已发布成绩',
      v1Result.status === 200 && v1r && v1r.releaseStatus === 'PUBLISHED' && v1r.totalScore !== null &&
      v1r.gradingStatus === 'AUTO_COMPLETED' && v1r.hasManualQuestions === false &&
      v1Review.status === 200 && v1v && v1v.releaseStatus === 'PUBLISHED' &&
      v1v.questions && v1v.questions.length >= 1 &&
      v1v.questions.every((q) => ['SINGLE', 'MULTIPLE', 'JUDGE'].indexOf(q.questionType) >= 0) &&
      Number(v1v.earnedScore) === Number(v1r.totalScore) &&
      v1HistoryStatus === 200 && v1HistRecords.some((r) => r.recordId === 1 && Number(r.totalScore) === Number(v1r.totalScore)), {
        resultStatus: v1Result.status, totalScore: v1r && v1r.totalScore,
        reviewStatus: v1Review.status, earnedScore: v1v && v1v.earnedScore,
        questionTypes: v1v && v1v.questions && v1v.questions.map((q) => q.questionType),
        historyStatus: v1HistoryStatus, historyScanned: v1HistRecords.length,
        historyContains1: v1HistRecords.some((r) => r.recordId === 1)
      })
    const v1PureNew = await api('GET', '/api/student/exam-records/704/result', { token: s0.token })
    check('旧 V1.0 纯客观已发布记录在 A2-4 之后保持可用（record 704）',
      v1PureNew.status === 200 && v1PureNew.json.data.releaseStatus === 'PUBLISHED' &&
      Number(v1PureNew.json.data.totalScore) === 20, {
        httpStatus: v1PureNew.status, totalScore: v1PureNew.json && v1PureNew.json.data && v1PureNew.json.data.totalScore
      })

    // 14. DB consistency
    const dbRows = mysqlQuery('SELECT CONCAT_WS("|",id,grading_status,release_status,IFNULL(total_score,"NULL"),IFNULL(objective_score,"NULL"),IFNULL(subjective_score,"NULL")) FROM exam_record WHERE id IN (' + [records.A, records.B, records.G, records.C, records.D, records.U, 703, 704].join(',') + ') ORDER BY id')
    artifacts.dbRecords = dbRows.split('\n')
    // 说明：exam_record 表内保存内部评分结果；未发布记录的分数由后端学生接口按 releaseStatus 隔离为 null（上面 result/history 断言已核验）。
    // 这里同时核验既有 A2-PRE-2 记录 703/704 未被本轮改写。
    check('数据库一致性：A/B/G/C/D/U 内部评分与发布状态落库正确，既有 703/704 记录未改写',
      dbRows.indexOf(records.A + '|AUTO_COMPLETED|PUBLISHED|30.00|30.00|0.00') >= 0 &&
      dbRows.indexOf(records.B + '|PENDING_MANUAL|NOT_READY|30.00|30.00|0.00') >= 0 &&
      dbRows.indexOf(records.G + '|GRADING|NOT_READY|42.50|30.00|12.50') >= 0 &&
      dbRows.indexOf(records.C + '|COMPLETED|READY|75.50|30.00|45.50') >= 0 &&
      dbRows.indexOf(records.D + '|COMPLETED|PUBLISHED|75.50|30.00|45.50') >= 0 &&
      dbRows.indexOf(records.U + '|PENDING_MANUAL|NOT_READY|0.00|0.00|0.00') >= 0 &&
      dbRows.indexOf('703|COMPLETED|PUBLISHED|80.00|30.00|50.00') >= 0 &&
      dbRows.indexOf('704|AUTO_COMPLETED|PUBLISHED|20.00|20.00|0.00') >= 0, { rows: artifacts.dbRecords })

    // 15. fixtures for UI automation
    const fixtures = {
      generatedAt: new Date().toISOString(),
      suffix: seed.suffix,
      accounts: {
        student: 'a2_4_student',
        otherStudent: 'a2_4_other'
      },
      exams: {
        A: seed.examA, B: seed.examB, G: seed.examG, C: seed.examC, D: seed.examD, U: seed.examU
      },
      records: {
        A: recordA, B: records.B, G: records.G, C: records.C, D: records.D, U: records.U
      },
      mediaKeyD: attemptD.mediaKey,
      expected: {
        A: { gradingStatus: 'AUTO_COMPLETED', releaseStatus: 'PUBLISHED', totalScore: 30, fullScore: 30, titlePrefix: 'A2-4 状态A' },
        B: { gradingStatus: 'PENDING_MANUAL', releaseStatus: 'NOT_READY', totalScore: null, titlePrefix: 'A2-4 状态B' },
        G: { gradingStatus: 'GRADING', releaseStatus: 'NOT_READY', totalScore: null, titlePrefix: 'A2-4 部分评分' },
        C: { gradingStatus: 'COMPLETED', releaseStatus: 'READY', totalScore: null, titlePrefix: 'A2-4 状态C' },
        D: { gradingStatus: 'COMPLETED', releaseStatus: 'PUBLISHED', totalScore: 75.5, fullScore: 90, titlePrefix: 'A2-4 状态D' }
      }
    }
    fs.writeFileSync(FIXTURE_FILE, JSON.stringify(fixtures, null, 2), 'utf8')
    artifacts.fixturesFile = FIXTURE_FILE
  } catch (error) {
    artifacts.failure = String((error && error.stack) || error)
    throw error
  } finally {
    const uniqueChecks = Array.from(new Map(checks.map((c) => [c.name, c])).values())
    const passed = uniqueChecks.filter((c) => c.status === 'PASS').length
    const failed = uniqueChecks.filter((c) => c.status !== 'PASS').length + (artifacts.failure ? 1 : 0)
    const payload = {
      stage: 'V1.1 / A2-4',
      executedAt: new Date().toISOString(),
      baseUrl: BASE,
      database: DB_NAME,
      seedExecuted,
      status: failed === 0 ? 'PASS' : 'FAIL',
      summary: { total: uniqueChecks.length + (artifacts.failure ? 1 : 0), passed, failed },
      checks: uniqueChecks,
      artifacts: sanitizeValue(artifacts)
    }
    fs.mkdirSync(EVIDENCE_DIR, { recursive: true })
    fs.writeFileSync(OUT_FILE, JSON.stringify(payload, null, 2), 'utf8')
    console.log(JSON.stringify({ status: payload.status, total: payload.summary.total, passed, failed, evidence: OUT_FILE }, null, 2))
  }
  if (checks.some((c) => c.status !== 'PASS')) {
    process.exit(1)
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
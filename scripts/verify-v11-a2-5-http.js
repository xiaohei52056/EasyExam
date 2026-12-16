/**
 * EasyExam V1.1 A2-5 答题卡与考试恢复能力 - 真实 HTTP 联调与后端规则核验
 * 运行：node scripts/verify-v11-a2-5-http.js
 *
 * 说明：通过真实后端 127.0.0.1:8080 与本机 MySQL 验证七题型保存/恢复、MEDIA 附件安全、
 * FILL 自动判分、交卷/待阅卷隔离与越权访问；不记录账号密码、JWT、Token。
 */
const fs = require('fs')
const path = require('path')
const { execFileSync } = require('child_process')

const ROOT = path.resolve(__dirname, '..')
const EVIDENCE_DIR = path.join(ROOT, 'docs', 'evidence', 'v11-a2-5')
const OUT_FILE = path.join(EVIDENCE_DIR, 'http-a2-5.json')
const SEED_FILE = path.join(EVIDENCE_DIR, 'a2-5-seed.sql')
const BASE = process.env.EASYEXAM_BASE_URL || 'http://127.0.0.1:8080'
const MYSQL = 'D:\\mysql-8.0.39\\bin\\mysql.exe'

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
  if (depth > 6 || value === null || value === undefined) return value
  if (typeof value === 'string') {
    if (value.length > 500) return value.slice(0, 500) + '…'
    return value.replace(/eyJ[A-Za-z0-9._-]+/g, '[JWT]')
  }
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => sanitizeValue(v, depth + 1))
  if (typeof value === 'object') {
    const out = {}
    Object.keys(value).forEach((key) => {
      if (/token|password|secret|authorization/i.test(key)) return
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
  return { status: res.status, json, text, ms: Date.now() - started }
}

function mysqlRun(sql, inputMode) {
  return execFileSync(MYSQL, [
    '-uroot', '--default-character-set=utf8mb4', '-N', '-B', '-D', DB_NAME
  ], {
    input: inputMode ? sql : undefined,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024
  }).trim()
}

function mysqlQuery(sql) {
  return execFileSync(MYSQL, [
    '-uroot', '--default-character-set=utf8mb4', '-N', '-B', '-D', DB_NAME, '-e', sql
  ], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }).trim()
}

function hexText(value) {
  const text = String(value === undefined || value === null ? '' : value)
  if (!text) return "''"
  return 'CONVERT(0x' + Buffer.from(text, 'utf8').toString('hex') + ' USING utf8mb4)'
}

function hexJson(value) {
  return 'CONVERT(0x' + Buffer.from(JSON.stringify(value), 'utf8').toString('hex') + ' USING utf8mb4)'
}

function buildSeed() {
  const maxQ = Number(mysqlQuery('SELECT COALESCE(MAX(id),0) FROM question'))
  const maxPq = Number(mysqlQuery('SELECT COALESCE(MAX(id),0) FROM paper_question'))
  const maxP = Number(mysqlQuery('SELECT COALESCE(MAX(id),0) FROM paper'))
  const maxE = Number(mysqlQuery('SELECT COALESCE(MAX(id),0) FROM exam'))
  const suffix = Date.now().toString().slice(-6)
  const qBase = maxQ + 10
  const pqBase = maxPq + 10
  const pBase = maxP + 10
  const eBase = maxE + 10

  const questions = [
    {
      key: 'single', id: qBase, type: 'SINGLE', grading: 'AUTO', score: 10,
      content: 'A2-5单选：Vue 3 中用于创建对象响应式代理的 API 是？',
      options: [{ key: 'A', text: 'ref' }, { key: 'B', text: 'reactive' }, { key: 'C', text: 'computed' }, { key: 'D', text: 'watch' }],
      answer: 'B', config: null, analysis: 'reactive 用于创建对象响应式代理。'
    },
    {
      key: 'multiple', id: qBase + 1, type: 'MULTIPLE', grading: 'AUTO', score: 10,
      content: 'A2-5多选：以下属于组合式 API 的有？',
      options: [{ key: 'A', text: 'ref' }, { key: 'B', text: 'reactive' }, { key: 'C', text: 'computed' }, { key: 'D', text: 'document.write' }],
      answer: 'A,B,C', config: null, analysis: 'ref/reactive/computed 属于组合式 API。'
    },
    {
      key: 'judge', id: qBase + 2, type: 'JUDGE', grading: 'AUTO', score: 10,
      content: 'A2-5判断：HTTP 409 表示请求与服务器当前资源状态发生冲突。',
      options: [{ key: 'T', text: '正确' }, { key: 'F', text: '错误' }],
      answer: 'T', config: null, analysis: '409 是 Conflict。'
    },
    {
      key: 'fill', id: qBase + 3, type: 'FILL', grading: 'AUTO', score: 10,
      content: 'A2-5填空（ALL_OR_NOTHING）：Spring Boot 默认内嵌容器是 ______，默认端口是 ______。',
      options: [], answer: '', analysis: 'Tomcat / 8080。',
      config: {
        version: 1,
        blanks: [
          { no: 1, acceptAnswers: ['Spring Boot', 'SpringBoot'], ignoreCase: true },
          { no: 2, acceptAnswers: ['8080'], ignoreCase: false }
        ],
        scoring: 'ALL_OR_NOTHING',
        whitespaceMode: 'TRIM'
      }
    },
    {
      key: 'short', id: qBase + 4, type: 'SHORT', grading: 'MANUAL', score: 15,
      content: 'A2-5简答：请简述 JWT 认证的基本流程。',
      options: [], answer: '', analysis: '人工阅卷参考。',
      config: {
        version: 1,
        referenceAnswer: 'SECRET_SHORT_REF_A23 用户登录签发令牌，客户端携带令牌，服务端验签鉴权。',
        rubric: 'SECRET_SHORT_RUBRIC_A23 按要点人工评分。',
        minWords: 5,
        maxWords: 200
      }
    },
    {
      key: 'media', id: qBase + 5, type: 'MEDIA', grading: 'MANUAL', score: 15,
      content: 'A2-3多媒体：请上传图片、音频、视频或文档附件，并填写文字说明。',
      options: [], answer: '', analysis: '人工阅卷附件。',
      config: {
        version: 1,
        instruction: '可上传 IMAGE/AUDIO/VIDEO/DOC，最多 3 个附件。',
        allowedKinds: ['IMAGE', 'AUDIO', 'VIDEO', 'DOC'],
        maxCount: 3,
        maxFileSizeMb: 5,
        textRequired: false,
        maxTextLength: 500,
        referenceAnswer: 'SECRET_MEDIA_REF_A23 媒体题人工评分参考。',
        rubric: 'SECRET_MEDIA_RUBRIC_A23 按附件与说明人工评分。'
      }
    },
    {
      key: 'code', id: qBase + 6, type: 'CODE', grading: 'MANUAL', score: 20,
      content: 'A2-5编程：编写代码输出 hello（仅文本提交，不执行）。',
      options: [], answer: '', analysis: '人工阅卷参考。',
      config: {
        version: 1,
        languages: ['JAVA', 'PYTHON', 'C', 'CPP', 'JAVASCRIPT'],
        starterCode: 'def solve():\n    pass',
        ioExamples: [{ input: '无', output: 'hello', explanation: '输出固定字符串' }],
        referenceAnswer: 'SECRET_CODE_REF_A23 print("hello")',
        rubric: 'SECRET_CODE_RUBRIC_A23 人工评分，不执行学生代码。'
      }
    },
    {
      key: 'fillPerBlank', id: qBase + 7, type: 'FILL', grading: 'AUTO', score: 10,
      content: 'A2-5填空（PER_BLANK/NFKC）：请输入对应文本，第一空忽略大小写，第二空区分大小写。',
      options: [], answer: '', analysis: 'PER_BLANK 判分。',
      config: {
        version: 1,
        blanks: [
          { no: 1, acceptAnswers: ['abc', 'xyz'], ignoreCase: true },
          { no: 2, acceptAnswers: ['ABC'], ignoreCase: false }
        ],
        scoring: 'PER_BLANK',
        whitespaceMode: 'TRIM_COLLAPSE'
      }
    }
  ]
  const qById = {}
  questions.forEach((q) => { qById[q.key] = q })

  function snapshotItem(q, score, sortOrder) {
    return {
      questionId: q.id,
      type: q.type,
      content: q.content,
      options: q.options,
      answer: q.answer || '',
      analysis: q.analysis || '',
      difficulty: 2,
      score,
      sortOrder,
      gradingMode: q.grading,
      answerConfig: q.config
    }
  }

  const mixKeys = ['single', 'multiple', 'judge', 'fill', 'short', 'media', 'code']
  const mixScore = { single: 10, multiple: 10, judge: 10, fill: 10, short: 15, media: 15, code: 20 }
  const mixSnapshot = mixKeys.map((key, index) => snapshotItem(qById[key], mixScore[key], index + 1))
  const autoKeys = ['fill', 'fillPerBlank']
  const autoScore = { fill: 10, fillPerBlank: 10 }
  const autoSnapshot = autoKeys.map((key, index) => snapshotItem(qById[key], autoScore[key], index + 1))

  const paperMix = pBase
  const paperAuto = pBase + 1
  const examMix = eBase
  const examPureOk = eBase + 1
  const examPurePartial = eBase + 2
  const examFuture = eBase + 3
  const examEnded = eBase + 4

  const sqlParts = ['SET NAMES utf8mb4;']
  const qRows = questions.map((q) => {
    const optionsJson = q.options.length ? hexJson(q.options) : 'JSON_ARRAY()'
    const configSql = q.config ? hexJson(q.config) : 'NULL'
    return '(' + [
      q.id, 1, "'" + q.type + "'", "'" + q.grading + "'", hexText(q.content),
      optionsJson, hexText(q.answer || ''), configSql, hexText(q.analysis || ''),
      2, Number(q.score).toFixed(2), 1, 1
    ].join(',') + ')'
  }).join(',\n')
  sqlParts.push('INSERT INTO `question` (`id`,`subject_id`,`type`,`grading_mode`,`content`,`options`,`answer`,`answer_config`,`analysis`,`difficulty`,`default_score`,`creator_id`,`status`) VALUES\n' + qRows + ';')

  sqlParts.push('INSERT INTO `paper` (`id`,`subject_id`,`title`,`description`,`total_score`,`question_count`,`duration_minutes`,`creator_id`,`status`) VALUES ' +
    '(' + paperMix + ',1,' + hexText('A2-3 七题型混合验收卷 ' + suffix) + ',' + hexText('A2-3 真实 HTTP 七题型验收试卷') + ',90.00,7,45,1,\'PUBLISHED\'),' +
    '(' + paperAuto + ',1,' + hexText('A2-3 纯客观填空验收卷 ' + suffix) + ',' + hexText('A2-3 FILL 自动判分验收试卷') + ',20.00,2,45,1,\'PUBLISHED\');')

  const pqRows = []
  let pqId = pqBase
  mixKeys.forEach((key, index) => {
    pqRows.push('(' + [pqId++, paperMix, qById[key].id, Number(mixScore[key]).toFixed(2), index + 1].join(',') + ')')
  })
  autoKeys.forEach((key, index) => {
    pqRows.push('(' + [pqId++, paperAuto, qById[key].id, Number(autoScore[key]).toFixed(2), index + 1].join(',') + ')')
  })
  sqlParts.push('INSERT INTO `paper_question` (`id`,`paper_id`,`question_id`,`score`,`sort_order`) VALUES\n' + pqRows.join(',') + ';')

  const examRow = (id, paperId, title, desc, snapshot, startExpr, endExpr, duration, manualCount, manualScore) =>
    '(' + [
      id, paperId, 1, hexText(title), hexText(desc), hexJson(snapshot),
      startExpr, endExpr, duration, manualCount, Number(manualScore).toFixed(2),
      "'PUBLISHED'", 1, 'DATE_SUB(NOW(), INTERVAL 2 HOUR)'
    ].join(',') + ')'
  const examRows = [
    examRow(examMix, paperMix, 'A2-3 七题型混合验收考试 ' + suffix, 'A2-3 真实 HTTP：七题型作答/恢复/MEDIA 绑定/待阅卷隔离',
      mixSnapshot, 'DATE_SUB(NOW(), INTERVAL 1 HOUR)', 'DATE_ADD(NOW(), INTERVAL 1 DAY)', 45, 3, 50),
    examRow(examPureOk, paperAuto, 'A2-3 FILL全对与NFKC验收考试 ' + suffix, 'A2-3 FILL ALL_OR_NOTHING + PER_BLANK + NFKC 全对场景',
      autoSnapshot, 'DATE_SUB(NOW(), INTERVAL 1 HOUR)', 'DATE_ADD(NOW(), INTERVAL 1 DAY)', 45, 0, 0),
    examRow(examPurePartial, paperAuto, 'A2-3 FILL部分与大小写验收考试 ' + suffix, 'A2-3 FILL ALL_OR_NOTHING 部分空不得分 + PER_BLANK 部分得分 + 大小写敏感',
      autoSnapshot, 'DATE_SUB(NOW(), INTERVAL 1 HOUR)', 'DATE_ADD(NOW(), INTERVAL 1 DAY)', 45, 0, 0),
    examRow(examFuture, paperMix, 'A2-3 未开始边界验收考试 ' + suffix, 'A2-3 开考前应拒绝开始',
      mixSnapshot, 'DATE_ADD(NOW(), INTERVAL 1 DAY)', 'DATE_ADD(NOW(), INTERVAL 2 DAY)', 45, 3, 50),
    examRow(examEnded, paperMix, 'A2-3 已结束边界验收考试 ' + suffix, 'A2-3 考试结束后应拒绝开始',
      mixSnapshot, 'DATE_SUB(NOW(), INTERVAL 2 DAY)', 'DATE_SUB(NOW(), INTERVAL 1 DAY)', 45, 3, 50)
  ]
  sqlParts.push('INSERT INTO `exam` (`id`,`paper_id`,`subject_id`,`title`,`description`,`paper_snapshot`,`start_time`,`end_time`,`duration_minutes`,`manual_question_count`,`manual_total_score`,`status`,`publisher_id`,`published_at`) VALUES\n' + examRows.join(',\n') + ';')

  const seedSql = sqlParts.join('\n') + '\n'
  return {
    suffix, sql: seedSql, questions, qById,
    paperMix, paperAuto,
    examMix, examPureOk, examPurePartial, examFuture, examEnded
  }
}

async function uploadFile(token, kind, filename, mime, bytes) {
  const form = new FormData()
  form.append('file', new Blob([bytes], { type: mime }), filename)
  const headers = {}
  if (token) headers.Authorization = 'Bearer ' + token
  const res = await fetch(BASE + '/api/files' + (kind ? '?kind=' + encodeURIComponent(kind) : ''), {
    method: 'POST',
    headers,
    body: form
  })
  const text = await res.text()
  let json = null
  try { json = JSON.parse(text) } catch (error) { json = null }
  return { status: res.status, json, text }
}

function jsonKeysDeep(node, out) {
  const keys = out || new Set()
  if (!node || typeof node !== 'object') return keys
  if (Array.isArray(node)) {
    node.forEach((item) => jsonKeysDeep(item, keys))
    return keys
  }
  Object.keys(node).forEach((key) => {
    keys.add(key)
    jsonKeysDeep(node[key], keys)
  })
  return keys
}

function b64Png() {
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('A2-3 png ' + Date.now())])
}

function mp3Bytes() {
  return Buffer.concat([Buffer.from('ID3'), Buffer.from([0x04, 0x00, 0x00, 0x00, 0x00, 0x00]), Buffer.from('A2-3 audio')])
}

function mp4Bytes() {
  return Buffer.concat([Buffer.from([0x00, 0x00, 0x00, 0x18]), Buffer.from('ftypisom'), Buffer.from([0x00, 0x00, 0x02, 0x00]), Buffer.from('isommp42'), Buffer.from('A2-3 video')])
}

function txtBytes(text) {
  return Buffer.from(text, 'utf8')
}

async function main() {
  const seed = buildSeed()
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true })
  fs.writeFileSync(SEED_FILE, seed.sql, 'utf8')
  mysqlRun(seed.sql, true)
  artifacts.seed = {
    suffix: seed.suffix,
    questionIds: seed.questions.map((q) => ({ key: q.key, id: q.id, type: q.type })),
    paperIds: [seed.paperMix, seed.paperAuto],
    examIds: {
      mixed: seed.examMix,
      pureFull: seed.examPureOk,
      purePartial: seed.examPurePartial,
      future: seed.examFuture,
      ended: seed.examEnded
    }
  }
  check('真实数据库写入 A2-3 七题型测试数据', true, artifacts.seed)

  // Login (never record credentials/tokens)
  const studentLogin = await api('POST', '/api/auth/login', {
    body: { username: env.DEMO_STUDENT_USERNAME, password: env.DEMO_STUDENT_PASSWORD }
  })
  check('学生 student01 真实登录成功', studentLogin.status === 200 && studentLogin.json && studentLogin.json.code === 0 &&
    studentLogin.json.data && studentLogin.json.data.user && studentLogin.json.data.user.role === 'STUDENT', {
    httpStatus: studentLogin.status,
    role: studentLogin.json && studentLogin.json.data && studentLogin.json.data.user && studentLogin.json.data.user.role
  })
  const studentToken = studentLogin.json.data.token
  artifacts.studentId = studentLogin.json.data.user.id

  const otherLogin = await api('POST', '/api/auth/login', {
    body: { username: 'student02', password: env.DEMO_STUDENT_PASSWORD }
  })
  check('第二学生 student02 真实登录成功（跨学生越权测试）', otherLogin.status === 200 && otherLogin.json && otherLogin.json.code === 0 &&
    otherLogin.json.data && otherLogin.json.data.user && otherLogin.json.data.user.role === 'STUDENT', {
    httpStatus: otherLogin.status
  })
  const otherToken = otherLogin.json.data.token
  artifacts.otherStudentId = otherLogin.json.data.user.id

  const teacherLogin = await api('POST', '/api/auth/login', {
    body: { username: env.DEMO_TEACHER_USERNAME, password: env.DEMO_TEACHER_PASSWORD }
  })
  check('教师账号真实登录成功', teacherLogin.status === 200 && teacherLogin.json && teacherLogin.json.code === 0, {
    httpStatus: teacherLogin.status,
    role: teacherLogin.json && teacherLogin.json.data && teacherLogin.json.data.user && teacherLogin.json.data.user.role
  })
  const teacherToken = teacherLogin.json.data.token

  // Exam detail & boundaries
  const detailResp = await api('GET', '/api/student/exams/' + seed.examMix, { token: studentToken })
  const detailData = detailResp.json && detailResp.json.data
  check('学生考试详情可见 A2-5 恢复验收考试且状态 AVAILABLE', detailResp.status === 200 && detailData &&
    detailData.state === 'AVAILABLE' && detailData.questionCount === 7 && Number(detailData.totalScore) === 90, {
    httpStatus: detailResp.status,
    state: detailData && detailData.state,
    title: detailData && detailData.title,
    questionCount: detailData && detailData.questionCount,
    totalScore: detailData && detailData.totalScore
  })

  const futureStart = await api('POST', '/api/student/exams/' + seed.examFuture + '/start', { token: studentToken })
  check('开考前开始考试被后端拒绝（409）', futureStart.status === 409 && futureStart.json && futureStart.json.code !== 0, {
    httpStatus: futureStart.status, message: futureStart.json && futureStart.json.message
  })

  const endedStart = await api('POST', '/api/student/exams/' + seed.examEnded + '/start', { token: studentToken })
  check('已结束考试开始被后端拒绝（409）', endedStart.status === 409 || endedStart.status === 400, {
    httpStatus: endedStart.status, message: endedStart.json && endedStart.json.message
  })

  const missingStart = await api('POST', '/api/student/exams/99999999/start', { token: studentToken })
  check('不存在的考试 start 返回受控业务错误（后端实际 409 考试未发布或已关闭）',
    (missingStart.status === 404 || missingStart.status === 409) && missingStart.json && missingStart.json.code !== 0, {
      httpStatus: missingStart.status, message: missingStart.json && missingStart.json.message
    })

  // Start mixed exam; idempotent start
  const startMix = await api('POST', '/api/student/exams/' + seed.examMix + '/start', { token: studentToken })
  check('开始七题型混合考试成功并返回真实 recordId', startMix.status === 200 && startMix.json && startMix.json.code === 0 &&
    startMix.json.data && startMix.json.data.recordId && Array.isArray(startMix.json.data.questions) &&
    startMix.json.data.questions.length === 7 && startMix.json.data.status === 'IN_PROGRESS', {
    httpStatus: startMix.status,
    recordId: startMix.json && startMix.json.data && startMix.json.data.recordId,
    status: startMix.json && startMix.json.data && startMix.json.data.status,
    questionCount: startMix.json && startMix.json.data && startMix.json.data.questions && startMix.json.data.questions.length
  })
  const recordId = startMix.json.data.recordId
  artifacts.recordId = recordId

  const startAgain = await api('POST', '/api/student/exams/' + seed.examMix + '/start', { token: studentToken })
  check('进行中考试重复 start 返回同一考试记录（幂等恢复）', startAgain.status === 200 && startAgain.json.code === 0 &&
    startAgain.json.data.recordId === recordId, {
    httpStatus: startAgain.status, recordId: startAgain.json && startAgain.json.data && startAgain.json.data.recordId
  })

  const paperResp = await api('GET', '/api/student/exam-records/' + recordId, { token: studentToken })
  const paper = paperResp && paperResp.json && paperResp.json.data
  check('恢复试卷返回七种题型且按 sortOrder 排序', paperResp.status === 200 && paper && paper.questions.length === 7 &&
    paper.questions.map((q) => q.type).join(',') === 'SINGLE,MULTIPLE,JUDGE,FILL,SHORT,MEDIA,CODE' &&
    paper.remainingSeconds > 0 && paper.remainingSeconds <= 45 * 60 + 2, {
    httpStatus: paperResp.status,
    types: paper && paper.questions.map((q) => q.type),
    remainingSeconds: paper && paper.remainingSeconds,
    answeredCount: paper && paper.answeredCount
  })
  artifacts.initialRemainingSeconds = paper.remainingSeconds

  const forbiddenKeys = ['earnedScore', 'isCorrect', 'correctAnswer', 'referenceAnswer', 'rubric', 'acceptAnswers', 'secret']
  const rawPaper = paperResp.text
  check('学生试卷响应不泄漏标准答案/参考要点/判分字段', forbiddenKeys.every((key) => rawPaper.indexOf(key) < 0) &&
    rawPaper.indexOf('SECRET_') < 0 && paper.questions.every((q) => q.answer === undefined && q.correctAnswer === undefined &&
      q.referenceAnswer === undefined && q.rubric === undefined), {
    checkedKeys: forbiddenKeys
  })
  const fillQ = paper.questions.find((q) => q.type === 'FILL' && q.questionId === seed.qById.fill.id)
  const shortQ = paper.questions.find((q) => q.type === 'SHORT')
  const mediaQ = paper.questions.find((q) => q.type === 'MEDIA')
  const codeQ = paper.questions.find((q) => q.type === 'CODE')
  check('学生端七题型 answerConfig 白名单字段正确', fillQ && fillQ.answerConfig && fillQ.answerConfig.blanks.length === 2 &&
    fillQ.answerConfig.blanks[0].no === 1 && fillQ.answerConfig.scoring === 'ALL_OR_NOTHING' &&
    shortQ && shortQ.answerConfig && shortQ.answerConfig.minWords === 5 && shortQ.answerConfig.maxWords === 200 &&
    shortQ.answerConfig.maxLength === 5000 &&
    mediaQ && mediaQ.answerConfig && mediaQ.answerConfig.allowedKinds.join(',') === 'IMAGE,AUDIO,VIDEO,DOC' &&
    mediaQ.answerConfig.maxCount === 3 && mediaQ.answerConfig.maxFileSizeMb === 5 &&
    codeQ && codeQ.answerConfig && codeQ.answerConfig.languages.join(',') === 'JAVA,PYTHON,C,CPP,JAVASCRIPT' &&
    Array.isArray(codeQ.answerConfig.ioExamples) && codeQ.answerConfig.ioExamples.length === 1, {
    fillConfig: fillQ && fillQ.answerConfig,
    shortConfig: shortQ && shortQ.answerConfig,
    mediaConfig: mediaQ && mediaQ.answerConfig,
    codeConfig: codeQ && codeQ.answerConfig
  })

  // Cross-user / role access
  const otherPaper = await api('GET', '/api/student/exam-records/' + recordId, { token: otherToken })
  check('其他学生不能读取本场考试记录（404）', otherPaper.status === 404, {
    httpStatus: otherPaper.status, message: otherPaper.json && otherPaper.json.message
  })
  const otherSave = await api('PUT', '/api/student/exam-records/' + recordId + '/answers', {
    token: otherToken, body: { answers: [{ questionId: seed.qById.single.id, answer: 'A' }] }
  })
  check('其他学生不能向本场记录保存答案（404）', otherSave.status === 404, {
    httpStatus: otherSave.status, message: otherSave.json && otherSave.json.message
  })
  const otherResult = await api('GET', '/api/student/exam-records/' + recordId + '/result', { token: otherToken })
  check('其他学生不能读取本场结果（404）', otherResult.status === 404, {
    httpStatus: otherResult.status
  })
  const teacherPaper = await api('GET', '/api/student/exam-records/' + recordId, { token: teacherToken })
  check('教师访问学生答题接口受学生角色守卫限制（403）', teacherPaper.status === 403, {
    httpStatus: teacherPaper.status, message: teacherPaper.json && teacherPaper.json.message
  })

  // File uploads (real multipart HTTP)
  const imgUpload = await uploadFile(studentToken, 'IMAGE', 'a2-3-image.png', 'image/png', b64Png())
  check('真实 multipart 上传 PNG 图片附件成功（TEMP）', imgUpload.status === 200 && imgUpload.json && imgUpload.json.code === 0 &&
    imgUpload.json.data && imgUpload.json.data.fileKey && imgUpload.json.data.kind === 'IMAGE' && imgUpload.json.data.status === 'TEMP', {
    httpStatus: imgUpload.status,
    kind: imgUpload.json && imgUpload.json.data && imgUpload.json.data.kind,
    status: imgUpload.json && imgUpload.json.data && imgUpload.json.data.status,
    sizeBytes: imgUpload.json && imgUpload.json.data && imgUpload.json.data.sizeBytes
  })
  const imageKey = imgUpload.json.data.fileKey

  const audioUpload = await uploadFile(studentToken, 'AUDIO', 'a2-3-audio.mp3', 'audio/mpeg', mp3Bytes())
  check('真实 multipart 上传 MP3 音频附件成功（TEMP）', audioUpload.status === 200 && audioUpload.json && audioUpload.json.code === 0 &&
    audioUpload.json.data.kind === 'AUDIO' && audioUpload.json.data.fileKey, {
    httpStatus: audioUpload.status, kind: audioUpload.json && audioUpload.json.data && audioUpload.json.data.kind
  })
  const audioKey = audioUpload.json.data.fileKey

  const videoUpload = await uploadFile(studentToken, 'VIDEO', 'a2-3-video.mp4', 'video/mp4', mp4Bytes())
  check('真实 multipart 上传 MP4 视频附件成功（TEMP）', videoUpload.status === 200 && videoUpload.json && videoUpload.json.code === 0 &&
    videoUpload.json.data.kind === 'VIDEO' && videoUpload.json.data.fileKey, {
    httpStatus: videoUpload.status, kind: videoUpload.json && videoUpload.json.data && videoUpload.json.data.kind
  })
  const videoKey = videoUpload.json.data.fileKey

  const docUpload = await uploadFile(studentToken, 'DOC', 'a2-3-doc.txt', 'text/plain', txtBytes('A2-3 文档附件验收内容\n第二行'))
  check('真实 multipart 上传 TXT 文档附件成功（TEMP）', docUpload.status === 200 && docUpload.json && docUpload.json.code === 0 &&
    docUpload.json.data.kind === 'DOC' && docUpload.json.data.fileKey, {
    httpStatus: docUpload.status, kind: docUpload.json && docUpload.json.data && docUpload.json.data.kind
  })
  const docKey = docUpload.json.data.fileKey

  const tempUpload = await uploadFile(studentToken, 'IMAGE', 'a2-3-temp.png', 'image/png', b64Png())
  const tempKey = tempUpload.json && tempUpload.json.data && tempUpload.json.data.fileKey
  check('上传待删除临时图片成功', tempUpload.status === 200 && !!tempKey, { httpStatus: tempUpload.status })

  // Invalid uploads
  const badExtUpload = await uploadFile(studentToken, 'DOC', 'a2-3-bad.exe', 'application/octet-stream', Buffer.from('MZ fake exe'))
  check('非法扩展名上传被后端拒绝（400）', badExtUpload.status === 400, {
    httpStatus: badExtUpload.status, message: badExtUpload.json && badExtUpload.json.message
  })
  const mismatchUpload = await uploadFile(studentToken, 'IMAGE', 'a2-3-fake.png', 'image/png', txtBytes('not a png file'))
  check('魔数不匹配上传被后端拒绝（400）', mismatchUpload.status === 400, {
    httpStatus: mismatchUpload.status, message: mismatchUpload.json && mismatchUpload.json.message
  })
  const bigBuf = Buffer.alloc(6 * 1024 * 1024, 0x41)
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bigBuf, 0)
  const oversizeUpload = await uploadFile(studentToken, 'IMAGE', 'a2-3-big.png', 'image/png', bigBuf)
  check('超过图片 5MB 上限上传被后端拒绝（413）', oversizeUpload.status === 413, {
    httpStatus: oversizeUpload.status, message: oversizeUpload.json && oversizeUpload.json.message
  })
  const kindMismatchUpload = await uploadFile(studentToken, 'AUDIO', 'a2-3-kind.png', 'image/png', b64Png())
  check('上传 kind 与内容类别不匹配被后端拒绝（400）', kindMismatchUpload.status === 400, {
    httpStatus: kindMismatchUpload.status, message: kindMismatchUpload.json && kindMismatchUpload.json.message
  })

  // Invalid save payloads
  const badFillSave = await api('PUT', '/api/student/exam-records/' + recordId + '/answers', {
    token: studentToken,
    body: { answers: [{ questionId: seed.qById.fill.id, answerJson: { blanks: [{ no: 9, value: 'x' }] } }] }
  })
  check('FILL 非法空号保存被后端拒绝（400）', badFillSave.status === 400, {
    httpStatus: badFillSave.status, message: badFillSave.json && badFillSave.json.message
  })
  const badCodeSave = await api('PUT', '/api/student/exam-records/' + recordId + '/answers', {
    token: studentToken,
    body: { answers: [{ questionId: seed.qById.code.id, answerJson: { language: 'GO' }, answerText: 'package main' }] }
  })
  check('CODE 非允许语言保存被后端拒绝（400）', badCodeSave.status === 400, {
    httpStatus: badCodeSave.status, message: badCodeSave.json && badCodeSave.json.message
  })
  const textOnlyMedia = await api('PUT', '/api/student/exam-records/' + recordId + '/answers', {
    token: studentToken,
    body: { answers: [{ questionId: seed.qById.media.id, answerText: '只有文字没有附件', attachmentKeys: [] }] }
  })
  check('MEDIA 仅文字无附件保存被后端拒绝（400）', textOnlyMedia.status === 400, {
    httpStatus: textOnlyMedia.status, message: textOnlyMedia.json && textOnlyMedia.json.message
  })

  // MEDIA binding: 3 kinds bound; referenced cannot be deleted; replacement; released delete
  const saveMedia3 = await api('PUT', '/api/student/exam-records/' + recordId + '/answers', {
    token: studentToken,
    body: {
      answers: [{
        questionId: seed.qById.media.id,
        answerText: '图片音频视频三类附件说明',
        attachmentKeys: [imageKey, audioKey, videoKey]
      }]
    }
  })
  check('MEDIA 三类附件（图片/音频/视频）绑定保存成功', saveMedia3.status === 200 && saveMedia3.json.code === 0 &&
    saveMedia3.json.data.answers.length === 1 && saveMedia3.json.data.answers[0].answered === true &&
    (saveMedia3.json.data.answers[0].attachmentKeys || []).length === 3, {
    httpStatus: saveMedia3.status,
    answered: saveMedia3.json && saveMedia3.json.data && saveMedia3.json.data.answers && saveMedia3.json.data.answers[0] && saveMedia3.json.data.answers[0].answered,
    attachmentCount: saveMedia3.json && saveMedia3.json.data && saveMedia3.json.data.answers && saveMedia3.json.data.answers[0] && saveMedia3.json.data.answers[0].attachmentKeys && saveMedia3.json.data.answers[0].attachmentKeys.length
  })

  const deleteBound = await api('DELETE', '/api/files/' + encodeURIComponent(imageKey), { token: studentToken })
  check('删除已被答案引用的附件被拒绝（409）', deleteBound.status === 409, {
    httpStatus: deleteBound.status, message: deleteBound.json && deleteBound.json.message
  })

  const deleteTemp = await api('DELETE', '/api/files/' + encodeURIComponent(tempKey), { token: studentToken })
  const getDeletedTemp = await api('GET', '/api/files/' + encodeURIComponent(tempKey), { token: studentToken })
  check('删除未绑定 TEMP 附件成功且随后不可访问（200/404）', deleteTemp.status === 200 && getDeletedTemp.status === 404, {
    deleteStatus: deleteTemp.status, getAfterDeleteStatus: getDeletedTemp.status
  })

  const saveReplace = await api('PUT', '/api/student/exam-records/' + recordId + '/answers', {
    token: studentToken,
    body: {
      answers: [{
        questionId: seed.qById.media.id,
        answerText: '替换附件后的说明',
        attachmentKeys: [audioKey, videoKey, docKey]
      }]
    }
  })
  check('MEDIA 附件替换保存成功（加入文档、解除图片绑定）', saveReplace.status === 200 && saveReplace.json.code === 0 &&
    saveReplace.json.data.answers[0].answered === true && saveReplace.json.data.answers[0].attachmentKeys.length === 3, {
    httpStatus: saveReplace.status,
    attachmentKeysCount: saveReplace.json && saveReplace.json.data && saveReplace.json.data.answers && saveReplace.json.data.answers[0] && saveReplace.json.data.answers[0].attachmentKeys && saveReplace.json.data.answers[0].attachmentKeys.length
  })
  const deleteReleasedImage = await api('DELETE', '/api/files/' + encodeURIComponent(imageKey), { token: studentToken })
  check('被替换解绑后的旧附件可删除（200）', deleteReleasedImage.status === 200, {
    httpStatus: deleteReleasedImage.status, message: deleteReleasedImage.json && deleteReleasedImage.json.message
  })
  const deleteStillBoundAudio = await api('DELETE', '/api/files/' + encodeURIComponent(audioKey), { token: studentToken })
  check('仍被引用的音频附件删除仍被拒绝（409）', deleteStillBoundAudio.status === 409, {
    httpStatus: deleteStillBoundAudio.status
  })
  const saveMediaDoc = await api('PUT', '/api/student/exam-records/' + recordId + '/answers', {
    token: studentToken,
    body: {
      answers: [{
        questionId: seed.qById.media.id,
        answerText: '最终文档附件说明',
        attachmentKeys: [docKey]
      }]
    }
  })
  const deleteReleasedAudio = await api('DELETE', '/api/files/' + encodeURIComponent(audioKey), { token: studentToken })
  check('MEDIA 替换为单一文档附件成功且旧音频解绑后可删除', saveMediaDoc.status === 200 &&
    saveMediaDoc.json.data.answers[0].answered === true && deleteReleasedAudio.status === 200, {
    httpStatus: saveMediaDoc.status,
    deleteReleasedAudioStatus: deleteReleasedAudio.status
  })
  const dupBind = await api('PUT', '/api/student/exam-records/' + recordId + '/answers', {
    token: studentToken,
    body: {
      answers: [{
        questionId: seed.qById.media.id,
        answerText: '最终文档附件说明',
        attachmentKeys: [docKey]
      }]
    }
  })
  const bindCount = Number(mysqlQuery('SELECT COUNT(*) FROM answer_attachment WHERE exam_record_id=' + Number(recordId) +
    ' AND question_id=' + Number(seed.qById.media.id)))
  check('重复保存相同 attachmentKeys 不产生重复绑定', dupBind.status === 200 && dupBind.json.data.answers[0].answered === true && bindCount === 1, {
    httpStatus: dupBind.status, bindingRows: bindCount
  })

  // unauthorized file access by other student
  const otherGetFile = await api('GET', '/api/files/' + encodeURIComponent(docKey), { token: otherToken })
  check('其他学生不能访问本学生附件（404/403）', otherGetFile.status === 404 || otherGetFile.status === 403, {
    httpStatus: otherGetFile.status
  })
  const otherDeleteFile = await api('DELETE', '/api/files/' + encodeURIComponent(docKey), { token: otherToken })
  check('其他学生不能删除本学生附件（404/403）', otherDeleteFile.status === 404 || otherDeleteFile.status === 403, {
    httpStatus: otherDeleteFile.status
  })

  // Other student starts same exam and tries binding student01's file
  const otherStart = await api('POST', '/api/student/exams/' + seed.examMix + '/start', { token: otherToken })
  check('第二学生开始同一考试生成独立考试记录', otherStart.status === 200 && otherStart.json.code === 0 &&
    otherStart.json.data.recordId && otherStart.json.data.recordId !== recordId, {
    httpStatus: otherStart.status, otherRecordId: otherStart.json && otherStart.json.data && otherStart.json.data.recordId
  })
  const otherRecordId = otherStart.json.data.recordId
  const otherOwnImg = await uploadFile(otherToken, 'IMAGE', 'other-student.png', 'image/png', b64Png())
  const otherOwnKey = otherOwnImg.json && otherOwnImg.json.data && otherOwnImg.json.data.fileKey
  check('第二学生上传自己的图片成功', otherOwnImg.status === 200 && !!otherOwnKey, { httpStatus: otherOwnImg.status })
  const otherBindForeign = await api('PUT', '/api/student/exam-records/' + otherRecordId + '/answers', {
    token: otherToken,
    body: {
      answers: [{
        questionId: seed.qById.media.id,
        answerText: '尝试绑定他人附件',
        attachmentKeys: [otherOwnKey, docKey]
      }]
    }
  })
  const otherPaperAfterForeign = await api('GET', '/api/student/exam-records/' + otherRecordId, { token: otherToken })
  const otherMediaState = otherPaperAfterForeign.json && otherPaperAfterForeign.json.data &&
    otherPaperAfterForeign.json.data.questions.find((q) => q.questionId === seed.qById.media.id)
  check('学生不能绑定其他学生的附件，越权绑定被拒绝且不落库', (otherBindForeign.status === 404 || otherBindForeign.status === 400) &&
    otherMediaState && otherMediaState.answered === false && (otherMediaState.attachments || []).length === 0, {
    httpStatus: otherBindForeign.status,
    message: otherBindForeign.json && otherBindForeign.json.message,
    answeredAfter: otherMediaState && otherMediaState.answered,
    attachmentCountAfter: otherMediaState && otherMediaState.attachments && otherMediaState.attachments.length
  })

  // Save all 7 answers & restore
  const shortText = 'JWT 认证流程：\n1. 用户登录，服务端校验账号并签发 JWT；\n2. 客户端保存令牌，后续请求在 Authorization 头携带 Bearer Token；\n3. 服务端验签、解析用户与角色并完成鉴权。'
  const codeText = 'def solve():\n\t# 特殊字符 <>&"\\\n\treturn "hello"\n'
  const fillAnswerJson = { blanks: [{ no: 1, value: '  spring boot  ' }, { no: 2, value: '8080' }] }
  const allAnswers = [
    { questionId: seed.qById.single.id, answer: 'B' },
    { questionId: seed.qById.multiple.id, answer: 'A,B,C' },
    { questionId: seed.qById.judge.id, answer: 'T' },
    { questionId: seed.qById.fill.id, answerJson: fillAnswerJson },
    { questionId: seed.qById.short.id, answerText: shortText },
    { questionId: seed.qById.media.id, answerText: '最终文档附件说明', attachmentKeys: [docKey] },
    { questionId: seed.qById.code.id, answerJson: { language: 'PYTHON' }, answerText: codeText }
  ]
  const saveAll = await api('PUT', '/api/student/exam-records/' + recordId + '/answers', {
    token: studentToken, body: { answers: allAnswers }
  })
  const saveResultData = saveAll.json && saveAll.json.data
  const savedAnswerKeys = saveResultData ? Array.from(jsonKeysDeep(saveResultData.answers)) : []
  check('七题型答案批量保存成功且响应不含判分/对错/分数', saveAll.status === 200 && saveAll.json.code === 0 &&
    saveResultData && saveResultData.answeredCount === 7 &&
    saveResultData.answers.length === 7 && savedAnswerKeys.indexOf('isCorrect') < 0 &&
    savedAnswerKeys.indexOf('score') < 0 && savedAnswerKeys.indexOf('earnedScore') < 0, {
    httpStatus: saveAll.status,
    answeredCount: saveResultData && saveResultData.answeredCount,
    answersLength: saveResultData && saveResultData.answers && saveResultData.answers.length,
    responseKeys: savedAnswerKeys
  })

  const saveAllAgain = await api('PUT', '/api/student/exam-records/' + recordId + '/answers', {
    token: studentToken, body: { answers: allAnswers }
  })
  const answerRowCount = Number(mysqlQuery('SELECT COUNT(*) FROM answer_record WHERE exam_record_id=' + Number(recordId)))
  check('相同答案重复保存幂等，answer_record 每题仅一行', saveAllAgain.status === 200 &&
    saveAllAgain.json.data.answeredCount === 7 && answerRowCount === 7, {
    httpStatus: saveAllAgain.status, answerRowCount
  })

  const restoredResp = await api('GET', '/api/student/exam-records/' + recordId, { token: studentToken })
  const restored = restoredResp.json && restoredResp.json.data
  const rq = {}
  ;(restored && restored.questions || []).forEach((q) => { rq[q.questionId] = q })
  const restoredMedia = rq[seed.qById.media.id]
  const restoredFill = rq[seed.qById.fill.id]
  const restoredCode = rq[seed.qById.code.id]
  const restoredShort = rq[seed.qById.short.id]
  check('离开后重新获取试卷完整恢复七题型答案与 MEDIA 附件绑定', restoredResp.status === 200 &&
    restored.answeredCount === 7 && restored.unansweredCount === 0 &&
    rq[seed.qById.single.id].selectedAnswer === 'B' &&
    rq[seed.qById.multiple.id].selectedAnswer === 'A,B,C' &&
    rq[seed.qById.judge.id].selectedAnswer === 'T' &&
    restoredFill.answered === true && restoredFill.answerJson && restoredFill.answerJson.blanks &&
    restoredFill.answerJson.blanks[0].value === '  spring boot  ' && restoredFill.answerJson.blanks[1].value === '8080' &&
    restoredShort.answerText === shortText && restoredShort.answered === true &&
    restoredMedia.answerText === '最终文档附件说明' && restoredMedia.answered === true &&
    restoredMedia.attachments && restoredMedia.attachments.length === 1 &&
    restoredMedia.attachments[0].fileKey === docKey && restoredMedia.attachments[0].kind === 'DOC' &&
    restoredCode.answerJson && restoredCode.answerJson.language === 'PYTHON' &&
    restoredCode.answerText === codeText.trim() && restoredCode.answered === true &&
    restored.remainingSeconds > 0 && restored.remainingSeconds <= artifacts.initialRemainingSeconds, {
    httpStatus: restoredResp.status,
    answeredCount: restored && restored.answeredCount,
    fillRestored: restoredFill && restoredFill.answerJson,
    mediaAttachment: restoredMedia && restoredMedia.attachments,
    codeLanguage: restoredCode && restoredCode.answerJson && restoredCode.answerJson.language,
    remainingSeconds: restored && restored.remainingSeconds
  })

  // Submit mixed exam -> pending manual, unpublished isolation
  const submitMixed = await api('POST', '/api/student/exam-records/' + recordId + '/submit', { token: studentToken })
  check('七题型混合考试交卷成功（自动题完成，人工题待阅卷）', submitMixed.status === 200 && submitMixed.json &&
    submitMixed.json.code === 0 && submitMixed.json.data && submitMixed.json.data.status === 'SUBMITTED' &&
    submitMixed.json.data.gradingStatus === 'PENDING_MANUAL', {
    httpStatus: submitMixed.status,
    status: submitMixed.json && submitMixed.json.data && submitMixed.json.data.status,
    gradingStatus: submitMixed.json && submitMixed.json.data && submitMixed.json.data.gradingStatus,
    releaseStatus: submitMixed.json && submitMixed.json.data && submitMixed.json.data.releaseStatus,
    totalScore: submitMixed.json && submitMixed.json.data && submitMixed.json.data.totalScore
  })

  const submitMixedAgain = await api('POST', '/api/student/exam-records/' + recordId + '/submit', { token: studentToken })
  check('重复交卷幂等，不重复评分/不改变状态', submitMixedAgain.status === 200 && submitMixedAgain.json.code === 0 &&
    submitMixedAgain.json.data.status === 'SUBMITTED' && submitMixedAgain.json.data.gradingStatus === 'PENDING_MANUAL', {
    httpStatus: submitMixedAgain.status,
    status: submitMixedAgain.json && submitMixedAgain.json.data && submitMixedAgain.json.data.status
  })

  const resultMixed = await api('GET', '/api/student/exam-records/' + recordId + '/result', { token: studentToken })
  const rm = resultMixed.json && resultMixed.json.data
  check('未发布成绩返回 200 但分数/对错计数全为 null，显示待阅卷状态', resultMixed.status === 200 &&
    rm && rm.releaseStatus === 'NOT_READY' && rm.gradingStatus === 'PENDING_MANUAL' && rm.hasManualQuestions === true &&
    rm.totalScore === null && rm.objectiveScore === null && rm.correctCount === null && rm.wrongCount === null &&
    rm.unansweredCount === null && rm.subjectiveScore === null, {
    httpStatus: resultMixed.status,
    releaseStatus: rm && rm.releaseStatus,
    gradingStatus: rm && rm.gradingStatus,
    totalScore: rm && rm.totalScore,
    objectiveScore: rm && rm.objectiveScore,
    hasManualQuestions: rm && rm.hasManualQuestions
  })

  const reviewMixed = await api('GET', '/api/student/exam-records/' + recordId + '/review', { token: studentToken })
  check('成绩尚未发布时查看答题详情被拒绝（409）', reviewMixed.status === 409, {
    httpStatus: reviewMixed.status, message: reviewMixed.json && reviewMixed.json.message
  })

  const saveAfterSubmit = await api('PUT', '/api/student/exam-records/' + recordId + '/answers', {
    token: studentToken, body: { answers: [{ questionId: seed.qById.single.id, answer: 'A' }] }
  })
  check('交卷后保存答案被拒绝（409 已锁定）', saveAfterSubmit.status === 409, {
    httpStatus: saveAfterSubmit.status, message: saveAfterSubmit.json && saveAfterSubmit.json.message
  })
  const paperAfterSubmit = await api('GET', '/api/student/exam-records/' + recordId, { token: studentToken })
  check('交卷后重新获取答题试卷被拒绝（409）', paperAfterSubmit.status === 409, {
    httpStatus: paperAfterSubmit.status, message: paperAfterSubmit.json && paperAfterSubmit.json.message
  })

  const historyResp = await api('GET', '/api/student/history?page=1&size=30', { token: studentToken })
  const historyRecord = historyResp.json && historyResp.json.data && (historyResp.json.data.records || []).find((r) => r.recordId === recordId)
  check('历史考试包含已交卷记录且未发布分数为 null（不显示 0 分）', historyResp.status === 200 && historyRecord &&
    historyRecord.releaseStatus === 'NOT_READY' && historyRecord.totalScore === null && historyRecord.correctCount === null &&
    historyRecord.gradingStatus === 'PENDING_MANUAL', {
    httpStatus: historyResp.status,
    releaseStatus: historyRecord && historyRecord.releaseStatus,
    totalScore: historyRecord && historyRecord.totalScore,
    gradingStatus: historyRecord && historyRecord.gradingStatus
  })

  const dbMixed = mysqlQuery('SELECT status,grading_status,release_status,IFNULL(total_score,"NULL"),IFNULL(correct_count,"NULL") FROM exam_record WHERE id=' + Number(recordId))
  check('数据库记录交卷状态与阅卷/发布状态一致', dbMixed.indexOf('SUBMITTED\tPENDING_MANUAL\tNOT_READY') === 0, {
    row: dbMixed
  })

  // FILL pure auto exam: full + NFKC
  const startFull = await api('POST', '/api/student/exams/' + seed.examPureOk + '/start', { token: studentToken })
  const recordFull = startFull.json && startFull.json.data && startFull.json.data.recordId
  check('FILL 全对场景考试开始成功', startFull.status === 200 && !!recordFull && startFull.json.data.questions.length === 2, {
    httpStatus: startFull.status, recordId: recordFull
  })
  const saveFull = await api('PUT', '/api/student/exam-records/' + recordFull + '/answers', {
    token: studentToken,
    body: {
      answers: [
        { questionId: seed.qById.fill.id, answerJson: { blanks: [{ no: 1, value: '  spring boot  ' }, { no: 2, value: '8080' }] } },
        { questionId: seed.qById.fillPerBlank.id, answerJson: { blanks: [{ no: 1, value: 'ＡＢＣ' }, { no: 2, value: 'ABC' }] } }
      ]
    }
  })
  check('FILL 全对场景答案保存成功', saveFull.status === 200 && saveFull.json.data.answeredCount === 2, {
    httpStatus: saveFull.status, answeredCount: saveFull.json && saveFull.json.data && saveFull.json.data.answeredCount
  })
  const submitFull = await api('POST', '/api/student/exam-records/' + recordFull + '/submit', { token: studentToken })
  const resultFull = await api('GET', '/api/student/exam-records/' + recordFull + '/result', { token: studentToken })
  const rf = resultFull.json && resultFull.json.data
  check('FILL 自动判分：ALL_OR_NOTHING 全对 + PER_BLANK/NFKC/ignoreCase/TRIM 全对 = 20 分并发布', submitFull.status === 200 &&
    resultFull.status === 200 && rf && rf.gradingStatus === 'AUTO_COMPLETED' && rf.releaseStatus === 'PUBLISHED' &&
    Number(rf.totalScore) === 20 && Number(rf.objectiveScore) === 20 && rf.correctCount === 2 && rf.wrongCount === 0, {
    submitStatus: submitFull.status,
    releaseStatus: rf && rf.releaseStatus,
    gradingStatus: rf && rf.gradingStatus,
    totalScore: rf && rf.totalScore,
    objectiveScore: rf && rf.objectiveScore,
    correctCount: rf && rf.correctCount
  })
  artifacts.pureFull = { recordId: recordFull, totalScore: rf && rf.totalScore, releaseStatus: rf && rf.releaseStatus }

  // FILL pure auto exam: ALL_OR_NOTHING partial -> 0; PER_BLANK partial + case sensitive -> 5
  const startPartial = await api('POST', '/api/student/exams/' + seed.examPurePartial + '/start', { token: studentToken })
  const recordPartial = startPartial.json && startPartial.json.data && startPartial.json.data.recordId
  check('FILL 部分/大小写场景考试开始成功', startPartial.status === 200 && !!recordPartial, {
    httpStatus: startPartial.status, recordId: recordPartial
  })
  const savePartial = await api('PUT', '/api/student/exam-records/' + recordPartial + '/answers', {
    token: studentToken,
    body: {
      answers: [
        { questionId: seed.qById.fill.id, answerJson: { blanks: [{ no: 1, value: 'Spring Boot' }, { no: 2, value: '' }] } },
        { questionId: seed.qById.fillPerBlank.id, answerJson: { blanks: [{ no: 1, value: '  ＡｂＣ  ' }, { no: 2, value: 'abc' }] } }
      ]
    }
  })
  check('FILL 部分空/大小写场景答案保存成功', savePartial.status === 200 && savePartial.json.data.answeredCount === 2, {
    httpStatus: savePartial.status
  })
  const submitPartial = await api('POST', '/api/student/exam-records/' + recordPartial + '/submit', { token: studentToken })
  const resultPartial = await api('GET', '/api/student/exam-records/' + recordPartial + '/result', { token: studentToken })
  const rp = resultPartial.json && resultPartial.json.data
  check('FILL 判分：ALL_OR_NOTHING 部分空=0，PER_BLANK 仅第一空得分=5，区分大小写生效（部分得分题按未全对计数）', submitPartial.status === 200 &&
    resultPartial.status === 200 && rp && rp.releaseStatus === 'PUBLISHED' && Number(rp.totalScore) === 5 &&
    Number(rp.objectiveScore) === 5 && rp.correctCount === 0 && rp.wrongCount === 2, {
    submitStatus: submitPartial.status,
    releaseStatus: rp && rp.releaseStatus,
    totalScore: rp && rp.totalScore,
    correctCount: rp && rp.correctCount,
    wrongCount: rp && rp.wrongCount
  })
  artifacts.purePartial = { recordId: recordPartial, totalScore: rp && rp.totalScore, releaseStatus: rp && rp.releaseStatus }

  // A2-5：重复 start 不重复创建记录
  const startMixAgain2 = await api('POST', '/api/student/exams/' + seed.examMix + '/start', { token: otherToken })
  const dupCount = Number(mysqlQuery('SELECT COUNT(*) FROM exam_record WHERE exam_id=' + Number(seed.examMix) + ' AND student_id=(SELECT id FROM sys_user WHERE username=\'student02\')'))
  check('A2-5 进行中考试多次 start 返回同一记录且数据库仅一条', startMixAgain2.status === 200 &&
    startMixAgain2.json && startMixAgain2.json.data && startMixAgain2.json.data.recordId === otherRecordId && dupCount === 1, {
    httpStatus: startMixAgain2.status, recordId: startMixAgain2.json && startMixAgain2.json.data && startMixAgain2.json.data.recordId, dupCount
  })

  // A2-5：服务端答案优先（第二次保存覆盖第一次并完整回读）
  const otherSingleQ = seed.qById.single.id
  const otherSaveA = await api('PUT', '/api/student/exam-records/' + otherRecordId + '/answers', {
    token: otherToken, body: { answers: [{ questionId: otherSingleQ, answer: 'A' }] }
  })
  const otherSaveB = await api('PUT', '/api/student/exam-records/' + otherRecordId + '/answers', {
    token: otherToken, body: { answers: [{ questionId: otherSingleQ, answer: 'B' }] }
  })
  const otherRestorePaper = await api('GET', '/api/student/exam-records/' + otherRecordId, { token: otherToken })
  const otherPaperQ = otherRestorePaper.json && otherRestorePaper.json.data && (otherRestorePaper.json.data.questions || []).find((q) => q.questionId === otherSingleQ)
  const otherRowCount = Number(mysqlQuery('SELECT COUNT(*) FROM answer_record WHERE exam_record_id=' + Number(otherRecordId) + ' AND question_id=' + Number(otherSingleQ)))
  check('A2-5 二次覆盖保存后恢复只返回最新服务端答案且每题仅一条记录', otherSaveA.status === 200 && otherSaveB.status === 200 &&
    otherRestorePaper.status === 200 && otherPaperQ && otherPaperQ.selectedAnswer === 'B' && otherPaperQ.answered === true && otherRowCount === 1, {
    saveStatuses: [otherSaveA.status, otherSaveB.status], restoreStatus: otherRestorePaper.status,
    selectedAnswer: otherPaperQ && otherPaperQ.selectedAnswer, answered: otherPaperQ && otherPaperQ.answered, otherRowCount
  })

  // A2-5：非法答案保存失败后不得污染已保存数据
  const otherBadSave = await api('PUT', '/api/student/exam-records/' + otherRecordId + '/answers', {
    token: otherToken, body: { answers: [{ questionId: otherSingleQ, answer: 'Z' }] }
  })
  const otherPaperAfterBadResp = await api('GET', '/api/student/exam-records/' + otherRecordId, { token: otherToken })
  const otherPaperAfterBadQ = otherPaperAfterBadResp.json && otherPaperAfterBadResp.json.data && (otherPaperAfterBadResp.json.data.questions || []).find((q) => q.questionId === otherSingleQ)
  check('A2-5 非法答案保存返回 400 且不覆盖服务端已保存答案', otherBadSave.status === 400 &&
    otherPaperAfterBadQ && otherPaperAfterBadQ.selectedAnswer === 'B', {
    httpStatus: otherBadSave.status, selectedAnswer: otherPaperAfterBadQ && otherPaperAfterBadQ.selectedAnswer
  })

  // A2-5：服务端超时自动交卷（直接推进该记录 deadline 验证真实后端行为）
  mysqlQuery('UPDATE exam_record SET deadline = DATE_SUB(NOW(), INTERVAL 5 MINUTE) WHERE id=' + Number(otherRecordId))
  const timeoutGet = await api('GET', '/api/student/exam-records/' + otherRecordId, { token: otherToken })
  const timeoutDb = mysqlQuery('SELECT status,IFNULL(submit_time,"NULL") FROM exam_record WHERE id=' + Number(otherRecordId))
  const timeoutSave = await api('PUT', '/api/student/exam-records/' + otherRecordId + '/answers', {
    token: otherToken, body: { answers: [{ questionId: otherSingleQ, answer: 'A' }] }
  })
  const timeoutGetAgain = await api('GET', '/api/student/exam-records/' + otherRecordId, { token: otherToken })
  const timeoutResult = await api('GET', '/api/student/exam-records/' + otherRecordId + '/result', { token: otherToken })
  const timeoutRestart = await api('POST', '/api/student/exams/' + seed.examMix + '/start', { token: otherToken })
  const otherRowsAfterTimeout = Number(mysqlQuery('SELECT COUNT(*) FROM exam_record WHERE exam_id=' + Number(seed.examMix) + ' AND student_id=(SELECT id FROM sys_user WHERE username=\'student02\')'))
  check('A2-5 超时后获取记录返回 409 并自动交卷，保存被拒、不可重开、重复获取不重复交卷', timeoutGet.status === 409 &&
    timeoutDb.indexOf('TIMEOUT_SUBMITTED\t') === 0 && timeoutDb.split('\t')[1] !== 'NULL' &&
    timeoutSave.status === 409 && timeoutGetAgain.status === 409 &&
    timeoutResult.status === 200 && timeoutResult.json && timeoutResult.json.data &&
    timeoutResult.json.data.status === 'TIMEOUT_SUBMITTED' &&
    timeoutRestart.status === 409 && otherRowsAfterTimeout === 1, {
    getStatuses: [timeoutGet.status, timeoutGetAgain.status], saveStatus: timeoutSave.status,
    restartStatus: timeoutRestart.status, dbRow: timeoutDb, resultStatus: timeoutResult.json && timeoutResult.json.data && timeoutResult.json.data.status,
    recordCount: otherRowsAfterTimeout
  })
  artifacts.otherRecordId = otherRecordId
  artifacts.timeoutRecordId = otherRecordId
}

const evidence = {
  capturedAt: new Date().toISOString(),
  baseUrl: BASE,
  note: '真实 HTTP：真实 Spring Boot(127.0.0.1:8080) + 本机 MySQL easyexam；不包含任何账号密码或 Token。',
  status: 'RUNNING',
  checks,
  artifacts
}

main()
  .then(() => {
    evidence.status = checks.every((c) => c.status === 'PASS') ? 'PASS' : 'FAIL'
    evidence.finishedAt = new Date().toISOString()
    evidence.summary = {
      total: checks.length,
      passed: checks.filter((c) => c.status === 'PASS').length,
      failed: checks.filter((c) => c.status !== 'PASS').length
    }
    fs.mkdirSync(EVIDENCE_DIR, { recursive: true })
    fs.writeFileSync(OUT_FILE, JSON.stringify(evidence, null, 2), 'utf8')
    console.log(JSON.stringify({
      status: evidence.status,
      total: evidence.summary.total,
      passed: evidence.summary.passed,
      failed: evidence.summary.failed,
      evidence: OUT_FILE
    }, null, 2))
  })
  .catch((error) => {
    evidence.status = 'FAIL'
    evidence.finishedAt = new Date().toISOString()
    evidence.error = sanitizeValue(String((error && error.message) || error), 0)
    evidence.summary = {
      total: checks.length,
      passed: checks.filter((c) => c.status === 'PASS').length,
      failed: checks.filter((c) => c.status !== 'PASS').length
    }
    fs.mkdirSync(EVIDENCE_DIR, { recursive: true })
    fs.writeFileSync(OUT_FILE, JSON.stringify(evidence, null, 2), 'utf8')
    console.error(JSON.stringify({ status: 'FAIL', error: evidence.error, checks, artifacts: sanitizeValue(artifacts, 0) }, null, 2))
    process.exit(1)
  })





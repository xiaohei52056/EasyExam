/**
 * EasyExam V1.1 A2-PRE-2 教师人工阅卷与成绩发布 - 真实 HTTP 联调与安全/一致性核验
 * 运行：node scripts/verify-v11-a2-pre-2-http.js
 *
 * 说明：使用真实 Spring Boot(127.0.0.1:8080) + 本机 MySQL easyexam；
 * 所有测试数据使用全新主键/账号，不改动已有历史记录；不输出账号密码、JWT 或完整 Token。
 */
const fs = require('fs')
const path = require('path')
const { execFileSync } = require('child_process')

const ROOT = path.resolve(__dirname, '..')
const EVIDENCE_DIR = path.join(ROOT, 'docs', 'evidence', 'v11-a2-pre-2')
const OUT_FILE = path.join(EVIDENCE_DIR, 'http-a2-pre-2.json')
const SEED_FILE = path.join(EVIDENCE_DIR, 'a2-pre-2-seed.sql')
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
  if (depth > 7 || value === null || value === undefined) return value
  if (typeof value === 'string') {
    const clipped = value.length > 500 ? value.slice(0, 500) + '…' : value
    return clipped.replace(/eyJ[A-Za-z0-9._-]+/g, '[JWT]')
  }
  if (Array.isArray(value)) return value.slice(0, 30).map((v) => sanitizeValue(v, depth + 1))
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
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('A2-PRE-2 png ' + marker)])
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
      content: 'A2-PRE-2单选：Java 中用于定义接口的关键字是？',
      options: [{ key: 'A', text: 'interface' }, { key: 'B', text: 'class' }, { key: 'C', text: 'enum' }, { key: 'D', text: 'record' }],
      answer: 'A', config: null, analysis: 'interface 用于定义接口。'
    },
    {
      key: 'multiple', id: qBase + 1, type: 'MULTIPLE', grading: 'AUTO', score: 10,
      content: 'A2-PRE-2多选：以下属于 HTTP 安全相关响应头的有？',
      options: [{ key: 'A', text: 'X-Content-Type-Options' }, { key: 'B', text: 'Content-Disposition' }, { key: 'C', text: 'X-Frame-Options' }, { key: 'D', text: 'Set-Cookie'}],
      answer: 'A,C', config: null, analysis: 'A 与 C 属于常见安全响应头。'
    },
    {
      key: 'fill', id: qBase + 2, type: 'FILL', grading: 'AUTO', score: 10,
      content: 'A2-PRE-2填空：Spring Boot 默认内嵌容器是 ______，默认端口是 ______。',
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
      key: 'short', id: qBase + 3, type: 'SHORT', grading: 'MANUAL', score: 15,
      content: 'A2-PRE-2简答：请简述教师人工阅卷后成绩发布的基本流程。',
      options: [], answer: '', analysis: '人工阅卷参考。',
      config: {
        version: 1,
        referenceAnswer: 'SECRET_SHORT_REF_A2PRE2 教师逐题评分，全部人工题完成后发布成绩，学生发布后可见。',
        rubric: 'SECRET_SHORT_RUBRIC_A2PRE2 按流程完整性与安全性要点评分。',
        minWords: 5, maxWords: 300
      }
    },
    {
      key: 'media', id: qBase + 4, type: 'MEDIA', grading: 'MANUAL', score: 15,
      content: 'A2-PRE-2多媒体：请上传一张图片附件并填写文字说明。',
      options: [], answer: '', analysis: '人工阅卷附件。',
      config: {
        version: 1,
        instruction: '上传 1 张 IMAGE 附件并填写说明。',
        allowedKinds: ['IMAGE', 'AUDIO', 'VIDEO', 'DOC'], maxCount: 3, maxFileSizeMb: 5,
        textRequired: false, maxTextLength: 500,
        referenceAnswer: 'SECRET_MEDIA_REF_A2PRE2 附件清晰且说明完整。',
        rubric: 'SECRET_MEDIA_RUBRIC_A2PRE2 按附件与说明人工评分。'
      }
    },
    {
      key: 'code', id: qBase + 5, type: 'CODE', grading: 'MANUAL', score: 20,
      content: 'A2-PRE-2编程：编写一个 Java 方法返回两个整数之和（仅文本提交，不执行）。',
      options: [], answer: '', analysis: '人工阅卷参考。',
      config: {
        version: 1,
        languages: ['JAVA', 'PYTHON', 'C', 'CPP', 'JAVASCRIPT'],
        starterCode: 'public class Solution {\n    public int add(int a, int b) {\n        return 0;\n    }\n}',
        ioExamples: [{ input: '1 2', output: '3', explanation: '返回两数之和' }],
        referenceAnswer: 'SECRET_CODE_REF_A2PRE2 public int add(int a, int b) { return a + b; }',
        rubric: 'SECRET_CODE_RUBRIC_A2PRE2 人工评分，不执行学生代码。'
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

  const mixKeys = ['single', 'multiple', 'fill', 'short', 'media', 'code']
  const mixScore = { single: 10, multiple: 10, fill: 10, short: 15, media: 15, code: 20 }
  const mixSnapshot = mixKeys.map((key, index) => snapshotItem(qById[key], mixScore[key], index + 1))
  const pureKeys = ['single', 'multiple']
  const pureScore = { single: 10, multiple: 10 }
  const pureSnapshot = pureKeys.map((key, index) => snapshotItem(qById[key], pureScore[key], index + 1))

  const paperMix = pBase
  const paperPure = pBase + 1
  const examMix = eBase
  const examPure = eBase + 1

  const sqlParts = ['SET NAMES utf8mb4;']
  const qRows = questions.map((q) => '(' + [
    q.id, 1, "'" + q.type + "'", "'" + q.grading + "'", hexText(q.content),
    q.options.length ? hexJson(q.options) : 'JSON_ARRAY()', hexText(q.answer || ''),
    q.config ? hexJson(q.config) : 'NULL', hexText(q.analysis || ''),
    2, Number(q.score).toFixed(2), 1, 1
  ].join(',') + ')').join(',\n')
  sqlParts.push('INSERT INTO `question` (`id`,`subject_id`,`type`,`grading_mode`,`content`,`options`,`answer`,`answer_config`,`analysis`,`difficulty`,`default_score`,`creator_id`,`status`) VALUES\n' + qRows + ';')

  sqlParts.push('INSERT INTO `paper` (`id`,`subject_id`,`title`,`description`,`total_score`,`question_count`,`duration_minutes`,`creator_id`,`status`) VALUES ' +
    '(' + paperMix + ',1,' + hexText('A2-PRE-2 人工阅卷混合验收卷 ' + suffix) + ',' + hexText('A2-PRE-2 真实 HTTP 人工阅卷验收试卷') + ',80.00,6,60,1,\'PUBLISHED\'),' +
    '(' + paperPure + ',1,' + hexText('A2-PRE-2 纯客观验收卷 ' + suffix) + ',' + hexText('A2-PRE-2 纯客观题发布规则验收试卷') + ',20.00,2,60,1,\'PUBLISHED\');')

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
    examRow(examMix, paperMix, 'A2-PRE-2 人工阅卷与发布验收考试 ' + suffix, 'A2-PRE-2 真实 HTTP：人工阅卷/附件授权/成绩重算/发布隔离', mixSnapshot, 60, 3, 50) + ',\n' +
    examRow(examPure, paperPure, 'A2-PRE-2 纯客观题验收考试 ' + suffix, 'A2-PRE-2 纯客观题不应被人工阅卷阻塞', pureSnapshot, 60, 0, 0) + ';')

  // Clone demo accounts with the same BCrypt hash so passwords are never written to SQL/evidence.
  const cloneUser = (username, realName, role) => 'INSERT INTO sys_user (username,password,real_name,role,status) SELECT ' +
    hexText(username) + ',password,' + hexText(realName) + ',\'' + role + '\',1 FROM sys_user WHERE username=' +
    (role === 'TEACHER' ? hexText(env.DEMO_TEACHER_USERNAME) : hexText(env.DEMO_STUDENT_USERNAME)) +
    ' AND NOT EXISTS (SELECT 1 FROM (SELECT id FROM sys_user WHERE username=' + hexText(username) + ') t);'
  sqlParts.push(cloneUser('a2pre2_teacher2', 'A2PRE2 其他教师', 'TEACHER'))
  sqlParts.push(cloneUser('a2pre2_student3', 'A2PRE2 学生三', 'STUDENT'))
  sqlParts.push(cloneUser('a2pre2_student4', 'A2PRE2 学生四', 'STUDENT'))

  return { suffix, sql: sqlParts.join('\n') + '\n', questions, qById, paperMix, paperPure, examMix, examPure }
}

async function main() {
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true })
  const beforeOld1 = mysqlQuery('SELECT CONCAT_WS("|",IFNULL(status,""),IFNULL(grading_status,""),IFNULL(release_status,""),IFNULL(total_score,"NULL"),IFNULL(objective_score,"NULL"),IFNULL(subjective_score,"NULL"),IFNULL(released_at,"NULL"),IFNULL(released_by,"NULL")) FROM exam_record WHERE id=1')
  const beforeV1Summary = mysqlQuery('SELECT CONCAT_WS("|",COUNT(*),IFNULL(ROUND(SUM(total_score),2),0),IFNULL(SUM(CASE WHEN release_status="PUBLISHED" THEN 1 ELSE 0 END),0)) FROM exam_record WHERE id<=681')
  artifacts.baseline = { oldRecord1: beforeOld1, v1Summary: beforeV1Summary }

  // ---------- Seed ----------
  const seed = buildSeed()
  fs.writeFileSync(SEED_FILE, seed.sql, 'utf8')
  mysqlRun(seed.sql, true)
  const teacher2Id = Number(mysqlQuery("SELECT id FROM sys_user WHERE username='a2pre2_teacher2'"))
  const student3Id = Number(mysqlQuery("SELECT id FROM sys_user WHERE username='a2pre2_student3'"))
  const student4Id = Number(mysqlQuery("SELECT id FROM sys_user WHERE username='a2pre2_student4'"))
  artifacts.seed = {
    suffix: seed.suffix,
    questionIds: seed.questions.map((q) => ({ key: q.key, id: q.id, type: q.type })),
    paperIds: [seed.paperMix, seed.paperPure],
    examIds: { mixed: seed.examMix, pure: seed.examPure },
    clonedUsers: { teacher2Id, student3Id, student4Id }
  }
  check('真实数据库写入 A2-PRE-2 独立测试考试/题目与克隆账号（不修改历史记录）',
    teacher2Id > 0 && student3Id > 0 && student4Id > 0 && seed.examMix > 0, artifacts.seed)

  // ---------- Login ----------
  const t1 = await login(env.DEMO_TEACHER_USERNAME, env.DEMO_TEACHER_PASSWORD)
  const t2 = await login('a2pre2_teacher2', env.DEMO_TEACHER_PASSWORD)
  const s1 = await login(env.DEMO_STUDENT_USERNAME, env.DEMO_STUDENT_PASSWORD)
  const s2 = await login(env.DEMO_STUDENT_USERNAME === 'student02' ? 'student01' : 'student02', env.DEMO_STUDENT_PASSWORD)
  const s3 = await login('a2pre2_student3', env.DEMO_STUDENT_PASSWORD)
  const s4 = await login('a2pre2_student4', env.DEMO_STUDENT_PASSWORD)
  const s1Id = s1.user.id, s2Id = s2.user.id, teacher1Id = t1.user.id
  artifacts.identities = { teacher1Id, teacher2Id, s1Id, s2Id, student3Id, student4Id }
  check('六类真实账号登录成功（教师1/教师2/学生1-4）',
    t1.user.role === 'TEACHER' && t2.user.role === 'TEACHER' && s1.user.role === 'STUDENT' &&
    s2.user.role === 'STUDENT' && s3.user.role === 'STUDENT' && s4.user.role === 'STUDENT' && teacher2Id === t2.user.id, {
      roles: [t1.user.role, t2.user.role, s1.user.role, s2.user.role, s3.user.role, s4.user.role]
    })

  // ---------- Unauthenticated / role access ----------
  const noAuthOverview = await api('GET', '/api/grading/exams')
  const noAuthGrade = await api('PUT', '/api/exams/' + seed.examMix + '/records/1/answers/' + seed.qById.short.id + '/grade', { body: { score: 1 } })
  const noAuthAttach = await api('GET', '/api/grading/attachments/not-a-key')
  check('未登录访问阅卷概览/评分/附件均返回 401',
    noAuthOverview.status === 401 && noAuthGrade.status === 401 && noAuthAttach.status === 401, {
      overview: noAuthOverview.status, grade: noAuthGrade.status, attachment: noAuthAttach.status
    })
  const studentOverview = await api('GET', '/api/grading/exams', { token: s1.token })
  const studentGrade = await api('PUT', '/api/exams/' + seed.examMix + '/records/1/answers/' + seed.qById.short.id + '/grade', { token: s1.token, body: { score: 1 } })
  const studentRelease = await api('POST', '/api/exams/' + seed.examMix + '/records/1/release', { token: s1.token })
  const studentBatch = await api('POST', '/api/exams/' + seed.examMix + '/release-results', { token: s1.token })
  check('学生访问阅卷概览/评分/发布/批量发布均被角色守卫拒绝（403）',
    studentOverview.status === 403 && studentGrade.status === 403 && studentRelease.status === 403 && studentBatch.status === 403, {
      overview: studentOverview.status, grade: studentGrade.status, release: studentRelease.status, batch: studentBatch.status
    })
  const t2OverviewBefore = await api('GET', '/api/grading/exams', { token: t2.token })
  check('其他教师阅卷概览不包含本教师考试（列表为空或过滤）',
    t2OverviewBefore.status === 200 && t2OverviewBefore.json.code === 0 &&
    !(t2OverviewBefore.json.data || []).some((e) => e.examId === seed.examMix), {
      status: t2OverviewBefore.status, count: (t2OverviewBefore.json && t2OverviewBefore.json.data || []).length
    })

  // ---------- Student1 mixed exam: start, pre-submit guard, save, submit ----------
  const startS1 = await api('POST', '/api/student/exams/' + seed.examMix + '/start', { token: s1.token })
  const s1Record = startS1.json && startS1.json.data && startS1.json.data.recordId
  check('学生1开始混合考试成功', startS1.status === 200 && startS1.json.code === 0 && !!s1Record && startS1.json.data.questions.length === 6, {
    httpStatus: startS1.status, recordId: s1Record, questionCount: startS1.json && startS1.json.data && startS1.json.data.questions && startS1.json.data.questions.length
  })
  const gradeBeforeSubmit = await api('PUT', '/api/exams/' + seed.examMix + '/records/' + s1Record + '/answers/' + seed.qById.short.id + '/grade', {
    token: t1.token, body: { score: 5 }
  })
  check('记录尚未交卷时教师评分被拒绝（409）', gradeBeforeSubmit.status === 409, {
    httpStatus: gradeBeforeSubmit.status, message: gradeBeforeSubmit.json && gradeBeforeSubmit.json.message
  })

  const upload1 = await uploadFile(s1.token, 'IMAGE', 'a2pre2-s1.png', 'image/png', pngBytes('s1'))
  const keyMedia1 = upload1.json && upload1.json.data && upload1.json.data.fileKey
  check('学生1上传 MEDIA 图片附件成功（TEMP）', upload1.status === 200 && !!keyMedia1 && upload1.json.data.status === 'TEMP', {
    httpStatus: upload1.status, status: upload1.json && upload1.json.data && upload1.json.data.status
  })
  const save1 = await api('PUT', '/api/student/exam-records/' + s1Record + '/answers', {
    token: s1.token,
    body: {
      answers: [
        { questionId: seed.qById.single.id, answer: 'A' },
        { questionId: seed.qById.multiple.id, answer: 'A,C' },
        { questionId: seed.qById.fill.id, answerJson: { blanks: [{ no: 1, value: 'Tomcat' }, { no: 2, value: '8080' }] } },
        { questionId: seed.qById.short.id, answerText: '教师逐题评分，全部人工题完成后发布成绩，学生在发布后查看。' },
        { questionId: seed.qById.media.id, answerText: '学生1的图片附件说明', attachmentKeys: [keyMedia1] },
        { questionId: seed.qById.code.id, answerJson: { language: 'JAVA' }, answerText: 'public class Solution { public int add(int a, int b) { return a + b; } }' }
      ]
    }
  })
  check('学生1保存六题型答案与 MEDIA 附件绑定成功', save1.status === 200 && save1.json.code === 0 && save1.json.data.answeredCount === 6, {
    httpStatus: save1.status, answeredCount: save1.json && save1.json.data && save1.json.data.answeredCount
  })
  const submit1 = await api('POST', '/api/student/exam-records/' + s1Record + '/submit', { token: s1.token })
  check('学生1交卷成功：自动题评分，人工题 PENDING_MANUAL/NOT_READY',
    submit1.status === 200 && submit1.json.code === 0 && submit1.json.data.status === 'SUBMITTED' &&
    submit1.json.data.gradingStatus === 'PENDING_MANUAL' && submit1.json.data.releaseStatus === 'NOT_READY', {
      httpStatus: submit1.status,
      status: submit1.json && submit1.json.data && submit1.json.data.status,
      gradingStatus: submit1.json && submit1.json.data && submit1.json.data.gradingStatus,
      releaseStatus: submit1.json && submit1.json.data && submit1.json.data.releaseStatus
    })
  artifacts.records = { s1: s1Record }
  const autoScoresBefore = mysqlQuery('SELECT CONCAT_WS("|",question_id,grading_status,IFNULL(score,"NULL")) FROM answer_record WHERE exam_record_id=' + s1Record + ' AND question_id IN (' + [seed.qById.single.id, seed.qById.multiple.id, seed.qById.fill.id].join(',') + ') ORDER BY question_id')
  artifacts.autoScoresBefore = autoScoresBefore
  check('交卷后自动题型已评分且人工题未判 0 分绕过阅卷',
    autoScoresBefore.split('\n').length === 3 && autoScoresBefore.indexOf('AUTO_GRADED|10.00') >= 0 &&
    mysqlQuery('SELECT grading_status FROM answer_record WHERE exam_record_id=' + s1Record + ' AND question_id=' + seed.qById.short.id) === 'PENDING_MANUAL', {
      autoScores: autoScoresBefore
    })

  // Snapshot immunity: change current question bank content after submission; detail must still show snapshot.
  mysqlRun('UPDATE question SET content=' + hexText('A2-PRE-2 已变更的题库内容（不应覆盖历史快照）') + ' WHERE id=' + seed.qById.short.id + ';')
  const s1DetailBefore = await api('GET', '/api/exams/' + seed.examMix + '/records/' + s1Record, { token: t1.token })
  const sd = s1DetailBefore.json && s1DetailBefore.json.data
  const shortBefore = sd && sd.questions && sd.questions.find((q) => q.questionId === seed.qById.short.id)
  const mediaBefore = sd && sd.questions && sd.questions.find((q) => q.questionId === seed.qById.media.id)
  check('教师阅卷详情使用 PaperSnapshot 历史题目，不回读当前题库最新内容',
    s1DetailBefore.status === 200 && shortBefore && shortBefore.content.indexOf('请简述教师人工阅卷后成绩发布的基本流程') >= 0 &&
    shortBefore.correctAnswer.indexOf('SECRET_SHORT_REF_A2PRE2') >= 0 &&
    shortBefore.answerConfig && shortBefore.answerConfig.rubric.indexOf('SECRET_SHORT_RUBRIC_A2PRE2') >= 0 &&
    shortBefore.score === null && shortBefore.gradingStatus === 'PENDING_MANUAL' &&
    mediaBefore && mediaBefore.attachments.length === 1 && mediaBefore.attachments[0].fileKey === keyMedia1, {
      httpStatus: s1DetailBefore.status,
      shortContent: shortBefore && shortBefore.content,
      shortScore: shortBefore && shortBefore.score,
      mediaAttachments: mediaBefore && mediaBefore.attachments
    })
  check('教师阅卷详情汇总人工题/待阅卷数正确（30 客观 + 3 待阅卷）',
    sd && Number(sd.objectiveScore) === 30 && Number(sd.subjectiveScore) === 0 && Number(sd.totalScore) === 30 &&
    sd.pendingManualCount === 3 && sd.manualQuestionCount === 3 && Number(sd.manualTotalScore) === 50 &&
    sd.gradingStatus === 'PENDING_MANUAL' && sd.releaseStatus === 'NOT_READY', {
      objectiveScore: sd && sd.objectiveScore, subjectiveScore: sd && sd.subjectiveScore, totalScore: sd && sd.totalScore,
      pendingManualCount: sd && sd.pendingManualCount, manualQuestionCount: sd && sd.manualQuestionCount,
      gradingStatus: sd && sd.gradingStatus, releaseStatus: sd && sd.releaseStatus
    })
  check('教师阅卷详情不返回学生密码/Token 字段',
    !/password|token|authorization/i.test(s1DetailBefore.text), { responseLength: s1DetailBefore.text.length })

  // ---------- Isolation before grading / release ----------
  const s1ResultPending = await api('GET', '/api/student/exam-records/' + s1Record + '/result', { token: s1.token })
  const pr = s1ResultPending.json && s1ResultPending.json.data
  check('未阅卷未发布：result 返回 200 但所有分数字段为 null',
    s1ResultPending.status === 200 && pr && pr.releaseStatus === 'NOT_READY' && pr.gradingStatus === 'PENDING_MANUAL' &&
    pr.totalScore === null && pr.objectiveScore === null && pr.subjectiveScore === null &&
    pr.correctCount === null && pr.wrongCount === null && pr.unansweredCount === null, {
      httpStatus: s1ResultPending.status, gradingStatus: pr && pr.gradingStatus, releaseStatus: pr && pr.releaseStatus,
      totalScore: pr && pr.totalScore, objectiveScore: pr && pr.objectiveScore, subjectiveScore: pr && pr.subjectiveScore
    })
  const s1ReviewPending = await api('GET', '/api/student/exam-records/' + s1Record + '/review', { token: s1.token })
  check('未发布：review 返回 409', s1ReviewPending.status === 409, { httpStatus: s1ReviewPending.status })
  const s1HistoryPending = await api('GET', '/api/student/history?page=1&size=50', { token: s1.token })
  const histPending = (s1HistoryPending.json && s1HistoryPending.json.data && s1HistoryPending.json.data.records || []).find((r) => r.recordId === s1Record)
  check('未发布：history 中该记录总分为 null 且不泄漏参考答案/评语',
    s1HistoryPending.status === 200 && histPending && histPending.totalScore === null && histPending.releaseStatus === 'NOT_READY' &&
    !/SECRET_|graderComment|referenceAnswer|rubric/i.test(s1HistoryPending.text), {
      httpStatus: s1HistoryPending.status, totalScore: histPending && histPending.totalScore, releaseStatus: histPending && histPending.releaseStatus
    })
  check('未发布：result/history 原始响应不包含标准答案、评分规则或评语字段',
    !/SECRET_|referenceAnswer|rubric|graderComment/i.test(s1ResultPending.text) && !/SECRET_|referenceAnswer|rubric|graderComment/i.test(s1HistoryPending.text), {})
  const s2ReadS1 = await api('GET', '/api/student/exam-records/' + s1Record + '/result', { token: s2.token })
  const s2ReadS1Review = await api('GET', '/api/student/exam-records/' + s1Record + '/review', { token: s2.token })
  check('其他学生访问该记录 result/review 均返回 404', s2ReadS1.status === 404 && s2ReadS1Review.status === 404, {
    result: s2ReadS1.status, review: s2ReadS1Review.status
  })

  // ---------- Grading overview / record list filters ----------
  const overview = await api('GET', '/api/grading/exams', { token: t1.token })
  const ov = (overview.json && overview.json.data || []).find((e) => e.examId === seed.examMix)
  check('阅卷概览真实统计包含本场考试且不包含纯客观考试',
    overview.status === 200 && ov && ov.manualQuestionCount === 3 && Number(ov.manualTotalScore) === 50 &&
    ov.submittedCount === 1 && ov.pendingManualCount === 1 && ov.publishedCount === 0 &&
    !(overview.json.data || []).some((e) => e.examId === seed.examPure), {
      httpStatus: overview.status, summary: ov
    })
  const listPending = await api('GET', '/api/exams/' + seed.examMix + '/records?page=1&size=20&gradingStatus=PENDING_MANUAL&releaseStatus=NOT_READY', { token: t1.token })
  const listKeyword = await api('GET', '/api/exams/' + seed.examMix + '/records?page=1&size=20&keyword=' + encodeURIComponent(s1.user.username), { token: t1.token })
  check('记录列表支持阅卷状态/发布状态筛选、学生账号关键字筛选与分页',
    listPending.status === 200 && listPending.json.data.records.length === 1 && listPending.json.data.records[0].recordId === s1Record &&
    listKeyword.status === 200 && listKeyword.json.data.records.some((r) => r.recordId === s1Record) &&
    listPending.json.data.records[0].gradingStatus === 'PENDING_MANUAL' && listPending.json.data.records[0].releaseStatus === 'NOT_READY', {
      pendingTotal: listPending.json && listPending.json.data && listPending.json.data.total,
      keywordTotal: listKeyword.json && listKeyword.json.data && listKeyword.json.data.total
    })
  check('记录列表不返回密码/Token 字段', !/password|token|authorization/i.test(listPending.text) && !/password|token|authorization/i.test(listKeyword.text), {})
  const listBadStatus = await api('GET', '/api/exams/' + seed.examMix + '/records?gradingStatus=HACKED', { token: t1.token })
  check('记录列表非法阅卷状态筛选返回 400', listBadStatus.status === 400, {
    httpStatus: listBadStatus.status, message: listBadStatus.json && listBadStatus.json.message
  })

  // ---------- Cross-teacher access: all 404 ----------
  const t2List = await api('GET', '/api/exams/' + seed.examMix + '/records', { token: t2.token })
  const t2Detail = await api('GET', '/api/exams/' + seed.examMix + '/records/' + s1Record, { token: t2.token })
  const t2Grade = await api('PUT', '/api/exams/' + seed.examMix + '/records/' + s1Record + '/answers/' + seed.qById.short.id + '/grade', { token: t2.token, body: { score: 5 } })
  const t2Release = await api('POST', '/api/exams/' + seed.examMix + '/records/' + s1Record + '/release', { token: t2.token })
  const t2Batch = await api('POST', '/api/exams/' + seed.examMix + '/release-results', { token: t2.token })
  check('其他教师访问列表/详情/评分/单份发布/批量发布均统一返回 404',
    t2List.status === 404 && t2Detail.status === 404 && t2Grade.status === 404 && t2Release.status === 404 && t2Batch.status === 404, {
      list: t2List.status, detail: t2Detail.status, grade: t2Grade.status, release: t2Release.status, batch: t2Batch.status
    })
  const t1WrongRecord = await api('GET', '/api/exams/' + seed.examMix + '/records/99999999', { token: t1.token })
  check('教师访问不存在的记录返回 404', t1WrongRecord.status === 404, { httpStatus: t1WrongRecord.status })

  // ---------- Grade validation on s1 ----------
  const gradeUrl = '/api/exams/' + seed.examMix + '/records/' + s1Record + '/answers/'
  const invalidCases = [
    ['缺少 score', seed.qById.short.id, { comment: '缺少分数' }, 400],
    ['score 为 null', seed.qById.short.id, { score: null }, 400],
    ['负分', seed.qById.short.id, { score: -0.01 }, 400],
    ['超过题目满分', seed.qById.short.id, { score: 15.01 }, 400],
    ['超过两位小数', seed.qById.short.id, { score: 12.345 }, 400],
    ['自动题型调用人工评分', seed.qById.single.id, { score: 5 }, 400],
    ['评语包含 script 标签', seed.qById.short.id, { score: 5, comment: '<script>alert(1)</script>' }, 400],
    ['评语超长（1001 字符）', seed.qById.short.id, { score: 5, comment: '好'.repeat(1001) }, 400],
    ['未知字段拒绝', seed.qById.short.id, { score: 5, finalScore: 100 }, 400]
  ]
  let invalidPassed = 0
  const invalidDetails = []
  for (const [label, qid, body, expected] of invalidCases) {
    const res = await api('PUT', gradeUrl + qid + '/grade', { token: t1.token, body })
    invalidDetails.push({ label, httpStatus: res.status, message: res.json && res.json.message })
    if (res.status === expected && res.json && res.json.code !== 0) invalidPassed++
  }
  check('评分参数校验全部生效（空分数/负分/越界/精度/自动题/HTML 评语/超长评语/未知字段）',
    invalidPassed === invalidCases.length, { passed: invalidPassed, total: invalidCases.length, cases: invalidDetails })
  const wrongQ = await api('PUT', gradeUrl + '99999999/grade', { token: t1.token, body: { score: 5 } })
  const wrongR = await api('PUT', '/api/exams/' + seed.examMix + '/records/99999999/answers/' + seed.qById.short.id + '/grade', { token: t1.token, body: { score: 5 } })
  check('错误题目 ID / 错误记录 ID 评分返回 404', wrongQ.status === 404 && wrongR.status === 404, {
    wrongQuestion: wrongQ.status, wrongRecord: wrongR.status
  })

  // ---------- Teacher1 grades s1: initial, idempotent, modify, complete, release ----------
  const gShort1 = await api('PUT', gradeUrl + seed.qById.short.id + '/grade', { token: t1.token, body: { score: 12.5, comment: '要点完整，示例清晰。' } })
  const gs1 = gShort1.json && gShort1.json.data
  const gs1Short = gs1 && gs1.questions.find((q) => q.questionId === seed.qById.short.id)
  check('教师首次评分 SHORT 12.50 成功：记录转 GRADING/NOT_READY，分数与评语落库',
    gShort1.status === 200 && gs1.gradingStatus === 'GRADING' && gs1.releaseStatus === 'NOT_READY' &&
    Number(gs1.subjectiveScore) === 12.5 && Number(gs1.totalScore) === 42.5 && gs1.pendingManualCount === 2 &&
    gs1Short.gradingStatus === 'GRADED_MANUAL' && Number(gs1Short.score) === 12.5 && gs1Short.graderComment === '要点完整，示例清晰。' &&
    gs1Short.gradedBy === teacher1Id, {
      gradingStatus: gs1 && gs1.gradingStatus, releaseStatus: gs1 && gs1.releaseStatus,
      subjectiveScore: gs1 && gs1.subjectiveScore, totalScore: gs1 && gs1.totalScore,
      questionScore: gs1Short && gs1Short.score, gradedStatus: gs1Short && gs1Short.gradingStatus
    })
  const gradedAtFirst = mysqlQuery('SELECT DATE_FORMAT(graded_at,"%Y-%m-%d %H:%i:%s") FROM answer_record WHERE exam_record_id=' + s1Record + ' AND question_id=' + seed.qById.short.id)
  const gShortDup = await api('PUT', gradeUrl + seed.qById.short.id + '/grade', { token: t1.token, body: { score: 12.5, comment: '要点完整，示例清晰。' } })
  const auditDup = mysqlQuery('SELECT COUNT(*) FROM grading_audit WHERE exam_record_id=' + s1Record + ' AND question_id=' + seed.qById.short.id)
  const gradedAtDup = mysqlQuery('SELECT DATE_FORMAT(graded_at,"%Y-%m-%d %H:%i:%s") FROM answer_record WHERE exam_record_id=' + s1Record + ' AND question_id=' + seed.qById.short.id)
  check('重复提交相同评分/评语幂等（200，不新增审计，不改变评分时间）',
    gShortDup.status === 200 && auditDup === '1' && gradedAtFirst === gradedAtDup, {
      httpStatus: gShortDup.status, auditCount: auditDup, gradedAtSame: gradedAtFirst === gradedAtDup
    })
  const gShortMod = await api('PUT', gradeUrl + seed.qById.short.id + '/grade', { token: t1.token, body: { score: 11.5, comment: '调整：论述部分略弱。' } })
  const auditMod = mysqlQuery('SELECT CONCAT_WS("|",IFNULL(old_score,"NULL"),new_score,comment_changed,operator_id) FROM grading_audit WHERE exam_record_id=' + s1Record + ' AND question_id=' + seed.qById.short.id + ' ORDER BY id')
  check('未发布前修改评分成功：总分重算为 41.50，审计保留原 12.50→新 11.50 及操作者',
    gShortMod.status === 200 && gShortMod.json.data.gradingStatus === 'GRADING' &&
    Number(gShortMod.json.data.totalScore) === 41.5 && Number(gShortMod.json.data.subjectiveScore) === 11.5 &&
    auditMod.split('\n').length === 2 && auditMod.indexOf('NULL|12.50|1|' + teacher1Id) >= 0 && auditMod.indexOf('12.50|11.50|1|' + teacher1Id) >= 0, {
      httpStatus: gShortMod.status, totalScore: gShortMod.json && gShortMod.json.data && gShortMod.json.data.totalScore,
      audit: auditMod
    })
  const releaseTooEarly = await api('POST', '/api/exams/' + seed.examMix + '/records/' + s1Record + '/release', { token: t1.token })
  check('人工题未全部评分时发布被拒绝（409）', releaseTooEarly.status === 409, {
    httpStatus: releaseTooEarly.status, message: releaseTooEarly.json && releaseTooEarly.json.message
  })
  const gMedia1 = await api('PUT', gradeUrl + seed.qById.media.id + '/grade', { token: t1.token, body: { score: 13.25, comment: '附件清晰，说明到位。' } })
  check('MEDIA 评分 13.25 成功：仍 GRADING/NOT_READY，总分 54.75',
    gMedia1.status === 200 && gMedia1.json.data.gradingStatus === 'GRADING' &&
    Number(gMedia1.json.data.subjectiveScore) === 24.75 && Number(gMedia1.json.data.totalScore) === 54.75 &&
    gMedia1.json.data.pendingManualCount === 1, {
      gradingStatus: gMedia1.json && gMedia1.json.data && gMedia1.json.data.gradingStatus,
      subjectiveScore: gMedia1.json && gMedia1.json.data && gMedia1.json.data.subjectiveScore,
      totalScore: gMedia1.json && gMedia1.json.data && gMedia1.json.data.totalScore
    })
  const gCode1 = await api('PUT', gradeUrl + seed.qById.code.id + '/grade', { token: t1.token, body: { score: 18.75, comment: '代码结构清晰，边界处理正确。' } })
  check('CODE 评分 18.75 成功：全部人工题完成转 COMPLETED/READY，总成绩 73.50',
    gCode1.status === 200 && gCode1.json.data.gradingStatus === 'COMPLETED' && gCode1.json.data.releaseStatus === 'READY' &&
    gCode1.json.data.pendingManualCount === 0 && Number(gCode1.json.data.objectiveScore) === 30 &&
    Number(gCode1.json.data.subjectiveScore) === 43.5 && Number(gCode1.json.data.totalScore) === 73.5, {
      gradingStatus: gCode1.json && gCode1.json.data && gCode1.json.data.gradingStatus,
      releaseStatus: gCode1.json && gCode1.json.data && gCode1.json.data.releaseStatus,
      subjectiveScore: gCode1.json && gCode1.json.data && gCode1.json.data.subjectiveScore,
      totalScore: gCode1.json && gCode1.json.data && gCode1.json.data.totalScore
    })

  // Ready but not released: student still masked
  const s1ResultReady = await api('GET', '/api/student/exam-records/' + s1Record + '/result', { token: s1.token })
  const rr = s1ResultReady.json && s1ResultReady.json.data
  const s1ReviewReady = await api('GET', '/api/student/exam-records/' + s1Record + '/review', { token: s1.token })
  check('阅卷完成但未发布：学生 result 仍全部分数为 null，review 仍 409',
    s1ResultReady.status === 200 && rr && rr.gradingStatus === 'COMPLETED' && rr.releaseStatus === 'READY' &&
    rr.totalScore === null && rr.objectiveScore === null && rr.subjectiveScore === null &&
    s1ReviewReady.status === 409 && !/SECRET_|graderComment|referenceAnswer|rubric/i.test(s1ResultReady.text), {
      gradingStatus: rr && rr.gradingStatus, releaseStatus: rr && rr.releaseStatus,
      totalScore: rr && rr.totalScore, reviewStatus: s1ReviewReady.status
    })

  const release1 = await api('POST', '/api/exams/' + seed.examMix + '/records/' + s1Record + '/release', { token: t1.token })
  const rel1 = release1.json && release1.json.data
  check('教师单份发布成绩成功：release_status=PUBLISHED，releasedBy/时间写入',
    release1.status === 200 && rel1.releaseStatus === 'PUBLISHED' && rel1.gradingStatus === 'COMPLETED' &&
    rel1.releasedBy === teacher1Id && !!rel1.releasedAt && Number(rel1.totalScore) === 73.5, {
      httpStatus: release1.status, releaseStatus: rel1 && rel1.releaseStatus, releasedBy: rel1 && rel1.releasedBy,
      releasedAt: rel1 && rel1.releasedAt, totalScore: rel1 && rel1.totalScore
    })
  const release1Again = await api('POST', '/api/exams/' + seed.examMix + '/records/' + s1Record + '/release', { token: t1.token })
  check('重复发布幂等（200，releasedAt 不变）',
    release1Again.status === 200 && release1Again.json.data.releaseStatus === 'PUBLISHED' &&
    release1Again.json.data.releasedAt === rel1.releasedAt, {
      httpStatus: release1Again.status, releasedAtSame: release1Again.json && release1Again.json.data && release1Again.json.data.releasedAt === rel1.releasedAt
    })
  const gradeAfterPublish = await api('PUT', gradeUrl + seed.qById.short.id + '/grade', { token: t1.token, body: { score: 15, comment: '发布后试图改分' } })
  check('发布后普通评分接口禁止修改（409），分数保持不变',
    gradeAfterPublish.status === 409 && mysqlQuery('SELECT CONCAT_WS("|",total_score,grading_status,release_status) FROM exam_record WHERE id=' + s1Record) === '73.50|COMPLETED|PUBLISHED', {
      httpStatus: gradeAfterPublish.status, message: gradeAfterPublish.json && gradeAfterPublish.json.message
    })

  // Student1 sees published result/review/history
  const s1ResultPub = await api('GET', '/api/student/exam-records/' + s1Record + '/result', { token: s1.token })
  const rp1 = s1ResultPub.json && s1ResultPub.json.data
  check('发布后学生1 result 可见最终成绩 73.50（客观 30 + 主观 43.50）',
    s1ResultPub.status === 200 && rp1.releaseStatus === 'PUBLISHED' && rp1.gradingStatus === 'COMPLETED' &&
    Number(rp1.totalScore) === 73.5 && Number(rp1.objectiveScore) === 30 && Number(rp1.subjectiveScore) === 43.5 &&
    rp1.hasManualQuestions === true, {
      httpStatus: s1ResultPub.status, totalScore: rp1 && rp1.totalScore, objectiveScore: rp1 && rp1.objectiveScore,
      subjectiveScore: rp1 && rp1.subjectiveScore, releaseStatus: rp1 && rp1.releaseStatus
    })
  const s1ReviewPub = await api('GET', '/api/student/exam-records/' + s1Record + '/review', { token: s1.token })
  const rv1 = s1ReviewPub.json && s1ReviewPub.json.data
  const rv1Short = rv1 && rv1.questions && rv1.questions.find((q) => q.questionId === seed.qById.short.id)
  const rv1Media = rv1 && rv1.questions && rv1.questions.find((q) => q.questionId === seed.qById.media.id)
  check('发布后学生1 review 可见分数、标准答案、评语与解析',
    s1ReviewPub.status === 200 && Number(rv1.earnedScore) === 73.5 && Number(rv1.totalScore) === 80 &&
    rv1Short && Number(rv1Short.earnedScore) === 11.5 && rv1Short.graderComment === '调整：论述部分略弱。' &&
    rv1Short.correctAnswer.indexOf('SECRET_SHORT_REF_A2PRE2') >= 0 &&
    rv1Media && Number(rv1Media.earnedScore) === 13.25 && rv1Media.attachments && rv1Media.attachments.length === 1 &&
    rv1.questions.every((q) => q.isCorrect !== undefined && q.earnedScore !== undefined), {
      httpStatus: s1ReviewPub.status, earnedScore: rv1 && rv1.earnedScore, totalScore: rv1 && rv1.totalScore,
      shortEarned: rv1Short && rv1Short.earnedScore, shortComment: rv1Short && rv1Short.graderComment
    })
  const sumEarned1 = rv1 && rv1.questions && rv1.questions.reduce((acc, q) => acc + Number(q.earnedScore), 0)
  check('学生1 review 各题得分之和等于最终成绩（73.50）', Math.abs(sumEarned1 - 73.5) < 0.001, { sumEarned: sumEarned1 })
  const s1HistoryPub = await api('GET', '/api/student/history?page=1&size=50', { token: s1.token })
  const hist1 = (s1HistoryPub.json && s1HistoryPub.json.data && s1HistoryPub.json.data.records || []).find((r) => r.recordId === s1Record)
  check('发布后学生1 history 显示最终成绩 73.50', hist1 && hist1.releaseStatus === 'PUBLISHED' && Number(hist1.totalScore) === 73.5, {
    totalScore: hist1 && hist1.totalScore, releaseStatus: hist1 && hist1.releaseStatus
  })
  const s2ReadS1After = await api('GET', '/api/student/exam-records/' + s1Record + '/review', { token: s2.token })
  check('成绩发布后其他学生仍不能查看该记录 review（404）', s2ReadS1After.status === 404, { httpStatus: s2ReadS1After.status })

  // ---------- Attachment authorization ----------
  const attachKey1 = '/api/grading/attachments/' + encodeURIComponent(keyMedia1)
  const ownDl = await download(attachKey1, t1.token)
  check('本教师查看本考试 MEDIA 附件允许（200，安全响应头与字节一致）',
    ownDl.status === 200 && ownDl.bytes.length === pngBytes('s1').length && ownDl.bytes.equals(pngBytes('s1')) &&
    (ownDl.headers.get('x-content-type-options') || '').toLowerCase() === 'nosniff' &&
    (ownDl.headers.get('content-disposition') || '').toLowerCase().indexOf('attachment') >= 0 &&
    (ownDl.headers.get('content-type') || '').toLowerCase().indexOf('image/png') >= 0, {
      httpStatus: ownDl.status, bytes: ownDl.bytes.length,
      contentType: ownDl.headers.get('content-type'),
      disposition: ownDl.headers.get('content-disposition'),
      nosniff: ownDl.headers.get('x-content-type-options')
    })
  const t2Dl = await download(attachKey1, t2.token)
  const s1DlViaReview = await download(attachKey1, s1.token)
  const s2DlViaReview = await download(attachKey1, s2.token)
  const anonDl = await download(attachKey1)
  check('其他教师查看阅卷附件 404；学生访问阅卷附件 403；未登录 401',
    t2Dl.status === 404 && s1DlViaReview.status === 403 && s2DlViaReview.status === 403 && anonDl.status === 401, {
      otherTeacher: t2Dl.status, student1: s1DlViaReview.status, student2: s2DlViaReview.status, anonymous: anonDl.status
    })
  const s2GenericOwn = await download('/api/files/' + encodeURIComponent(keyMedia1), s2.token)
  const s1GenericOwn = await download('/api/files/' + encodeURIComponent(keyMedia1), s1.token)
  check('通用文件接口保持上传者本人策略：附件所属学生本人 200，其他学生 404',
    s1GenericOwn.status === 200 && s1GenericOwn.bytes.equals(pngBytes('s1')) && s2GenericOwn.status === 404, {
      ownerGeneric: s1GenericOwn.status, otherGeneric: s2GenericOwn.status
    })
  const tempUpload = await uploadFile(s2.token, 'IMAGE', 'a2pre2-temp.png', 'image/png', pngBytes('temp'))
  const tempKey = tempUpload.json && tempUpload.json.data && tempUpload.json.data.fileKey
  const tempDl = await download('/api/grading/attachments/' + encodeURIComponent(tempKey), t1.token)
  check('未绑定答案的 TEMP 附件教师阅卷接口返回 404', tempUpload.status === 200 && tempDl.status === 404, {
    uploadStatus: tempUpload.status, reviewStatus: tempDl.status
  })
  const delUpload = await uploadFile(s2.token, 'IMAGE', 'a2pre2-delete.png', 'image/png', pngBytes('delete'))
  const delKey = delUpload.json && delUpload.json.data && delUpload.json.data.fileKey
  const delResp = await api('DELETE', '/api/files/' + encodeURIComponent(delKey), { token: s2.token })
  const delDl = await download('/api/grading/attachments/' + encodeURIComponent(delKey), t1.token)
  check('已删除附件教师阅卷接口返回 404', delResp.status === 200 && delDl.status === 404, {
    deleteStatus: delResp.status, reviewStatus: delDl.status
  })
  const badKeyDl = await download('/api/grading/attachments/' + encodeURIComponent('../escape'), t1.token)
  check('非法 fileKey 访问阅卷附件返回受控 400/404', badKeyDl.status === 400 || badKeyDl.status === 404, {
    httpStatus: badKeyDl.status
  })

  // ---------- Student2: blank/zero manual answers + attachment; concurrent release ----------
  const startS2 = await api('POST', '/api/student/exams/' + seed.examMix + '/start', { token: s2.token })
  const s2Record = startS2.json && startS2.json.data && startS2.json.data.recordId
  artifacts.records.s2 = s2Record
  const upload2 = await uploadFile(s2.token, 'IMAGE', 'a2pre2-s2.png', 'image/png', pngBytes('s2'))
  const keyMedia2 = upload2.json && upload2.json.data && upload2.json.data.fileKey
  const save2 = await api('PUT', '/api/student/exam-records/' + s2Record + '/answers', {
    token: s2.token,
    body: {
      answers: [
        { questionId: seed.qById.single.id, answer: 'A' },
        { questionId: seed.qById.multiple.id, answer: 'A,B' },
        { questionId: seed.qById.fill.id, answerJson: { blanks: [{ no: 1, value: 'Tomcat' }, { no: 2, value: '' }] } },
        { questionId: seed.qById.short.id, answerText: '' },
        { questionId: seed.qById.media.id, answerText: '学生2附件说明', attachmentKeys: [keyMedia2] },
        { questionId: seed.qById.code.id, answerJson: { language: 'JAVA' }, answerText: '' }
      ]
    }
  })
  const submit2 = await api('POST', '/api/student/exam-records/' + s2Record + '/submit', { token: s2.token })
  check('学生2提交含空白人工题答卷：整体 PENDING_MANUAL/NOT_READY，空白题不自动 0 分绕过',
    startS2.status === 200 && save2.status === 200 && submit2.status === 200 &&
    submit2.json.data.gradingStatus === 'PENDING_MANUAL' && submit2.json.data.releaseStatus === 'NOT_READY' &&
    mysqlQuery('SELECT COUNT(*) FROM answer_record WHERE exam_record_id=' + s2Record + ' AND grading_status="PENDING_MANUAL"') === '3', {
      httpStatus: submit2.status, gradingStatus: submit2.json && submit2.json.data && submit2.json.data.gradingStatus,
      releaseStatus: submit2.json && submit2.json.data && submit2.json.data.releaseStatus
    })
  const s2AttachByT1 = await download('/api/grading/attachments/' + encodeURIComponent(keyMedia2), t1.token)
  const s2AttachByT2 = await download('/api/grading/attachments/' + encodeURIComponent(keyMedia2), t2.token)
  check('人工阅卷中：本教师可查看学生2附件（200），其他教师仍 404',
    s2AttachByT1.status === 200 && s2AttachByT1.bytes.equals(pngBytes('s2')) && s2AttachByT2.status === 404, {
      teacher1: s2AttachByT1.status, teacher2: s2AttachByT2.status
    })

  const gradeUrl2 = '/api/exams/' + seed.examMix + '/records/' + s2Record + '/answers/'
  const g2Short = await api('PUT', gradeUrl2 + seed.qById.short.id + '/grade', { token: t1.token, body: { score: 0, comment: '' } })
  const audit2Short = mysqlQuery('SELECT CONCAT_WS("|",IFNULL(old_score,"NULL"),new_score,comment_changed,IFNULL(comment_summary,"NULL")) FROM grading_audit WHERE exam_record_id=' + s2Record + ' AND question_id=' + seed.qById.short.id)
  check('空白简答题可评 0 分且评语为空，审计记录旧分 NULL→新分 0.00',
    g2Short.status === 200 && g2Short.json.data.gradingStatus === 'GRADING' && Number(g2Short.json.data.subjectiveScore) === 0 &&
    audit2Short === 'NULL|0.00|0|NULL', {
      httpStatus: g2Short.status, gradingStatus: g2Short.json && g2Short.json.data && g2Short.json.data.gradingStatus,
      audit: audit2Short
    })
  const g2Media = await api('PUT', gradeUrl2 + seed.qById.media.id + '/grade', { token: t1.token, body: { score: 2.5, comment: '附件已查看，完成度一般。' } })
  const g2Code = await api('PUT', gradeUrl2 + seed.qById.code.id + '/grade', { token: t1.token, body: { score: 0, comment: '未作答' } })
  check('学生2全部人工题评分完成：COMPLETED/READY，客观 10 + 主观 2.50 = 12.50',
    g2Media.status === 200 && g2Code.status === 200 && g2Code.json.data.gradingStatus === 'COMPLETED' &&
    g2Code.json.data.releaseStatus === 'READY' && Number(g2Code.json.data.objectiveScore) === 10 &&
    Number(g2Code.json.data.subjectiveScore) === 2.5 && Number(g2Code.json.data.totalScore) === 12.5, {
      gradingStatus: g2Code.json && g2Code.json.data && g2Code.json.data.gradingStatus,
      releaseStatus: g2Code.json && g2Code.json.data && g2Code.json.data.releaseStatus,
      objectiveScore: g2Code.json && g2Code.json.data && g2Code.json.data.objectiveScore,
      subjectiveScore: g2Code.json && g2Code.json.data && g2Code.json.data.subjectiveScore,
      totalScore: g2Code.json && g2Code.json.data && g2Code.json.data.totalScore
    })
  const s2ResultReady = await api('GET', '/api/student/exam-records/' + s2Record + '/result', { token: s2.token })
  const s2ReviewReady = await api('GET', '/api/student/exam-records/' + s2Record + '/review', { token: s2.token })
  check('学生2记录 READY 但未发布：result 分数 null，review 409',
    s2ResultReady.status === 200 && s2ResultReady.json.data.releaseStatus === 'READY' &&
    s2ResultReady.json.data.totalScore === null && s2ResultReady.json.data.objectiveScore === null &&
    s2ReviewReady.status === 409 && !/SECRET_|graderComment|referenceAnswer|rubric/i.test(s2ResultReady.text), {
      releaseStatus: s2ResultReady.json && s2ResultReady.json.data && s2ResultReady.json.data.releaseStatus,
      totalScore: s2ResultReady.json && s2ResultReady.json.data && s2ResultReady.json.data.totalScore,
      reviewStatus: s2ReviewReady.status
    })

  const [concReleaseA, concReleaseB] = await Promise.all([
    api('POST', '/api/exams/' + seed.examMix + '/records/' + s2Record + '/release', { token: t1.token }),
    api('POST', '/api/exams/' + seed.examMix + '/records/' + s2Record + '/release', { token: t1.token })
  ])
  const s2ReleasedAt = mysqlQuery('SELECT DATE_FORMAT(released_at,"%Y-%m-%d %H:%i:%s") FROM exam_record WHERE id=' + s2Record)
  check('并发发布同一记录：两个请求均 200 且最终只发布一次、releasedAt 一致',
    concReleaseA.status === 200 && concReleaseB.status === 200 &&
    concReleaseA.json.data.releaseStatus === 'PUBLISHED' && concReleaseB.json.data.releaseStatus === 'PUBLISHED' &&
    concReleaseA.json.data.releasedAt === concReleaseB.json.data.releasedAt && s2ReleasedAt !== 'NULL', {
      statusA: concReleaseA.status, statusB: concReleaseB.status,
      releasedAtSame: concReleaseA.json && concReleaseB.json && concReleaseA.json.data.releasedAt === concReleaseB.json.data.releasedAt
    })
  const s2ResultPub = await api('GET', '/api/student/exam-records/' + s2Record + '/result', { token: s2.token })
  const s2ReviewPub = await api('GET', '/api/student/exam-records/' + s2Record + '/review', { token: s2.token })
  const rv2 = s2ReviewPub.json && s2ReviewPub.json.data
  const rv2Short = rv2.questions.find((q) => q.questionId === seed.qById.short.id)
  const rv2Media = rv2.questions.find((q) => q.questionId === seed.qById.media.id)
  check('发布后学生2 result 12.50 可见，review 含 0 分评语空/附件 2.50 评语，各题得分之和一致',
    s2ResultPub.status === 200 && Number(s2ResultPub.json.data.totalScore) === 12.5 &&
    s2ReviewPub.status === 200 && Number(rv2.earnedScore) === 12.5 &&
    rv2Short && Number(rv2Short.earnedScore) === 0 && (rv2Short.graderComment === null || rv2Short.graderComment === '') &&
    rv2Media && Number(rv2Media.earnedScore) === 2.5 && rv2Media.graderComment === '附件已查看，完成度一般。' &&
    Math.abs(rv2.questions.reduce((acc, q) => acc + Number(q.earnedScore), 0) - 12.5) < 0.001, {
      resultTotal: s2ResultPub.json && s2ResultPub.json.data && s2ResultPub.json.data.totalScore,
      reviewEarned: rv2 && rv2.earnedScore,
      shortEarned: rv2Short && rv2Short.earnedScore, shortComment: rv2Short && rv2Short.graderComment,
      mediaEarned: rv2Media && rv2Media.earnedScore
    })

  // ---------- Student3: concurrent grading ----------
  const startS3 = await api('POST', '/api/student/exams/' + seed.examMix + '/start', { token: s3.token })
  const s3Record = startS3.json && startS3.json.data && startS3.json.data.recordId
  artifacts.records.s3 = s3Record
  const upload3 = await uploadFile(s3.token, 'IMAGE', 'a2pre2-s3.png', 'image/png', pngBytes('s3'))
  const keyMedia3 = upload3.json && upload3.json.data && upload3.json.data.fileKey
  const save3 = await api('PUT', '/api/student/exam-records/' + s3Record + '/answers', {
    token: s3.token,
    body: {
      answers: [
        { questionId: seed.qById.single.id, answer: 'A' },
        { questionId: seed.qById.multiple.id, answer: 'A,C' },
        { questionId: seed.qById.fill.id, answerJson: { blanks: [{ no: 1, value: 'Tomcat' }, { no: 2, value: '8080' }] } },
        { questionId: seed.qById.short.id, answerText: '并发评分测试简答作答内容。' },
        { questionId: seed.qById.media.id, answerText: '学生3附件说明', attachmentKeys: [keyMedia3] },
        { questionId: seed.qById.code.id, answerJson: { language: 'JAVA' }, answerText: 'public int add(int a, int b) { return a + b; }' }
      ]
    }
  })
  const submit3 = await api('POST', '/api/student/exam-records/' + s3Record + '/submit', { token: s3.token })
  check('学生3提交混合考试成功（全对客观题，待人工阅卷）', startS3.status === 200 && save3.status === 200 && submit3.status === 200, {
    httpStatus: submit3.status
  })
  const gradeUrl3 = '/api/exams/' + seed.examMix + '/records/' + s3Record + '/answers/'
  const [concGradeA, concGradeB] = await Promise.all([
    api('PUT', gradeUrl3 + seed.qById.short.id + '/grade', { token: t1.token, body: { score: 9.5, comment: '并发幂等评分' } }),
    api('PUT', gradeUrl3 + seed.qById.short.id + '/grade', { token: t1.token, body: { score: 9.5, comment: '并发幂等评分' } })
  ])
  const s3ShortAudit = mysqlQuery('SELECT COUNT(*) FROM grading_audit WHERE exam_record_id=' + s3Record + ' AND question_id=' + seed.qById.short.id)
  check('并发提交相同评分：两个请求均 200，仅产生 1 条审计与 1 次有效评分',
    concGradeA.status === 200 && concGradeB.status === 200 && s3ShortAudit === '1' &&
    mysqlQuery('SELECT CONCAT_WS("|",score,grading_status) FROM answer_record WHERE exam_record_id=' + s3Record + ' AND question_id=' + seed.qById.short.id) === '9.50|GRADED_MANUAL', {
      statusA: concGradeA.status, statusB: concGradeB.status, auditCount: s3ShortAudit
    })
  const [concShortMod, concCode] = await Promise.all([
    api('PUT', gradeUrl3 + seed.qById.short.id + '/grade', { token: t1.token, body: { score: 10, comment: '并发修改简答评分' } }),
    api('PUT', gradeUrl3 + seed.qById.code.id + '/grade', { token: t1.token, body: { score: 15.25, comment: '并发评分编程题' } })
  ])
  const s3State = mysqlQuery('SELECT CONCAT_WS("|",grading_status,release_status,objective_score,subjective_score,total_score) FROM exam_record WHERE id=' + s3Record)
  const s3AnswerSum = mysqlQuery('SELECT CONCAT_WS("|",(SELECT score FROM answer_record WHERE exam_record_id=' + s3Record + ' AND question_id=' + seed.qById.short.id + '),(SELECT score FROM answer_record WHERE exam_record_id=' + s3Record + ' AND question_id=' + seed.qById.code.id + '),(SELECT grading_status FROM answer_record WHERE exam_record_id=' + s3Record + ' AND question_id=' + seed.qById.media.id + '))')
  check('并发修改 SHORT 与评分 CODE 无覆盖：SHORT=10.00、CODE=15.25、MEDIA 仍待阅卷，总分 55.25 不变式成立',
    concShortMod.status === 200 && concCode.status === 200 && s3State === 'GRADING|NOT_READY|30.00|25.25|55.25' &&
    s3AnswerSum === '10.00|15.25|PENDING_MANUAL', {
      statusShortMod: concShortMod.status, statusCode: concCode.status, state: s3State, answers: s3AnswerSum
    })
  const s3Release = await api('POST', '/api/exams/' + seed.examMix + '/records/' + s3Record + '/release', { token: t1.token })
  check('学生3仍有 MEDIA 未评分时单份发布返回 409', s3Release.status === 409, {
    httpStatus: s3Release.status, message: s3Release.json && s3Release.json.message
  })
  const s3ReviewMasked = await api('GET', '/api/student/exam-records/' + s3Record + '/review', { token: s3.token })
  const s3ResultMasked = await api('GET', '/api/student/exam-records/' + s3Record + '/result', { token: s3.token })
  check('学生3部分评分未发布：result 分数为 null，review 409，不泄漏已评分数/评语',
    s3ReviewMasked.status === 409 && s3ResultMasked.status === 200 && s3ResultMasked.json.data.totalScore === null &&
    s3ResultMasked.json.data.objectiveScore === null && !/SECRET_|graderComment|referenceAnswer|rubric/i.test(s3ResultMasked.text), {
      reviewStatus: s3ReviewMasked.status, totalScore: s3ResultMasked.json && s3ResultMasked.json.data && s3ResultMasked.json.data.totalScore
    })

  // ---------- Student4: full score -> batch release ----------
  const startS4 = await api('POST', '/api/student/exams/' + seed.examMix + '/start', { token: s4.token })
  const s4Record = startS4.json && startS4.json.data && startS4.json.data.recordId
  artifacts.records.s4 = s4Record
  const upload4 = await uploadFile(s4.token, 'IMAGE', 'a2pre2-s4.png', 'image/png', pngBytes('s4'))
  const keyMedia4 = upload4.json && upload4.json.data && upload4.json.data.fileKey
  const save4 = await api('PUT', '/api/student/exam-records/' + s4Record + '/answers', {
    token: s4.token,
    body: {
      answers: [
        { questionId: seed.qById.single.id, answer: 'A' },
        { questionId: seed.qById.multiple.id, answer: 'A,C' },
        { questionId: seed.qById.fill.id, answerJson: { blanks: [{ no: 1, value: 'Tomcat' }, { no: 2, value: '8080' }] } },
        { questionId: seed.qById.short.id, answerText: '完整流程简答作答内容。' },
        { questionId: seed.qById.media.id, answerText: '学生4附件说明', attachmentKeys: [keyMedia4] },
        { questionId: seed.qById.code.id, answerJson: { language: 'JAVA' }, answerText: 'public int add(int a, int b) { return a + b; }' }
      ]
    }
  })
  const submit4 = await api('POST', '/api/student/exam-records/' + s4Record + '/submit', { token: s4.token })
  check('学生4提交混合考试成功', startS4.status === 200 && save4.status === 200 && submit4.status === 200, { httpStatus: submit4.status })
  const gradeUrl4 = '/api/exams/' + seed.examMix + '/records/' + s4Record + '/answers/'
  for (const [qid, score, comment] of [
    [seed.qById.short.id, 15, '简答满分。'],
    [seed.qById.media.id, 15, '附件满分。'],
    [seed.qById.code.id, 20, '编程满分。']
  ]) {
    const res = await api('PUT', gradeUrl4 + qid + '/grade', { token: t1.token, body: { score, comment } })
    if (res.status !== 200) throw new Error('student4 grade failed qid=' + qid + ' status=' + res.status)
  }
  const s4Detail = await api('GET', '/api/exams/' + seed.examMix + '/records/' + s4Record, { token: t1.token })
  check('学生4人工题全部评满分：COMPLETED/READY，最终 80.00（未超试卷总分）',
    s4Detail.status === 200 && s4Detail.json.data.gradingStatus === 'COMPLETED' && s4Detail.json.data.releaseStatus === 'READY' &&
    Number(s4Detail.json.data.totalScore) === 80 && Number(s4Detail.json.data.paperTotalScore) === 80, {
      gradingStatus: s4Detail.json && s4Detail.json.data && s4Detail.json.data.gradingStatus,
      releaseStatus: s4Detail.json && s4Detail.json.data && s4Detail.json.data.releaseStatus,
      totalScore: s4Detail.json && s4Detail.json.data && s4Detail.json.data.totalScore
    })
  const s4ResultBefore = await api('GET', '/api/student/exam-records/' + s4Record + '/result', { token: s4.token })
  check('学生4批量发布前 result 总分仍为 null', s4ResultBefore.status === 200 && s4ResultBefore.json.data.totalScore === null, {
    totalScore: s4ResultBefore.json && s4ResultBefore.json.data && s4ResultBefore.json.data.totalScore
  })

  const batch1 = await api('POST', '/api/exams/' + seed.examMix + '/release-results', { token: t1.token })
  const b1 = batch1.json && batch1.json.data
  const batchDetail = {
    submittedCount: b1 && b1.submittedCount, releasedCount: b1 && b1.releasedCount,
    alreadyPublishedCount: b1 && b1.alreadyPublishedCount, skippedPendingCount: b1 && b1.skippedPendingCount,
    releasedRecordIds: b1 && b1.releasedRecordIds, alreadyPublishedRecordIds: b1 && b1.alreadyPublishedRecordIds,
    skippedRecordIds: b1 && b1.skippedRecordIds
  }
  check('批量发布：已发布 2 条幂等计入，1 条 READY 发布，1 条 GRADING 未就绪被跳过且返回明确 skippedRecordIds',
    batch1.status === 200 && b1.submittedCount === 4 && b1.releasedCount === 1 && b1.alreadyPublishedCount === 2 &&
    b1.skippedPendingCount === 1 && b1.releasedRecordIds.length === 1 && b1.releasedRecordIds[0] === s4Record &&
    b1.skippedRecordIds.length === 1 && b1.skippedRecordIds[0] === s3Record &&
    b1.alreadyPublishedRecordIds.indexOf(s1Record) >= 0 && b1.alreadyPublishedRecordIds.indexOf(s2Record) >= 0, batchDetail)
  const batch2 = await api('POST', '/api/exams/' + seed.examMix + '/release-results', { token: t1.token })
  check('重复批量发布幂等：releasedCount=0、alreadyPublishedCount=3、skippedPendingCount=1',
    batch2.status === 200 && batch2.json.data.releasedCount === 0 && batch2.json.data.alreadyPublishedCount === 3 &&
    batch2.json.data.skippedPendingCount === 1 && batch2.json.data.skippedRecordIds[0] === s3Record, {
      released: batch2.json && batch2.json.data && batch2.json.data.releasedCount,
      already: batch2.json && batch2.json.data && batch2.json.data.alreadyPublishedCount,
      skipped: batch2.json && batch2.json.data && batch2.json.data.skippedPendingCount
    })
  const s4ResultAfter = await api('GET', '/api/student/exam-records/' + s4Record + '/result', { token: s4.token })
  const s4ReviewAfter = await api('GET', '/api/student/exam-records/' + s4Record + '/review', { token: s4.token })
  check('批量发布后学生4 result/review 可见 80.00',
    s4ResultAfter.status === 200 && Number(s4ResultAfter.json.data.totalScore) === 80 &&
    s4ReviewAfter.status === 200 && Number(s4ReviewAfter.json.data.earnedScore) === 80, {
      resultTotal: s4ResultAfter.json && s4ResultAfter.json.data && s4ResultAfter.json.data.totalScore,
      reviewEarned: s4ReviewAfter.json && s4ReviewAfter.json.data && s4ReviewAfter.json.data.earnedScore
    })
  const s3StillMasked = await api('GET', '/api/student/exam-records/' + s3Record + '/result', { token: s3.token })
  check('批量发布跳过的学生3仍保持未发布脱敏（总分 null）',
    s3StillMasked.status === 200 && s3StillMasked.json.data.releaseStatus === 'NOT_READY' && s3StillMasked.json.data.totalScore === null, {
      releaseStatus: s3StillMasked.json && s3StillMasked.json.data && s3StillMasked.json.data.releaseStatus,
      totalScore: s3StillMasked.json && s3StillMasked.json.data && s3StillMasked.json.data.totalScore
    })
  const overviewFinal = await api('GET', '/api/grading/exams', { token: t1.token })
  const ovf = (overviewFinal.json && overviewFinal.json.data || []).find((e) => e.examId === seed.examMix)
  check('阅卷概览最终统计与真实记录一致：4 交卷、0 待阅卷、1 阅卷中、3 完成、0 可发布、3 已发布、1 未发布',
    ovf && ovf.submittedCount === 4 && ovf.pendingManualCount === 0 && ovf.gradingCount === 1 &&
    ovf.completedCount === 3 && ovf.readyToReleaseCount === 0 && ovf.publishedCount === 3 && ovf.unreleasedCount === 1, ovf)

  // Published attachment still accessible to teacher, still denied to others; student2 generic access denied to student1
  const attach2AfterPublish = await download('/api/grading/attachments/' + encodeURIComponent(keyMedia2), t1.token)
  const attach2ByT2 = await download('/api/grading/attachments/' + encodeURIComponent(keyMedia2), t2.token)
  const media2ByS1Generic = await download('/api/files/' + encodeURIComponent(keyMedia2), s1.token)
  check('发布后本教师仍可查看附件（200），其他教师 404，学生通过通用文件接口跨用户访问 404',
    attach2AfterPublish.status === 200 && attach2AfterPublish.bytes.equals(pngBytes('s2')) &&
    attach2ByT2.status === 404 && media2ByS1Generic.status === 404, {
      teacher1: attach2AfterPublish.status, teacher2: attach2ByT2.status, otherStudentGeneric: media2ByS1Generic.status
    })

  // ---------- Pure objective exam ----------
  const startPure = await api('POST', '/api/student/exams/' + seed.examPure + '/start', { token: s1.token })
  const pureRecord = startPure.json && startPure.json.data && startPure.json.data.recordId
  artifacts.records.pure = pureRecord
  const savePure = await api('PUT', '/api/student/exam-records/' + pureRecord + '/answers', {
    token: s1.token,
    body: { answers: [{ questionId: seed.qById.single.id, answer: 'A' }, { questionId: seed.qById.multiple.id, answer: 'A,C' }] }
  })
  const submitPure = await api('POST', '/api/student/exam-records/' + pureRecord + '/submit', { token: s1.token })
  const pureResult = await api('GET', '/api/student/exam-records/' + pureRecord + '/result', { token: s1.token })
  const pureReview = await api('GET', '/api/student/exam-records/' + pureRecord + '/review', { token: s1.token })
  check('纯客观题考试交卷：AUTO_COMPLETED/PUBLISHED，学生无需教师发布即可查看 20.00 与答题详情',
    startPure.status === 200 && savePure.status === 200 && submitPure.status === 200 &&
    submitPure.json.data.gradingStatus === 'AUTO_COMPLETED' && submitPure.json.data.releaseStatus === 'PUBLISHED' &&
    pureResult.status === 200 && Number(pureResult.json.data.totalScore) === 20 && Number(pureResult.json.data.objectiveScore) === 20 &&
    pureReview.status === 200 && pureReview.json.data.questions.length === 2, {
      gradingStatus: pureResult.json && pureResult.json.data && pureResult.json.data.gradingStatus,
      releaseStatus: pureResult.json && pureResult.json.data && pureResult.json.data.releaseStatus,
      totalScore: pureResult.json && pureResult.json.data && pureResult.json.data.totalScore,
      reviewStatus: pureReview.status
    })
  const pureGrade = await api('PUT', '/api/exams/' + seed.examPure + '/records/' + pureRecord + '/answers/' + seed.qById.single.id + '/grade', {
    token: t1.token, body: { score: 5 }
  })
  check('纯客观题已自动发布，不允许调用人工评分（409）', pureGrade.status === 409, {
    httpStatus: pureGrade.status, message: pureGrade.json && pureGrade.json.message
  })
  const t2Pure = await api('GET', '/api/exams/' + seed.examPure + '/records/' + pureRecord, { token: t2.token })
  check('其他教师访问纯客观考试记录返回 404', t2Pure.status === 404, { httpStatus: t2Pure.status })

  // ---------- Old V1.0 record regression (read-only) ----------
  const oldResult = await api('GET', '/api/student/exam-records/1/result', { token: s1.token })
  const oldReview = await api('GET', '/api/student/exam-records/1/review', { token: s1.token })
  check('旧 V1.0 考试记录 id=1 回归：学生结果与答题详情仍可正常读取',
    oldResult.status === 200 && oldResult.json.code === 0 && oldReview.status === 200 && oldReview.json.code === 0, {
      resultStatus: oldResult.status, reviewStatus: oldReview.status,
      totalScore: oldResult.json && oldResult.json.data && oldResult.json.data.totalScore,
      releaseStatus: oldResult.json && oldResult.json.data && oldResult.json.data.releaseStatus
    })

  // ---------- Database consistency ----------
  const recordIds = [s1Record, s2Record, s3Record, s4Record, pureRecord]
  const dbRows = mysqlQuery('SELECT er.id,er.status,er.grading_status,er.release_status,er.objective_score,er.subjective_score,er.total_score,(SELECT COALESCE(SUM(ar.score),0) FROM answer_record ar WHERE ar.exam_record_id=er.id),er.released_by FROM exam_record er WHERE er.id IN (' + recordIds.join(',') + ') ORDER BY er.id')
  const dbMap = {}
  dbRows.split('\n').forEach((line) => { const p = line.split('\t'); dbMap[p[0]] = p })
  let sumOk = true
  recordIds.forEach((id) => {
    const p = dbMap[id]
    if (!p) { sumOk = false; return }
    const objective = Number(p[4]), subjective = Number(p[5]), total = Number(p[6]), sum = Number(p[7])
    if (Math.abs(objective + subjective - total) > 0.001 || Math.abs(sum - total) > 0.001) sumOk = false
  })
  check('数据库一致性：5 条记录 objective + subjective = total = 各题得分之和，且无浮点误差',
    sumOk, { rows: dbRows })
  const autoScoresAfter = mysqlQuery('SELECT CONCAT_WS("|",question_id,grading_status,IFNULL(score,"NULL")) FROM answer_record WHERE exam_record_id=' + s1Record + ' AND question_id IN (' + [seed.qById.single.id, seed.qById.multiple.id, seed.qById.fill.id].join(',') + ') ORDER BY question_id')
  check('数据库一致性：人工阅卷后自动题型分数与状态完全未变化（30.00 = 10+10+10）',
    autoScoresBefore === autoScoresAfter, { before: autoScoresBefore, after: autoScoresAfter })
  const manualStates = mysqlQuery('SELECT CONCAT_WS("|",er.id,er.grading_status,er.release_status,(SELECT COUNT(*) FROM answer_record ar WHERE ar.exam_record_id=er.id AND ar.grading_status="GRADED_MANUAL"),(SELECT COUNT(*) FROM answer_record ar WHERE ar.exam_record_id=er.id AND ar.grading_status="PENDING_MANUAL")) FROM exam_record er WHERE er.id IN (' + recordIds.join(',') + ') ORDER BY er.id')
  check('数据库一致性：阅卷状态与答案记录评分状态一一对应（完成 3 题 / 进行中 2 题+1 待评 / 纯客观 0 人工）',
    dbMap[String(s1Record)][2] === 'COMPLETED' && dbMap[String(s1Record)][3] === 'PUBLISHED' &&
    dbMap[String(s2Record)][2] === 'COMPLETED' && dbMap[String(s2Record)][3] === 'PUBLISHED' &&
    dbMap[String(s3Record)][2] === 'GRADING' && dbMap[String(s3Record)][3] === 'NOT_READY' &&
    dbMap[String(s4Record)][2] === 'COMPLETED' && dbMap[String(s4Record)][3] === 'PUBLISHED' &&
    dbMap[String(pureRecord)][2] === 'AUTO_COMPLETED' && dbMap[String(pureRecord)][3] === 'PUBLISHED' &&
    manualStates.indexOf(s1Record + '|COMPLETED|PUBLISHED|3|0') >= 0 &&
    manualStates.indexOf(s2Record + '|COMPLETED|PUBLISHED|3|0') >= 0 &&
    manualStates.indexOf(s3Record + '|GRADING|NOT_READY|2|1') >= 0 &&
    manualStates.indexOf(s4Record + '|COMPLETED|PUBLISHED|3|0') >= 0, { states: manualStates })

  const auditCounts = mysqlQuery('SELECT exam_record_id,COUNT(*) FROM grading_audit WHERE exam_record_id IN (' + recordIds.join(',') + ') GROUP BY exam_record_id ORDER BY exam_record_id')
  const auditMap = {}
  auditCounts.split('\n').forEach((line) => { const p = line.split('\t'); auditMap[p[0]] = Number(p[1]) })
  check('评分审计完整：学生1=4 条（简答初评+修改、媒体、编程），学生2=3 条，学生3=3 条，学生4=3 条，纯客观=0 条',
    auditMap[String(s1Record)] === 4 && auditMap[String(s2Record)] === 3 &&
    auditMap[String(s3Record)] === 3 && auditMap[String(s4Record)] === 3 &&
    (auditMap[String(pureRecord)] || 0) === 0, { auditCounts })
  const auditDetail = mysqlQuery('SELECT CONCAT_WS("|",exam_record_id,question_id,operator_id,IFNULL(old_score,"NULL"),new_score,comment_changed,IFNULL(CHAR_LENGTH(comment_summary),0)) FROM grading_audit WHERE exam_record_id IN (' + recordIds.join(',') + ') ORDER BY id')
  const auditLines = auditDetail.split('\n')
  const allOperatorOk = auditLines.every((line) => line.split('|')[2] === String(teacher1Id))
  const allSummaryOk = auditLines.every((line) => Number(line.split('|')[6]) <= 200)
  const s1ShortAudits = mysqlQuery('SELECT CONCAT_WS("|",IFNULL(old_score,"NULL"),new_score,comment_changed,comment_summary) FROM grading_audit WHERE exam_record_id=' + s1Record + ' AND question_id=' + seed.qById.short.id + ' ORDER BY id')
  check('评分审计字段完整：操作者为当前教师、评语摘要≤200、初评旧分 NULL、修改保留原分数与评语摘要',
    allOperatorOk && allSummaryOk && s1ShortAudits.split('\n').length === 2 &&
    s1ShortAudits.indexOf('NULL|12.50|1|要点完整，示例清晰。') >= 0 &&
    s1ShortAudits.indexOf('12.50|11.50|1|调整：论述部分略弱。') >= 0, {
      lineCount: auditLines.length, allOperatorOk, allSummaryOk, s1ShortAudits
    })

  const afterOld1 = mysqlQuery('SELECT CONCAT_WS("|",IFNULL(status,""),IFNULL(grading_status,""),IFNULL(release_status,""),IFNULL(total_score,"NULL"),IFNULL(objective_score,"NULL"),IFNULL(subjective_score,"NULL"),IFNULL(released_at,"NULL"),IFNULL(released_by,"NULL")) FROM exam_record WHERE id=1')
  const afterV1Summary = mysqlQuery('SELECT CONCAT_WS("|",COUNT(*),IFNULL(ROUND(SUM(total_score),2),0),IFNULL(SUM(CASE WHEN release_status="PUBLISHED" THEN 1 ELSE 0 END),0)) FROM exam_record WHERE id<=681')
  check('旧 V1.0 记录与历史汇总完全未被改写（逐字段一致）',
    beforeOld1 === afterOld1 && beforeV1Summary === afterV1Summary, {
      oldRecord1Before: beforeOld1, oldRecord1After: afterOld1,
      v1SummaryBefore: beforeV1Summary, v1SummaryAfter: afterV1Summary
    })

  artifacts.audit = { auditCounts, auditDetail, s1ShortAudits, manualStates }
  artifacts.dbRows = dbRows
  artifacts.keyMedia = { keyMedia1, keyMedia2, keyMedia3, keyMedia4, tempKey, delKey }
}

const evidence = {
  capturedAt: new Date().toISOString(),
  baseUrl: BASE,
  note: '真实 HTTP：真实 Spring Boot(127.0.0.1:8080) + 本机 MySQL easyexam；不包含任何账号密码或 JWT。',
  status: 'RUNNING',
  summary: null,
  checks,
  artifacts
}

main()
  .then(() => {
    evidence.status = 'PASS'
    evidence.summary = { total: checks.length, passed: checks.length, failed: 0 }
    fs.writeFileSync(OUT_FILE, JSON.stringify(sanitizeValue(evidence, 0), null, 2), 'utf8')
    console.log('PASS ' + checks.length + '/' + checks.length)
    console.log('evidence=' + OUT_FILE)
  })
  .catch((error) => {
    evidence.status = 'FAIL'
    evidence.summary = {
      total: checks.length,
      passed: checks.filter((c) => c.status === 'PASS').length,
      failed: checks.filter((c) => c.status === 'FAIL').length
    }
    evidence.error = String(error && error.message ? error.message : error).slice(0, 1200)
    fs.writeFileSync(OUT_FILE, JSON.stringify(sanitizeValue(evidence, 0), null, 2), 'utf8')
    console.error('FAIL: ' + evidence.error)
    console.error('evidence=' + OUT_FILE)
    process.exitCode = 1
  })
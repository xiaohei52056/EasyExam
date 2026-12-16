/**
 * EasyExam V1.1 A3-1 教师人工阅卷与成绩发布 UI - 真实 HTTP + MySQL 验收
 * 运行：node scripts/verify-v11-a3-1-http.js
 *
 * 说明：仅通过现有后端真实接口与本机 MySQL 验证 A3-1 UI 所依赖的全部数据链路；
 * 所有测试数据使用全新主键/隔离账号，不改动已有历史记录；不输出账号密码、JWT 或完整 Token。
 */
const fs = require('fs')
const path = require('path')
const { execFileSync } = require('child_process')

const ROOT = path.resolve(__dirname, '..')
const EVIDENCE_DIR = path.join(ROOT, 'docs', 'evidence', 'v11-a3-1')
const OUT_FILE = path.join(EVIDENCE_DIR, 'http-a3-1.json')
const SEED_FILE = path.join(EVIDENCE_DIR, 'a3-1-seed.sql')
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
  if (Array.isArray(value)) return value.slice(0, 40).map((v) => sanitizeValue(v, depth + 1))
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
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('A3-1 png ' + marker)])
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
      content: 'A3-1 单选：Java 中用于定义接口的关键字是？',
      options: [{ key: 'A', text: 'interface' }, { key: 'B', text: 'class' }, { key: 'C', text: 'enum' }, { key: 'D', text: 'record' }],
      answer: 'A', config: null, analysis: 'interface 用于定义接口。'
    },
    {
      key: 'multiple', id: qBase + 1, type: 'MULTIPLE', grading: 'AUTO', score: 10,
      content: 'A3-1 多选：以下属于 HTTP 安全相关响应头的有？',
      options: [{ key: 'A', text: 'X-Content-Type-Options' }, { key: 'B', text: 'Content-Disposition' }, { key: 'C', text: 'X-Frame-Options' }, { key: 'D', text: 'Set-Cookie' }],
      answer: 'A,C', config: null, analysis: 'A 与 C 属于常见安全响应头。'
    },
    {
      key: 'fill', id: qBase + 2, type: 'FILL', grading: 'AUTO', score: 10,
      content: 'A3-1 填空：Spring Boot 默认内嵌容器是 ______，默认端口是 ______。',
      options: [], answer: '', analysis: 'Tomcat / 8080。',
      config: {
        version: 1,
        blanks: [
          { no: 1, acceptAnswers: ['Tomcat'], ignoreCase: true },
          { no: 2, acceptAnswers: ['8080'], ignoreCase: false }
        ],
        scoring: 'ALL_OR_NOTHING',
        whitespaceMode: 'TRIM'
      }
    },
    {
      key: 'short', id: qBase + 3, type: 'SHORT', grading: 'MANUAL', score: 15,
      content: 'A3-1 简答：请说明教师人工阅卷与成绩发布的核心步骤。',
      options: [], answer: '', analysis: '人工阅卷参考。',
      config: {
        version: 1,
        referenceAnswer: 'A3-1参考简答：逐题评分并填写评语，全部人工题完成后由后端确认 READY，再发布成绩。',
        rubric: 'A3-1评分标准：流程完整性 6 分，安全性说明 5 分，表达 4 分。',
        minWords: 5, maxWords: 300
      }
    },
    {
      key: 'media', id: qBase + 4, type: 'MEDIA', grading: 'MANUAL', score: 15,
      content: 'A3-1 多媒体：请上传图片附件并填写文字说明。',
      options: [], answer: '', analysis: '人工阅卷附件题。',
      config: {
        version: 1,
        instruction: '请上传 1 张图片附件，并填写不少于 5 个字的文字说明。',
        allowedKinds: ['IMAGE', 'AUDIO', 'VIDEO', 'DOC'], maxCount: 3, maxFileSizeMb: 5,
        textRequired: false, maxTextLength: 500,
        referenceAnswer: 'A3-1媒体参考：附件清晰，文字说明准确。',
        rubric: 'A3-1媒体评分标准：附件清晰 8 分，说明完整 7 分。'
      }
    },
    {
      key: 'code', id: qBase + 5, type: 'CODE', grading: 'MANUAL', score: 20,
      content: 'A3-1 编程：编写一个返回两个整数之和的方法（仅文本提交，不执行）。',
      options: [], answer: '', analysis: '人工阅卷参考。',
      config: {
        version: 1,
        languages: ['JAVA', 'PYTHON', 'C', 'CPP', 'JAVASCRIPT'],
        starterCode: 'public class Solution {\n    public int add(int a, int b) {\n        return 0;\n    }\n}',
        ioExamples: [{ input: '1 2', output: '3', explanation: '返回两数之和' }],
        referenceAnswer: 'A3-1代码参考：public int add(int a, int b) { return a + b; }',
        rubric: 'A3-1代码评分标准：逻辑正确 12 分，边界处理 4 分，可读性 4 分。'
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

  const keys = ['single', 'multiple', 'fill', 'short', 'media', 'code']
  const scores = { single: 10, multiple: 10, fill: 10, short: 15, media: 15, code: 20 }
  const snapshot = keys.map((key, index) => snapshotItem(qById[key], scores[key], index + 1))
  const paperMix = pBase
  const examMix = eBase

  const sqlParts = ['SET NAMES utf8mb4;']
  const qRows = questions.map((q) => '(' + [
    q.id, 1, "'" + q.type + "'", "'" + q.grading + "'", hexText(q.content),
    q.options.length ? hexJson(q.options) : 'JSON_ARRAY()', hexText(q.answer || ''),
    q.config ? hexJson(q.config) : 'NULL', hexText(q.analysis || ''),
    2, Number(q.score).toFixed(2), 1, 1
  ].join(',') + ')').join(',\n')
  sqlParts.push('INSERT INTO `question` (`id`,`subject_id`,`type`,`grading_mode`,`content`,`options`,`answer`,`answer_config`,`analysis`,`difficulty`,`default_score`,`creator_id`,`status`) VALUES\n' + qRows + ';')
  sqlParts.push('INSERT INTO `paper` (`id`,`subject_id`,`title`,`description`,`total_score`,`question_count`,`duration_minutes`,`creator_id`,`status`) VALUES ' +
    '(' + paperMix + ',1,' + hexText('A3-1 人工阅卷 UI 验收卷 ' + suffix) + ',' + hexText('A3-1 真实 HTTP + MySQL 验收试卷') + ',80.00,6,60,1,\'PUBLISHED\');')
  const pqRows = keys.map((key, index) => '(' + [pqBase + index, paperMix, qById[key].id, Number(scores[key]).toFixed(2), index + 1].join(',') + ')').join(',\n')
  sqlParts.push('INSERT INTO `paper_question` (`id`,`paper_id`,`question_id`,`score`,`sort_order`) VALUES\n' + pqRows + ';')
  sqlParts.push('INSERT INTO `exam` (`id`,`paper_id`,`subject_id`,`title`,`description`,`paper_snapshot`,`start_time`,`end_time`,`duration_minutes`,`manual_question_count`,`manual_total_score`,`status`,`publisher_id`,`published_at`) VALUES ' +
    '(' + [examMix, paperMix, 1, hexText('A3-1 人工阅卷与发布 UI 验收考试 ' + suffix), hexText('A3-1 真实 HTTP：工作台/答卷列表/逐题阅卷/附件/发布联动'), hexJson(snapshot),
      'DATE_SUB(NOW(), INTERVAL 1 HOUR)', 'DATE_ADD(NOW(), INTERVAL 1 DAY)', 60, 3, '50.00', "'PUBLISHED'", 1, 'DATE_SUB(NOW(), INTERVAL 2 HOUR)'].join(',') + ');')

  const cloneUser = (username, realName, role) => 'INSERT INTO sys_user (username,password,real_name,role,status) SELECT ' +
    hexText(username) + ',password,' + hexText(realName) + ',\'' + role + '\',1 FROM sys_user WHERE username=' +
    (role === 'TEACHER' ? hexText(env.DEMO_TEACHER_USERNAME) : hexText(env.DEMO_STUDENT_USERNAME)) +
    ' AND NOT EXISTS (SELECT 1 FROM (SELECT id FROM sys_user WHERE username=' + hexText(username) + ') t);'
  const teacher2Username = 'a3h_' + suffix + '_t2'
  const student2Username = 'a3h_' + suffix + '_s2'
  const student3Username = 'a3h_' + suffix + '_s3'
  sqlParts.push(cloneUser(teacher2Username, 'A3-1 其他教师', 'TEACHER'))
  sqlParts.push(cloneUser(student2Username, 'A3-1 学生二', 'STUDENT'))
  sqlParts.push(cloneUser(student3Username, 'A3-1 学生三', 'STUDENT'))

  return {
    suffix, sql: sqlParts.join('\n') + '\n', questions, qById, paperMix, examMix,
    teacher2Username, student2Username, student3Username
  }
}

async function main() {
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true })
  const beforeOld1 = mysqlQuery('SELECT CONCAT_WS("|",IFNULL(status,""),IFNULL(grading_status,""),IFNULL(release_status,""),IFNULL(total_score,"NULL"),IFNULL(objective_score,"NULL"),IFNULL(subjective_score,"NULL"),IFNULL(released_at,"NULL"),IFNULL(released_by,"NULL")) FROM exam_record WHERE id=1')
  const beforeV1Summary = mysqlQuery('SELECT CONCAT_WS("|",COUNT(*),IFNULL(ROUND(SUM(total_score),2),0),IFNULL(SUM(CASE WHEN release_status="PUBLISHED" THEN 1 ELSE 0 END),0)) FROM exam_record WHERE id<=681')
  artifacts.baseline = { oldRecord1: beforeOld1, v1Summary: beforeV1Summary }

  const health = await api('GET', '/api/health')
  check('后端健康检查 200 且数据库可用', health.status === 200 && health.json && health.json.code === 0, {
    httpStatus: health.status, app: health.json && health.json.data && health.json.data.app
  })

  // ---------- Seed ----------
  const seed = buildSeed()
  fs.writeFileSync(SEED_FILE, seed.sql, 'utf8')
  mysqlRun(seed.sql, true)
  const teacher2Id = Number(mysqlQuery('SELECT id FROM sys_user WHERE username=' + hexText(seed.teacher2Username) + ''))
  const student2Id = Number(mysqlQuery('SELECT id FROM sys_user WHERE username=' + hexText(seed.student2Username) + ''))
  const student3Id = Number(mysqlQuery('SELECT id FROM sys_user WHERE username=' + hexText(seed.student3Username) + ''))
  artifacts.seed = {
    suffix: seed.suffix,
    questionIds: seed.questions.map((q) => ({ key: q.key, id: q.id, type: q.type })),
    paperId: seed.paperMix,
    examId: seed.examMix,
    clonedUsers: { teacher2Id, student2Id, student3Id }
  }
  check('真实数据库写入 A3-1 独立测试考试/题目与隔离账号（不改动历史记录）',
    teacher2Id > 0 && student2Id > 0 && student3Id > 0 && seed.examMix > 0, artifacts.seed)

  // ---------- Login ----------
  const t1 = await login(env.DEMO_TEACHER_USERNAME, env.DEMO_TEACHER_PASSWORD)
  const t2 = await login(seed.teacher2Username, env.DEMO_TEACHER_PASSWORD)
  const s1 = await login(env.DEMO_STUDENT_USERNAME, env.DEMO_STUDENT_PASSWORD)
  const s2 = await login(seed.student2Username, env.DEMO_STUDENT_PASSWORD)
  const s3 = await login(seed.student3Username, env.DEMO_STUDENT_PASSWORD)
  const teacher1Id = t1.user.id
  artifacts.identities = { teacher1Id, teacher2Id, s1Id: s1.user.id, s2Id: s2.user.id, s3Id: s3.user.id }
  check('教师1 / 教师2 / 学生1 / 学生2 / 学生3 五类账号真实登录成功',
    t1.user.role === 'TEACHER' && t2.user.role === 'TEACHER' && s1.user.role === 'STUDENT' &&
    s2.user.role === 'STUDENT' && s3.user.role === 'STUDENT', {
      roles: [t1.user.role, t2.user.role, s1.user.role, s2.user.role, s3.user.role]
    })

  // ---------- Auth & role guards ----------
  const noAuthOverview = await api('GET', '/api/grading/exams')
  const noAuthRecordList = await api('GET', '/api/exams/' + seed.examMix + '/records')
  const noAuthAttachment = await api('GET', '/api/grading/attachments/not-a-key')
  check('匿名访问阅卷概览 / 答卷列表 / 附件均返回 401',
    noAuthOverview.status === 401 && noAuthRecordList.status === 401 && noAuthAttachment.status === 401, {
      overview: noAuthOverview.status, records: noAuthRecordList.status, attachment: noAuthAttachment.status
    })
  const studentOverview = await api('GET', '/api/grading/exams', { token: s1.token })
  const studentRecords = await api('GET', '/api/exams/' + seed.examMix + '/records', { token: s1.token })
  const studentRelease = await api('POST', '/api/exams/' + seed.examMix + '/release-results', { token: s1.token })
  check('学生访问阅卷概览 / 答卷列表 / 批量发布均被角色权限拒绝（403）',
    studentOverview.status === 403 && studentRecords.status === 403 && studentRelease.status === 403, {
      overview: studentOverview.status, records: studentRecords.status, batchRelease: studentRelease.status
    })

  // ---------- Workbench overview ----------
  const overview0 = await api('GET', '/api/grading/exams', { token: t1.token })
  const ov0 = (overview0.json && overview0.json.data || []).find((e) => e.examId === seed.examMix)
  const t2Overview0 = await api('GET', '/api/grading/exams', { token: t2.token })
  check('教师阅卷工作台概览来自真实接口：包含本场考试且只返回教师本人考试',
    overview0.status === 200 && overview0.json.code === 0 && ov0 &&
    ov0.manualQuestionCount === 3 && Number(ov0.manualTotalScore) === 50 && ov0.submittedCount === 0 &&
    t2Overview0.status === 200 && !(t2Overview0.json.data || []).some((e) => e.examId === seed.examMix), {
      httpStatus: overview0.status, summary: ov0, otherTeacherCount: (t2Overview0.json && t2Overview0.json.data || []).length
    })

  // ---------- Student1: start, upload, save, submit ----------
  const startS1 = await api('POST', '/api/student/exams/' + seed.examMix + '/start', { token: s1.token })
  const s1Data = startS1.json && startS1.json.data
  const s1Record = s1Data && s1Data.recordId
  check('学生1开始考试成功：返回 6 道题且不泄露评分标准/参考答案/评语',
    startS1.status === 200 && startS1.json.code === 0 && !!s1Record && s1Data.questions.length === 6 &&
    !/A3-1参考|A3-1评分标准|A3-1媒体评分标准|A3-1代码评分标准|referenceAnswer|rubric|graderComment/i.test(startS1.text), {
      httpStatus: startS1.status, recordId: s1Record, questionCount: s1Data && s1Data.questions && s1Data.questions.length
    })

  const upload1 = await uploadFile(s1.token, 'IMAGE', 'a3-1-shot.png', 'image/png', pngBytes('s1'))
  const keyMedia1 = upload1.json && upload1.json.data && upload1.json.data.fileKey
  check('学生1上传 MEDIA 图片附件成功（TEMP）',
    upload1.status === 200 && !!keyMedia1 && upload1.json.data.status === 'TEMP', {
      httpStatus: upload1.status, fileKeyPrefix: keyMedia1 ? keyMedia1.slice(0, 6) : null, status: upload1.json && upload1.json.data && upload1.json.data.status
    })

  const save1 = await api('PUT', '/api/student/exam-records/' + s1Record + '/answers', {
    token: s1.token,
    body: {
      answers: [
        { questionId: seed.qById.single.id, answer: 'A' },
        { questionId: seed.qById.multiple.id, answer: 'A,C' },
        { questionId: seed.qById.fill.id, answerJson: { blanks: [{ no: 1, value: 'Tomcat' }, { no: 2, value: '8080' }] } },
        { questionId: seed.qById.short.id, answerText: 'A3-1 学生1简答原始答案：教师逐题评分，全部人工题完成后后端确认 READY 再发布。' },
        { questionId: seed.qById.media.id, answerText: 'A3-1 学生1图片附件文字说明', attachmentKeys: [keyMedia1] },
        { questionId: seed.qById.code.id, answerJson: { language: 'JAVA' }, answerText: 'public class Solution { public int add(int a, int b) { return a + b; } } // <script>alert(1)</script>' }
      ]
    }
  })
  check('学生1保存六题型答案与 MEDIA 附件绑定成功', save1.status === 200 && save1.json.code === 0 && save1.json.data.answeredCount === 6, {
    httpStatus: save1.status, answeredCount: save1.json && save1.json.data && save1.json.data.answeredCount
  })
  const submit1 = await api('POST', '/api/student/exam-records/' + s1Record + '/submit', { token: s1.token })
  check('学生1交卷成功：记录 SUBMITTED / PENDING_MANUAL / NOT_READY，客观题自动评分入库',
    submit1.status === 200 && submit1.json.code === 0 && submit1.json.data.status === 'SUBMITTED' &&
    submit1.json.data.gradingStatus === 'PENDING_MANUAL' && submit1.json.data.releaseStatus === 'NOT_READY' &&
    mysqlQuery('SELECT CONCAT_WS("|",status,grading_status,release_status,objective_score) FROM exam_record WHERE id=' + s1Record) === 'SUBMITTED|PENDING_MANUAL|NOT_READY|30.00', {
      httpStatus: submit1.status, status: submit1.json && submit1.json.data && submit1.json.data.status,
      gradingStatus: submit1.json && submit1.json.data && submit1.json.data.gradingStatus,
      releaseStatus: submit1.json && submit1.json.data && submit1.json.data.releaseStatus,
      dbObjectiveScore: mysqlQuery('SELECT objective_score FROM exam_record WHERE id=' + s1Record)
    })
  artifacts.records = { s1: s1Record }

  // ---------- Record list (workbench/records UI contract) ----------
  const listPending = await api('GET', '/api/exams/' + seed.examMix + '/records?page=1&size=10&gradingStatus=PENDING_MANUAL&releaseStatus=NOT_READY', { token: t1.token })
  const listKeyword = await api('GET', '/api/exams/' + seed.examMix + '/records?page=1&size=10&keyword=' + encodeURIComponent(s1.user.username), { token: t1.token })
  const pendingRow = listPending.json && listPending.json.data && listPending.json.data.records && listPending.json.data.records[0]
  check('学生答卷列表接口支持阅卷/发布状态与关键字筛选，返回 UI 所需字段',
    listPending.status === 200 && listPending.json.data.total >= 1 && pendingRow && pendingRow.recordId === s1Record &&
    pendingRow.gradingStatus === 'PENDING_MANUAL' && pendingRow.releaseStatus === 'NOT_READY' &&
    Number(pendingRow.objectiveScore) === 30 && Number(pendingRow.subjectiveScore) === 0 && Number(pendingRow.totalScore) === 30 &&
    listKeyword.status === 200 && listKeyword.json.data.records.some((r) => r.recordId === s1Record) &&
    !/password|authorization/i.test(listPending.text) && !/token/i.test(listPending.text) && !/password|authorization/i.test(listKeyword.text) && !/token/i.test(listKeyword.text), {
      pendingTotal: listPending.json && listPending.json.data && listPending.json.data.total,
      keywordTotal: listKeyword.json && listKeyword.json.data && listKeyword.json.data.total,
      row: pendingRow
    })
  const listBadFilter = await api('GET', '/api/exams/' + seed.examMix + '/records?gradingStatus=HACKED', { token: t1.token })
  const listSorted = await api('GET', '/api/exams/' + seed.examMix + '/records?page=1&size=1&sortBy=score&order=asc', { token: t1.token })
  check('答卷列表非法阅卷状态筛选返回 400；分页与成绩排序参数生效',
    listBadFilter.status === 400 && listSorted.status === 200 && listSorted.json.data.records.length <= 1 && listSorted.json.data.total >= 1, {
      badFilterStatus: listBadFilter.status, sortedTotal: listSorted.json && listSorted.json.data && listSorted.json.data.total
    })

  // ---------- Detail (grading page contract) ----------
  const s1DetailBefore = await api('GET', '/api/exams/' + seed.examMix + '/records/' + s1Record, { token: t1.token })
  const sd = s1DetailBefore.json && s1DetailBefore.json.data
  const byQ = (detail, key) => detail && detail.questions && detail.questions.find((q) => q.questionId === seed.qById[key].id)
  const shortQ = byQ(sd, 'short')
  const mediaQ = byQ(sd, 'media')
  const codeQ = byQ(sd, 'code')
  const singleQ = byQ(sd, 'single')
  check('逐题阅卷详情接口返回 6 道题、快照题干、人工题标准与未评分空值语义',
    s1DetailBefore.status === 200 && sd && sd.questions.length === 6 &&
    sd.pendingManualCount === 3 && sd.manualQuestionCount === 3 && Number(sd.manualTotalScore) === 50 &&
    Number(sd.objectiveScore) === 30 && Number(sd.subjectiveScore) === 0 && Number(sd.totalScore) === 30 &&
    sd.gradingStatus === 'PENDING_MANUAL' && sd.releaseStatus === 'NOT_READY' &&
    shortQ && shortQ.type === 'SHORT' && shortQ.gradingMode === 'MANUAL' && shortQ.gradingStatus === 'PENDING_MANUAL' && shortQ.score === null &&
    shortQ.answerText.indexOf('A3-1 学生1简答原始答案') >= 0 &&
    shortQ.answerConfig.rubric.indexOf('A3-1评分标准') >= 0 &&
    shortQ.answerConfig.referenceAnswer.indexOf('A3-1参考简答') >= 0 &&
    mediaQ && mediaQ.answerConfig.instruction.indexOf('请上传 1 张图片附件') >= 0 &&
    mediaQ.attachments && mediaQ.attachments.length === 1 && mediaQ.attachments[0].fileKey === keyMedia1 &&
    mediaQ.attachments[0].kind === 'IMAGE' && mediaQ.attachments[0].contentType === 'image/png' &&
    codeQ && codeQ.answerJson && codeQ.answerJson.language === 'JAVA' &&
    codeQ.answerText.indexOf('public int add') >= 0 && codeQ.answerText.indexOf('<script>') >= 0 &&
    codeQ.answerConfig.rubric.indexOf('A3-1代码评分标准') >= 0 &&
    singleQ && singleQ.type === 'SINGLE' && singleQ.score !== null && singleQ.correctAnswer === 'A' &&
    !/password|authorization/i.test(s1DetailBefore.text) && !/token/i.test(s1DetailBefore.text), {
      httpStatus: s1DetailBefore.status,
      gradingStatus: sd && sd.gradingStatus,
      releaseStatus: sd && sd.releaseStatus,
      pendingManualCount: sd && sd.pendingManualCount,
      totalScore: sd && sd.totalScore,
      mediaAttachments: mediaQ && mediaQ.attachments,
      codeLanguage: codeQ && codeQ.answerJson
    })

  // ---------- Attachment access ----------
  const attachOwner = await download('/api/grading/attachments/' + encodeURIComponent(keyMedia1), t1.token)
  const attachNoAuth = await download('/api/grading/attachments/' + encodeURIComponent(keyMedia1), null)
  const attachStudent = await download('/api/grading/attachments/' + encodeURIComponent(keyMedia1), s2.token)
  const attachOtherTeacher = await download('/api/grading/attachments/' + encodeURIComponent(keyMedia1), t2.token)
  check('MEDIA 授权附件接口权限闭环：本人教师 200、匿名 401、学生 403、其他教师 404',
    attachOwner.status === 200 && attachOwner.bytes.length > 8 &&
    attachOwner.headers.get('content-type') && attachOwner.headers.get('content-type').indexOf('image/png') >= 0 &&
    attachNoAuth.status === 401 && attachStudent.status === 403 && attachOtherTeacher.status === 404, {
      owner: attachOwner.status, ownerBytes: attachOwner.bytes.length, ownerType: attachOwner.headers.get('content-type'),
      anonymous: attachNoAuth.status, student: attachStudent.status, otherTeacher: attachOtherTeacher.status
    })

  // ---------- Cross-teacher guards ----------
  const t2List = await api('GET', '/api/exams/' + seed.examMix + '/records', { token: t2.token })
  const t2Detail = await api('GET', '/api/exams/' + seed.examMix + '/records/' + s1Record, { token: t2.token })
  const t2Grade = await api('PUT', '/api/exams/' + seed.examMix + '/records/' + s1Record + '/answers/' + seed.qById.short.id + '/grade', {
    token: t2.token, body: { score: 5 }
  })
  const t2Release = await api('POST', '/api/exams/' + seed.examMix + '/records/' + s1Record + '/release', { token: t2.token })
  const t2Batch = await api('POST', '/api/exams/' + seed.examMix + '/release-results', { token: t2.token })
  check('其他教师访问答卷列表/详情/评分/单份发布/整场批量发布均返回 404',
    t2List.status === 404 && t2Detail.status === 404 && t2Grade.status === 404 && t2Release.status === 404 && t2Batch.status === 404, {
      list: t2List.status, detail: t2Detail.status, grade: t2Grade.status, release: t2Release.status, batch: t2Batch.status
    })

  // ---------- Grade validation & first grade ----------
  const gradeBase = '/api/exams/' + seed.examMix + '/records/' + s1Record + '/answers/'
  const invalidCases = [
    ['空分数', seed.qById.short.id, { comment: '缺少分数' }, 400],
    ['负分', seed.qById.short.id, { score: -0.01 }, 400],
    ['超过题目满分', seed.qById.short.id, { score: 15.01 }, 400],
    ['超过两位小数', seed.qById.short.id, { score: 12.345 }, 400],
    ['自动题调用人工评分', seed.qById.single.id, { score: 5 }, 400],
    ['评语 HTML', seed.qById.short.id, { score: 5, comment: '<script>alert(1)</script>' }, 400],
    ['未知字段（finalScore）', seed.qById.short.id, { score: 5, finalScore: 100 }, 400]
  ]
  let invalidPassed = 0
  const invalidDetails = []
  for (const [label, qid, body, expected] of invalidCases) {
    const res = await api('PUT', gradeBase + qid + '/grade', { token: t1.token, body })
    invalidDetails.push({ label, httpStatus: res.status, message: res.json && res.json.message })
    if (res.status === expected && res.json && res.json.code !== 0) invalidPassed++
  }
  check('评分参数校验（空/负分/越界/精度/自动题/HTML/未知字段）全部被拒绝且不产生评分',
    invalidPassed === invalidCases.length && mysqlQuery('SELECT COUNT(*) FROM grading_audit WHERE exam_record_id=' + s1Record) === '0', {
      passed: invalidPassed, total: invalidCases.length, cases: invalidDetails
    })

  const gShort1 = await api('PUT', gradeBase + seed.qById.short.id + '/grade', {
    token: t1.token, body: { score: 12.5, comment: 'A3-1 要点完整，示例清晰。' }
  })
  const gs1 = gShort1.json && gShort1.json.data
  const gs1Short = byQ(gs1, 'short')
  check('教师首次评分 SHORT 12.5：记录 GRADING/NOT_READY，总分重算 42.5，评语与审计落库',
    gShort1.status === 200 && gs1.gradingStatus === 'GRADING' && gs1.releaseStatus === 'NOT_READY' &&
    gs1.pendingManualCount === 2 && Number(gs1.subjectiveScore) === 12.5 && Number(gs1.totalScore) === 42.5 &&
    gs1Short.gradingStatus === 'GRADED_MANUAL' && Number(gs1Short.score) === 12.5 &&
    gs1Short.graderComment === 'A3-1 要点完整，示例清晰。' && gs1Short.gradedBy === teacher1Id &&
    mysqlQuery('SELECT COUNT(*) FROM grading_audit WHERE exam_record_id=' + s1Record + ' AND question_id=' + seed.qById.short.id) === '1', {
      gradingStatus: gs1 && gs1.gradingStatus, releaseStatus: gs1 && gs1.releaseStatus,
      subjectiveScore: gs1 && gs1.subjectiveScore, totalScore: gs1 && gs1.totalScore,
      questionScore: gs1Short && gs1Short.score, comment: gs1Short && gs1Short.graderComment
    })

  const gShortDup = await api('PUT', gradeBase + seed.qById.short.id + '/grade', {
    token: t1.token, body: { score: 12.5, comment: 'A3-1 要点完整，示例清晰。' }
  })
  const auditAfterDup = mysqlQuery('SELECT COUNT(*) FROM grading_audit WHERE exam_record_id=' + s1Record + ' AND question_id=' + seed.qById.short.id)
  check('重复保存相同评分幂等：返回 200 且不新增审计',
    gShortDup.status === 200 && auditAfterDup === '1', { httpStatus: gShortDup.status, auditCount: auditAfterDup })

  const gShortMod = await api('PUT', gradeBase + seed.qById.short.id + '/grade', {
    token: t1.token, body: { score: 11.5, comment: 'A3-1 调整评语：论述略弱。' }
  })
  const auditMod = mysqlQuery('SELECT COUNT(*) FROM grading_audit WHERE exam_record_id=' + s1Record + ' AND question_id=' + seed.qById.short.id)
  check('未发布前修改评分 SHORT 12.5→11.5：总分重算 41.5，审计保留两条',
    gShortMod.status === 200 && Number(gShortMod.json.data.totalScore) === 41.5 &&
    Number(gShortMod.json.data.subjectiveScore) === 11.5 && auditMod === '2', {
      httpStatus: gShortMod.status, totalScore: gShortMod.json && gShortMod.json.data && gShortMod.json.data.totalScore, auditCount: auditMod
    })

  const gMedia1 = await api('PUT', gradeBase + seed.qById.media.id + '/grade', {
    token: t1.token, body: { score: 13.25, comment: 'A3-1 附件清晰，说明到位。' }
  })
  check('MEDIA 题评分 13.25 成功：仍 GRADING/NOT_READY，总分 54.75，待阅卷 1',
    gMedia1.status === 200 && gMedia1.json.data.gradingStatus === 'GRADING' &&
    gMedia1.json.data.releaseStatus === 'NOT_READY' && gMedia1.json.data.pendingManualCount === 1 &&
    Number(gMedia1.json.data.subjectiveScore) === 24.75 && Number(gMedia1.json.data.totalScore) === 54.75, {
      gradingStatus: gMedia1.json && gMedia1.json.data && gMedia1.json.data.gradingStatus,
      subjectiveScore: gMedia1.json && gMedia1.json.data && gMedia1.json.data.subjectiveScore,
      totalScore: gMedia1.json && gMedia1.json.data && gMedia1.json.data.totalScore
    })

  const releaseTooEarly = await api('POST', '/api/exams/' + seed.examMix + '/records/' + s1Record + '/release', { token: t1.token })
  check('人工题未全部评分时单份发布被拒绝（409）', releaseTooEarly.status === 409, {
    httpStatus: releaseTooEarly.status, message: releaseTooEarly.json && releaseTooEarly.json.message
  })

  const gCode1 = await api('PUT', gradeBase + seed.qById.code.id + '/grade', {
    token: t1.token, body: { score: 18.75, comment: 'A3-1 代码逻辑正确，边界完整。' }
  })
  const gc1 = gCode1.json && gCode1.json.data
  check('CODE 题评分 18.75 成功：全部人工题完成，由后端确认 COMPLETED/READY，总分 73.5',
    gCode1.status === 200 && gc1.gradingStatus === 'COMPLETED' && gc1.releaseStatus === 'READY' &&
    gc1.pendingManualCount === 0 && Number(gc1.objectiveScore) === 30 && Number(gc1.subjectiveScore) === 43.5 &&
    Number(gc1.totalScore) === 73.5 &&
    mysqlQuery('SELECT CONCAT_WS("|",grading_status,release_status,total_score) FROM exam_record WHERE id=' + s1Record) === 'COMPLETED|READY|73.50', {
      gradingStatus: gc1 && gc1.gradingStatus, releaseStatus: gc1 && gc1.releaseStatus,
      pendingManualCount: gc1 && gc1.pendingManualCount, subjectiveScore: gc1 && gc1.subjectiveScore, totalScore: gc1 && gc1.totalScore
    })

  // READY but not published: UI list filter sees it, student remains masked
  const listReady = await api('GET', '/api/exams/' + seed.examMix + '/records?gradingStatus=COMPLETED&releaseStatus=READY', { token: t1.token })
  const s1ResultReady = await api('GET', '/api/student/exam-records/' + s1Record + '/result', { token: s1.token })
  const s1ReviewReady = await api('GET', '/api/student/exam-records/' + s1Record + '/review', { token: s1.token })
  check('READY 阶段：列表可按 BACKEND READY 筛选；学生 result 分数仍为 null、review 仍 409',
    listReady.status === 200 && listReady.json.data.records.some((r) => r.recordId === s1Record && r.releaseStatus === 'READY') &&
    s1ResultReady.status === 200 && s1ResultReady.json.data.releaseStatus === 'READY' &&
    s1ResultReady.json.data.totalScore === null && s1ResultReady.json.data.objectiveScore === null &&
    s1ResultReady.json.data.subjectiveScore === null && s1ReviewReady.status === 409, {
      readyListTotal: listReady.json && listReady.json.data && listReady.json.data.total,
      studentReleaseStatus: s1ResultReady.json && s1ResultReady.json.data && s1ResultReady.json.data.releaseStatus,
      studentTotalScore: s1ResultReady.json && s1ResultReady.json.data && s1ResultReady.json.data.totalScore,
      reviewStatus: s1ReviewReady.status
    })

  // ---------- Single release & lock ----------
  const release1 = await api('POST', '/api/exams/' + seed.examMix + '/records/' + s1Record + '/release', { token: t1.token })
  const rel1 = release1.json && release1.json.data
  check('单份发布成绩成功：releaseStatus=PUBLISHED，发布人/时间写入，最终分 73.5',
    release1.status === 200 && rel1.releaseStatus === 'PUBLISHED' && rel1.gradingStatus === 'COMPLETED' &&
    rel1.releasedBy === teacher1Id && !!rel1.releasedAt && Number(rel1.totalScore) === 73.5 &&
    mysqlQuery('SELECT CONCAT_WS("|",release_status,released_by,total_score) FROM exam_record WHERE id=' + s1Record) === 'PUBLISHED|' + teacher1Id + '|73.50', {
      httpStatus: release1.status, releaseStatus: rel1 && rel1.releaseStatus, releasedBy: rel1 && rel1.releasedBy,
      releasedAt: rel1 && rel1.releasedAt, totalScore: rel1 && rel1.totalScore
    })
  const release1Again = await api('POST', '/api/exams/' + seed.examMix + '/records/' + s1Record + '/release', { token: t1.token })
  check('重复单份发布幂等：200 且 releasedAt 不变',
    release1Again.status === 200 && release1Again.json.data.releaseStatus === 'PUBLISHED' &&
    release1Again.json.data.releasedAt === rel1.releasedAt, {
      httpStatus: release1Again.status, releasedAtSame: release1Again.json && release1Again.json.data && release1Again.json.data.releasedAt === rel1.releasedAt
    })
  const gradeAfterPublish = await api('PUT', gradeBase + seed.qById.short.id + '/grade', {
    token: t1.token, body: { score: 15, comment: 'A3-1 发布后试图改分' }
  })
  check('PUBLISHED 后评分锁定：人工评分接口返回 409，数据库成绩保持不变',
    gradeAfterPublish.status === 409 &&
    mysqlQuery('SELECT CONCAT_WS("|",total_score,grading_status,release_status) FROM exam_record WHERE id=' + s1Record) === '73.50|COMPLETED|PUBLISHED', {
      httpStatus: gradeAfterPublish.status, message: gradeAfterPublish.json && gradeAfterPublish.json.message
    })
  const s1ResultPub = await api('GET', '/api/student/exam-records/' + s1Record + '/result', { token: s1.token })
  check('发布后学生1 result 可见最终成绩 73.5（客观 30 + 主观 43.5）',
    s1ResultPub.status === 200 && s1ResultPub.json.data.releaseStatus === 'PUBLISHED' &&
    Number(s1ResultPub.json.data.totalScore) === 73.5 && Number(s1ResultPub.json.data.objectiveScore) === 30 &&
    Number(s1ResultPub.json.data.subjectiveScore) === 43.5, {
      httpStatus: s1ResultPub.status, totalScore: s1ResultPub.json && s1ResultPub.json.data && s1ResultPub.json.data.totalScore
    })

  // ---------- Student2 and Student3 submissions for batch release ----------
  async function submitStudent(student, label, answerPrefix) {
    const started = await api('POST', '/api/student/exams/' + seed.examMix + '/start', { token: student.token })
    const recordId = started.json && started.json.data && started.json.data.recordId
    if (started.status !== 200 || !recordId) {
      throw new Error(label + ' start failed status=' + started.status)
    }
    const uploaded = await uploadFile(student.token, 'IMAGE', 'a3-1-' + label + '.png', 'image/png', pngBytes(label))
    const mediaKey = uploaded.json && uploaded.json.data && uploaded.json.data.fileKey
    if (uploaded.status !== 200 || !mediaKey) {
      throw new Error(label + ' upload failed status=' + uploaded.status + ' body=' + String(uploaded.text || '').slice(0, 200))
    }
    const saved = await api('PUT', '/api/student/exam-records/' + recordId + '/answers', {
      token: student.token,
      body: {
        answers: [
          { questionId: seed.qById.single.id, answer: 'A' },
          { questionId: seed.qById.multiple.id, answer: 'A,C' },
          { questionId: seed.qById.fill.id, answerJson: { blanks: [{ no: 1, value: 'Tomcat' }, { no: 2, value: '8080' }] } },
          { questionId: seed.qById.short.id, answerText: answerPrefix + ' 简答原始答案：教师逐题评分并填写评语，全部人工题完成后由后端确认 READY 再发布成绩。' },
          { questionId: seed.qById.media.id, answerText: answerPrefix + ' 媒体文字说明：附件清晰且说明完整。', attachmentKeys: [mediaKey] },
          { questionId: seed.qById.code.id, answerJson: { language: 'PYTHON' }, answerText: 'def add(a, b):\n    return a + b' }
        ]
      }
    })
    if (saved.status !== 200) {
      throw new Error(label + ' save failed status=' + saved.status + ' body=' + String(saved.text || '').slice(0, 200))
    }
    const submitted = await api('POST', '/api/student/exam-records/' + recordId + '/submit', { token: student.token })
    if (submitted.status !== 200 || !submitted.json || !submitted.json.data || submitted.json.data.status !== 'SUBMITTED') {
      throw new Error(label + ' submit failed status=' + submitted.status + ' body=' + String(submitted.text || '').slice(0, 200))
    }
    return recordId
  }

  const s2Record = await submitStudent(s2, 's2', 'A3-1 学生2')
  const s3Record = await submitStudent(s3, 's3', 'A3-1 学生3')
  artifacts.records.s2 = s2Record
  artifacts.records.s3 = s3Record
  check('学生2与学生3分别完成真实作答并交卷成功（各自独立记录）',
    s2Record > 0 && s3Record > 0 && s2Record !== s3Record && s2Record !== s1Record, { records: artifacts.records })

  const s2Base = '/api/exams/' + seed.examMix + '/records/' + s2Record + '/answers/'
  const gS2Short = await api('PUT', s2Base + seed.qById.short.id + '/grade', { token: t1.token, body: { score: 10, comment: 'A3-1 学生2简答' } })
  const gS2Media = await api('PUT', s2Base + seed.qById.media.id + '/grade', { token: t1.token, body: { score: 12, comment: 'A3-1 学生2媒体' } })
  const gS2Code = await api('PUT', s2Base + seed.qById.code.id + '/grade', { token: t1.token, body: { score: 15, comment: 'A3-1 学生2代码' } })
  check('学生2三道人工题全部评分完成：后端确认 COMPLETED/READY，总分 67',
    gS2Short.status === 200 && gS2Media.status === 200 && gS2Code.status === 200 &&
    gS2Code.json.data.gradingStatus === 'COMPLETED' && gS2Code.json.data.releaseStatus === 'READY' &&
    Number(gS2Code.json.data.totalScore) === 67, {
      statuses: [gS2Short.status, gS2Media.status, gS2Code.status],
      releaseStatus: gS2Code.json && gS2Code.json.data && gS2Code.json.data.releaseStatus,
      totalScore: gS2Code.json && gS2Code.json.data && gS2Code.json.data.totalScore
    })

  const s3Base = '/api/exams/' + seed.examMix + '/records/' + s3Record + '/answers/'
  const gS3Short = await api('PUT', s3Base + seed.qById.short.id + '/grade', { token: t1.token, body: { score: 9, comment: 'A3-1 学生3只评一题' } })
  check('学生3仅评分 1 道人工题：状态 GRADING / NOT_READY，待阅卷 2',
    gS3Short.status === 200 && gS3Short.json.data.gradingStatus === 'GRADING' &&
    gS3Short.json.data.releaseStatus === 'NOT_READY' && gS3Short.json.data.pendingManualCount === 2, {
      gradingStatus: gS3Short.json && gS3Short.json.data && gS3Short.json.data.gradingStatus,
      releaseStatus: gS3Short.json && gS3Short.json.data && gS3Short.json.data.releaseStatus,
      pendingManualCount: gS3Short.json && gS3Short.json.data && gS3Short.json.data.pendingManualCount
    })
  const listGrading = await api('GET', '/api/exams/' + seed.examMix + '/records?gradingStatus=GRADING', { token: t1.token })
  const listReadyBeforeBatch = await api('GET', '/api/exams/' + seed.examMix + '/records?releaseStatus=READY', { token: t1.token })
  const listPublishedBeforeBatch = await api('GET', '/api/exams/' + seed.examMix + '/records?releaseStatus=PUBLISHED', { token: t1.token })
  check('答卷列表状态筛选联动：GRADING 命中学生3、READY 命中学生2、PUBLISHED 命中学生1',
    listGrading.status === 200 && listGrading.json.data.records.some((r) => r.recordId === s3Record) &&
    listReadyBeforeBatch.status === 200 && listReadyBeforeBatch.json.data.records.some((r) => r.recordId === s2Record) &&
    !listReadyBeforeBatch.json.data.records.some((r) => r.recordId === s1Record) &&
    listPublishedBeforeBatch.status === 200 && listPublishedBeforeBatch.json.data.records.some((r) => r.recordId === s1Record), {
      gradingIds: listGrading.json && listGrading.json.data && listGrading.json.data.records.map((r) => r.recordId),
      readyIds: listReadyBeforeBatch.json && listReadyBeforeBatch.json.data && listReadyBeforeBatch.json.data.records.map((r) => r.recordId),
      publishedIds: listPublishedBeforeBatch.json && listPublishedBeforeBatch.json.data && listPublishedBeforeBatch.json.data.records.map((r) => r.recordId)
    })

  // ---------- Batch release (whole exam transaction) ----------
  const batch = await api('POST', '/api/exams/' + seed.examMix + '/release-results', { token: t1.token })
  const br = batch.json && batch.json.data
  const sameIds = (actual, expected) => Array.isArray(actual) && actual.length === expected.length && expected.every((id) => actual.includes(id))
  check('整场批量发布真实返回明细：released=[学生2]、already=[学生1]、skipped=[学生3]',
    batch.status === 200 && br && br.examId === seed.examMix && br.submittedCount === 3 &&
    br.releasedCount === 1 && br.alreadyPublishedCount === 1 && br.skippedPendingCount === 1 &&
    sameIds(br.releasedRecordIds, [s2Record]) && sameIds(br.alreadyPublishedRecordIds, [s1Record]) && sameIds(br.skippedRecordIds, [s3Record]), {
      httpStatus: batch.status, result: br
    })
  const batchAgain = await api('POST', '/api/exams/' + seed.examMix + '/release-results', { token: t1.token })
  check('再次执行整场批量发布幂等：本次发布 0、此前已发布 2、跳过 1',
    batchAgain.status === 200 && batchAgain.json.data.releasedCount === 0 &&
    batchAgain.json.data.alreadyPublishedCount === 2 && batchAgain.json.data.skippedPendingCount === 1, {
      httpStatus: batchAgain.status, result: batchAgain.json && batchAgain.json.data
    })
  const dbBatch = mysqlQuery('SELECT CONCAT_WS("|",id,grading_status,release_status,total_score) FROM exam_record WHERE exam_id=' + seed.examMix + ' ORDER BY id')
  const overviewFinal = await api('GET', '/api/grading/exams', { token: t1.token })
  const ovFinal = (overviewFinal.json && overviewFinal.json.data || []).find((e) => e.examId === seed.examMix)
  check('批量发布后数据库与工作台概览计数一致：3 人已交卷，2 人完成并发布，1 人阅卷中未发布',
    dbBatch === [s1Record + '|COMPLETED|PUBLISHED|73.50', s2Record + '|COMPLETED|PUBLISHED|67.00', s3Record + '|GRADING|NOT_READY|39.00'].join('\n') &&
    ovFinal && ovFinal.submittedCount === 3 && ovFinal.pendingManualCount === 0 && ovFinal.gradingCount === 1 &&
    ovFinal.completedCount === 2 && ovFinal.readyToReleaseCount === 0 && ovFinal.publishedCount === 2 && ovFinal.unreleasedCount === 1, {
      dbBatch, summary: ovFinal
    })
  const s2Result = await api('GET', '/api/student/exam-records/' + s2Record + '/result', { token: s2.token })
  const s3Result = await api('GET', '/api/student/exam-records/' + s3Record + '/result', { token: s3.token })
  check('发布可见性：学生2已发布可见 67 分；学生3未就绪总分仍为 null',
    s2Result.status === 200 && s2Result.json.data.releaseStatus === 'PUBLISHED' && Number(s2Result.json.data.totalScore) === 67 &&
    s3Result.status === 200 && s3Result.json.data.releaseStatus === 'NOT_READY' && s3Result.json.data.totalScore === null, {
      s2Release: s2Result.json && s2Result.json.data && s2Result.json.data.releaseStatus,
      s2Total: s2Result.json && s2Result.json.data && s2Result.json.data.totalScore,
      s3Release: s3Result.json && s3Result.json.data && s3Result.json.data.releaseStatus,
      s3Total: s3Result.json && s3Result.json.data && s3Result.json.data.totalScore
    })

  // ---------- Existing statistics / CSV endpoints used by GradesView ----------
  const stats = await api('GET', '/api/exams/' + seed.examMix + '/statistics', { token: t1.token })
  const st = stats.json && stats.json.data
  check('现有考试统计接口可用（Students/GradesView 联动）：返回真实记录数与题目统计',
    stats.status === 200 && st && st.submittedCount === 3 && st.recordCount >= 3 &&
    Number(st.paperTotalScore) === 80 && Array.isArray(st.questions) && st.questions.length === 6 &&
    st.questions.some((q) => q.type === 'SHORT') && st.questions.some((q) => q.type === 'CODE'), {
      httpStatus: stats.status, submittedCount: st && st.submittedCount, avgScore: st && st.avgScore,
      questionTypes: st && st.questions && st.questions.map((q) => q.type)
    })
  const csv = await download('/api/exams/' + seed.examMix + '/records/export?sortBy=submitTime&order=desc', t1.token)
  const csvText = csv.bytes.toString('utf8')
  check('现有 CSV 导出接口可用：返回 CSV 文件并包含 3 名已交卷学生（与页面导出参数一致）',
    csv.status === 200 && csv.headers.get('content-type') && csv.headers.get('content-type').indexOf('text/csv') >= 0 &&
    csvText.split(/\r?\n/).filter((line) => line.trim()).length >= 4 &&
    csvText.indexOf('A3-1 学生二') >= 0 && csvText.indexOf('A3-1 学生三') >= 0, {
      httpStatus: csv.status, contentType: csv.headers.get('content-type'), bytes: csv.bytes.length,
      lineCount: csvText.split(/\r?\n/).filter((line) => line.trim()).length
    })

  // ---------- Baseline untouched ----------
  const afterOld1 = mysqlQuery('SELECT CONCAT_WS("|",IFNULL(status,""),IFNULL(grading_status,""),IFNULL(release_status,""),IFNULL(total_score,"NULL"),IFNULL(objective_score,"NULL"),IFNULL(subjective_score,"NULL"),IFNULL(released_at,"NULL"),IFNULL(released_by,"NULL")) FROM exam_record WHERE id=1')
  const afterV1Summary = mysqlQuery('SELECT CONCAT_WS("|",COUNT(*),IFNULL(ROUND(SUM(total_score),2),0),IFNULL(SUM(CASE WHEN release_status="PUBLISHED" THEN 1 ELSE 0 END),0)) FROM exam_record WHERE id<=681')
  check('历史记录与 V1 基线数据未被本次验收改变',
    beforeOld1 === afterOld1 && beforeV1Summary === afterV1Summary, { oldRecord1Unchanged: beforeOld1 === afterOld1, v1Unchanged: beforeV1Summary === afterV1Summary })

  artifacts.final = { summary: ovFinal, batchResult: br, records: artifacts.records }
}

const evidence = {
  stage: 'V1.1-A3-1',
  kind: 'real-http-mysql',
  startedAt: new Date().toISOString(),
  checks,
  artifacts
}

main().then(() => {
  evidence.finishedAt = new Date().toISOString()
  evidence.status = 'PASS'
  evidence.summary = { total: checks.length, passed: checks.length, failed: 0 }
  fs.writeFileSync(OUT_FILE, JSON.stringify(sanitizeValue(evidence, 0), null, 2), 'utf8')
  console.log('PASS ' + checks.length + '/' + checks.length)
  console.log('evidence=' + OUT_FILE)
}).catch((error) => {
  evidence.finishedAt = new Date().toISOString()
  evidence.status = 'FAIL'
  evidence.summary = {
    total: checks.length,
    passed: checks.filter((c) => c.status === 'PASS').length,
    failed: checks.filter((c) => c.status === 'FAIL').length
  }
  evidence.error = String(error && error.message ? error.message : error).slice(0, 1600)
  fs.writeFileSync(OUT_FILE, JSON.stringify(sanitizeValue(evidence, 0), null, 2), 'utf8')
  console.error('FAIL: ' + evidence.error)
  console.error('evidence=' + OUT_FILE)
  process.exit(1)
})
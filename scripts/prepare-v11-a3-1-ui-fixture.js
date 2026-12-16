/**
 * A3-1 真实浏览器 UI 验收夹具准备（仅本地开发库 easyexam）
 * 运行：node scripts/prepare-v11-a3-1-ui-fixture.js
 * 输出：docs/evidence/v11-a3-1/ui-fixtures.json（不包含密码/JWT）
 */
const fs = require('fs')
const path = require('path')
const zlib = require('zlib')
const { execFileSync } = require('child_process')

const ROOT = path.resolve(__dirname, '..')
const OUT = path.join(ROOT, 'docs', 'evidence', 'v11-a3-1', 'ui-fixtures.json')
const BASE = process.env.EASYEXAM_BASE_URL || 'http://127.0.0.1:8080'
const MYSQL = 'D:\\mysql-8.0.39\\bin\\mysql.exe'

function loadEnv() {
  const env = {}
  fs.readFileSync(path.join(ROOT, 'scripts', '.env.local'), 'utf8').split(/\r?\n/).forEach((line) => {
    const m = line.match(/^\s*([^#=]+)=(.*)$/)
    if (m) env[m[1].trim()] = m[2].trim()
  })
  return env
}
const env = loadEnv()
const DB_NAME = env.DB_NAME || 'easyexam'

function mysql(sql) {
  return execFileSync(MYSQL, ['-uroot', '--default-character-set=utf8mb4', '-N', '-B', '-D', DB_NAME, '-e', sql], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }).trim()
}
function mysqlRun(sql) {
  execFileSync(MYSQL, ['-uroot', '--default-character-set=utf8mb4', '-N', '-B', '-D', DB_NAME], { input: sql, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 })
}
function hexText(value) {
  const text = String(value ?? '')
  if (!text) return "''"
  return 'CONVERT(0x' + Buffer.from(text, 'utf8').toString('hex') + ' USING utf8mb4)'
}
function hexJson(value) {
  return 'CONVERT(0x' + Buffer.from(JSON.stringify(value), 'utf8').toString('hex') + ' USING utf8mb4)'
}

async function api(method, urlPath, token, body) {
  const headers = {}
  if (token) headers.Authorization = 'Bearer ' + token
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const res = await fetch(BASE + urlPath, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined })
  const text = await res.text()
  let json = null
  try { json = JSON.parse(text) } catch (_) { json = null }
  return { status: res.status, json, text }
}
async function login(username, password) {
  const r = await api('POST', '/api/auth/login', null, { username, password })
  if (r.status !== 200 || !r.json || r.json.code !== 0) throw new Error('登录失败 ' + username + ' HTTP ' + r.status)
  return r.json.data
}

// 生成一张真实有效的 320x180 PNG（用于 MEDIA 附件预览验收，不依赖外部库）
function crc32(buf) {
  let c
  const table = crc32.table || (crc32.table = (() => {
    const t = []
    for (let n = 0; n < 256; n += 1) {
      c = n
      for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1)
      t[n] = c >>> 0
    }
    return t
  })())
  let crc = 0xffffffff
  for (let i = 0; i < buf.length; i += 1) crc = table[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const typeBuf = Buffer.from(type, 'ascii')
  const crcBuf = Buffer.alloc(4)
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0)
  return Buffer.concat([len, typeBuf, data, crcBuf])
}
function makePng(width, height) {
  const raw = Buffer.alloc((width * 3 + 1) * height)
  for (let y = 0; y < height; y += 1) {
    const row = y * (width * 3 + 1)
    raw[row] = 0
    for (let x = 0; x < width; x += 1) {
      const i = row + 1 + x * 3
      const band = (x + y) % 64 < 4 || (x - y + 640) % 80 < 3
      raw[i] = band ? 235 : Math.round(18 + (x / width) * 40)
      raw[i + 1] = band ? 245 : Math.round(105 + (y / height) * 65)
      raw[i + 2] = band ? 255 : Math.round(165 + ((width - x) / width) * 55)
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 2
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
    pngChunk('IEND', Buffer.alloc(0))
  ])
}

async function uploadPng(token, label) {
  const bytes = makePng(320, 180)
  const form = new FormData()
  form.append('file', new Blob([bytes], { type: 'image/png' }), 'A3-1-UI-' + label + '-附件.png')
  const res = await fetch(BASE + '/api/files?kind=IMAGE', { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: form })
  const text = await res.text()
  let json = null
  try { json = JSON.parse(text) } catch (_) { json = null }
  if (res.status !== 200 || !json || !json.data || !json.data.fileKey) throw new Error('上传 UI 图片失败 HTTP ' + res.status + ' ' + text.slice(0, 160))
  return json.data.fileKey
}

function buildExam() {
  const suffix = Date.now().toString().slice(-6)
  const maxQ = Number(mysql('SELECT COALESCE(MAX(id),0) FROM question'))
  const maxPq = Number(mysql('SELECT COALESCE(MAX(id),0) FROM paper_question'))
  const maxP = Number(mysql('SELECT COALESCE(MAX(id),0) FROM paper'))
  const maxE = Number(mysql('SELECT COALESCE(MAX(id),0) FROM exam'))
  const qBase = maxQ + 20
  const pqBase = maxPq + 20
  const pId = maxP + 20
  const eId = maxE + 20
  const teacherId = Number(mysql('SELECT id FROM sys_user WHERE username=' + hexText(env.DEMO_TEACHER_USERNAME)))
  const thirdUsername = 'a3ui_' + suffix + '_s3'

  const questions = [
    {
      key: 'single', id: qBase, type: 'SINGLE', grading: 'AUTO', score: 10,
      content: 'A3-1 UI 单选：Java 中用于定义接口的关键字是？',
      options: [{ key: 'A', text: 'interface' }, { key: 'B', text: 'class' }, { key: 'C', text: 'enum' }, { key: 'D', text: 'record' }],
      answer: 'A', config: null, analysis: 'interface 用于定义接口。'
    },
    {
      key: 'multiple', id: qBase + 1, type: 'MULTIPLE', grading: 'AUTO', score: 10,
      content: 'A3-1 UI 多选：以下属于常见 HTTP 安全响应头的有？',
      options: [{ key: 'A', text: 'X-Content-Type-Options' }, { key: 'B', text: 'Content-Disposition' }, { key: 'C', text: 'X-Frame-Options' }, { key: 'D', text: 'Set-Cookie' }],
      answer: 'A,C', config: null, analysis: 'A 与 C 属于常见安全响应头。'
    },
    {
      key: 'judge', id: qBase + 2, type: 'JUDGE', grading: 'AUTO', score: 5,
      content: 'A3-1 UI 判断：Spring Boot 默认内嵌 Tomcat，默认端口为 8080。',
      options: [{ key: 'T', text: '正确' }, { key: 'F', text: '错误' }],
      answer: 'T', config: null, analysis: 'Spring Boot 默认使用 Tomcat 与 8080 端口。'
    },
    {
      key: 'fill', id: qBase + 3, type: 'FILL', grading: 'AUTO', score: 10,
      content: 'A3-1 UI 填空：Spring Boot 默认内嵌容器是 ______，默认端口是 ______。',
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
      key: 'short', id: qBase + 4, type: 'SHORT', grading: 'MANUAL', score: 15,
      content: 'A3-1 UI 简答：请说明教师人工阅卷与成绩发布的核心步骤。',
      options: [], answer: '', analysis: '人工阅卷参考。',
      config: {
        version: 1,
        referenceAnswer: 'A3-1 UI 参考简答：教师逐题评分并填写评语；全部人工题完成后由后端确认 READY；发布后学生端可见且评分锁定。',
        rubric: 'A3-1 UI 简答评分标准：流程完整性 6 分，安全性说明 5 分，表达 4 分。',
        minWords: 5, maxWords: 300
      }
    },
    {
      key: 'media', id: qBase + 5, type: 'MEDIA', grading: 'MANUAL', score: 15,
      content: 'A3-1 UI 多媒体：请上传图片附件并填写文字说明。',
      options: [], answer: '', analysis: '人工阅卷附件题。',
      config: {
        version: 1,
        instruction: '请上传 1 张图片附件，并填写不少于 5 个字的文字说明。',
        allowedKinds: ['IMAGE', 'AUDIO', 'VIDEO', 'DOC'], maxCount: 3, maxFileSizeMb: 5,
        textRequired: false, maxTextLength: 500,
        referenceAnswer: 'A3-1 UI 媒体参考：附件清晰，文字说明准确。',
        rubric: 'A3-1 UI 媒体评分标准：附件清晰 8 分，说明完整 7 分。'
      }
    },
    {
      key: 'code', id: qBase + 6, type: 'CODE', grading: 'MANUAL', score: 20,
      content: 'A3-1 UI 编程：编写一个返回两个整数之和的方法（仅文本提交，不执行）。',
      options: [], answer: '', analysis: '人工阅卷参考。',
      config: {
        version: 1,
        languages: ['JAVA', 'PYTHON', 'C', 'CPP', 'JAVASCRIPT'],
        starterCode: 'public class Solution {\n    public int add(int a, int b) {\n        return 0;\n    }\n}',
        ioExamples: [{ input: '1 2', output: '3', explanation: '返回两数之和' }],
        referenceAnswer: 'A3-1 UI 代码参考：public int add(int a, int b) { return a + b; }',
        rubric: 'A3-1 UI 代码评分标准：逻辑正确 12 分，边界处理 4 分，可读性 4 分。'
      }
    }
  ]
  const title = 'A3-1 UI真实阅卷验收考试 ' + suffix
  const snapshot = questions.map((q, index) => ({
    questionId: q.id, type: q.type, content: q.content, options: q.options,
    answer: q.answer || '', analysis: q.analysis || '', difficulty: 2,
    score: q.score, sortOrder: index + 1, gradingMode: q.grading, answerConfig: q.config
  }))
  const sql = []
  sql.push('SET NAMES utf8mb4;')
  sql.push('INSERT INTO `question` (`id`,`subject_id`,`type`,`grading_mode`,`content`,`options`,`answer`,`answer_config`,`analysis`,`difficulty`,`default_score`,`creator_id`,`status`) VALUES\n' +
    questions.map((q) => '(' + [
      q.id, 1, "'" + q.type + "'", "'" + q.grading + "'", hexText(q.content),
      q.options.length ? hexJson(q.options) : 'JSON_ARRAY()', hexText(q.answer || ''),
      q.config ? hexJson(q.config) : 'NULL', hexText(q.analysis || ''),
      2, Number(q.score).toFixed(2), teacherId, 1
    ].join(',') + ')').join(',\n') + ';')
  sql.push('INSERT INTO `paper` (`id`,`subject_id`,`title`,`description`,`total_score`,`question_count`,`duration_minutes`,`creator_id`,`status`) VALUES (' +
    [pId, 1, hexText('A3-1 UI真实阅卷验收卷 ' + suffix), hexText('A3-1 真实浏览器验收试卷（七题型）'), '85.00', 7, 60, teacherId, "'PUBLISHED'"].join(',') + ');')
  sql.push('INSERT INTO `paper_question` (`id`,`paper_id`,`question_id`,`score`,`sort_order`) VALUES\n' +
    questions.map((q, index) => '(' + [pqBase + index, pId, q.id, Number(q.score).toFixed(2), index + 1].join(',') + ')').join(',\n') + ';')
  sql.push('INSERT INTO `exam` (`id`,`paper_id`,`subject_id`,`title`,`description`,`paper_snapshot`,`start_time`,`end_time`,`duration_minutes`,`manual_question_count`,`manual_total_score`,`status`,`publisher_id`,`published_at`) VALUES (' +
    [eId, pId, 1, hexText(title), hexText('A3-1 真实浏览器：工作台 / 答卷列表 / 逐题阅卷 / 附件 / CODE / 单份与批量发布 / 成绩与统计联动'),
      hexJson(snapshot), 'DATE_SUB(NOW(), INTERVAL 1 HOUR)', 'DATE_ADD(NOW(), INTERVAL 1 DAY)', 60, 3, '50.00', "'PUBLISHED'", teacherId, 'DATE_SUB(NOW(), INTERVAL 2 HOUR)'].join(',') + ');')
  // 第三个学生：克隆演示学生密码哈希（不落盘明文）
  sql.push('INSERT INTO sys_user (username,password,real_name,role,status) SELECT ' + hexText(thirdUsername) +
    ',password,' + hexText('A3-1 UI学生三') + ',\'STUDENT\',1 FROM sys_user WHERE username=' + hexText(env.DEMO_STUDENT_USERNAME) +
    ' AND NOT EXISTS (SELECT 1 FROM (SELECT id FROM sys_user WHERE username=' + hexText(thirdUsername) + ') t);')
  const fullSql = sql.join('\n') + '\n'
  mysqlRun(fullSql)
  return { suffix, title, examId: eId, paperId: pId, teacherId, thirdUsername, questions }
}

async function main() {
  const exam = buildExam()
  const t1 = await login(env.DEMO_TEACHER_USERNAME, env.DEMO_TEACHER_PASSWORD)
  const s1 = await login(env.DEMO_STUDENT_USERNAME, env.DEMO_STUDENT_PASSWORD)
  const s2 = await login('student02', env.DEMO_STUDENT_PASSWORD)
  const s3 = await login(exam.thirdUsername, env.DEMO_STUDENT_PASSWORD)
  const q = {}
  exam.questions.forEach((item) => { q[item.key] = item })

  async function submitStudent(student, label, code, shortText) {
    const started = await api('POST', '/api/student/exams/' + exam.examId + '/start', student.token)
    if (started.status !== 200 || !started.json || !started.json.data || !started.json.data.recordId) {
      throw new Error(label + ' 开始考试失败 HTTP ' + started.status + ' ' + started.text.slice(0, 160))
    }
    const recordId = started.json.data.recordId
    const fileKey = await uploadPng(student.token, label)
    const saved = await api('PUT', '/api/student/exam-records/' + recordId + '/answers', student.token, {
      answers: [
        { questionId: q.single.id, answer: 'A' },
        { questionId: q.multiple.id, answer: 'A,C' },
        { questionId: q.judge.id, answer: 'T' },
        { questionId: q.fill.id, answerJson: { blanks: [{ no: 1, value: 'Tomcat' }, { no: 2, value: '8080' }] } },
        { questionId: q.short.id, answerText: shortText },
        { questionId: q.media.id, answerText: label + ' 媒体说明：附件清晰，说明完整。', attachmentKeys: [fileKey] },
        { questionId: q.code.id, answerJson: { language: 'JAVA' }, answerText: code }
      ]
    })
    if (saved.status !== 200 || !saved.json || saved.json.code !== 0) {
      throw new Error(label + ' 保存答案失败 HTTP ' + saved.status + ' ' + saved.text.slice(0, 200))
    }
    const submitted = await api('POST', '/api/student/exam-records/' + recordId + '/submit', student.token)
    if (submitted.status !== 200 || !submitted.json || !submitted.json.data || submitted.json.data.status !== 'SUBMITTED') {
      throw new Error(label + ' 交卷失败 HTTP ' + submitted.status + ' ' + submitted.text.slice(0, 200))
    }
    return { recordId, fileKey, username: student.user.username, name: student.user.realName }
  }

  const s1Code = 'public class Solution {\n    public int add(int a, int b) {\n        return a + b;\n    }\n}\n// 安全验收：<script>window.__a3xssExecuted = true</script>'
  const s1Info = await submitStudent(s1, 'A3-1待阅卷学生', s1Code, 'A3-1 UI 学生一简答原始答案：教师逐题评分并填写评语，全部人工题完成后由后端确认 READY 再发布成绩。')
  const s2Info = await submitStudent(s2, 'A3-1待发布学生', 'public class Solution {\n    public int add(int a, int b) {\n        return a + b;\n    }\n}', 'A3-1 UI 学生二简答原始答案：先逐题评分，确认 READY 后再发布成绩，发布后评分锁定。')
  const s3Info = await submitStudent(s3, 'A3-1阅卷中学生', 'def add(a, b):\n    return a + b', 'A3-1 UI 学生三简答原始答案：教师完成部分人工题评分，当前处于阅卷中状态。')

  async function grade(recordId, key, score, comment) {
    const res = await api('PUT', '/api/exams/' + exam.examId + '/records/' + recordId + '/answers/' + q[key].id + '/grade', t1.token, { score, comment })
    if (res.status !== 200 || !res.json || res.json.code !== 0) throw new Error('评分失败 ' + key + ' HTTP ' + res.status + ' ' + res.text.slice(0, 160))
    return res.json.data
  }
  // 学生2：三道人工题完成 → READY
  await grade(s2Info.recordId, 'short', 10, 'A3-1 学生二简答：要点完整。')
  await grade(s2Info.recordId, 'media', 12, 'A3-1 学生二媒体：附件清晰，说明完整。')
  const s2Ready = await grade(s2Info.recordId, 'code', 15, 'A3-1 学生二代码：逻辑正确，可读性良好。')
  if (s2Ready.gradingStatus !== 'COMPLETED' || s2Ready.releaseStatus !== 'READY') {
    throw new Error('学生2未进入 READY：' + JSON.stringify({ gradingStatus: s2Ready.gradingStatus, releaseStatus: s2Ready.releaseStatus }))
  }
  // 学生3：仅评简答题 → GRADING / NOT_READY
  const s3Grading = await grade(s3Info.recordId, 'short', 9, 'A3-1 学生三简答：仅完成简答题评分。')
  if (s3Grading.gradingStatus !== 'GRADING' || s3Grading.releaseStatus !== 'NOT_READY') {
    throw new Error('学生3状态异常：' + JSON.stringify({ gradingStatus: s3Grading.gradingStatus, releaseStatus: s3Grading.releaseStatus }))
  }

  // 真实概览前置校验
  const overview = await api('GET', '/api/grading/exams', t1.token)
  const row = (overview.json && overview.json.data || []).find((item) => item.examId === exam.examId)
  if (!row || row.submittedCount !== 3 || row.pendingManualCount !== 1 || row.gradingCount !== 1 ||
      row.completedCount !== 1 || row.readyToReleaseCount !== 1 || row.publishedCount !== 0) {
    throw new Error('UI 夹具概览计数不符：' + JSON.stringify(row))
  }

  const fixture = {
    capturedAt: new Date().toISOString(),
    note: 'A3-1 真实浏览器验收夹具；仅保存 ID/名称/题目元信息，不包含密码、JWT 或完整 Token。',
    examId: exam.examId,
    examTitle: exam.title,
    paperId: exam.paperId,
    teacherId: exam.teacherId,
    questions: exam.questions.map((item) => ({ key: item.key, id: item.id, type: item.type, score: item.score })),
    qById: q,
    students: { pending: s1Info, ready: s2Info, grading: s3Info },
    initialOverview: row,
    expected: {
      paperTotalScore: 85,
      objectiveScore: 35,
      pending: { gradingStatus: 'PENDING_MANUAL', releaseStatus: 'NOT_READY' },
      ready: { gradingStatus: 'COMPLETED', releaseStatus: 'READY', totalScore: 72 },
      grading: { gradingStatus: 'GRADING', releaseStatus: 'NOT_READY', totalScore: 44 },
      afterS1Graded: { short: 12.5, media: 13.5, code: 18.5, totalScore: 79.5 },
      afterPublish: {
        pending: { gradingStatus: 'COMPLETED', releaseStatus: 'PUBLISHED', totalScore: 79.5 },
        grading: { gradingStatus: 'GRADING', releaseStatus: 'NOT_READY', totalScore: 44 }
      }
    }
  }
  fs.mkdirSync(path.dirname(OUT), { recursive: true })
  fs.writeFileSync(OUT, JSON.stringify(fixture, null, 2), 'utf8')
  console.log(JSON.stringify({ status: 'OK', examId: exam.examId, title: exam.title, records: {
    pending: s1Info.recordId, ready: s2Info.recordId, grading: s3Info.recordId
  }, overview: row, out: path.relative(ROOT, OUT) }, null, 2))
}
main().catch((e) => { console.error(String(e && e.stack || e)); process.exit(1) })
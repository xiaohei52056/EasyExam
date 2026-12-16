// V1.1 A2-PRE-1 学生端七题型后端基础能力：真实 HTTP + 隔离测试库验收脚本
// 用法：node scripts/verify-v11-a2-pre-1.js
// 前置条件：
//   1) 后端连接隔离测试库（默认 easyexam_a2pre1_20261216c，可用环境变量 A2PRE1_DB 覆盖），运行在 127.0.0.1:8080
//   2) 隔离库已执行 01~06 初始化脚本及 logs/a2pre1-seed.sql（七题型种子 + 纯客观填空种子）
// 本脚本不会连接或修改开发库 easyexam。
const fs = require('fs')
const path = require('path')
const { execFileSync } = require('child_process')

const root = path.resolve(__dirname, '..')
const baseApi = 'http://127.0.0.1:8080'
const dbName = process.env.A2PRE1_DB || 'easyexam_a2pre1_20261216c'
const mysql = 'D:\\mysql-8.0.39\\bin\\mysql.exe'
const evidenceDir = path.join(root, 'docs', 'evidence', 'v11-a2-pre-1')
const evidenceFile = path.join(evidenceDir, 'http-results.json')

function loadEnv() {
  const envPath = path.join(root, 'scripts', '.env.local')
  const env = {}
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([^#][^=]*)=(.*)$/)
    if (match) env[match[1].trim()] = match[2].trim()
  }
  return env
}

const env = loadEnv()
const STUDENT_PASSWORD = env.DEMO_STUDENT_PASSWORD
const TEACHER_USERNAME = env.DEMO_TEACHER_USERNAME || 'teacher01'
const TEACHER_PASSWORD = env.DEMO_TEACHER_PASSWORD
const STUDENT1 = env.DEMO_STUDENT_USERNAME || 'student01'
const STUDENT2 = 'student02'

const results = []
let currentTest = null

function assert(condition, message, details) {
  if (!condition) {
    const error = new Error(message)
    error.details = details
    throw error
  }
}

function check(condition, message, details) {
  if (!condition) {
    throw new Error(`${message}${details === undefined ? '' : ' :: ' + JSON.stringify(details)}`)
  }
}

function db(sql) {
  return execFileSync(mysql, ['-uroot', '--default-character-set=utf8mb4', '-N', '-B', '-D', dbName, '-e', sql], {
    encoding: 'utf8'
  }).replace(/\r/g, '').trimEnd()
}

async function api(method, urlPath, { token, body, rawBody, headers = {} } = {}) {
  const finalHeaders = { ...headers }
  if (token) finalHeaders.Authorization = `Bearer ${token}`
  let payload
  if (rawBody !== undefined) {
    payload = rawBody
  } else if (body !== undefined) {
    finalHeaders['Content-Type'] = 'application/json'
    payload = JSON.stringify(body)
  }
  const response = await fetch(`${baseApi}${urlPath}`, { method, headers: finalHeaders, body: payload })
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
    throw new Error(`登录失败 ${username}: HTTP ${response.status}`)
  }
  return { token: response.body.data.token, user: response.body.data.user }
}

async function uploadFile(token, kind, filename, mime, bytes) {
  const form = new FormData()
  form.append('file', new Blob([bytes], { type: mime }), filename)
  const response = await fetch(`${baseApi}/api/files?kind=${encodeURIComponent(kind)}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form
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

async function runTest(id, name, fn) {
  currentTest = { id, name, passed: false, checks: [], details: {} }
  try {
    const detail = await fn()
    currentTest.passed = true
    if (detail) currentTest.details = detail
  } catch (error) {
    currentTest.error = error.message
    if (error.details !== undefined) currentTest.errorDetails = error.details
  }
  results.push(currentTest)
  console.log(`${currentTest.passed ? 'PASS' : 'FAIL'} ${id} ${name}${currentTest.error ? ' :: ' + currentTest.error : ''}`)
}

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nWQAAAAASUVORK5CYII=',
  'base64'
)

async function main() {
  const context = {}

  await runTest('T01', '学生/教师真实登录与角色边界', async () => {
    const teacher = await login(TEACHER_USERNAME, TEACHER_PASSWORD)
    const student1 = await login(STUDENT1, STUDENT_PASSWORD)
    const student2 = await login(STUDENT2, STUDENT_PASSWORD)
    check(teacher.user.role === 'TEACHER', '教师角色不正确', teacher.user)
    check(student1.user.role === 'STUDENT' && student2.user.role === 'STUDENT', '学生角色不正确')
    context.teacher = teacher
    context.student1 = student1
    context.student2 = student2
    const forbidden = await api('GET', '/api/student/history', { token: teacher.token })
    check(forbidden.status === 403, '教师访问学生接口应 403', forbidden.status)
    return { teacher: teacher.user.username, student1: student1.user.username, student2: student2.user.username, teacherStudentApiStatus: forbidden.status }
  })

  await runTest('T02', '旧 V1.0 考试历史、成绩与详情可访问（兼容）', async () => {
    const history = await api('GET', '/api/student/history?page=1&size=20', { token: context.student1.token })
    check(history.status === 200, 'history 状态应为 200', history.status)
    const legacy = history.body.data.records.find((item) => item.recordId === 1)
    check(!!legacy, 'history 应包含 V1.0 种子记录 1')
    check(Number(legacy.totalScore) === 80, '旧记录总分应为 80', legacy)
    check(legacy.releaseStatus === 'PUBLISHED' && legacy.gradingStatus === 'AUTO_COMPLETED', '旧记录状态应为已发布/自动完成', legacy)

    const result = await api('GET', '/api/student/exam-records/1/result', { token: context.student1.token })
    check(result.status === 200 && Number(result.body.data.totalScore) === 80, '旧 result 应为 80', result.body)
    check(result.body.data.hasManualQuestions === false, '旧 result 不应标记人工题')

    const review = await api('GET', '/api/student/exam-records/1/review', { token: context.student1.token })
    check(review.status === 200, '旧 review 应为 200', review.status)
    check(review.body.data.questions.length === 5, '旧 review 应有 5 题', review.body.data.questions?.length)
    check(review.body.data.releaseStatus === 'PUBLISHED', '旧 review 发布状态应兼容为 PUBLISHED')
    check(review.body.data.questions[0].correctAnswer === 'B', '旧 review 应保留标准答案展示（V1.0 行为）')
    return { legacyHistoryTotal: legacy.totalScore, legacyReleaseStatus: legacy.releaseStatus, legacyReviewQuestions: review.body.data.questions.length }
  })

  await runTest('T03', '七题型考试读取/开始：DTO 白名单投影与初始发布状态安全', async () => {
    const detail = await api('GET', '/api/student/exams/101', { token: context.student1.token })
    check(detail.status === 200 && detail.body.data.state === 'AVAILABLE', '考试 101 详情应可参加', detail.body)
    const start = await api('POST', '/api/student/exams/101/start', { token: context.student1.token })
    check(start.status === 200, '开始七题型考试应 200', start.status)
    const paper = start.body.data
    check(paper.questions.length === 7, '七题型试卷应有 7 题', paper.questions.length)
    const types = paper.questions.map((q) => q.type)
    for (const type of ['SINGLE', 'MULTIPLE', 'JUDGE', 'FILL', 'SHORT', 'MEDIA', 'CODE']) {
      check(types.includes(type), `缺少题型 ${type}`, types)
    }
    const rawText = start.text
    for (const secret of ['SECRET_SHORT_REF', 'SECRET_SHORT_RUBRIC', 'SECRET_MEDIA_REF', 'SECRET_MEDIA_RUBRIC', 'SECRET_CODE_REF', 'SECRET_CODE_RUBRIC']) {
      check(!rawText.includes(secret), `开始考试响应泄漏机密内容 ${secret}`)
    }
    for (const forbiddenKey of ['acceptAnswers', 'referenceAnswer', 'rubric', 'storedPath']) {
      check(!rawText.includes(`"${forbiddenKey}"`), `开始考试响应包含禁止字段 ${forbiddenKey}`)
    }
    const fill = paper.questions.find((q) => q.type === 'FILL')
    check(fill.answerConfig.blankCount === 2 && fill.answerConfig.blanks.length === 2, 'FILL 安全配置应包含 blankCount/blanks', fill.answerConfig)
    check(fill.gradingMode === 'AUTO' && fill.gradingStatus === 'AUTO_GRADED', 'FILL 应为自动阅卷题型', fill)
    const short = paper.questions.find((q) => q.type === 'SHORT')
    check(short.answerConfig.minWords === 2 && short.answerConfig.maxWords === 50 && short.answerConfig.maxLength === 5000, 'SHORT 安全配置不正确', short.answerConfig)
    check(short.gradingMode === 'MANUAL' && short.gradingStatus === 'PENDING_MANUAL', 'SHORT 应为人工阅卷题型', short)
    const media = paper.questions.find((q) => q.type === 'MEDIA')
    check(media.answerConfig.allowedKinds.join(',') === 'IMAGE' && media.answerConfig.maxCount === 2, 'MEDIA 安全配置不正确', media.answerConfig)
    const code = paper.questions.find((q) => q.type === 'CODE')
    check(code.answerConfig.languages.join(',') === 'JAVA,PYTHON' && code.answerConfig.maxLength === 20000, 'CODE 安全配置不正确', code.answerConfig)

    const recordId = paper.recordId
    context.record1 = recordId
    const dbRow = db(`SELECT grading_status, release_status, IFNULL(released_at,'NULL'), subjective_score FROM exam_record WHERE id=${recordId}`).split('\t')
    check(dbRow[0] === 'PENDING_MANUAL' && dbRow[1] === 'NOT_READY' && dbRow[2] === 'NULL' && Number(dbRow[3]) === 0, '含人工题新记录初始状态不安全', dbRow)
    const answerRows = db(`SELECT question_type, grading_status FROM answer_record WHERE exam_record_id=${recordId} ORDER BY question_id`).split('\n')
    check(answerRows.length === 7, '应为 7 条初始答题记录', answerRows.length)
    check(answerRows.filter((line) => line.endsWith('\tPENDING_MANUAL')).length === 3, '3 道人工题初始应为 PENDING_MANUAL', answerRows)
    check(answerRows.filter((line) => line.endsWith('\tAUTO_GRADED')).length === 4, '4 道客观题初始应为 AUTO_GRADED', answerRows)
    return { recordId, questionCount: paper.questions.length, types, dbInitialState: dbRow, answerRows }
  })

  await runTest('T04', '学生不能读取/修改其他学生的考试记录', async () => {
    const otherRecord = context.record1
    const paper = await api('GET', `/api/student/exam-records/${otherRecord}`, { token: context.student2.token })
    check(paper.status === 404, 'student02 读取 student01 试卷应 404', paper.status)
    const result = await api('GET', `/api/student/exam-records/${otherRecord}/result`, { token: context.student2.token })
    check(result.status === 404, 'student02 读取 student01 成绩应 404', result.status)
    const review = await api('GET', `/api/student/exam-records/${otherRecord}/review`, { token: context.student2.token })
    check(review.status === 404, 'student02 读取 student01 详情应 404', review.status)
    const save = await api('PUT', `/api/student/exam-records/${otherRecord}/answers`, {
      token: context.student2.token,
      body: { answers: [{ questionId: 101, answer: 'A' }] }
    })
    check(save.status === 404, 'student02 修改 student01 答题应 404', save.status)
    return { paperStatus: paper.status, resultStatus: result.status, reviewStatus: review.status, saveStatus: save.status }
  })

  await runTest('T05', '七题型答案保存：七类字段分别落库，MEDIA 附件绑定 TEMP→BOUND', async () => {
    const upload = await uploadFile(context.student1.token, 'IMAGE', 'a2pre1-shot.png', 'image/png', PNG_1X1)
    check(upload.status === 200 && upload.body.data.fileKey, '上传 PNG 应成功', upload.body)
    const key1 = upload.body.data.fileKey
    context.key1 = key1
    check(upload.body.data.status === 'TEMP', '上传后应为 TEMP', upload.body.data)

    const save = await api('PUT', `/api/student/exam-records/${context.record1}/answers`, {
      token: context.student1.token,
      body: {
        answers: [
          { questionId: 101, answer: 'B' },
          { questionId: 102, answer: 'B,C' },
          { questionId: 103, answer: 'T' },
          { questionId: 104, answerJson: { blanks: [{ no: 1, value: ' spring   boot ' }, { no: 2, value: ' 自动阅卷 ' }] } },
          { questionId: 105, answerText: '  Vue 3 使用 Proxy 实现响应式。  ' },
          { questionId: 106, answerText: '页面截图说明', attachmentKeys: [key1] },
          { questionId: 107, answerText: 'public class Main {}', answerJson: { language: 'JAVA' } }
        ]
      }
    })
    check(save.status === 200, '七题型批量保存应成功', save.body)
    check(save.body.data.answeredCount === 7 && save.body.data.unansweredCount === 0, '保存结果计数不正确', save.body.data)
    const saved = save.body.data.answers
    check(saved.length === 7, '应返回 7 条保存结果')
    const fillSaved = saved.find((item) => item.questionId === 104)
    check(fillSaved.answerJson.blanks.length === 2 && fillSaved.answerJson.blanks[0].no === 1, 'FILL 保存应规范化空结构', fillSaved)
    const shortSaved = saved.find((item) => item.questionId === 105)
    check(shortSaved.answerText === 'Vue 3 使用 Proxy 实现响应式。', 'SHORT 应 trim 后保存', shortSaved)
    const mediaSaved = saved.find((item) => item.questionId === 106)
    check(mediaSaved.attachmentKeys[0] === key1, 'MEDIA 保存结果应含附件 key', mediaSaved)
    const codeSaved = saved.find((item) => item.questionId === 107)
    check(codeSaved.answerJson.language === 'JAVA' && codeSaved.answerText === 'public class Main {}', 'CODE 应保存语言与文本', codeSaved)

    const fillDb = db(`SELECT answer, answer_text, grading_status, answer_json FROM answer_record WHERE exam_record_id=${context.record1} AND question_id=104`)
    check(fillDb.split('\t')[2] === 'AUTO_GRADED', 'FILL 应为 AUTO_GRADED', fillDb)
    const shortDb = db(`SELECT answer_text, grading_status, score FROM answer_record WHERE exam_record_id=${context.record1} AND question_id=105`).split('\t')
    check(shortDb[0] === 'Vue 3 使用 Proxy 实现响应式。' && shortDb[1] === 'PENDING_MANUAL' && Number(shortDb[2]) === 0, 'SHORT 落库不正确', shortDb)
    const codeDb = db(`SELECT answer_text, answer_json, grading_status FROM answer_record WHERE exam_record_id=${context.record1} AND question_id=107`).split('\t')
    check(codeDb[2] === 'PENDING_MANUAL' && codeDb[1].includes('JAVA'), 'CODE 落库不正确', codeDb)
    const mediaDb = db(`SELECT grading_status, answer_text, answer_json FROM answer_record WHERE exam_record_id=${context.record1} AND question_id=106`).split('\t')
    check(mediaDb[0] === 'PENDING_MANUAL' && mediaDb[1] === '页面截图说明' && mediaDb[2].includes(key1), 'MEDIA 落库不正确', mediaDb)
    const attach = db(`SELECT ar.question_id, ar.answer_record_id, f.status, f.bound_record_id, f.bound_question_id, f.uploader_id FROM answer_attachment ar JOIN file_object f ON f.id=ar.file_id WHERE ar.exam_record_id=${context.record1}`).split('\t')
    check(attach[0] === '106' && attach[2] === 'BOUND' && attach[3] === String(context.record1) && attach[4] === '106' && attach[5] === '2', '附件绑定记录不正确', attach)

    const paper = await api('GET', `/api/student/exam-records/${context.record1}`, { token: context.student1.token })
    check(paper.status === 200, '恢复答题应 200', paper.status)
    const mediaQ = paper.body.data.questions.find((q) => q.questionId === 106)
    check(mediaQ.answered === true && mediaQ.attachments.length === 1 && mediaQ.attachments[0].fileKey === key1, '恢复答题应返回本人附件元数据', mediaQ)
    check(!paper.text.includes('storedPath'), '恢复答题不应返回存储路径')
    return { key1, answeredCount: save.body.data.answeredCount, attachment: attach, mediaAttachmentView: mediaQ.attachments[0] }
  })

  await runTest('T06', '非法答案受控 400，且不破坏已保存答案', async () => {
    const invalidCases = [
      ['FILL 混用 answer 与 answerJson', { answers: [{ questionId: 104, answer: 'legacy', answerJson: { blanks: [{ no: 1, value: 'x' }] } }] }],
      ['FILL 未知字段', { answers: [{ questionId: 104, answerJson: { blanks: [], score: 100 } }] }],
      ['FILL 重复空号', { answers: [{ questionId: 104, answerJson: { blanks: [{ no: 1, value: 'a' }, { no: 1, value: 'b' }] } }] }],
      ['FILL 越界空号', { answers: [{ questionId: 104, answerJson: { blanks: [{ no: 3, value: 'x' }] } }] }],
      ['SINGLE 夹带 score 控制字段', { answers: [{ questionId: 101, answer: 'B', score: 100 }] }],
      ['顶层夹带 totalScore', { answers: [{ questionId: 101, answer: 'B' }], totalScore: 100 }],
      ['SHORT 混用 answer', { answers: [{ questionId: 105, answer: 'x' }] }],
      ['SHORT 夹带附件', { answers: [{ questionId: 105, answerText: '文本', attachmentKeys: [context.key1] }] }],
      ['CODE 不允许的语言', { answers: [{ questionId: 107, answerText: 'x', answerJson: { language: 'CPP' } }] }],
      ['MEDIA 仅文字无附件', { answers: [{ questionId: 106, answerText: '只有文字', attachmentKeys: [] }] }],
      ['MEDIA 重复附件 key', { answers: [{ questionId: 106, answerText: 'x', attachmentKeys: [context.key1, context.key1] }] }],
      ['MEDIA 夹带 answerJson', { answers: [{ questionId: 106, answerText: 'x', answerJson: {}, attachmentKeys: [context.key1] }] }]
    ]
    const statuses = []
    for (const [label, body] of invalidCases) {
      const resp = await api('PUT', `/api/student/exam-records/${context.record1}/answers`, { token: context.student1.token, body })
      check(resp.status === 400, `${label} 应返回 400`, { status: resp.status, body: resp.body })
      statuses.push({ label, status: resp.status, message: resp.body?.message })
    }
    // 校验原有答案未被破坏：FILL 仍是两根完整空答案，SHORT 仍为原文本，MEDIA 仍绑定 key1。
    const paper = await api('GET', `/api/student/exam-records/${context.record1}`, { token: context.student1.token })
    const fillQ = paper.body.data.questions.find((q) => q.questionId === 104)
    check(fillQ.answered === true && fillQ.answerJson.blanks[0].value.includes('spring') && fillQ.answerJson.blanks[1].value.includes('自动阅卷'), '非法请求破坏了 FILL 原答案', fillQ)
    const shortQ = paper.body.data.questions.find((q) => q.questionId === 105)
    check(shortQ.answerText === 'Vue 3 使用 Proxy 实现响应式。', '非法请求破坏了 SHORT 原答案', shortQ)
    const mediaQ = paper.body.data.questions.find((q) => q.questionId === 106)
    check(mediaQ.attachments.length === 1 && mediaQ.attachments[0].fileKey === context.key1, '非法请求破坏了 MEDIA 绑定', mediaQ)
    const count = Number(db(`SELECT COUNT(*) FROM answer_attachment WHERE exam_record_id=${context.record1}`))
    check(count === 1, '非法请求不应新增/删除附件绑定', count)
    return { statuses, attachmentCount: count }
  })

  await runTest('T07', '学生不能绑他人文件；附件读取/删除权限与替换策略', async () => {
    const start2 = await api('POST', '/api/student/exams/101/start', { token: context.student2.token })
    check(start2.status === 200, 'student02 开始考试应 200', start2.status)
    context.record2 = start2.body.data.recordId
    const crossBind = await api('PUT', `/api/student/exam-records/${context.record2}/answers`, {
      token: context.student2.token,
      body: { answers: [{ questionId: 106, answerText: '试图绑定他人文件', attachmentKeys: [context.key1] }] }
    })
    check(crossBind.status === 404, '绑定他人文件应 404', { status: crossBind.status, body: crossBind.body })
    const crossCount = Number(db(`SELECT COUNT(*) FROM answer_attachment WHERE exam_record_id=${context.record2}`))
    check(crossCount === 0, '跨用户绑定失败后不应产生附件绑定记录', crossCount)
    const crossAnswer = Number(db(`SELECT COUNT(*) FROM answer_record WHERE exam_record_id=${context.record2} AND question_id=106 AND (answer_text IS NOT NULL OR answer_json IS NOT NULL)`))
    check(crossAnswer === 0, '跨用户绑定失败不应写入答案', crossAnswer)

    const ownerRead = await fetch(`${baseApi}/api/files/${context.key1}`, { headers: { Authorization: `Bearer ${context.student1.token}` } })
    check(ownerRead.status === 200 && Buffer.from(await ownerRead.arrayBuffer()).equals(PNG_1X1), '学生本人应可读取自己已绑定附件')
    const otherRead = await fetch(`${baseApi}/api/files/${context.key1}`, { headers: { Authorization: `Bearer ${context.student2.token}` } })
    check(otherRead.status === 404, '其他学生读取附件应 404', otherRead.status)
    const teacherRead = await fetch(`${baseApi}/api/files/${context.key1}`, { headers: { Authorization: `Bearer ${context.teacher.token}` } })
    check(teacherRead.status === 404, '教师读取学生附件本阶段仍应 404（未放开）', teacherRead.status)
    const deleteBound = await api('DELETE', `/api/files/${context.key1}`, { token: context.student1.token })
    check(deleteBound.status === 409, '已绑定附件学生不能删除，应 409', { status: deleteBound.status, body: deleteBound.body })

    // 上传第二个 TEMP 文件并替换 MEDIA 附件：旧附件回退 TEMP 并清空 bound_*，不物理删除，不影响其他题。
    const upload2 = await uploadFile(context.student1.token, 'IMAGE', 'a2pre1-shot-2.png', 'image/png', PNG_1X1)
    check(upload2.status === 200, '上传第二个 PNG 应成功', upload2.body)
    const key2 = upload2.body.data.fileKey
    context.key2 = key2
    const replace = await api('PUT', `/api/student/exam-records/${context.record1}/answers`, {
      token: context.student1.token,
      body: { answers: [{ questionId: 106, answerText: '替换后的说明', attachmentKeys: [key2] }] }
    })
    check(replace.status === 200, '替换 MEDIA 附件应成功', replace.body)
    const attachRows = db(`SELECT f.file_key, f.status, IFNULL(f.bound_record_id,'NULL'), ar.question_id FROM answer_attachment ar JOIN file_object f ON f.id=ar.file_id WHERE ar.exam_record_id=${context.record1}`).split('\n')
    check(attachRows.length === 1 && attachRows[0].startsWith(key2 + '\tBOUND\t' + context.record1 + '\t106'), '替换后应只有新附件绑定', attachRows)
    const oldFileRow = db(`SELECT status, IFNULL(bound_record_id,'NULL'), IFNULL(bound_question_id,'NULL') FROM file_object WHERE file_key='${context.key1}'`).split('\t')
    check(oldFileRow[0] === 'TEMP' && oldFileRow[1] === 'NULL' && oldFileRow[2] === 'NULL', '旧附件应回退 TEMP 并清空绑定字段', oldFileRow)
    const oldRead = await fetch(`${baseApi}/api/files/${context.key1}`, { headers: { Authorization: `Bearer ${context.student1.token}` } })
    check(oldRead.status === 200, '替换后旧附件仍应由本人可读（未物理删除）', oldRead.status)
    const newDeleteBound = await api('DELETE', `/api/files/${key2}`, { token: context.student1.token })
    check(newDeleteBound.status === 409, '新绑定附件同样不可删除', newDeleteBound.status)
    return { record2: context.record2, crossBindStatus: crossBind.status, ownerReadStatus: ownerRead.status, otherReadStatus: otherRead.status, teacherReadStatus: teacherRead.status, deleteBoundStatus: deleteBound.status, key2, oldFileRow, attachRows }
  })

  await runTest('T08', '含人工题交卷：客观分内部计算、人工题待阅卷、result/history 脱敏、review 409', async () => {
    const submit = await api('POST', `/api/student/exam-records/${context.record1}/submit`, { token: context.student1.token })
    check(submit.status === 200, '交卷应 200', { status: submit.status, body: submit.body })
    const data = submit.body.data
    check(data.status === 'SUBMITTED', '状态应为 SUBMITTED', data.status)
    check(data.totalScore === null && data.objectiveScore === null && data.subjectiveScore === null, '未发布 result 不应泄露分数', data)
    check(data.correctCount === null && data.wrongCount === null && data.unansweredCount === null, '未发布 result 不应泄露计数', data)
    check(data.questionCount === 7 && data.gradingStatus === 'PENDING_MANUAL' && data.releaseStatus === 'NOT_READY' && data.hasManualQuestions === true, '未发布 result 状态字段不正确', data)
    check(!submit.text.includes('SECRET_') && !submit.text.includes('correctAnswer'), '交卷响应不应包含标准答案/机密内容')

    const dbRow = db(`SELECT status, grading_status, release_status, IFNULL(released_at,'NULL'), objective_score, subjective_score, total_score, correct_count, wrong_count, unanswered_count FROM exam_record WHERE id=${context.record1}`).split('\t')
    check(dbRow[0] === 'SUBMITTED' && dbRow[1] === 'PENDING_MANUAL' && dbRow[2] === 'NOT_READY' && dbRow[3] === 'NULL', '数据库交卷发布状态不安全', dbRow)
    check(Number(dbRow[4]) === 20 && Number(dbRow[5]) === 0 && Number(dbRow[6]) === 20, '客观题内部得分应为 20.00，主观 0', dbRow)
    const manualRows = db(`SELECT question_id, grading_status, score, is_correct FROM answer_record WHERE exam_record_id=${context.record1} AND question_id IN (105,106,107) ORDER BY question_id`).split('\n')
    check(manualRows.length === 3 && manualRows.every((line) => {
      const parts = line.split('\t')
      return parts[1] === 'PENDING_MANUAL' && Number(parts[2]) === 0 && Number(parts[3]) === 0
    }), '三道人工题应保持 PENDING_MANUAL / 0 分 / 未判对', manualRows)
    const fillRow = db(`SELECT score, is_correct, grading_status FROM answer_record WHERE exam_record_id=${context.record1} AND question_id=104`).split('\t')
    check(Number(fillRow[0]) === 5 && Number(fillRow[1]) === 1 && fillRow[2] === 'AUTO_GRADED', 'FILL 全对应得 5 分', fillRow)

    const result = await api('GET', `/api/student/exam-records/${context.record1}/result`, { token: context.student1.token })
    check(result.status === 200 && result.body.data.totalScore === null && result.body.data.releaseStatus === 'NOT_READY', 'result 应 200 且脱敏', result.body)
    const history = await api('GET', '/api/student/history?page=1&size=20', { token: context.student1.token })
    const hist = history.body.data.records.find((item) => item.recordId === context.record1)
    check(!!hist && hist.totalScore === null && hist.objectiveScore === null && hist.releaseStatus === 'NOT_READY', 'history 应脱敏', hist)
    const review = await api('GET', `/api/student/exam-records/${context.record1}/review`, { token: context.student1.token })
    check(review.status === 409, '未发布 review 应返回明确 409', { status: review.status, body: review.body })
    check(review.body?.message?.includes('成绩尚未开放'), 'review 409 消息应明确', review.body)
    check(!review.text.includes('SECRET_') && !review.text.includes('correctAnswer') && !review.text.includes('questions'), '未发布 review 不应泄露题目/答案')
    return { submitStatus: data.status, resultMasked: { totalScore: data.totalScore, objectiveScore: data.objectiveScore, correctCount: data.correctCount }, gradingStatus: data.gradingStatus, releaseStatus: data.releaseStatus, dbRow, manualRows, fillRow, reviewStatus: review.status, reviewMessage: review.body?.message }
  })

  await runTest('T09', '纯客观 FILL + 选择题交卷：自动发布、FILL 部分分与已发布详情', async () => {
    const start = await api('POST', '/api/student/exams/102/start', { token: context.student1.token })
    check(start.status === 200 && start.body.data.questions.length === 2, '开始纯客观考试应成功', start.body)
    const recordId = start.body.data.recordId
    context.record3 = recordId
    const startRow = db(`SELECT grading_status, release_status, IFNULL(released_at,'NULL') FROM exam_record WHERE id=${recordId}`).split('\t')
    check(startRow[0] === 'AUTO_COMPLETED' && startRow[1] === 'PUBLISHED' && startRow[2] === 'NULL', '纯客观开始即应显式写入 AUTO_COMPLETED+PUBLISHED', startRow)

    const save = await api('PUT', `/api/student/exam-records/${recordId}/answers`, {
      token: context.student1.token,
      body: {
        answers: [
          { questionId: 101, answer: 'B' },
          { questionId: 104, answerJson: { blanks: [{ no: 1, value: ' spring   boot ' }, { no: 2, value: '错误' }] } }
        ]
      }
    })
    check(save.status === 200 && save.body.data.answeredCount === 2, '纯客观保存应成功', save.body)
    const submit = await api('POST', `/api/student/exam-records/${recordId}/submit`, { token: context.student1.token })
    check(submit.status === 200, '纯客观交卷应 200', submit.body)
    const data = submit.body.data
    check(data.status === 'SUBMITTED' && data.gradingStatus === 'AUTO_COMPLETED' && data.releaseStatus === 'PUBLISHED', '纯客观交卷状态不正确', data)
    check(Number(data.objectiveScore) === 30 && Number(data.totalScore) === 30 && Number(data.subjectiveScore) === 0, '纯客观总分应为 30.00（20 + 部分分 10）', data)
    check(data.correctCount === 1 && data.wrongCount === 1 && data.unansweredCount === 0, '纯客观计数应正确 1/1/0', data)
    check(data.hasManualQuestions === false, '纯客观不应标记人工题')
    const dbRow = db(`SELECT grading_status, release_status, objective_score, subjective_score, total_score, IFNULL(released_at,'NULL'), submit_time FROM exam_record WHERE id=${recordId}`).split('\t')
    check(dbRow[0] === 'AUTO_COMPLETED' && dbRow[1] === 'PUBLISHED' && Number(dbRow[2]) === 30 && Number(dbRow[4]) === 30 && dbRow[5] !== 'NULL' && dbRow[5] === dbRow[6], '纯客观交卷数据库状态不正确', dbRow)
    const fillRow = db(`SELECT score, is_correct, grading_status FROM answer_record WHERE exam_record_id=${recordId} AND question_id=104`).split('\t')
    check(Number(fillRow[0]) === 10 && Number(fillRow[1]) === 0 && fillRow[2] === 'AUTO_GRADED', 'FILL 部分分应为 10.00 且未判全对', fillRow)

    const result = await api('GET', `/api/student/exam-records/${recordId}/result`, { token: context.student1.token })
    check(result.status === 200 && Number(result.body.data.totalScore) === 30 && result.body.data.releaseStatus === 'PUBLISHED', '纯客观 result 应可查已发布成绩', result.body)
    const review = await api('GET', `/api/student/exam-records/${recordId}/review`, { token: context.student1.token })
    check(review.status === 200, '已发布纯客观 review 应 200', review.status)
    const fillReview = review.body.data.questions.find((q) => q.questionType === 'FILL')
    check(fillReview.blankResults.length === 2 && fillReview.blankResults[0].correct === true && fillReview.blankResults[1].correct === false, 'FILL 详情应展示逐空判定', fillReview)
    check(fillReview.blankResults[0].acceptedAnswers.includes('Spring Boot'), '已发布 FILL 详情应返回可接受答案', fillReview.blankResults[0])
    return { recordId, startRow, totalScore: data.totalScore, correctCount: data.correctCount, wrongCount: data.wrongCount, dbRow, fillRow, reviewStatus: review.status }
  })

  await runTest('T10', '重复交卷幂等：不重复阅卷、不重复写库、结果一致', async () => {
    const start = await api('POST', '/api/student/exams/102/start', { token: context.student2.token })
    check(start.status === 200, 'student02 开始纯客观考试应成功', start.body)
    const recordId = start.body.data.recordId
    context.record4 = recordId
    const save = await api('PUT', `/api/student/exam-records/${recordId}/answers`, {
      token: context.student2.token,
      body: {
        answers: [
          { questionId: 101, answer: 'B' },
          { questionId: 104, answerJson: { blanks: [{ no: 1, value: 'Spring Boot' }, { no: 2, value: '自动阅卷' }] } }
        ]
      }
    })
    check(save.status === 200, 'student02 保存应成功', save.body)
    const first = await api('POST', `/api/student/exam-records/${recordId}/submit`, { token: context.student2.token })
    check(first.status === 200 && Number(first.body.data.totalScore) === 40 && first.body.data.correctCount === 2, '首次交卷应得 40 分/2 题正确', first.body)
    const row1 = db(`SELECT status, grading_status, release_status, objective_score, total_score, submit_time, updated_at, correct_count, wrong_count, unanswered_count FROM exam_record WHERE id=${recordId}`)
    await new Promise((resolve) => setTimeout(resolve, 1100))
    const second = await api('POST', `/api/student/exam-records/${recordId}/submit`, { token: context.student2.token })
    check(second.status === 200 && Number(second.body.data.totalScore) === 40 && second.body.data.correctCount === 2, '重复交卷结果应一致', second.body)
    check(second.body.data.submitTime === first.body.data.submitTime && second.body.data.status === first.body.data.status, '重复交卷 submitTime/status 应一致', { first: first.body.data, second: second.body.data })
    const row2 = db(`SELECT status, grading_status, release_status, objective_score, total_score, submit_time, updated_at, correct_count, wrong_count, unanswered_count FROM exam_record WHERE id=${recordId}`)
    check(row1 === row2, '重复交卷不应重复更新 exam_record', { row1, row2 })
    const answerCount = Number(db(`SELECT COUNT(*) FROM answer_record WHERE exam_record_id=${recordId}`))
    check(answerCount === 2, '重复交卷不应产生重复答题记录', answerCount)
    const answerScores = db(`SELECT question_id, score, is_correct FROM answer_record WHERE exam_record_id=${recordId} ORDER BY question_id`)
    return { recordId, totalScore: first.body.data.totalScore, submitTime: first.body.data.submitTime, dbRowBefore: row1, dbRowAfter: row2, answerCount, answerScores }
  })

  await runTest('T11', '考试结束后的边界：已交卷后保存被锁定', async () => {
    const locked = await api('PUT', `/api/student/exam-records/${context.record1}/answers`, {
      token: context.student1.token,
      body: { answers: [{ questionId: 101, answer: 'A' }] }
    })
    check(locked.status === 409, '已交卷后保存应 409', { status: locked.status, body: locked.body })
    check(locked.body?.message?.includes('已交卷'), '应明确提示已交卷锁定', locked.body)
    return { status: locked.status, message: locked.body?.message }
  })

  await runTest('T12', '最终数据库审计：开发库隔离与状态汇总', async () => {
    check(dbName !== 'easyexam', '验收脚本禁止连接开发库 easyexam')
    const summary = db(`SELECT COUNT(*), SUM(release_status='PUBLISHED'), SUM(release_status='NOT_READY') FROM exam_record WHERE exam_id IN (101,102)`)
    const attachments = db(`SELECT COUNT(*), SUM(status='BOUND') FROM file_object`)
    return { database: dbName, examRecordSummary: summary, fileObjects: attachments }
  })

  const passed = results.filter((r) => r.passed).length
  const failed = results.length - passed
  const payload = {
    task: 'V1.1 A2-PRE-1 学生端七题型后端基础能力',
    executedAt: new Date().toISOString(),
    database: dbName,
    total: results.length,
    passed,
    failed,
    results
  }
  fs.mkdirSync(evidenceDir, { recursive: true })
  fs.writeFileSync(evidenceFile, JSON.stringify(payload, null, 2), 'utf8')
  console.log(`\nTOTAL ${results.length}, PASS ${passed}, FAIL ${failed}`)
  console.log(`EVIDENCE ${evidenceFile}`)
  if (failed > 0) process.exit(1)
}

main().catch((error) => {
  console.error('FATAL', error)
  process.exit(2)
})
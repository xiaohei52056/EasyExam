/**
 * A2-5 真实微信开发者工具 UI 验收夹具准备（仅本地开发库 easyexam）
 * 用法：node scripts/prepare-v11-a2-5-ui-fixture.js
 * 输出：docs/evidence/v11-a2-5/ui-fixtures.json（不包含密码/JWT）
 */
const fs = require('fs')
const path = require('path')
const { execFileSync } = require('child_process')

const ROOT = path.resolve(__dirname, '..')
const OUT = path.join(ROOT, 'docs', 'evidence', 'v11-a2-5', 'ui-fixtures.json')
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
const DB_NAME = 'easyexam'

function mysql(sql) {
  return execFileSync(MYSQL, ['-uroot', '--default-character-set=utf8mb4', '-N', '-B', '-D', DB_NAME, '-e', sql], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }).trim()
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
  return r.json.data.token
}

async function uploadPng(token) {
  const bytes = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('A2-5 UI media fixture', 'utf8')])
  const form = new FormData()
  form.append('file', new Blob([bytes], { type: 'image/png' }), 'a2-5-ui-media.png')
  const res = await fetch(BASE + '/api/files?kind=IMAGE', { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: form })
  const text = await res.text()
  let json = null
  try { json = JSON.parse(text) } catch (_) { json = null }
  if (res.status !== 200 || !json || !json.data || !json.data.fileKey) throw new Error('上传夹具图片失败 HTTP ' + res.status + ' ' + text.slice(0, 160))
  return json.data.fileKey
}

async function main() {
  const suffix = Date.now().toString().slice(-6)
  // 从最近一次 A2-5 HTTP 七题型考试的混合试卷复制一场全新考试
  const source = env.A25_UI_SOURCE_EXAM || mysql("SELECT id FROM exam WHERE title LIKE '%七题型混合验收考试%' ORDER BY id DESC LIMIT 1")
  if (!source) throw new Error('缺少可复制的七题型混合考试来源')
  const title = 'A2-5 真实UI恢复验收考试 ' + suffix
  const escapedTitle = title.replace(/'/g, "''")
  mysql("INSERT INTO exam (paper_id,subject_id,title,description,paper_snapshot,start_time,end_time,duration_minutes,manual_question_count,manual_total_score,status,publisher_id,published_at) SELECT paper_id,subject_id,'" + escapedTitle + "',description,paper_snapshot,DATE_SUB(NOW(), INTERVAL 10 MINUTE),DATE_ADD(NOW(), INTERVAL 1 DAY),30,manual_question_count,manual_total_score,'PUBLISHED',publisher_id,DATE_SUB(NOW(), INTERVAL 20 MINUTE) FROM exam WHERE id=" + Number(source))
  const examId = Number(mysql("SELECT id FROM exam WHERE title='" + escapedTitle + "' LIMIT 1"))

  const s1 = await login('student01', env.DEMO_STUDENT_PASSWORD)
  const s2 = await login('student02', env.DEMO_STUDENT_PASSWORD)
  const start1 = await api('POST', '/api/student/exams/' + examId + '/start', s1)
  if (start1.status !== 200 || !start1.json || start1.json.code !== 0) throw new Error('student01 开始 UI 考试失败 HTTP ' + start1.status)
  const recordId = start1.json.data.recordId
  const qByType = {}
  start1.json.data.questions.forEach((q) => { qByType[q.type] = q.questionId })
  const fileKey = await uploadPng(s1)
  const save = await api('PUT', '/api/student/exam-records/' + recordId + '/answers', s1, {
    answers: [
      { questionId: qByType.SINGLE, answer: 'A' },
      { questionId: qByType.FILL, answerJson: { blanks: [{ no: 1, value: 'Tomcat' }] } },
      { questionId: qByType.MEDIA, answerText: 'UI 夹具：服务端已绑定附件与文字说明', attachmentKeys: [fileKey] },
      { questionId: qByType.SHORT, answerText: '服务端已保存简答答案，供恢复与答题卡状态核验。' }
    ]
  })
  if (save.status !== 200 || !save.json || save.json.code !== 0) throw new Error('夹具初稿保存失败 HTTP ' + save.status)

  const start2 = await api('POST', '/api/student/exams/' + examId + '/start', s2)
  if (start2.status !== 200 || !start2.json || start2.json.code !== 0) throw new Error('student02 超时夹具开始失败 HTTP ' + start2.status)
  const timeoutRecordId = start2.json.data.recordId

  const fixture = {
    capturedAt: new Date().toISOString(),
    note: 'A2-5 真实 UI 夹具；密码/JWT 不落盘。',
    student: { username: 'student01' },
    timeoutStudent: { username: 'student02' },
    examId,
    examTitle: title,
    recordId,
    timeoutRecordId,
    qByType,
    mediaFileKey: fileKey,
    initialAnswers: { single: 'A', fillBlank1: 'Tomcat', mediaText: 'UI 夹具：服务端已绑定附件与文字说明', short: '服务端已保存简答答案，供恢复与答题卡状态核验。' }
  }
  fs.mkdirSync(path.dirname(OUT), { recursive: true })
  fs.writeFileSync(OUT, JSON.stringify(fixture, null, 2), 'utf8')
  console.log(JSON.stringify({ status: 'OK', examId, recordId, timeoutRecordId, qByType, out: path.relative(ROOT, OUT) }, null, 2))
}
main().catch((e) => { console.error(String(e && e.stack || e)); process.exit(1) })
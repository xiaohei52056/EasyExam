/**
 * EasyExam V1.1 A2-4 学生成绩结果与详情页面自动化验证
 * 运行：node scripts/verify-v11-a2-4.js
 *
 * 使用 mock wx/Page/API 验证状态判定、未发布隔离、分页/刷新/错误、七题型渲染模型、
 * MEDIA 鉴权下载、409 清空旧数据、401 跳转与按钮防重；真实 HTTP / 微信开发者工具证据另见 docs/evidence/v11-a2-4/。
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..')
const MP = path.join(ROOT, 'easyexam-miniprogram')
const EVIDENCE_DIR = path.join(ROOT, 'docs', 'evidence', 'v11-a2-4')
const EVIDENCE_FILE = path.join(EVIDENCE_DIR, 'automated-results.json')

const results = []
const startedAt = new Date().toISOString()

function assert(condition, message) {
  if (!condition) {
    throw new Error(message || 'assertion failed')
  }
}

function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    throw new Error((message || 'assertEqual failed') + ': expected=' + JSON.stringify(expected) + ', actual=' + JSON.stringify(actual))
  }
}

function readMp(rel) {
  return fs.readFileSync(path.join(MP, rel), 'utf8')
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function flushTimes(count) {
  let p = Promise.resolve()
  for (let i = 0; i < count; i += 1) {
    p = p.then(() => new Promise((resolve) => setImmediate(resolve)))
  }
  return p
}

function deferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function businessError(statusCode, message) {
  const err = new Error(message || ('HTTP ' + statusCode))
  err.statusCode = statusCode
  err.businessMessage = message || ''
  return err
}

function networkError(message) {
  const err = new Error(message || '网络连接失败，请检查网络或服务是否可用')
  err.network = true
  return err
}

function clearMpCache() {
  Object.keys(require.cache).forEach((key) => {
    if (key.indexOf(MP) === 0) {
      delete require.cache[key]
    }
  })
}

// ---------------------------------------------------------------------------
// Mock wx / Page environment
// ---------------------------------------------------------------------------

function createCtx() {
  const calls = {
    request: [],
    downloadFile: [],
    navigateTo: [],
    redirectTo: [],
    switchTab: [],
    reLaunch: [],
    toast: [],
    previewImage: [],
    openDocument: [],
    previewMedia: [],
    stopPullDownRefresh: 0
  }
  const storage = {}
  const ctx = {
    calls,
    storage,
    requestResponder: null,
    downloadResponder: null,
    pages: [{ route: 'pages/review/review' }],
    app: { globalData: { apiBaseUrl: 'http://127.0.0.1:8080' } }
  }
  function callComplete(obj) {
    if (obj && typeof obj.complete === 'function') {
      obj.complete({})
    }
  }
  ctx.wx = {
    getStorageSync(key) {
      return storage[key]
    },
    setStorageSync(key, value) {
      storage[key] = value
    },
    removeStorageSync(key) {
      delete storage[key]
    },
    request(obj) {
      calls.request.push({ url: obj.url, method: obj.method, header: Object.assign({}, obj.header || {}) })
      if (ctx.requestResponder) {
        ctx.requestResponder(obj)
      }
    },
    downloadFile(obj) {
      calls.downloadFile.push({ url: obj.url, header: Object.assign({}, obj.header || {}) })
      if (ctx.downloadResponder) {
        ctx.downloadResponder(obj)
      }
    },
    navigateTo(obj) {
      calls.navigateTo.push(obj.url)
      callComplete(obj)
    },
    redirectTo(obj) {
      calls.redirectTo.push(obj.url)
      callComplete(obj)
    },
    switchTab(obj) {
      calls.switchTab.push(obj.url)
      callComplete(obj)
    },
    reLaunch(obj) {
      calls.reLaunch.push(obj.url)
      callComplete(obj)
    },
    showToast(obj) {
      calls.toast.push(obj.title)
    },
    stopPullDownRefresh() {
      calls.stopPullDownRefresh += 1
    },
    previewImage(obj) {
      calls.previewImage.push(obj)
    },
    openDocument(obj) {
      calls.openDocument.push(obj)
      callComplete(obj)
    },
    previewMedia(obj) {
      calls.previewMedia.push(obj)
      callComplete(obj)
    },
    createInnerAudioContext() {
      return {
        src: '',
        onError() {},
        play() {},
        destroy() {}
      }
    }
  }
  return ctx
}

let currentCtx = null

function applyGlobals(ctx) {
  currentCtx = ctx
  global.wx = ctx.wx
  global.getApp = () => ctx.app
  global.getCurrentPages = () => ctx.pages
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

function loadPage(relPath, apiOverrides, ctx) {
  clearMpCache()
  applyGlobals(ctx || createCtx())
  const api = require(path.join(MP, 'utils', 'api.js'))
  Object.keys(apiOverrides || {}).forEach((key) => {
    api[key] = apiOverrides[key]
  })
  let config = null
  global.Page = (pageConfig) => {
    config = pageConfig
  }
  require(path.join(MP, relPath))
  if (!config) {
    throw new Error(relPath + ' 未注册 Page()')
  }
  return instantiate(config)
}

function prepareLoggedIn(ctx, token) {
  ctx.storage.easyexam_token = token || 'test-token'
  ctx.storage.easyexam_user = { id: 2, username: 'student01', realName: '测试学生', role: 'STUDENT' }
  ctx.pages = [{ route: 'pages/review/review' }]
}

// ---------------------------------------------------------------------------
// Fixtures (match real StudentResult / StudentExamDetail / StudentReviewDetail)
// ---------------------------------------------------------------------------

const EXAM_DETAIL_MIXED = {
  examId: 299,
  title: '软件工程期末考试',
  totalScore: 80,
  questionCount: 7,
  startTime: '2026-12-16T09:00:00',
  endTime: '2026-12-16T11:00:00'
}

const EXAM_DETAIL_PURE = {
  examId: 300,
  title: 'Vue 基础客观题测验',
  totalScore: 20,
  questionCount: 3,
  startTime: '2026-12-16T09:00:00',
  endTime: '2026-12-16T11:00:00'
}

function purePublishedResult(overrides) {
  return Object.assign({
    recordId: 704,
    examId: 300,
    examTitle: 'Vue 基础客观题测验',
    status: 'SUBMITTED',
    startTime: '2026-12-16 09:00:00',
    deadline: '2026-12-16 11:00:00',
    submitTime: '2026-12-16 09:30:12',
    objectiveScore: 20,
    subjectiveScore: 0,
    totalScore: 20,
    correctCount: 2,
    wrongCount: 1,
    unansweredCount: 0,
    questionCount: 3,
    gradingStatus: 'AUTO_COMPLETED',
    releaseStatus: 'PUBLISHED',
    hasManualQuestions: false
  }, overrides || {})
}

function mixedPendingResult(overrides) {
  return Object.assign({
    recordId: 801,
    examId: 299,
    examTitle: '软件工程期末考试',
    status: 'SUBMITTED',
    startTime: '2026-12-16 09:00:00',
    deadline: '2026-12-16 11:00:00',
    submitTime: '2026-12-16 09:50:00',
    objectiveScore: null,
    subjectiveScore: null,
    totalScore: null,
    correctCount: null,
    wrongCount: null,
    unansweredCount: null,
    questionCount: 7,
    gradingStatus: 'PENDING_MANUAL',
    releaseStatus: 'NOT_READY',
    hasManualQuestions: true
  }, overrides || {})
}

function mixedGradingResult(overrides) {
  return mixedPendingResult(Object.assign({
    gradingStatus: 'GRADING',
    releaseStatus: 'NOT_READY'
  }, overrides || {}))
}

function mixedReadyResult(overrides) {
  return mixedPendingResult(Object.assign({
    gradingStatus: 'COMPLETED',
    releaseStatus: 'READY'
  }, overrides || {}))
}

function mixedPublishedResult(overrides) {
  return Object.assign({
    recordId: 700,
    examId: 299,
    examTitle: '软件工程期末考试',
    status: 'SUBMITTED',
    startTime: '2026-12-16 09:00:00',
    deadline: '2026-12-16 11:00:00',
    submitTime: '2026-12-16 09:45:30',
    objectiveScore: 30,
    subjectiveScore: 43.5,
    totalScore: 73.5,
    correctCount: 4,
    wrongCount: 2,
    unansweredCount: 1,
    questionCount: 7,
    gradingStatus: 'COMPLETED',
    releaseStatus: 'PUBLISHED',
    hasManualQuestions: true
  }, overrides || {})
}

function makeSevenTypeReview() {
  return {
    recordId: 700,
    examId: 299,
    examTitle: '软件工程期末考试',
    studentName: '李同学',
    totalScore: 80,
    earnedScore: 73.5,
    correctCount: 4,
    wrongCount: 2,
    unansweredCount: 1,
    questionCount: 7,
    submitTime: '2026-12-16 09:45:30',
    reviewStatus: 'COMPLETED',
    subjectiveScore: 43.5,
    gradingStatus: 'COMPLETED',
    releaseStatus: 'PUBLISHED',
    questions: [
      {
        questionId: 257,
        questionNo: 1,
        questionType: 'SINGLE',
        questionContent: 'Java 中用于定义接口的关键字是？',
        options: [
          { key: 'A', text: 'interface' },
          { key: 'B', text: 'class' },
          { key: 'C', text: 'enum' }
        ],
        studentAnswer: 'A',
        correctAnswer: 'A',
        isCorrect: true,
        earnedScore: 10,
        totalScore: 10,
        analysis: 'interface 用于定义接口。',
        answerStatus: 'CORRECT',
        gradingMode: 'AUTO',
        answerText: null,
        answerJson: null,
        attachments: [],
        blankResults: null,
        gradingStatus: 'AUTO_GRADED',
        graderComment: null,
        gradedAt: null
      },
      {
        questionId: 258,
        questionNo: 2,
        questionType: 'MULTIPLE',
        questionContent: '以下属于 HTTP 安全相关响应头的有？',
        options: [
          { key: 'A', text: 'X-Content-Type-Options' },
          { key: 'B', text: 'Content-Disposition' },
          { key: 'C', text: 'X-Frame-Options' },
          { key: 'D', text: 'Set-Cookie' }
        ],
        studentAnswer: 'A',
        correctAnswer: 'A,C',
        isCorrect: false,
        earnedScore: 0,
        totalScore: 10,
        analysis: 'A 与 C 属于常见安全响应头。',
        answerStatus: 'WRONG',
        gradingMode: 'AUTO',
        answerText: null,
        answerJson: null,
        attachments: [],
        blankResults: null,
        gradingStatus: 'AUTO_GRADED',
        graderComment: null,
        gradedAt: null
      },
      {
        questionId: 259,
        questionNo: 3,
        questionType: 'JUDGE',
        questionContent: 'HTTP 状态码 409 表示请求与当前资源状态冲突。',
        options: [],
        studentAnswer: 'T',
        correctAnswer: 'true',
        isCorrect: true,
        earnedScore: 5,
        totalScore: 5,
        analysis: '409 为冲突状态码。',
        answerStatus: 'CORRECT',
        gradingMode: 'AUTO',
        answerText: null,
        answerJson: null,
        attachments: [],
        blankResults: null,
        gradingStatus: 'AUTO_GRADED',
        graderComment: null,
        gradedAt: null
      },
      {
        questionId: 260,
        questionNo: 4,
        questionType: 'FILL',
        questionContent: 'Spring Boot 默认容器是 ____，默认端口是 ____。',
        options: [],
        studentAnswer: '空1：Tomcat；空2：8081',
        correctAnswer: '空1：Tomcat / Spring Boot；空2：8080',
        isCorrect: false,
        earnedScore: 0,
        totalScore: 10,
        analysis: 'Tomcat / 8080。',
        answerStatus: 'WRONG',
        gradingMode: 'AUTO',
        answerText: null,
        answerJson: { blanks: [{ no: 1, value: 'Tomcat' }, { no: 2, value: '8081' }] },
        attachments: [],
        blankResults: [
          { no: 1, studentValue: 'Tomcat', correct: true, acceptedAnswers: ['Tomcat', 'Spring Boot'] },
          { no: 2, studentValue: '8081', correct: false, acceptedAnswers: ['8080'] }
        ],
        gradingStatus: 'AUTO_GRADED',
        graderComment: null,
        gradedAt: null
      },
      {
        questionId: 261,
        questionNo: 5,
        questionType: 'SHORT',
        questionContent: '请简述人工阅卷与成绩发布流程。',
        options: [],
        studentAnswer: '第一行：教师逐题评分。\n  第二行：全部完成后发布成绩。',
        correctAnswer: '教师逐题评分，全部人工题完成后发布，学生发布后可见。',
        isCorrect: true,
        earnedScore: 15,
        totalScore: 15,
        analysis: '人工阅卷参考。',
        answerStatus: 'CORRECT',
        gradingMode: 'MANUAL',
        answerText: '第一行：教师逐题评分。\n  第二行：全部完成后发布成绩。',
        answerJson: null,
        attachments: [],
        blankResults: null,
        gradingStatus: 'GRADED_MANUAL',
        graderComment: '条理清晰，要点完整。',
        gradedAt: '2026-12-16 10:20:00'
      },
      {
        questionId: 262,
        questionNo: 6,
        questionType: 'MEDIA',
        questionContent: '请上传系统截图并说明。',
        options: [],
        studentAnswer: '界面截图说明',
        correctAnswer: '截图清晰且说明完整。',
        isCorrect: true,
        earnedScore: 15,
        totalScore: 15,
        analysis: '人工阅卷附件。',
        answerStatus: 'CORRECT',
        gradingMode: 'MANUAL',
        answerText: '界面截图说明',
        answerJson: { attachmentKeys: ['f_a2_media_key_01'] },
        attachments: [
          {
            fileKey: 'f_a2_media_key_01',
            kind: 'IMAGE',
            originalName: 'a2-4-screen.png',
            contentType: 'image/png',
            sizeBytes: 2048
          }
        ],
        blankResults: null,
        gradingStatus: 'GRADED_MANUAL',
        graderComment: '附件清晰。',
        gradedAt: '2026-12-16 10:21:00'
      },
      {
        questionId: 263,
        questionNo: 7,
        questionType: 'CODE',
        questionContent: '编写函数返回两数之和。',
        options: [],
        studentAnswer: 'def add(a, b):\n    return a + b',
        correctAnswer: 'def add(a, b):\n    return a + b',
        isCorrect: true,
        earnedScore: 18.5,
        totalScore: 20,
        analysis: '人工阅卷参考。',
        answerStatus: 'CORRECT',
        gradingMode: 'MANUAL',
        answerText: 'def add(a, b):\n    return a + b',
        answerJson: { language: 'PYTHON' },
        attachments: [],
        blankResults: null,
        gradingStatus: 'GRADED_MANUAL',
        graderComment: '实现正确。',
        gradedAt: '2026-12-16 10:22:00'
      }
    ]
  }
}

// ---------------------------------------------------------------------------
// Test registration
// ---------------------------------------------------------------------------

const tests = []
function test(name, fn) {
  tests.push({ name, fn })
}

function loadScoreModule() {
  clearMpCache()
  return require(path.join(MP, 'utils', 'score.js'))
}

// ===== 1. score decoration: four states =====
test('score: 状态A 纯客观题已发布视图模型', () => {
  const score = loadScoreModule()
  const vm = score.decorateResult(purePublishedResult(), EXAM_DETAIL_PURE)
  assertEqual(vm.published, true)
  assertEqual(vm.isPurePublished, true)
  assertEqual(vm.isMixedPublished, false)
  assertEqual(vm.totalScoreText, '20')
  assertEqual(vm.showFullScore, true)
  assertEqual(vm.fullScoreText, '20')
  assertEqual(vm.showCorrectCount, true)
  assertEqual(vm.correctCountText, '2')
  assertEqual(vm.scoreStateLabel, '已发布')
  assertEqual(vm.canViewReview, true)
  assertEqual(vm.canViewScoreDetail, true)
  assertEqual(vm.submitTimeText, '2026-12-16 09:30')
})

test('score: 状态B 待阅卷不暴露任何分数（含后端异常带分数防御）', () => {
  const score = loadScoreModule()
  const vm = score.decorateResult(mixedPendingResult({ totalScore: 99, objectiveScore: 88, subjectiveScore: 11, correctCount: 7 }), EXAM_DETAIL_MIXED)
  assertEqual(vm.published, false)
  assertEqual(vm.isWaitingManual, true)
  assertEqual(vm.scoreStateLabel, '待阅卷')
  assertEqual(vm.stage.title, '等待教师阅卷')
  assertEqual(vm.stage.description.indexOf('主观题需要教师评分'), 0)
  assertEqual(vm.totalScoreText, '')
  assertEqual(vm.fullScoreText, '')
  assertEqual(vm.showFullScore, false)
  assertEqual(vm.correctCountText, '')
  assertEqual(vm.showCorrectCount, false)
  assertEqual(vm.canViewReview, false)
  assertEqual(vm.canViewScoreDetail, false)
  const serialized = JSON.stringify(vm)
  assert(serialized.indexOf('"totalScoreText":"99"') === -1, '未发布不得输出 totalScore')
  assert(serialized.indexOf('"correctCountText":"7"') === -1, '未发布不得输出 correctCount')
})

test('score: 部分人工题已评分 GRADING 不暴露分数', () => {
  const score = loadScoreModule()
  const vm = score.decorateResult(mixedGradingResult({ totalScore: 55.25 }), EXAM_DETAIL_MIXED)
  assertEqual(vm.published, false)
  assertEqual(vm.isGrading, true)
  assertEqual(vm.scoreStateLabel, '阅卷中')
  assertEqual(vm.stage.title, '教师正在阅卷')
  assert(vm.stage.description.indexOf('部分主观题已评分') >= 0)
  assertEqual(vm.totalScoreText, '')
  assertEqual(JSON.stringify(vm).indexOf('55.25'), -1)
})

test('score: 状态C READY 未发布仅显示待发布且无分数', () => {
  const score = loadScoreModule()
  const vm = score.decorateResult(mixedReadyResult({ totalScore: 60 }), EXAM_DETAIL_MIXED)
  assertEqual(vm.published, false)
  assertEqual(vm.isWaitingRelease, true)
  assertEqual(vm.scoreStateLabel, '待发布')
  assertEqual(vm.stage.title, '阅卷已完成，等待成绩发布')
  assert(vm.stage.description.indexOf('教师尚未开放成绩') >= 0)
  assertEqual(vm.totalScoreText, '')
  assertEqual(JSON.stringify(vm).indexOf('60'), -1)
})

test('score: 状态D 混合已发布展示真实总分/满分', () => {
  const score = loadScoreModule()
  const vm = score.decorateResult(mixedPublishedResult(), EXAM_DETAIL_MIXED)
  assertEqual(vm.published, true)
  assertEqual(vm.isMixedPublished, true)
  assertEqual(vm.totalScoreText, '73.5')
  assertEqual(vm.fullScoreText, '80')
  assertEqual(vm.showFullScore, true)
  assertEqual(vm.scoreStateLabel, '已发布')
})

test('score: PUBLISHED 但分数缺失时保守按未开放，不显示 0 分', () => {
  const score = loadScoreModule()
  const vm = score.decorateResult(purePublishedResult({ totalScore: null }), EXAM_DETAIL_PURE)
  assertEqual(vm.published, false)
  assertEqual(vm.isNotOpen, true)
  assertEqual(vm.totalScoreText, '')
  assertEqual(vm.scoreStateLabel, '成绩尚未开放')
})

test('score: 成绩详情展示后端总分与分项，不在前端求和', () => {
  const score = loadScoreModule()
  const raw = mixedPublishedResult({ totalScore: 88, objectiveScore: 30, subjectiveScore: 40 })
  const vm = score.decorateScoreDetail(raw, EXAM_DETAIL_MIXED)
  assertEqual(vm.published, true)
  assertEqual(vm.totalScoreText, '88')
  assertEqual(vm.fullScoreText, '80')
  assertEqual(vm.showObjectiveScore, true)
  assertEqual(vm.objectiveScoreText, '30')
  assertEqual(vm.showSubjectiveScore, true)
  assertEqual(vm.subjectiveScoreText, '40')
  assertEqual(vm.questionCountText, '7')
  assertEqual(vm.examTimeText, '2026-12-16 09:00 至 2026-12-16 11:00')
  assertEqual(vm.submitTimeText, '2026-12-16 09:45')
})

test('score: 纯客观成绩详情不展示人工题得分行', () => {
  const score = loadScoreModule()
  const vm = score.decorateScoreDetail(purePublishedResult(), EXAM_DETAIL_PURE)
  assertEqual(vm.showObjectiveScore, true)
  assertEqual(vm.objectiveScoreText, '20')
  assertEqual(vm.showSubjectiveScore, false)
  assertEqual(vm.subjectiveScoreText, '')
})

test('score: 未发布成绩详情无总分/分项/满分', () => {
  const score = loadScoreModule()
  ;[mixedPendingResult(), mixedGradingResult(), mixedReadyResult()].forEach((raw) => {
    const vm = score.decorateScoreDetail(raw, EXAM_DETAIL_MIXED)
    assertEqual(vm.published, false)
    assertEqual(vm.totalScoreText, '')
    assertEqual(vm.showFullScore, false)
    assertEqual(vm.fullScoreText, '')
    assertEqual(vm.showObjectiveScore, false)
    assertEqual(vm.objectiveScoreText, '')
    assertEqual(vm.showSubjectiveScore, false)
    assertEqual(vm.subjectiveScoreText, '')
    assertEqual(vm.canViewReview, false)
  })
})

test('score: 成绩列表装饰：未发布 null 不转 0，已发布显示真实分数', () => {
  const score = loadScoreModule()
  const pending = score.decorateHistoryRecord(mixedPendingResult())
  assertEqual(pending.published, false)
  assertEqual(pending.scoreText, '')
  assertEqual(pending.stage.label, '待阅卷')
  assert(pending.actionLabel.indexOf('处理进度') >= 0)
  const published = score.decorateHistoryRecord(purePublishedResult())
  assertEqual(published.published, true)
  assertEqual(published.scoreText, '20')
  assertEqual(published.stage.label, '已发布')
  assert(published.actionLabel.indexOf('成绩详情') >= 0)
})

// ===== 2. Seven-type review decoration =====
test('review: 七题型视图模型完整且字段白名单安全', () => {
  const score = loadScoreModule()
  const review = score.decorateReview(makeSevenTypeReview())
  assertEqual(review.published, true)
  assertEqual(review.questions.length, 7)
  assertEqual(review.earnedScoreText, '73.5')
  assertEqual(review.totalScoreText, '80')
  assertEqual(review.showScore, true)
  const types = review.questions.map((q) => q.questionType).join(',')
  assertEqual(types, 'SINGLE,MULTIPLE,JUDGE,FILL,SHORT,MEDIA,CODE')
  const labels = review.questions.map((q) => q.typeLabel).join(',')
  assertEqual(labels, '单选题,多选题,判断题,填空题,简答题,多媒体题,编程题')
  const serialized = JSON.stringify(review)
  ;['storedPath', 'gradedBy', 'rubric', 'referenceAnswer', 'uploaderId', 'storageProvider'].forEach((field) => {
    assertEqual(serialized.indexOf(field), -1, 'viewModel must not contain ' + field)
  })
})

test('review: SINGLE/MULTIPLE/JUDGE 选项标记与答案格式化', () => {
  const score = loadScoreModule()
  const review = score.decorateReview(makeSevenTypeReview())
  const single = review.questions[0]
  assertEqual(single.options.length, 3)
  assertEqual(single.options[0].selected, true)
  assertEqual(single.options[0].correct, true)
  assertEqual(single.studentAnswerText, 'A. interface')
  assertEqual(single.correctAnswerText, 'A. interface')
  assertEqual(single.statusText, '正确')
  const multiple = review.questions[1]
  assertEqual(multiple.options[0].selected, true)
  assertEqual(multiple.options[0].correct, true)
  assertEqual(multiple.options[2].selected, false)
  assertEqual(multiple.options[2].correct, true)
  assertEqual(multiple.studentAnswerText, 'A. X-Content-Type-Options')
  assertEqual(multiple.correctAnswerText, 'A. X-Content-Type-Options、C. X-Frame-Options')
  assertEqual(multiple.statusText, '错误')
  const judge = review.questions[2]
  assertEqual(judge.hasOptions, false)
  assertEqual(judge.studentAnswerText, '正确')
  assertEqual(judge.correctAnswerText, '正确')
})

test('review: FILL 逐空对应、标准答案与空白显示', () => {
  const score = loadScoreModule()
  const review = score.decorateReview(makeSevenTypeReview())
  const fill = review.questions[3]
  assertEqual(fill.isFill, true)
  assertEqual(fill.hasFillRows, true)
  assertEqual(fill.fillRows.length, 2)
  assertEqual(fill.fillRows[0].label, '第 1 空')
  assertEqual(fill.fillRows[0].studentDisplay, 'Tomcat')
  assertEqual(fill.fillRows[0].correctLabel, '正确')
  assertEqual(fill.fillRows[0].acceptedText, 'Tomcat / Spring Boot')
  assertEqual(fill.fillRows[1].label, '第 2 空')
  assertEqual(fill.fillRows[1].studentDisplay, '8081')
  assertEqual(fill.fillRows[1].correctLabel, '错误')
  assertEqual(fill.fillRows[1].acceptedText, '8080')
  const rows = score.decorateFillRows([
    { no: 1, studentValue: '   ', correct: false, acceptedAnswers: ['A'] },
    { no: 2, studentValue: '', correct: false, acceptedAnswers: ['B'] }
  ])
  assertEqual(rows[0].studentDisplay, '（空白字符）')
  assertEqual(rows[1].studentDisplay, '未作答')
})

test('review: SHORT 保留换行与人工得分/评语', () => {
  const score = loadScoreModule()
  const review = score.decorateReview(makeSevenTypeReview())
  const short = review.questions[4]
  assertEqual(short.isShort, true)
  assertEqual(short.isManual, true)
  assertEqual(short.shortAnswerDisplay, '第一行：教师逐题评分。\n  第二行：全部完成后发布成绩。')
  assertEqual(short.manual.show, true)
  assertEqual(short.manual.scoreText, '15 / 15 分')
  assertEqual(short.manual.statusLabel, '教师已评分')
  assertEqual(short.manual.hasComment, true)
  assertEqual(short.manual.comment, '条理清晰，要点完整。')
  assertEqual(short.manual.gradedAtText, '2026-12-16 10:20')
})

test('review: MEDIA 展示文字、绑定附件元数据与人工评分', () => {
  const score = loadScoreModule()
  const review = score.decorateReview(makeSevenTypeReview())
  const media = review.questions[5]
  assertEqual(media.isMedia, true)
  assertEqual(media.mediaTextDisplay, '界面截图说明')
  assertEqual(media.hasAttachments, true)
  assertEqual(media.attachments.length, 1)
  const att = media.attachments[0]
  assertEqual(att.fileKey, 'f_a2_media_key_01')
  assertEqual(att.kindLabel, '图片')
  assertEqual(att.originalName, 'a2-4-screen.png')
  assertEqual(att.sizeText, '2.0 KB')
  assertEqual(att.downloading, false)
  assertEqual(att.localPath, '')
  assertEqual(media.manual.scoreText, '15 / 15 分')
  assertEqual(media.manual.comment, '附件清晰。')
})

test('review: CODE 保留代码换行缩进、语言与人工得分评语，不执行', () => {
  const score = loadScoreModule()
  const review = score.decorateReview(makeSevenTypeReview())
  const code = review.questions[6]
  assertEqual(code.isCode, true)
  assertEqual(code.codeLanguageLabel, 'Python')
  assertEqual(code.codeText, 'def add(a, b):\n    return a + b')
  assertEqual(code.manual.scoreText, '18.5 / 20 分')
  assertEqual(code.manual.comment, '实现正确。')
  assertEqual(code.hasAnalysis, true)
  const wxml = readMp('pages/review/review.wxml')
  assert(wxml.indexOf('不执行、不编译') >= 0)
  assert(wxml.indexOf('eval(') === -1)
})

test('review: 缺失评语/解析时不伪造内容', () => {
  const score = loadScoreModule()
  const raw = makeSevenTypeReview()
  raw.questions[4].graderComment = null
  raw.questions[4].analysis = null
  const review = score.decorateReview(raw)
  const short = review.questions[4]
  assertEqual(short.manual.hasComment, false)
  assertEqual(short.manual.comment, '')
  assertEqual(short.hasAnalysis, false)
  assertEqual(short.analysisText, '')
})

// ===== 3. Result page integration =====
test('page result: 状态A加载、满分补充、按钮防重与返回', async () => {
  const ctx = createCtx()
  prepareLoggedIn(ctx)
  let resultCalls = 0
  let detailCalls = 0
  const page = loadPage('pages/result/result.js', {
    getResult: () => {
      resultCalls += 1
      return Promise.resolve({ code: 0, data: purePublishedResult() })
    },
    examDetail: () => {
      detailCalls += 1
      return Promise.resolve({ code: 0, data: EXAM_DETAIL_PURE })
    }
  }, ctx)
  page.onLoad({ recordId: '704' })
  await page.onShow()
  assertEqual(page.data.loading, false)
  assertEqual(page.data.error, '')
  assertEqual(page.data.result.published, true)
  assertEqual(page.data.result.isPurePublished, true)
  assertEqual(page.data.result.totalScoreText, '20')
  assertEqual(page.data.result.fullScoreText, '20')
  assertEqual(page.data.result.correctCountText, '2')
  assertEqual(resultCalls, 1)
  assertEqual(detailCalls, 1)

  page.openReview()
  page.openReview()
  assertEqual(ctx.calls.navigateTo.length, 1)
  assertEqual(ctx.calls.navigateTo[0], '/pages/review/review?recordId=704')
  page.openScoreDetail()
  page.openScoreDetail()
  assertEqual(ctx.calls.navigateTo.length, 2)
  assertEqual(ctx.calls.navigateTo[1], '/pages/score-detail/score-detail?recordId=704')
  page.goHall()
  page.goHall()
  assertEqual(ctx.calls.switchTab.length, 1)
  assertEqual(ctx.calls.switchTab[0], '/pages/hall/hall')
  page.goLearningCenter()
  assertEqual(ctx.calls.switchTab[1], '/pages/learning-center/learning-center')
})

test('page result: 重新进入 onShow 重新请求后端并覆盖旧状态', async () => {
  const ctx = createCtx()
  prepareLoggedIn(ctx)
  let resultCalls = 0
  const page = loadPage('pages/result/result.js', {
    getResult: () => {
      resultCalls += 1
      if (resultCalls === 1) {
        return Promise.resolve({ code: 0, data: mixedReadyResult() })
      }
      return Promise.resolve({ code: 0, data: mixedPublishedResult() })
    },
    examDetail: () => Promise.resolve({ code: 0, data: EXAM_DETAIL_MIXED })
  }, ctx)
  page.onLoad({ recordId: '700' })
  await page.onShow()
  assertEqual(page.data.result.published, false)
  assertEqual(page.data.result.isWaitingRelease, true)
  assertEqual(page.data.result.totalScoreText, '')
  await page.onShow()
  assertEqual(resultCalls, 2)
  assertEqual(page.data.result.published, true)
  assertEqual(page.data.result.totalScoreText, '73.5')
  assertEqual(page.data.result.fullScoreText, '80')
})

test('page result: 状态B 不调用 examDetail、无分数、禁止进入详情', async () => {
  const ctx = createCtx()
  prepareLoggedIn(ctx)
  let detailCalls = 0
  const page = loadPage('pages/result/result.js', {
    getResult: () => Promise.resolve({ code: 0, data: mixedPendingResult() }),
    examDetail: () => {
      detailCalls += 1
      return Promise.resolve({ code: 0, data: EXAM_DETAIL_MIXED })
    }
  }, ctx)
  page.onLoad({ recordId: '801' })
  await page.onShow()
  assertEqual(page.data.result.published, false)
  assertEqual(page.data.result.isWaitingManual, true)
  assertEqual(page.data.result.totalScoreText, '')
  assertEqual(page.data.result.correctCountText, '')
  assertEqual(page.data.result.scoreStateLabel, '待阅卷')
  assertEqual(page.data.result.stage.title, '等待教师阅卷')
  assertEqual(detailCalls, 0)
  page.openReview()
  page.openScoreDetail()
  assertEqual(ctx.calls.navigateTo.length, 0)
  assertEqual(ctx.calls.navigateTo.length, 0)
})

test('page result: 状态C 待发布无分数无答案入口', async () => {
  const ctx = createCtx()
  prepareLoggedIn(ctx)
  const page = loadPage('pages/result/result.js', {
    getResult: () => Promise.resolve({ code: 0, data: mixedReadyResult() }),
    examDetail: () => Promise.resolve({ code: 0, data: EXAM_DETAIL_MIXED })
  }, ctx)
  page.onLoad({ recordId: '802' })
  await page.onShow()
  assertEqual(page.data.result.isWaitingRelease, true)
  assertEqual(page.data.result.scoreStateLabel, '待发布')
  assertEqual(page.data.result.totalScoreText, '')
  page.openReview()
  assertEqual(ctx.calls.navigateTo.length, 0)
})

test('page result: 状态D 混合已发布展示总分/满分', async () => {
  const ctx = createCtx()
  prepareLoggedIn(ctx)
  const page = loadPage('pages/result/result.js', {
    getResult: () => Promise.resolve({ code: 0, data: mixedPublishedResult() }),
    examDetail: () => Promise.resolve({ code: 0, data: EXAM_DETAIL_MIXED })
  }, ctx)
  page.onLoad({ recordId: '700' })
  await page.onShow()
  assertEqual(page.data.result.published, true)
  assertEqual(page.data.result.isMixedPublished, true)
  assertEqual(page.data.result.totalScoreText, '73.5')
  assertEqual(page.data.result.fullScoreText, '80')
})

test('page result: 403/404/409/网络错误与缺少参数受控', async () => {
  const cases = [
    { error: businessError(403, '无权访问'), title: '无权查看', contains: '无权查看该考试记录' },
    { error: businessError(404, '考试记录不存在'), title: '无法查看成绩', contains: '不存在或无权访问' },
    { error: businessError(409, '尚未交卷'), title: '暂时无法查看成绩', contains: '尚未交卷' },
    { error: networkError(), title: '加载成绩失败', contains: '网络连接失败' }
  ]
  for (const item of cases) {
    const ctx = createCtx()
    prepareLoggedIn(ctx)
    const page = loadPage('pages/result/result.js', {
      getResult: () => Promise.reject(item.error),
      examDetail: () => Promise.resolve({ code: 0, data: EXAM_DETAIL_PURE })
    }, ctx)
    page.onLoad({ recordId: '999' })
    await page.onShow()
    assertEqual(page.data.loading, false)
    assertEqual(page.data.result, null)
    assertEqual(page.data.errorTitle, item.title)
    assert(page.data.error.indexOf(item.contains) >= 0, 'expected ' + item.contains + ' in ' + page.data.error)
  }
  const ctx2 = createCtx()
  prepareLoggedIn(ctx2)
  let called = 0
  const page2 = loadPage('pages/result/result.js', {
    getResult: () => {
      called += 1
      return Promise.resolve({ code: 0, data: purePublishedResult() })
    }
  }, ctx2)
  page2.onLoad({})
  await page2.onShow()
  assertEqual(called, 0)
  assertEqual(page2.data.errorTitle, '无法查看成绩')
  assertEqual(page2.data.error, '缺少考试记录编号')
})

test('page result: 401 通过真实 request 清理会话并跳登录', async () => {
  const ctx = createCtx()
  prepareLoggedIn(ctx, 'expired-token')
  ctx.requestResponder = (obj) => obj.success({ statusCode: 401, data: { code: 401, message: '登录已过期', data: null } })
  const page = loadPage('pages/result/result.js', {}, ctx)
  page.onLoad({ recordId: '704' })
  await page.onShow()
  assertEqual(ctx.storage.easyexam_token, undefined)
  assertEqual(ctx.calls.reLaunch.length, 1)
  assertEqual(ctx.calls.reLaunch[0], '/pages/login/login')
  assertEqual(page.data.loading, false)
  assertEqual(page.data.error, '')
})

// ===== 4. Score detail page integration =====
test('page score-detail: 已发布混合成绩完整展示与导航', async () => {
  const ctx = createCtx()
  prepareLoggedIn(ctx)
  const page = loadPage('pages/score-detail/score-detail.js', {
    getResult: () => Promise.resolve({ code: 0, data: mixedPublishedResult() }),
    examDetail: () => Promise.resolve({ code: 0, data: EXAM_DETAIL_MIXED })
  }, ctx)
  page.onLoad({ recordId: '700' })
  await page.onShow()
  const detail = page.data.detail
  assertEqual(detail.published, true)
  assertEqual(detail.totalScoreText, '73.5')
  assertEqual(detail.fullScoreText, '80')
  assertEqual(detail.showObjectiveScore, true)
  assertEqual(detail.objectiveScoreText, '30')
  assertEqual(detail.showSubjectiveScore, true)
  assertEqual(detail.subjectiveScoreText, '43.5')
  assertEqual(detail.questionCountText, '7')
  assertEqual(detail.examTimeText, '2026-12-16 09:00 至 2026-12-16 11:00')
  assertEqual(detail.submitTimeText, '2026-12-16 09:45')
  assertEqual(detail.canViewReview, true)
  page.openReview()
  page.openReview()
  assertEqual(ctx.calls.navigateTo.length, 1)
  assertEqual(ctx.calls.navigateTo[0], '/pages/review/review?recordId=700')
  page.goLearningCenter()
  page.goLearningCenter()
  assertEqual(ctx.calls.switchTab.length, 1)
  assertEqual(ctx.calls.switchTab[0], '/pages/learning-center/learning-center')
  page.goHall()
  assertEqual(ctx.calls.switchTab[1], '/pages/hall/hall')
})

test('page score-detail: 纯客观已发布隐藏人工题得分', async () => {
  const ctx = createCtx()
  prepareLoggedIn(ctx)
  const page = loadPage('pages/score-detail/score-detail.js', {
    getResult: () => Promise.resolve({ code: 0, data: purePublishedResult() }),
    examDetail: () => Promise.resolve({ code: 0, data: EXAM_DETAIL_PURE })
  }, ctx)
  page.onLoad({ recordId: '704' })
  await page.onShow()
  const detail = page.data.detail
  assertEqual(detail.published, true)
  assertEqual(detail.showObjectiveScore, true)
  assertEqual(detail.showSubjectiveScore, false)
  assertEqual(detail.subjectiveScoreText, '')
})

test('page score-detail: 未发布三状态无分数/分项且不调用 examDetail', async () => {
  const fixtures = [
    { raw: mixedPendingResult(), code: 'WAITING_MANUAL', label: '待阅卷', title: '等待教师阅卷' },
    { raw: mixedGradingResult(), code: 'GRADING', label: '阅卷中', title: '教师正在阅卷' },
    { raw: mixedReadyResult(), code: 'WAITING_RELEASE', label: '待发布', title: '阅卷已完成，等待成绩发布' }
  ]
  for (const item of fixtures) {
    const ctx = createCtx()
    prepareLoggedIn(ctx)
    let detailCalls = 0
    const page = loadPage('pages/score-detail/score-detail.js', {
      getResult: () => Promise.resolve({ code: 0, data: item.raw }),
      examDetail: () => {
        detailCalls += 1
        return Promise.resolve({ code: 0, data: EXAM_DETAIL_MIXED })
      }
    }, ctx)
    page.onLoad({ recordId: '801' })
    await page.onShow()
    const detail = page.data.detail
    assertEqual(detail.published, false)
    assertEqual(detail.stage.code, item.code)
    assertEqual(detail.stage.label, item.label)
    assertEqual(detail.stage.title, item.title)
    assertEqual(detail.scoreStateLabel, item.label)
    assertEqual(detail.totalScoreText, '')
    assertEqual(detail.fullScoreText, '')
    assertEqual(detail.objectiveScoreText, '')
    assertEqual(detail.subjectiveScoreText, '')
    assertEqual(detail.showObjectiveScore, false)
    assertEqual(detail.showSubjectiveScore, false)
    assertEqual(detail.canViewReview, false)
    assertEqual(detailCalls, 0)
    page.openReview()
    assertEqual(ctx.calls.navigateTo.length, 0)
  }
})

test('page score-detail: 404/409/网络错误与重试', async () => {
  for (const item of [
    { error: businessError(404, '考试记录不存在'), title: '无法查看成绩详情', contains: '不存在或无权访问' },
    { error: businessError(409, '尚未交卷'), title: '暂时无法查看成绩详情', contains: '尚未交卷' },
    { error: networkError(), title: '加载成绩详情失败', contains: '网络连接失败' }
  ]) {
    const ctx = createCtx()
    prepareLoggedIn(ctx)
    const page = loadPage('pages/score-detail/score-detail.js', {
      getResult: () => Promise.reject(item.error),
      examDetail: () => Promise.resolve({ code: 0, data: EXAM_DETAIL_MIXED })
    }, ctx)
    page.onLoad({ recordId: '999' })
    await page.onShow()
    assertEqual(page.data.detail, null)
    assertEqual(page.data.errorTitle, item.title)
    assert(page.data.error.indexOf(item.contains) >= 0)
  }
  const ctx = createCtx()
  prepareLoggedIn(ctx)
  let call = 0
  const page = loadPage('pages/score-detail/score-detail.js', {
    getResult: () => {
      call += 1
      if (call === 1) {
        return Promise.reject(networkError())
      }
      return Promise.resolve({ code: 0, data: purePublishedResult() })
    },
    examDetail: () => Promise.resolve({ code: 0, data: EXAM_DETAIL_PURE })
  }, ctx)
  page.onLoad({ recordId: '704' })
  await page.onShow()
  assert(page.data.error)
  await page.onRetry()
  assertEqual(page.data.error, '')
  assertEqual(page.data.detail.published, true)
})

test('page score-detail: 401 通过真实 request 跳登录', async () => {
  const ctx = createCtx()
  prepareLoggedIn(ctx, 'expired-token')
  ctx.requestResponder = (obj) => obj.success({ statusCode: 401, data: { code: 401, message: '登录已过期', data: null } })
  const page = loadPage('pages/score-detail/score-detail.js', {}, ctx)
  page.onLoad({ recordId: '700' })
  await page.onShow()
  assertEqual(ctx.storage.easyexam_token, undefined)
  assertEqual(ctx.calls.reLaunch.length, 1)
  assertEqual(ctx.calls.reLaunch[0], '/pages/login/login')
  assertEqual(page.data.loading, false)
  assertEqual(page.data.error, '')
})

// ===== 5. Learning center integration =====
function makeHistoryRecords(count, startId) {
  const list = []
  for (let i = 0; i < count; i += 1) {
    const id = (startId || 1000) + i
    const published = i % 2 === 0
    list.push(published ? purePublishedResult({
      recordId: id,
      examTitle: '成绩记录 ' + id
    }) : mixedPendingResult({
      recordId: id,
      examTitle: '成绩记录 ' + id
    }))
  }
  return list
}

test('page learning-center: 分页加载、去重、加载更多与结束', async () => {
  const ctx = createCtx()
  prepareLoggedIn(ctx)
  const calls = []
  const page1 = makeHistoryRecords(10, 1000)
  const page2 = makeHistoryRecords(3, 1009) // 1009 重复用于验证去重
  page2.push(mixedReadyResult({ recordId: 1500, examTitle: '待发布记录 1500' }))
  const page = loadPage('pages/learning-center/learning-center.js', {
    history: (p, size) => {
      calls.push({ page: p, size })
      if (p === 1) {
        return Promise.resolve({ code: 0, data: { records: page1, page: 1, size, total: 13 } })
      }
      return Promise.resolve({ code: 0, data: { records: page2, page: 2, size, total: 13 } })
    }
  }, ctx)
  page.onLoad()
  await page.onShow()
  assertEqual(calls.length, 1)
  assertEqual(calls[0].page, 1)
  assertEqual(calls[0].size, 10)
  assertEqual(page.data.records.length, 10)
  assertEqual(page.data.page, 1)
  assertEqual(page.data.total, 13)
  assertEqual(page.data.hasMore, true)
  assertEqual(page.data.records[0].published, true)
  assertEqual(page.data.records[0].scoreText, '20')
  assertEqual(page.data.records[1].published, false)
  assertEqual(page.data.records[1].scoreText, '')

  await page.onReachBottom()
  assertEqual(calls.length, 2)
  assertEqual(calls[1].page, 2)
  assertEqual(page.data.records.length, 13)
  assertEqual(page.data.page, 2)
  assertEqual(page.data.hasMore, false)
  assertEqual(page.data.records[12].recordId, 1500)
  assertEqual(page.data.records[12].published, false)
  assertEqual(page.data.records[12].scoreText, '')

  await page.onReachBottom()
  assertEqual(calls.length, 2, '分页结束后不再请求')
})

test('page learning-center: 下拉刷新重新请求并替换数据', async () => {
  const ctx = createCtx()
  prepareLoggedIn(ctx)
  let phase = 0
  const page = loadPage('pages/learning-center/learning-center.js', {
    history: (p, size) => {
      phase += 1
      if (phase === 1) {
        return Promise.resolve({ code: 0, data: { records: makeHistoryRecords(3, 1000), page: 1, size, total: 3 } })
      }
      return Promise.resolve({ code: 0, data: { records: [purePublishedResult({ recordId: 9001, totalScore: 19, examTitle: '刷新后的考试' })], page: 1, size, total: 1 } })
    }
  }, ctx)
  page.onLoad()
  await page.onShow()
  assertEqual(page.data.records.length, 3)
  await page.onPullDownRefresh()
  assertEqual(phase, 2)
  assertEqual(ctx.calls.stopPullDownRefresh, 1)
  assertEqual(page.data.records.length, 1)
  assertEqual(page.data.records[0].examTitle, '刷新后的考试')
  assertEqual(page.data.records[0].scoreText, '19')
})

test('page learning-center: 下拉刷新失败保留旧数据并提示', async () => {
  const ctx = createCtx()
  prepareLoggedIn(ctx)
  let phase = 0
  const page = loadPage('pages/learning-center/learning-center.js', {
    history: (p, size) => {
      phase += 1
      if (phase === 1) {
        return Promise.resolve({ code: 0, data: { records: makeHistoryRecords(2, 1000), page: 1, size, total: 2 } })
      }
      return Promise.reject(networkError())
    }
  }, ctx)
  page.onLoad()
  await page.onShow()
  await page.onPullDownRefresh()
  assertEqual(page.data.records.length, 2)
  assertEqual(page.data.error, '')
  assert(ctx.calls.toast.indexOf('刷新失败，请稍后重试') >= 0)
  assertEqual(ctx.calls.stopPullDownRefresh, 1)
})

test('page learning-center: 空列表、首屏网络错误与重试恢复', async () => {
  const ctx = createCtx()
  prepareLoggedIn(ctx)
  let mode = 'empty'
  const page = loadPage('pages/learning-center/learning-center.js', {
    history: (p, size) => {
      if (mode === 'empty') {
        return Promise.resolve({ code: 0, data: { records: [], page: 1, size, total: 0 } })
      }
      if (mode === 'error') {
        return Promise.reject(networkError())
      }
      return Promise.resolve({ code: 0, data: { records: makeHistoryRecords(1, 2000), page: 1, size, total: 1 } })
    }
  }, ctx)
  page.onLoad()
  await page.onShow()
  assertEqual(page.data.records.length, 0)
  assertEqual(page.data.hasMore, false)
  assertEqual(page.data.loading, false)
  assertEqual(page.data.error, '')
  assertEqual(page.data.total, 0)

  mode = 'error'
  await page.onShow()
  assertEqual(page.data.records.length, 0)
  assertEqual(page.data.error, '网络连接失败，请检查网络或服务是否可用')
  assertEqual(page.data.loading, false)

  mode = 'ok'
  await page.onRetry()
  assertEqual(page.data.error, '')
  assertEqual(page.data.records.length, 1)
})

test('page learning-center: 加载更多失败保留已加载数据并可重试', async () => {
  const ctx = createCtx()
  prepareLoggedIn(ctx)
  let page2Mode = 'error'
  const page = loadPage('pages/learning-center/learning-center.js', {
    history: (p, size) => {
      if (p === 1) {
        return Promise.resolve({ code: 0, data: { records: makeHistoryRecords(10, 3000), page: 1, size, total: 12 } })
      }
      if (page2Mode === 'error') {
        return Promise.reject(networkError())
      }
      return Promise.resolve({ code: 0, data: { records: makeHistoryRecords(2, 3010), page: 2, size, total: 12 } })
    }
  }, ctx)
  page.onLoad()
  await page.onShow()
  await page.loadMore()
  assertEqual(page.data.records.length, 10)
  assertEqual(page.data.loadingMore, false)
  assert(page.data.loadMoreError.indexOf('网络连接失败') >= 0)
  page2Mode = 'ok'
  await page.onRetryLoadMore()
  assertEqual(page.data.loadMoreError, '')
  assertEqual(page.data.records.length, 12)
  assertEqual(page.data.hasMore, false)
})

test('page learning-center: 点击已发布进成绩详情、未发布进结果页，连点防重', async () => {
  const ctx = createCtx()
  prepareLoggedIn(ctx)
  const records = [
    purePublishedResult({ recordId: 704, examTitle: '已发布考试' }),
    mixedPendingResult({ recordId: 801, examTitle: '待阅卷考试' })
  ]
  const page = loadPage('pages/learning-center/learning-center.js', {
    history: (p, size) => Promise.resolve({ code: 0, data: { records, page: 1, size, total: 2 } })
  }, ctx)
  page.onLoad()
  await page.onShow()
  page.openRecord({ currentTarget: { dataset: { id: 704 } } })
  page.openRecord({ currentTarget: { dataset: { id: 704 } } })
  assertEqual(ctx.calls.navigateTo.length, 1)
  assertEqual(ctx.calls.navigateTo[0], '/pages/score-detail/score-detail?recordId=704')
  page.openRecord({ currentTarget: { dataset: { id: 801 } } })
  page.openRecord({ currentTarget: { dataset: { id: 801 } } })
  assertEqual(ctx.calls.navigateTo.length, 2)
  assertEqual(ctx.calls.navigateTo[1], '/pages/result/result?recordId=801')
})

test('page learning-center: 重新进入 onShow 重新请求并重置分页', async () => {
  const ctx = createCtx()
  prepareLoggedIn(ctx)
  let calls = 0
  const page = loadPage('pages/learning-center/learning-center.js', {
    history: (p, size) => {
      calls += 1
      if (calls === 1) {
        return Promise.resolve({ code: 0, data: { records: makeHistoryRecords(10, 1000), page: 1, size, total: 20 } })
      }
      if (calls === 2) {
        return Promise.resolve({ code: 0, data: { records: makeHistoryRecords(10, 1010), page: 2, size, total: 20 } })
      }
      return Promise.resolve({ code: 0, data: { records: [purePublishedResult({ recordId: 8080, examTitle: '再次进入刷新' })], page: 1, size, total: 1 } })
    }
  }, ctx)
  page.onLoad()
  await page.onShow()
  assertEqual(calls, 1)
  await page.loadMore()
  assertEqual(calls, 2)
  assertEqual(page.data.records.length, 20)
  await page.onShow()
  assertEqual(calls, 3)
  assertEqual(page.data.records.length, 1)
  assertEqual(page.data.page, 1)
  assertEqual(page.data.records[0].recordId, 8080)
})

test('page learning-center: 401 通过真实 request 跳登录', async () => {
  const ctx = createCtx()
  prepareLoggedIn(ctx, 'expired-token')
  ctx.requestResponder = (obj) => obj.success({ statusCode: 401, data: { code: 401, message: '登录已过期', data: null } })
  const page = loadPage('pages/learning-center/learning-center.js', {}, ctx)
  page.onLoad()
  await page.onShow()
  assertEqual(ctx.storage.easyexam_token, undefined)
  assertEqual(ctx.calls.reLaunch.length, 1)
  assertEqual(ctx.calls.reLaunch[0], '/pages/login/login')
  assertEqual(page.data.loading, false)
  assertEqual(page.data.error, '')
})

// ===== 6. Review page integration =====
test('page review: 七题型成功加载与重新进入刷新', async () => {
  const ctx = createCtx()
  prepareLoggedIn(ctx)
  let calls = 0
  const page = loadPage('pages/review/review.js', {
    getReview: () => {
      calls += 1
      return Promise.resolve({ code: 0, data: makeSevenTypeReview() })
    }
  }, ctx)
  page.onLoad({ recordId: '700' })
  await page.onShow()
  assertEqual(calls, 1)
  assertEqual(page.data.loading, false)
  assertEqual(page.data.error, '')
  assertEqual(page.data.blocked, false)
  assertEqual(page.data.review.published, true)
  assertEqual(page.data.review.questions.length, 7)
  await page.onShow()
  assertEqual(calls, 2)
  assertEqual(page.data.review.questions.length, 7)
})

test('page review: 409 清空旧 review，阻断页不渲染任何旧答案', async () => {
  const ctx = createCtx()
  prepareLoggedIn(ctx)
  let mode = 'ok'
  const page = loadPage('pages/review/review.js', {
    getReview: () => {
      if (mode === 'ok') {
        return Promise.resolve({ code: 0, data: makeSevenTypeReview() })
      }
      return Promise.reject(businessError(409, '成绩尚未开放'))
    }
  }, ctx)
  page.onLoad({ recordId: '700' })
  await page.onShow()
  assertEqual(page.data.review.questions.length, 7)
  assertEqual(page.data.review.questions[6].codeText.length > 0, true)
  mode = 'blocked'
  await page.onShow()
  assertEqual(page.data.loading, false)
  assertEqual(page.data.blocked, true)
  assertEqual(page.data.review, null)
  assertEqual(page.data.error, '')
  assert(page.data.blockedMessage.indexOf('成绩尚未开放') >= 0)
  assertEqual(JSON.stringify(page.data).indexOf('def add'), -1)
  assertEqual(JSON.stringify(page.data).indexOf('条理清晰'), -1)
  page.goResult()
  page.goLearningCenter()
})

test('page review: 后端异常返回未发布数据时前端二次门禁整页阻断', async () => {
  const ctx = createCtx()
  prepareLoggedIn(ctx)
  const raw = makeSevenTypeReview()
  raw.releaseStatus = 'NOT_READY'
  const page = loadPage('pages/review/review.js', {
    getReview: () => Promise.resolve({ code: 0, data: raw })
  }, ctx)
  page.onLoad({ recordId: '700' })
  await page.onShow()
  assertEqual(page.data.blocked, true)
  assertEqual(page.data.review, null)
  assertEqual(JSON.stringify(page.data).indexOf('def add'), -1)
})

test('page review: 409 尚未交卷保留后端消息并阻断', async () => {
  const ctx = createCtx()
  prepareLoggedIn(ctx)
  const page = loadPage('pages/review/review.js', {
    getReview: () => Promise.reject(businessError(409, '尚未交卷'))
  }, ctx)
  page.onLoad({ recordId: '9001' })
  await page.onShow()
  assertEqual(page.data.blocked, true)
  assertEqual(page.data.review, null)
  assertEqual(page.data.blockedMessage, '尚未交卷')
})

test('page review: 404/403/网络错误与重试恢复', async () => {
  for (const item of [
    { error: businessError(404, '考试记录不存在'), title: '无法查看答题详情', contains: '不存在或无权访问' },
    { error: businessError(403, '无权访问'), title: '无权查看', contains: '无权查看' },
    { error: networkError(), title: '加载答题详情失败', contains: '网络连接失败' }
  ]) {
    const ctx = createCtx()
    prepareLoggedIn(ctx)
    const page = loadPage('pages/review/review.js', {
      getReview: () => Promise.reject(item.error)
    }, ctx)
    page.onLoad({ recordId: '700' })
    await page.onShow()
    assertEqual(page.data.review, null)
    assertEqual(page.data.blocked, false)
    assertEqual(page.data.errorTitle, item.title)
    assert(page.data.error.indexOf(item.contains) >= 0)
  }
  const ctx = createCtx()
  prepareLoggedIn(ctx)
  let calls = 0
  const page = loadPage('pages/review/review.js', {
    getReview: () => {
      calls += 1
      if (calls === 1) {
        return Promise.reject(networkError())
      }
      return Promise.resolve({ code: 0, data: makeSevenTypeReview() })
    }
  }, ctx)
  page.onLoad({ recordId: '700' })
  await page.onShow()
  assert(page.data.error)
  await page.onRetry()
  assertEqual(page.data.error, '')
  assertEqual(page.data.review.questions.length, 7)
})

test('page review: 401 通过真实 request 跳登录', async () => {
  const ctx = createCtx()
  prepareLoggedIn(ctx, 'expired-token')
  ctx.requestResponder = (obj) => obj.success({ statusCode: 401, data: { code: 401, message: '登录已过期', data: null } })
  const page = loadPage('pages/review/review.js', {}, ctx)
  page.onLoad({ recordId: '700' })
  await page.onShow()
  assertEqual(ctx.storage.easyexam_token, undefined)
  assertEqual(ctx.calls.reLaunch.length, 1)
  assertEqual(ctx.calls.reLaunch[0], '/pages/login/login')
  assertEqual(page.data.loading, false)
  assertEqual(page.data.review, null)
})

test('page review: MEDIA 附件鉴权下载成功、显示临时路径并支持打开', async () => {
  const ctx = createCtx()
  prepareLoggedIn(ctx)
  let downloadCalls = 0
  const page = loadPage('pages/review/review.js', {
    getReview: () => Promise.resolve({ code: 0, data: makeSevenTypeReview() }),
    downloadFile: (fileKey) => {
      downloadCalls += 1
      assertEqual(fileKey, 'f_a2_media_key_01')
      return Promise.resolve('wxfile://tmp/a2-4-screen.png')
    }
  }, ctx)
  page.onLoad({ recordId: '700' })
  await page.onShow()
  await page.openAttachment({ currentTarget: { dataset: { qi: 5, ai: 0 } } })
  assertEqual(downloadCalls, 1)
  const att = page.data.review.questions[5].attachments[0]
  assertEqual(att.downloaded, true)
  assertEqual(att.downloading, false)
  assertEqual(att.localPath, 'wxfile://tmp/a2-4-screen.png')
  assertEqual(att.downloadText, '已下载')
  assert(att.statusText.indexOf('已下载') >= 0)
  assertEqual(att.errorText, '')

  await page.openAttachment({ currentTarget: { dataset: { qi: 5, ai: 0 } } })
  assertEqual(downloadCalls, 1, '已下载附件再次点击不重复下载')
  assertEqual(ctx.calls.previewImage.length, 1)
  assertEqual(ctx.calls.previewImage[0].urls[0], 'wxfile://tmp/a2-4-screen.png')
})

test('page review: 附件下载连点防重', async () => {
  const ctx = createCtx()
  prepareLoggedIn(ctx)
  const pending = deferred()
  let downloadCalls = 0
  const page = loadPage('pages/review/review.js', {
    getReview: () => Promise.resolve({ code: 0, data: makeSevenTypeReview() }),
    downloadFile: () => {
      downloadCalls += 1
      return pending.promise
    }
  }, ctx)
  page.onLoad({ recordId: '700' })
  await page.onShow()
  const p1 = page.openAttachment({ currentTarget: { dataset: { qi: 5, ai: 0 } } })
  const p2 = page.openAttachment({ currentTarget: { dataset: { qi: 5, ai: 0 } } })
  await flushTimes(2)
  assertEqual(downloadCalls, 1)
  assertEqual(page.data.review.questions[5].attachments[0].downloading, true)
  pending.resolve('wxfile://tmp/a2-4-screen.png')
  await Promise.all([p1, p2])
  assertEqual(page.data.review.questions[5].attachments[0].downloaded, true)
})

test('page review: 附件下载失败显示明确提示并可重试成功', async () => {
  const ctx = createCtx()
  prepareLoggedIn(ctx)
  let mode = 'fail'
  const page = loadPage('pages/review/review.js', {
    getReview: () => Promise.resolve({ code: 0, data: makeSevenTypeReview() }),
    downloadFile: () => {
      if (mode === 'fail') {
        return Promise.reject(businessError(404, '附件不存在或无权访问'))
      }
      return Promise.resolve('wxfile://tmp/a2-4-screen.png')
    }
  }, ctx)
  page.onLoad({ recordId: '700' })
  await page.onShow()
  await page.openAttachment({ currentTarget: { dataset: { qi: 5, ai: 0 } } })
  let att = page.data.review.questions[5].attachments[0]
  assertEqual(att.downloading, false)
  assertEqual(att.downloaded, false)
  assertEqual(att.localPath, '')
  assertEqual(att.errorText, '附件不存在或无权访问')
  assertEqual(att.downloadText, '重新下载')
  assert(ctx.calls.toast.indexOf('附件不存在或无权访问') >= 0)
  mode = 'ok'
  await page.openAttachment({ currentTarget: { dataset: { qi: 5, ai: 0 } } })
  att = page.data.review.questions[5].attachments[0]
  assertEqual(att.downloaded, true)
  assertEqual(att.errorText, '')
  assertEqual(att.localPath, 'wxfile://tmp/a2-4-screen.png')
})

test('page review: 附件实际鉴权下载封装（Header/状态码/401/URL 编码）', async () => {
  const ctx = createCtx()
  prepareLoggedIn(ctx, 'jwt-token-xyz')
  applyGlobals(ctx)
  clearMpCache()
  const api = require(path.join(MP, 'utils', 'api.js'))

  // 空 fileKey 不发起下载
  let rejected = null
  try {
    await api.downloadFile('')
  } catch (error) {
    rejected = error
  }
  assertEqual(rejected.statusCode, 400)
  assertEqual(ctx.calls.downloadFile.length, 0)

  // 成功：带 Authorization 头，不把 token 拼进 URL
  ctx.downloadResponder = (obj) => obj.success({ statusCode: 200, tempFilePath: 'wxfile://tmp/f1.png' })
  const path1 = await api.downloadFile('f_key/with space')
  assertEqual(path1, 'wxfile://tmp/f1.png')
  assertEqual(ctx.calls.downloadFile.length, 1)
  assertEqual(ctx.calls.downloadFile[0].url, 'http://127.0.0.1:8080/api/files/f_key%2Fwith%20space')
  assertEqual(ctx.calls.downloadFile[0].header.Authorization, 'Bearer jwt-token-xyz')
  assertEqual(ctx.calls.downloadFile[0].url.indexOf('jwt-token'), -1)

  // 403 / 404 明确错误
  for (const item of [
    { status: 403, message: '附件下载失败：无权访问该附件' },
    { status: 404, message: '附件不存在或无权访问' },
    { status: 500, message: '附件下载失败，请稍后重试' }
  ]) {
    ctx.downloadResponder = (obj) => obj.success({ statusCode: item.status })
    let err = null
    try {
      await api.downloadFile('f_denied')
    } catch (e) {
      err = e
    }
    assertEqual(err.statusCode, item.status)
    assertEqual(err.message, item.message)
  }

  // 网络失败
  ctx.downloadResponder = (obj) => obj.fail({ errMsg: 'downloadFile:fail timeout' })
  let netErr = null
  try {
    await api.downloadFile('f_net')
  } catch (e) {
    netErr = e
  }
  assert(netErr.network === true)
  assert(netErr.message.indexOf('超时') >= 0)

  // 401：清会话并统一跳登录
  ctx.downloadResponder = (obj) => obj.success({ statusCode: 401 })
  let authErr = null
  try {
    await api.downloadFile('f_expired')
  } catch (e) {
    authErr = e
  }
  assertEqual(authErr.statusCode, 401)
  assertEqual(ctx.storage.easyexam_token, undefined)
  assertEqual(ctx.calls.reLaunch.length, 1)
  assertEqual(ctx.calls.reLaunch[0], '/pages/login/login')
})

test('page review: 返回按钮防重与路径正确', async () => {
  const ctx = createCtx()
  prepareLoggedIn(ctx)
  const page = loadPage('pages/review/review.js', {
    getReview: () => Promise.resolve({ code: 0, data: makeSevenTypeReview() })
  }, ctx)
  page.onLoad({ recordId: '700' })
  await page.onShow()
  page.goLearningCenter()
  page.goLearningCenter()
  assertEqual(ctx.calls.switchTab.length, 1)
  assertEqual(ctx.calls.switchTab[0], '/pages/learning-center/learning-center')
  page.goHall()
  assertEqual(ctx.calls.switchTab[1], '/pages/hall/hall')
})

// ===== 7. Static safety checks =====
test('static: 新页面已注册、无新增后端接口、无未授权公共 URL/代码执行', () => {
  const appJson = JSON.parse(readMp('app.json'))
  assert(appJson.pages.indexOf('pages/score-detail/score-detail') >= 0)
  const apiSource = readMp('utils/api.js')
  assert(apiSource.indexOf('/api/files/') >= 0)
  assert(apiSource.indexOf('/api/student/score-detail') === -1)
  const reviewSource = readMp('pages/review/review.js')
  const scoreSource = readMp('utils/score.js')
  const detailSource = readMp('pages/score-detail/score-detail.js')
  ;[reviewSource, scoreSource, detailSource].forEach((source) => {
    assert(source.indexOf('storedPath') === -1)
    assert(source.indexOf('eval(') === -1)
    assert(source.indexOf('new Function') === -1)
  })
  const reviewWxml = readMp('pages/review/review.wxml')
  const blockedPos = reviewWxml.indexOf('wx:elif="{{blocked}}"')
  const reviewPos = reviewWxml.indexOf('wx:elif="{{review}}"')
  assert(blockedPos > 0 && reviewPos > blockedPos, '阻断页必须位于 review 渲染之前')
  assert(reviewWxml.indexOf('/api/files/') === -1, 'WXML 不得直接绑定未鉴权文件 URL')
  assert(reviewWxml.indexOf('不执行、不编译') >= 0)

  const resultWxml = readMp('pages/result/result.wxml')
  const resultUnpublishedStart = resultWxml.indexOf('<view wx:else class="card">')
  const resultUnpublishedEnd = resultWxml.indexOf('<view wx:if="{{result.published}}" class="card tip-card">', resultUnpublishedStart)
  const resultUnpublishedBlock = resultWxml.slice(resultUnpublishedStart, resultUnpublishedEnd)
  ;['totalScoreText', 'fullScoreText', 'correctCountText'].forEach((field) => {
    assert(resultUnpublishedBlock.indexOf(field) === -1, 'result 未发布信息卡不得引用 ' + field)
  })

  const detailWxml = readMp('pages/score-detail/score-detail.wxml')
  const detailElsePos = detailWxml.indexOf('<block wx:else>')
  assert(detailElsePos > 0)
  const detailUnpublishedBlock = detailWxml.slice(detailElsePos)
  ;['totalScoreText', 'fullScoreText', 'objectiveScoreText', 'subjectiveScoreText'].forEach((field) => {
    assert(detailUnpublishedBlock.indexOf(field) === -1, 'score-detail 未发布块不得引用 ' + field)
  })

  const centerWxml = readMp('pages/learning-center/learning-center.wxml')
  const centerElsePos = centerWxml.indexOf('<block wx:else>\n        <view class="score-pending-box">')
  assert(centerElsePos > 0, '成绩列表未发布分支存在')
  const centerPendingBlock = centerWxml.slice(centerElsePos, centerWxml.indexOf('</block>', centerElsePos))
  assert(centerPendingBlock.indexOf('scoreText') === -1, '成绩列表未发布分支不得引用 scoreText')
})

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------

async function run() {
  for (const item of tests) {
    const entry = { name: item.name, status: 'PASS' }
    const start = Date.now()
    try {
      await item.fn()
    } catch (error) {
      entry.status = 'FAIL'
      entry.error = String((error && error.stack) || error)
    }
    entry.durationMs = Date.now() - start
    results.push(entry)
  }
  const passed = results.filter((item) => item.status === 'PASS').length
  const failed = results.filter((item) => item.status === 'FAIL').length
  const payload = {
    stage: 'V1.1 / A2-4',
    startedAt,
    finishedAt: new Date().toISOString(),
    node: process.version,
    total: results.length,
    passed,
    failed,
    status: failed === 0 ? 'PASS' : 'FAIL',
    note: '使用 mock wx/Page/API 自动化验证页面逻辑；真实后端 HTTP 与微信开发者工具真实 UI 证据见同目录其他文件。',
    results
  }
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true })
  fs.writeFileSync(EVIDENCE_FILE, JSON.stringify(payload, null, 2), 'utf8')
  console.log(JSON.stringify({ status: payload.status, total: payload.total, passed, failed, evidence: EVIDENCE_FILE }, null, 2))
  if (failed > 0) {
    results.filter((item) => item.status === 'FAIL').forEach((item) => console.error('\nFAIL: ' + item.name + '\n' + item.error))
    process.exit(1)
  }
}

run().catch((error) => {
  console.error(error)
  process.exit(1)
})
/**
 * 生成教师端演示数据脚本：database/08_teacher_demo_seed.sql
 *
 * 设计原则：
 * 1. 只新增（INSERT IGNORE）演示课程/题目/试卷/考试/学生/成绩，不删除或覆盖既有业务数据；
 * 2. 仅条件更新 Stage 0 旧公告文案，使其适合公网展示；
 * 3. 所有新数据归属 teacher01（id=1），学生密码哈希从 student01 克隆，不写入明文密码；
 * 4. 所有成绩、阅卷状态、发布状态、计数均按后端 GradingScoreCalculator 口径计算；
 * 5. 固定主键 + 幂等脚本，可重复执行不产生重复记录。
 *
 * 运行：node scripts/generate-teacher-demo-seed.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const OUT_FILE = path.join(ROOT, 'database', '08_teacher_demo_seed.sql')

const TEACHER_ID = 1
const STUDENT_1_ID = 2
const STUDENT_2_ID = 3

const hexText = (value) => {
  const text = String(value ?? '')
  if (!text) return "''"
  return 'CONVERT(0x' + Buffer.from(text, 'utf8').toString('hex') + ' USING utf8mb4)'
}
const hexJson = (value) => 'CONVERT(0x' + Buffer.from(JSON.stringify(value), 'utf8').toString('hex') + ' USING utf8mb4)'
const num = (value) => Number(value).toFixed(2)

function fillConfig(blanks) {
  return {
    version: 1,
    blanks: blanks.map((item, index) => ({
      no: index + 1,
      acceptAnswers: item.acceptAnswers,
      ignoreCase: item.ignoreCase !== false
    })),
    scoring: 'ALL_OR_NOTHING',
    whitespaceMode: 'TRIM'
  }
}
function shortConfig(referenceAnswer, rubric) {
  return { version: 1, referenceAnswer, rubric, minWords: 10, maxWords: 500 }
}
function mediaConfig(instruction, referenceAnswer, rubric) {
  return {
    version: 1,
    instruction,
    allowedKinds: ['IMAGE'],
    maxCount: 2,
    maxFileSizeMb: 5,
    textRequired: true,
    maxTextLength: 300,
    referenceAnswer,
    rubric
  }
}
function codeConfig(languages, starterCode, ioExamples, referenceAnswer, rubric) {
  return { version: 1, languages, starterCode, ioExamples, referenceAnswer, rubric }
}
function options4(a, b, c, d) {
  return [
    { key: 'A', text: a },
    { key: 'B', text: b },
    { key: 'C', text: c },
    { key: 'D', text: d }
  ]
}
const judgeOptions = [
  { key: 'T', text: '正确' },
  { key: 'F', text: '错误' }
]

// 固定 ID 的新增学生（101~106）；student01/student02 复用既有账号
const students = [
  { id: 101, username: 'student03', realName: '陈思远' },
  { id: 102, username: 'student04', realName: '刘雨桐' },
  { id: 103, username: 'student05', realName: '赵子涵' },
  { id: 104, username: 'student06', realName: '孙浩然' },
  { id: 105, username: 'student07', realName: '周欣怡' },
  { id: 106, username: 'student08', realName: '吴俊杰' }
]

const subjects = [
  { id: 101, name: '数据库原理与应用', code: 'DB-2026-001', description: '关系数据库、SQL 查询、事务与索引基础课程' },
  { id: 102, name: '软件工程基础', code: 'SE-2026-001', description: '软件生命周期、需求分析、测试与敏捷开发方法' },
  { id: 103, name: 'Java 程序设计', code: 'JAVA-2026-001', description: 'Java 语法、面向对象、集合与异常处理' },
  { id: 104, name: '计算机网络基础', code: 'NET-2026-001', description: '网络体系结构、TCP/IP 与 HTTP 基础' }
]

// 既有题目（id 1~4 被新综合卷复用；q5 当前为停用状态，不在新卷中使用）
const existingQuestions = {
  1: {
    id: 1, subjectId: 1, type: 'SINGLE', gradingMode: 'AUTO',
    content: 'Vue 3 中用于创建响应式对象的 API 是？',
    options: options4('ref', 'reactive', 'computed', 'watch'),
    answer: 'B',
    analysis: 'reactive 用于创建对象类型的响应式数据；ref 更适合基础类型。',
    difficulty: 2
  },
  2: {
    id: 2, subjectId: 1, type: 'SINGLE', gradingMode: 'AUTO',
    content: '微信小程序中用于发起网络请求的 API 是？',
    options: options4('wx.request', 'wx.navigateTo', 'wx.showToast', 'wx.setStorage'),
    answer: 'A',
    analysis: 'wx.request 用于发起 HTTPS 网络请求。',
    difficulty: 1
  },
  3: {
    id: 3, subjectId: 1, type: 'MULTIPLE', gradingMode: 'AUTO',
    content: '以下哪些属于 Vue 3 组合式 API？',
    options: options4('setup', 'ref', 'data', 'computed'),
    answer: 'A,B,D',
    analysis: 'setup、ref、computed 属于组合式 API；data 属于 Options API。',
    difficulty: 3
  },
  4: {
    id: 4, subjectId: 1, type: 'JUDGE', gradingMode: 'AUTO',
    content: '微信小程序原生开发可以使用 uni-app 替代。',
    options: judgeOptions,
    answer: 'F',
    analysis: '本项目要求使用微信原生小程序，不使用 uni-app 替代。',
    difficulty: 2
  },
  5: {
    id: 5, subjectId: 1, type: 'SINGLE', gradingMode: 'AUTO',
    content: 'Spring Boot 3 要求的最低 Java 版本是？',
    options: options4('Java 8', 'Java 11', 'Java 17', 'Java 21'),
    answer: 'C',
    analysis: 'Spring Boot 3.x 最低要求 Java 17。',
    difficulty: 2
  }
}

const newQuestions = [
  // ===== 数据库原理与应用（101）=====
  {
    id: 101, subjectId: 101, type: 'SINGLE', gradingMode: 'AUTO', defaultScore: 15, difficulty: 1,
    content: '关系数据库中，用于唯一标识表中每一行记录的是？',
    options: options4('主键', '外键', '索引', '视图'), answer: 'A',
    analysis: '主键（PRIMARY KEY）唯一标识表中的每一行记录，不能重复且不能为空。'
  },
  {
    id: 102, subjectId: 101, type: 'SINGLE', gradingMode: 'AUTO', defaultScore: 15, difficulty: 1,
    content: 'SQL 中用于从表中查询数据的关键字是？',
    options: options4('SELECT', 'INSERT', 'UPDATE', 'DELETE'), answer: 'A',
    analysis: 'SELECT 用于查询数据；INSERT、UPDATE、DELETE 分别用于新增、修改和删除。'
  },
  {
    id: 103, subjectId: 101, type: 'MULTIPLE', gradingMode: 'AUTO', defaultScore: 15, difficulty: 2,
    content: '以下属于数据库事务 ACID 特性的有？',
    options: options4('原子性', '一致性', '隔离性', '持久性'), answer: 'A,B,C,D',
    analysis: 'ACID 分别指原子性（Atomicity）、一致性（Consistency）、隔离性（Isolation）和持久性（Durability）。'
  },
  {
    id: 104, subjectId: 101, type: 'JUDGE', gradingMode: 'AUTO', defaultScore: 10, difficulty: 1,
    content: '在关系数据库中，外键用于建立两张表之间的关联。',
    options: judgeOptions, answer: 'T',
    analysis: '外键引用另一张表的主键，用于维护表间关联与参照完整性。'
  },
  {
    id: 105, subjectId: 101, type: 'FILL', gradingMode: 'AUTO', defaultScore: 15, difficulty: 2,
    content: 'MySQL 默认端口是 ______，支持事务且常用的存储引擎是 ______。',
    answerConfig: fillConfig([
      { acceptAnswers: ['3306'] },
      { acceptAnswers: ['InnoDB'], ignoreCase: true }
    ]),
    analysis: 'MySQL 默认端口为 3306，InnoDB 支持事务与外键约束。'
  },
  {
    id: 106, subjectId: 101, type: 'SHORT', gradingMode: 'MANUAL', defaultScore: 30, difficulty: 2,
    content: '请简述数据库事务的 ACID 特性及其作用。',
    answerConfig: shortConfig(
      '事务具有原子性、一致性、隔离性和持久性。原子性保证事务内操作要么全部成功、要么全部回滚；一致性保证事务执行前后数据都处于合法状态；隔离性保证并发事务之间互不干扰；持久性保证事务提交后的修改不会因故障丢失。',
      '完整列出四项特性并说明作用得满分；少一项扣 5 分，仅列出名称未说明作用的酌情扣分。'
    ),
    analysis: '考查事务 ACID 四项特性的含义与实际作用。'
  },

  // ===== 软件工程基础（102）=====
  {
    id: 108, subjectId: 102, type: 'SINGLE', gradingMode: 'AUTO', defaultScore: 15, difficulty: 1,
    content: '软件生命周期中，需求分析阶段之后通常进入哪个阶段？',
    options: options4('设计', '编码', '测试', '维护'), answer: 'A',
    analysis: '软件生命周期一般按需求分析、设计、编码、测试、维护的顺序推进。'
  },
  {
    id: 109, subjectId: 102, type: 'SINGLE', gradingMode: 'AUTO', defaultScore: 10, difficulty: 1,
    content: '下列不属于软件工程三要素的是？',
    options: options4('方法', '工具', '过程', '硬件'), answer: 'D',
    analysis: '软件工程三要素是方法、工具和过程。'
  },
  {
    id: 110, subjectId: 102, type: 'MULTIPLE', gradingMode: 'AUTO', defaultScore: 15, difficulty: 2,
    content: '常见的软件测试层次包括哪些？',
    options: options4('单元测试', '集成测试', '系统测试', '验收测试'), answer: 'A,B,C,D',
    analysis: '单元测试、集成测试、系统测试和验收测试都是常见的测试层次。'
  },
  {
    id: 111, subjectId: 102, type: 'JUDGE', gradingMode: 'AUTO', defaultScore: 10, difficulty: 1,
    content: '敏捷开发强调短周期迭代和持续交付可工作的软件。',
    options: judgeOptions, answer: 'T',
    analysis: '敏捷开发强调快速迭代、持续交付和响应变化。'
  },
  {
    id: 112, subjectId: 102, type: 'FILL', gradingMode: 'AUTO', defaultScore: 10, difficulty: 2,
    content: '软件工程中，用于描述系统静态结构的图是 ______ 图；用于描述对象之间按时间顺序交互的是 ______ 图。',
    answerConfig: fillConfig([
      { acceptAnswers: ['类'] },
      { acceptAnswers: ['时序', '顺序'], ignoreCase: false }
    ]),
    analysis: '类图描述系统静态结构，时序图（顺序图）描述对象之间按时间顺序的交互。'
  },
  {
    id: 113, subjectId: 102, type: 'SHORT', gradingMode: 'MANUAL', defaultScore: 20, difficulty: 2,
    content: '请简述瀑布模型与敏捷开发的主要区别。',
    answerConfig: shortConfig(
      '瀑布模型按需求、设计、编码、测试、维护分阶段串行推进，强调前期需求冻结和文档评审，变更成本较高；敏捷开发采用短周期迭代，持续交付可工作的软件，通过迭代评审和每日站会快速响应需求变化，更强调团队协作和客户参与。',
      '答出瀑布模型阶段串行、文档驱动得 8 分；答出敏捷短周期迭代、持续交付、响应变化得 8 分；语言条理清晰、能对比说明得 4 分。'
    ),
    analysis: '考查两种典型软件开发模型的对比。'
  },
  {
    id: 114, subjectId: 102, type: 'CODE', gradingMode: 'MANUAL', defaultScore: 20, difficulty: 2,
    content: '编写一个 Python 函数 calculate_average(nums)，返回整数列表 nums 的平均值；当列表为空时返回 0.0。',
    answerConfig: codeConfig(
      ['PYTHON'],
      'def calculate_average(nums):\n    # 请在此处实现\n    return 0.0',
      [{ input: '[1, 2, 3, 4]', output: '2.5', explanation: '四个数的平均值为 2.5' }],
      'def calculate_average(nums):\n    if not nums:\n        return 0.0\n    return sum(nums) / len(nums)',
      '空列表处理正确得 6 分；平均值计算正确得 10 分；函数定义与边界情况规范得 4 分。'
    ),
    analysis: '考查 Python 函数定义、列表求和与空列表边界处理。'
  },

  // ===== Java 程序设计（103）=====
  {
    id: 115, subjectId: 103, type: 'SINGLE', gradingMode: 'AUTO', defaultScore: 15, difficulty: 1,
    content: 'Java 中用于表示类继承的关键字是？',
    options: options4('extends', 'implements', 'import', 'package'), answer: 'A',
    analysis: '类继承使用 extends；implements 用于实现接口。'
  },
  {
    id: 116, subjectId: 103, type: 'SINGLE', gradingMode: 'AUTO', defaultScore: 15, difficulty: 1,
    content: '下列属于 Java 基本数据类型的是？',
    options: options4('String', 'int', 'Integer', 'ArrayList'), answer: 'B',
    analysis: 'int 是 Java 基本数据类型；String、Integer、ArrayList 都是引用类型。'
  },
  {
    id: 117, subjectId: 103, type: 'MULTIPLE', gradingMode: 'AUTO', defaultScore: 15, difficulty: 1,
    content: 'Java 面向对象编程的基本特征包括哪些？',
    options: options4('封装', '继承', '多态', '编译'), answer: 'A,B,C',
    analysis: '面向对象的三大基本特征是封装、继承和多态。'
  },
  {
    id: 118, subjectId: 103, type: 'JUDGE', gradingMode: 'AUTO', defaultScore: 10, difficulty: 2,
    content: 'Java 中 String 是不可变类型，对字符串内容进行修改会产生新的字符串对象。',
    options: judgeOptions, answer: 'T',
    analysis: 'String 内部使用不可变字符数组，每次修改都会产生新对象。'
  },
  {
    id: 119, subjectId: 103, type: 'CODE', gradingMode: 'MANUAL', defaultScore: 25, difficulty: 2,
    content: '编写一个 Java 方法 int sumEven(int[] nums)，返回整型数组中所有偶数的和。',
    answerConfig: codeConfig(
      ['JAVA'],
      'public class Solution {\n    public int sumEven(int[] nums) {\n        // 请在此处实现\n        return 0;\n    }\n}',
      [{ input: '[1, 2, 3, 4]', output: '6', explanation: '偶数 2 与 4 的和为 6' }],
      'public class Solution {\n    public int sumEven(int[] nums) {\n        int sum = 0;\n        for (int num : nums) {\n            if (num % 2 == 0) {\n                sum += num;\n            }\n        }\n        return sum;\n    }\n}',
      '遍历数组并正确判断偶数得 12 分；累加逻辑正确得 8 分；方法签名与代码规范得 5 分。'
    ),
    analysis: '考查数组遍历、取模判断和累加。'
  },
  {
    id: 120, subjectId: 103, type: 'SHORT', gradingMode: 'MANUAL', defaultScore: 20, difficulty: 2,
    content: '请简述 Java 中接口与抽象类的主要区别。',
    answerConfig: shortConfig(
      '接口用于定义能力契约，主要包含抽象方法和常量，一个类可以实现多个接口；抽象类用于抽取 subclass 共有的状态和行为，可以包含构造方法、成员变量和普通方法，一个类只能继承一个抽象类。',
      '答出接口定义契约、可多实现得 8 分；答出抽象类可含状态和行为、只能单继承得 8 分；表述清晰、有对比得 4 分。'
    ),
    analysis: '考查接口与抽象类在职责和语法上的区别。'
  },

  // ===== 计算机网络基础（104）=====
  {
    id: 121, subjectId: 104, type: 'SINGLE', gradingMode: 'AUTO', defaultScore: 20, difficulty: 1,
    content: 'HTTP 协议默认使用的端口号是？',
    options: options4('21', '22', '80', '443'), answer: 'C',
    analysis: 'HTTP 默认端口是 80；HTTPS 默认端口是 443。'
  },
  {
    id: 122, subjectId: 104, type: 'SINGLE', gradingMode: 'AUTO', defaultScore: 20, difficulty: 1,
    content: '下列属于传输层协议的是？',
    options: options4('HTTP', 'TCP', 'IP', 'ARP'), answer: 'B',
    analysis: 'TCP 和 UDP 属于传输层协议；HTTP 是应用层协议；IP 是网络层协议；ARP 用于地址解析。'
  },
  {
    id: 123, subjectId: 104, type: 'MULTIPLE', gradingMode: 'AUTO', defaultScore: 20, difficulty: 2,
    content: '下列属于 TCP 协议特点的有？',
    options: options4('面向连接', '可靠传输', '无连接', '提供拥塞控制'), answer: 'A,B,D',
    analysis: 'TCP 是面向连接的可靠传输协议，并提供流量控制和拥塞控制；无连接是 UDP 的特点。'
  },
  {
    id: 124, subjectId: 104, type: 'JUDGE', gradingMode: 'AUTO', defaultScore: 20, difficulty: 1,
    content: 'HTTPS 是在 HTTP 基础上加入 TLS/SSL 加密层形成的安全协议。',
    options: judgeOptions, answer: 'T',
    analysis: 'HTTPS 通过 TLS/SSL 加密 HTTP 通信，保证传输机密性与完整性。'
  },
  {
    id: 125, subjectId: 104, type: 'FILL', gradingMode: 'AUTO', defaultScore: 20, difficulty: 2,
    content: 'IPv4 地址由 ______ 位二进制数组成；DNS 的主要作用是将域名解析为 ______ 地址。',
    answerConfig: fillConfig([
      { acceptAnswers: ['32'] },
      { acceptAnswers: ['IP', 'IP地址'], ignoreCase: true }
    ]),
    analysis: 'IPv4 地址长度为 32 位；DNS 用于域名与 IP 地址之间的解析。'
  },

  // ===== Vue 与微信小程序开发（1）新增题型 =====
  {
    id: 126, subjectId: 1, type: 'FILL', gradingMode: 'AUTO', defaultScore: 10, difficulty: 2,
    content: 'Vue 3 中用于创建基本类型响应式数据的 API 是 ______，用于创建对象响应式代理的 API 是 ______。',
    answerConfig: fillConfig([
      { acceptAnswers: ['ref'] },
      { acceptAnswers: ['reactive'] }
    ]),
    analysis: 'ref 常用于基本类型，reactive 用于对象类型的响应式代理。'
  },
  {
    id: 127, subjectId: 1, type: 'SHORT', gradingMode: 'MANUAL', defaultScore: 15, difficulty: 2,
    content: '请简述 Vue 3 中父子组件之间常见的通信方式。',
    answerConfig: shortConfig(
      '父组件通过 props 向子组件传递数据，子组件通过 emit 触发自定义事件向父组件回传数据；跨层级可以使用 provide/inject；复杂共享状态可以使用 Pinia；父组件还可以通过模板 ref 访问子组件暴露的方法。',
      '答出 props 父传子得 5 分；答出 emit 子传父得 5 分；补充 provide/inject、Pinia 或 ref 等方式得 5 分。'
    ),
    analysis: '考查 Vue 3 组件通信的基本方式。'
  },
  {
    id: 128, subjectId: 1, type: 'MEDIA', gradingMode: 'MANUAL', defaultScore: 10, difficulty: 2,
    content: '请上传一张小程序页面运行截图，并简要说明页面布局与主要功能。',
    answerConfig: mediaConfig(
      '请上传 1 张页面运行截图，并填写不少于 10 个字的布局与主要功能说明。',
      '截图为小程序真实运行页面，能清晰看到主要区域；文字说明包含页面布局与核心功能。',
      '截图清晰真实得 5 分；布局说明准确得 2 分；功能说明完整得 3 分。'
    ),
    analysis: '考查小程序页面截图与功能说明能力。'
  },
  {
    id: 129, subjectId: 1, type: 'CODE', gradingMode: 'MANUAL', defaultScore: 15, difficulty: 3,
    content: '编写一个 JavaScript 函数 debounce(fn, delay)，返回防抖后的函数：在停止触发 delay 毫秒后才执行 fn。',
    answerConfig: codeConfig(
      ['JAVASCRIPT'],
      'function debounce(fn, delay) {\n  // 请在此处实现\n}',
      [{ input: '输入事件连续触发 3 次，间隔 100ms，delay=300', output: '仅执行 1 次 fn', explanation: '每次触发都会清除上一次定时器' }],
      'function debounce(fn, delay) {\n  let timer = null;\n  return function (...args) {\n    clearTimeout(timer);\n    timer = setTimeout(() => fn.apply(this, args), delay);\n  };\n}',
      '使用闭包保存定时器得 5 分；每次触发清除旧定时器得 5 分；正确设置延迟并保留参数得 5 分。'
    ),
    analysis: '考查闭包与定时器的综合运用。'
  },
  {
    id: 130, subjectId: 1, type: 'SINGLE', gradingMode: 'AUTO', defaultScore: 10, difficulty: 1,
    content: '微信小程序中用于发起网络请求的 API 是？',
    options: options4('wx.request', 'wx.navigateTo', 'wx.showToast', 'wx.setStorageSync'), answer: 'A',
    analysis: 'wx.request 用于发起 HTTPS 网络请求。'
  },
  {
    id: 131, subjectId: 1, type: 'MULTIPLE', gradingMode: 'AUTO', defaultScore: 10, difficulty: 1,
    content: '下列属于微信小程序页面生命周期函数的有？',
    options: options4('onLoad', 'onShow', 'onReady', 'onUnload'), answer: 'A,B,C,D',
    analysis: 'onLoad、onShow、onReady、onUnload 都是页面生命周期函数。'
  }
]

const allQuestions = { ...existingQuestions }
newQuestions.forEach((q) => { allQuestions[q.id] = q })

const papers = [
  {
    id: 101, subjectId: 101, title: '数据库原理与应用期中试卷',
    description: '覆盖关系模型、SQL 查询、事务 ACID 与 MySQL 基础，满分 100 分。',
    durationMinutes: 90, status: 'PUBLISHED',
    items: [
      { qid: 101, score: 15, order: 1 }, { qid: 102, score: 15, order: 2 }, { qid: 103, score: 15, order: 3 },
      { qid: 104, score: 10, order: 4 }, { qid: 105, score: 15, order: 5 }, { qid: 106, score: 30, order: 6 }
    ]
  },
  {
    id: 102, subjectId: 102, title: '软件工程基础综合测验卷',
    description: '覆盖软件生命周期、测试层次、瀑布与敏捷模型，含简答与编程题，满分 100 分。',
    durationMinutes: 60, status: 'PUBLISHED',
    items: [
      { qid: 108, score: 15, order: 1 }, { qid: 109, score: 10, order: 2 }, { qid: 110, score: 15, order: 3 },
      { qid: 111, score: 10, order: 4 }, { qid: 112, score: 10, order: 5 }, { qid: 113, score: 20, order: 6 },
      { qid: 114, score: 20, order: 7 }
    ]
  },
  {
    id: 103, subjectId: 103, title: 'Java 程序设计阶段测验卷',
    description: '覆盖继承、基本类型、面向对象特征、String 与数组编程，满分 100 分。',
    durationMinutes: 75, status: 'PUBLISHED',
    items: [
      { qid: 115, score: 15, order: 1 }, { qid: 116, score: 15, order: 2 }, { qid: 117, score: 15, order: 3 },
      { qid: 118, score: 10, order: 4 }, { qid: 120, score: 20, order: 5 }, { qid: 119, score: 25, order: 6 }
    ]
  },
  {
    id: 104, subjectId: 104, title: '计算机网络基础随堂练习卷',
    description: '覆盖 HTTP/HTTPS、TCP、IPv4 与 DNS 基础，全部为客观题，满分 100 分。',
    durationMinutes: 45, status: 'PUBLISHED',
    items: [
      { qid: 121, score: 20, order: 1 }, { qid: 122, score: 20, order: 2 }, { qid: 123, score: 20, order: 3 },
      { qid: 124, score: 20, order: 4 }, { qid: 125, score: 20, order: 5 }
    ]
  },
  {
    id: 105, subjectId: 1, title: 'Vue 与微信小程序综合实践考核卷',
    description: '覆盖 Vue 3 响应式、组件通信、小程序 API 与前端编程，含简答、多媒体与编程题，满分 100 分。',
    durationMinutes: 90, status: 'PUBLISHED',
    items: [
      { qid: 1, score: 10, order: 1 }, { qid: 2, score: 10, order: 2 }, { qid: 3, score: 10, order: 3 },
      { qid: 4, score: 10, order: 4 }, { qid: 130, score: 10, order: 5 }, { qid: 126, score: 10, order: 6 },
      { qid: 127, score: 15, order: 7 }, { qid: 128, score: 10, order: 8 }, { qid: 129, score: 15, order: 9 }
    ]
  }
]

const exams = [
  {
    id: 101, paperId: 101, subjectId: 101, title: '数据库原理与应用期中考试',
    description: '2026 秋季学期数据库原理期中考试，含客观题、填空题和 1 道简答题。',
    start: 'DATE_SUB(NOW(), INTERVAL 6 DAY)', end: 'DATE_ADD(NOW(), INTERVAL 10 DAY)',
    durationMinutes: 90, status: 'PUBLISHED', publishedAt: 'DATE_SUB(NOW(), INTERVAL 7 DAY)'
  },
  {
    id: 102, paperId: 102, subjectId: 102, title: '软件工程基础综合测验',
    description: '覆盖软件生命周期与敏捷开发，含简答题和编程题，需教师人工阅卷。',
    start: 'DATE_SUB(NOW(), INTERVAL 4 DAY)', end: 'DATE_ADD(NOW(), INTERVAL 8 DAY)',
    durationMinutes: 60, status: 'PUBLISHED', publishedAt: 'DATE_SUB(NOW(), INTERVAL 5 DAY)'
  },
  {
    id: 103, paperId: 103, subjectId: 103, title: 'Java 程序设计阶段测验',
    description: 'Java 面向对象与数组编程阶段测验，含简答题和编程题。',
    start: 'DATE_SUB(NOW(), INTERVAL 3 DAY)', end: 'DATE_ADD(NOW(), INTERVAL 12 DAY)',
    durationMinutes: 75, status: 'PUBLISHED', publishedAt: 'DATE_SUB(NOW(), INTERVAL 4 DAY)'
  },
  {
    id: 104, paperId: 104, subjectId: 104, title: '计算机网络基础随堂练习',
    description: '网络基础随堂练习，纯客观题交卷后自动出分并发布。',
    start: 'DATE_SUB(NOW(), INTERVAL 2 DAY)', end: 'DATE_ADD(NOW(), INTERVAL 14 DAY)',
    durationMinutes: 45, status: 'PUBLISHED', publishedAt: 'DATE_SUB(NOW(), INTERVAL 2 DAY)'
  },
  {
    id: 105, paperId: 101, subjectId: 101, title: '数据库原理期末考试（筹备中）',
    description: '期末考试草稿，待确认考试时间与考场安排后发布。',
    start: 'DATE_ADD(NOW(), INTERVAL 5 DAY)', end: 'DATE_ADD(NOW(), INTERVAL 12 DAY)',
    durationMinutes: 120, status: 'DRAFT', publishedAt: null
  },
  {
    id: 106, paperId: 105, subjectId: 1, title: 'Vue 与微信小程序综合实践考核',
    description: '综合实践考核，包含单选、多选、判断、填空、简答、多媒体和编程题。',
    start: 'DATE_SUB(NOW(), INTERVAL 2 DAY)', end: 'DATE_ADD(NOW(), INTERVAL 10 DAY)',
    durationMinutes: 90, status: 'PUBLISHED', publishedAt: 'DATE_SUB(NOW(), INTERVAL 3 DAY)'
  }
]

const studentMap = {
  2: 'student01', 3: 'student02', 101: 'student03', 102: 'student04',
  103: 'student05', 104: 'student06', 105: 'student07', 106: 'student08'
}

const manualAnswerTemplates = {
  106: '数据库事务具有原子性、一致性、隔离性和持久性。原子性保证事务中的操作要么全部成功、要么全部回滚；一致性保证数据库从一个合法状态转换到另一个合法状态；隔离性防止并发事务相互干扰；持久性保证事务提交后的修改不会丢失。',
  113: '瀑布模型按需求、设计、编码、测试、维护分阶段串行推进，强调需求在前期尽量冻结，文档驱动、阶段评审严格，但需求变更的成本较高。敏捷开发强调短周期迭代、持续交付可工作的软件，通过迭代评审和每日站会快速响应变化，更依赖团队协作和客户反馈。',
  120: '接口用于定义能力契约，主要包含抽象方法和常量，一个类可以实现多个接口；抽象类用于抽取子类共有的状态和行为，可以有构造方法、成员变量和普通方法，一个类只能继承一个抽象类。接口强调能做什么，抽象类强调是什么。',
  127: '父组件通过 props 向子组件传递数据，子组件通过 emit 触发自定义事件向父组件回传消息；跨层级可以使用 provide/inject，复杂共享状态可以使用 Pinia；父组件也可以通过模板 ref 调用子组件暴露的方法。',
  128: '上传的小程序首页截图包含顶部标题栏、考试卡片列表和底部五个 Tab 导航；首页主要展示待参加考试与最近成绩入口，布局清晰，方便学生快速进入考试和查看通知。',
  114: 'def calculate_average(nums):\n    if not nums:\n        return 0.0\n    return sum(nums) / len(nums)',
  119: 'public class Solution {\n    public int sumEven(int[] nums) {\n        int sum = 0;\n        for (int num : nums) {\n            if (num % 2 == 0) {\n                sum += num;\n            }\n        }\n        return sum;\n    }\n}',
  129: 'function debounce(fn, delay) {\n  let timer = null;\n  return function (...args) {\n    clearTimeout(timer);\n    timer = setTimeout(() => fn.apply(this, args), delay);\n  };\n}'
}

// 每个 exam 的学生记录：wrong 指定错误答案（未列出的客观题默认答对）；manual 指定已评分的人工题（未列出的人工题视为待阅卷）
const examRecords = [
  // 既有考试 id=1（5 道客观题，自动阅卷）新增 6 条学生记录，与既有 record 1（student01）并存
  { id: 101, examId: 1, studentId: 3, hoursAgo: 30, submitMinutes: 42, wrong: {} },
  { id: 102, examId: 1, studentId: 101, hoursAgo: 36, submitMinutes: 55, wrong: { 4: 'T' } },
  { id: 103, examId: 1, studentId: 102, hoursAgo: 40, submitMinutes: 48, wrong: { 1: 'A', 3: 'A,B' } },
  { id: 104, examId: 1, studentId: 103, hoursAgo: 44, submitMinutes: 39, wrong: {} },
  { id: 105, examId: 1, studentId: 104, hoursAgo: 48, submitMinutes: 57, wrong: { 1: 'A', 2: 'B', 4: 'T' } },
  { id: 106, examId: 1, studentId: 105, hoursAgo: 52, submitMinutes: 51, wrong: { 3: 'A,B' } },

  // 数据库期中（exam 101）：4 已发布 + 1 待发布 + 1 待阅卷
  { id: 107, examId: 101, studentId: 2, hoursAgo: 100, submitMinutes: 61, wrong: {}, release: 'PUBLISHED',
    manual: { 106: { score: 24, comment: '事务四项特性说明完整，结合了实际场景，表述清晰。' } } },
  { id: 108, examId: 101, studentId: 101, hoursAgo: 104, submitMinutes: 58, wrong: { 102: 'B' }, release: 'PUBLISHED',
    manual: { 106: { score: 21, comment: 'ACID 要点基本完整，部分特性举例可以更具体。' } } },
  { id: 109, examId: 101, studentId: 102, hoursAgo: 108, submitMinutes: 72, wrong: { 103: 'A,B', 105: { blanks: [{ no: 1, value: '3306' }, { no: 2, value: 'MyISAM' }] } }, release: 'PUBLISHED',
    manual: { 106: { score: 18, comment: '能说明四项特性，隔离性与持久性的例子偏少。' } } },
  { id: 110, examId: 101, studentId: 103, hoursAgo: 112, submitMinutes: 66, wrong: { 101: 'C', 105: { blanks: [{ no: 1, value: '3307' }, { no: 2, value: 'InnoDB' }] } }, release: 'PUBLISHED',
    manual: { 106: { score: 15, comment: '基本概念正确，但对原子性和一致性的区别解释不够清楚。' } } },
  { id: 111, examId: 101, studentId: 104, hoursAgo: 116, submitMinutes: 53, wrong: { 102: 'B' }, release: 'READY',
    manual: { 106: { score: 20, comment: '四项特性齐全，作用说明准确。' } } },
  { id: 112, examId: 101, studentId: 105, hoursAgo: 120, submitMinutes: 45, wrong: { 103: 'A,C' }, manual: {} },

  // 软件工程综合测验（exam 102）：3 已发布 + 1 阅卷中 + 1 待阅卷
  { id: 113, examId: 102, studentId: 3, hoursAgo: 62, submitMinutes: 49, wrong: {}, release: 'PUBLISHED',
    manual: {
      113: { score: 18, comment: '瀑布与敏捷的对比完整，条理清晰。' },
      114: { score: 18, comment: '空列表边界处理正确，代码简洁规范。' }
    } },
  { id: 114, examId: 102, studentId: 101, hoursAgo: 68, submitMinutes: 52, wrong: { 110: 'A,B,C' }, release: 'PUBLISHED',
    manual: {
      113: { score: 16, comment: '能说明两种模型的特点，缺少实际应用场景对比。' },
      114: { score: 15, comment: '平均值计算正确，未处理空列表情况。' }
    } },
  { id: 115, examId: 102, studentId: 102, hoursAgo: 74, submitMinutes: 56, wrong: { 109: 'C', 112: { blanks: [{ no: 1, value: '用例' }, { no: 2, value: '时序' }] } }, release: 'PUBLISHED',
    manual: {
      113: { score: 14, comment: '基本答出瀑布串行与敏捷迭代，表述可以更精炼。' },
      114: { score: 12, comment: '函数可运行，空列表返回了 0 而不是 0.0，边界处理需注意。' }
    } },
  { id: 116, examId: 102, studentId: 104, hoursAgo: 80, submitMinutes: 50, wrong: { 111: 'F' }, release: 'NOT_READY',
    manual: {
      113: { score: 15, comment: '对比要点基本齐全，建议补充文档与评审的差异。' }
    } },
  { id: 117, examId: 102, studentId: 106, hoursAgo: 86, submitMinutes: 44, wrong: { 108: 'B' }, manual: {} },

  // Java 阶段测验（exam 103）：4 已发布 + 1 待阅卷
  { id: 118, examId: 103, studentId: 2, hoursAgo: 38, submitMinutes: 55, wrong: { 117: 'A,B' }, release: 'PUBLISHED',
    manual: {
      120: { score: 18, comment: '接口与抽象类的职责区别回答准确。' },
      119: { score: 23, comment: '遍历与偶数判断正确，代码结构清晰。' }
    } },
  { id: 119, examId: 103, studentId: 3, hoursAgo: 42, submitMinutes: 50, wrong: {}, release: 'PUBLISHED',
    manual: {
      120: { score: 16, comment: '答出接口可多实现与抽象类单继承，成员差异说明偏少。' },
      119: { score: 20, comment: '核心逻辑正确，可补充对 null 入参的处理。' }
    } },
  { id: 120, examId: 103, studentId: 103, hoursAgo: 46, submitMinutes: 62, wrong: { 117: 'A,C' }, release: 'PUBLISHED',
    manual: {
      120: { score: 14, comment: '能够区分接口与抽象类，但继承数量限制表述不够准确。' },
      119: { score: 15, comment: '偶数求和思路正确，循环中取模条件写成了奇数判断。' }
    } },
  { id: 121, examId: 103, studentId: 105, hoursAgo: 50, submitMinutes: 48, wrong: { 118: 'F' }, release: 'PUBLISHED',
    manual: {
      120: { score: 17, comment: '对比清楚，术语使用规范。' },
      119: { score: 18, comment: '功能实现正确，可增加方法注释。' }
    } },
  { id: 122, examId: 103, studentId: 106, hoursAgo: 54, submitMinutes: 43, wrong: { 116: 'C' }, manual: {} },

  // 计算机网络随堂练习（exam 104）：纯客观，全部自动阅卷并发布
  { id: 123, examId: 104, studentId: 2, hoursAgo: 14, submitMinutes: 22, wrong: {} },
  { id: 124, examId: 104, studentId: 101, hoursAgo: 18, submitMinutes: 25, wrong: { 123: 'A,B' } },
  { id: 125, examId: 104, studentId: 102, hoursAgo: 22, submitMinutes: 28, wrong: { 121: 'D', 125: { blanks: [{ no: 1, value: '32' }, { no: 2, value: 'MAC' }] } } },
  { id: 126, examId: 104, studentId: 103, hoursAgo: 26, submitMinutes: 19, wrong: { 122: 'C' } },
  { id: 127, examId: 104, studentId: 104, hoursAgo: 30, submitMinutes: 21, wrong: {} },
  { id: 128, examId: 104, studentId: 105, hoursAgo: 34, submitMinutes: 24, wrong: { 123: 'A,B', 124: 'F' } },

  // Vue 综合实践考核（exam 106）：2 已发布 + 1 阅卷中 + 2 待阅卷
  { id: 129, examId: 106, studentId: 3, hoursAgo: 32, submitMinutes: 63, wrong: {}, release: 'PUBLISHED',
    manual: {
      127: { score: 13, comment: 'props 与 emit 说明清楚，补充了 Pinia 场景。' },
      128: { score: 9, comment: '截图清晰，布局与功能说明完整。' },
      129: { score: 14, comment: '闭包与 clearTimeout 使用正确，防抖逻辑完整。' }
    } },
  { id: 130, examId: 106, studentId: 101, hoursAgo: 38, submitMinutes: 58, wrong: { 3: 'A,B' }, release: 'PUBLISHED',
    manual: {
      127: { score: 12, comment: '父子通信方式基本完整，跨层级通信可以再展开。' },
      128: { score: 8, comment: '截图完整，功能说明较简略。' },
      129: { score: 12, comment: '基础防抖实现正确，未保留原函数的 this 与参数。' }
    } },
  { id: 131, examId: 106, studentId: 102, hoursAgo: 44, submitMinutes: 52, wrong: { 126: { blanks: [{ no: 1, value: 'ref' }, { no: 2, value: 'watch' }] } }, manual: {} },
  { id: 132, examId: 106, studentId: 103, hoursAgo: 50, submitMinutes: 60, wrong: { 4: 'T' }, release: 'NOT_READY',
    manual: {
      127: { score: 11, comment: '答出 props 和 emit，表达略简单。' }
    } },
  { id: 133, examId: 106, studentId: 104, hoursAgo: 56, submitMinutes: 47, wrong: { 2: 'B', 130: 'D' }, manual: {} }
]

function computeFillCorrect(q, studentJson) {
  const cfg = q.answerConfig
  const given = (studentJson && Array.isArray(studentJson.blanks)) ? studentJson.blanks : []
  for (const blank of cfg.blanks) {
    const item = given.find((b) => Number(b.no) === blank.no)
    const raw = item && item.value !== undefined && item.value !== null ? String(item.value).trim() : ''
    if (!raw) return false
    const pool = blank.acceptAnswers || []
    const hit = pool.some((accepted) => {
      const a = String(accepted).trim()
      return blank.ignoreCase === false ? raw === a : raw.toLowerCase() === a.toLowerCase()
    })
    if (!hit) return false
  }
  return true
}

function normalizeMultiple(value) {
  return String(value || '').split(',').map((item) => item.trim().toUpperCase()).filter(Boolean).sort().join(',')
}

function evaluateObjective(q, studentAnswer) {
  if (q.type === 'SINGLE' || q.type === 'JUDGE') {
    return String(studentAnswer || '').trim().toUpperCase() === String(q.answer || '').trim().toUpperCase()
  }
  if (q.type === 'MULTIPLE') {
    return normalizeMultiple(studentAnswer) === normalizeMultiple(q.answer)
  }
  if (q.type === 'FILL') {
    return computeFillCorrect(q, studentAnswer)
  }
  throw new Error('Unsupported objective type ' + q.type)
}

function correctStudentAnswer(q) {
  if (q.type === 'FILL') {
    return {
      blanks: q.answerConfig.blanks.map((blank) => ({
        no: blank.no,
        value: blank.acceptAnswers[0]
      }))
    }
  }
  return q.answer
}

function buildSnapshot(paper) {
  return paper.items.map((item) => {
    const q = allQuestions[item.qid]
    const snapshot = {
      questionId: q.id,
      type: q.type,
      content: q.content,
      options: q.options || [],
      answer: q.answer || '',
      analysis: q.analysis || '',
      difficulty: q.difficulty || 2,
      score: item.score,
      sortOrder: item.order,
      gradingMode: q.gradingMode
    }
    if (q.answerConfig) {
      snapshot.answerConfig = q.answerConfig
    } else {
      snapshot.answerConfig = null
    }
    return snapshot
  })
}

const lines = []
const push = (line = '') => lines.push(line)
push('-- ============================================================')
push('-- 考易通 EasyExam 教师端公网演示数据（V1.1 教师工作台配套）')
push('-- 由 scripts/generate-teacher-demo-seed.mjs 生成，固定主键 + INSERT IGNORE，可重复执行。')
push('-- 不删除既有数据、不写入明文密码；新学生密码哈希从 student01 克隆。')
push('-- 所有业务数据归属 teacher01（id=1）。')
push('-- ============================================================')
push()
push('SET NAMES utf8mb4;')
push('START TRANSACTION;')
push()

push('-- 1. 新增演示学生（student03 ~ student08，密码同 student01）')
students.forEach((s) => {
  push(`INSERT IGNORE INTO \`sys_user\` (\`id\`, \`username\`, \`password\`, \`real_name\`, \`role\`, \`status\`) SELECT ${s.id}, ${hexText(s.username)}, password, ${hexText(s.realName)}, 'STUDENT', 1 FROM \`sys_user\` WHERE \`username\` = 'student01';`)
})
push()

push('-- 2. 新增课程（101 ~ 104）')
push('INSERT IGNORE INTO `subject` (`id`, `name`, `code`, `description`, `teacher_id`, `status`) VALUES')
push(subjects.map((s) => `  (${s.id}, ${hexText(s.name)}, ${hexText(s.code)}, ${hexText(s.description)}, ${TEACHER_ID}, 1)`).join(',\n') + ';')
push()

push('-- 3. 新增题目（101 ~ 131，覆盖 SINGLE / MULTIPLE / JUDGE / FILL / SHORT / MEDIA / CODE）')
const qRows = newQuestions.map((q) => {
  const optionsSql = q.options && q.options.length ? hexJson(q.options) : 'JSON_ARRAY()'
  const answerSql = q.answer ? hexText(q.answer) : "''"
  const configSql = q.answerConfig ? hexJson(q.answerConfig) : 'NULL'
  const analysisSql = q.analysis ? hexText(q.analysis) : "''"
  return `(${q.id}, ${q.subjectId}, '${q.type}', '${q.gradingMode}', ${hexText(q.content)}, ${optionsSql}, ${answerSql}, ${configSql}, ${analysisSql}, ${q.difficulty}, ${num(q.defaultScore)}, ${TEACHER_ID}, 1)`
})
push('INSERT IGNORE INTO `question` (`id`, `subject_id`, `type`, `grading_mode`, `content`, `options`, `answer`, `answer_config`, `analysis`, `difficulty`, `default_score`, `creator_id`, `status`) VALUES')
push(qRows.join(',\n') + ';')
push()

push('-- 4. 新增试卷（101 ~ 105）及试卷题目')
push('INSERT IGNORE INTO `paper` (`id`, `subject_id`, `title`, `description`, `total_score`, `question_count`, `duration_minutes`, `creator_id`, `status`) VALUES')
push(papers.map((p) => {
  const total = p.items.reduce((sum, item) => sum + item.score, 0)
  return `  (${p.id}, ${p.subjectId}, ${hexText(p.title)}, ${hexText(p.description)}, ${num(total)}, ${p.items.length}, ${p.durationMinutes}, ${TEACHER_ID}, '${p.status}')`
}).join(',\n') + ';')
push()
let pqId = 1001
const pqRows = []
papers.forEach((p) => {
  p.items.forEach((item) => {
    pqRows.push(`  (${pqId++}, ${p.id}, ${item.qid}, ${num(item.score)}, ${item.order})`)
  })
})
push('INSERT IGNORE INTO `paper_question` (`id`, `paper_id`, `question_id`, `score`, `sort_order`) VALUES')
push(pqRows.join(',\n') + ';')
push()

push('-- 5. 新增考试（101 ~ 106）及冻结试卷快照')
const examRows = exams.map((e) => {
  const paper = papers.find((p) => p.id === e.paperId)
  const snapshot = buildSnapshot(paper)
  const manualItems = snapshot.filter((item) => item.gradingMode === 'MANUAL')
  const manualCount = manualItems.length
  const manualTotal = manualItems.reduce((sum, item) => sum + item.score, 0)
  const publishedAtSql = e.publishedAt || 'NULL'
  return `  (${e.id}, ${e.paperId}, ${e.subjectId}, ${hexText(e.title)}, ${hexText(e.description)}, ${e.status === 'DRAFT' ? 'NULL' : hexJson(snapshot)}, ${e.start}, ${e.end}, ${e.durationMinutes}, ${manualCount}, ${num(manualTotal)}, '${e.status}', ${TEACHER_ID}, ${publishedAtSql})`
})
push('INSERT IGNORE INTO `exam` (`id`, `paper_id`, `subject_id`, `title`, `description`, `paper_snapshot`, `start_time`, `end_time`, `duration_minutes`, `manual_question_count`, `manual_total_score`, `status`, `publisher_id`, `published_at`) VALUES')
push(examRows.join(',\n') + ';')
push()

push('-- 6. 新增考试记录（101 ~ 133）与答题记录（1001 起）')
const recordRows = []
const answerRows = []
const auditRows = []
let answerId = 1001
let auditId = 1

for (const rec of examRecords) {
  const exam = exams.find((e) => e.id === rec.examId)
  const paperId = exam ? exam.paperId : 1
  const paper = paperId === 1
    ? {
        id: 1, subjectId: 1,
        items: [1, 2, 3, 4, 5].map((qid, index) => ({ qid, score: 20, order: index + 1 }))
      }
    : papers.find((p) => p.id === paperId)
  const snapshot = buildSnapshot(paper)
  const startSql = `DATE_SUB(NOW(), INTERVAL ${rec.hoursAgo} HOUR)`
  const durationMinutes = paper.durationMinutes || exam?.durationMinutes || 60
  const deadlineSql = `DATE_ADD(${startSql}, INTERVAL ${durationMinutes} MINUTE)`
  const submitSql = `DATE_ADD(${startSql}, INTERVAL ${rec.submitMinutes} MINUTE)`
  const gradeSql = `DATE_ADD(${submitSql}, INTERVAL 30 MINUTE)`
  const releaseSql = `DATE_ADD(${submitSql}, INTERVAL 45 MINUTE)`

  let objective = 0
  let subjective = 0
  let correctCount = 0
  let wrongCount = 0
  let unansweredCount = 0
  let manualGradedCount = 0
  const manualCount = snapshot.filter((item) => item.gradingMode === 'MANUAL').length
  let gradingStatus = 'AUTO_COMPLETED'
  let releaseStatus = 'PUBLISHED'
  let releasedAtSql = submitSql
  let releasedBySql = 'NULL'

  const answerBuf = []

  for (const item of snapshot) {
    const q = allQuestions[item.questionId]
    const isManual = q.gradingMode === 'MANUAL'
    if (isManual) {
      const spec = rec.manual && rec.manual[q.id]
      const answerText = (spec && spec.text) || manualAnswerTemplates[q.id] || '学生作答内容'
      let answerJsonSql = 'NULL'
      if (q.type === 'CODE') {
        answerJsonSql = hexJson({ language: q.answerConfig.languages[0] })
      }
      if (spec && typeof spec.score === 'number') {
        manualGradedCount++
        subjective += spec.score
        const comment = spec.comment || '评分完成。'
        answerBuf.push({
          q, answer: '', answerText, answerJsonSql,
          score: spec.score, full: item.score,
          gradingStatus: 'GRADED_MANUAL', gradedBySql: String(TEACHER_ID),
          gradedAtSql: gradeSql, commentSql: hexText(comment),
          audit: { comment }
        })
        if (spec.score >= item.score) correctCount++
        else wrongCount++
      } else {
        answerBuf.push({
          q, answer: '', answerText, answerJsonSql,
          score: 0, full: item.score,
          gradingStatus: 'PENDING_MANUAL', gradedBySql: 'NULL',
          gradedAtSql: 'NULL', commentSql: 'NULL'
        })
        wrongCount++
      }
      continue
    }

    // 客观题
    let studentAnswer
    if (rec.wrong && Object.prototype.hasOwnProperty.call(rec.wrong, q.id)) {
      studentAnswer = rec.wrong[q.id]
    } else {
      studentAnswer = correctStudentAnswer(q)
    }
    const isCorrect = evaluateObjective(q, studentAnswer)
    const score = isCorrect ? item.score : 0
    objective += score
    if (isCorrect) correctCount++
    else wrongCount++
    let answerSql
    let answerJsonSql = 'NULL'
    if (q.type === 'FILL') {
      answerSql = "''"
      const blanks = Array.isArray(studentAnswer?.blanks) ? studentAnswer.blanks : []
      answerJsonSql = hexJson({ blanks })
    } else {
      answerSql = hexText(studentAnswer)
    }
    answerBuf.push({
      q, answerSql, answerJsonSql, score, full: item.score,
      isCorrect: isCorrect ? 1 : 0,
      gradingStatus: 'AUTO_GRADED'
    })
  }

  if (manualCount > 0) {
    if (manualGradedCount === manualCount) {
      gradingStatus = 'COMPLETED'
      if (rec.release === 'PUBLISHED') {
        releaseStatus = 'PUBLISHED'
        releasedAtSql = releaseSql
        releasedBySql = String(TEACHER_ID)
      } else if (rec.release === 'READY') {
        releaseStatus = 'READY'
        releasedAtSql = 'NULL'
        releasedBySql = 'NULL'
      } else {
        releaseStatus = 'NOT_READY'
        releasedAtSql = 'NULL'
        releasedBySql = 'NULL'
      }
    } else if (manualGradedCount > 0) {
      gradingStatus = 'GRADING'
      releaseStatus = 'NOT_READY'
      releasedAtSql = 'NULL'
      releasedBySql = 'NULL'
    } else {
      gradingStatus = 'PENDING_MANUAL'
      releaseStatus = 'NOT_READY'
      releasedAtSql = 'NULL'
      releasedBySql = 'NULL'
    }
  }

  const totalScore = objective + subjective
  const round = (v) => Math.round(v * 100) / 100

  recordRows.push(`  (${rec.id}, ${rec.examId}, ${rec.studentId}, ${paper.id}, ${hexJson(snapshot)}, 'SUBMITTED', ${startSql}, ${deadlineSql}, ${submitSql}, ${num(round(objective))}, ${num(round(subjective))}, ${num(round(totalScore))}, ${correctCount}, ${wrongCount}, ${unansweredCount}, ${snapshot.length}, '${gradingStatus}', '${releaseStatus}', ${releasedAtSql}, ${releasedBySql})`)

  for (const a of answerBuf) {
    const id = answerId++
    const q = a.q
    if (q.gradingMode === 'MANUAL') {
      answerRows.push(`  (${id}, ${rec.id}, ${q.id}, '${q.type}', '', ${hexText(a.answerText)}, ${a.answerJsonSql}, ${a.score >= a.full ? 1 : 0}, ${num(a.score)}, ${num(a.full)}, '${a.gradingStatus}', ${a.gradedBySql}, ${a.gradedAtSql}, ${a.commentSql})`)
      if (a.audit) {
        auditRows.push(`  (${auditId++}, ${rec.id}, ${q.id}, ${TEACHER_ID}, NULL, ${num(a.score)}, 1, ${hexText(a.audit.comment.slice(0, 200))}, ${a.gradedAtSql})`)
      }
    } else if (q.type === 'FILL') {
      answerRows.push(`  (${id}, ${rec.id}, ${q.id}, 'FILL', '', NULL, ${a.answerJsonSql}, ${a.isCorrect}, ${num(a.score)}, ${num(a.full)}, 'AUTO_GRADED', NULL, NULL, NULL)`)
    } else {
      answerRows.push(`  (${id}, ${rec.id}, ${q.id}, '${q.type}', ${a.answerSql}, NULL, NULL, ${a.isCorrect}, ${num(a.score)}, ${num(a.full)}, 'AUTO_GRADED', NULL, NULL, NULL)`)
    }
  }
}

push('INSERT IGNORE INTO `exam_record` (`id`, `exam_id`, `student_id`, `paper_id`, `paper_snapshot`, `status`, `start_time`, `deadline`, `submit_time`, `objective_score`, `subjective_score`, `total_score`, `correct_count`, `wrong_count`, `unanswered_count`, `question_count`, `grading_status`, `release_status`, `released_at`, `released_by`) VALUES')
push(recordRows.join(',\n') + ';')
push()
push('INSERT IGNORE INTO `answer_record` (`id`, `exam_record_id`, `question_id`, `question_type`, `answer`, `answer_text`, `answer_json`, `is_correct`, `score`, `question_score`, `grading_status`, `graded_by`, `graded_at`, `grader_comment`) VALUES')
push(answerRows.join(',\n') + ';')
push()
push('INSERT IGNORE INTO `grading_audit` (`id`, `exam_record_id`, `question_id`, `operator_id`, `old_score`, `new_score`, `comment_changed`, `comment_summary`, `created_at`) VALUES')
push(auditRows.join(',\n') + ';')
push()

push('-- 7. 更新 Stage 0 旧公告文案并新增 2 条教学公告（仅条件替换旧文案，不覆盖人工修改）')
push('UPDATE `announcement` SET `title` = ' + hexText('欢迎使用考易通在线考试系统') + ', `content` = ' + hexText('考易通（EasyExam）已接入课程管理、题库管理、试卷管理、在线考试、自动阅卷与成绩查询功能。请同学们使用统一发放的学生账号登录小程序参加考试，考试期间注意时间并保持网络稳定。') + " WHERE `id` = 1 AND `title` = " + hexText('欢迎使用考易通演示系统') + ';')
push('INSERT IGNORE INTO `announcement` (`id`, `title`, `content`, `publisher_id`, `status`, `published_at`) VALUES')
push(`  (101, ${hexText('2026 秋季学期期末考试安排')}, ${hexText('本学期期末考试已陆续开放，请同学们登录微信小程序查看考试大厅中的考试时间、时长与科目安排，提前 10 分钟做好准备，开考后按服务端时间计时。')}, ${TEACHER_ID}, 1, DATE_SUB(NOW(), INTERVAL 2 DAY)),`)
push(`  (102, ${hexText('在线考试作答与交卷注意事项')}, ${hexText('进入考试前请确认网络稳定；作答过程中答案会自动保存，可从首页继续未完成的考试；考试结束前请点击交卷并确认提交，超时后系统将自动交卷，提交后答卷不可修改。')}, ${TEACHER_ID}, 1, DATE_SUB(NOW(), INTERVAL 1 DAY));`)
push()
push('COMMIT;')
push()
push('-- 校验查询（只读）')
push("SELECT 'users' AS metric, COUNT(*) AS total FROM sys_user WHERE deleted = 0")
push("UNION ALL SELECT 'subjects', COUNT(*) FROM subject WHERE deleted = 0")
push("UNION ALL SELECT 'questions', COUNT(*) FROM question WHERE deleted = 0")
push("UNION ALL SELECT 'papers', COUNT(*) FROM paper WHERE deleted = 0")
push("UNION ALL SELECT 'exams', COUNT(*) FROM exam WHERE deleted = 0")
push("UNION ALL SELECT 'exam_records', COUNT(*) FROM exam_record WHERE deleted = 0")
push("UNION ALL SELECT 'answer_records', COUNT(*) FROM answer_record;")
push()

fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true })
fs.writeFileSync(OUT_FILE, lines.join('\n'), 'utf8')
console.log(JSON.stringify({
  output: OUT_FILE,
  students: students.length,
  subjects: subjects.length,
  newQuestions: newQuestions.length,
  papers: papers.length,
  exams: exams.length,
  examRecords: examRecords.length,
  answerRecords: answerRows.length,
  auditRows: auditRows.length
}, null, 2))
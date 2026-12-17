import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import ElementPlus, { ElMessageBox } from 'element-plus'
import QuestionView from '../QuestionView.vue'
import * as questionApi from '../../api/questions'
import * as subjectApi from '../../api/subjects'

vi.mock('../../api/questions', () => ({
  listQuestions: vi.fn(),
  createQuestion: vi.fn(),
  getQuestion: vi.fn(),
  updateQuestion: vi.fn(),
  updateQuestionStatus: vi.fn(),
  correctQuestionAnswer: vi.fn(),
  deleteQuestion: vi.fn()
}))

vi.mock('../../api/subjects', () => ({
  listSubjects: vi.fn()
}))

const subjects = [
  { id: 1, name: 'Vue 与微信小程序开发' },
  { id: 2, name: '隔离测试课程' }
]

const listRows = [
  {
    id: 1,
    subjectId: 1,
    subjectName: 'Vue 与微信小程序开发',
    type: 'SINGLE',
    gradingMode: 'AUTO',
    content: 'Vue 3 中用于创建响应式对象的 API 是？',
    options: [{ key: 'A', text: 'reactive' }, { key: 'B', text: 'require' }],
    answer: 'SECRET_ANSWER_SINGLE',
    defaultScore: 5,
    difficulty: 3,
    status: 1,
    createdAt: '2026-12-16T10:00:00',
    updatedAt: '2026-12-16T10:00:00'
  },
  {
    id: 2,
    subjectId: 1,
    subjectName: 'Vue 与微信小程序开发',
    type: 'MULTIPLE',
    gradingMode: 'AUTO',
    content: '以下属于 Vue 3 组合式 API 的有？',
    answer: 'A,B',
    defaultScore: 5,
    status: 1,
    createdAt: '2026-12-16T10:05:00'
  },
  {
    id: 3,
    subjectId: 1,
    subjectName: 'Vue 与微信小程序开发',
    type: 'JUDGE',
    gradingMode: 'AUTO',
    content: 'v-if 与 v-show 的渲染行为完全相同。',
    answer: 'F',
    defaultScore: 4,
    status: 1,
    createdAt: '2026-12-16T10:10:00'
  },
  {
    id: 4,
    subjectId: 1,
    subjectName: 'Vue 与微信小程序开发',
    type: 'FILL',
    gradingMode: 'AUTO',
    content: 'Vue 3 通过 ______ 创建响应式对象。',
    answer: 'reactive',
    answerConfig: {
      version: 1,
      blanks: [{ no: 1, acceptAnswers: ['reactive', 'SECRET_FILL_ACCEPT'], ignoreCase: true }],
      scoring: 'ALL_OR_NOTHING',
      whitespaceMode: 'TRIM_COLLAPSE'
    },
    defaultScore: 6,
    status: 1,
    createdAt: '2026-12-16T10:15:00'
  },
  {
    id: 5,
    subjectId: 1,
    subjectName: 'Vue 与微信小程序开发',
    type: 'SHORT',
    gradingMode: 'MANUAL',
    content: '简述 Vue 3 Proxy 响应式原理。',
    answer: null,
    answerConfig: {
      version: 1,
      referenceAnswer: 'SECRET_SHORT_REFERENCE',
      rubric: 'SECRET_SHORT_RUBRIC',
      minWords: 50,
      maxWords: 300
    },
    defaultScore: 10,
    status: 1,
    createdAt: '2026-12-16T10:20:00'
  },
  {
    id: 6,
    subjectId: 2,
    subjectName: '隔离测试课程',
    type: 'MEDIA',
    gradingMode: 'MANUAL',
    content: '提交一段介绍页面布局的录屏或截图。',
    answer: null,
    answerConfig: {
      version: 1,
      instruction: '请上传录屏并说明思路',
      allowedKinds: ['IMAGE', 'VIDEO'],
      maxCount: 2,
      maxFileSizeMb: 5,
      textRequired: true,
      maxTextLength: 200,
      referenceAnswer: '',
      rubric: 'SECRET_MEDIA_RUBRIC'
    },
    defaultScore: 20,
    status: 1,
    createdAt: '2026-12-16T10:25:00'
  },
  {
    id: 7,
    subjectId: 2,
    subjectName: '隔离测试课程',
    type: 'CODE',
    gradingMode: 'MANUAL',
    content: '实现两数之和函数。',
    answer: null,
    answerConfig: {
      version: 1,
      languages: ['JAVA', 'PYTHON'],
      starterCode: 'SECRET_CODE_STARTER',
      ioExamples: [{ input: '1 2', output: '3', explanation: '' }],
      referenceAnswer: 'SECRET_CODE_REFERENCE',
      rubric: 'SECRET_CODE_RUBRIC'
    },
    defaultScore: 20,
    status: 1,
    createdAt: '2026-12-16T10:30:00'
  }
]

const wrap = (records, total = records.length) => ({
  code: 200,
  message: 'ok',
  data: { records, total, page: 1, size: 10 }
})

const mounted = []

function inputByTestId(root, testId) {
  const host = root.find(`[data-testid="${testId}"]`)
  if (!host.exists()) {
    throw new Error(`testid ${testId} not found`)
  }
  if (host.element.matches('input, textarea')) {
    return host
  }
  const nested = host.find('input, textarea')
  return nested.exists() ? nested : host
}

function findAllInputsByTestId(root, testId) {
  return root.findAll(`[data-testid="${testId}"]`).map((el) => (
    el.element.matches('input, textarea') ? el : el.find('input, textarea')
  ))
}

function radioByValue(root, value) {
  const input = root.findAll('input[type="radio"]').find((item) => item.element.value === value)
  if (!input) {
    throw new Error(`radio ${value} not found`)
  }
  return input
}

function selectByTestId(wrapper, testId) {
  return wrapper
    .findAllComponents({ name: 'ElSelect' })
    .find((component) => component.attributes('data-testid') === testId)
}

async function settle() {
  await flushPromises()
  await nextTick()
  await new Promise((resolve) => setTimeout(resolve, 0))
  await nextTick()
}

async function mountView(options = {}) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: QuestionView },
      { path: '/login', component: { template: '<div>login</div>' } }
    ]
  })
  await router.push('/')
  await router.isReady()
  const wrapper = mount(QuestionView, {
    global: { plugins: [ElementPlus, router] },
    attachTo: document.body
  })
  mounted.push(wrapper)
  await settle()
  return { wrapper, router }
}

async function openCreate(wrapper) {
  await wrapper.find('[data-testid="create-question-button"]').trigger('click')
  await settle()
}

async function fillBaseFields(wrapper, content = '测试题干内容') {
  await inputByTestId(wrapper, 'content-input').setValue(content)
}

beforeEach(() => {
  vi.clearAllMocks()
  subjectApi.listSubjects.mockResolvedValue({
    code: 200,
    message: 'ok',
    data: { records: subjects, total: subjects.length }
  })
  questionApi.listQuestions.mockResolvedValue(wrap(listRows))
  vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm')
})

afterEach(() => {
  vi.restoreAllMocks()
  while (mounted.length > 0) {
    mounted.pop().unmount()
  }
  document.body.innerHTML = ''
})

describe('QuestionView 列表、筛选与详情', () => {
  it('加载真实列表 API，展示七题型标签/AUTO-MANUAL/分值/课程/时间，且列表不泄露答案与评分细则', async () => {
    const { wrapper } = await mountView()
    expect(subjectApi.listSubjects).toHaveBeenCalledWith({ page: 1, size: 100 })
    expect(questionApi.listQuestions).toHaveBeenCalledWith({
      page: 1,
      size: 10,
      subjectId: undefined,
      type: undefined,
      keyword: undefined,
      status: undefined
    })
    const tableText = wrapper.find('[data-testid="question-table"]').text()
    for (const label of ['单选题', '多选题', '判断题', '填空题', '简答题', '多媒体题', '编程题']) {
      expect(tableText).toContain(label)
    }
    expect(tableText).toContain('自动阅卷')
    expect(tableText).toContain('人工阅卷')
    expect(tableText).not.toMatch(/AUTO ·|MANUAL ·/)
    expect(tableText).not.toMatch(/answerConfig|后端/)
    expect(tableText).toContain('Vue 与微信小程序开发')
    expect(tableText).toContain('隔离测试课程')
    expect(tableText).toContain('2026-12-16 10:00')
    expect(wrapper.text()).toContain('共 7 道题')

    const viewText = wrapper.text()
    for (const secret of [
      'SECRET_ANSWER_SINGLE',
      'SECRET_FILL_ACCEPT',
      'SECRET_SHORT_REFERENCE',
      'SECRET_SHORT_RUBRIC',
      'SECRET_MEDIA_RUBRIC',
      'SECRET_CODE_STARTER',
      'SECRET_CODE_REFERENCE',
      'SECRET_CODE_RUBRIC'
    ]) {
      expect(viewText).not.toContain(secret)
    }
  })

  it('按课程、题型、状态、关键词筛选与分页，并调用真实 listQuestions 参数', async () => {
    const { wrapper } = await mountView()
    const typeSelect = selectByTestId(wrapper, 'filter-type')
    expect(typeSelect).toBeTruthy()
    typeSelect.vm.$emit('update:modelValue', 'FILL')
    typeSelect.vm.$emit('change', 'FILL')
    await settle()
    expect(questionApi.listQuestions).toHaveBeenLastCalledWith(expect.objectContaining({
      page: 1,
      type: 'FILL'
    }))

    const subjectSelect = selectByTestId(wrapper, 'filter-subject')
    subjectSelect.vm.$emit('update:modelValue', 2)
    subjectSelect.vm.$emit('change', 2)
    await settle()
    expect(questionApi.listQuestions).toHaveBeenLastCalledWith(expect.objectContaining({
      subjectId: 2,
      type: 'FILL'
    }))

    const statusSelect = selectByTestId(wrapper, 'filter-status')
    statusSelect.vm.$emit('update:modelValue', 0)
    statusSelect.vm.$emit('change', 0)
    await settle()
    expect(questionApi.listQuestions).toHaveBeenLastCalledWith(expect.objectContaining({
      status: 0
    }))

    await inputByTestId(wrapper, 'filter-keyword').setValue('Proxy')
    await wrapper.find('[data-testid="search-button"]').trigger('click')
    await settle()
    expect(questionApi.listQuestions).toHaveBeenLastCalledWith(expect.objectContaining({
      page: 1,
      keyword: 'Proxy',
      subjectId: 2,
      type: 'FILL',
      status: 0
    }))

    const pagination = wrapper.findComponent({ name: 'ElPagination' })
    pagination.vm.$emit('current-change', 2)
    await settle()
    expect(questionApi.listQuestions).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }))

    await wrapper.find('[data-testid="reset-button"]').trigger('click')
    await settle()
    expect(questionApi.listQuestions).toHaveBeenLastCalledWith({
      page: 1,
      size: 10,
      subjectId: undefined,
      type: undefined,
      keyword: undefined,
      status: undefined
    })
  })

  it('点击详情调用真实 getQuestion，展示编程题配置与人工阅卷标签', async () => {
    questionApi.listQuestions.mockResolvedValue(wrap([listRows[6]]))
    questionApi.getQuestion.mockResolvedValue({ code: 200, message: 'ok', data: listRows[6] })
    const { wrapper } = await mountView()
    await wrapper.find('[data-testid="detail-question-button"]').trigger('click')
    await settle()
    expect(questionApi.getQuestion).toHaveBeenCalledWith(7)
    const detailText = wrapper.find('[data-testid="question-detail"]').text()
    expect(detailText).toContain('编程题')
    expect(detailText).toContain('人工阅卷')
    expect(detailText).toContain('Java')
    expect(detailText).toContain('Python')
    expect(detailText).not.toMatch(/MANUAL|answerConfig|creatorId|version|编程题 · CODE|后端|不执行/)
    expect(wrapper.find('[data-testid="detail-code-starter"]').text()).toBe('SECRET_CODE_STARTER')
    expect(detailText).toContain('1 2')
    expect(detailText).toContain('SECRET_CODE_RUBRIC')
    expect(detailText).toContain('编程题由教师人工阅卷。')
  })

  it('空列表展示友好空状态', async () => {
    questionApi.listQuestions.mockResolvedValue(wrap([], 0))
    const { wrapper } = await mountView()
    expect(wrapper.text()).toContain('暂无符合条件的题目')
  })
})

describe('QuestionView 创建与编辑', () => {
  it('通过表单创建 SINGLE 题目：旧三题型 payload 不含 answerConfig，成功后刷新列表并关闭弹窗', async () => {
    questionApi.createQuestion.mockResolvedValue({ code: 200, message: 'ok', data: { id: 101 } })
    questionApi.listQuestions
      .mockResolvedValueOnce(wrap(listRows))
      .mockResolvedValueOnce(wrap([{ ...listRows[0], id: 101, content: '新建单选题题干' }, ...listRows]))
    const { wrapper } = await mountView()
    await openCreate(wrapper)
    expect(wrapper.find('.el-dialog__title').text()).toBe('新增题目')
    await fillBaseFields(wrapper, '新建单选题题干')
    const optionInputs = findAllInputsByTestId(wrapper, 'single-option-input')
    await optionInputs[0].setValue('选项 A')
    await optionInputs[1].setValue('选项 B')
    await radioByValue(wrapper, 'B').setValue(true)
    await wrapper.find('[data-testid="save-question-button"]').trigger('click')
    await settle()

    expect(questionApi.createQuestion).toHaveBeenCalledTimes(1)
    const payload = questionApi.createQuestion.mock.calls[0][0]
    expect(payload).toEqual({
      subjectId: 1,
      type: 'SINGLE',
      gradingMode: 'AUTO',
      content: '新建单选题题干',
      options: [{ key: 'A', text: '选项 A' }, { key: 'B', text: '选项 B' }],
      answer: 'B',
      analysis: '',
      difficulty: 3,
      defaultScore: 5,
      status: 1
    })
    expect(payload).not.toHaveProperty('answerConfig')
    expect(payload).not.toHaveProperty('score')
    expect(questionApi.listQuestions).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('新建单选题题干')
    expect(wrapper.findAllComponents({ name: 'ElDialog' })[0].props('modelValue')).toBe(false)
  })

  it('创建 FILL 新题型：发送白名单 answerConfig（两空、多答案、连续编号）且不发送 options/answer', async () => {
    questionApi.createQuestion.mockResolvedValue({ code: 200, message: 'ok', data: { id: 102 } })
    questionApi.listQuestions
      .mockResolvedValueOnce(wrap(listRows))
      .mockResolvedValueOnce(wrap([{ ...listRows[3], id: 102 }, ...listRows]))
    const { wrapper } = await mountView()
    await openCreate(wrapper)
    await radioByValue(wrapper, 'FILL').setValue(true)
    await nextTick()
    expect(wrapper.find('[data-testid="type-change-notice"]').text()).toContain('单选题')
    await fillBaseFields(wrapper, 'Vue 3 使用 ______ 与 ______。')

    await wrapper.find('[data-testid="add-fill-blank"]').trigger('click')
    const addAnswerButtons = wrapper.findAll('[data-testid="add-fill-answer"]')
    await addAnswerButtons[0].trigger('click')
    await addAnswerButtons[1].trigger('click')
    const answerInputs = findAllInputsByTestId(wrapper, 'fill-answer-input')
    expect(answerInputs).toHaveLength(4)
    await answerInputs[0].setValue('Proxy')
    await answerInputs[1].setValue('Proxy 对象')
    await answerInputs[2].setValue('Reflect')
    await answerInputs[3].setValue('Reflect API')

    await wrapper.find('[data-testid="save-question-button"]').trigger('click')
    await settle()
    expect(questionApi.createQuestion).toHaveBeenCalledTimes(1)
    const payload = questionApi.createQuestion.mock.calls[0][0]
    expect(payload).toEqual({
      subjectId: 1,
      type: 'FILL',
      gradingMode: 'AUTO',
      content: 'Vue 3 使用 ______ 与 ______。',
      answerConfig: {
        version: 1,
        blanks: [
          { no: 1, acceptAnswers: ['Proxy', 'Proxy 对象'], ignoreCase: true },
          { no: 2, acceptAnswers: ['Reflect', 'Reflect API'], ignoreCase: true }
        ],
        scoring: 'ALL_OR_NOTHING',
        whitespaceMode: 'TRIM_COLLAPSE'
      },
      analysis: '',
      difficulty: 3,
      defaultScore: 5,
      status: 1
    })
    expect(payload).not.toHaveProperty('options')
    expect(payload).not.toHaveProperty('answer')
    expect(questionApi.listQuestions).toHaveBeenCalledTimes(2)
  })

  it('编辑 FILL 题目：编辑前调用 getQuestion 回显 answerConfig，保存调用 updateQuestion 并刷新列表', async () => {
    const fillRow = listRows[3]
    const fillDetail = {
      ...fillRow,
      id: 4,
      content: 'Vue 3 通过 ______ 创建响应式对象。',
      answerConfig: {
        version: 1,
        blanks: [
          { no: 1, acceptAnswers: ['reactive', 'Proxy'], ignoreCase: true },
          { no: 2, acceptAnswers: ['ref'], ignoreCase: false }
        ],
        scoring: 'PER_BLANK',
        whitespaceMode: 'TRIM'
      }
    }
    questionApi.listQuestions
      .mockResolvedValueOnce(wrap([fillRow]))
      .mockResolvedValueOnce(wrap([{ ...fillRow, content: '编辑后的填空题题干' }]))
    questionApi.getQuestion.mockResolvedValue({ code: 200, message: 'ok', data: fillDetail })
    questionApi.updateQuestion.mockResolvedValue({ code: 200, message: 'ok', data: fillDetail })

    const { wrapper } = await mountView()
    await wrapper.find('[data-testid="edit-question-button"]').trigger('click')
    await settle()
    expect(questionApi.getQuestion).toHaveBeenCalledWith(4)
    expect(wrapper.find('.el-dialog__title').text()).toBe('编辑题目')
    expect(wrapper.findAll('[data-blank-index]')).toHaveLength(2)
    expect(inputByTestId(wrapper, 'content-input').element.value).toBe('Vue 3 通过 ______ 创建响应式对象。')
    const answerInputs = findAllInputsByTestId(wrapper, 'fill-answer-input')
    expect(answerInputs.map((input) => input.element.value)).toEqual(['reactive', 'Proxy', 'ref'])
    expect(wrapper.text()).toContain('第 2 空')

    await inputByTestId(wrapper, 'content-input').setValue('编辑后的填空题题干')
    await wrapper.find('[data-testid="save-question-button"]').trigger('click')
    await settle()

    expect(questionApi.updateQuestion).toHaveBeenCalledTimes(1)
    const [id, payload] = questionApi.updateQuestion.mock.calls[0]
    expect(id).toBe(4)
    expect(payload).toMatchObject({
      subjectId: 1,
      type: 'FILL',
      gradingMode: 'AUTO',
      content: '编辑后的填空题题干',
      answerConfig: {
        version: 1,
        blanks: [
          { no: 1, acceptAnswers: ['reactive', 'Proxy'], ignoreCase: true },
          { no: 2, acceptAnswers: ['ref'], ignoreCase: false }
        ],
        scoring: 'PER_BLANK',
        whitespaceMode: 'TRIM'
      }
    })
    expect(payload).not.toHaveProperty('options')
    expect(payload).not.toHaveProperty('answer')
    expect(questionApi.listQuestions).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('编辑后的填空题题干')
  })

  it('编辑 SHORT/CODE 等新题型时编辑按钮先取详情并回显相应配置', async () => {
    const codeRow = listRows[6]
    questionApi.listQuestions.mockResolvedValue(wrap([codeRow]))
    questionApi.getQuestion.mockResolvedValue({ code: 200, message: 'ok', data: codeRow })
    const { wrapper } = await mountView()
    await wrapper.find('[data-testid="edit-question-button"]').trigger('click')
    await settle()
    expect(questionApi.getQuestion).toHaveBeenCalledWith(7)
    expect(wrapper.find('[data-testid="code-form"]').exists()).toBe(true)
    expect(inputByTestId(wrapper, 'code-starter-input').element.value).toBe('SECRET_CODE_STARTER')
    expect(inputByTestId(wrapper, 'code-rubric-input').element.value).toBe('SECRET_CODE_RUBRIC')
    expect(wrapper.find('[data-testid="code-languages"]').text()).toContain('Java')
    expect(wrapper.find('[data-testid="code-languages"]').text()).toContain('Python')
    const checkedLanguages = wrapper.findAll('[data-testid="code-languages"] input[type="checkbox"]:checked')
    expect(checkedLanguages).toHaveLength(2)
    const exampleInputs = findAllInputsByTestId(wrapper, 'code-example-input')
    const exampleOutputs = findAllInputsByTestId(wrapper, 'code-example-output')
    expect(exampleInputs[0].element.value).toBe('1 2')
    expect(exampleOutputs[0].element.value).toBe('3')
  })
})

describe('QuestionView 错误处理与保护', () => {
  it('前端校验失败时阻止提交并定位字段，保留用户输入', async () => {
    const { wrapper } = await mountView()
    await openCreate(wrapper)
    await fillBaseFields(wrapper, '保留的题干')
    const optionInputs = findAllInputsByTestId(wrapper, 'single-option-input')
    await optionInputs[0].setValue('A 选项')
    await optionInputs[1].setValue('')
    await wrapper.find('[data-testid="save-question-button"]').trigger('click')
    await settle()
    expect(questionApi.createQuestion).not.toHaveBeenCalled()
    expect(wrapper.find('[data-testid="form-server-error"]').text()).toContain('表单校验未通过')
    expect(wrapper.find('[data-error-for="options[1].text"]').text()).toContain('不能为空')
    expect(inputByTestId(wrapper, 'content-input').element.value).toBe('保留的题干')
  })

  it('后端 400 时保留表单数据、定位字段错误并在顶部显示摘要', async () => {
    const backendError = {
      status: 400,
      code: 400,
      message: '第 1 空的可接受答案不能重复',
      backendMessage: 'answerConfig.blanks[0].acceptAnswers: 第 1 空的可接受答案不能重复; content: 题干长度不能超过 5000'
    }
    questionApi.createQuestion.mockRejectedValue(backendError)
    const { wrapper } = await mountView()
    await openCreate(wrapper)
    await radioByValue(wrapper, 'FILL').setValue(true)
    await nextTick()
    await fillBaseFields(wrapper, '需要保留的填空题干')
    await inputByTestId(wrapper, 'fill-answer-input').setValue('reactive')
    await wrapper.find('[data-testid="save-question-button"]').trigger('click')
    await settle()

    expect(questionApi.createQuestion).toHaveBeenCalledTimes(1)
    expect(wrapper.find('.el-dialog__title').text()).toBe('新增题目')
    expect(wrapper.find('[data-testid="form-server-error"]').text()).toContain('后端校验未通过，请检查标红字段后重试')
    expect(wrapper.find('[data-error-for="answerConfig.blanks[0].acceptAnswers"]').text())
      .toBe('第 1 空的可接受答案不能重复')
    expect(wrapper.find('[data-error-for="content"]').text()).toBe('题干长度不能超过 5000')
    expect(inputByTestId(wrapper, 'content-input').element.value).toBe('需要保留的填空题干')
    expect(inputByTestId(wrapper, 'fill-answer-input').element.value).toBe('reactive')
    expect(questionApi.listQuestions).toHaveBeenCalledTimes(1)
  })

  it('后端 500 不暴露内部堆栈，提示稍后重试并保留输入', async () => {
    questionApi.createQuestion.mockRejectedValue({
      status: 500,
      message: 'java.lang.NullPointerException at com.easyexam.SecretService.line(42)',
      backendMessage: 'java.lang.NullPointerException at com.easyexam.SecretService.line(42)'
    })
    const { wrapper } = await mountView()
    await openCreate(wrapper)
    await fillBaseFields(wrapper, '500 错误保留的题干')
    const optionInputs = findAllInputsByTestId(wrapper, 'single-option-input')
    await optionInputs[0].setValue('A')
    await optionInputs[1].setValue('B')
    await radioByValue(wrapper, 'A').setValue(true)
    await wrapper.find('[data-testid="save-question-button"]').trigger('click')
    await settle()

    const banner = wrapper.find('[data-testid="form-server-error"]').text()
    expect(banner).toBe('服务器处理失败，请稍后重试')
    expect(wrapper.text()).not.toContain('NullPointerException')
    expect(wrapper.text()).not.toContain('SecretService')
    expect(inputByTestId(wrapper, 'content-input').element.value).toBe('500 错误保留的题干')
  })

  it('编辑时 404 给出明确提示且不打开编辑弹窗', async () => {
    questionApi.listQuestions.mockResolvedValue(wrap([listRows[0]]))
    questionApi.getQuestion.mockRejectedValue({
      status: 404,
      message: '题目不存在',
      backendMessage: '题目不存在'
    })
    const { wrapper } = await mountView()
    await wrapper.find('[data-testid="edit-question-button"]').trigger('click')
    await settle()
    expect(questionApi.getQuestion).toHaveBeenCalledWith(1)
    expect(wrapper.find('.el-dialog__title').exists()).toBe(false)
    expect(document.body.textContent).toContain('题目不存在')
  })

  it('删除遇 409 状态冲突时保留列表并提示后端原因', async () => {
    questionApi.listQuestions.mockResolvedValue(wrap([listRows[0]]))
    questionApi.deleteQuestion.mockRejectedValue({
      status: 409,
      message: '题目已被试卷引用，不能删除，请改为停用',
      backendMessage: '题目已被试卷引用，不能删除，请改为停用'
    })
    const { wrapper } = await mountView()
    await wrapper.find('[data-testid="delete-question-button"]').trigger('click')
    await settle()
    expect(ElMessageBox.confirm).toHaveBeenCalled()
    expect(questionApi.deleteQuestion).toHaveBeenCalledWith(1)
    expect(document.body.textContent).toContain('题目已被试卷引用，不能删除，请改为停用')
    expect(wrapper.text()).toContain('Vue 3 中用于创建响应式对象的 API 是？')
  })

  it('保存中禁用保存按钮，重复点击只发送一次请求', async () => {
    let resolveCreate
    questionApi.createQuestion.mockImplementation(() => new Promise((resolve) => {
      resolveCreate = resolve
    }))
    const { wrapper } = await mountView()
    await openCreate(wrapper)
    await fillBaseFields(wrapper, '防重复提交题干')
    const optionInputs = findAllInputsByTestId(wrapper, 'single-option-input')
    await optionInputs[0].setValue('A')
    await optionInputs[1].setValue('B')
    await radioByValue(wrapper, 'A').setValue(true)

    const saveButton = wrapper.find('[data-testid="save-question-button"]')
    await saveButton.trigger('click')
    await nextTick()
    expect(saveButton.attributes('disabled')).toBeDefined()
    expect(saveButton.text()).toContain('保存中')
    await saveButton.trigger('click')
    await wrapper.find('[data-testid="cancel-question-button"]').trigger('click')
    expect(questionApi.createQuestion).toHaveBeenCalledTimes(1)

    resolveCreate({ code: 200, message: 'ok', data: { id: 200 } })
    await settle()
    expect(questionApi.listQuestions).toHaveBeenCalledTimes(2)
  })

  it('未保存关闭弹窗时要求确认；选择继续编辑则不关闭并保留输入', async () => {
    ElMessageBox.confirm.mockRejectedValueOnce('cancel')
    const { wrapper } = await mountView()
    await openCreate(wrapper)
    await fillBaseFields(wrapper, '未保存的修改')
    await wrapper.find('[data-testid="cancel-question-button"]').trigger('click')
    await settle()
    expect(ElMessageBox.confirm).toHaveBeenCalledTimes(1)
    expect(wrapper.find('.el-dialog__title').exists()).toBe(true)
    expect(inputByTestId(wrapper, 'content-input').element.value).toBe('未保存的修改')
  })

  it('客观题可更正标准答案，确认后调用专用接口并刷新列表', async () => {
    questionApi.getQuestion.mockResolvedValue({
      code: 200,
      message: 'ok',
      data: {
        id: 1,
        subjectId: 1,
        type: 'SINGLE',
        content: listRows[0].content,
        options: listRows[0].options,
        answer: 'A'
      }
    })
    questionApi.correctQuestionAnswer.mockResolvedValue({
      code: 200,
      message: 'ok',
      data: {
        questionId: 1,
        oldAnswer: 'A',
        newAnswer: 'B',
        affectedExamCount: 1,
        affectedRecordCount: 3,
        regradedRecordCount: 2,
        changedRecordCount: 2
      }
    })
    const { wrapper } = await mountView()
    const buttons = wrapper.findAll('[data-testid="correct-answer-button"]')
    expect(buttons).toHaveLength(3)
    await buttons[0].trigger('click')
    await settle()
    expect(questionApi.getQuestion).toHaveBeenCalledWith(1)
    expect(wrapper.find('.el-dialog__title').text()).toBe('更正标准答案并重算成绩')
    expect(wrapper.text()).toContain('当前标准答案：A')
    expect(wrapper.text()).toContain('已发布成绩会同步变化')

    selectByTestId(wrapper, 'new-answer-select').vm.$emit('update:modelValue', 'B')
    await settle()
    await wrapper.find('[data-testid="confirm-correct-answer-button"]').trigger('click')
    await settle()

    expect(ElMessageBox.confirm).toHaveBeenCalled()
    expect(questionApi.correctQuestionAnswer).toHaveBeenCalledWith(1, { answer: 'B' })
    expect(questionApi.listQuestions).toHaveBeenCalledTimes(2)
  })
})
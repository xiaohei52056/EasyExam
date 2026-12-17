import { afterEach, describe, expect, it } from 'vitest'
import { nextTick, reactive } from 'vue'
import { mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import QuestionForm from '../QuestionForm.vue'
import { createDefaultForm } from '../../../domain/questionForm'

const mounted = []

function mountForm(options = {}) {
  const form = options.form || reactive(createDefaultForm())
  const wrapper = mount(QuestionForm, {
    props: {
      form,
      subjects: [
        { id: 1, name: 'Vue 与微信小程序开发' },
        { id: 2, name: '测试课程' }
      ],
      errors: {},
      mode: 'create',
      initialType: form.type,
      serverMessage: '',
      saving: false,
      ...options.props
    },
    global: { plugins: [ElementPlus] },
    attachTo: document.body
  })
  mounted.push(wrapper)
  return { wrapper, form }
}

function inputByTestId(wrapper, testId) {
  const host = wrapper.find(`[data-testid="${testId}"]`)
  if (!host.exists()) {
    throw new Error(`testid ${testId} not found`)
  }
  if (host.element.matches('input, textarea')) {
    return host
  }
  const nested = host.find('input, textarea')
  return nested.exists() ? nested : host
}

function radioByValue(wrapper, value) {
  const input = wrapper.findAll('input[type="radio"]').find((item) => item.element.value === value)
  if (!input) {
    throw new Error(`radio ${value} not found`)
  }
  return input
}

afterEach(() => {
  while (mounted.length > 0) {
    mounted.pop().unmount()
  }
  document.body.innerHTML = ''
})

describe('QuestionForm 七题型动态表单', () => {
  it('渲染七种题型、按题型切换配置区与阅卷方式，并提示配置变化', async () => {
    const { wrapper, form } = mountForm()
    const typeGroupText = wrapper.find('[data-testid="question-type-group"]').text()
    expect(typeGroupText).toContain('单选题')
    expect(typeGroupText).toContain('多选题')
    expect(typeGroupText).toContain('判断题')
    expect(typeGroupText).toContain('填空题')
    expect(typeGroupText).toContain('简答题')
    expect(typeGroupText).toContain('多媒体题')
    expect(typeGroupText).toContain('编程题')
    expect(wrapper.find('[data-testid="single-form"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="grading-mode"]').text()).toContain('自动阅卷')
    expect(wrapper.find('[data-testid="grading-mode"]').text()).not.toContain('AUTO')
    expect(wrapper.find('[data-testid="type-change-notice"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="type-switch-hint"]').text()).toContain('切换题型')

    const expected = [
      ['SINGLE', 'single-form', '自动阅卷'],
      ['MULTIPLE', 'multiple-form', '自动阅卷'],
      ['JUDGE', 'judge-form', '自动阅卷'],
      ['FILL', 'fill-form', '自动阅卷'],
      ['SHORT', 'short-form', '人工阅卷'],
      ['MEDIA', 'media-form', '人工阅卷'],
      ['CODE', 'code-form', '人工阅卷']
    ]

    for (const [code, testId, mode] of expected) {
      await radioByValue(wrapper, code).setValue(true)
      await nextTick()
      expect(form.type).toBe(code)
      expect(wrapper.find(`[data-testid="${testId}"]`).exists()).toBe(true)
      const modeText = wrapper.find('[data-testid="grading-mode"]').text()
      expect(modeText).toContain(mode)
      expect(modeText).not.toMatch(/AUTO|MANUAL/)
      expect(wrapper.text()).not.toMatch(/answerConfig|后端|旧三题型|v1|枚举|MediaKind/)
    }
    expect(wrapper.find('[data-testid="type-change-notice"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="type-change-notice"]').text()).toContain('题型已从「单选题」切换为「编程题」')
  })

  it('切换题型不会静默丢失已输入内容，切回可恢复', async () => {
    const { wrapper, form } = mountForm()
    await inputByTestId(wrapper, 'content-input').setValue('公共题干内容')
    const optionInputs = wrapper.findAll('[data-testid="single-option-input"]').map((el) => el.element.matches('input') ? el : el.find('input'))
    await optionInputs[0].setValue('选项 A 内容')
    await optionInputs[1].setValue('选项 B 内容')
    expect(form.content).toBe('公共题干内容')

    await radioByValue(wrapper, 'FILL').setValue(true)
    await nextTick()
    const fillInput = inputByTestId(wrapper, 'fill-answer-input')
    await fillInput.setValue('reactive')
    expect(form.fill.blanks[0].acceptAnswers[0]).toBe('reactive')

    await radioByValue(wrapper, 'CODE').setValue(true)
    await nextTick()
    await inputByTestId(wrapper, 'code-starter-input').setValue('function solve() {}')
    expect(form.code.starterCode).toBe('function solve() {}')

    await radioByValue(wrapper, 'FILL').setValue(true)
    await nextTick()
    expect(inputByTestId(wrapper, 'fill-answer-input').element.value).toBe('reactive')
    expect(inputByTestId(wrapper, 'content-input').element.value).toBe('公共题干内容')

    await radioByValue(wrapper, 'SINGLE').setValue(true)
    await nextTick()
    const restoredOptions = wrapper.findAll('[data-testid="single-option-input"]').map((el) => el.element.matches('input') ? el : el.find('input'))
    expect(restoredOptions[0].element.value).toBe('选项 A 内容')
    expect(restoredOptions[1].element.value).toBe('选项 B 内容')
    expect(wrapper.find('[data-testid="type-change-notice"]').exists()).toBe(false)
  })

  it('编辑模式切换题型时明确提示原配置不会随本次保存提交', async () => {
    const form = reactive(createDefaultForm())
    const { wrapper } = mountForm({ form, props: { mode: 'edit', initialType: 'SHORT' } })
    await radioByValue(wrapper, 'MEDIA').setValue(true)
    await nextTick()
    const notice = wrapper.find('[data-testid="type-change-notice"]').text()
    expect(notice).toContain('原题型已填内容仍保留')
    expect(notice).toContain('不会随本次保存提交')
  })
})

describe('FILL 填空题动态表单', () => {
  it('支持添加/删除空位并自动连续编号，支持每空多个可接受答案', async () => {
    const form = reactive(createDefaultForm())
    form.type = 'FILL'
    const { wrapper } = mountForm({ form })

    expect(wrapper.findAll('[data-blank-index]')).toHaveLength(1)
    await wrapper.find('[data-testid="add-fill-blank"]').trigger('click')
    expect(form.fill.blanks.map((blank) => blank.no)).toEqual([1, 2])
    expect(wrapper.findAll('[data-blank-index]')).toHaveLength(2)
    expect(wrapper.text()).toContain('第 2 空')

    const addAnswerButtons = wrapper.findAll('[data-testid="add-fill-answer"]')
    await addAnswerButtons[0].trigger('click')
    expect(form.fill.blanks[0].acceptAnswers).toHaveLength(2)
    const firstBlankInputs = wrapper.find('[data-blank-index="0"]')
      .findAll('[data-testid="fill-answer-input"]')
      .map((el) => el.element.matches('input') ? el : el.find('input'))
    await firstBlankInputs[0].setValue('reactive')
    await firstBlankInputs[1].setValue('响应式对象')
    expect(form.fill.blanks[0].acceptAnswers).toEqual(['reactive', '响应式对象'])

    await wrapper.findAll('[data-testid="remove-fill-blank"]')[0].trigger('click')
    expect(form.fill.blanks).toHaveLength(1)
    expect(form.fill.blanks[0].no).toBe(1)
    expect(wrapper.text()).toContain('第 1 空')
    expect(wrapper.text()).not.toContain('第 2 空')
    expect(wrapper.find('[data-testid="remove-fill-blank"]').attributes('disabled')).toBeDefined()
  })

  it('展示后端 answerConfig 字段级错误，不改动用户输入', async () => {
    const form = reactive(createDefaultForm())
    form.type = 'FILL'
    form.fill.blanks[0].acceptAnswers[0] = 'reactive'
    const { wrapper } = mountForm({ form })
    await wrapper.setProps({
      errors: {
        'answerConfig.blanks[0].acceptAnswers[0]': '第 1 空的可接受答案不能重复'
      }
    })
    expect(wrapper.find('[data-error-for="answerConfig.blanks[0].acceptAnswers[0]"]').text())
      .toBe('第 1 空的可接受答案不能重复')
    expect(inputByTestId(wrapper, 'fill-answer-input').element.value).toBe('reactive')
  })
})

describe('SHORT 简答题评分细则表单', () => {
  it('支持多条评分项、评价点与分值，并显示人工阅卷', async () => {
    const form = reactive(createDefaultForm())
    form.type = 'SHORT'
    form.defaultScore = 10
    const { wrapper } = mountForm({ form })
    expect(wrapper.text()).toContain('人工阅卷')
    expect(wrapper.text()).not.toMatch(/MANUAL|answerConfig|后端|v1/)

    await wrapper.find('[data-testid="add-rubric-item"]').trigger('click')
    expect(form.short.rubricItems).toHaveLength(1)
    expect(form.short.rubricItems[0].score).toBe(10)
    await inputByTestId(wrapper, 'rubric-point-input').setValue('答出 Proxy 拦截')

    await wrapper.find('[data-testid="add-rubric-item"]').trigger('click')
    expect(form.short.rubricItems).toHaveLength(2)
    expect(form.short.rubricItems[1].score).toBeNull()
    const pointInputs = wrapper.findAll('[data-testid="rubric-point-input"]').map((el) => el.element.matches('input') ? el : el.find('input'))
    await pointInputs[1].setValue('答出 defineProperty 局限')
    form.short.rubricItems[0].score = 4
    form.short.rubricItems[1].score = 6
    await nextTick()

    const summary = wrapper.find('[data-testid="rubric-summary"]').text()
    expect(summary).toContain('已配置 2 条评分项')
    expect(summary).toContain('10')
    expect(summary).not.toContain('不一致')
    expect(form.short.rubricItems[0].point).toBe('答出 Proxy 拦截')
    expect(form.short.rubricItems[1].point).toBe('答出 defineProperty 局限')

    await wrapper.setProps({
      errors: {
        'answerConfig.rubricItems[0].score': '评分项分值必须大于 0',
        'answerConfig.rubricSum': '评分项分值合计 8 分，必须与题目分值 10 分一致'
      }
    })
    expect(wrapper.find('[data-error-for="answerConfig.rubricItems[0].score"]').exists()).toBe(true)
    expect(wrapper.find('[data-error-for="answerConfig.rubricSum"]').text()).toContain('必须与题目分值 10 分一致')
  })
})

describe('MEDIA 多媒体题配置表单', () => {
  it('展示图片/音频/视频/文档类型与大小提示，不包含开发说明和文件上传入口', async () => {
    const form = reactive(createDefaultForm())
    form.type = 'MEDIA'
    const { wrapper } = mountForm({ form })
    const text = wrapper.text()
    expect(text).toContain('图片')
    expect(text).toContain('音频')
    expect(text).toContain('视频')
    expect(text).toContain('文档')
    expect(text).toContain('单文件最大 5 MB')
    expect(text).toContain('单文件最大 20 MB')
    expect(text).toContain('人工阅卷')
    expect(text).not.toMatch(/IMAGE|AUDIO|VIDEO|DOC|DOCUMENT|MANUAL|answerConfig|MediaKind|后端|联调|枚举|本阶段|API/)
    expect(wrapper.find('input[type="file"]').exists()).toBe(false)
    const uploadButtons = wrapper.findAll('button').filter((button) => /上传/.test(button.text()))
    expect(uploadButtons).toHaveLength(0)
  })

  it('附件类型变化时按最小全局上限收紧文件大小并给出提示', async () => {
    const form = reactive(createDefaultForm())
    form.type = 'MEDIA'
    form.media.allowedKinds = ['VIDEO']
    form.media.maxFileSizeMb = 20
    const { wrapper } = mountForm({ form })
    expect(wrapper.find('[data-testid="media-global-limit"]').text()).toContain('20 MB')

    const imageCheckbox = wrapper.find('[data-kind="IMAGE"] input[type="checkbox"]')
    expect(imageCheckbox.exists()).toBe(true)
    await imageCheckbox.setValue(true)
    await nextTick()
    expect(form.media.allowedKinds).toEqual(['VIDEO', 'IMAGE'])
    expect(form.media.maxFileSizeMb).toBe(5)
    expect(wrapper.find('[data-testid="media-limit-notice"]').text()).toContain('5 MB')
    expect(wrapper.find('[data-testid="media-summary"]').text()).toContain('单文件 ≤5 MB')
  })

  it('展示 MEDIA 配置错误与附件数量错误', async () => {
    const form = reactive(createDefaultForm())
    form.type = 'MEDIA'
    const { wrapper } = mountForm({ form })
    await wrapper.setProps({
      errors: {
        'answerConfig.allowedKinds': '多媒体题至少允许一种附件类型',
        'answerConfig.maxCount': '多媒体题附件数量只能为 1-3',
        'answerConfig.maxFileSizeMb': '单文件大小限制不能超过允许附件类型的全局上限 5 MB'
      }
    })
    expect(wrapper.find('[data-error-for="answerConfig.allowedKinds"]').exists()).toBe(true)
    expect(wrapper.find('[data-error-for="answerConfig.maxCount"]').text()).toContain('1-3')
    expect(wrapper.find('[data-error-for="answerConfig.maxFileSizeMb"]').text()).toContain('5 MB')
  })
})

describe('CODE 编程题配置表单', () => {
  it('支持五种语言选择、代码编辑风格模板、多组示例并显示人工阅卷', async () => {
    const form = reactive(createDefaultForm())
    form.type = 'CODE'
    const { wrapper } = mountForm({ form })
    expect(wrapper.text()).toContain('人工阅卷')
    expect(wrapper.text()).not.toMatch(/MANUAL|answerConfig|后端|starterCode|executeCode/)
    expect(wrapper.find('textarea.code-textarea, .code-textarea textarea').exists()).toBe(true)
    const languageLabels = wrapper.find('[data-testid="code-languages"]').text()
    expect(languageLabels).toContain('Java')
    expect(languageLabels).toContain('Python')
    expect(languageLabels).toContain('C++')
    expect(languageLabels).toContain('JavaScript')

    const pythonInput = wrapper.find('[data-language="PYTHON"] input[type="checkbox"]')
    await pythonInput.setValue(true)
    expect(form.code.languages).toContain('PYTHON')

    await wrapper.find('[data-testid="add-code-example"]').trigger('click')
    await wrapper.find('[data-testid="add-code-example"]').trigger('click')
    expect(form.code.ioExamples).toHaveLength(2)
    const inputs = wrapper.findAll('[data-testid="code-example-input"]').map((el) => el.element.matches('textarea') ? el : el.find('textarea'))
    const outputs = wrapper.findAll('[data-testid="code-example-output"]').map((el) => el.element.matches('textarea') ? el : el.find('textarea'))
    await inputs[0].setValue('1 2')
    await outputs[0].setValue('3')
    expect(form.code.ioExamples[0]).toMatchObject({ input: '1 2', output: '3' })

    for (let index = 0; index < 3; index += 1) {
      await wrapper.find('[data-testid="add-code-example"]').trigger('click')
    }
    expect(form.code.ioExamples).toHaveLength(5)
    expect(wrapper.find('[data-testid="add-code-example"]').attributes('disabled')).toBeDefined()
    await wrapper.findAll('[data-testid="remove-code-example"]')[0].trigger('click')
    expect(form.code.ioExamples).toHaveLength(4)

    const actionButtons = wrapper.findAll('button')
    expect(actionButtons.some((button) => /运行|执行代码|编译/.test(button.text()))).toBe(false)
  })

  it('在对应示例字段下显示后端 400 错误', async () => {
    const form = reactive(createDefaultForm())
    form.type = 'CODE'
    form.code.ioExamples = [{ input: '1 2', output: '', explanation: '' }]
    const { wrapper } = mountForm({ form })
    await wrapper.setProps({
      errors: {
        'answerConfig.ioExamples[0].output': '示例输出不能为空',
        'answerConfig.rubric': '编程题评分说明不能为空'
      }
    })
    expect(wrapper.find('[data-error-for="answerConfig.ioExamples[0].output"]').text()).toBe('示例输出不能为空')
    expect(wrapper.find('[data-error-for="answerConfig.rubric"]').text()).toBe('编程题评分说明不能为空')
  })
})

describe('QuestionForm 通用错误与状态', () => {
  it('字段错误渲染在具体字段下，服务端摘要显示在表单顶部', () => {
    const form = reactive(createDefaultForm())
    const { wrapper } = mountForm({
      form,
      props: {
        errors: {
          subjectId: '请选择所属课程',
          content: '题干不能为空',
          defaultScore: '默认分值最多 3 位整数、2 位小数'
        },
        serverMessage: '后端校验未通过，请检查标红字段后重试'
      }
    })
    expect(wrapper.find('[data-testid="form-server-error"]').text()).toContain('后端校验未通过')
    expect(wrapper.find('[data-error-for="subjectId"]').text()).toBe('请选择所属课程')
    expect(wrapper.find('[data-error-for="content"]').text()).toBe('题干不能为空')
    expect(wrapper.find('[data-error-for="defaultScore"]').text()).toContain('最多 3 位整数')
    expect(inputByTestId(wrapper, 'content-input').element.value).toBe('')
  })

  it('saving 状态下禁用表单控件，防止保存期间继续修改或重复提交', () => {
    const { wrapper } = mountForm({ props: { saving: true } })
    const content = inputByTestId(wrapper, 'content-input')
    expect(content.attributes('disabled')).toBeDefined()
  })
})
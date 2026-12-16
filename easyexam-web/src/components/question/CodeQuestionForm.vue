<script setup>
import { ref } from 'vue'
import FieldError from './FieldError.vue'
import { CODE_LANGUAGES } from '../../domain/questionTypes'
import {
  MAX_CODE_EXAMPLES,
  addCodeExample,
  removeCodeExample
} from '../../domain/questionForm'

const props = defineProps({
  form: { type: Object, required: true },
  errors: { type: Object, default: () => ({}) }
})

const optionalOpen = ref([])

function handleAddExample() {
  addCodeExample(props.form)
}

function handleRemoveExample(index) {
  removeCodeExample(props.form, index)
}
</script>

<template>
  <div class="config-block" data-testid="code-form">
    <div class="config-block-head">
      <div>
        <h3>编程题配置</h3>
        <p>对应 answerConfig v1：仅配置语言、代码模板、输入输出示例与人工阅卷评分说明；不执行、不编译、不运行学生代码。</p>
      </div>
      <el-tag type="warning" effect="dark" round>MANUAL · 人工阅卷</el-tag>
    </div>

    <div class="manual-notice">
      编程题固定为人工阅卷（MANUAL），不存在代码沙箱、自动判题或在线运行入口。
      本页面仅保存纯文本配置，不会发送 <code>executeCode</code> 等危险字段。
    </div>

    <div class="field-group">
      <div class="field-label required">
        允许的编程语言
        <span class="field-hint">非空多选，取值与后端枚举一致：JAVA / PYTHON / C / CPP / JAVASCRIPT</span>
      </div>
      <el-checkbox-group v-model="form.code.languages" class="language-grid" data-testid="code-languages">
        <el-checkbox
          v-for="language in CODE_LANGUAGES"
          :key="language.value"
          :value="language.value"
          border
          class="language-option"
          :data-language="language.value"
        >
          {{ language.label }} <span class="mono">{{ language.value }}</span>
        </el-checkbox>
      </el-checkbox-group>
      <FieldError field="answerConfig.languages" :message="errors['answerConfig.languages']" />
    </div>

    <div class="field-group">
      <div class="field-label">
        代码模板
        <span class="field-hint">可选 starterCode，按原始文本保存空白与换行，≤2000 字符；使用等宽代码编辑区域</span>
      </div>
      <el-input
        v-model="form.code.starterCode"
        type="textarea"
        :rows="7"
        maxlength="2000"
        show-word-limit
        resize="vertical"
        spellcheck="false"
        class="code-textarea"
        placeholder="可选：输入初始代码模板，例如&#10;function solve(a, b) {&#10;  // 请在这里实现&#10;}"
        data-testid="code-starter-input"
      />
      <FieldError field="answerConfig.starterCode" :message="errors['answerConfig.starterCode']" />
    </div>

    <div class="field-group">
      <div class="field-label-row">
        <div class="field-label">
          输入输出示例
          <span class="field-hint">
            0–{{ MAX_CODE_EXAMPLES }} 组；输入可为空（无输入场景），输出必填且 ≤1000 字符，说明可选 ≤500 字符
          </span>
        </div>
        <el-button
          size="small"
          :disabled="form.code.ioExamples.length >= MAX_CODE_EXAMPLES"
          data-testid="add-code-example"
          @click="handleAddExample"
        >
          + 添加示例
        </el-button>
      </div>
      <FieldError field="answerConfig.ioExamples" :message="errors['answerConfig.ioExamples']" />

      <div v-if="form.code.ioExamples.length === 0" class="empty-inline" data-testid="code-examples-empty">
        暂无输入输出示例，可点击“添加示例”补充（最多 {{ MAX_CODE_EXAMPLES }} 组）。
      </div>

      <div class="io-example-list">
        <div
          v-for="(example, index) in form.code.ioExamples"
          :key="index"
          class="io-example-card"
          :data-example-index="index"
        >
          <div class="io-example-head">
            <strong>示例 {{ index + 1 }}</strong>
            <el-button
              link
              type="danger"
              data-testid="remove-code-example"
              @click="handleRemoveExample(index)"
            >
              删除示例
            </el-button>
          </div>
          <div class="form-grid two">
            <div class="field-group">
              <div class="field-label required">
                输入 input
                <span class="field-hint">可为空字符串，≤1000 字符</span>
              </div>
              <el-input
                v-model="example.input"
                type="textarea"
                :rows="2"
                resize="vertical"
                spellcheck="false"
                class="code-textarea code-textarea--compact"
                placeholder="示例输入，例如：1 2（无输入可留空）"
                data-testid="code-example-input"
              />
              <FieldError
                :field="`answerConfig.ioExamples[${index}].input`"
                :message="errors[`answerConfig.ioExamples[${index}].input`]"
              />
            </div>
            <div class="field-group">
              <div class="field-label required">
                输出 output
                <span class="field-hint">必填，≤1000 字符</span>
              </div>
              <el-input
                v-model="example.output"
                type="textarea"
                :rows="2"
                resize="vertical"
                spellcheck="false"
                class="code-textarea code-textarea--compact"
                placeholder="示例输出，例如：3"
                data-testid="code-example-output"
              />
              <FieldError
                :field="`answerConfig.ioExamples[${index}].output`"
                :message="errors[`answerConfig.ioExamples[${index}].output`]"
              />
            </div>
          </div>
          <div class="field-group">
            <div class="field-label">
              说明 explanation
              <span class="field-hint">可选，≤500 字符</span>
            </div>
            <el-input
              v-model="example.explanation"
              maxlength="500"
              placeholder="可选：解释该示例的边界或思路"
              data-testid="code-example-explanation"
            />
            <FieldError
              :field="`answerConfig.ioExamples[${index}].explanation`"
              :message="errors[`answerConfig.ioExamples[${index}].explanation`]"
            />
          </div>
        </div>
      </div>
    </div>

    <div class="field-group">
      <div class="field-label required">
        评分说明
        <span class="field-hint">对应后端必填字段 rubric（≤2000 字符），支持多行文本，供教师人工阅卷使用</span>
      </div>
      <el-input
        v-model="form.code.rubric"
        type="textarea"
        :rows="4"
        maxlength="2000"
        show-word-limit
        placeholder="例如：能正确读取输入并输出结果得满分；边界处理错误酌情扣分；不执行学生代码"
        data-testid="code-rubric-input"
      />
      <FieldError field="answerConfig.rubric" :message="errors['answerConfig.rubric']" />
    </div>

    <el-collapse v-model="optionalOpen" class="optional-collapse">
      <el-collapse-item title="人工阅卷参考（可选，referenceAnswer ≤5000 字符）" name="code-reference">
        <div class="field-group">
          <div class="field-label">参考答案 / 参考实现</div>
          <el-input
            v-model="form.code.referenceAnswer"
            type="textarea"
            :rows="4"
            maxlength="5000"
            show-word-limit
            placeholder="可选：参考实现或评分要点，纯文本保存，不会执行"
            data-testid="code-reference-input"
          />
          <FieldError field="answerConfig.referenceAnswer" :message="errors['answerConfig.referenceAnswer']" />
        </div>
      </el-collapse-item>
    </el-collapse>
  </div>
</template>
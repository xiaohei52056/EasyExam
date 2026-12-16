<script setup>
import FieldError from './FieldError.vue'
import { addChoiceOption, removeChoiceOption } from '../../domain/questionForm'

const props = defineProps({
  form: { type: Object, required: true },
  errors: { type: Object, default: () => ({}) }
})

function handleAddOption() {
  addChoiceOption(props.form)
}
</script>

<template>
  <div class="config-block" data-testid="multiple-form">
    <div class="config-block-head">
      <div>
        <h3>多选题配置</h3>
        <p>旧三题型接口语义保持不变：至少 2 个有效选项，至少选择 2 个正确选项；提交 options 与逗号分隔 answer。</p>
      </div>
      <el-tag type="success" effect="dark" round>AUTO · 自动阅卷</el-tag>
    </div>

    <div class="field-group">
      <div class="field-label required">
        选项
        <span class="field-hint">2–8 个有效选项，选项标识 A–H 自动分配且不能重复</span>
      </div>
      <FieldError field="options" :message="errors.options" />
      <div
        v-for="(option, index) in form.options"
        :key="option.key"
        class="option-row"
        :data-option-index="index"
      >
        <span class="option-key">{{ option.key }}</span>
        <div class="option-field">
          <el-input
            v-model="option.text"
            maxlength="500"
            :placeholder="`选项 ${option.key} 内容`"
            data-testid="multiple-option-input"
          />
          <FieldError :field="`options[${index}].text`" :message="errors[`options[${index}].text`]" />
          <FieldError :field="`options[${index}].key`" :message="errors[`options[${index}].key`]" />
        </div>
        <el-button
          link
          type="danger"
          :disabled="form.options.length <= 2"
          @click="removeChoiceOption(form, index)"
        >
          删除
        </el-button>
      </div>
      <el-button
        link
        type="primary"
        :disabled="form.options.length >= 8"
        data-testid="add-multiple-option"
        @click="handleAddOption"
      >
        + 添加选项
      </el-button>
    </div>

    <div class="field-group">
      <div class="field-label required">
        标准答案
        <span class="field-hint">至少选择 2 个正确选项；选项集合完全一致才得满分</span>
      </div>
      <el-checkbox-group v-model="form.answerMultiple" data-testid="multiple-answer">
        <el-checkbox v-for="option in form.options" :key="option.key" :value="option.key">
          {{ option.key }}
        </el-checkbox>
      </el-checkbox-group>
      <FieldError field="answer" :message="errors.answer" />
    </div>
  </div>
</template>
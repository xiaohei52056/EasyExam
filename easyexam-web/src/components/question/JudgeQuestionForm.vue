<script setup>
import FieldError from './FieldError.vue'

defineProps({
  form: { type: Object, required: true },
  errors: { type: Object, default: () => ({}) }
})
</script>

<template>
  <div class="config-block" data-testid="judge-form">
    <div class="config-block-head">
      <div>
        <h3>判断题配置</h3>
        <p>旧三题型接口语义保持不变：只提交 answer（T 表示正确，F 表示错误），不提交选项与 answerConfig。</p>
      </div>
      <el-tag type="success" effect="dark" round>AUTO · 自动阅卷</el-tag>
    </div>

    <div class="field-group">
      <div class="field-label required">正确答案</div>
      <el-radio-group v-model="form.answerJudge" data-testid="judge-answer">
        <el-radio-button value="T">正确（T）</el-radio-button>
        <el-radio-button value="F">错误（F）</el-radio-button>
      </el-radio-group>
      <FieldError field="answer" :message="errors.answer" />
      <p class="inline-hint">仅允许“正确（T）/错误（F）”，后端会统一归一化为 T / F。</p>
    </div>
  </div>
</template>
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
        <p>选择本题的正确答案。</p>
      </div>
      <el-tag type="success" effect="dark" round>自动阅卷</el-tag>
    </div>

    <div class="field-group">
      <div class="field-label required">正确答案</div>
      <el-radio-group v-model="form.answerJudge" data-testid="judge-answer">
        <el-radio-button value="T">正确（T）</el-radio-button>
        <el-radio-button value="F">错误（F）</el-radio-button>
      </el-radio-group>
      <FieldError field="answer" :message="errors.answer" />
    </div>
  </div>
</template>
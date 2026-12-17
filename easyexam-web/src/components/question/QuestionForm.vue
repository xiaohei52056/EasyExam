<script setup>
import { computed } from 'vue'
import FieldError from './FieldError.vue'
import SingleQuestionForm from './SingleQuestionForm.vue'
import MultipleQuestionForm from './MultipleQuestionForm.vue'
import JudgeQuestionForm from './JudgeQuestionForm.vue'
import FillQuestionForm from './FillQuestionForm.vue'
import ShortQuestionForm from './ShortQuestionForm.vue'
import MediaQuestionForm from './MediaQuestionForm.vue'
import CodeQuestionForm from './CodeQuestionForm.vue'
import './question-forms.css'
import {
  GRADING_MODE_META,
  QUESTION_TYPES,
  getGradingModeForType,
  getQuestionTypeLabel,
  getQuestionTypeMeta
} from '../../domain/questionTypes'

const props = defineProps({
  form: { type: Object, required: true },
  subjects: { type: Array, default: () => [] },
  errors: { type: Object, default: () => ({}) },
  mode: { type: String, default: 'create' },
  initialType: { type: String, default: 'SINGLE' },
  serverMessage: { type: String, default: '' },
  saving: { type: Boolean, default: false }
})

const currentTypeLabel = computed(() => getQuestionTypeLabel(props.form.type))
const currentMeta = computed(() => getQuestionTypeMeta(props.form.type))
const currentGradingMode = computed(() => getGradingModeForType(props.form.type))
const currentModeMeta = computed(() => GRADING_MODE_META[currentGradingMode.value] || GRADING_MODE_META.AUTO)
const typeChanged = computed(() => props.form.type !== props.initialType)

const typeNoticeTitle = computed(() => (
  `题型已从「${getQuestionTypeLabel(props.initialType)}」切换为「${currentTypeLabel.value}」`
))

const typeNoticeDescription = computed(() => {
  if (props.mode === 'edit') {
    return `原题型已填内容仍保留在本窗口内，但不会随本次保存提交；保存后该题将按 ${currentGradingMode.value} 规则保存为「${currentTypeLabel.value}」。切回原题型可恢复本次输入。`
  }
  return `配置区已切换为「${currentTypeLabel.value}」（${currentGradingMode.value} · ${currentModeMeta.value.label}）；已填写的其他题型内容仍保留在本窗口内，切回即可继续编辑。保存时仅提交当前题型配置。`
})

const configSectionHint = computed(() => {
  if (currentMeta.value?.legacy) {
    return '旧三题型沿用 V1.0 的 options / answer 字段，不发送 answerConfig；阅卷模式由题型自动决定。'
  }
  return `新题型通过 answerConfig（version=1）配置；当前阅卷模式 ${currentGradingMode.value}（${currentModeMeta.value.label}），最终由后端校验。`
})
</script>

<template>
  <el-form
    class="question-form"
    label-position="top"
    :disabled="saving"
    @submit.prevent
  >
    <el-alert
      v-if="serverMessage"
      type="error"
      :closable="false"
      show-icon
      class="form-server-alert"
      data-testid="form-server-error"
      :title="serverMessage"
    />

    <section class="form-section form-section--type">
      <div class="section-heading">
        <div>
          <h2>题型与阅卷模式</h2>
          <p>题型编码与后端完全一致；阅卷模式由题型规则决定，教师不能手动修改。</p>
        </div>
      </div>

      <div class="field-group">
        <div class="field-label required">题型</div>
        <el-radio-group v-model="form.type" class="type-radio-group" data-testid="question-type-group">
          <el-radio-button
            v-for="item in QUESTION_TYPES"
            :key="item.code"
            :value="item.code"
            :data-type="item.code"
          >
            {{ item.label }}
          </el-radio-button>
        </el-radio-group>
        <FieldError field="type" :message="errors.type" />
      </div>

      <div class="grading-strip" data-testid="grading-mode">
        <span class="grading-strip-label">阅卷模式（由题型决定，不可修改）</span>
        <el-tag :type="currentModeMeta.tagType" effect="dark" round>
          {{ currentGradingMode }} · {{ currentModeMeta.label }}
        </el-tag>
        <span class="grading-strip-desc">{{ currentModeMeta.description }}</span>
      </div>

      <el-alert
        v-if="typeChanged"
        type="warning"
        :closable="false"
        show-icon
        class="type-change-alert"
        data-testid="type-change-notice"
        :title="typeNoticeTitle"
        :description="typeNoticeDescription"
      />
      <p v-else class="type-switch-hint" data-testid="type-switch-hint">
        切换题型会更换配置区；本窗口内已填写的各题型内容会保留，保存时仅提交当前题型配置。
      </p>
    </section>

    <section class="form-section">
      <div class="section-heading">
        <div>
          <h2>基础信息</h2>
          <p>带 <span class="required-star">*</span> 为必填项；字段错误会定位到具体输入项。</p>
        </div>
      </div>

      <div class="form-grid two">
        <div class="field-group">
          <div class="field-label required">所属课程</div>
          <el-select
            v-model="form.subjectId"
            class="full-width"
            placeholder="请选择所属课程"
            filterable
            data-testid="subject-select"
          >
            <el-option
              v-for="subject in subjects"
              :key="subject.id"
              :label="subject.status === 0 ? `${subject.name}（已停用）` : subject.name"
              :value="subject.id"
              :disabled="subject.status === 0"
            />
          </el-select>
          <FieldError field="subjectId" :message="errors.subjectId" />
        </div>

        <div class="field-group">
          <div class="field-label required">
            题目分值
            <span class="field-hint">对应后端 defaultScore，组卷时可覆盖</span>
          </div>
          <el-input-number
            v-model="form.defaultScore"
            :min="0.01"
            :max="999.99"
            :precision="2"
            :step="0.5"
            controls-position="right"
            class="score-input"
            data-testid="default-score-input"
          />
          <FieldError field="defaultScore" :message="errors.defaultScore" />
        </div>
      </div>

      <div class="field-group">
        <div class="field-label required">题干</div>
        <el-input
          v-model="form.content"
          type="textarea"
          :rows="3"
          maxlength="5000"
          show-word-limit
          placeholder="请输入题干内容（最多 5000 字符）"
          data-testid="content-input"
        />
        <FieldError field="content" :message="errors.content" />
      </div>

      <div class="form-grid three">
        <div class="field-group">
          <div class="field-label required">难度</div>
          <el-select v-model="form.difficulty" class="full-width" data-testid="difficulty-select">
            <el-option v-for="level in 5" :key="level" :label="`${level} 星`" :value="level" />
          </el-select>
          <FieldError field="difficulty" :message="errors.difficulty" />
        </div>

        <div class="field-group">
          <div class="field-label required">状态</div>
          <el-radio-group v-model="form.status" data-testid="status-group">
            <el-radio-button :value="1">启用</el-radio-button>
            <el-radio-button :value="0">停用</el-radio-button>
          </el-radio-group>
          <FieldError field="status" :message="errors.status" />
        </div>

        <div class="field-group">
          <div class="field-label">解析（可选）</div>
          <el-input
            v-model="form.analysis"
            maxlength="2000"
            placeholder="可选，最多 2000 字符"
            data-testid="analysis-input"
          />
          <FieldError field="analysis" :message="errors.analysis" />
        </div>
      </div>
    </section>

    <section class="form-section form-section--config">
      <div class="section-heading">
        <div>
          <h2>{{ currentTypeLabel }} · 题型专有配置</h2>
          <p>{{ configSectionHint }}</p>
        </div>
        <el-tag :type="currentModeMeta.tagType" effect="plain" round>
          {{ currentGradingMode }} · {{ currentModeMeta.label }}
        </el-tag>
      </div>
      <FieldError field="answerConfig" :message="errors.answerConfig" />

      <SingleQuestionForm v-if="form.type === 'SINGLE'" :form="form" :errors="errors" />
      <MultipleQuestionForm v-else-if="form.type === 'MULTIPLE'" :form="form" :errors="errors" />
      <JudgeQuestionForm v-else-if="form.type === 'JUDGE'" :form="form" :errors="errors" />
      <FillQuestionForm v-else-if="form.type === 'FILL'" :form="form" :errors="errors" />
      <ShortQuestionForm v-else-if="form.type === 'SHORT'" :form="form" :errors="errors" />
      <MediaQuestionForm v-else-if="form.type === 'MEDIA'" :form="form" :errors="errors" />
      <CodeQuestionForm v-else-if="form.type === 'CODE'" :form="form" :errors="errors" />
    </section>
  </el-form>
</template>
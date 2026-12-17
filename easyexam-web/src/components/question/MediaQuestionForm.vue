<script setup>
import { computed, ref } from 'vue'
import FieldError from './FieldError.vue'
import {
  MEDIA_KINDS,
  MEDIA_KIND_MAP,
  getMediaGlobalLimitMb
} from '../../domain/questionTypes'

const props = defineProps({
  form: { type: Object, required: true },
  errors: { type: Object, default: () => ({}) }
})

const limitNotice = ref('')
const optionalOpen = ref([])

const globalLimit = computed(() => getMediaGlobalLimitMb(props.form.media.allowedKinds))

const selectedKindText = computed(() => {
  const kinds = props.form.media.allowedKinds || []
  if (kinds.length === 0) {
    return '尚未选择附件类型'
  }
  return kinds
    .map((kind) => {
      const meta = MEDIA_KIND_MAP[kind]
      return meta ? `${meta.label}（单文件最大 ${meta.globalMaxMb} MB）` : kind
    })
    .join('、')
})

const summaryText = computed(() => {
  const media = props.form.media
  const kinds = media.allowedKinds || []
  if (kinds.length === 0) {
    return '请选择允许的附件类型。'
  }
  return `最多 ${media.maxCount} 个附件；允许 ${kinds.map((kind) => MEDIA_KIND_MAP[kind]?.label || kind).join('、')}；单文件 ≤${media.maxFileSizeMb} MB；文字说明${media.textRequired ? '必填' : '可选'}，最多 ${media.maxTextLength} 字。`
})

function handleKindsChange(kinds) {
  const limit = getMediaGlobalLimitMb(kinds)
  const current = Number(props.form.media.maxFileSizeMb)
  if (Array.isArray(kinds) && kinds.length > 0 && Number.isFinite(current) && current > limit) {
    props.form.media.maxFileSizeMb = limit
    limitNotice.value = `所选附件类型的单文件大小上限为 ${limit} MB，单文件限制已自动调整为 ${limit} MB。`
  } else {
    limitNotice.value = ''
  }
}
</script>

<template>
  <div class="config-block" data-testid="media-form">
    <div class="config-block-head">
      <div>
        <h3>多媒体题配置</h3>
        <p>设置学生作答时可提交的附件类型、数量和文字说明要求。</p>
      </div>
      <el-tag type="warning" effect="dark" round>人工阅卷</el-tag>
    </div>

    <div class="manual-notice">
      多媒体题由教师人工阅卷。以下规则用于限制学生作答时可提交的附件和文字说明。
    </div>

    <div class="field-group">
      <div class="field-label required">
        作答说明
        <span class="field-hint">最多 1000 字符，向学生说明附件与文字要求</span>
      </div>
      <el-input
        v-model="form.media.instruction"
        type="textarea"
        :rows="3"
        maxlength="1000"
        show-word-limit
        placeholder="例如：请上传一段操作演示视频，并简要说明设计思路"
        data-testid="media-instruction-input"
      />
      <FieldError field="answerConfig.instruction" :message="errors['answerConfig.instruction']" />
    </div>

    <div class="media-rules-card">
      <div class="field-group">
        <div class="field-label required">
          允许的附件类型
          <span class="field-hint">至少选择一种</span>
        </div>
        <el-checkbox-group
          v-model="form.media.allowedKinds"
          class="media-kind-grid"
          data-testid="media-kinds"
          @change="handleKindsChange"
        >
          <el-checkbox
            v-for="kind in MEDIA_KINDS"
            :key="kind.value"
            :value="kind.value"
            border
            class="media-kind-option"
            :data-kind="kind.value"
          >
            <span class="media-kind-title">
              <strong>{{ kind.label }}</strong>
            </span>
            <span class="media-kind-desc">{{ kind.description }} · 单文件最大 {{ kind.globalMaxMb }} MB</span>
          </el-checkbox>
        </el-checkbox-group>
        <FieldError field="answerConfig.allowedKinds" :message="errors['answerConfig.allowedKinds']" />
        <p class="inline-hint" data-testid="media-global-limit">
          单个文件最大 {{ globalLimit }} MB（受所选附件类型限制）。
        </p>
      </div>

      <div class="form-grid two">
        <div class="field-group">
          <div class="field-label required">
            最大附件数量
            <span class="field-hint">1–3 个</span>
          </div>
          <el-input-number
            v-model="form.media.maxCount"
            :min="1"
            :max="3"
            :precision="0"
            :step="1"
            controls-position="right"
            data-testid="media-max-count"
          />
          <FieldError field="answerConfig.maxCount" :message="errors['answerConfig.maxCount']" />
        </div>

        <div class="field-group">
          <div class="field-label required">
            单文件大小限制（MB）
            <span class="field-hint">1–{{ globalLimit }} MB</span>
          </div>
          <el-input-number
            v-model="form.media.maxFileSizeMb"
            :min="1"
            :max="globalLimit"
            :precision="0"
            :step="1"
            controls-position="right"
            data-testid="media-max-size"
          />
          <FieldError field="answerConfig.maxFileSizeMb" :message="errors['answerConfig.maxFileSizeMb']" />
        </div>
      </div>
      <el-alert
        v-if="limitNotice"
        :title="limitNotice"
        type="info"
        :closable="false"
        show-icon
        class="inline-alert"
        data-testid="media-limit-notice"
      />

      <div class="form-grid three media-text-rules">
        <div class="field-group">
          <div class="field-label required">是否需要文字说明</div>
          <label class="switch-label">
            <el-switch v-model="form.media.textRequired" data-testid="media-text-required" />
            <span>{{ form.media.textRequired ? '必填' : '可选' }}</span>
          </label>
          <FieldError field="answerConfig.textRequired" :message="errors['answerConfig.textRequired']" />
        </div>
        <div class="field-group">
          <div class="field-label required">
            文字说明最大长度
            <span class="field-hint">1–1000 字</span>
          </div>
          <el-input-number
            v-model="form.media.maxTextLength"
            :min="1"
            :max="1000"
            :precision="0"
            :step="50"
            controls-position="right"
            data-testid="media-max-text-length"
          />
          <FieldError field="answerConfig.maxTextLength" :message="errors['answerConfig.maxTextLength']" />
        </div>
        <div class="field-group">
          <div class="field-label">配置摘要</div>
          <p class="inline-hint media-hint">{{ selectedKindText }}</p>
        </div>
      </div>
    </div>

    <div class="rule-preview" data-testid="media-summary">
      <div class="rule-preview-label">学生作答规则预览</div>
      <p>{{ summaryText }}</p>
      <p class="rule-preview-note">以上为学生答题时的附件与文字要求。</p>
    </div>

    <el-collapse v-model="optionalOpen" class="optional-collapse">
      <el-collapse-item title="人工阅卷参考（可选）" name="media-reference">
        <div class="field-group">
          <div class="field-label">参考答案 / 评分参考</div>
          <el-input
            v-model="form.media.referenceAnswer"
            type="textarea"
            :rows="3"
            maxlength="2000"
            show-word-limit
            placeholder="可选，多行文本，最多 2000 字符"
            data-testid="media-reference-input"
          />
          <FieldError field="answerConfig.referenceAnswer" :message="errors['answerConfig.referenceAnswer']" />
        </div>
        <div class="field-group">
          <div class="field-label">评分要点</div>
          <el-input
            v-model="form.media.rubric"
            type="textarea"
            :rows="3"
            maxlength="2000"
            show-word-limit
            placeholder="可选，评分要点，最多 2000 字符"
            data-testid="media-rubric-input"
          />
          <FieldError field="answerConfig.rubric" :message="errors['answerConfig.rubric']" />
        </div>
      </el-collapse-item>
    </el-collapse>
  </div>
</template>
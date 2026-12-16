<script setup>
import { computed } from 'vue'
import {
  CODE_LANGUAGE_MAP,
  FILL_SCORING_OPTIONS,
  FILL_WHITESPACE_OPTIONS,
  GRADING_MODE_META,
  MEDIA_KIND_MAP,
  formatDateTime,
  getGradingModeForType,
  getQuestionTypeLabel
} from '../../domain/questionTypes'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  question: { type: Object, default: null },
  loading: { type: Boolean, default: false }
})

const emit = defineEmits(['update:modelValue'])

const type = computed(() => props.question?.type || '')
const typeLabel = computed(() => getQuestionTypeLabel(type.value))
const gradingMode = computed(() => props.question?.gradingMode || getGradingModeForType(type.value))
const gradingMeta = computed(() => GRADING_MODE_META[gradingMode.value] || GRADING_MODE_META.AUTO)
const config = computed(() => (props.question?.answerConfig && typeof props.question.answerConfig === 'object'
  ? props.question.answerConfig
  : {}))
const isLegacy = computed(() => ['SINGLE', 'MULTIPLE', 'JUDGE'].includes(type.value))

const answerText = computed(() => {
  if (!props.question) {
    return '-'
  }
  if (type.value === 'JUDGE') {
    return props.question.answer === 'F' ? '错误（F）' : '正确（T）'
  }
  if (type.value === 'MULTIPLE') {
    return String(props.question.answer || '').split(',').filter(Boolean).join('、') || '-'
  }
  return props.question.answer || '-'
})

const fillScoringLabel = computed(() => (
  FILL_SCORING_OPTIONS.find((item) => item.value === config.value.scoring)?.label || config.value.scoring || '-'
))

const fillWhitespaceLabel = computed(() => (
  FILL_WHITESPACE_OPTIONS.find((item) => item.value === config.value.whitespaceMode)?.label
  || config.value.whitespaceMode
  || '-'
))

function formatScore(value) {
  const number = Number(value)
  return Number.isFinite(number) ? String(Number(number.toFixed(2))) : '-'
}

function difficultyText(value) {
  const level = Number(value) || 0
  return `${'★'.repeat(level)}${'☆'.repeat(Math.max(0, 5 - level))}`
}

function mediaKindText(kind) {
  const meta = MEDIA_KIND_MAP[kind]
  return meta ? `${meta.label}（${meta.value}，≤${meta.globalMaxMb} MB）` : kind
}

function languageText(language) {
  return CODE_LANGUAGE_MAP[language]?.label || language
}

function close() {
  emit('update:modelValue', false)
}
</script>

<template>
  <el-dialog
    :model-value="modelValue"
    title="题目详情"
    width="820px"
    class="question-detail-dialog"
    :close-on-click-modal="false"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div v-loading="loading" class="detail-body" data-testid="question-detail">
      <template v-if="question">
        <div class="detail-badges">
          <el-tag class="type-tag" :class="`type-tag--${type}`" effect="plain">{{ typeLabel }} · {{ type }}</el-tag>
          <el-tag :type="gradingMeta.tagType" effect="dark" round>{{ gradingMode }} · {{ gradingMeta.label }}</el-tag>
          <el-tag :type="question.status === 1 ? 'success' : 'info'" effect="plain">
            {{ question.status === 1 ? '启用' : '停用' }}
          </el-tag>
          <span class="detail-id mono">ID #{{ question.id }}</span>
        </div>

        <div class="detail-content">{{ question.content }}</div>

        <div class="detail-meta-grid">
          <div class="detail-meta-item">
            <span class="detail-meta-label">所属课程</span>
            <span>{{ question.subjectName || '-' }}</span>
          </div>
          <div class="detail-meta-item">
            <span class="detail-meta-label">分值</span>
            <span>{{ formatScore(question.defaultScore) }} 分</span>
          </div>
          <div class="detail-meta-item">
            <span class="detail-meta-label">难度</span>
            <span class="difficulty-stars">{{ difficultyText(question.difficulty) }}</span>
          </div>
          <div class="detail-meta-item">
            <span class="detail-meta-label">创建时间</span>
            <span>{{ formatDateTime(question.createdAt) }}</span>
          </div>
          <div class="detail-meta-item">
            <span class="detail-meta-label">更新时间</span>
            <span>{{ formatDateTime(question.updatedAt) }}</span>
          </div>
          <div class="detail-meta-item">
            <span class="detail-meta-label">creatorId</span>
            <span class="mono">{{ question.creatorId ?? '-' }}</span>
          </div>
        </div>

        <section v-if="isLegacy" class="detail-section" data-testid="detail-legacy-config">
          <h4>题目配置（旧三题型）</h4>
          <template v-if="type !== 'JUDGE'">
            <div class="detail-options">
              <div
                v-for="option in question.options || []"
                :key="option.key"
                class="detail-option"
                :class="{ 'is-answer': type === 'SINGLE' ? question.answer === option.key : String(question.answer || '').split(',').includes(option.key) }"
              >
                <span class="option-key">{{ option.key }}</span>
                <span>{{ option.text }}</span>
              </div>
            </div>
          </template>
          <div class="detail-answer-row">
            <span class="detail-meta-label">标准答案</span>
            <strong data-testid="detail-answer">{{ answerText }}</strong>
          </div>
        </section>

        <section v-else class="detail-section" data-testid="detail-answer-config">
          <h4>{{ typeLabel }}配置（answerConfig · version {{ config.version ?? '-' }}）</h4>

          <template v-if="type === 'FILL'">
            <div class="detail-info-grid">
              <div><span class="detail-meta-label">计分方式</span><strong>{{ fillScoringLabel }}</strong></div>
              <div><span class="detail-meta-label">空格处理规则</span><strong>{{ fillWhitespaceLabel }}</strong></div>
            </div>
            <div class="detail-blank-list">
              <div
                v-for="(blank, index) in config.blanks || []"
                :key="index"
                class="detail-blank-card"
              >
                <div class="detail-blank-head">
                  <strong>第 {{ blank.no ?? index + 1 }} 空</strong>
                  <el-tag size="small" :type="blank.ignoreCase === false ? 'info' : 'success'" effect="plain">
                    {{ blank.ignoreCase === false ? '区分大小写' : '忽略大小写' }}
                  </el-tag>
                </div>
                <div class="detail-answer-tags">
                  <el-tag
                    v-for="(answer, answerIndex) in blank.acceptAnswers || []"
                    :key="answerIndex"
                    effect="plain"
                    type="primary"
                  >
                    {{ answer }}
                  </el-tag>
                </div>
              </div>
            </div>
          </template>

          <template v-else-if="type === 'SHORT'">
            <div class="detail-field-block">
              <span class="detail-meta-label">参考答案</span>
              <div class="detail-pre">{{ config.referenceAnswer || '（未填写）' }}</div>
            </div>
            <div class="detail-field-block">
              <span class="detail-meta-label">评分细则</span>
              <div class="detail-pre">{{ config.rubric || '（未填写）' }}</div>
            </div>
            <div class="detail-info-grid">
              <div><span class="detail-meta-label">最低词数</span><strong>{{ config.minWords ?? 0 }}</strong></div>
              <div>
                <span class="detail-meta-label">最高词数</span>
                <strong>{{ Number(config.maxWords) > 0 ? config.maxWords : '不限（0）' }}</strong>
              </div>
            </div>
          </template>

          <template v-else-if="type === 'MEDIA'">
            <div class="detail-field-block">
              <span class="detail-meta-label">作答说明</span>
              <div class="detail-pre">{{ config.instruction || '（未填写）' }}</div>
            </div>
            <div class="detail-field-block">
              <span class="detail-meta-label">允许的附件类型</span>
              <div class="detail-answer-tags">
                <el-tag
                  v-for="kind in config.allowedKinds || []"
                  :key="kind"
                  type="primary"
                  effect="plain"
                >
                  {{ mediaKindText(kind) }}
                </el-tag>
              </div>
            </div>
            <div class="detail-info-grid">
              <div><span class="detail-meta-label">最大附件数量</span><strong>{{ config.maxCount }} 个</strong></div>
              <div><span class="detail-meta-label">单文件大小限制</span><strong>{{ config.maxFileSizeMb }} MB</strong></div>
              <div>
                <span class="detail-meta-label">是否需要文字说明</span>
                <strong>{{ config.textRequired ? '必填' : '可选' }}</strong>
              </div>
              <div><span class="detail-meta-label">文字说明最大长度</span><strong>{{ config.maxTextLength }} 字</strong></div>
            </div>
            <div v-if="config.referenceAnswer" class="detail-field-block">
              <span class="detail-meta-label">参考答案</span>
              <div class="detail-pre">{{ config.referenceAnswer }}</div>
            </div>
            <div v-if="config.rubric" class="detail-field-block">
              <span class="detail-meta-label">评分要点</span>
              <div class="detail-pre">{{ config.rubric }}</div>
            </div>
          </template>

          <template v-else-if="type === 'CODE'">
            <div class="detail-field-block">
              <span class="detail-meta-label">允许的编程语言</span>
              <div class="detail-answer-tags">
                <el-tag
                  v-for="language in config.languages || []"
                  :key="language"
                  type="primary"
                  effect="plain"
                >
                  {{ languageText(language) }} · {{ language }}
                </el-tag>
              </div>
            </div>
            <div class="detail-field-block">
              <span class="detail-meta-label">代码模板（仅文本展示，不执行）</span>
              <pre class="code-preview" data-testid="detail-code-starter">{{ config.starterCode || '（未配置代码模板）' }}</pre>
            </div>
            <div class="detail-field-block">
              <span class="detail-meta-label">输入输出示例</span>
              <div v-if="(config.ioExamples || []).length === 0" class="detail-empty">未配置输入输出示例</div>
              <div v-else class="detail-example-list">
                <div
                  v-for="(example, index) in config.ioExamples"
                  :key="index"
                  class="detail-example-card"
                >
                  <strong>示例 {{ index + 1 }}</strong>
                  <div class="detail-example-grid">
                    <div>
                      <span class="detail-meta-label">输入</span>
                      <pre class="code-preview code-preview--small">{{ example.input || '（空输入）' }}</pre>
                    </div>
                    <div>
                      <span class="detail-meta-label">输出</span>
                      <pre class="code-preview code-preview--small">{{ example.output }}</pre>
                    </div>
                  </div>
                  <div v-if="example.explanation" class="detail-example-note">
                    说明：{{ example.explanation }}
                  </div>
                </div>
              </div>
            </div>
            <div class="detail-field-block">
              <span class="detail-meta-label">评分说明</span>
              <div class="detail-pre">{{ config.rubric || '（未填写）' }}</div>
            </div>
            <div v-if="config.referenceAnswer" class="detail-field-block">
              <span class="detail-meta-label">参考答案</span>
              <div class="detail-pre">{{ config.referenceAnswer }}</div>
            </div>
            <p class="config-tip">编程题仅保存文本配置并人工阅卷，不执行、不编译、不运行学生代码。</p>
          </template>
        </section>

        <section v-if="question.analysis" class="detail-section">
          <h4>解析</h4>
          <div class="detail-pre">{{ question.analysis }}</div>
        </section>
      </template>
      <el-empty v-else-if="!loading" description="暂无题目详情" />
    </div>

    <template #footer>
      <el-button @click="close">关闭</el-button>
    </template>
  </el-dialog>
</template>
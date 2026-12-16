<script setup>
import { computed } from 'vue'
import FieldError from './FieldError.vue'
import {
  addRubricItem,
  getRubricScoreSummary,
  removeRubricItem
} from '../../domain/questionForm'

const props = defineProps({
  form: { type: Object, required: true },
  errors: { type: Object, default: () => ({}) }
})

function formatScore(value) {
  const number = Number(value)
  return Number.isFinite(number) ? String(Number(number.toFixed(2))) : '0'
}

const scoreSummary = computed(() => getRubricScoreSummary(props.form.short.rubricItems))

const defaultScoreCents = computed(() => {
  const number = Number(props.form.defaultScore)
  if (!Number.isFinite(number)) {
    return NaN
  }
  const cents = Math.round(number * 100)
  if (Math.abs(number * 100 - cents) > 1e-6) {
    return NaN
  }
  return cents
})

const scoreMismatch = computed(() => (
  scoreSummary.value.scored
  && scoreSummary.value.allValid
  && Number.isFinite(defaultScoreCents.value)
  && defaultScoreCents.value > 0
  && scoreSummary.value.totalCents !== defaultScoreCents.value
))
</script>

<template>
  <div class="config-block" data-testid="short-form">
    <div class="config-block-head">
      <div>
        <h3>简答题配置</h3>
        <p>对应 answerConfig v1：参考答案 ≤5000 字符，评分细则文本 ≤2000 字符，词数限制 0–5000（0 表示不限）。</p>
      </div>
      <el-tag type="warning" effect="dark" round>MANUAL · 人工阅卷</el-tag>
    </div>

    <div class="manual-notice">
      简答题固定为人工阅卷（MANUAL），教师不能改为自动阅卷；评分细则在保存时会合并为后端 <code>answerConfig.rubric</code> 字符串。
    </div>

    <div class="field-group">
      <div class="field-label">
        参考答案
        <span class="field-hint">多行文本，≤5000 字符；参考答案与评分细则不能同时为空（后端规则）</span>
      </div>
      <el-input
        v-model="form.short.referenceAnswer"
        type="textarea"
        :rows="5"
        maxlength="5000"
        show-word-limit
        placeholder="请输入参考答案或评分要点全文"
        data-testid="short-reference-input"
      />
      <FieldError field="answerConfig.referenceAnswer" :message="errors['answerConfig.referenceAnswer']" />
    </div>

    <div class="field-group">
      <div class="rubric-head">
        <div class="field-label">
          评分细则
          <span class="field-hint">支持多条评价点与对应分值；填写分值后，合计必须等于题目分值 {{ formatScore(form.defaultScore) }} 分</span>
        </div>
        <el-button size="small" data-testid="add-rubric-item" @click="addRubricItem(form)">
          + 添加评分项
        </el-button>
      </div>

      <div class="rubric-summary" :class="{ 'is-warning': scoreMismatch }" data-testid="rubric-summary">
        <template v-if="form.short.rubricItems.length > 0">
          已配置 {{ form.short.rubricItems.length }} 条评分项 ·
          <template v-if="scoreSummary.scored">
            已填分值合计 <strong>{{ formatScore(scoreSummary.total) }}</strong> 分 / 题目分值 <strong>{{ formatScore(form.defaultScore) }}</strong> 分
            <span v-if="scoreMismatch">（合计不一致）</span>
          </template>
          <template v-else>
            尚未拆分分值（按后端自由文本规则校验 ≤2000 字符）
          </template>
        </template>
        <template v-else>
          尚未配置评分项：可仅填写参考答案，或添加带分值的评分项。
        </template>
      </div>

      <div v-if="form.short.rubricItems.length === 0" class="empty-inline">
        暂无评分项。
      </div>

      <div class="rubric-list">
        <div
          v-for="(item, index) in form.short.rubricItems"
          :key="index"
          class="rubric-item"
          :data-rubric-index="index"
        >
          <span class="rubric-index">{{ index + 1 }}</span>
          <div class="rubric-point">
            <el-input
              v-model="item.point"
              placeholder="评价点，例如：答出 Proxy 的拦截作用"
              data-testid="rubric-point-input"
            />
            <FieldError
              :field="`answerConfig.rubricItems[${index}].point`"
              :message="errors[`answerConfig.rubricItems[${index}].point`]"
            />
          </div>
          <div class="rubric-score">
            <el-input-number
              v-model="item.score"
              :min="0"
              :max="999.99"
              :precision="2"
              :step="0.5"
              controls-position="right"
              placeholder="分值"
              data-testid="rubric-score-input"
            />
            <span class="score-unit">分</span>
            <FieldError
              :field="`answerConfig.rubricItems[${index}].score`"
              :message="errors[`answerConfig.rubricItems[${index}].score`]"
            />
          </div>
          <el-button
            link
            type="danger"
            data-testid="remove-rubric-item"
            @click="removeRubricItem(form, index)"
          >
            删除
          </el-button>
        </div>
      </div>

      <FieldError field="answerConfig.rubricSum" :message="errors['answerConfig.rubricSum']" />
      <FieldError field="answerConfig.rubric" :message="errors['answerConfig.rubric']" />
    </div>

    <div class="form-grid two">
      <div class="field-group">
        <div class="field-label">
          最低词数
          <span class="field-hint">0–5000，0 表示不限</span>
        </div>
        <el-input-number
          v-model="form.short.minWords"
          :min="0"
          :max="5000"
          :precision="0"
          :step="10"
          controls-position="right"
          data-testid="short-min-words"
        />
        <FieldError field="answerConfig.minWords" :message="errors['answerConfig.minWords']" />
      </div>
      <div class="field-group">
        <div class="field-label">
          最高词数
          <span class="field-hint">0 表示不限；大于 0 时不得小于最低词数</span>
        </div>
        <el-input-number
          v-model="form.short.maxWords"
          :min="0"
          :max="5000"
          :precision="0"
          :step="10"
          controls-position="right"
          data-testid="short-max-words"
        />
        <FieldError field="answerConfig.maxWords" :message="errors['answerConfig.maxWords']" />
      </div>
    </div>
  </div>
</template>
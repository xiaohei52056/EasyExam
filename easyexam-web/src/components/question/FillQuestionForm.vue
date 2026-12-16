<script setup>
import { computed } from 'vue'
import FieldError from './FieldError.vue'
import {
  FILL_SCORING_OPTIONS,
  FILL_WHITESPACE_OPTIONS
} from '../../domain/questionTypes'
import {
  MAX_FILL_ANSWERS,
  MAX_FILL_BLANKS,
  addFillAnswer,
  addFillBlank,
  removeFillAnswer,
  removeFillBlank
} from '../../domain/questionForm'

const props = defineProps({
  form: { type: Object, required: true },
  errors: { type: Object, default: () => ({}) }
})

const scoringHint = computed(() => (
  FILL_SCORING_OPTIONS.find((item) => item.value === props.form.fill.scoring)?.description || ''
))

const whitespaceHint = computed(() => (
  FILL_WHITESPACE_OPTIONS.find((item) => item.value === props.form.fill.whitespaceMode)?.description || ''
))

function handleAddBlank() {
  addFillBlank(props.form)
}

function handleRemoveBlank(index) {
  removeFillBlank(props.form, index)
}

function handleAddAnswer(blankIndex) {
  addFillAnswer(props.form, blankIndex)
}

function handleRemoveAnswer(blankIndex, answerIndex) {
  removeFillAnswer(props.form, blankIndex, answerIndex)
}
</script>

<template>
  <div class="config-block" data-testid="fill-form">
    <div class="config-block-head">
      <div>
        <h3>填空题配置</h3>
        <p>对应 answerConfig v1：配置空位、每空可接受答案、大小写与空格规则；本阶段只保存题目配置，不涉及学生作答和最终自动判分。</p>
      </div>
      <el-tag type="success" effect="dark" round>AUTO · 自动阅卷</el-tag>
    </div>

    <div class="form-grid two">
      <div class="field-group">
        <div class="field-label">计分方式</div>
        <el-select v-model="form.fill.scoring" class="full-width" data-testid="fill-scoring">
          <el-option
            v-for="item in FILL_SCORING_OPTIONS"
            :key="item.value"
            :label="item.label"
            :value="item.value"
          />
        </el-select>
        <p class="inline-hint">{{ scoringHint }}</p>
        <FieldError field="answerConfig.scoring" :message="errors['answerConfig.scoring']" />
      </div>

      <div class="field-group">
        <div class="field-label">空格处理规则</div>
        <el-select v-model="form.fill.whitespaceMode" class="full-width" data-testid="fill-whitespace">
          <el-option
            v-for="item in FILL_WHITESPACE_OPTIONS"
            :key="item.value"
            :label="item.label"
            :value="item.value"
          />
        </el-select>
        <p class="inline-hint">{{ whitespaceHint }}</p>
        <FieldError field="answerConfig.whitespaceMode" :message="errors['answerConfig.whitespaceMode']" />
      </div>
    </div>

    <div class="field-label-row">
      <div class="field-label required">
        空位与可接受答案
        <span class="field-hint">
          1–{{ MAX_FILL_BLANKS }} 个空，编号从 1 连续递增；删除或添加后自动整理编号；每空 1–{{ MAX_FILL_ANSWERS }} 个可接受答案，单个 ≤100 字符且不可重复
        </span>
      </div>
      <el-button
        size="small"
        :disabled="form.fill.blanks.length >= MAX_FILL_BLANKS"
        data-testid="add-fill-blank"
        @click="handleAddBlank"
      >
        + 添加空位
      </el-button>
    </div>
    <FieldError field="answerConfig.blanks" :message="errors['answerConfig.blanks']" />

    <div class="blank-list">
      <div
        v-for="(blank, blankIndex) in form.fill.blanks"
        :key="blankIndex"
        class="blank-card"
        :data-blank-index="blankIndex"
      >
        <div class="blank-card-head">
          <div class="blank-title">
            <span class="blank-badge">第 {{ blankIndex + 1 }} 空</span>
            <span class="mono subtle">no: {{ blankIndex + 1 }}（自动连续编号）</span>
          </div>
          <el-button
            link
            type="danger"
            :disabled="form.fill.blanks.length <= 1"
            data-testid="remove-fill-blank"
            @click="handleRemoveBlank(blankIndex)"
          >
            删除本空
          </el-button>
        </div>

        <FieldError
          :field="`answerConfig.blanks[${blankIndex}]`"
          :message="errors[`answerConfig.blanks[${blankIndex}]`]"
        />
        <FieldError
          :field="`answerConfig.blanks[${blankIndex}].no`"
          :message="errors[`answerConfig.blanks[${blankIndex}].no`]"
        />

        <div class="answer-rows">
          <div
            v-for="(answer, answerIndex) in blank.acceptAnswers"
            :key="answerIndex"
            class="answer-row"
          >
            <span class="answer-index">{{ answerIndex + 1 }}</span>
            <div class="answer-field">
              <el-input
                v-model="blank.acceptAnswers[answerIndex]"
                maxlength="100"
                :placeholder="`第 ${blankIndex + 1} 空 · 可接受答案 ${answerIndex + 1}`"
                data-testid="fill-answer-input"
              />
              <FieldError
                :field="`answerConfig.blanks[${blankIndex}].acceptAnswers[${answerIndex}]`"
                :message="errors[`answerConfig.blanks[${blankIndex}].acceptAnswers[${answerIndex}]`]"
              />
            </div>
            <el-button
              link
              type="danger"
              :disabled="blank.acceptAnswers.length <= 1"
              data-testid="remove-fill-answer"
              @click="handleRemoveAnswer(blankIndex, answerIndex)"
            >
              删除
            </el-button>
          </div>
        </div>

        <FieldError
          :field="`answerConfig.blanks[${blankIndex}].acceptAnswers`"
          :message="errors[`answerConfig.blanks[${blankIndex}].acceptAnswers`]"
        />

        <div class="blank-card-foot">
          <el-button
            link
            type="primary"
            :disabled="blank.acceptAnswers.length >= MAX_FILL_ANSWERS"
            data-testid="add-fill-answer"
            @click="handleAddAnswer(blankIndex)"
          >
            + 添加可接受答案
          </el-button>
          <label class="switch-label">
            <el-switch v-model="blank.ignoreCase" data-testid="fill-ignore-case" />
            <span>忽略大小写</span>
          </label>
        </div>
        <FieldError
          :field="`answerConfig.blanks[${blankIndex}].ignoreCase`"
          :message="errors[`answerConfig.blanks[${blankIndex}].ignoreCase`]"
        />
      </div>
    </div>

    <p class="config-tip">
      后端配置规则：<code>answerConfig.version=1</code>；<code>blanks[].no</code> 必须为 1、2… 连续编号；
      每空 <code>acceptAnswers</code> 至少 1 项且不能重复；<code>ignoreCase</code> 默认为 true；
      <code>scoring</code> 仅 ALL_OR_NOTHING / PER_BLANK；<code>whitespaceMode</code> 仅 TRIM_COLLAPSE / TRIM / EXACT。
    </p>
  </div>
</template>
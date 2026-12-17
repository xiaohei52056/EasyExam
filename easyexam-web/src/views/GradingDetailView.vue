<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import * as gradeApi from '../api/grades'
import MediaAttachmentPanel from '../components/grading/MediaAttachmentPanel.vue'
import { getQuestionTypeLabel, getQuestionTypeTagType } from '../domain/questionTypes'
import {
  codeLanguageText,
  codeLanguagesText,
  displayDetailManualScore,
  displayDetailTotalScore,
  fillBlanks,
  formatDateTimeText,
  formatScore,
  formatStudentAnswer,
  gradingStatusMeta,
  isManualQuestionType,
  isPublishedRecord,
  isReadyRecord,
  manualQuestionProgress,
  mediaInstruction,
  parseAnswerConfig,
  questionGradingState,
  questionReferenceAnswer,
  questionRubric,
  readableRequestError,
  recordStatusMeta,
  releaseStatusMeta,
  statusTagClass,
  validateGradeInput
} from '../domain/grading'

const route = useRoute()
const router = useRouter()

const loading = ref(false)
const error = ref('')
const detail = ref(null)
const selectedQuestionId = ref(null)

const scoreInput = ref('')
const commentInput = ref('')
const saving = ref(false)
const savingQuestionId = ref(null)
const saveError = ref('')
const saveSuccess = ref(false)
const copyMessage = ref('')

const examId = computed(() => {
  const parsed = Number(route.query.examId)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null
})

const recordId = computed(() => {
  const parsed = Number(route.params.recordId)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null
})

const hasContext = computed(() => Boolean(examId.value && recordId.value))

const questions = computed(() => detail.value?.questions || [])
const manualQuestions = computed(() => questions.value
  .map((question, index) => ({ question, number: index + 1 }))
  .filter(({ question }) => isManualQuestionType(question.type)))
const selectedQuestion = computed(() => (
  questions.value.find((item) => item.questionId === selectedQuestionId.value) || null
))
const selectedIndex = computed(() => questions.value.findIndex((item) => item.questionId === selectedQuestionId.value))
const progress = computed(() => manualQuestionProgress(detail.value))
const isPublished = computed(() => isPublishedRecord(detail.value))
const isReady = computed(() => isReadyRecord(detail.value))
const isManualSelected = computed(() => isManualQuestionType(selectedQuestion.value?.type))
const formDisabled = computed(() => saving.value || isPublished.value || !isManualSelected.value)
const detailManualScore = computed(() => displayDetailManualScore(detail.value))
const detailTotalScore = computed(() => displayDetailTotalScore(detail.value))
const detailObjectiveScore = computed(() => (
  detail.value?.status === 'IN_PROGRESS' ? '—' : formatScore(detail.value?.objectiveScore)
))

const selectedConfig = computed(() => parseAnswerConfig(selectedQuestion.value))
const selectedRubric = computed(() => questionRubric(selectedQuestion.value))
const selectedReference = computed(() => questionReferenceAnswer(selectedQuestion.value))
const selectedInstruction = computed(() => mediaInstruction(selectedQuestion.value))
const selectedCodeText = computed(() => {
  const question = selectedQuestion.value
  if (!question) {
    return ''
  }
  const text = question.answerText ?? ''
  if (String(text).trim()) {
    return String(text)
  }
  const raw = question.studentAnswer ?? ''
  return String(raw).trim() ? String(raw) : ''
})
const selectedAnswerText = computed(() => {
  const question = selectedQuestion.value
  if (!question) {
    return ''
  }
  const text = question.answerText ?? ''
  if (String(text).trim()) {
    return String(text)
  }
  const raw = question.studentAnswer ?? ''
  return String(raw).trim() ? String(raw) : ''
})
const selectedBlanks = computed(() => fillBlanks(selectedQuestion.value))
const selectedIoExamples = computed(() => (
  Array.isArray(selectedConfig.value.ioExamples) ? selectedConfig.value.ioExamples : []
))

function syncFormFromQuestion(question) {
  saveError.value = ''
  saveSuccess.value = false
  if (!question || !isManualQuestionType(question.type)) {
    scoreInput.value = ''
    commentInput.value = ''
    return
  }
  const hasSavedScore = question.gradingStatus === 'GRADED_MANUAL'
    && question.score !== null
    && question.score !== undefined
  scoreInput.value = hasSavedScore ? formatScore(question.score) : ''
  commentInput.value = question.graderComment || ''
}

function selectQuestion(question) {
  if (!question || saving.value) {
    return
  }
  if (question.questionId === selectedQuestionId.value) {
    return
  }
  selectedQuestionId.value = question.questionId
  syncFormFromQuestion(question)
}

async function loadDetail() {
  if (!hasContext.value) {
    error.value = '缺少有效的考试编号或答卷编号，请从学生答卷列表进入逐题阅卷页。'
    detail.value = null
    loading.value = false
    return
  }
  loading.value = true
  error.value = ''
  try {
    const body = await gradeApi.getExamRecord(examId.value, recordId.value)
    detail.value = body?.data || null
    const list = detail.value?.questions || []
    const manualList = list.filter((item) => isManualQuestionType(item.type))
    const previousId = selectedQuestionId.value
    const target = manualList.find((item) => item.questionId === previousId) || manualList[0] || null
    selectedQuestionId.value = target?.questionId ?? null
    syncFormFromQuestion(target)
  } catch (requestError) {
    detail.value = null
    error.value = readableRequestError(requestError, '答卷详情加载失败，请稍后重试')
  } finally {
    loading.value = false
  }
}

function backToRecords() {
  if (examId.value) {
    router.push({ name: 'grading-records', params: { examId: examId.value } })
  } else {
    router.push({ name: 'grading-workbench' })
  }
}

function goPublishCenter() {
  if (examId.value) {
    router.push({ name: 'grading-publish', params: { examId: examId.value } })
  }
}

function validateGradeForm(question) {
  return validateGradeInput(question, scoreInput.value, commentInput.value)
}

async function saveGrade() {
  if (saving.value) {
    return
  }
  const question = selectedQuestion.value
  if (!question || !isManualQuestionType(question.type)) {
    return
  }
  if (isPublished.value) {
    saveError.value = '成绩已发布，评分已锁定，不能修改'
    saveSuccess.value = false
    return
  }
  const validationError = validateGradeForm(question)
  if (validationError) {
    saveSuccess.value = false
    saveError.value = validationError
    ElMessage.warning(validationError)
    return
  }
  saving.value = true
  savingQuestionId.value = question.questionId
  saveError.value = ''
  saveSuccess.value = false
  try {
    const payload = {
      score: Number(String(scoreInput.value).trim()),
      comment: String(commentInput.value ?? '').trim()
    }
    const body = await gradeApi.gradeAnswer(examId.value, recordId.value, question.questionId, payload)
    if (!body?.data) {
      throw new Error('评分保存响应异常，未返回最新答卷')
    }
    detail.value = body.data
    const updatedQuestion = (detail.value.questions || []).find(
      (item) => item.questionId === question.questionId
    ) || null
    if (updatedQuestion) {
      selectedQuestionId.value = updatedQuestion.questionId
      syncFormFromQuestion(updatedQuestion)
    } else {
      syncFormFromQuestion(question)
    }
    saveSuccess.value = true
    ElMessage.success('评分已保存')
  } catch (requestError) {
    saveError.value = readableRequestError(requestError, '评分保存失败，请检查后重试')
    saveSuccess.value = false
    ElMessage.error(saveError.value)
  } finally {
    saving.value = false
    savingQuestionId.value = null
  }
}

async function copyCode() {
  const text = selectedCodeText.value
  if (!text) {
    copyMessage.value = '没有可复制的代码'
    return
  }
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text)
    } else {
      const textarea = document.createElement('textarea')
      textarea.value = text
      textarea.setAttribute('readonly', 'readonly')
      textarea.style.position = 'fixed'
      textarea.style.opacity = '0'
      document.body.appendChild(textarea)
      textarea.select()
      const copied = document.execCommand ? document.execCommand('copy') : false
      textarea.remove()
      if (!copied) {
        throw new Error('浏览器不支持自动复制')
      }
    }
    copyMessage.value = '代码已复制'
    ElMessage.success('代码已复制')
  } catch {
    copyMessage.value = '复制失败，请手动选择代码文本复制'
    ElMessage.error(copyMessage.value)
  }
}

function judgementText(question) {
  if (question?.isCorrect === true) return '正确'
  if (question?.isCorrect === false) return '错误'
  return '未判定'
}

watch(
  () => [route.params.recordId, route.query.examId],
  () => {
    selectedQuestionId.value = null
    loadDetail()
  }
)

onMounted(loadDetail)
</script>

<template>
  <div class="grading-detail-page">
    <div class="page-heading">
      <div>
        <div class="breadcrumb-line">
          <el-button link type="primary" data-testid="back-to-records" @click="backToRecords">← 返回答卷列表</el-button>
        </div>
        <h1>逐题阅卷</h1>
        <p v-if="detail">
          {{ detail.examTitle }} · {{ detail.studentName || '未知学生' }}（{{ detail.studentUsername || '—' }}）
        </p>
        <p v-else>查看学生逐题作答、评分标准与人工评分区。</p>
      </div>
      <div class="heading-actions">
        <el-button :loading="loading" @click="loadDetail">刷新</el-button>
        <el-button v-if="detail" @click="backToRecords">返回答卷列表</el-button>
        <el-button v-if="isReady" type="primary" plain data-testid="go-publish-btn" @click="goPublishCenter">
          前往发布中心
        </el-button>
      </div>
    </div>

    <el-alert
      v-if="error"
      :title="error"
      type="error"
      :closable="false"
      show-icon
      class="state-alert"
      data-testid="detail-error"
    >
      <template #default>
        <div class="error-actions">
          <el-button size="small" type="primary" plain @click="loadDetail">重试</el-button>
          <el-button size="small" plain @click="backToRecords">返回答卷列表</el-button>
        </div>
      </template>
    </el-alert>

    <div v-if="loading && !detail" v-loading="true" class="loading-block" element-loading-text="答卷加载中…"></div>

    <template v-if="detail">
      <el-card class="page-card detail-header-card" shadow="never">
        <div class="detail-top" data-testid="detail-header">
          <div class="student-block">
            <div class="student-label">学生</div>
            <div class="student-name">{{ detail.studentName || '未知学生' }}</div>
            <div class="muted">{{ detail.studentUsername || '—' }} · 提交时间 {{ formatDateTimeText(detail.submitTime) }}</div>
          </div>
          <div class="top-tags">
            <el-tag :class="statusTagClass(gradingStatusMeta(detail.gradingStatus).tone)" effect="plain" data-testid="detail-grading-status">
              {{ gradingStatusMeta(detail.gradingStatus).label }}
            </el-tag>
            <el-tag :class="statusTagClass(releaseStatusMeta(detail.releaseStatus).tone)" effect="plain" data-testid="detail-release-status">
              {{ releaseStatusMeta(detail.releaseStatus).label }}
            </el-tag>
            <el-tag :class="statusTagClass(recordStatusMeta(detail.status).tone)" effect="plain">
              {{ recordStatusMeta(detail.status).label }}
            </el-tag>
            <el-tag v-if="isReady" class="status-tag status-tag--purple" effect="plain" data-testid="ready-badge">
              后端已确认 READY · 待发布
            </el-tag>
            <el-tag v-if="isPublished" class="status-tag status-tag--green" effect="plain" data-testid="published-badge">
              成绩已发布
            </el-tag>
          </div>
        </div>

        <div class="score-strip" data-testid="detail-score-strip">
          <div class="score-cell">
            <span class="score-label">自动评分部分</span>
            <strong data-testid="detail-objective-score">{{ detailObjectiveScore }}</strong>
          </div>
          <div class="score-cell">
            <span class="score-label">人工评分部分</span>
            <strong data-testid="detail-manual-score">{{ detailManualScore }}</strong>
          </div>
          <div class="score-cell">
            <span class="score-label">总分 / 试卷满分</span>
            <strong data-testid="detail-total-score">{{ detailTotalScore }} <span class="score-max">/ {{ formatScore(detail.paperTotalScore) }}</span></strong>
            <span v-if="detail.gradingStatus !== 'COMPLETED' && progress.total > 0" class="score-hint">未完成阅卷，暂不显示最终总分</span>
          </div>
          <div class="score-cell progress-cell">
            <span class="score-label">阅卷完成比例</span>
            <strong data-testid="detail-progress-text">{{ progress.graded }} / {{ progress.total || 0 }}</strong>
            <el-progress
              :percentage="progress.percent"
              :stroke-width="8"
              :show-text="false"
              class="progress-bar"
            />
            <span class="score-hint">{{ progress.total > 0 ? `${progress.percent}%` : '无需人工阅卷' }}</span>
          </div>
        </div>
      </el-card>

      <el-alert
        v-if="isPublished"
        type="success"
        :closable="false"
        show-icon
        class="status-banner"
        title="成绩已发布，评分已锁定"
        :description="`该答卷已发布，学生端可查看最终成绩；评分控件全部锁定，后端也会拒绝已发布成绩的修改。${detail.releasedAt ? ` 发布时间：${formatDateTimeText(detail.releasedAt)}` : ''}`"
        data-testid="published-lock-banner"
      />
      <el-alert
        v-else-if="isReady"
        type="info"
        :closable="false"
        show-icon
        class="status-banner"
        title="后端已确认阅卷完成（READY），成绩尚未发布"
        description="所有人工题已评分，当前总分仅教师可见；请前往发布中心或答卷列表执行单份/批量发布。"
        data-testid="ready-banner"
      />

      <div class="detail-layout">
        <aside class="nav-panel">
          <el-card shadow="never" class="side-card">
            <div class="nav-head">
              <h2>人工阅卷导航</h2>
              <span class="muted" data-testid="manual-nav-count">共 {{ manualQuestions.length }} 题</span>
            </div>
            <div class="student-mini">
              <div class="mini-name">{{ detail.studentName || '未知学生' }}</div>
              <div class="muted">{{ detail.studentUsername || '—' }}</div>
              <div class="mini-progress">{{ progress.text }}</div>
            </div>
            <div class="nav-list" data-testid="question-nav">
              <div v-if="manualQuestions.length === 0" class="nav-empty" data-testid="manual-nav-empty">
                本场考试没有需要人工阅卷的题目
              </div>
              <button
                v-for="entry in manualQuestions"
                :key="entry.question.questionId"
                type="button"
                class="nav-item"
                :class="{ 'is-active': entry.question.questionId === selectedQuestionId }"
                :disabled="saving"
                :data-testid="`nav-question-${entry.question.questionId}`"
                @click="selectQuestion(entry.question)"
              >
                <span class="nav-index">{{ entry.number }}</span>
                <span class="nav-copy">
                  <span class="nav-type">{{ getQuestionTypeLabel(entry.question.type) }}</span>
                  <span class="nav-state">{{ questionGradingState(entry.question).label }}</span>
                </span>
                <span class="nav-arrow" aria-hidden="true">{{ entry.question.questionId === selectedQuestionId ? '●' : '' }}</span>
              </button>
            </div>
          </el-card>
        </aside>

        <section class="question-panel">
          <el-card v-if="selectedQuestion" shadow="never" class="question-card" data-testid="question-card">
            <div class="question-head">
              <div class="question-head-left">
                <span class="question-no">第 {{ selectedIndex + 1 }} 题</span>
                <el-tag :type="getQuestionTypeTagType(selectedQuestion.type)" effect="plain">
                  {{ getQuestionTypeLabel(selectedQuestion.type) }}
                </el-tag>
                <el-tag :class="statusTagClass(isManualSelected ? 'orange' : 'blue')" effect="plain">
                  {{ isManualSelected ? '人工阅卷题' : '自动阅卷题' }}
                </el-tag>
              </div>
              <div class="question-score">本题满分 <strong>{{ formatScore(selectedQuestion.questionScore) }}</strong> 分</div>
            </div>

            <div class="question-content" data-testid="question-content">{{ selectedQuestion.content || '（无题干）' }}</div>

            <div v-if="selectedQuestion.options && selectedQuestion.options.length" class="options-block">
              <div class="block-title">题目选项</div>
              <div
                v-for="option in selectedQuestion.options"
                :key="option.key"
                class="option-row"
              >
                <span class="option-key">{{ option.key }}</span>
                <span class="option-text">{{ option.text }}</span>
              </div>
            </div>

            <template v-if="selectedQuestion.type === 'SHORT'">
              <div class="block-title">评分标准（rubric）</div>
              <div class="rubric-block" data-testid="short-rubric">{{ selectedRubric || '未配置评分标准' }}</div>
              <div v-if="selectedReference" class="block-title">参考答案（仅教师可见）</div>
              <div v-if="selectedReference" class="reference-block">{{ selectedReference }}</div>
              <div class="block-title">学生原始答案</div>
              <div class="answer-block" data-testid="short-answer">{{ selectedAnswerText || '学生未作答' }}</div>
            </template>

            <template v-else-if="selectedQuestion.type === 'MEDIA'">
              <div class="block-title">作答说明</div>
              <div class="rubric-block" data-testid="media-instruction">{{ selectedInstruction || '未配置作答说明' }}</div>
              <div class="block-title">评分标准（rubric）</div>
              <div class="rubric-block" data-testid="media-rubric">{{ selectedRubric || '未配置评分标准' }}</div>
              <div v-if="selectedReference" class="block-title">参考答案（仅教师可见）</div>
              <div v-if="selectedReference" class="reference-block">{{ selectedReference }}</div>
              <div class="block-title">学生文字说明</div>
              <div class="answer-block" data-testid="media-answer-text">{{ selectedAnswerText || '学生未填写文字说明' }}</div>
              <MediaAttachmentPanel
                :key="`attachments-${selectedQuestion.questionId}`"
                :attachments="selectedQuestion.attachments || []"
              />
            </template>

            <template v-else-if="selectedQuestion.type === 'CODE'">
              <div class="meta-row">
                <span class="meta-chip">学生选择语言：<strong data-testid="code-language">{{ codeLanguageText(selectedQuestion) }}</strong></span>
                <span class="meta-chip">题目允许语言：{{ codeLanguagesText(selectedQuestion) }}</span>
              </div>
              <div class="block-title">评分标准（rubric）</div>
              <div class="rubric-block" data-testid="code-rubric">{{ selectedRubric || '未配置评分标准' }}</div>
              <div v-if="selectedReference" class="block-title">参考答案（仅教师可见）</div>
              <div v-if="selectedReference" class="reference-block">{{ selectedReference }}</div>
              <div v-if="selectedIoExamples.length" class="io-block">
                <div class="block-title">输入输出示例</div>
                <div v-for="(example, index) in selectedIoExamples" :key="index" class="io-row">
                  <div><strong>输入：</strong><span>{{ example.input || '—' }}</span></div>
                  <div><strong>输出：</strong><span>{{ example.output || '—' }}</span></div>
                  <div v-if="example.explanation"><strong>说明：</strong><span>{{ example.explanation }}</span></div>
                </div>
              </div>
              <div class="code-head">
                <div class="block-title">学生提交代码（只读文本，不执行）</div>
                <div class="code-actions">
                  <span v-if="copyMessage" class="copy-feedback" data-testid="copy-feedback">{{ copyMessage }}</span>
                  <el-button size="small" plain :disabled="!selectedCodeText" data-testid="copy-code-btn" @click="copyCode">
                    复制代码
                  </el-button>
                </div>
              </div>
              <pre v-if="selectedCodeText" class="code-block" data-testid="code-block"><code>{{ selectedCodeText }}</code></pre>
              <div v-else class="answer-block empty-answer" data-testid="code-empty">学生未提交代码</div>
            </template>

            <template v-else>
              <div class="answer-grid">
                <div class="answer-grid-item">
                  <span class="score-label">学生答案</span>
                  <strong data-testid="auto-student-answer">{{ formatStudentAnswer(selectedQuestion) }}</strong>
                </div>
                <div class="answer-grid-item">
                  <span class="score-label">正确答案</span>
                  <strong data-testid="auto-correct-answer">{{ selectedQuestion.correctAnswer || '—' }}</strong>
                </div>
                <div class="answer-grid-item">
                  <span class="score-label">自动评分</span>
                  <strong>{{ selectedQuestion.score === null || selectedQuestion.score === undefined ? '—' : formatScore(selectedQuestion.score) }} / {{ formatScore(selectedQuestion.questionScore) }}</strong>
                </div>
                <div class="answer-grid-item">
                  <span class="score-label">判定</span>
                  <el-tag
                    :type="selectedQuestion.isCorrect === true ? 'success' : selectedQuestion.isCorrect === false ? 'danger' : 'info'"
                    effect="plain"
                  >
                    {{ judgementText(selectedQuestion) }}
                  </el-tag>
                </div>
              </div>
              <template v-if="selectedQuestion.type === 'FILL' && selectedBlanks.length">
                <div class="block-title">逐空作答</div>
                <div class="fill-list">
                  <div v-for="blank in selectedBlanks" :key="blank.no" class="fill-row">
                    <span>第 {{ blank.no }} 空</span>
                    <strong>{{ blank.value || '（未填）' }}</strong>
                  </div>
                </div>
              </template>
              <div class="block-title">答案解析</div>
              <div class="rubric-block">{{ selectedQuestion.analysis || '暂无解析' }}</div>
            </template>
          </el-card>
          <el-empty v-else description="该答卷没有可展示的题目" />
        </section>

        <aside class="score-panel">
          <el-card v-if="selectedQuestion" shadow="never" class="score-card" data-testid="score-panel">
            <div class="score-panel-head">
              <h2>评分区</h2>
              <el-tag
                :class="statusTagClass(questionGradingState(selectedQuestion).tone)"
                effect="plain"
                data-testid="selected-question-state"
              >
                {{ questionGradingState(selectedQuestion).label }}
              </el-tag>
            </div>

            <template v-if="isManualSelected">
              <div class="current-score-box">
                <div>
                  当前已保存：
                  <strong data-testid="current-saved-score">{{ selectedQuestion.gradingStatus === 'GRADED_MANUAL' && selectedQuestion.score !== null && selectedQuestion.score !== undefined ? formatScore(selectedQuestion.score) : '未评分' }}</strong>
                  / {{ formatScore(selectedQuestion.questionScore) }} 分
                </div>
                <div v-if="selectedQuestion.graderComment" class="saved-comment" data-testid="saved-comment">
                  当前评语：{{ selectedQuestion.graderComment }}
                </div>
                <div v-if="selectedQuestion.gradedAt" class="muted">
                  最近评分时间：{{ formatDateTimeText(selectedQuestion.gradedAt) }}
                </div>
              </div>

              <el-alert
                v-if="isPublished"
                type="success"
                :closable="false"
                show-icon
                class="save-feedback"
                title="成绩已发布，评分已锁定"
                description="页面控件已禁用，后端同样拒绝修改已发布成绩。"
                data-testid="score-locked-alert"
              />

              <el-form label-position="top" class="grade-form" @submit.prevent>
                <el-form-item :label="`得分（0 ~ ${formatScore(selectedQuestion.questionScore)} 分）`">
                  <el-input
                    v-model="scoreInput"
                    :disabled="formDisabled"
                    inputmode="decimal"
                    placeholder="请输入得分，最多两位小数"
                    data-testid="score-input"
                    @keyup.enter="saveGrade"
                  />
                </el-form-item>
                <el-form-item label="评语（可选，最多 1000 字）">
                  <el-input
                    v-model="commentInput"
                    type="textarea"
                    :rows="4"
                    :maxlength="1000"
                    show-word-limit
                    :disabled="formDisabled"
                    placeholder="填写评语（可选）"
                    data-testid="comment-input"
                  />
                </el-form-item>
              </el-form>

              <el-alert
                v-if="saveError"
                type="error"
                :closable="false"
                show-icon
                :title="saveError"
                class="save-feedback"
                data-testid="save-error"
              />
              <el-alert
                v-if="saveSuccess"
                type="success"
                :closable="false"
                show-icon
                title="评分已保存（以服务端返回为准）"
                class="save-feedback"
                data-testid="save-success"
              />

              <el-button
                type="primary"
                class="save-btn"
                :loading="saving"
                :disabled="formDisabled"
                data-testid="save-grade-btn"
                @click="saveGrade"
              >
                {{ saving ? '保存中…' : '保存评分' }}
              </el-button>
              <p class="lock-hint">
                {{ isPublished ? '成绩已发布，评分控件已锁定。' : '保存后由服务端重新计算总分与阅卷状态；未发布前可修改评分。' }}
              </p>
            </template>

            <template v-else>
              <el-alert
                type="info"
                :closable="false"
                show-icon
                title="自动阅卷题型，不支持人工修改"
                :description="`${getQuestionTypeLabel(selectedQuestion.type)}由后端自动评分，人工阅卷页只读展示。`"
                data-testid="auto-readonly-notice"
              />
              <div class="auto-result">
                <div>学生答案：{{ formatStudentAnswer(selectedQuestion) }}</div>
                <div>正确答案：{{ selectedQuestion.correctAnswer || '—' }}</div>
                <div>
                  自动评分：
                  <strong>{{ selectedQuestion.score === null || selectedQuestion.score === undefined ? '—' : formatScore(selectedQuestion.score) }}</strong>
                  / {{ formatScore(selectedQuestion.questionScore) }} 分
                </div>
              </div>
            </template>
          </el-card>
        </aside>
      </div>
    </template>
  </div>
</template>

<style scoped>
.grading-detail-page {
  min-width: 0;
}

.breadcrumb-line {
  margin-bottom: 4px;
}

.heading-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.state-alert {
  margin-bottom: 14px;
}

.error-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 8px;
}

.loading-block {
  min-height: 240px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.6);
}

.detail-header-card {
  margin-bottom: 14px;
}

.detail-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
}

.student-label,
.score-label {
  color: #667085;
  font-size: 12px;
}

.student-name {
  margin-top: 2px;
  color: #0f172a;
  font-size: 20px;
  font-weight: 800;
}

.muted {
  color: #98a2b3;
  font-size: 12px;
}

.top-tags {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.score-strip {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid #eef2f7;
}

.score-cell {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.score-cell strong {
  color: #0f172a;
  font-size: 20px;
  line-height: 1.2;
}

.score-max {
  color: #98a2b3;
  font-size: 13px;
  font-weight: 500;
}

.score-hint {
  color: #98a2b3;
  font-size: 11px;
}

.progress-bar {
  max-width: 190px;
}

.status-banner {
  margin-bottom: 14px;
}

.detail-layout {
  display: grid;
  grid-template-columns: 232px minmax(0, 1fr) 336px;
  gap: 16px;
  align-items: start;
}

.detail-layout > * {
  min-width: 0;
}

.nav-panel,
.score-panel {
  position: sticky;
  top: 16px;
}

.side-card,
.question-card,
.score-card {
  border-radius: 14px;
}

.side-card :deep(.el-card__body),
.question-card :deep(.el-card__body),
.score-card :deep(.el-card__body) {
  min-width: 0;
}

.nav-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.nav-head h2,
.score-panel-head h2 {
  margin: 0;
  color: #0f172a;
  font-size: 16px;
}

.student-mini {
  margin: 12px 0;
  padding: 10px;
  border-radius: 10px;
  background: #f8fbff;
  border: 1px solid #e6eefb;
}

.mini-name {
  color: #0f172a;
  font-weight: 700;
  font-size: 14px;
  overflow-wrap: anywhere;
}

.mini-progress {
  margin-top: 6px;
  color: #1d4ed8;
  font-size: 12px;
  font-weight: 600;
}

.nav-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.nav-empty {
  padding: 12px 10px;
  border: 1px dashed #d0d5dd;
  border-radius: 9px;
  color: #667085;
  font-size: 12px;
  line-height: 1.6;
  text-align: center;
}

.nav-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 8px 9px;
  border: 1px solid #e4e7ed;
  border-radius: 9px;
  background: #ffffff;
  color: #344054;
  text-align: left;
  cursor: pointer;
  transition: border-color 0.15s ease, background 0.15s ease;
}

.nav-item:hover:not(:disabled) {
  border-color: #93c5fd;
  background: #f8fbff;
}

.nav-item.is-active {
  border-color: #1f6feb;
  background: #eff6ff;
  box-shadow: 0 0 0 1px rgba(31, 111, 235, 0.18);
}

.nav-item:disabled {
  cursor: wait;
  opacity: 0.7;
}

.nav-index {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  flex: 0 0 auto;
  border-radius: 50%;
  background: #eef2f7;
  color: #475467;
  font-size: 12px;
  font-weight: 700;
}

.nav-item.is-active .nav-index {
  background: #1f6feb;
  color: #ffffff;
}

.nav-copy {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
  gap: 2px;
}

.nav-type {
  font-size: 13px;
  font-weight: 600;
}

.nav-state {
  font-size: 11px;
  color: #667085;
}

.nav-arrow {
  color: #1f6feb;
  font-size: 10px;
}

.question-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.question-head-left {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.question-no {
  color: #0f172a;
  font-size: 17px;
  font-weight: 800;
}

.question-score {
  color: #475467;
  font-size: 13px;
}

.question-score strong {
  color: #0f172a;
}

.question-content {
  margin: 16px 0;
  padding: 14px;
  border-radius: 10px;
  background: #f8fafc;
  color: #1d2939;
  font-size: 15px;
  line-height: 1.8;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.options-block {
  margin-top: 10px;
}

.options-block .block-title {
  margin-top: 0;
}

.option-row {
  display: flex;
  gap: 8px;
  padding: 7px 10px;
  margin-bottom: 6px;
  border: 1px solid #eaecf0;
  border-radius: 8px;
  background: #ffffff;
  line-height: 1.6;
}

.option-key {
  flex: 0 0 auto;
  min-width: 22px;
  color: #1f6feb;
  font-weight: 700;
}

.option-text {
  overflow-wrap: anywhere;
}

.block-title {
  margin: 16px 0 7px;
  color: #475467;
  font-size: 13px;
  font-weight: 700;
}

.rubric-block,
.reference-block,
.answer-block {
  padding: 11px 12px;
  border-radius: 9px;
  font-size: 13px;
  line-height: 1.8;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.rubric-block {
  background: #fff7ed;
  border: 1px solid #fed7aa;
  color: #7c2d12;
}

.reference-block {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  color: #334155;
}

.answer-block {
  background: #ffffff;
  border: 1px solid #d0d5dd;
  color: #101828;
  min-height: 44px;
}

.empty-answer {
  color: #98a2b3;
}

.code-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.code-head .block-title {
  margin-bottom: 7px;
}

.code-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.copy-feedback {
  color: #047857;
  font-size: 12px;
}

.code-block {
  margin: 0;
  padding: 14px;
  border-radius: 9px;
  background: #0f172a;
  color: #e2e8f0;
  font-family: "Cascadia Code", Consolas, "Courier New", monospace;
  font-size: 13px;
  line-height: 1.65;
  white-space: pre;
  overflow: auto;
  max-width: 100%;
}

.code-block code {
  font-family: inherit;
  white-space: pre;
}

.meta-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 4px;
}

.meta-chip {
  padding: 5px 9px;
  border-radius: 8px;
  background: #f8fbff;
  border: 1px solid #e0ebff;
  color: #475467;
  font-size: 12px;
}

.io-block {
  margin-top: 4px;
}

.io-row {
  padding: 8px 10px;
  margin-bottom: 6px;
  border: 1px solid #eaecf0;
  border-radius: 8px;
  background: #fcfcfd;
  color: #344054;
  font-size: 12px;
  line-height: 1.7;
  overflow-wrap: anywhere;
}

.answer-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin-top: 14px;
}

.answer-grid-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px;
  border: 1px solid #eaecf0;
  border-radius: 9px;
  background: #fcfcfd;
  overflow-wrap: anywhere;
}

.fill-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.fill-row {
  display: flex;
  gap: 10px;
  padding: 7px 10px;
  border-radius: 8px;
  background: #f8fafc;
  border: 1px solid #eaecf0;
  font-size: 13px;
  overflow-wrap: anywhere;
}

.score-panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 12px;
}

.current-score-box {
  padding: 10px 12px;
  margin-bottom: 12px;
  border-radius: 10px;
  background: #eff6ff;
  border: 1px solid #bfdbfe;
  color: #1e3a8a;
  font-size: 13px;
  line-height: 1.7;
}

.current-score-box strong {
  font-size: 16px;
}

.saved-comment {
  margin-top: 4px;
  color: #334155;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.grade-form {
  margin-top: 4px;
}

.grade-form :deep(.el-form-item__label) {
  color: #344054;
  font-weight: 600;
}

.save-feedback {
  margin: 10px 0;
}

.save-btn {
  width: 100%;
  height: 40px;
  font-weight: 700;
}

.lock-hint {
  margin: 10px 0 0;
  color: #98a2b3;
  font-size: 12px;
  line-height: 1.6;
}

.auto-result {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: 9px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  color: #344054;
  font-size: 13px;
  line-height: 1.7;
  overflow-wrap: anywhere;
}

@media (max-width: 1180px) {
  .detail-layout {
    grid-template-columns: 212px minmax(0, 1fr);
  }

  .score-panel {
    grid-column: 1 / -1;
    position: static;
  }

  .nav-panel {
    position: static;
  }

  .score-strip {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 760px) {
  .detail-layout {
    grid-template-columns: 1fr;
  }

  .score-panel {
    grid-column: auto;
  }

  .answer-grid {
    grid-template-columns: 1fr;
  }

  .heading-actions {
    width: 100%;
  }

  .score-cell strong {
    font-size: 18px;
  }
}

@media (max-width: 480px) {
  .score-strip {
    grid-template-columns: 1fr;
  }

  .question-content {
    padding: 11px;
    font-size: 14px;
  }

  .nav-item {
    padding: 8px;
  }
}
</style>
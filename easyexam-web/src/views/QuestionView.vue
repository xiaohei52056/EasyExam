<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import * as questionApi from '../api/questions'
import * as subjectApi from '../api/subjects'

const typeLabels = { SINGLE: '单选题', MULTIPLE: '多选题', JUDGE: '判断题' }
const typeTagTypes = { SINGLE: 'primary', MULTIPLE: 'warning', JUDGE: 'success' }

const loading = ref(false)
const saving = ref(false)
const rows = ref([])
const total = ref(0)
const subjects = ref([])
const dialogVisible = ref(false)
const dialogMode = ref('create')
const editingId = ref(null)
const formRef = ref()

const query = reactive({
  page: 1,
  size: 10,
  subjectId: null,
  type: '',
  keyword: '',
  status: null
})

const form = reactive({
  subjectId: null,
  type: 'SINGLE',
  content: '',
  options: [],
  answerSingle: 'A',
  answerMultiple: [],
  answerJudge: 'T',
  analysis: '',
  difficulty: 3,
  defaultScore: 5,
  status: 1
})

const rules = {
  subjectId: [{ required: true, message: '请选择所属课程', trigger: 'change' }],
  type: [{ required: true, message: '请选择题型', trigger: 'change' }],
  content: [{ required: true, message: '请输入题干', trigger: 'blur' }],
  defaultScore: [{ required: true, message: '请填写默认分值', trigger: 'blur' }]
}

const isChoice = computed(() => form.type !== 'JUDGE')

function defaultOptions() {
  return ['A', 'B', 'C', 'D'].map((key) => ({ key, text: '' }))
}

function resetForm() {
  form.subjectId = null
  form.type = 'SINGLE'
  form.content = ''
  form.options = defaultOptions()
  form.answerSingle = 'A'
  form.answerMultiple = []
  form.answerJudge = 'T'
  form.analysis = ''
  form.difficulty = 3
  form.defaultScore = 5
  form.status = 1
  editingId.value = null
  formRef.value?.clearValidate()
}

async function loadSubjects() {
  try {
    const body = await subjectApi.listSubjects({ page: 1, size: 100 })
    subjects.value = body.data.records
  } catch (error) {
    ElMessage.error(`课程列表加载失败：${error.message}`)
  }
}

async function load() {
  loading.value = true
  try {
    const body = await questionApi.listQuestions({
      page: query.page,
      size: query.size,
      subjectId: query.subjectId ?? undefined,
      type: query.type || undefined,
      keyword: query.keyword || undefined,
      status: query.status === null || query.status === '' ? undefined : query.status
    })
    rows.value = body.data.records
    total.value = body.data.total
  } catch (error) {
    ElMessage.error(error.message)
  } finally {
    loading.value = false
  }
}

function search() {
  query.page = 1
  load()
}

function resetQuery() {
  query.page = 1
  query.subjectId = null
  query.type = ''
  query.keyword = ''
  query.status = null
  load()
}

function handlePage(page) {
  query.page = page
  load()
}

function handleSize(size) {
  query.size = size
  query.page = 1
  load()
}

function openCreate() {
  dialogMode.value = 'create'
  resetForm()
  form.subjectId = query.subjectId || subjects.value[0]?.id || null
  dialogVisible.value = true
}

function openEdit(row) {
  resetForm()
  dialogMode.value = 'edit'
  editingId.value = row.id
  form.subjectId = row.subjectId
  form.type = row.type
  form.content = row.content
  form.options = (row.options || []).map((option) => ({ key: option.key, text: option.text }))
  if (form.options.length < 2) {
    form.options = defaultOptions()
  }
  form.answerSingle = row.type === 'SINGLE' ? row.answer : (form.options[0]?.key || 'A')
  form.answerMultiple = row.type === 'MULTIPLE' ? row.answer.split(',') : []
  form.answerJudge = row.answer === 'F' ? 'F' : 'T'
  form.analysis = row.analysis || ''
  form.difficulty = row.difficulty
  form.defaultScore = Number(row.defaultScore)
  form.status = row.status
  dialogVisible.value = true
}

function handleTypeChange(value) {
  if (value === 'JUDGE') {
    form.answerJudge = 'T'
    return
  }
  if (form.options.length < 2) {
    form.options = defaultOptions()
  }
  if (value === 'SINGLE') {
    form.answerSingle = form.options[0]?.key || 'A'
  } else {
    form.answerMultiple = []
  }
}

function addOption() {
  for (let index = 0; index < 8; index += 1) {
    const key = String.fromCharCode(65 + index)
    if (!form.options.some((option) => option.key === key)) {
      form.options.push({ key, text: '' })
      return
    }
  }
  ElMessage.warning('最多支持 8 个选项')
}

function removeOption(index) {
  if (form.options.length <= 2) {
    ElMessage.warning('选择题至少保留 2 个选项')
    return
  }
  const removed = form.options[index].key
  form.options.splice(index, 1)
  if (form.answerSingle === removed) {
    form.answerSingle = form.options[0]?.key || ''
  }
  form.answerMultiple = form.answerMultiple.filter((key) => key !== removed)
}

function validateAnswer() {
  if (form.type === 'JUDGE') {
    return ['T', 'F'].includes(form.answerJudge) ? '' : '请选择判断题答案'
  }
  if (!form.options || form.options.length < 2) {
    return '选择题至少需要 2 个选项'
  }
  const keys = []
  for (const option of form.options) {
    if (!option.text?.trim()) {
      return `选项 ${option.key} 内容不能为空`
    }
    if (keys.includes(option.key)) {
      return '选项标识不能重复'
    }
    keys.push(option.key)
  }
  if (form.type === 'SINGLE') {
    return keys.includes(form.answerSingle) ? '' : '请选择单选题正确答案'
  }
  if (form.answerMultiple.length < 2) {
    return '多选题至少选择 2 个正确答案'
  }
  return form.answerMultiple.every((key) => keys.includes(key)) ? '' : '多选题答案包含不存在的选项'
}

async function save() {
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid) {
    return
  }
  const answerError = validateAnswer()
  if (answerError) {
    ElMessage.warning(answerError)
    return
  }

  saving.value = true
  try {
    const payload = {
      subjectId: form.subjectId,
      type: form.type,
      content: form.content.trim(),
      options: isChoice.value
        ? form.options.map((option) => ({ key: option.key, text: option.text.trim() }))
        : null,
      answer: form.type === 'SINGLE'
        ? form.answerSingle
        : form.type === 'MULTIPLE'
          ? [...form.answerMultiple].sort().join(',')
          : form.answerJudge,
      analysis: form.analysis.trim(),
      difficulty: form.difficulty,
      defaultScore: Number(form.defaultScore),
      status: form.status
    }
    if (dialogMode.value === 'create') {
      await questionApi.createQuestion(payload)
      ElMessage.success('题目已创建')
    } else {
      await questionApi.updateQuestion(editingId.value, payload)
      ElMessage.success('题目已更新')
    }
    dialogVisible.value = false
    await load()
  } catch (error) {
    ElMessage.error(error.message)
  } finally {
    saving.value = false
  }
}

async function remove(row) {
  try {
    await ElMessageBox.confirm(`确定删除题目“${row.content.slice(0, 30)}”吗？`, '删除题目', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消'
    })
  } catch {
    return
  }
  try {
    await questionApi.deleteQuestion(row.id)
    ElMessage.success('题目已删除')
    if (rows.value.length === 1 && query.page > 1) {
      query.page -= 1
    }
    await load()
  } catch (error) {
    ElMessage.error(error.message)
  }
}

async function toggleStatus(row, value) {
  try {
    await questionApi.updateQuestionStatus(row.id, value)
    ElMessage.success(value === 1 ? '题目已启用' : '题目已停用')
    await load()
  } catch (error) {
    ElMessage.error(error.message)
    await load()
  }
}

function difficultyText(value) {
  const level = Number(value) || 0
  return `${'★'.repeat(level)}${'☆'.repeat(Math.max(0, 5 - level))}`
}

onMounted(async () => {
  await loadSubjects()
  await load()
})
</script>

<template>
  <section>
    <div class="page-heading">
      <div>
        <h1>题库管理</h1>
        <p>按课程维护单选、多选和判断题，题目答案仅教师端可见。</p>
      </div>
      <el-button type="primary" :disabled="subjects.length === 0" @click="openCreate">新增题目</el-button>
    </div>

    <el-card class="page-card" shadow="never">
      <div class="toolbar">
        <div class="toolbar-left question-toolbar">
          <el-select v-model="query.subjectId" placeholder="全部课程" clearable class="toolbar-select" @change="search">
            <el-option v-for="subject in subjects" :key="subject.id" :label="subject.name" :value="subject.id" />
          </el-select>
          <el-select v-model="query.type" placeholder="全部题型" clearable class="toolbar-select" @change="search">
            <el-option label="单选题" value="SINGLE" />
            <el-option label="多选题" value="MULTIPLE" />
            <el-option label="判断题" value="JUDGE" />
          </el-select>
          <el-select v-model="query.status" placeholder="全部状态" clearable class="toolbar-select" @change="search">
            <el-option label="启用" :value="1" />
            <el-option label="停用" :value="0" />
          </el-select>
          <el-input
            v-model="query.keyword"
            placeholder="搜索题干"
            clearable
            class="toolbar-search"
            @keyup.enter="search"
            @clear="search"
          />
          <el-button @click="search">查询</el-button>
          <el-button @click="resetQuery">重置</el-button>
        </div>
        <el-tag type="info" effect="plain">共 {{ total }} 道题</el-tag>
      </div>

      <el-table v-loading="loading" :data="rows" row-key="id" stripe>
        <el-table-column label="题型" width="82">
          <template #default="{ row }">
            <el-tag :type="typeTagTypes[row.type]" effect="plain">{{ typeLabels[row.type] || row.type }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="content" label="题干" min-width="240" show-overflow-tooltip />
        <el-table-column prop="subjectName" label="所属课程" width="120" show-overflow-tooltip>
          <template #default="{ row }">{{ row.subjectName || '-' }}</template>
        </el-table-column>
        <el-table-column label="难度" width="82">
          <template #default="{ row }">
            <span class="difficulty-stars">{{ difficultyText(row.difficulty) }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="defaultScore" label="默认分值" width="84" />
        <el-table-column prop="answer" label="答案" width="70" />
        <el-table-column label="状态" width="76">
          <template #default="{ row }">
            <el-switch
              :model-value="row.status"
              :active-value="1"
              :inactive-value="0"
              @change="(value) => toggleStatus(row, value)"
            />
          </template>
        </el-table-column>
        <el-table-column label="操作" width="112" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" @click="openEdit(row)">编辑</el-button>
            <el-button link type="danger" @click="remove(row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>

      <div class="pagination-row">
        <el-pagination
          v-model:current-page="query.page"
          v-model:page-size="query.size"
          :total="total"
          :page-sizes="[10, 20, 50]"
          layout="total, sizes, prev, pager, next"
          @current-change="handlePage"
          @size-change="handleSize"
        />
      </div>
    </el-card>

    <el-dialog
      v-model="dialogVisible"
      :title="dialogMode === 'create' ? '新增题目' : '编辑题目'"
      width="780px"
      destroy-on-close
      :close-on-click-modal="false"
      @closed="resetForm"
    >
      <el-form ref="formRef" :model="form" :rules="rules" label-width="92px">
        <el-form-item label="所属课程" prop="subjectId">
          <el-select v-model="form.subjectId" placeholder="请选择课程" style="width: 100%">
            <el-option v-for="subject in subjects" :key="subject.id" :label="subject.name" :value="subject.id" />
          </el-select>
        </el-form-item>

        <el-form-item label="题型" prop="type">
          <el-radio-group v-model="form.type" @change="handleTypeChange">
            <el-radio value="SINGLE">单选题</el-radio>
            <el-radio value="MULTIPLE">多选题</el-radio>
            <el-radio value="JUDGE">判断题</el-radio>
          </el-radio-group>
        </el-form-item>

        <el-form-item label="题干" prop="content">
          <el-input
            v-model="form.content"
            type="textarea"
            :rows="3"
            maxlength="5000"
            show-word-limit
            placeholder="请输入题干内容"
          />
        </el-form-item>

        <el-form-item v-if="isChoice" label="选项">
          <div class="option-editor">
            <div v-for="(option, index) in form.options" :key="option.key" class="option-row">
              <span class="option-key">{{ option.key }}</span>
              <el-input v-model="option.text" class="option-input" maxlength="500" :placeholder="`选项 ${option.key}`" />
              <el-button link type="danger" :disabled="form.options.length <= 2" @click="removeOption(index)">
                删除
              </el-button>
            </div>
            <el-button link type="primary" :disabled="form.options.length >= 8" @click="addOption">
              添加选项
            </el-button>
          </div>
        </el-form-item>

        <el-form-item label="正确答案">
          <el-radio-group v-if="form.type === 'SINGLE'" v-model="form.answerSingle">
            <el-radio v-for="option in form.options" :key="option.key" :value="option.key">
              {{ option.key }}
            </el-radio>
          </el-radio-group>
          <el-checkbox-group v-else-if="form.type === 'MULTIPLE'" v-model="form.answerMultiple">
            <el-checkbox v-for="option in form.options" :key="option.key" :value="option.key">
              {{ option.key }}
            </el-checkbox>
          </el-checkbox-group>
          <el-radio-group v-else v-model="form.answerJudge">
            <el-radio value="T">正确</el-radio>
            <el-radio value="F">错误</el-radio>
          </el-radio-group>
        </el-form-item>

        <el-form-item label="难度">
          <el-select v-model="form.difficulty" style="width: 160px">
            <el-option v-for="level in 5" :key="level" :label="`${level} 星`" :value="level" />
          </el-select>
        </el-form-item>

        <el-form-item label="默认分值" prop="defaultScore">
          <el-input-number v-model="form.defaultScore" :min="0.01" :max="999.99" :precision="2" :step="0.5" />
          <span class="form-hint">组卷时可覆盖此分值</span>
        </el-form-item>

        <el-form-item label="解析">
          <el-input
            v-model="form.analysis"
            type="textarea"
            :rows="3"
            maxlength="2000"
            show-word-limit
            placeholder="可选，教师端和学生成绩页可见"
          />
        </el-form-item>

        <el-form-item label="状态">
          <el-radio-group v-model="form.status">
            <el-radio :value="1">启用</el-radio>
            <el-radio :value="0">停用</el-radio>
          </el-radio-group>
        </el-form-item>
      </el-form>

      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">保存</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<style scoped>
.question-toolbar {
  flex-wrap: wrap;
}

.difficulty-stars {
  color: #f59e0b;
  letter-spacing: 1px;
  font-size: 12px;
  white-space: nowrap;
}

.option-editor {
  width: 100%;
}

.option-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 8px;
}

.option-key {
  width: 28px;
  height: 28px;
  flex: 0 0 28px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  background: #eef4ff;
  color: #1d4ed8;
  font-size: 13px;
  font-weight: 700;
}

.option-input {
  flex: 1;
}

.form-hint {
  margin-left: 10px;
  color: #7a8599;
  font-size: 12px;
}
</style>

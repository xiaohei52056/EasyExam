<script setup>
import { onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import * as subjectApi from '../api/subjects'

const loading = ref(false)
const saving = ref(false)
const rows = ref([])
const total = ref(0)
const dialogVisible = ref(false)
const dialogMode = ref('create')
const editingId = ref(null)
const formRef = ref()

const query = reactive({
  page: 1,
  size: 10,
  keyword: '',
  status: null
})

const form = reactive({
  name: '',
  code: '',
  description: '',
  status: 1
})

const rules = {
  name: [{ required: true, message: '请输入课程名称', trigger: 'blur' }],
  code: [
    { required: true, message: '请输入课程编码', trigger: 'blur' },
    { pattern: /^[A-Za-z0-9_-]{2,50}$/, message: '编码为 2-50 位字母、数字、下划线或短横线', trigger: 'blur' }
  ]
}

async function load() {
  loading.value = true
  try {
    const body = await subjectApi.listSubjects({
      page: query.page,
      size: query.size,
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

function resetForm() {
  form.name = ''
  form.code = ''
  form.description = ''
  form.status = 1
  editingId.value = null
  formRef.value?.clearValidate()
}

function openCreate() {
  dialogMode.value = 'create'
  resetForm()
  dialogVisible.value = true
}

function openEdit(row) {
  dialogMode.value = 'edit'
  editingId.value = row.id
  form.name = row.name
  form.code = row.code
  form.description = row.description || ''
  form.status = row.status
  dialogVisible.value = true
  formRef.value?.clearValidate()
}

async function save() {
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid) {
    return
  }
  saving.value = true
  try {
    const payload = {
      name: form.name.trim(),
      code: form.code.trim(),
      description: form.description.trim(),
      status: form.status
    }
    if (dialogMode.value === 'create') {
      await subjectApi.createSubject(payload)
      ElMessage.success('课程已创建')
    } else {
      await subjectApi.updateSubject(editingId.value, payload)
      ElMessage.success('课程已更新')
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
    await ElMessageBox.confirm(`确定删除课程“${row.name}”吗？`, '删除课程', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消'
    })
  } catch {
    return
  }
  try {
    await subjectApi.deleteSubject(row.id)
    ElMessage.success('课程已删除')
    if (rows.value.length === 1 && query.page > 1) {
      query.page -= 1
    }
    await load()
  } catch (error) {
    ElMessage.error(error.message)
  }
}

async function toggleStatus(row, value) {
  if (value === 0) {
    try {
      await ElMessageBox.confirm(
        `停用“${row.name}”后，不能在该课程下新建或修改题目、试卷和考试，已发布考试不受影响。确定停用吗？`,
        '停用课程',
        {
          type: 'warning',
          confirmButtonText: '停用',
          cancelButtonText: '取消'
        }
      )
    } catch {
      return
    }
  }
  try {
    await subjectApi.updateSubject(row.id, {
      name: row.name,
      code: row.code,
      description: row.description || '',
      status: value
    })
    ElMessage.success(value === 1 ? '课程已启用' : '课程已停用')
    await load()
  } catch (error) {
    ElMessage.error(error.message)
    await load()
  }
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

onMounted(load)
</script>

<template>
  <section>
    <div class="page-heading">
      <div>
        <h1>课程管理</h1>
        <p>维护教师负责的课程，课程下的题目、试卷和考试均以课程为归属；停用后不能在该课程下新建或修改题目、试卷和考试，已发布考试不受影响。</p>
      </div>
      <el-button type="primary" @click="openCreate">新增课程</el-button>
    </div>

    <el-card class="page-card" shadow="never">
      <div class="toolbar">
        <div class="toolbar-left">
          <el-input
            v-model="query.keyword"
            placeholder="搜索课程名称或编码"
            clearable
            class="toolbar-search"
            @keyup.enter="search"
            @clear="search"
          />
          <el-select v-model="query.status" placeholder="全部状态" clearable class="toolbar-select" @change="search">
            <el-option label="启用" :value="1" />
            <el-option label="停用" :value="0" />
          </el-select>
          <el-button @click="search">查询</el-button>
        </div>
        <el-tag type="info" effect="plain">共 {{ total }} 门课程</el-tag>
      </div>

      <el-table v-loading="loading" :data="rows" row-key="id" stripe>
        <el-table-column prop="code" label="课程编码" width="145" />
        <el-table-column prop="name" label="课程名称" min-width="170" />
        <el-table-column prop="description" label="课程描述" min-width="180" show-overflow-tooltip>
          <template #default="{ row }">{{ row.description || '-' }}</template>
        </el-table-column>
        <el-table-column label="状态" width="95">
          <template #default="{ row }">
            <el-switch
              :model-value="row.status"
              :active-value="1"
              :inactive-value="0"
              @change="(value) => toggleStatus(row, value)"
            />
          </template>
        </el-table-column>
        <el-table-column prop="createdAt" label="创建时间" width="185" />
        <el-table-column label="操作" width="130" fixed="right">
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
      :title="dialogMode === 'create' ? '新增课程' : '编辑课程'"
      width="560px"
      destroy-on-close
      @closed="resetForm"
    >
      <el-form ref="formRef" :model="form" :rules="rules" label-width="92px">
        <el-form-item label="课程名称" prop="name">
          <el-input v-model="form.name" maxlength="100" show-word-limit placeholder="例如：Vue 3 前端开发" />
        </el-form-item>
        <el-form-item label="课程编码" prop="code">
          <el-input v-model="form.code" maxlength="50" placeholder="例如：VUE-001" />
        </el-form-item>
        <el-form-item label="课程描述">
          <el-input
            v-model="form.description"
            type="textarea"
            :rows="3"
            maxlength="500"
            show-word-limit
            placeholder="课程简介、适用班级等"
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

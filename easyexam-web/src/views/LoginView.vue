<script setup>
import { reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { useAuthStore } from '../stores/auth'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const formRef = ref()
const error = ref('')

const form = reactive({
  username: '',
  password: ''
})

const rules = {
  username: [{ required: true, message: '请输入用户名', trigger: 'blur' }],
  password: [{ required: true, message: '请输入密码', trigger: 'blur' }]
}

async function submit() {
  error.value = ''
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid) {
    return
  }
  try {
    await auth.login(form.username.trim(), form.password)
    ElMessage.success('登录成功')
    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '/'
    await router.replace(redirect.startsWith('/') ? redirect : '/')
  } catch (e) {
    error.value = e?.message || '登录失败'
  }
}
</script>

<template>
  <div class="login-page">
    <div class="login-brand-panel">
      <div class="login-brand-mark">考易通</div>
      <div class="login-brand-en">EasyExam</div>
      <h1>让考试管理更简单</h1>
      <p>课程、题库、试卷、考试发布与成绩管理，一套系统完成。</p>
      <ul class="login-points">
        <li>教师端统一管理教学资源</li>
        <li>学生端微信小程序在线答题</li>
        <li>服务端自动阅卷与成绩统计</li>
      </ul>
    </div>

    <div class="login-card-wrap">
      <el-card class="login-card" shadow="never">
        <div class="login-card-head">
          <div class="login-card-title">教师登录</div>
          <div class="login-card-subtitle">使用教师账号进入管理端</div>
        </div>

        <el-alert
          v-if="error"
          :title="error"
          type="error"
          :closable="false"
          show-icon
          class="login-alert"
        />

        <el-form
          ref="formRef"
          :model="form"
          :rules="rules"
          label-position="top"
          size="large"
          @keyup.enter="submit"
        >
          <el-form-item label="用户名" prop="username">
            <el-input v-model="form.username" placeholder="请输入教师用户名" autocomplete="username" />
          </el-form-item>
          <el-form-item label="密码" prop="password">
            <el-input
              v-model="form.password"
              type="password"
              show-password
              placeholder="请输入密码"
              autocomplete="current-password"
            />
          </el-form-item>
          <el-button type="primary" class="login-submit" :loading="auth.loading" @click="submit">
            登录管理端
          </el-button>
        </el-form>

        <div class="login-hint">
          演示账号见本地 <span class="mono">scripts/.env.local</span>，不会写入 Git。
        </div>
      </el-card>
      <div class="login-footnote">考易通 EasyExam · 本地开发环境</div>
    </div>
  </div>
</template>

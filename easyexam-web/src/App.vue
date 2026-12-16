<script setup>
import { computed } from 'vue'
import { RouterView, useRoute, useRouter } from 'vue-router'
import { useAuthStore } from './stores/auth'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const showShell = computed(() => !route.meta.public)

async function handleLogout() {
  await auth.logout()
  await router.replace('/login')
}
</script>

<template>
  <RouterView v-if="!showShell" />

  <div v-else class="app-shell">
    <header class="app-header">
      <div class="header-left">
        <div class="brand-block">
          <div class="brand">考易通 <span>EasyExam</span></div>
          <div class="subtitle">教师管理端</div>
        </div>

        <nav class="top-nav" aria-label="主导航">
          <RouterLink to="/" class="top-nav-link">工作台</RouterLink>
          <RouterLink to="/subjects" class="top-nav-link">课程管理</RouterLink>
          <RouterLink to="/questions" class="top-nav-link">题库管理</RouterLink>
          <RouterLink to="/papers" class="top-nav-link">试卷管理</RouterLink>
          <RouterLink to="/exams" class="top-nav-link">考试管理</RouterLink>
          <RouterLink to="/grading" class="top-nav-link">人工阅卷</RouterLink>
          <RouterLink to="/grades" class="top-nav-link">成绩管理</RouterLink>
        </nav>
      </div>

      <div class="header-user">
        <el-tag type="success" effect="dark" round>教师</el-tag>
        <span class="header-user-name">{{ auth.user?.realName || auth.user?.username || '-' }}</span>
        <el-button link class="header-logout" @click="handleLogout">退出登录</el-button>
      </div>
    </header>

    <main class="app-main">
      <RouterView />
    </main>

    <footer class="app-footer">
      考易通 EasyExam · 教师管理端
    </footer>
  </div>
</template>

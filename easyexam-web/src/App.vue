<script setup>
import { RouterView } from 'vue-router'
</script>

<template>
  <div class="app-shell">
    <header class="app-header">
      <div class="brand-block">
        <div class="brand">考易通 <span>EasyExam</span></div>
        <div class="subtitle">Vue 3 管理端 · Stage 0 启动验证</div>
      </div>
      <el-tag type="success" effect="dark" round>Stage 0</el-tag>
    </header>

    <main class="app-main">
      <RouterView />
    </main>

    <footer class="app-footer">
      本地开发环境 · 后端 http://localhost:8080 · 前端 http://localhost:5173
    </footer>
  </div>
</template>

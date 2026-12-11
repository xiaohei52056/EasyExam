<script setup>
import { computed, onMounted } from 'vue'
import { useAppStore } from '../stores/app'

const store = useAppStore()

const backendTagType = computed(() => {
  if (store.loading) return 'info'
  if (store.backend) return 'success'
  if (store.error) return 'danger'
  return 'info'
})

const databaseTagType = computed(() => {
  if (store.loading) return 'info'
  if (store.database) return 'success'
  if (store.error) return 'danger'
  return 'info'
})

onMounted(() => {
  store.checkHealth()
})
</script>

<template>
  <section>
    <div class="page-heading">
      <div>
        <h1>Stage 0 启动验证</h1>
        <p>管理端已连接本地后端；本页数据来自真实 <span class="mono">/api/health</span> 接口。</p>
      </div>
      <el-button type="primary" :loading="store.loading" @click="store.checkHealth">
        重新检测
      </el-button>
    </div>

    <el-alert
      v-if="store.error"
      :title="store.error"
      type="error"
      :closable="false"
      show-icon
      style="margin-bottom: 18px"
    />

    <el-row :gutter="18" class="status-grid">
      <el-col :xs="24" :md="12">
        <el-card class="status-card" shadow="never">
          <template #header>
            <div class="card-header">
              <span>后端服务</span>
              <el-tag :type="backendTagType" effect="light">
                {{ store.backend ? 'UP' : store.loading ? 'CHECKING' : 'DOWN' }}
              </el-tag>
            </div>
          </template>
          <el-descriptions :column="1" border>
            <el-descriptions-item label="访问地址">
              <span class="mono">http://localhost:8080</span>
            </el-descriptions-item>
            <el-descriptions-item label="应用名称">
              {{ store.backend?.app || '-' }}
            </el-descriptions-item>
            <el-descriptions-item label="版本">
              {{ store.backend?.version || '-' }}
            </el-descriptions-item>
            <el-descriptions-item label="服务端时间">
              {{ store.backend?.time || '-' }}
            </el-descriptions-item>
          </el-descriptions>
        </el-card>
      </el-col>

      <el-col :xs="24" :md="12">
        <el-card class="status-card" shadow="never">
          <template #header>
            <div class="card-header">
              <span>数据库</span>
              <el-tag :type="databaseTagType" effect="light">
                {{ store.database ? 'UP' : store.loading ? 'CHECKING' : 'DOWN' }}
              </el-tag>
            </div>
          </template>
          <el-descriptions :column="1" border>
            <el-descriptions-item label="数据库">
              {{ store.database?.db || '-' }}
            </el-descriptions-item>
            <el-descriptions-item label="MySQL 版本">
              {{ store.database?.version || '-' }}
            </el-descriptions-item>
            <el-descriptions-item label="当前账号">
              {{ store.database?.current_user_name || '-' }}
            </el-descriptions-item>
            <el-descriptions-item label="最近检测">
              {{ store.lastCheckedAt || '-' }}
            </el-descriptions-item>
          </el-descriptions>
        </el-card>
      </el-col>
    </el-row>

    <el-card class="status-card" shadow="never">
      <template #header>
        <div class="card-header">
          <span>Stage 0 检查项</span>
          <el-tag type="info" effect="plain">本地开发</el-tag>
        </div>
      </template>
      <ul class="check-list">
        <li><strong>后端</strong>：Spring Boot 3.5.16，Java 17 编译目标，端口 8080。</li>
        <li><strong>数据库</strong>：MySQL 8.0.39，独立库 <span class="mono">easyexam</span>，账号 <span class="mono">easyexam_dev</span>。</li>
        <li><strong>管理端</strong>：Vue 3 + Vite + Element Plus + Pinia + Vue Router，端口 5173。</li>
        <li><strong>小程序</strong>：微信原生小程序骨架，需在开发者工具中打开验证。</li>
        <li><strong>API 约定</strong>：统一响应 <span class="mono">{ code, message, data }</span>，后续业务接口按约定扩展。</li>
      </ul>
    </el-card>

    <el-card class="tip-card" shadow="never">
      <template #header>
        <div class="card-header">
          <span>下一步</span>
          <el-tag type="warning" effect="plain">Day 1</el-tag>
        </div>
      </template>
      <p style="margin: 0; color: #475467; line-height: 1.8">
        Stage 0 验收通过后，进入登录与权限、课程管理、题库 CRUD、试卷管理、考试发布，
        并开始 Vue 管理端与真实后端接口的对接。
      </p>
    </el-card>
  </section>
</template>

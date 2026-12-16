<script setup>
import { onBeforeUnmount, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import * as gradeApi from '../../api/grades'
import { attachmentKindLabel, formatFileSize, readableRequestError } from '../../domain/grading'

const props = defineProps({
  attachments: {
    type: Array,
    default: () => []
  }
})

const items = ref([])
let loadSeq = 0

function detectKind(attachment) {
  const raw = String(attachment?.kind || '').trim().toUpperCase()
  if (['IMAGE', 'AUDIO', 'VIDEO', 'DOC'].includes(raw)) {
    return raw
  }
  const contentType = String(attachment?.contentType || '').toLowerCase()
  if (contentType.startsWith('image/')) return 'IMAGE'
  if (contentType.startsWith('audio/')) return 'AUDIO'
  if (contentType.startsWith('video/')) return 'VIDEO'
  if (/pdf|msword|officedocument|text\/plain|zip/.test(contentType)) return 'DOC'
  return 'DOC'
}

function safeFileName(name) {
  const cleaned = String(name || 'attachment').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim()
  return cleaned || 'attachment'
}

function revokeUrl(item) {
  if (item?.url && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    try {
      URL.revokeObjectURL(item.url)
    } catch {
      // 释放失败不影响界面
    }
  }
  if (item) {
    item.url = ''
  }
}

function createObjectUrl(blob) {
  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    return URL.createObjectURL(blob)
  }
  return ''
}

function disposeAll() {
  items.value.forEach((item) => revokeUrl(item))
}

async function loadOne(item, seq) {
  if (!item || item.loading) {
    return
  }
  item.loading = true
  item.error = ''
  item.loaded = false
  try {
    const response = await gradeApi.getGradingAttachment(item.fileKey)
    if (seq !== loadSeq) {
      return
    }
    const payload = response?.data
    const blob = payload instanceof Blob
      ? payload
      : new Blob([payload], { type: item.contentType || 'application/octet-stream' })
    revokeUrl(item)
    item.blob = blob
    item.mimeType = item.contentType || blob.type || ''
    item.url = createObjectUrl(blob)
    item.loaded = true
  } catch (requestError) {
    if (seq !== loadSeq) {
      return
    }
    item.error = readableRequestError(requestError, '附件加载失败，请重试')
  } finally {
    if (seq === loadSeq) {
      item.loading = false
    }
  }
}

function retry(item) {
  if (item.loading) {
    return
  }
  loadOne(item, loadSeq)
}

function loadAll() {
  const seq = ++loadSeq
  disposeAll()
  items.value = (Array.isArray(props.attachments) ? props.attachments : []).map((attachment) => ({
    fileKey: attachment?.fileKey || '',
    originalName: attachment?.originalName || '未命名附件',
    contentType: attachment?.contentType || '',
    sizeBytes: attachment?.sizeBytes,
    kind: detectKind(attachment),
    loading: false,
    loaded: false,
    error: '',
    blob: null,
    url: '',
    mimeType: ''
  }))
  items.value.forEach((item) => loadOne(item, seq))
}

function downloadItem(item) {
  if (!item?.url) {
    ElMessage.error('附件尚未加载完成，无法下载')
    return
  }
  const anchor = document.createElement('a')
  anchor.href = item.url
  anchor.download = safeFileName(item.originalName)
  anchor.rel = 'noopener'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
}

watch(
  () => props.attachments,
  () => loadAll(),
  { immediate: true, deep: true }
)

onBeforeUnmount(() => {
  loadSeq += 1
  disposeAll()
})
</script>

<template>
  <div class="attachment-panel" data-testid="media-attachments">
    <div class="attachment-head">
      <span class="attachment-title">学生附件</span>
      <el-tag type="info" effect="plain" size="small">{{ items.length }} 个</el-tag>
    </div>

    <el-empty
      v-if="items.length === 0"
      description="学生未上传附件"
      :image-size="48"
      data-testid="attachments-empty"
    />

    <div v-else class="attachment-list">
      <div
        v-for="item in items"
        :key="item.fileKey"
        class="attachment-card"
        data-testid="attachment-item"
      >
        <div class="attachment-meta">
          <div class="attachment-name" :title="item.originalName">{{ item.originalName }}</div>
          <div class="attachment-sub">
            <el-tag size="small" effect="plain" type="info">{{ attachmentKindLabel(item.kind) }}</el-tag>
            <span>{{ formatFileSize(item.sizeBytes) }}</span>
          </div>
        </div>

        <div v-if="item.loading" class="attachment-loading" data-testid="attachment-loading">
          <span class="spinner" aria-hidden="true"></span>
          <span>附件加载中…</span>
        </div>

        <div v-else-if="item.error" class="attachment-error" data-testid="attachment-error">
          <el-alert
            :title="`附件加载失败：${item.error}`"
            type="error"
            :closable="false"
            show-icon
          />
          <el-button size="small" plain class="retry-btn" @click="retry(item)">重新加载</el-button>
        </div>

        <template v-else-if="item.loaded">
          <div v-if="item.kind === 'IMAGE'" class="attachment-preview">
            <img
              :src="item.url"
              :alt="item.originalName"
              class="attachment-image"
              data-testid="attachment-image"
            >
            <el-button size="small" plain class="download-btn" @click="downloadItem(item)">下载图片</el-button>
          </div>

          <div v-else-if="item.kind === 'AUDIO'" class="attachment-preview">
            <audio
              controls
              preload="metadata"
              :src="item.url"
              class="attachment-audio"
              data-testid="attachment-audio"
            >
              当前浏览器不支持音频播放
            </audio>
            <el-button size="small" plain class="download-btn" @click="downloadItem(item)">下载音频</el-button>
          </div>

          <div v-else-if="item.kind === 'VIDEO'" class="attachment-preview">
            <video
              controls
              preload="metadata"
              :src="item.url"
              class="attachment-video"
              data-testid="attachment-video"
            >
              当前浏览器不支持视频播放
            </video>
            <el-button size="small" plain class="download-btn" @click="downloadItem(item)">下载视频</el-button>
          </div>

          <div v-else class="attachment-doc">
            <span class="doc-hint">文档附件已加载，请安全下载后查看。</span>
            <el-button size="small" type="primary" plain class="download-btn" data-testid="attachment-download" @click="downloadItem(item)">
              下载文档
            </el-button>
          </div>
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped>
.attachment-panel {
  margin-top: 14px;
  padding: 12px;
  border: 1px solid #e4e7ed;
  border-radius: 10px;
  background: #fafcff;
}

.attachment-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}

.attachment-title {
  font-size: 13px;
  font-weight: 700;
  color: #344054;
}

.attachment-list {
  display: grid;
  gap: 10px;
}

.attachment-card {
  padding: 10px;
  border: 1px solid #eaecf0;
  border-radius: 8px;
  background: #ffffff;
  min-width: 0;
}

.attachment-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.attachment-name {
  font-size: 13px;
  font-weight: 600;
  color: #1d2939;
  overflow-wrap: anywhere;
}

.attachment-sub {
  display: flex;
  align-items: center;
  gap: 8px;
  color: #667085;
  font-size: 12px;
}

.attachment-loading {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
  color: #667085;
  font-size: 12px;
}

.spinner {
  width: 12px;
  height: 12px;
  border: 2px solid #d0d5dd;
  border-top-color: #1f6feb;
  border-radius: 50%;
  animation: attachment-spin 0.8s linear infinite;
}

@keyframes attachment-spin {
  to {
    transform: rotate(360deg);
  }
}

.attachment-error {
  margin-top: 10px;
}

.retry-btn {
  margin-top: 8px;
}

.attachment-preview {
  margin-top: 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.attachment-image,
.attachment-video {
  display: block;
  max-width: 100%;
  max-height: 360px;
  border-radius: 6px;
  background: #f2f4f7;
  object-fit: contain;
}

.attachment-audio {
  width: 100%;
  max-width: 100%;
}

.download-btn {
  align-self: flex-start;
}

.attachment-doc {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 10px;
}

.doc-hint {
  color: #667085;
  font-size: 12px;
}

@media (max-width: 560px) {
  .attachment-card {
    padding: 8px;
  }
}
</style>
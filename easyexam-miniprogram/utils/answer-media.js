/**
 * A2-3 学生答题 MEDIA 附件客户端规则（仅预校验与展示，不替代后端校验）。
 * 真实白名单/魔数/配额/归属与绑定校验始终以后端 A2-PRE-1 规则为准。
 */
const KIND_LABELS = {
  IMAGE: '图片',
  AUDIO: '音频',
  VIDEO: '视频',
  DOC: '文档'
}

const KIND_SHORT = {
  IMAGE: '图',
  AUDIO: '音',
  VIDEO: '视',
  DOC: '文'
}

const KIND_LIMITS_MB = {
  IMAGE: 5,
  AUDIO: 10,
  VIDEO: 20,
  DOC: 10
}

const EXTENSIONS_BY_KIND = {
  IMAGE: ['jpg', 'jpeg', 'png', 'webp'],
  AUDIO: ['mp3', 'm4a', 'aac'],
  VIDEO: ['mp4', 'mov'],
  DOC: ['pdf', 'doc', 'docx', 'txt', 'zip']
}

const EXTENSION_KIND = {}
Object.keys(EXTENSIONS_BY_KIND).forEach((kind) => {
  EXTENSIONS_BY_KIND[kind].forEach((ext) => {
    EXTENSION_KIND[ext] = kind
  })
})

const STATUS_LABELS = {
  queued: '待上传',
  uploading: '上传中',
  uploaded: '上传成功，待绑定',
  bound: '已绑定',
  failed: '上传失败',
  deleting: '删除中'
}

const VALID_KEY_STATUSES = ['uploaded', 'bound']
const PENDING_STATUSES = ['queued', 'uploading']
const SLOT_STATUSES = ['queued', 'uploading', 'uploaded', 'bound', 'failed']

function normalizeKind(kind) {
  const value = String(kind || '').trim().toUpperCase()
  return KIND_LABELS[value] ? value : ''
}

function kindLabel(kind) {
  return KIND_LABELS[normalizeKind(kind)] || '附件'
}

function kindShort(kind) {
  return KIND_SHORT[normalizeKind(kind)] || '附'
}

function formatBytes(bytes) {
  const value = Number(bytes)
  if (!isFinite(value) || value < 0) {
    return '-'
  }
  if (value < 1024) {
    return Math.round(value) + ' B'
  }
  if (value < 1024 * 1024) {
    return (value / 1024).toFixed(value < 10 * 1024 ? 1 : 0) + ' KB'
  }
  return (value / (1024 * 1024)).toFixed(1) + ' MB'
}

function fileNameOf(pathValue) {
  const raw = String(pathValue || '').split('?')[0]
  const parts = raw.split(/[\\/]/)
  const last = parts[parts.length - 1] || ''
  try {
    return decodeURIComponent(last)
  } catch (error) {
    return last
  }
}

function extensionOf(name) {
  const value = String(name || '').split('?')[0]
  const slash = Math.max(value.lastIndexOf('/'), value.lastIndexOf('\\'))
  const base = slash >= 0 ? value.slice(slash + 1) : value
  const dot = base.lastIndexOf('.')
  if (dot < 0 || dot === base.length - 1) {
    return ''
  }
  return base.slice(dot + 1).toLowerCase()
}

function kindForFilename(name) {
  return EXTENSION_KIND[extensionOf(name)] || ''
}

function normalizeAllowedKinds(allowedKinds) {
  if (!Array.isArray(allowedKinds)) {
    return []
  }
  const out = []
  allowedKinds.forEach((item) => {
    const kind = normalizeKind(item)
    if (kind && out.indexOf(kind) < 0) {
      out.push(kind)
    }
  })
  return out
}

/**
 * 单文件客户端预校验：扩展名 -> 类别 -> 题目允许类别 -> 单文件大小上限。
 * maxFileSizeMb 与类别全局上限取更严格者，与后端校验顺序一致。
 */
function validatePickedFile(input) {
  const file = input || {}
  const allowedKinds = normalizeAllowedKinds(file.allowedKinds)
  const name = String(file.name || '')
  const ext = extensionOf(name)
  if (!ext) {
    return { ok: false, error: '无法识别文件类型，请选择带扩展名的文件' }
  }
  const resolvedKind = normalizeKind(file.kind) || kindForFilename(name)
  if (!resolvedKind) {
    return { ok: false, error: '不支持的文件类型（.' + ext + '）' }
  }
  if (allowedKinds.indexOf(resolvedKind) < 0) {
    return { ok: false, error: '本题不允许上传' + kindLabel(resolvedKind) + '文件' }
  }
  if (EXTENSIONS_BY_KIND[resolvedKind].indexOf(ext) < 0) {
    return { ok: false, error: '文件扩展名与' + kindLabel(resolvedKind) + '类型不匹配' }
  }
  const size = Number(file.sizeBytes)
  if (!isFinite(size) || size <= 0) {
    return { ok: false, error: '文件为空，无法上传' }
  }
  const configMb = Number(file.maxFileSizeMb)
  const globalMb = KIND_LIMITS_MB[resolvedKind]
  const limitMb = configMb > 0 ? Math.min(configMb, globalMb) : globalMb
  const limitBytes = Math.round(limitMb * 1024 * 1024)
  if (size > limitBytes) {
    return { ok: false, error: kindLabel(resolvedKind) + '大小不能超过 ' + limitMb + 'MB' }
  }
  return { ok: true, kind: resolvedKind, ext, sizeBytes: size }
}

function decorateAttachment(item) {
  const raw = item || {}
  const kind = normalizeKind(raw.kind) || kindForFilename(raw.originalName) || ''
  const status = STATUS_LABELS[raw.status] ? raw.status : 'queued'
  const localId = raw.localId || ('att-' + (raw.fileKey || 'local') + '-' + Math.random().toString(36).slice(2, 8))
  const statusLabel = raw.statusLabel || STATUS_LABELS[status]
  return Object.assign({}, raw, {
    localId,
    kind,
    kindLabel: kindLabel(kind),
    kindShort: kindShort(kind),
    status,
    statusLabel,
    metaText: kindLabel(kind) + ' · ' + formatBytes(raw.sizeBytes),
    canRetry: status === 'failed' || status === 'queued',
    canRemove: status !== 'uploading' && status !== 'deleting'
  })
}

function decorateAttachments(list) {
  return (Array.isArray(list) ? list : []).map(decorateAttachment)
}

function activeAttachments(attachments) {
  return (Array.isArray(attachments) ? attachments : []).filter((item) => VALID_KEY_STATUSES.indexOf(item.status) >= 0 && !!item.fileKey)
}

function slotAttachments(attachments) {
  return (Array.isArray(attachments) ? attachments : []).filter((item) => SLOT_STATUSES.indexOf(item.status) >= 0)
}

function pendingAttachments(attachments) {
  return (Array.isArray(attachments) ? attachments : []).filter((item) => PENDING_STATUSES.indexOf(item.status) >= 0)
}

function failedAttachments(attachments) {
  return (Array.isArray(attachments) ? attachments : []).filter((item) => item.status === 'failed')
}

/**
 * 根据 allowedKinds 生成选择器能力：图片/视频用 wx.chooseMedia，音频/文档用 wx.chooseMessageFile。
 */
function pickerCapabilities(allowedKinds) {
  const kinds = normalizeAllowedKinds(allowedKinds)
  const mediaTypes = []
  if (kinds.indexOf('IMAGE') >= 0) mediaTypes.push('image')
  if (kinds.indexOf('VIDEO') >= 0) mediaTypes.push('video')
  const fileKinds = kinds.filter((kind) => kind === 'AUDIO' || kind === 'DOC')
  const fileExtensions = []
  fileKinds.forEach((kind) => {
    EXTENSIONS_BY_KIND[kind].forEach((ext) => {
      if (fileExtensions.indexOf(ext) < 0) fileExtensions.push(ext)
    })
  })
  const mediaLabels = []
  if (mediaTypes.indexOf('image') >= 0) mediaLabels.push('图片')
  if (mediaTypes.indexOf('video') >= 0) mediaLabels.push('视频')
  const fileLabels = fileKinds.map((kind) => kindLabel(kind))
  return {
    canChooseMedia: mediaTypes.length > 0,
    mediaTypes,
    chooseMediaLabel: mediaLabels.length ? '选择' + mediaLabels.join('/') : '',
    canChooseFile: fileExtensions.length > 0,
    fileExtensions,
    chooseFileLabel: fileLabels.length ? '选择' + fileLabels.join('/') : ''
  }
}

function labelForChosenMedia(fileType, name) {
  const kind = kindForFilename(name) || (fileType === 'video' ? 'VIDEO' : (fileType === 'image' ? 'IMAGE' : ''))
  return normalizeKind(kind)
}

module.exports = {
  KIND_LABELS,
  KIND_SHORT,
  KIND_LIMITS_MB,
  EXTENSIONS_BY_KIND,
  EXTENSION_KIND,
  STATUS_LABELS,
  VALID_KEY_STATUSES,
  PENDING_STATUSES,
  normalizeKind,
  kindLabel,
  kindShort,
  formatBytes,
  fileNameOf,
  extensionOf,
  kindForFilename,
  normalizeAllowedKinds,
  validatePickedFile,
  decorateAttachment,
  decorateAttachments,
  activeAttachments,
  slotAttachments,
  pendingAttachments,
  failedAttachments,
  pickerCapabilities,
  labelForChosenMedia
}
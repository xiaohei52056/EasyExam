/**
 * A2-5 本地考试会话临时缓存（可测试，不直接依赖页面）。
 *
 * 仅保存非最终性的交互恢复信息：
 * - 当前题号、待检查标记；
 * - 每题未保存草稿（含基于哪一版服务端答案的指纹，用于防止旧本地数据覆盖新服务端答案）；
 * - 最近一次进行中的考试指针（用于小程序重启后的恢复入口）；
 * - 同设备多页面实例的写入租约（只允许一个页面实例发送保存请求）。
 *
 * 安全边界：
 * - 按学生身份 + recordId 隔离；
 * - 不保存 JWT、密码、标准答案或评分结果；
 * - 服务端答案永远优先，本地草稿仅在服务端答案与草稿基线一致时才会恢复为“未保存草稿”；
 * - 缓存带 schema 版本，损坏或旧版本自动丢弃。
 */
const PREFIX = 'easyexam_a2_5_'
const RECORD_PREFIX = PREFIX + 'record_v1:'
const ACTIVE_PREFIX = PREFIX + 'active_v1:'
const LEASE_PREFIX = PREFIX + 'lease_v1:'
const SESSION_VERSION = 1

function storageAvailable() {
  return typeof wx !== 'undefined' && wx && typeof wx.getStorageSync === 'function'
}

function safeGet(key) {
  if (!storageAvailable()) return null
  try {
    const raw = wx.getStorageSync(key)
    if (raw === '' || raw === undefined || raw === null) return null
    if (typeof raw === 'string') {
      return JSON.parse(raw)
    }
    if (typeof raw === 'object') {
      return raw
    }
    return null
  } catch (error) {
    safeRemove(key)
    return null
  }
}

function safeSet(key, value) {
  if (!storageAvailable()) return false
  try {
    wx.setStorageSync(key, value)
    return true
  } catch (error) {
    return false
  }
}

function safeRemove(key) {
  if (!storageAvailable()) return
  try {
    wx.removeStorageSync(key)
  } catch (error) {
    // 忽略存储异常，页面仍可借助内存继续作答
  }
}

function normalizeOwner(owner) {
  if (owner && typeof owner === 'object') {
    const id = owner.id !== undefined && owner.id !== null
      ? owner.id
      : (owner.userId !== undefined && owner.userId !== null ? owner.userId : owner.username)
    return id !== undefined && id !== null && String(id) !== '' ? 'u:' + String(id) : ''
  }
  const value = owner === undefined || owner === null ? '' : String(owner).trim()
  if (!value) return ''
  return value.indexOf(':') >= 0 ? value : 'u:' + value
}

function recordKey(owner, recordId) {
  const own = normalizeOwner(owner)
  const rid = recordId === undefined || recordId === null ? '' : String(recordId)
  if (!own || !rid) return ''
  return RECORD_PREFIX + own + ':' + rid
}

function activeKey(owner) {
  const own = normalizeOwner(owner)
  return own ? ACTIVE_PREFIX + own : ''
}

function leaseKey(owner, recordId) {
  const own = normalizeOwner(owner)
  const rid = recordId === undefined || recordId === null ? '' : String(recordId)
  if (!own || !rid) return ''
  return LEASE_PREFIX + own + ':' + rid
}

function emptySession(owner, recordId) {
  return {
    version: SESSION_VERSION,
    owner: normalizeOwner(owner),
    recordId: String(recordId),
    examId: '',
    currentQuestionId: null,
    currentIndex: 0,
    marks: {},
    drafts: {},
    updatedAt: Date.now()
  }
}

function sanitizeMarks(marks, questions) {
  const out = {}
  if (!marks || typeof marks !== 'object') return out
  const allowed = Array.isArray(questions) && questions.length
    ? questions.map((q) => String(q && q.questionId !== undefined ? q.questionId : q))
    : null
  Object.keys(marks).forEach((key) => {
    if (!marks[key]) return
    if (allowed && allowed.indexOf(String(key)) < 0) return
    out[String(key)] = true
  })
  return out
}

function sanitizeDrafts(drafts, questions) {
  const out = {}
  if (!drafts || typeof drafts !== 'object') return out
  const allowed = Array.isArray(questions) && questions.length
    ? questions.map((q) => String(q && q.questionId !== undefined ? q.questionId : q))
    : null
  Object.keys(drafts).forEach((key) => {
    const item = drafts[key]
    if (!item || typeof item !== 'object') return
    if (allowed && allowed.indexOf(String(key)) < 0) return
    if (typeof item.draftSerialized !== 'string' || typeof item.serverSerialized !== 'string') return
    if (item.draftSerialized === item.serverSerialized) return
    out[String(key)] = {
      questionId: item.questionId !== undefined ? item.questionId : key,
      serverSerialized: item.serverSerialized,
      draftSerialized: item.draftSerialized,
      state: ['dirty', 'saving', 'error', 'blocked', 'retrying'].indexOf(item.state) >= 0 ? item.state : 'dirty',
      patch: item.patch && typeof item.patch === 'object' ? item.patch : {},
      updatedAt: Number(item.updatedAt) || Date.now()
    }
  })
  return out
}

/**
 * 读取某场考试会话。损坏、版本不符或归属不符时自动清理并返回空会话。
 */
function loadSession(owner, recordId, questions) {
  const key = recordKey(owner, recordId)
  const fallback = emptySession(owner, recordId)
  if (!key) return { session: fallback, recovered: false, corrupt: false }
  let hadRaw = false
  if (storageAvailable()) {
    try {
      const probe = wx.getStorageSync(key)
      hadRaw = probe !== '' && probe !== undefined && probe !== null
    } catch (error) {
      hadRaw = true
    }
  }
  const raw = safeGet(key)
  if (!raw) return { session: fallback, recovered: false, corrupt: hadRaw }
  if (raw.version !== SESSION_VERSION || String(raw.owner) !== normalizeOwner(owner) || String(raw.recordId) !== String(recordId)) {
    safeRemove(key)
    return { session: fallback, recovered: false, corrupt: true }
  }
  const session = {
    version: SESSION_VERSION,
    owner: normalizeOwner(owner),
    recordId: String(recordId),
    examId: raw.examId ? String(raw.examId) : '',
    currentQuestionId: raw.currentQuestionId !== undefined && raw.currentQuestionId !== null ? raw.currentQuestionId : null,
    currentIndex: Number.isFinite(Number(raw.currentIndex)) ? Math.max(0, Number(raw.currentIndex)) : 0,
    marks: sanitizeMarks(raw.marks, questions),
    drafts: sanitizeDrafts(raw.drafts, questions),
    updatedAt: Number(raw.updatedAt) || Date.now()
  }
  return { session, recovered: true, corrupt: false }
}

function saveSession(owner, recordId, session, questions) {
  const key = recordKey(owner, recordId)
  if (!key || !session) return false
  const payload = {
    version: SESSION_VERSION,
    owner: normalizeOwner(owner),
    recordId: String(recordId),
    examId: session.examId ? String(session.examId) : '',
    currentQuestionId: session.currentQuestionId !== undefined && session.currentQuestionId !== null ? session.currentQuestionId : null,
    currentIndex: Number(session.currentIndex) >= 0 ? Number(session.currentIndex) : 0,
    marks: sanitizeMarks(session.marks, questions),
    drafts: sanitizeDrafts(session.drafts, questions),
    updatedAt: Date.now()
  }
  return safeSet(key, payload)
}

function setCurrentPosition(owner, recordId, questionId, index) {
  const key = recordKey(owner, recordId)
  if (!key) return
  const loaded = loadSession(owner, recordId)
  const session = loaded.session
  session.currentQuestionId = questionId !== undefined ? questionId : null
  session.currentIndex = Number(index) >= 0 ? Number(index) : 0
  saveSession(owner, recordId, session)
}

function toggleMark(owner, recordId, questionId) {
  const key = recordKey(owner, recordId)
  if (!key || questionId === undefined || questionId === null) return false
  const loaded = loadSession(owner, recordId)
  const session = loaded.session
  const id = String(questionId)
  if (session.marks[id]) {
    delete session.marks[id]
  } else {
    session.marks[id] = true
  }
  saveSession(owner, recordId, session)
  return !!session.marks[id]
}

function putDraft(owner, recordId, draftRecord) {
  const key = recordKey(owner, recordId)
  if (!key || !draftRecord) return
  const loaded = loadSession(owner, recordId)
  const session = loaded.session
  const id = String(draftRecord.questionId)
  if (!draftRecord.serverSerialized || draftRecord.draftSerialized === draftRecord.serverSerialized) {
    delete session.drafts[id]
  } else {
    session.drafts[id] = {
      questionId: draftRecord.questionId,
      serverSerialized: draftRecord.serverSerialized,
      draftSerialized: draftRecord.draftSerialized,
      state: draftRecord.state || 'dirty',
      patch: draftRecord.patch || {},
      updatedAt: Date.now()
    }
  }
  saveSession(owner, recordId, session)
}

function removeDraft(owner, recordId, questionId) {
  const key = recordKey(owner, recordId)
  if (!key) return
  const loaded = loadSession(owner, recordId)
  const session = loaded.session
  delete session.drafts[String(questionId)]
  saveSession(owner, recordId, session)
}

function clearRecord(owner, recordId) {
  const key = recordKey(owner, recordId)
  if (key) safeRemove(key)
  const active = getActive(owner)
  if (active && String(active.recordId) === String(recordId)) {
    clearActive(owner)
  }
}

function clearAllTemp() {
  if (!storageAvailable() || typeof wx.getStorageInfoSync !== 'function') return
  try {
    const info = wx.getStorageInfoSync() || {}
    const keys = Array.isArray(info.keys) ? info.keys : []
    keys.forEach((key) => {
      if (typeof key === 'string' && key.indexOf(PREFIX) === 0) {
        safeRemove(key)
      }
    })
  } catch (error) {
    // 忽略
  }
}

function rememberActive(owner, recordId, examId) {
  const key = activeKey(owner)
  if (!key || recordId === undefined || recordId === null) return false
  return safeSet(key, {
    version: SESSION_VERSION,
    owner: normalizeOwner(owner),
    recordId: String(recordId),
    examId: examId !== undefined && examId !== null ? String(examId) : '',
    updatedAt: Date.now()
  })
}

function getActive(owner) {
  const key = activeKey(owner)
  if (!key) return null
  const raw = safeGet(key)
  if (!raw || raw.version !== SESSION_VERSION || String(raw.owner) !== normalizeOwner(owner)) {
    safeRemove(key)
    return null
  }
  if (raw.recordId === undefined || raw.recordId === null || String(raw.recordId) === '') {
    safeRemove(key)
    return null
  }
  return {
    recordId: String(raw.recordId),
    examId: raw.examId ? String(raw.examId) : '',
    updatedAt: Number(raw.updatedAt) || 0
  }
}

function clearActive(owner) {
  const key = activeKey(owner)
  if (key) safeRemove(key)
}

// ---------------------------------------------------------------------------
// 同设备多页面实例写入租约
// ---------------------------------------------------------------------------

function readLease(owner, recordId) {
  const key = leaseKey(owner, recordId)
  if (!key) return null
  const raw = safeGet(key)
  if (!raw || typeof raw !== 'object' || !raw.token) return null
  return {
    token: String(raw.token),
    inFlight: !!raw.inFlight,
    updatedAt: Number(raw.updatedAt) || 0
  }
}

function claimLease(owner, recordId, token) {
  const key = leaseKey(owner, recordId)
  if (!key || !token) return false
  return safeSet(key, {
    version: SESSION_VERSION,
    token: String(token),
    inFlight: false,
    updatedAt: Date.now()
  })
}

function holdsLease(owner, recordId, token) {
  const lease = readLease(owner, recordId)
  return !!(lease && token && lease.token === String(token))
}

function setLeaseInFlight(owner, recordId, token, inFlight) {
  const key = leaseKey(owner, recordId)
  if (!key || !token) return
  const lease = readLease(owner, recordId)
  if (!lease || lease.token !== String(token)) return
  safeSet(key, {
    version: SESSION_VERSION,
    token: lease.token,
    inFlight: !!inFlight,
    updatedAt: Date.now()
  })
}

function releaseLease(owner, recordId, token) {
  const key = leaseKey(owner, recordId)
  if (!key || !token) return
  const lease = readLease(owner, recordId)
  if (lease && lease.token === String(token)) {
    safeRemove(key)
  }
}

module.exports = {
  PREFIX,
  RECORD_PREFIX,
  ACTIVE_PREFIX,
  LEASE_PREFIX,
  SESSION_VERSION,
  normalizeOwner,
  recordKey,
  activeKey,
  leaseKey,
  loadSession,
  saveSession,
  setCurrentPosition,
  toggleMark,
  putDraft,
  removeDraft,
  clearRecord,
  clearAllTemp,
  rememberActive,
  getActive,
  clearActive,
  readLease,
  claimLease,
  holdsLease,
  setLeaseInFlight,
  releaseLease
}
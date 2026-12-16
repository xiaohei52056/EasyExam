/**
 * A2-3 自动保存队列（可测试，不直接依赖 wx）。
 *
 * 关键约束：
 * - 输入防抖后才发起请求，不逐键请求；
 * - 同一时刻只允许一个保存请求在途，按题携带“草稿版本号”；
 * - 在途期间产生新输入不会覆盖新草稿；旧响应返回时不会把新输入标记为已保存；
 * - 网络/超时/5xx 可有限自动重试；400/401/403/404/409 不自动重试；
 * - 保存失败保留草稿并可由页面手动重试；flushAll 供交卷前等待所有可保存草稿。
 */

function isRetryableError(error) {
  if (!error) return false
  const status = Number(error.statusCode) || 0
  if (status === 408 || status === 429 || status >= 500) return true
  if (status >= 400 && status < 500) return false
  return !!(error.network || error.timeout)
}

function createAnswerSaver(options) {
  const opts = options || {}
  const saveFn = opts.saveFn
  if (typeof saveFn !== 'function') {
    throw new Error('createAnswerSaver 需要 saveFn')
  }
  const debounceMs = opts.debounceMs === undefined ? 450 : Number(opts.debounceMs)
  const maxAutoRetries = opts.maxAutoRetries === undefined ? 2 : Number(opts.maxAutoRetries)
  const retryDelayMs = opts.retryDelayMs === undefined ? 1200 : Number(opts.retryDelayMs)
  const setTimer = opts.setTimeout || setTimeout
  const clearTimer = opts.clearTimeout || clearTimeout
  const onStateChange = opts.onStateChange || function () {}
  const onSaved = opts.onSaved || function () {}
  const onError = opts.onError || function () {}
  const canSend = typeof opts.canSend === 'function' ? opts.canSend : function () { return true }
  const onInFlightChange = typeof opts.onInFlightChange === 'function' ? opts.onInFlightChange : function () {}

  let versionSeq = 0
  let timer = null
  let inFlight = null
  let disposed = false
  let lastSavedAt = 0
  const entries = {}

  function idOf(questionId) {
    return String(questionId)
  }

  function notify(qid, state, info) {
    try {
      onStateChange(questionIdOf(qid), state, info || {})
    } catch (error) {
      // 页面回调异常不应破坏保存队列
    }
  }

  function questionIdOf(qid) {
    const entry = entries[String(qid)]
    return entry ? entry.questionId : Number(qid)
  }

  function cancelTimer() {
    if (timer) {
      clearTimer(timer)
      timer = null
    }
  }

  function schedule(delay) {
    if (disposed) return
    cancelTimer()
    const wait = typeof delay === 'number' && delay >= 0 ? delay : debounceMs
    timer = setTimer(() => {
      timer = null
      flushOnce().then(() => {
        if (hasDirty() && !inFlight && !timer) {
          schedule(0)
        }
      })
    }, wait)
  }

  function hasDirty() {
    return Object.keys(entries).some((id) => entries[id].state === 'dirty')
  }

  function counts() {
    const out = { dirty: 0, saving: 0, error: 0, blocked: 0, inFlight: !!inFlight }
    Object.keys(entries).forEach((id) => {
      const state = entries[id].state
      if (state === 'dirty') out.dirty++
      else if (state === 'saving' || state === 'retrying') out.saving++
      else if (state === 'error') out.error++
      else if (state === 'blocked') out.blocked++
    })
    return out
  }

  function snapshot() {
    return Object.assign({ lastSavedAt, inFlight: !!inFlight }, counts())
  }

  /**
   * 写入某题最新草稿。draft.valid=false 时记为 blocked，不发起请求。
   */
  function setDraft(questionId, draft) {
    if (disposed) return { state: 'blocked', reason: '页面已关闭' }
    const id = idOf(questionId)
    if (!draft || !draft.valid) {
      versionSeq += 1
      entries[id] = {
        questionId: Number(questionId),
        version: versionSeq,
        state: 'blocked',
        reason: (draft && draft.reason) || '答案暂不可保存',
        payload: null,
        serialized: '',
        attempts: 0,
        error: ''
      }
      notify(id, 'blocked', { reason: entries[id].reason })
      return { state: 'blocked', reason: entries[id].reason }
    }
    const existing = entries[id]
    if (existing && existing.serialized === draft.serialized &&
      (existing.state === 'dirty' || existing.state === 'saving' || existing.state === 'retrying' || existing.state === 'error')) {
      return { state: existing.state, deduped: true }
    }
    versionSeq += 1
    entries[id] = {
      questionId: Number(questionId),
      version: versionSeq,
      state: 'dirty',
      payload: draft.payload,
      serialized: draft.serialized,
      attempts: 0,
      error: ''
    }
    notify(id, 'dirty', {})
    schedule()
    return { state: 'dirty' }
  }

  /**
   * 手动把某题当前草稿标为待保存（例如保存失败后重试相同内容）。
   */
  function retryQuestion(questionId) {
    const entry = entries[idOf(questionId)]
    if (!entry || entry.state !== 'error') return false
    entry.state = 'dirty'
    entry.attempts = 0
    entry.error = ''
    notify(idOf(questionId), 'dirty', { retry: true })
    schedule(0)
    return true
  }

  function retryFailed() {
    let count = 0
    Object.keys(entries).forEach((id) => {
      const entry = entries[id]
      if (entry.state === 'error') {
        entry.state = 'dirty'
        entry.attempts = 0
        entry.error = ''
        count++
        notify(id, 'dirty', { retry: true })
      }
    })
    if (count > 0) schedule(0)
    return count
  }

  /**
   * A2-5：网络恢复/用户点击重试时，加快所有待保存（dirty 或 error）题目的重试。
   */
  function retryPending() {
    let count = 0
    Object.keys(entries).forEach((id) => {
      const entry = entries[id]
      if (entry.state === 'error' || entry.state === 'dirty') {
        entry.state = 'dirty'
        entry.attempts = 0
        entry.error = ''
        count++
        notify(id, 'dirty', { retry: true })
      }
    })
    if (count > 0) {
      cancelTimer()
      schedule(0)
    }
    return count
  }

  function flushOnce() {
    if (inFlight) return inFlight
    if (disposed) return Promise.resolve(Object.assign({ ok: true, sent: 0, disposed: true }, snapshot()))
    cancelTimer()
    const ids = Object.keys(entries).filter((id) => entries[id].state === 'dirty')
    if (ids.length === 0) {
      return Promise.resolve(Object.assign({ ok: true, sent: 0 }, snapshot()))
    }
    const sent = ids.map((id) => {
      const entry = entries[id]
      entry.state = 'saving'
      entry.sentVersion = entry.version
      notify(id, 'saving', {})
      return { id, version: entry.version, serialized: entry.serialized }
    })
    // A2-5：写入租约已丢失（其他页面实例接手）时不发送请求，交给页面锁定旧实例。
    if (!canSend()) {
      const lostError = new Error('考试已在其他页面打开，当前页面已停止保存')
      lostError.code = 'WRITER_LOST'
      sent.forEach((sentItem) => {
        const entry = entries[sentItem.id]
        entry.state = 'error'
        entry.error = lostError.message
        entry.lastError = lostError
        notify(sentItem.id, 'error', { error: lostError.message, errorInfo: lostError })
        try {
          onError(Number(sentItem.id), lostError)
        } catch (callbackError) {
          // ignore
        }
      })
      return Promise.resolve(Object.assign({ ok: false, sent: 0, paused: true, error: lostError }, snapshot()))
    }
    const payloads = ids.map((id) => entries[id].payload)
    let request
    try {
      request = Promise.resolve(saveFn(payloads))
    } catch (error) {
      request = Promise.reject(error)
    }
    try {
      onInFlightChange(true)
    } catch (callbackError) {
      // ignore
    }
    inFlight = request.then((response) => {
      inFlight = null
      try {
        onInFlightChange(false)
      } catch (callbackError) {
        // ignore
      }
      lastSavedAt = Date.now()
      const data = response && response.data ? response.data : response
      const items = data && Array.isArray(data.answers) ? data.answers : []
      const byId = {}
      items.forEach((item) => {
        if (item && item.questionId !== undefined && item.questionId !== null) {
          byId[idOf(item.questionId)] = item
        }
      })
      sent.forEach((sentItem) => {
        const current = entries[sentItem.id]
        if (!current || current.version !== sentItem.version || current.state !== 'saving') {
          // 在途期间用户又修改了该题：旧响应不能覆盖新草稿。
          return
        }
        if (!byId[sentItem.id]) {
          // A2-5：响应缺少该题回显时不能伪装保存成功，转为失败等待重试/恢复。
          const missing = new Error('保存响应缺少该题结果，请重试')
          missing.code = 'MISSING_SAVED_ITEM'
          current.state = 'error'
          current.error = missing.message
          current.lastError = missing
          notify(sentItem.id, 'error', { error: missing.message, errorInfo: missing })
          try {
            onError(Number(sentItem.id), missing)
          } catch (callbackError) {
            // ignore
          }
          return
        }
        delete entries[sentItem.id]
        notify(sentItem.id, 'saved', {
          saved: byId[sentItem.id],
          response: data || null
        })
        try {
          onSaved(Number(sentItem.id), byId[sentItem.id], data || null)
        } catch (error) {
          // 回调异常不影响队列释放
        }
      })
      const result = Object.assign({ ok: true, sent: sent.length }, snapshot())
      if (hasDirty() && !disposed) {
        schedule(0)
      }
      return result
    }).catch((error) => {
      inFlight = null
      try {
        onInFlightChange(false)
      } catch (callbackError) {
        // ignore
      }
      const retryable = isRetryableError(error)
      sent.forEach((sentItem) => {
        const current = entries[sentItem.id]
        if (!current || current.version !== sentItem.version || current.state !== 'saving') {
          return
        }
        if (retryable && current.attempts < maxAutoRetries) {
          current.attempts += 1
          current.state = 'dirty'
          current.error = (error && error.message) || '保存失败'
          current.lastError = error
          notify(sentItem.id, 'retrying', {
            attempt: current.attempts,
            error: current.error,
            errorInfo: error
          })
          if (!timer) {
            schedule(retryDelayMs * current.attempts)
          }
        } else {
          current.state = 'error'
          current.error = (error && error.message) || '保存失败'
          current.lastError = error
          notify(sentItem.id, 'error', { error: current.error, errorInfo: error })
          try {
            onError(Number(sentItem.id), error)
          } catch (callbackError) {
            // ignore
          }
        }
      })
      if (hasDirty() && !timer) {
        schedule(50)
      }
      return Object.assign({ ok: false, sent: sent.length, error }, snapshot())
    })
    return inFlight
  }

  /**
   * 立即触发一次保存（取消防抖）；若已有请求在途则返回该请求。
   */
  function flushNow() {
    if (inFlight) return inFlight
    if (!hasDirty()) return Promise.resolve(Object.assign({ ok: true, sent: 0 }, snapshot()))
    return flushOnce()
  }

  /**
   * 交卷前等待所有可保存草稿完成：同步消耗自动重试，返回最终计数。
   */
  function flushAll(maxRounds) {
    const limit = maxRounds === undefined ? 8 : Number(maxRounds)
    let rounds = 0
    function step() {
      if (inFlight) {
        return inFlight.then(() => next())
      }
      if (hasDirty() && rounds < limit) {
        rounds += 1
        return flushOnce().then(() => next())
      }
      return Promise.resolve(Object.assign({ ok: counts().error === 0 && counts().dirty === 0 && !inFlight }, snapshot()))
    }
    function next() {
      return step()
    }
    cancelTimer()
    return step()
  }

  function remove(questionId) {
    const id = idOf(questionId)
    if (entries[id]) {
      delete entries[id]
      notify(id, 'idle', { removed: true })
    }
  }

  function dispose() {
    disposed = true
    cancelTimer()
  }

  function stateOf(questionId) {
    return entries[idOf(questionId)] || null
  }

  return {
    setDraft,
    retryQuestion,
    retryFailed,
    retryPending,
    flushOnce,
    flushNow,
    flushAll,
    remove,
    dispose,
    stateOf,
    snapshot,
    counts,
    isRetryableError
  }
}

module.exports = {
  createAnswerSaver,
  isRetryableError
}
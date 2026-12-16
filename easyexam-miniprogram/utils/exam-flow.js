const format = require('./format')

/**
 * 考试详情/确认页共享的状态与错误映射纯逻辑。
 * 规则以真实后端 StudentExamService 为准，前端展示不替代后端权限校验。
 */

function hasValue(value) {
  return value !== null && value !== undefined && value !== ''
}

function isNumberValue(value) {
  return hasValue(value) && !isNaN(Number(value))
}

function textOr(value, fallback) {
  return hasValue(value) ? String(value) : fallback
}

function formatMinutes(value) {
  return isNumberValue(value) ? Number(value) + ' 分钟' : '时长未提供'
}

function formatQuestionCount(value) {
  return isNumberValue(value) ? Number(value) + ' 题' : '题量未提供'
}

function formatTotalScore(value) {
  return isNumberValue(value) ? Number(value) + ' 分' : '总分未提供'
}

function buildSubjectPaperText(subjectName, paperTitle) {
  if (subjectName && paperTitle) {
    return subjectName + ' · ' + paperTitle
  }
  if (subjectName) {
    return subjectName + ' · 试卷信息未提供'
  }
  if (paperTitle) {
    return '课程信息未提供 · ' + paperTitle
  }
  return '课程与试卷信息未提供'
}

function baseView(raw) {
  const exam = raw || {}
  const state = exam.state || ''
  const recordId = hasValue(exam.recordId) ? exam.recordId : null
  return {
    examId: exam.examId,
    title: textOr(exam.title, '未命名考试'),
    description: hasValue(exam.description) ? String(exam.description) : '',
    subjectText: textOr(exam.subjectName, '课程信息未提供'),
    paperText: textOr(exam.paperTitle, '试卷信息未提供'),
    subjectPaperText: buildSubjectPaperText(exam.subjectName, exam.paperTitle),
    state,
    stateLabel: format.stateLabel(state),
    stateClass: format.stateClass(state),
    startText: format.formatTime(exam.startTime),
    endText: format.formatTime(exam.endTime),
    deadlineText: exam.deadline ? format.formatTime(exam.deadline) : '未生成',
    hasDeadline: !!exam.deadline,
    serverText: format.formatTime(exam.serverTime),
    durationText: formatMinutes(exam.durationMinutes),
    questionCountText: formatQuestionCount(exam.questionCount),
    totalScoreText: formatTotalScore(exam.totalScore),
    remainingText: hasValue(exam.remainingSeconds) ? format.formatRemaining(exam.remainingSeconds) : '',
    recordId,
    recordStatus: exam.recordStatus || '',
    gradingStatus: exam.gradingStatus || '',
    releaseStatus: exam.releaseStatus || '',
    resultStatusChecked: false,
    resultStatusError: '',
    isPublished: false,
    scoreStateText: '',
    scoreStateClass: '',
    statusTitle: '',
    statusText: '',
    statusTone: 'neutral',
    primaryAction: 'none',
    primaryLabel: '',
    primaryDisabled: true,
    secondaryAction: '',
    secondaryLabel: ''
  }
}

function withStatus(view, status) {
  return Object.assign({}, view, status)
}

function applyResultStatus(view, result, error) {
  const updated = Object.assign({}, view)
  if (result && typeof result === 'object') {
    updated.resultStatusChecked = true
    updated.resultStatusError = ''
    updated.gradingStatus = result.gradingStatus || updated.gradingStatus || ''
    updated.releaseStatus = result.releaseStatus || updated.releaseStatus || ''
    updated.isPublished = result.releaseStatus === 'PUBLISHED'
    const scoreState = format.scoreState(result)
    if (scoreState) {
      updated.scoreStateText = scoreState.text
      updated.scoreStateClass = scoreState.className
    } else if (!updated.isPublished) {
      updated.scoreStateText = '成绩尚未开放'
      updated.scoreStateClass = 'state-wait'
    }
    return updated
  }
  updated.resultStatusChecked = false
  updated.resultStatusError = (error && (error.message || error.businessMessage)) || '成绩开放状态读取失败'
  return updated
}

function buildDetailStatus(view) {
  const state = view.state
  if (state === 'NOT_STARTED') {
    return {
      statusTitle: '尚未开始',
      statusText: '开考时间：' + view.startText + '。请到开考时间后再进入确认页，是否可开始以服务端时间为准。',
      statusTone: 'wait',
      primaryAction: 'none',
      primaryLabel: '尚未开始',
      primaryDisabled: true,
      secondaryAction: 'refresh',
      secondaryLabel: '刷新考试状态'
    }
  }
  if (state === 'AVAILABLE') {
    return {
      statusTitle: '当前允许参加',
      statusText: '考试已开放，请先前往考试确认页核对信息，再确认开始考试。',
      statusTone: 'ready',
      primaryAction: 'confirm',
      primaryLabel: '前往考试确认',
      primaryDisabled: false,
      secondaryAction: '',
      secondaryLabel: ''
    }
  }
  if (state === 'IN_PROGRESS') {
    const remaining = view.remainingText ? '服务端返回剩余约 ' + view.remainingText + '，' : ''
    return {
      statusTitle: '考试进行中',
      statusText: remaining + '答题截止：' + view.deadlineText + '。可继续作答，截止与超时均由服务端判定。',
      statusTone: 'progress',
      primaryAction: view.recordId !== null ? 'answer' : 'none',
      primaryLabel: view.recordId !== null ? '继续答题' : '答题记录异常',
      primaryDisabled: view.recordId === null,
      secondaryAction: 'refresh',
      secondaryLabel: '刷新考试状态'
    }
  }
  if (state === 'SUBMITTED') {
    if (!view.resultStatusChecked && view.resultStatusError) {
      return {
        statusTitle: '已交卷',
        statusText: '成绩开放状态暂无法确认（' + view.resultStatusError + '）。可进入结果页由后端按发布规则展示，或稍后刷新。',
        statusTone: 'done',
        primaryAction: view.recordId !== null ? 'result' : 'none',
        primaryLabel: view.recordId !== null ? '查看成绩状态' : '已交卷',
        primaryDisabled: view.recordId === null,
        secondaryAction: 'history',
        secondaryLabel: '查看历史记录'
      }
    }
    if (!view.resultStatusChecked) {
      return {
        statusTitle: '已交卷',
        statusText: '正在核对成绩开放状态，请稍候…',
        statusTone: 'done',
        primaryAction: 'none',
        primaryLabel: '已交卷',
        primaryDisabled: true,
        secondaryAction: 'history',
        secondaryLabel: '查看历史记录'
      }
    }
    if (view.isPublished) {
      return {
        statusTitle: '已交卷',
        statusText: '成绩已开放，可查看结果与历史记录。',
        statusTone: 'done',
        primaryAction: view.recordId !== null ? 'result' : 'none',
        primaryLabel: view.recordId !== null ? '查看结果' : '查看历史记录',
        primaryDisabled: view.recordId === null,
        secondaryAction: 'history',
        secondaryLabel: '查看历史记录'
      }
    }
    const pendingText = view.gradingStatus === 'PENDING_MANUAL'
      ? '当前为待阅卷状态，待教师阅卷并发布后开放。'
      : '当前为待发布状态，教师发布后开放。'
    return {
      statusTitle: '已交卷',
      statusText: '成绩尚未开放：' + pendingText,
      statusTone: 'wait',
      primaryAction: 'none',
      primaryLabel: view.scoreStateText || '成绩尚未开放',
      primaryDisabled: true,
      secondaryAction: 'history',
      secondaryLabel: '查看历史记录'
    }
  }
  if (state === 'ENDED') {
    return {
      statusTitle: '考试已结束',
      statusText: '考试已结束（结束时间：' + view.endText + '），无法参加。',
      statusTone: 'ended',
      primaryAction: 'none',
      primaryLabel: '考试已结束',
      primaryDisabled: true,
      secondaryAction: 'hall',
      secondaryLabel: '返回考试大厅'
    }
  }
  return {
    statusTitle: '当前不可参加',
    statusText: '后端未返回可参加状态，请刷新考试状态或返回考试大厅。',
    statusTone: 'ended',
    primaryAction: 'none',
    primaryLabel: '不可参加',
    primaryDisabled: true,
    secondaryAction: 'refresh',
    secondaryLabel: '刷新考试状态'
  }
}

function buildConfirmStatus(view) {
  const state = view.state
  if (state === 'NOT_STARTED') {
    return {
      statusTitle: '尚未开始',
      statusText: '开考时间：' + view.startText + '。当前无法开始考试，请到开考时间后重新核对状态。',
      statusTone: 'wait',
      primaryAction: 'none',
      primaryLabel: '尚未开始',
      primaryDisabled: true,
      secondaryAction: 'refresh',
      secondaryLabel: '重新核对状态'
    }
  }
  if (state === 'AVAILABLE') {
    return {
      statusTitle: '当前允许参加',
      statusText: '请核对以下考试信息与须知，确认无误后点击「确认并开始考试」。',
      statusTone: 'ready',
      primaryAction: 'start',
      primaryLabel: '确认并开始考试',
      primaryDisabled: false,
      secondaryAction: 'detailBack',
      secondaryLabel: '返回考试详情'
    }
  }
  if (state === 'IN_PROGRESS') {
    return {
      statusTitle: '考试进行中',
      statusText: '已有进行中的答题记录，答题截止：' + view.deadlineText + '。点击继续答题将调用开始接口恢复原记录。',
      statusTone: 'progress',
      primaryAction: 'resume',
      primaryLabel: '继续答题',
      primaryDisabled: false,
      secondaryAction: 'detailBack',
      secondaryLabel: '返回考试详情'
    }
  }
  if (state === 'SUBMITTED') {
    if (!view.resultStatusChecked && view.resultStatusError) {
      return {
        statusTitle: '已交卷',
        statusText: '已交卷，成绩开放状态暂无法确认：' + view.resultStatusError + '。',
        statusTone: 'done',
        primaryAction: view.recordId !== null ? 'result' : 'none',
        primaryLabel: view.recordId !== null ? '查看成绩状态' : '已交卷',
        primaryDisabled: view.recordId === null,
        secondaryAction: 'hall',
        secondaryLabel: '返回考试大厅'
      }
    }
    if (!view.resultStatusChecked) {
      return {
        statusTitle: '已交卷',
        statusText: '已交卷，正在核对成绩开放状态…',
        statusTone: 'done',
        primaryAction: 'none',
        primaryLabel: '已交卷',
        primaryDisabled: true,
        secondaryAction: 'hall',
        secondaryLabel: '返回考试大厅'
      }
    }
    if (view.isPublished) {
      return {
        statusTitle: '已交卷',
        statusText: '本场考试已交卷，成绩已开放。继续作答不会创建新记录。',
        statusTone: 'done',
        primaryAction: view.recordId !== null ? 'result' : 'none',
        primaryLabel: view.recordId !== null ? '查看结果' : '已交卷',
        primaryDisabled: view.recordId === null,
        secondaryAction: 'hall',
        secondaryLabel: '返回考试大厅'
      }
    }
    const pendingText = view.gradingStatus === 'PENDING_MANUAL'
      ? '当前为待阅卷状态，待教师阅卷并发布后开放。'
      : '当前为待发布状态，教师发布后开放。'
    return {
      statusTitle: '已交卷',
      statusText: '成绩尚未开放：' + pendingText,
      statusTone: 'wait',
      primaryAction: 'none',
      primaryLabel: '成绩尚未开放',
      primaryDisabled: true,
      secondaryAction: 'hall',
      secondaryLabel: '返回考试大厅'
    }
  }
  if (state === 'ENDED') {
    return {
      statusTitle: '考试已结束',
      statusText: '考试已结束（结束时间：' + view.endText + '），无法开始考试。',
      statusTone: 'ended',
      primaryAction: 'none',
      primaryLabel: '考试已结束',
      primaryDisabled: true,
      secondaryAction: 'hall',
      secondaryLabel: '返回考试大厅'
    }
  }
  return {
    statusTitle: '当前不可参加',
    statusText: '后端未返回允许参加的考试状态，请重新核对状态或返回考试大厅。',
    statusTone: 'ended',
    primaryAction: 'none',
    primaryLabel: '不可参加',
    primaryDisabled: true,
    secondaryAction: 'hall',
    secondaryLabel: '返回考试大厅'
  }
}

function decorateDetail(raw) {
  const view = baseView(raw)
  return withStatus(view, buildDetailStatus(view))
}

function decorateDetailWithResult(view, result, error) {
  const updated = applyResultStatus(view, result, error)
  return withStatus(updated, buildDetailStatus(updated))
}

function decorateConfirm(raw) {
  const view = baseView(raw)
  return withStatus(view, buildConfirmStatus(view))
}

function decorateConfirmWithResult(view, result, error) {
  const updated = applyResultStatus(view, result, error)
  return withStatus(updated, buildConfirmStatus(updated))
}

function classifyStartError(error) {
  const err = error || {}
  const status = Number(err.statusCode) || 0
  const message = err.message || err.businessMessage || ''
  if (status === 401) {
    return {
      kind: 'unauthorized',
      title: '登录已失效',
      message: message || '登录已失效，请重新登录',
      canRetry: false,
      canRefresh: false,
      canBack: false,
      showResult: false,
      note: ''
    }
  }
  if (status === 403) {
    return {
      kind: 'forbidden',
      title: '无权参加该考试',
      message: message || '当前账号无权参加该考试。',
      canRetry: false,
      canRefresh: false,
      canBack: true,
      showResult: false,
      note: '请确认使用学生账号参加考试。'
    }
  }
  if (status === 404) {
    return {
      kind: 'not_found',
      title: '考试不存在或不可见',
      message: message || '考试不存在或已对你关闭。',
      canRetry: false,
      canRefresh: false,
      canBack: true,
      showResult: false,
      note: ''
    }
  }
  if (status === 409) {
    let conflictKind = 'conflict'
    if (message.indexOf('尚未开始') >= 0) {
      conflictKind = 'not_started'
    } else if (message.indexOf('已结束') >= 0) {
      conflictKind = 'ended'
    } else if (message.indexOf('已交卷') >= 0) {
      conflictKind = 'submitted'
    } else if (message.indexOf('超时') >= 0) {
      conflictKind = 'timeout'
    } else if (message.indexOf('未发布') >= 0 || message.indexOf('关闭') >= 0) {
      conflictKind = 'closed'
    } else if (message.indexOf('快照') >= 0) {
      conflictKind = 'snapshot'
    } else if (message.indexOf('没有题目') >= 0) {
      conflictKind = 'empty'
    }
    return {
      kind: 'conflict',
      conflictKind,
      title: '无法开始考试',
      message: message || '当前考试状态不允许开始，请重新核对状态。',
      canRetry: false,
      canRefresh: true,
      canBack: true,
      showResult: conflictKind === 'submitted' || conflictKind === 'timeout',
      note: '该提示来自后端真实考试状态校验，本次未进入答题页。'
    }
  }
  if (status >= 500) {
    return {
      kind: 'server',
      title: '服务暂不可用',
      message: message || '服务器开小差了，请稍后重试。',
      canRetry: true,
      canRefresh: true,
      canBack: true,
      showResult: false,
      note: '未收到后端成功响应，未进入答题页。可点击重试；后端对同一学生同一场考试只保留一份有效记录，重试不会重复创建。'
    }
  }
  if (err.network || err.timeout) {
    return {
      kind: err.timeout ? 'timeout' : 'network',
      title: '网络异常，开始结果未确认',
      message: message || (err.timeout ? '网络连接超时，请检查网络后重试' : '网络连接失败，请检查网络或服务是否可用'),
      canRetry: true,
      canRefresh: true,
      canBack: true,
      showResult: false,
      note: '未收到后端成功响应，未进入答题页，请勿视为已开始。可点击重试；后端会按同一场考试恢复已有记录，不会重复创建。'
    }
  }
  if (status === 400) {
    return {
      kind: 'bad_request',
      title: '请求无法完成',
      message: message || '请求参数有误，请检查后重试。',
      canRetry: false,
      canRefresh: true,
      canBack: true,
      showResult: false,
      note: ''
    }
  }
  return {
    kind: 'unknown',
    title: '无法开始考试',
    message: message || '请稍后重试。',
    canRetry: true,
    canRefresh: true,
    canBack: true,
    showResult: false,
    note: '未确认开始成功，未进入答题页。'
  }
}

function buildLoadError(error, fallbackTitle) {
  const err = error || {}
  const status = Number(err.statusCode) || 0
  if (status === 404) {
    return {
      errorTitle: '考试不存在或不可见',
      errorMessage: '考试不存在、未发布或当前账号不可见。',
      retryable: false
    }
  }
  if (status === 403) {
    return {
      errorTitle: '无权访问该考试',
      errorMessage: err.message || '当前账号无权访问该考试。',
      retryable: false
    }
  }
  return {
    errorTitle: fallbackTitle || '考试信息加载失败',
    errorMessage: err.message || '加载失败，请稍后重试。',
    retryable: true
  }
}

module.exports = {
  decorateDetail,
  decorateDetailWithResult,
  decorateConfirm,
  decorateConfirmWithResult,
  classifyStartError,
  buildLoadError
}
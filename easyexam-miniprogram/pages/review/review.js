const api = require('../../utils/api')
const auth = require('../../utils/auth')
const nav = require('../../utils/nav')
const score = require('../../utils/score')

function showToast(title) {
  wx.showToast({ title: title || '操作失败，请稍后重试', icon: 'none', duration: 2500 })
}

Page({
  data: {
    loading: true,
    error: '',
    errorTitle: '',
    blocked: false,
    blockedMessage: '',
    review: null
  },

  onLoad(options) {
    this.recordId = options && options.recordId ? String(options.recordId) : ''
    this._requestSeq = 0
    this._navLocks = {}
    this._audio = null
  },

  onShow() {
    if (!auth.requireLogin()) {
      return
    }
    return this.loadReview()
  },

  onPullDownRefresh() {
    return this.loadReview().finally(() => {
      wx.stopPullDownRefresh()
    })
  },

  onUnload() {
    if (this._audio) {
      try {
        this._audio.destroy()
      } catch (error) {
        // ignore cleanup failure
      }
      this._audio = null
    }
  },

  loadReview() {
    const seq = (this._requestSeq || 0) + 1
    this._requestSeq = seq
    this.setData({
      loading: true,
      error: '',
      errorTitle: '',
      blocked: false,
      blockedMessage: '',
      review: null
    })
    if (!this.recordId) {
      this.setData({
        loading: false,
        errorTitle: '无法查看答题详情',
        error: '缺少考试记录编号'
      })
      return Promise.resolve()
    }
    return api.getReview(this.recordId)
      .then((response) => {
        if (seq !== this._requestSeq) {
          return null
        }
        const raw = response && response.data ? response.data : null
        // 发布状态二次门禁：未发布数据整页不渲染，避免任何敏感字段泄漏。
        if (!raw || raw.releaseStatus !== 'PUBLISHED') {
          this.setData({
            loading: false,
            blocked: true,
            blockedMessage: '成绩尚未开放，暂不能查看答题详情。',
            error: '',
            errorTitle: '',
            review: null
          })
          return null
        }
        this.setData({
          loading: false,
          blocked: false,
          blockedMessage: '',
          error: '',
          errorTitle: '',
          review: score.decorateReview(raw)
        })
        return null
      })
      .catch((error) => {
        if (seq !== this._requestSeq) {
          return
        }
        if (error && error.statusCode === 401) {
          this.setData({ loading: false })
          return
        }
        if (error && error.statusCode === 409) {
          this.setData({
            loading: false,
            blocked: true,
            blockedMessage: (error && (error.businessMessage || error.message)) || '成绩尚未开放',
            error: '',
            errorTitle: '',
            review: null
          })
          return
        }
        let title = '加载答题详情失败'
        let message = (error && error.message) || '加载答题详情失败，请稍后重试'
        if (error && error.statusCode === 404) {
          title = '无法查看答题详情'
          message = '考试记录不存在或无权访问'
        } else if (error && error.statusCode === 403) {
          title = '无权查看'
          message = '无权查看该考试答题详情'
        }
        this.setData({
          loading: false,
          blocked: false,
          errorTitle: title,
          error: message,
          review: null
        })
      })
  },

  onRetry() {
    return this.loadReview()
  },

  goLearningCenter() {
    nav.switchTab(this, 'learning', '/pages/learning-center/learning-center')
  },

  goHall() {
    nav.switchTab(this, 'hall', '/pages/hall/hall')
  },

  goResult() {
    if (!this.recordId) {
      return
    }
    nav.navigateTo(this, 'result', '/pages/result/result?recordId=' + encodeURIComponent(this.recordId))
  },

  getAttachment(dataset) {
    const qi = Number(dataset.qi)
    const ai = Number(dataset.ai)
    const review = this.data.review
    if (!review || !review.questions || !review.questions[qi]) {
      return null
    }
    const question = review.questions[qi]
    if (!question.attachments || !question.attachments[ai]) {
      return null
    }
    return { qi, ai, attachment: question.attachments[ai] }
  },

  updateAttachment(qi, ai, patch) {
    const review = this.data.review
    if (!review || !review.questions || !review.questions[qi]) {
      return null
    }
    const questions = review.questions.slice()
    const question = Object.assign({}, questions[qi])
    const attachments = (question.attachments || []).slice()
    if (!attachments[ai]) {
      return null
    }
    attachments[ai] = Object.assign({}, attachments[ai], patch)
    question.attachments = attachments
    questions[qi] = question
    const nextReview = Object.assign({}, review, { questions })
    this.setData({ review: nextReview })
    return attachments[ai]
  },

  openAttachment(event) {
    const dataset = (event && event.currentTarget && event.currentTarget.dataset) || {}
    const found = this.getAttachment(dataset)
    if (!found) {
      return Promise.resolve()
    }
    const attachment = found.attachment
    if (attachment.downloading) {
      return Promise.resolve()
    }
    if (attachment.localPath) {
      this.openDownloadedAttachment(attachment)
      return Promise.resolve()
    }
    return this.downloadAttachment(found.qi, found.ai)
  },

  downloadAttachment(qi, ai) {
    const review = this.data.review
    const question = review && review.questions && review.questions[qi]
    const attachment = question && question.attachments && question.attachments[ai]
    if (!attachment) {
      return Promise.resolve()
    }
    if (attachment.downloading) {
      return Promise.resolve()
    }
    if (!attachment.fileKey) {
      this.updateAttachment(qi, ai, {
        errorText: '附件标识缺失',
        statusText: ''
      })
      showToast('附件标识缺失')
      return Promise.resolve()
    }
    this.updateAttachment(qi, ai, {
      downloading: true,
      downloaded: false,
      downloadText: '下载中...',
      errorText: '',
      statusText: ''
    })
    return api.downloadFile(attachment.fileKey)
      .then((filePath) => {
        this.updateAttachment(qi, ai, {
          downloading: false,
          downloaded: true,
          localPath: filePath,
          downloadText: attachment.isImage ? '已下载' : '打开附件',
          errorText: '',
          statusText: attachment.isImage ? '附件已下载，可点击图片放大查看' : '附件已下载，请点击打开'
        })
        return filePath
      })
      .catch((error) => {
        if (error && error.statusCode === 401) {
          this.updateAttachment(qi, ai, {
            downloading: false,
            downloadText: '下载查看'
          })
          return
        }
        const message = (error && error.message) || '附件下载失败，请重试'
        this.updateAttachment(qi, ai, {
          downloading: false,
          downloaded: false,
          localPath: '',
          downloadText: '重新下载',
          errorText: message,
          statusText: ''
        })
        showToast(message)
      })
  },

  openDownloadedAttachment(attachment) {
    if (!attachment || !attachment.localPath) {
      return
    }
    if (attachment.isImage) {
      if (typeof wx.previewImage === 'function') {
        wx.previewImage({
          urls: [attachment.localPath],
          current: attachment.localPath,
          fail: () => showToast('图片打开失败，请重试')
        })
      } else {
        showToast('当前环境不支持图片预览')
      }
      return
    }
    if (attachment.isVideo) {
      if (typeof wx.previewMedia === 'function') {
        wx.previewMedia({
          sources: [{ url: attachment.localPath, type: 'video' }],
          fail: () => showToast('视频打开失败，请重试')
        })
      } else {
        showToast('当前环境不支持视频预览')
      }
      return
    }
    if (attachment.isAudio) {
      this.playAudio(attachment)
      return
    }
    if (typeof wx.openDocument === 'function') {
      wx.openDocument({
        filePath: attachment.localPath,
        showMenu: true,
        fail: () => showToast('文档打开失败，请重试')
      })
    } else {
      showToast('当前环境不支持文档预览')
    }
  },

  playAudio(attachment) {
    if (typeof wx.createInnerAudioContext !== 'function') {
      showToast('当前环境不支持音频播放')
      return
    }
    if (this._audio) {
      try {
        this._audio.destroy()
      } catch (error) {
        // ignore
      }
      this._audio = null
    }
    const audio = wx.createInnerAudioContext()
    audio.src = attachment.localPath
    audio.onError(() => showToast('音频播放失败，请重试'))
    this._audio = audio
    audio.play()
  }
})
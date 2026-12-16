const api = require('../../utils/api')
const examList = require('../../utils/exam-list')

function normalizeTotal(total, fallback) {
  const value = Number(total)
  return isNaN(value) || value < 0 ? fallback : value
}

Component({
  properties: {
    category: {
      type: String,
      value: 'all',
      observer(newValue) {
        const normalized = examList.normalizeCategory(newValue)
        if (this.data.activeCategory !== normalized) {
          this.setData({
            activeCategory: normalized,
            activeCategoryLabel: examList.categoryLabel(normalized),
            activeCategoryTitle: examList.categoryTitle(normalized)
          })
          if (this._rawExams) {
            this.applyView()
          }
        }
      }
    },
    showOverview: {
      type: Boolean,
      value: false
    },
    showCategoryBar: {
      type: Boolean,
      value: true
    },
    showSearch: {
      type: Boolean,
      value: true
    },
    pageSize: {
      type: Number,
      value: 20
    }
  },

  data: {
    loading: false,
    refreshing: false,
    loaded: false,
    error: '',
    refreshError: '',
    rawCount: 0,
    loadedCount: 0,
    total: 0,
    page: 1,
    hasMore: false,
    loadingMore: false,
    moreError: '',
    keyword: '',
    activeCategory: 'all',
    activeCategoryLabel: '全部考试',
    activeCategoryTitle: '全部考试',
    categories: [],
    overview: {
      all: 0,
      notStarted: 0,
      available: 0,
      inProgress: 0,
      submitted: 0,
      ended: 0
    },
    filteredExams: [],
    filteredCount: 0,
    scopeNote: '',
    searchScopeNote: '',
    listSummary: ''
  },

  lifetimes: {
    attached() {
      this._seq = 0
      this._rawExams = []
      this._total = 0
      this._page = 1
      this._refreshing = false
      this._refreshPromise = null
      this._loadingMore = false
      const initialCategory = examList.normalizeCategory(this.data.category)
      this.setData({
        activeCategory: initialCategory,
        activeCategoryLabel: examList.categoryLabel(initialCategory),
        activeCategoryTitle: examList.categoryTitle(initialCategory),
        categories: examList.buildCategoryOptions([]),
        overview: examList.buildOverview([])
      })
    }
  },

  methods: {
    ensureLoaded() {
      if (this._refreshing && this._refreshPromise) {
        return this._refreshPromise
      }
      if (this.data.loaded) {
        return Promise.resolve(true)
      }
      return this.refresh()
    },

    refresh() {
      if (this._refreshing && this._refreshPromise) {
        return this._refreshPromise
      }
      const seq = (this._seq || 0) + 1
      this._seq = seq
      const hadData = !!(this.data.loaded && this._rawExams && this._rawExams.length > 0)
      this._loadingMore = false
      this._refreshing = true
      this.setData({
        loading: !hadData,
        refreshing: hadData,
        error: '',
        refreshError: '',
        loadingMore: false,
        moreError: ''
      })

      const promise = api.listExams(1, this.data.pageSize || 20).then((response) => {
        if (seq !== this._seq) {
          return false
        }
        const page = (response && response.data) || {}
        const rawRecords = Array.isArray(page.records) ? page.records : []
        const decorated = rawRecords.map(examList.decorateExam)
        const merged = examList.mergeExamPages([], decorated)
        const total = normalizeTotal(page.total, merged.length)
        this._rawExams = merged
        this._total = total
        this._page = Number(page.page) || 1
        this._refreshing = false
        this._refreshPromise = null
        this._loadingMore = false
        this.setData({
          loading: false,
          refreshing: false,
          loaded: true,
          error: '',
          refreshError: '',
          rawCount: merged.length,
          loadedCount: merged.length,
          total,
          page: this._page,
          hasMore: examList.hasMorePages(merged.length, total),
          loadingMore: false,
          moreError: ''
        })
        this.applyView()
        this.emitLoaded()
        return true
      }).catch((error) => {
        if (seq !== this._seq) {
          return false
        }
        this._refreshing = false
        this._refreshPromise = null
        this._loadingMore = false
        if (error && error.statusCode === 401) {
          this.setData({ loading: false, refreshing: false, loadingMore: false })
          return false
        }
        const message = (error && error.message) || '加载考试列表失败'
        if (hadData) {
          this.setData({ loading: false, refreshing: false, refreshError: message })
          return false
        }
        this._rawExams = []
        this._total = 0
        this._page = 1
        const activeCategory = examList.normalizeCategory(this.data.activeCategory)
        this.setData({
          loading: false,
          refreshing: false,
          loaded: false,
          error: message,
          refreshError: '',
          rawCount: 0,
          loadedCount: 0,
          total: 0,
          hasMore: false,
          loadingMore: false,
          moreError: '',
          filteredExams: [],
          filteredCount: 0,
          categories: examList.buildCategoryOptions([]),
          overview: examList.buildOverview([]),
          scopeNote: examList.buildScopeNote(0, 0),
          searchScopeNote: examList.buildSearchScope(0, 0, ''),
          listSummary: examList.buildListSummary(0, 0, 0, activeCategory, '')
        })
        this.emitLoaded()
        return false
      })
      this._refreshPromise = promise
      return promise
    },

    loadMore() {
      if (this._refreshing || this._loadingMore || this.data.loading || !this.data.loaded || !this.data.hasMore) {
        return Promise.resolve(false)
      }
      const seq = this._seq || 0
      const nextPage = (this._page || 1) + 1
      this._loadingMore = true
      this.setData({ loadingMore: true, moreError: '' })
      return api.listExams(nextPage, this.data.pageSize || 20).then((response) => {
        if (seq !== this._seq) {
          return false
        }
        const page = (response && response.data) || {}
        const rawRecords = Array.isArray(page.records) ? page.records : []
        const incoming = rawRecords.map(examList.decorateExam)
        const merged = examList.mergeExamPages(this._rawExams || [], incoming)
        const total = normalizeTotal(page.total, merged.length)
        const currentPage = Number(page.page) || nextPage
        this._rawExams = merged
        this._total = total
        this._page = currentPage
        this._loadingMore = false
        this.setData({
          loadingMore: false,
          moreError: '',
          page: currentPage,
          total,
          rawCount: merged.length,
          loadedCount: merged.length,
          hasMore: incoming.length > 0 && examList.hasMorePages(merged.length, total)
        })
        this.applyView()
        this.emitLoaded()
        return true
      }).catch((error) => {
        if (seq !== this._seq) {
          return false
        }
        this._loadingMore = false
        if (error && error.statusCode === 401) {
          this.setData({ loadingMore: false })
          return false
        }
        this.setData({
          loadingMore: false,
          moreError: (error && error.message) || '加载更多失败，请稍后重试'
        })
        return false
      })
    },

    retryLoadMore() {
      return this.loadMore()
    },

    applyView() {
      const raw = this._rawExams || []
      const total = typeof this._total === 'number' ? this._total : raw.length
      const activeCategory = examList.normalizeCategory(this.data.activeCategory)
      const keyword = this.data.keyword || ''
      const filtered = examList.filterExams(raw, activeCategory, keyword)
      const loadedCount = raw.length
      this.setData({
        activeCategory,
        activeCategoryLabel: examList.categoryLabel(activeCategory),
        activeCategoryTitle: examList.categoryTitle(activeCategory),
        categories: examList.buildCategoryOptions(raw),
        overview: examList.buildOverview(raw),
        filteredExams: filtered,
        filteredCount: filtered.length,
        loadedCount,
        rawCount: loadedCount,
        scopeNote: examList.buildScopeNote(loadedCount, total),
        searchScopeNote: examList.buildSearchScope(loadedCount, total, keyword),
        listSummary: examList.buildListSummary(loadedCount, total, filtered.length, activeCategory, keyword)
      })
    },

    emitLoaded() {
      this.triggerEvent('loaded', {
        total: this._total || 0,
        loadedCount: (this._rawExams || []).length,
        overview: examList.buildOverview(this._rawExams || []),
        activeCategory: this.data.activeCategory
      })
    },

    onKeywordInput(event) {
      const value = event && event.detail && event.detail.value !== undefined ? String(event.detail.value) : ''
      this.setData({ keyword: value })
      this.applyView()
    },

    clearKeyword() {
      if (!this.data.keyword) {
        return
      }
      this.setData({ keyword: '' })
      this.applyView()
    },

    selectCategory(event) {
      if (!this.data.showCategoryBar) {
        return
      }
      const key = examList.normalizeCategory(event.currentTarget.dataset.key)
      if (key === this.data.activeCategory) {
        return
      }
      this.setData({
        activeCategory: key,
        activeCategoryLabel: examList.categoryLabel(key),
        activeCategoryTitle: examList.categoryTitle(key)
      })
      this.applyView()
      this.triggerEvent('change', {
        category: key,
        label: examList.categoryLabel(key),
        title: examList.categoryTitle(key)
      })
    },

    resetFilters() {
      const patch = { keyword: '' }
      const resetCategory = !!this.data.showCategoryBar
      if (resetCategory) {
        patch.activeCategory = 'all'
        patch.activeCategoryLabel = examList.categoryLabel('all')
        patch.activeCategoryTitle = examList.categoryTitle('all')
      }
      this.setData(patch)
      this.applyView()
      if (resetCategory) {
        this.triggerEvent('change', {
          category: 'all',
          label: examList.categoryLabel('all'),
          title: examList.categoryTitle('all')
        })
      }
      this.triggerEvent('reset', { keywordCleared: true, categoryReset: resetCategory })
    },

    openCategoryPage() {
      this.triggerEvent('opencategory', {
        category: this.data.activeCategory,
        title: this.data.activeCategoryTitle
      })
    },

    openExam(event) {
      const examId = event && event.currentTarget && event.currentTarget.dataset
        ? event.currentTarget.dataset.id
        : ''
      if (examId === '' || examId === null || examId === undefined) {
        return
      }
      const exam = (this._rawExams || []).find((item) => String(item.examId) === String(examId))
      if (!exam) {
        return
      }
      if (exam.action === 'result' && exam.recordId !== null) {
        wx.navigateTo({ url: '/pages/result/result?recordId=' + exam.recordId })
        return
      }
      if (exam.action === 'answer' && exam.recordId !== null) {
        wx.navigateTo({
          url: '/pages/answer/answer?recordId=' + exam.recordId + '&examId=' + exam.examId
        })
        return
      }
      wx.navigateTo({ url: '/pages/detail/detail?examId=' + exam.examId })
    }
  }
})
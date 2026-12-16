import { describe, expect, it } from 'vitest'
import {
  WORKBENCH_STATUS_OPTIONS,
  codeLanguageText,
  codeLanguagesText,
  displayDetailManualScore,
  displayDetailTotalScore,
  displayGradesManualScore,
  displayGradingTotal,
  displayManualScore,
  displayObjectiveScore,
  displayPublishedTotal,
  fillBlanks,
  filterValueFromRouteQuery,
  formatDateTimeText,
  formatFileSize,
  formatScore,
  formatStudentAnswer,
  gradingStatusMeta,
  isManualQuestionType,
  isPublishedRecord,
  isReadyRecord,
  isSelectableForRelease,
  manualQuestionProgress,
  mediaInstruction,
  parseAnswerConfig,
  questionGradingState,
  questionReferenceAnswer,
  questionRubric,
  readableRequestError,
  recordStatusMeta,
  releaseStatusMeta,
  resolveRecordListFilter,
  resolveWorkbenchStatus,
  statusTagClass,
  summarizeWorkbench,
  validateGradeInput,
  workbenchStatusLabel
} from '../grading'
import { QUESTION_TYPES, getQuestionTypeLabel, getQuestionTypeTagType } from '../questionTypes'

describe('阅卷工作台状态映射（以后端真实计数为准）', () => {
  it('覆盖 7 类工作台状态且不修改后端数据', () => {
    expect(WORKBENCH_STATUS_OPTIONS).toHaveLength(7)
    expect(resolveWorkbenchStatus({ submittedCount: 0 })).toBe('NO_TASK')
    expect(resolveWorkbenchStatus({ submittedCount: 2, pendingManualCount: 2, gradingCount: 0, completedCount: 0 })).toBe('PENDING')
    expect(resolveWorkbenchStatus({ submittedCount: 2, pendingManualCount: 1, gradingCount: 1, completedCount: 0 })).toBe('GRADING')
    expect(resolveWorkbenchStatus({ submittedCount: 2, pendingManualCount: 0, gradingCount: 0, completedCount: 2, readyToReleaseCount: 0, publishedCount: 0 })).toBe('GRADING_COMPLETED')
    expect(resolveWorkbenchStatus({ submittedCount: 2, pendingManualCount: 0, gradingCount: 0, completedCount: 2, readyToReleaseCount: 2, publishedCount: 0 })).toBe('READY_TO_RELEASE')
    expect(resolveWorkbenchStatus({ submittedCount: 2, pendingManualCount: 0, gradingCount: 0, completedCount: 2, readyToReleaseCount: 1, publishedCount: 1 })).toBe('PARTIALLY_PUBLISHED')
    expect(resolveWorkbenchStatus({ submittedCount: 2, pendingManualCount: 0, gradingCount: 0, completedCount: 2, publishedCount: 2 })).toBe('ALL_PUBLISHED')
    expect(workbenchStatusLabel({ submittedCount: 0 })).toBe('暂无人工阅卷任务')
  })

  it('汇总卡片计数来自真实考试记录汇总字段', () => {
    const summary = summarizeWorkbench([
      { submittedCount: 3, pendingManualCount: 2, gradingCount: 0, completedCount: 0, readyToReleaseCount: 0, publishedCount: 0 },
      { submittedCount: 4, pendingManualCount: 1, gradingCount: 1, completedCount: 2, readyToReleaseCount: 1, publishedCount: 1 }
    ])
    expect(summary).toEqual({
      pendingExamCount: 2,
      pendingStudentCount: 3,
      gradingStudentCount: 1,
      completedStudentCount: 2,
      readyToReleaseCount: 1,
      publishedCount: 1,
      submittedCount: 7
    })
  })

  it('状态与发布/记录标签映射齐全', () => {
    expect(gradingStatusMeta('AUTO_COMPLETED').label).toBe('自动阅卷完成')
    expect(gradingStatusMeta('PENDING_MANUAL').label).toBe('待阅卷')
    expect(gradingStatusMeta('GRADING').label).toBe('阅卷中')
    expect(gradingStatusMeta('COMPLETED').label).toBe('阅卷完成')
    expect(releaseStatusMeta('NOT_READY').label).toBe('未就绪')
    expect(releaseStatusMeta('READY').label).toBe('待发布')
    expect(releaseStatusMeta('PUBLISHED').label).toBe('已发布')
    expect(recordStatusMeta('SUBMITTED').label).toBe('已交卷')
    expect(recordStatusMeta('TIMEOUT_SUBMITTED').tone).toBe('orange')
    expect(statusTagClass('purple')).toBe('status-tag status-tag--purple')
    expect(statusTagClass('unknown')).toBe('status-tag status-tag--gray')
  })
})

describe('未评分与未发布空值语义', () => {
  it('答卷列表：未评分/待阅卷不显示 0 分，过程总分不显示', () => {
    const pending = {
      status: 'SUBMITTED',
      gradingStatus: 'PENDING_MANUAL',
      releaseStatus: 'NOT_READY',
      objectiveScore: 30,
      subjectiveScore: 0,
      totalScore: 30,
      manualQuestionCount: 2,
      pendingManualCount: 2
    }
    expect(displayObjectiveScore(pending)).toBe('30')
    expect(displayManualScore(pending)).toBe('—')
    expect(displayGradingTotal(pending)).toBe('—')
    expect(displayPublishedTotal(pending)).toBe('—')

    const grading = {
      status: 'SUBMITTED',
      gradingStatus: 'GRADING',
      releaseStatus: 'NOT_READY',
      objectiveScore: 30,
      subjectiveScore: 8.5,
      totalScore: 38.5,
      manualQuestionCount: 2,
      pendingManualCount: 1
    }
    expect(displayManualScore(grading)).toBe('8.5')
    expect(displayGradingTotal(grading)).toBe('—')
    expect(displayPublishedTotal(grading)).toBe('—')
  })

  it('READY 与 PUBLISHED：仅已发布在成绩列表展示最终总分；兼容旧数据无发布状态', () => {
    const ready = {
      status: 'SUBMITTED',
      gradingStatus: 'COMPLETED',
      releaseStatus: 'READY',
      objectiveScore: 30,
      subjectiveScore: 12,
      totalScore: 42,
      manualQuestionCount: 1,
      pendingManualCount: 0
    }
    expect(displayGradingTotal(ready)).toBe('42')
    expect(displayPublishedTotal(ready)).toBe('—')
    expect(displayGradesManualScore(ready)).toBe('12')

    const published = { ...ready, releaseStatus: 'PUBLISHED' }
    expect(displayPublishedTotal(published)).toBe('42')
    expect(isReadyRecord(published)).toBe(false)
    expect(isPublishedRecord(published)).toBe(true)
    expect(isSelectableForRelease(published)).toBe(false)
    expect(isSelectableForRelease(ready)).toBe(true)

    const legacy = { status: 'SUBMITTED', totalScore: 66 }
    expect(displayPublishedTotal(legacy)).toBe('66')
    expect(displayGradingTotal(legacy)).toBe('66')
  })

  it('详情页：未完成阅卷和未评人工题不显示 0 或过程总分', () => {
    const pendingDetail = {
      status: 'SUBMITTED',
      gradingStatus: 'PENDING_MANUAL',
      releaseStatus: 'NOT_READY',
      objectiveScore: 30,
      subjectiveScore: 0,
      totalScore: 30,
      manualQuestionCount: 2,
      pendingManualCount: 2
    }
    expect(displayDetailManualScore(pendingDetail)).toBe('—')
    expect(displayDetailTotalScore(pendingDetail)).toBe('—')
    expect(manualQuestionProgress(pendingDetail)).toMatchObject({ total: 2, graded: 0, pending: 2, percent: 0 })

    const partialDetail = { ...pendingDetail, gradingStatus: 'GRADING', subjectiveScore: 6, pendingManualCount: 1 }
    expect(displayDetailManualScore(partialDetail)).toBe('6')
    expect(displayDetailTotalScore(partialDetail)).toBe('—')

    const readyDetail = {
      ...pendingDetail,
      gradingStatus: 'COMPLETED',
      releaseStatus: 'READY',
      subjectiveScore: 12,
      totalScore: 42,
      pendingManualCount: 0
    }
    expect(displayDetailManualScore(readyDetail)).toBe('12')
    expect(displayDetailTotalScore(readyDetail)).toBe('42')

    const autoOnly = { status: 'SUBMITTED', gradingStatus: 'AUTO_COMPLETED', releaseStatus: 'READY', subjectiveScore: 0, totalScore: 50, manualQuestionCount: 0, pendingManualCount: 0 }
    expect(displayDetailManualScore(autoOnly)).toBe('—')
    expect(displayDetailTotalScore(autoOnly)).toBe('50')
  })
})

describe('评分输入校验（与后端约束一致）', () => {
  const question = { questionScore: 10 }

  it('校验空值、负数、超满分、三位小数与非法格式', () => {
    expect(validateGradeInput(question, '', '')).toBe('请输入得分')
    expect(validateGradeInput(question, '  ', '')).toBe('请输入得分')
    expect(validateGradeInput(question, '-1', '')).toContain('不小于 0')
    expect(validateGradeInput(question, '10.01', '')).toBe('得分不能超过本题满分 10 分')
    expect(validateGradeInput(question, '8.123', '')).toContain('最多保留两位小数')
    expect(validateGradeInput(question, 'abc', '')).toContain('最多保留两位小数')
  })

  it('合法分数与评语通过，HTML/超长评语被拦截', () => {
    expect(validateGradeInput(question, '0', '')).toBe('')
    expect(validateGradeInput(question, '10', '思路清晰')).toBe('')
    expect(validateGradeInput(question, '8.75', '  ')).toBe('')
    expect(validateGradeInput(question, '5', '好<script>alert(1)</script>')).toContain('HTML')
    expect(validateGradeInput(question, '5', '<!-- comment -->')).toContain('HTML')
    expect(validateGradeInput(question, '5', 'x'.repeat(1001))).toContain('1000')
  })
})

describe('七题型标签与作答格式化', () => {
  it('七题型名称与标签颜色映射齐全', () => {
    expect(QUESTION_TYPES.map((item) => item.label)).toEqual(['单选题', '多选题', '判断题', '填空题', '简答题', '多媒体题', '编程题'])
    expect(getQuestionTypeLabel('SHORT')).toBe('简答题')
    expect(getQuestionTypeLabel('MEDIA')).toBe('多媒体题')
    expect(getQuestionTypeLabel('CODE')).toBe('编程题')
    expect(getQuestionTypeTagType('SINGLE')).toBe('primary')
    expect(getQuestionTypeTagType('FILL')).toBe('info')
    expect(getQuestionTypeTagType('CODE')).toBe('danger')
    expect(isManualQuestionType('SHORT')).toBe(true)
    expect(isManualQuestionType('MEDIA')).toBe(true)
    expect(isManualQuestionType('CODE')).toBe(true)
    expect(isManualQuestionType('FILL')).toBe(false)
  })

  it('格式化七题型学生答案与 FILL answerJson', () => {
    expect(formatStudentAnswer({ type: 'JUDGE', studentAnswer: 'T' })).toBe('正确（T）')
    expect(formatStudentAnswer({ type: 'MULTIPLE', studentAnswer: 'A,C' })).toBe('A、C')
    expect(formatStudentAnswer({ type: 'FILL', answerJson: { blanks: [{ no: 1, value: 'reactive' }, { no: 2, value: '' }] } })).toBe('第1空：reactive；第2空：（未填）')
    expect(fillBlanks({ answerJson: JSON.stringify({ blanks: [{ no: 1, value: 'x' }] }) })).toEqual([{ no: 1, value: 'x' }])
    expect(formatStudentAnswer({ type: 'CODE', answerText: 'print(1)' })).toBe('print(1)')
    expect(formatStudentAnswer({ type: 'CODE', answerText: '  ' })).toBe('未提交代码')
    expect(formatStudentAnswer({ type: 'SHORT' })).toBe('未作答')
  })

  it('解析 answerConfig/answerJson：rubric、参考答案、媒体说明、代码语言', () => {
    const config = {
      instruction: '上传演示视频',
      rubric: '表达清晰',
      referenceAnswer: '参考要点',
      languages: ['JAVA', 'PYTHON']
    }
    const question = {
      type: 'CODE',
      answerConfig: JSON.stringify(config),
      answerJson: { language: 'python' }
    }
    expect(parseAnswerConfig(question)).toEqual(config)
    expect(parseAnswerConfig({ answerConfig: '{bad json' })).toEqual({})
    expect(questionRubric(question)).toBe('表达清晰')
    expect(questionReferenceAnswer(question)).toBe('参考要点')
    expect(mediaInstruction(question)).toBe('上传演示视频')
    expect(codeLanguageText(question)).toBe('Python（PYTHON）')
    expect(codeLanguagesText(question)).toBe('Java、Python')
    expect(codeLanguageText({ answerJson: {} })).toBe('未选择 / 未配置')
  })
})

describe('逐题状态、筛选与格式化工具', () => {
  it('人工题与自动题显示状态', () => {
    expect(questionGradingState({ type: 'SHORT', gradingStatus: 'GRADED_MANUAL' }).label).toBe('已评分')
    expect(questionGradingState({ type: 'MEDIA', gradingStatus: 'PENDING_MANUAL' }).label).toBe('待阅卷')
    expect(questionGradingState({ type: 'SINGLE', score: 5 }).label).toBe('自动评分')
  })

  it('路由/列表筛选映射到真实查询参数', () => {
    expect(resolveRecordListFilter('PENDING_MANUAL')).toEqual({ gradingStatus: 'PENDING_MANUAL' })
    expect(resolveRecordListFilter('READY')).toEqual({ releaseStatus: 'READY' })
    expect(resolveRecordListFilter('PUBLISHED')).toEqual({ releaseStatus: 'PUBLISHED' })
    expect(resolveRecordListFilter('')).toEqual({})
    expect(filterValueFromRouteQuery({ gradingStatus: 'GRADING' })).toBe('GRADING')
    expect(filterValueFromRouteQuery({ releaseStatus: 'READY' })).toBe('READY')
    expect(filterValueFromRouteQuery({})).toBe('')
  })

  it('分数、日期、文件大小与错误文案格式化', () => {
    expect(formatScore(null)).toBe('—')
    expect(formatScore(12.5)).toBe('12.5')
    expect(formatScore(12.345)).toBe('12.35')
    expect(formatDateTimeText('2026-12-17T01:02:03')).toBe('2026-12-17 01:02:03')
    expect(formatDateTimeText(null)).toBe('—')
    expect(formatFileSize(512)).toBe('512 B')
    expect(formatFileSize(2048)).toBe('2.0 KB')
    expect(formatFileSize(2 * 1024 * 1024)).toBe('2.00 MB')
    expect(readableRequestError(new Error('后端返回：403 无权访问'), 'fallback')).toBe('后端返回：403 无权访问')
    expect(readableRequestError(new Error('Network Error'), 'fallback')).toBe('fallback')
    expect(readableRequestError({}, 'fallback')).toBe('fallback')
  })
})
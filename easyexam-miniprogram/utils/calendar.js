const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

function pad(value) {
  return value < 10 ? '0' + value : String(value)
}

function parseDateTime(value) {
  if (!value) {
    return null
  }
  const match = String(value).match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?)?/)
  if (!match) {
    return null
  }
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(
    year,
    month - 1,
    day,
    Number(match[4] || 0),
    Number(match[5] || 0),
    Number(match[6] || 0)
  )
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null
  }
  return date
}

function dateKey(date) {
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate())
}

function monthPrefix(year, month) {
  return year + '-' + pad(month)
}

function monthLabel(year, month) {
  return year + '年' + month + '月'
}

function formatDateLabel(key) {
  const parts = String(key || '').split('-')
  if (parts.length !== 3) {
    return ''
  }
  const date = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]))
  if (isNaN(date.getTime())) {
    return ''
  }
  return parts[0] + '年' + Number(parts[1]) + '月' + Number(parts[2]) + '日 ' + WEEKDAYS[date.getDay()]
}

/**
 * 按考试实际开始/结束日期生成日期 -> 考试 ID 列表的映射。
 * 时间范围覆盖开始日期至结束日期（含首尾），每场考试最多展开 366 天。
 */
function buildMarkedMap(exams) {
  const map = {}
  ;(exams || []).forEach((exam) => {
    if (!exam || exam.examId === undefined || exam.examId === null) {
      return
    }
    const start = parseDateTime(exam.startTime)
    if (!start) {
      return
    }
    const parsedEnd = parseDateTime(exam.endTime)
    const end = parsedEnd && parsedEnd >= start ? parsedEnd : start
    const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate())
    const last = new Date(end.getFullYear(), end.getMonth(), end.getDate())
    let guard = 0
    while (cursor <= last && guard < 366) {
      const key = dateKey(cursor)
      if (!map[key]) {
        map[key] = []
      }
      map[key].push(exam.examId)
      cursor.setDate(cursor.getDate() + 1)
      guard += 1
    }
  })
  return map
}

function firstMarkedDateInMonth(markedMap, year, month) {
  const prefix = monthPrefix(year, month) + '-'
  return Object.keys(markedMap || {})
    .filter((key) => key.indexOf(prefix) === 0)
    .sort()[0] || ''
}

function buildMonthCells(year, month, markedMap, selectedKey, todayKey) {
  const firstDay = new Date(year, month - 1, 1)
  const offset = firstDay.getDay()
  const daysInMonth = new Date(year, month, 0).getDate()
  const total = Math.ceil((offset + daysInMonth) / 7) * 7
  const cells = []
  for (let i = 0; i < total; i += 1) {
    const day = i - offset + 1
    if (day < 1 || day > daysInMonth) {
      cells.push({ key: 'blank-' + i, empty: true, hasExam: false, examCount: 0, selected: false, isToday: false })
      continue
    }
    const key = year + '-' + pad(month) + '-' + pad(day)
    const ids = (markedMap && markedMap[key]) || []
    cells.push({
      key,
      empty: false,
      day,
      hasExam: ids.length > 0,
      examCount: ids.length,
      selected: key === selectedKey,
      isToday: key === todayKey
    })
  }
  return cells
}

function shiftMonth(year, month, delta) {
  const total = year * 12 + (month - 1) + delta
  return {
    year: Math.floor(total / 12),
    month: ((total % 12) + 12) % 12 + 1
  }
}

function pickDefaultMonth(exams, now) {
  const today = now || new Date()
  const current = { year: today.getFullYear(), month: today.getMonth() + 1 }
  const map = buildMarkedMap(exams)
  const currentPrefix = monthPrefix(current.year, current.month) + '-'
  const keys = Object.keys(map)
  if (!keys.length || keys.some((key) => key.indexOf(currentPrefix) === 0)) {
    return current
  }
  const todayDate = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  let chosenDate = null
  let chosenDiff = null
  keys.forEach((key) => {
    const date = parseDateTime(key + 'T00:00:00')
    if (!date) {
      return
    }
    const diff = Math.abs(date.getTime() - todayDate.getTime())
    if (chosenDate === null || diff < chosenDiff) {
      chosenDate = date
      chosenDiff = diff
    }
  })
  if (!chosenDate) {
    return current
  }
  return { year: chosenDate.getFullYear(), month: chosenDate.getMonth() + 1 }
}

module.exports = {
  pad,
  parseDateTime,
  dateKey,
  monthPrefix,
  monthLabel,
  formatDateLabel,
  buildMarkedMap,
  firstMarkedDateInMonth,
  buildMonthCells,
  shiftMonth,
  pickDefaultMonth
}
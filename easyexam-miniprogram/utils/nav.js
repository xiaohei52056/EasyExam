function releaseLater(page, key) {
  if (!page) {
    return
  }
  if (!page._navLocks) {
    page._navLocks = {}
  }
  setTimeout(() => {
    if (page._navLocks) {
      page._navLocks[key] = false
    }
  }, 300)
}

function runNavigation(page, key, action) {
  if (!page) {
    return false
  }
  if (!page._navLocks) {
    page._navLocks = {}
  }
  if (page._navLocks[key]) {
    return false
  }
  page._navLocks[key] = true
  let released = false
  const release = () => {
    if (released) {
      return
    }
    released = true
    releaseLater(page, key)
  }
  try {
    action({ complete: release, fail: release })
  } catch (error) {
    release()
    throw error
  }
  return true
}

function navigateTo(page, key, url) {
  return runNavigation(page, key, (callbacks) => {
    wx.navigateTo(Object.assign({ url }, callbacks))
  })
}

function redirectTo(page, key, url) {
  return runNavigation(page, key, (callbacks) => {
    wx.redirectTo(Object.assign({ url }, callbacks))
  })
}

function switchTab(page, key, url) {
  return runNavigation(page, key, (callbacks) => {
    wx.switchTab(Object.assign({ url }, callbacks))
  })
}

module.exports = {
  runNavigation,
  navigateTo,
  redirectTo,
  switchTab
}
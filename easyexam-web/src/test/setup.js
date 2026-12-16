class ResizeObserverMock {
  observe() {}

  unobserve() {}

  disconnect() {}
}

globalThis.ResizeObserver = ResizeObserverMock
window.ResizeObserver = ResizeObserverMock

if (!window.matchMedia) {
  window.matchMedia = (query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {
      return false
    }
  })
}

if (!Element.prototype.scrollTo) {
  Element.prototype.scrollTo = () => {}
}

if (!window.scrollTo) {
  window.scrollTo = () => {}
}
import '@testing-library/jest-dom/vitest';

// jsdom doesn't implement these; framer-motion (useReducedMotion, useScroll)
// and a few components touch them. Minimal no-op polyfills so route-mount
// smoke tests can exercise the real App without crashing on missing browser APIs.
if (!window.matchMedia) {
  window.matchMedia = (query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() { return false; },
  });
}

if (!window.ResizeObserver) {
  window.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

if (!window.IntersectionObserver) {
  window.IntersectionObserver = class IntersectionObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

window.scrollTo = () => {};

if (!window.speechSynthesis) {
  window.speechSynthesis = { speak() {}, cancel() {}, getVoices: () => [] };
}

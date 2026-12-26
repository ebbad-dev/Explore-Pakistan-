import '@testing-library/jest-dom/vitest';
import { configure } from '@testing-library/react';

// findBy* /waitFor default to 1 s.
configure({ asyncUtilTimeout: 4000 });

// jsdom doesn't implement these; framer-motion and a few components touch them.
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

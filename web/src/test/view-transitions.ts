import { vi } from 'vitest';

interface Timing {
  // How long the browser takes to capture the old page before it lets the page change.
  captureMs?: number;
  // How long the animation runs after that.
  animationMs?: number;
  // Called as a transition starts, with the old page still there; what it returns is called once
  // the page has changed.
  onStart?: () => () => void;
}

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// jsdom has neither View Transitions nor layout. This stands in for the browser: the page changes
// after the call has returned, and the animation ends later still. Remove it after each test.
export function stubViewTransitions({ captureMs = 0, animationMs = 0, onStart }: Timing = {}) {
  // The browser API takes either the DOM update itself or an object holding it.
  const startViewTransition = vi.fn((argument: (() => unknown) | { update: () => unknown }) => {
    const update = typeof argument === 'function' ? argument : argument.update;
    const changed = onStart?.();
    // A browser captures the old page first, so the tasks React has queued run before the page
    // changes. The second timer guarantees that order; with one, it varies from run to run, and so
    // does whether React leaves the effects until the animation is over.
    const done = delay(captureMs)
      .then(() => delay(1))
      .then(update)
      .then(() => {
        changed?.();
      });
    return {
      ready: done,
      finished: done.then(() => delay(animationMs)),
      updateCallbackDone: done,
      skipTransition: () => undefined,
    };
  });
  Object.defineProperties(document, {
    startViewTransition: { configurable: true, value: startViewTransition },
    fonts: { configurable: true, value: { status: 'loaded', ready: Promise.resolve() } },
  });
  Object.defineProperties(document.documentElement, {
    getAnimations: { configurable: true, value: () => [] },
    animate: { configurable: true, value: () => ({}) },
  });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 100, 100));
  return startViewTransition;
}

export function removeViewTransitions(): void {
  Reflect.deleteProperty(document, 'startViewTransition');
  Reflect.deleteProperty(document, 'fonts');
  Reflect.deleteProperty(document.documentElement, 'getAnimations');
  Reflect.deleteProperty(document.documentElement, 'animate');
}

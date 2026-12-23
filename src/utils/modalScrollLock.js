const MODAL_SELECTOR = '.scrim-center, .scrim-backdrop, [aria-modal="true"], .loading-scene-veil:not(.is-exiting)';
const SCROLLABLE_OVERFLOW = new Set(['auto', 'scroll', 'overlay']);

/**
 * Walks up from event target within an active modal overlay to find a scrollable element.
 */
function findScrollableContainer(startNode) {
  let el = startNode instanceof Element ? startNode : null;
  while (el && el !== document.body && el !== document.documentElement) {
    const style = window.getComputedStyle(el);
    if (SCROLLABLE_OVERFLOW.has(style.overflowY) && el.scrollHeight > el.clientHeight + 1) {
      return el;
    }
    if (el.matches?.(MODAL_SELECTOR)) {
      return null;
    }
    el = el.parentElement;
  }
  return null;
}

function isScrollableRangeInput(target) {
  return target instanceof HTMLInputElement && target.type === 'range';
}

/**
 * Installs a centralized scroll lock that freezes the background document whenever any
 * modal/drawer overlay is present while preserving vertical scrolling inside the popup itself.
 */
export function installModalScrollLock() {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  let isLocked = false;
  let lastTouchY = 0;

  const updateLockState = () => {
    const hasModal = Boolean(document.querySelector(MODAL_SELECTOR));
    if (hasModal === isLocked) return;
    isLocked = hasModal;
    document.documentElement.classList.toggle('modal-scroll-locked', hasModal);
    document.body.classList.toggle('modal-scroll-locked', hasModal);
  };

  const onTouchStart = (e) => {
    if (e.touches && e.touches.length === 1) {
      lastTouchY = e.touches[0].clientY;
    }
  };

  const onTouchMove = (e) => {
    if (!isLocked) return;
    if (e.touches && e.touches.length > 1) return;
    if (isScrollableRangeInput(e.target)) return;

    const container = findScrollableContainer(e.target);
    if (!container) {
      e.preventDefault();
      return;
    }

    const currentY = e.touches?.[0]?.clientY ?? lastTouchY;
    const deltaY = lastTouchY - currentY;
    lastTouchY = currentY;

    const atTop = container.scrollTop <= 0;
    const atBottom = container.scrollTop + container.clientHeight >= container.scrollHeight - 1;
    if ((deltaY < 0 && atTop) || (deltaY > 0 && atBottom)) {
      e.preventDefault();
    }
  };

  const onWheel = (e) => {
    if (!isLocked) return;
    const deltaY = e.deltaY || 0;
    if (Math.abs(deltaY) < 0.5 && Math.abs(e.deltaX || 0) >= 0.5) {
      return;
    }

    const container = findScrollableContainer(e.target);
    if (!container) {
      e.preventDefault();
      return;
    }

    const atTop = container.scrollTop <= 0;
    const atBottom = container.scrollTop + container.clientHeight >= container.scrollHeight - 1;
    if ((deltaY < 0 && atTop) || (deltaY > 0 && atBottom)) {
      e.preventDefault();
    }
  };

  updateLockState();

  const observer = new MutationObserver((mutations) => {
    const onlyBodyAttrs = mutations.every(
      (m) => m.type === 'attributes' && (m.target === document.body || m.target === document.documentElement)
    );
    if (!onlyBodyAttrs) {
      updateLockState();
    }
  });
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class', 'aria-modal'],
  });

  document.addEventListener('touchstart', onTouchStart, { passive: true, capture: true });
  document.addEventListener('touchmove', onTouchMove, { passive: false, capture: true });
  document.addEventListener('wheel', onWheel, { passive: false, capture: true });

  return () => {
    observer.disconnect();
    document.removeEventListener('touchstart', onTouchStart, { capture: true });
    document.removeEventListener('touchmove', onTouchMove, { capture: true });
    document.removeEventListener('wheel', onWheel, { capture: true });
    document.documentElement.classList.remove('modal-scroll-locked');
    document.body.classList.remove('modal-scroll-locked');
  };
}

import { useLayoutEffect, useRef } from 'react';
import type { MouseEvent, PointerEvent, RefObject } from 'react';

const excluded = 'input, select, textarea, [contenteditable], [role="slider"], dialog, .sliding-selector, .amap-view, .sample-timeline, .energy-plot, .model-orbit, [data-no-tab-swipe]';
const modalOpen = () => !!document.querySelector('dialog[open]');

function swipeDirection(dx: number, dy: number) {
  return Math.abs(dx) >= 48 && Math.abs(dx) >= Math.abs(dy) * 1.5 ? (dx < 0 ? 1 : -1) : undefined;
}

export function useTabSwipe(view: RefObject<HTMLDivElement>, route: string, enabled: boolean, select: (direction: -1 | 1) => void) {
  const start = useRef<{ id: number; x: number; y: number; route: string } | null>(null);
  const suppress = useRef(false);
  const onSelect = useRef(select);
  useLayoutEffect(() => { onSelect.current = select; }, [select]);
  useLayoutEffect(() => {
    if (!enabled || !view.current) return;
    const viewport = view.current;
    let tracking: { id: number; x: number; y: number; horizontal: boolean } | undefined;

    function begin(event: TouchEvent) {
      tracking = undefined;
      suppress.current = false;
      if (event.touches.length !== 1 || !(event.target instanceof Element) || event.target.closest(excluded) || modalOpen()) return;
      const point = event.changedTouches[0];
      const { left, right } = viewport.getBoundingClientRect();
      if (point.clientX - left < 24 || right - point.clientX < 24) return;
      tracking = { id: point.identifier, x: point.clientX, y: point.clientY, horizontal: false };
    }

    function move(event: TouchEvent) {
      if (!tracking) return;
      if (event.touches.length !== 1 || modalOpen()) { tracking = undefined; return; }
      const point = event.touches[0];
      if (point.identifier !== tracking.id) return;
      const dx = Math.abs(point.clientX - tracking.x), dy = Math.abs(point.clientY - tracking.y);
      if (!tracking.horizontal) {
        if (dy > 12 && dy >= dx) { tracking = undefined; return; }
        if (dx < 12 || dx < dy * 1.5) return;
        tracking.horizontal = true;
      }
      // Claim only a horizontal drag, leaving scrolling, pinch zoom and taps to the WebView.
      if (event.cancelable) event.preventDefault();
    }

    function end(event: TouchEvent) {
      const gesture = tracking;
      tracking = undefined;
      if (!gesture?.horizontal || modalOpen()) return;
      const point = Array.from(event.changedTouches).find(touch => touch.identifier === gesture.id);
      if (!point) return;
      suppress.current = true;
      const direction = swipeDirection(point.clientX - gesture.x, point.clientY - gesture.y);
      if (direction !== undefined) onSelect.current(direction);
    }

    const cancel = () => { tracking = undefined; };
    viewport.addEventListener('touchstart', begin, { passive: true });
    viewport.addEventListener('touchmove', move, { passive: false });
    viewport.addEventListener('touchend', end, { passive: true });
    viewport.addEventListener('touchcancel', cancel, { passive: true });
    return () => {
      viewport.removeEventListener('touchstart', begin);
      viewport.removeEventListener('touchmove', move);
      viewport.removeEventListener('touchend', end);
      viewport.removeEventListener('touchcancel', cancel);
    };
  }, [view, route, enabled]);

  return {
    onPointerDown(event: PointerEvent<HTMLDivElement>) {
      if (event.pointerType === 'touch') return;
      suppress.current = false;
      start.current = null;
      if (!enabled || !event.isPrimary || event.button !== 0 || !(event.target instanceof Element)
        || !event.target.closest('.records-page') || event.target.closest(excluded)
        || event.target.closest('button:not(.record-fold-toggle)') || modalOpen()) return;
      start.current = { id: event.pointerId, x: event.clientX, y: event.clientY, route };
    },
    onPointerMove(event: PointerEvent<HTMLDivElement>) {
      const p = start.current;
      if (!p || event.pointerId !== p.id) return;
      const dy = Math.abs(event.clientY - p.y);
      if (dy > 12 && dy > Math.abs(event.clientX - p.x)) start.current = null;
    },
    onPointerCancel() { start.current = null; },
    onPointerUp(event: PointerEvent<HTMLDivElement>) {
      const p = start.current;
      start.current = null;
      if (!enabled || !p || event.pointerId !== p.id || p.route !== route || modalOpen()) return;
      const direction = swipeDirection(event.clientX - p.x, event.clientY - p.y);
      if (direction === undefined) return;
      suppress.current = true;
      select(direction);
    },
    onClickCapture(event: MouseEvent<HTMLDivElement>) {
      if (suppress.current && event.detail) { event.preventDefault(); event.stopPropagation(); }
      suppress.current = false;
    },
  };
}

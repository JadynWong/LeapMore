import { useRef } from 'react';
import type { MouseEvent, PointerEvent } from 'react';

const excluded = 'button:not(.record-fold-toggle), input, select, textarea, [contenteditable], [role="slider"], dialog, .sliding-selector, .amap-view, .sample-timeline, .energy-plot, .model-orbit, [data-no-tab-swipe]';

export function useTabSwipe(route: string, enabled: boolean, select: (direction: -1 | 1) => void) {
  const start = useRef<{ id: number; x: number; y: number; route: string } | null>(null);
  const suppress = useRef(false);
  return {
    onPointerDown(event: PointerEvent<HTMLDivElement>) {
      suppress.current = false;
      start.current = null;
      if (!enabled || !event.isPrimary || event.button !== 0 || !(event.target instanceof Element)
        || event.target.closest(excluded) || document.querySelector('dialog[open]')) return;
      if (event.pointerType === 'touch') {
        const { left, right } = event.currentTarget.getBoundingClientRect();
        if (event.clientX - left < 24 || right - event.clientX < 24) return;
      } else if (!event.target.closest('.records-page')) return;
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
      if (!enabled || !p || event.pointerId !== p.id || p.route !== route || document.querySelector('dialog[open]')) return;
      const dx = event.clientX - p.x;
      if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(event.clientY - p.y) * 1.5) return;
      suppress.current = true;
      select(dx < 0 ? 1 : -1);
    },
    onClickCapture(event: MouseEvent<HTMLDivElement>) {
      if (suppress.current && event.detail) { event.preventDefault(); event.stopPropagation(); }
      suppress.current = false;
    },
  };
}

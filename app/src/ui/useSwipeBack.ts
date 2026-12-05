import { useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';

const excluded = 'a, button, input, select, textarea, label, dialog, [role="button"], [role="slider"], [contenteditable], [data-no-swipe-back], .amap-view, .sample-timeline, .energy-plot, .model-orbit, .appearance-controls, .trip-metrics-handle';
const modalOpen = () => !!document.querySelector('dialog[open]');

export function visibleBackLink(root: ParentNode = document) {
  if (document.hidden || modalOpen()) return;
  const links = Array.from(root.querySelectorAll<HTMLAnchorElement>('a[data-page-back]')).filter(link =>
    !link.closest('[hidden], [inert], [aria-hidden="true"]') && link.getClientRects().length > 0
    && getComputedStyle(link).visibility === 'visible');
  return links.length === 1 ? links[0] : undefined;
}

type Snapshot = { page: HTMLElement; scrollTop: number; from: string; to: string; scope: string };
type Drag = { id: number; x: number; y: number; dx: number; width: number; active: boolean; link: HTMLAnchorElement; href: string };

export function useSwipeBack(screen: RefObject<HTMLDivElement>, view: RefObject<HTMLDivElement>, route: string, scope: string, enabled: boolean) {
  const snapshot = useRef<Snapshot>();
  useLayoutEffect(() => {
    if (!screen.current || !view.current) return;
    const root = screen.current, front = view.current;
    if (snapshot.current?.to !== '#' + route || snapshot.current.scope !== scope) snapshot.current = undefined;
    let drag: Drag | undefined;
    let settling = false;
    let preview: HTMLElement | undefined;
    let animation: Animation | undefined;
    let resetTimer: number | undefined;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');

    function reset() {
      drag = undefined;
      settling = false;
      animation?.cancel();
      animation = undefined;
      window.clearTimeout(resetTimer);
      if (preview) {
        preview.remove();
        preview = undefined;
        front.style.removeProperty('transform');
        root.classList.remove('swipe-back-previewing');
      }
    }

    function capture(event: MouseEvent) {
      if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !(event.target instanceof Element) || modalOpen()) return;
      const link = event.target.closest<HTMLAnchorElement>('a[href^="#/"]');
      if (!link || link.target || link.hasAttribute('download') || link.hasAttribute('data-page-back')) return;
      const href = link.hash;
      if (href === '#' + route || reduced.matches) return;
      // A DOM snapshot avoids mounting a second copy of a data-driven route.
      const page = root.cloneNode(true) as HTMLElement;
      page.querySelectorAll('dialog, iframe, video, .app-toast, .swipe-back-snapshot, .vehicle-surfaces[hidden], .energy-screen[hidden]').forEach(node => node.remove());
      page.inert = true;
      page.setAttribute('aria-hidden', 'true');
      page.classList.add('swipe-back-snapshot');
      snapshot.current = { page, scrollTop: front.scrollTop, from: '#' + route, to: href, scope };
    }

    function start(event: TouchEvent) {
      if (event.touches.length !== 1) { reset(); return; }
      if (settling) return;
      if (!(event.target instanceof Element) || event.target.closest(excluded)) return;
      const point = event.touches[0];
      const bounds = front.getBoundingClientRect();
      // Leave the system/legacy edge recognizers room to work independently.
      if (point.clientX - bounds.left < 32 || bounds.right - point.clientX < 32) return;
      const link = visibleBackLink(root);
      const href = link?.getAttribute('href');
      if (link && href) drag = { id: point.identifier, x: point.clientX, y: point.clientY, dx: 0, width: bounds.width, active: false, link, href };
    }

    function canReturn(gesture: Drag) {
      return visibleBackLink(root) === gesture.link && gesture.link.getAttribute('href') === gesture.href;
    }

    function move(event: TouchEvent) {
      if (!drag) return;
      if (event.touches.length !== 1 || modalOpen()) { reset(); return; }
      const point = event.touches[0];
      if (point.identifier !== drag.id) return;
      const dx = point.clientX - drag.x, dy = Math.abs(point.clientY - drag.y);
      if (!drag.active) {
        if (Math.max(Math.abs(dx), dy) < 12) return;
        if (dx < dy * 1.5 || dx < 12 || !event.cancelable || !canReturn(drag)) { reset(); return; }
        drag.active = true;
        const saved = snapshot.current;
        if (!reduced.matches && saved?.from === drag.href) {
          preview = saved.page;
          root.append(preview);
          preview.querySelector<HTMLElement>('.app-view')?.scrollTo(0, saved.scrollTop);
          root.classList.add('swipe-back-previewing');
        }
      }
      if (event.cancelable) event.preventDefault();
      drag.dx = Math.max(0, Math.min(dx, drag.width));
      if (preview) front.style.transform = `translateX(${drag.dx}px)`;
    }

    function finish(event: TouchEvent) {
      if (!drag) return;
      const ended = drag;
      drag = undefined;
      const point = Array.from(event.changedTouches).find(touch => touch.identifier === ended.id);
      const dx = point ? point.clientX - ended.x : 0;
      const commit = event.type === 'touchend' && !!point && ended.active && canReturn(ended)
        && dx >= Math.min(112, ended.width * .28) && dx >= Math.abs(point.clientY - ended.y) * 1.5;
      if (!preview) { if (commit) ended.link.click(); return; }
      settling = true;
      animation = front.animate([
        { transform: `translateX(${ended.dx}px)` },
        { transform: `translateX(${commit ? ended.width : 0}px)` },
      ], { duration: 160, easing: 'cubic-bezier(.23, 1, .32, 1)', fill: 'forwards' });
      animation.onfinish = () => {
        if (!commit || !canReturn(ended)) { reset(); return; }
        resetTimer = window.setTimeout(reset, 500);
        ended.link.click();
      };
    }

    const onVisibilityChange = () => { if (document.hidden) reset(); };
    root.addEventListener('click', capture, true);
    const observer = enabled ? new MutationObserver(() => { if ((drag || settling) && modalOpen()) reset(); }) : undefined;
    observer?.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] });
    if (enabled) {
      front.addEventListener('touchstart', start, { passive: true });
      front.addEventListener('touchmove', move, { passive: false });
      front.addEventListener('touchend', finish, { passive: true });
      front.addEventListener('touchcancel', finish, { passive: true });
    }
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('resize', reset);
    return () => {
      reset();
      observer?.disconnect();
      root.removeEventListener('click', capture, true);
      front.removeEventListener('touchstart', start);
      front.removeEventListener('touchmove', move);
      front.removeEventListener('touchend', finish);
      front.removeEventListener('touchcancel', finish);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('resize', reset);
    };
  }, [screen, view, route, scope, enabled]);
}

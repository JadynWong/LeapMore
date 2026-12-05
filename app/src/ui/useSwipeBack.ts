import { useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';

const excluded = 'a, button, input, select, textarea, label, [role="button"], [contenteditable], [data-no-swipe-back], .amap-view, .sample-timeline, .energy-plot, .model-orbit';

export function supportsSwipeBack(path: string) {
  return path === '/mine/appearance' || /^\/charges\/[^/]+$/.test(path);
}

export function visibleBackLink(root: ParentNode = document) {
  if (document.hidden || document.querySelector('dialog[open]')) return;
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
      if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !(event.target instanceof Element)) return;
      const link = event.target.closest<HTMLAnchorElement>('a[href^="#/"]');
      if (!link || link.target || link.hasAttribute('download')) return;
      const href = link.hash;
      const isSource = route === '/mine' && href === '#/mine/appearance'
        || route === '/records?tab=charges' && /^#\/charges\/[^/]+$/.test(href);
      if (!isSource || reduced.matches) return;
      // A DOM snapshot avoids mounting a second copy of a data-driven route.
      const page = root.cloneNode(true) as HTMLElement;
      page.querySelectorAll('dialog, iframe, video, .app-toast, .swipe-back-snapshot, .vehicle-surfaces[hidden], .energy-screen[hidden]').forEach(node => node.remove());
      page.inert = true;
      page.setAttribute('aria-hidden', 'true');
      page.classList.add('swipe-back-snapshot');
      snapshot.current = { page, scrollTop: front.scrollTop, from: '#' + route, to: href, scope };
    }

    function start(event: PointerEvent) {
      if (!enabled || settling || event.pointerType !== 'touch') return;
      if (!event.isPrimary) { reset(); return; }
      if (!(event.target instanceof Element) || event.target.closest(excluded)) return;
      const bounds = front.getBoundingClientRect();
      // Leave the system/legacy edge recognizers room to work independently.
      if (event.clientX - bounds.left < 32 || bounds.right - event.clientX < 32) return;
      const link = visibleBackLink(root);
      const href = link?.getAttribute('href');
      if (link && href) drag = { id: event.pointerId, x: event.clientX, y: event.clientY, dx: 0, width: bounds.width, active: false, link, href };
    }

    function canReturn(gesture: Drag) {
      return visibleBackLink(root) === gesture.link && gesture.link.getAttribute('href') === gesture.href;
    }

    function move(event: PointerEvent) {
      if (!drag || event.pointerId !== drag.id) return;
      const dx = event.clientX - drag.x, dy = Math.abs(event.clientY - drag.y);
      if (!drag.active) {
        if (Math.max(Math.abs(dx), dy) < 12) return;
        if (dx < dy * 1.5 || dx < 12 || !canReturn(drag)) { reset(); return; }
        drag.active = true;
        front.setPointerCapture(event.pointerId);
        const saved = snapshot.current;
        if (!reduced.matches && saved?.from === drag.href) {
          preview = saved.page;
          root.append(preview);
          preview.querySelector<HTMLElement>('.app-view')?.scrollTo(0, saved.scrollTop);
          root.classList.add('swipe-back-previewing');
        }
      }
      drag.dx = Math.max(0, Math.min(dx, drag.width));
      if (preview) front.style.transform = `translateX(${drag.dx}px)`;
    }

    function finish(event: PointerEvent) {
      if (!drag || event.pointerId !== drag.id) return;
      if (event.type === 'lostpointercapture' && event.target !== front) return;
      const ended = drag;
      drag = undefined;
      const commit = event.type === 'pointerup' && ended.active && canReturn(ended)
        && ended.dx >= Math.min(112, ended.width * .28);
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
    front.addEventListener('pointerdown', start);
    front.addEventListener('pointermove', move);
    front.addEventListener('pointerup', finish);
    front.addEventListener('pointercancel', finish);
    front.addEventListener('lostpointercapture', finish);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('resize', reset);
    return () => {
      reset();
      root.removeEventListener('click', capture, true);
      front.removeEventListener('pointerdown', start);
      front.removeEventListener('pointermove', move);
      front.removeEventListener('pointerup', finish);
      front.removeEventListener('pointercancel', finish);
      front.removeEventListener('lostpointercapture', finish);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('resize', reset);
    };
  }, [screen, view, route, scope, enabled]);
}

import { Capacitor } from '@capacitor/core';

export function installGestureDiagnostics() {
  if (Capacitor.getPlatform() !== 'ios') return;
  const badge = document.createElement('pre');
  badge.dataset.gestureDiagnostics = 'D1';
  badge.setAttribute('aria-hidden', 'true');
  badge.style.cssText = 'position:fixed;top:max(6px,env(safe-area-inset-top));left:50%;transform:translateX(-50%);z-index:2147483647;pointer-events:none;margin:0;padding:4px 6px;border-radius:4px;background:#111e;color:#fff;font:10px/1.3 monospace;white-space:pre';
  const lines = new Map<string, string>();
  const origins = new Map<string, { x: number; y: number }>();
  let frame = 0;
  let timer = 0;
  let motion = '-';

  function render() {
    const dialog = Array.from(document.querySelectorAll('dialog[open]')).at(-1);
    const parent = dialog ?? document.body;
    if (badge.parentElement !== parent) parent.append(badge);
    const layer = dialog?.querySelector<HTMLElement>('.sheet') ?? document.querySelector<HTMLElement>('.app-screen > .app-view');
    const computed = layer && getComputedStyle(layer);
    const inline = layer?.style.getPropertyValue('translate') || '-';
    const translated = computed?.getPropertyValue('translate') || '-';
    if (inline !== '-' || translated !== 'none' && translated !== '-') motion = `${inline} / ${translated}`;
    badge.textContent = [
      `Gesture D1 ${__LEAPMORE_COMMIT__ || 'local'} | translate:${CSS.supports('translate', '1px') ? 'yes' : 'no'} | reduce:${matchMedia('(prefers-reduced-motion: reduce)').matches ? 'on' : 'off'}`,
      `${dialog ? 'Sheet' : 'Page'} ${dialog?.querySelector('.sheet-swipe-handle') ? 'handle=yes' : ''} | last shift: ${motion}`,
      ...lines.values(),
    ].join('\n');
  }

  function track(event: TouchEvent | PointerEvent) {
    const isTouch = 'changedTouches' in event;
    const key = isTouch ? 'T' : 'P';
    const point = isTouch ? event.changedTouches[0] : event;
    if (!point) return;
    if (event.type === 'touchstart' || event.type === 'pointerdown') {
      if (!origins.size) { motion = '-'; lines.clear(); }
      origins.set(key, { x: point.clientX, y: point.clientY });
      const element = event.target instanceof Element ? event.target : null;
      const region = element?.closest('.sheet-swipe-handle') ? 'handle' : element?.closest('.sheet') ? 'sheet-body'
        : element?.closest('.app-view') ? 'page-content' : 'outside';
      lines.set(key + 'start', `${key} start: ${region}`);
    }
    const origin = origins.get(key);
    if (!origin) return;
    const phase = event.type.replace(/^(touch|pointer)/, '');
    if (phase === 'move') lines.set(key + 'move', `${key} move: ${Math.round(point.clientX - origin.x)},${Math.round(point.clientY - origin.y)} ${event.cancelable ? 'C' : 'NC'}`);
    if (phase === 'up' || phase === 'end' || phase === 'cancel') {
      origins.delete(key);
      lines.set(key + 'end', `${key} ${phase}: ${Math.round(point.clientX - origin.x)},${Math.round(point.clientY - origin.y)}`);
      window.clearTimeout(timer);
      timer = window.setTimeout(render, 250);
    }
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; render(); });
  }

  for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const) document.addEventListener(type, track, { capture: true, passive: true });
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const) document.addEventListener(type, track, { capture: true, passive: true });
  render();
}

import { Capacitor, registerPlugin } from '@capacitor/core';
import { useLayoutEffect } from 'react';
import type { RefObject } from 'react';

const name = 'LeapGlassNavigation';
const bridge = registerPlugin<{
  update(options: { visible: false } | {
    visible: true; x: number; y: number; width: number; height: number; viewportWidth: number;
    dark: boolean; labels: readonly string[]; symbols: readonly string[];
    selection: number; highlighted: number; focused: number;
  }): Promise<void>;
}>(name);

export function useIosGlassNavigation(
  navigation: RefObject<HTMLDivElement>, labels: readonly string[] | undefined,
  symbols: readonly string[] | undefined, concealed: boolean, dark: boolean,
) {
  useLayoutEffect(() => {
    const bar = navigation.current;
    const indicator = bar?.querySelector('.tab-indicator');
    const screen = bar?.parentElement;
    if (!bar || !indicator || !screen || !labels || !symbols || concealed
      || Capacitor.getPlatform() !== 'ios' || !Capacitor.isPluginAvailable(name)) return;

    const buttons = Array.from(bar.querySelectorAll('button'));
    const viewport = window.visualViewport;
    const media = ['(prefers-reduced-transparency: reduce)', '(prefers-contrast: more)', '(forced-colors: active)'].map(query => matchMedia(query));
    let frame = 0, revision = 0;
    let previous = '';
    let active = true, pending = false, visible = false, pageHidden = false;
    const hide = () => {
      if (!visible) return;
      visible = false;
      previous = '';
      revision++;
      bar.removeAttribute('data-native-glass');
      void bridge.update({ visible: false }).catch(error => console.warn('无法隐藏 iOS 原生导航栏', error));
    };
    const paint = () => {
      frame = 0;
      if (!active) return;
      if (pageHidden || document.hidden || document.querySelector('dialog[open], ._dialog_overlay')
        || media.some(list => list.matches) || (viewport && viewport.scale !== 1)) {
        hide();
        return;
      }
      const rect = bar.getBoundingClientRect();
      const lens = indicator.getBoundingClientRect();
      const first = buttons[0]?.getBoundingClientRect();
      const height = viewport?.height ?? window.innerHeight;
      const top = rect.top - (viewport?.offsetTop ?? 0);
      if (!first || first.width <= 0 || rect.width <= 0 || rect.height <= 0 || top >= height) {
        hide();
        if (bar.getAnimations().length) schedule();
        return;
      }
      if (pending) return;
      // Mirror the presented CSS position so a drag and its settling animation share one source of truth.
      const selection = (lens.left - first.left) / first.width;
      const options = {
        visible: true as const, x: rect.left - (viewport?.offsetLeft ?? 0), y: top,
        width: rect.width, height: rect.height, viewportWidth: viewport?.width ?? window.innerWidth,
        selection, highlighted: Math.max(0, buttons.findIndex(button => button.dataset.highlighted === 'true')),
        focused: buttons.findIndex(button => button.matches(':focus-visible')), dark, labels, symbols,
      };
      const key = JSON.stringify(options);
      if (key !== previous) {
        previous = key;
        visible = pending = true;
        const version = revision;
        void bridge.update(options).then(() => {
          if (active && version === revision) bar.setAttribute('data-native-glass', '');
        }).catch(error => {
          console.warn('无法显示 iOS 原生导航栏，保留网页样式', error);
          active = false;
          hide();
        }).finally(() => {
          pending = false;
          schedule();
        });
      } else if (bar.getAnimations({ subtree: true }).some(animation => animation.playState === 'running' || animation.pending)) {
        schedule();
      }
    };
    function schedule() {
      if (active && !frame) frame = requestAnimationFrame(paint);
    }
    const pageHide = () => { pageHidden = true; hide(); };
    const pageShow = () => { pageHidden = false; schedule(); };
    const observer = new MutationObserver(schedule);
    observer.observe(screen, { attributes: true, attributeFilter: ['class', 'style'] });
    observer.observe(bar, { subtree: true, attributes: true, attributeFilter: ['class', 'style', 'data-highlighted'] });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] });
    const resize = new ResizeObserver(schedule);
    resize.observe(bar);
    for (const event of ['transitionrun', 'transitionend', 'transitioncancel', 'focusin', 'focusout']) {
      bar.addEventListener(event, schedule);
    }
    window.addEventListener('pagehide', pageHide);
    window.addEventListener('pageshow', pageShow);
    document.addEventListener('visibilitychange', schedule);
    viewport?.addEventListener('resize', schedule);
    viewport?.addEventListener('scroll', schedule);
    media.forEach(list => list.addEventListener('change', schedule));
    schedule();
    return () => {
      active = false;
      cancelAnimationFrame(frame);
      observer.disconnect();
      resize.disconnect();
      for (const event of ['transitionrun', 'transitionend', 'transitioncancel', 'focusin', 'focusout']) {
        bar.removeEventListener(event, schedule);
      }
      window.removeEventListener('pagehide', pageHide);
      window.removeEventListener('pageshow', pageShow);
      document.removeEventListener('visibilitychange', schedule);
      viewport?.removeEventListener('resize', schedule);
      viewport?.removeEventListener('scroll', schedule);
      media.forEach(list => list.removeEventListener('change', schedule));
      hide();
    };
  }, [navigation, labels, symbols, concealed, dark]);
}

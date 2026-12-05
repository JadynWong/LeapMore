import { Capacitor, registerPlugin } from '@capacitor/core';
import { useLayoutEffect, useRef, useState } from 'react';

const bridge = registerPlugin<{
  update(options: { visible: false } | {
    visible: true; x: number; y: number; width: number; height: number; viewportWidth: number;
    clear: boolean; dark: boolean;
  }): Promise<void>;
}>('LeapGlassPrototype');

export const canPreviewIosGlass = () => import.meta.env.VITE_IOS_GLASS_PROTOTYPE === '1'
  && Capacitor.getPlatform() === 'ios' && Capacitor.isPluginAvailable('LeapGlassPrototype');

const modes = ['CSS 毛玻璃', '原生玻璃', '原生透明玻璃'] as const;

// Temporary visual comparison over the live page; the actual navigation stays untouched.
export function IosGlassPrototype({ concealed, dark, close }: { concealed: boolean; dark: boolean; close: () => void }) {
  const [mode, setMode] = useState(0);
  const [failed, setFailed] = useState(false);
  const sample = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const element = sample.current;
    if (!element || mode === 0 || concealed || failed) return;
    let active = true;
    const viewport = window.visualViewport;
    const reducedTransparency = matchMedia('(prefers-reduced-transparency: reduce)');
    const increasedContrast = matchMedia('(prefers-contrast: more)');
    let previous = '';
    const sync = () => {
      const rect = element.getBoundingClientRect();
      const visible = !document.hidden && !document.querySelector('dialog[open], ._dialog_overlay')
        && !reducedTransparency.matches && !increasedContrast.matches && rect.width > 0 && rect.height > 0;
      const options = visible ? {
        visible: true as const, x: rect.left - (viewport?.offsetLeft ?? 0), y: rect.top - (viewport?.offsetTop ?? 0),
        width: rect.width, height: rect.height, viewportWidth: viewport?.width ?? window.innerWidth,
        clear: mode === 2, dark,
      } : { visible: false as const };
      const key = JSON.stringify(options);
      if (key === previous) return;
      previous = key;
      void bridge.update(options).catch(error => {
        console.warn('无法同步原生玻璃样片', error);
        if (active) setFailed(true);
      });
    };
    const dialogs = new MutationObserver(sync);
    dialogs.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] });
    const resize = new ResizeObserver(sync);
    resize.observe(element);
    resize.observe(document.documentElement);
    viewport?.addEventListener('resize', sync);
    viewport?.addEventListener('scroll', sync);
    reducedTransparency.addEventListener('change', sync);
    increasedContrast.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    sync();
    return () => {
      active = false;
      dialogs.disconnect();
      resize.disconnect();
      viewport?.removeEventListener('resize', sync);
      viewport?.removeEventListener('scroll', sync);
      reducedTransparency.removeEventListener('change', sync);
      increasedContrast.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
      void bridge.update({ visible: false }).catch(error => console.warn('无法关闭原生玻璃样片', error));
    };
  }, [concealed, dark, failed, mode]);

  return <div className="glass-prototype" hidden={concealed}>
    <div className="glass-prototype-controls" role="group" aria-label="原生玻璃对比">
      <button type="button" onClick={() => { setFailed(false); setMode((mode + 1) % modes.length); }}>
        {failed ? '原生效果不可用 · 切换' : modes[mode] + ' · 切换'}
      </button>
      <button type="button" onClick={close}>关闭</button>
    </div>
    <div ref={sample} className={'glass-prototype-sample' + (mode === 0 || failed ? ' tabbar nav-glass' : '')} aria-hidden="true" />
  </div>;
}

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';

const gutter = 6;
const shellScale = 20;
const lensScale = 28;

function displacementMap(width: number, height: number, bevel: number, strength: number, magnification: number) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width / 2);
  canvas.height = Math.ceil(height / 2);
  const context = canvas.getContext('2d');
  if (!context) return;
  const image = context.createImageData(canvas.width, canvas.height);
  const radius = Math.min(width, height) / 2;
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      const px = (x + .5) * width / canvas.width - width / 2;
      const py = (y + .5) * height / canvas.height - height / 2;
      const nx = px - Math.max(-(width / 2 - radius), Math.min(width / 2 - radius, px));
      const ny = py - Math.max(-(height / 2 - radius), Math.min(height / 2 - radius, py));
      const distance = Math.hypot(nx, ny);
      const edge = radius - distance;
      const bend = Math.max(0, 1 - Math.max(0, edge) / bevel) ** 2 * .36;
      const i = (y * canvas.width + x) * 4;
      image.data[i] = 255 * (.5 - (distance ? nx / distance * bend : 0) - px * magnification / strength);
      image.data[i + 1] = 255 * (.5 - (distance ? ny / distance * bend : 0) - py * magnification / strength);
      image.data[i + 3] = 255 * Math.max(0, Math.min(1, (edge + 1) / 2));
    }
  }
  context.putImageData(image, 0, 0);
  return canvas.toDataURL();
}

export function WebGlassRefraction({ bar, dark }: { bar: RefObject<HTMLDivElement>; dark: boolean }) {
  const filterId = `glass-${useId().replace(/[^a-z0-9-]/gi, '')}`;
  const movingMap = useRef<SVGFEImageElement>(null);
  const movingInput = useRef<SVGFEMergeNodeElement>(null);
  const [maps, setMaps] = useState<{ shell: string; lens: string; width: number; height: number }>();
  useEffect(() => {
    const nav = bar.current;
    const indicator = nav?.querySelector<HTMLElement>('.tab-indicator');
    if (!nav || !indicator || !/(?:Chrome|Chromium)\//.test(navigator.userAgent)
      || !CSS.supports('backdrop-filter', 'url("#glass")')) return;

    let previousSize = '';
    function measure() {
      const width = nav!.clientWidth, height = nav!.clientHeight;
      const lensWidth = indicator!.offsetWidth, lensHeight = indicator!.offsetHeight;
      const size = `${width}/${height}/${lensWidth}/${lensHeight}`;
      if (size === previousSize) return;
      previousSize = size;
      if (!width || !height || !lensWidth || !lensHeight) { setMaps(undefined); return; }
      const shell = displacementMap(width, height, 10, shellScale, 0);
      const lens = displacementMap(lensWidth, lensHeight, 13, lensScale, .09);
      setMaps(shell && lens ? { shell, lens, width, height } : undefined);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    observer.observe(indicator);
    measure();
    return () => observer.disconnect();
  }, [bar]);

  useLayoutEffect(() => {
    const nav = bar.current, screen = nav?.parentElement, source = movingMap.current, input = movingInput.current;
    const indicator = nav?.querySelector('.tab-indicator');
    const surface = nav?.querySelector('.glass-refraction');
    if (!maps || !nav || !screen || !indicator || !surface || !source || !input) return;
    let frame = 0;
    function schedule() { if (!frame) frame = requestAnimationFrame(paint); }
    function paint() {
      frame = 0;
      const animations = indicator!.getAnimations().some(animation => animation.pending || animation.playState === 'running');
      const moving = animations || nav!.matches('[data-dragging], :active') || screen!.classList.contains('tab-swipe-dragging');
      input!.setAttribute('in', moving ? 'clear-lens' : 'empty');
      if (!moving) return;
      const glass = surface!.getBoundingClientRect(), lens = indicator!.getBoundingClientRect();
      source!.setAttribute('x', String(lens.left - glass.left));
      source!.setAttribute('y', String(lens.top - glass.top));
      source!.setAttribute('width', String(lens.width));
      source!.setAttribute('height', String(lens.height));
      if (animations) schedule();
    }
    const observer = new MutationObserver(schedule);
    observer.observe(nav, { attributes: true, attributeFilter: ['data-dragging'] });
    observer.observe(indicator, { attributes: true, attributeFilter: ['style'] });
    observer.observe(screen, { attributes: true, attributeFilter: ['class', 'style'] });
    const events = ['pointerdown', 'pointerup', 'pointercancel', 'transitionrun', 'transitionend', 'transitioncancel'];
    events.forEach(event => nav.addEventListener(event, schedule));
    nav.setAttribute('data-refracting', '');
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      events.forEach(event => nav.removeEventListener(event, schedule));
      nav.removeAttribute('data-refracting');
    };
  }, [bar, maps]);

  if (!maps) return null;
  return <>
    <svg className="glass-filter-defs" width="0" height="0" aria-hidden="true" focusable="false">
      <filter id={filterId} x="0%" y="0%" width="100%" height="100%" colorInterpolationFilters="sRGB">
        <feImage href={maps.shell} x={gutter} y={gutter} width={maps.width} height={maps.height} preserveAspectRatio="none" result="shell-map" />
        <feGaussianBlur in="SourceGraphic" stdDeviation="3.5" result="frost" />
        <feDisplacementMap in="frost" in2="shell-map" scale={shellScale} xChannelSelector="R" yChannelSelector="G" result="bent-shell" />
        <feComponentTransfer in="bent-shell" result="tinted-shell">
          <feFuncR type="linear" slope=".75" intercept={dark ? '.03' : '.22'} />
          <feFuncG type="linear" slope=".75" intercept={dark ? '.04' : '.23'} />
          <feFuncB type="linear" slope=".75" intercept={dark ? '.06' : '.24'} />
        </feComponentTransfer>
        <feComposite in="tinted-shell" in2="shell-map" operator="in" result="shell" />
        <feImage ref={movingMap} href={maps.lens} preserveAspectRatio="none" result="lens-map" />
        <feDisplacementMap in="SourceGraphic" in2="lens-map" scale={lensScale * 1.10} xChannelSelector="R" yChannelSelector="G" result="bent-red" />
        <feDisplacementMap in="SourceGraphic" in2="lens-map" scale={lensScale} xChannelSelector="R" yChannelSelector="G" result="bent-green" />
        <feDisplacementMap in="SourceGraphic" in2="lens-map" scale={lensScale * .90} xChannelSelector="R" yChannelSelector="G" result="bent-blue" />
        <feColorMatrix in="bent-red" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="red" />
        <feColorMatrix in="bent-green" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="green" />
        <feColorMatrix in="bent-blue" values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="blue" />
        <feBlend in="red" in2="green" mode="screen" result="red-green" />
        <feBlend in="red-green" in2="blue" mode="screen" result="bent-lens" />
        <feComposite in="bent-lens" in2="lens-map" operator="in" result="clear-lens" />
        <feFlood floodOpacity="0" result="empty" />
        <feMerge><feMergeNode in="shell" /><feMergeNode ref={movingInput} in="empty" /></feMerge>
      </filter>
    </svg>
    <span className="glass-refraction" aria-hidden="true" style={{ backdropFilter: `url("#${filterId}")` }} />
  </>;
}

'use client';

import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { createSprites, drawSky } from '@/lib/sky-draw';
import { boundsOf, centreOn, fitCamera, neighbourInDirection, radiusOf, zoomAt } from '@/lib/sky';

const FLIGHT_MS = 650;
const INTRO_MS = 900;

/** Room to keep clear for the title and filters above and the controls (and the tab bar on a phone) below. */
const roomFor = (width) => (width <= 860 ? { top: 150, bottom: 175 } : { top: 130, bottom: 90 });

/**
 * The sky itself: stars and threads on a canvas, with a camera that moves without
 * going through React (so dragging and zooming stay smooth with a thousand books).
 *
 * It owns the camera, hovering and the keyboard cursor; the page owns what is
 * chosen, what is lit and what the books are. Everything the page can ask of it
 * (fit, zoom, fly to a star) is on `controlRef`.
 *
 * Keyboard: Tab into the sky, then the arrow keys move between stars (to the
 * nearest one that way), Enter opens the one the cursor is on, + and - zoom,
 * 0 fits everything. What the cursor is on is read out through `describe`.
 *
 * @param {object} props
 * @param {{ id: string, title: string, coverUrl?: string | null, tags: string[], rating?: number | string | null }[]} props.nodes the stars on show
 * @param {{ source: string, target: string, type: string, weight: number }[]} props.threads
 * @param {Record<string, [number, number]> | null} props.positions where each star is
 * @param {string | null} props.selectedId
 * @param {Set<string> | null} props.litIds when set, only these stars are bright
 * @param {{ tag: string, x: number, y: number }[]} props.themes
 * @param {(id: string | null) => void} props.onSelect a star was chosen (or the sky, to let go)
 * @param {(id: string, x: number, y: number) => void} [props.onMoved] a star was dragged to a new place
 * @param {(id: string) => string} props.describe what to say when the keyboard cursor lands on a star
 * @param {string} [props.fitKey] change this to bring everything on show back into view (a new filter)
 * @param {boolean} [props.settling] the stars are still finding their places, so the camera follows them without gliding
 * @param {import('react').Ref<{ fit: (animate?: boolean, only?: Set<string> | null) => void, zoomBy: (factor: number) => void, flyTo: (id: string) => void }>} props.controlRef
 */
export default function SkyCanvas({ nodes, threads, positions, selectedId, litIds, themes, onSelect, onMoved, describe, settling = false, fitKey = '', controlRef }) {
  const stage = useRef(null);
  const canvas = useRef(null);
  const starsA = useRef(null);
  const starsB = useRef(null);
  const moon = useRef(null);

  const size = useRef({ w: 0, h: 0, dpr: 1 });
  const cam = useRef({ x: 0, y: 0, k: 1 });
  const flight = useRef(null);
  const intro = useRef({ start: null, done: false });
  const hover = useRef(null);
  const cursor = useRef(null);
  const focused = useRef(false);
  const autoFit = useRef(true);
  const fitted = useRef(false);
  const pointers = useRef(new Map());
  const gesture = useRef(null);
  const pending = useRef(false);
  const sprites = useRef(null);
  const font = useRef('Georgia, serif');
  const images = useRef(new Map());
  const [said, setSaid] = useState('');

  // What is on show, with a place and a size for each star.
  const items = useMemo(() => {
    if (!positions) return [];
    return nodes.filter((n) => positions[n.id]).map((node) => ({ node, x: positions[node.id][0], y: positions[node.id][1], r: radiusOf(node) }));
  }, [nodes, positions]);
  const byId = useMemo(() => new Map(items.map((item) => [item.node.id, item])), [items]);

  const adjacency = useMemo(() => {
    const m = new Map(items.map((item) => [item.node.id, new Set()]));
    for (const t of threads) {
      m.get(t.source)?.add(t.target);
      m.get(t.target)?.add(t.source);
    }
    return m;
  }, [items, threads]);
  const hubs = useMemo(
    () => new Set([...items].sort((a, b) => (adjacency.get(b.node.id)?.size || 0) - (adjacency.get(a.node.id)?.size || 0)).slice(0, 6).map((item) => item.node.id)),
    [items, adjacency]
  );
  const lines = useMemo(() => threads.map((t) => ({ a: t.source, b: t.target, type: t.type, weight: t.weight })), [threads]);

  // The latest of everything a frame needs; a frame reads this and nothing else.
  const live = useRef({});
  useEffect(() => {
    live.current = { items, byId, lines, adjacency, hubs, themes, selectedId, litIds };
  });

  const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /**
   * Ask for a frame. A hidden browser tab or pane may never run animation
   * frames, so a timer is the fallback; whichever comes first paints.
   */
  const frameRef = useRef(null);
  const schedule = useCallback(() => {
    if (pending.current) return;
    pending.current = true;
    const run = () => {
      if (!pending.current) return;
      pending.current = false;
      frameRef.current?.();
    };
    requestAnimationFrame(run);
    setTimeout(run, 50);
  }, []);

  const image = useCallback((url) => {
    const cache = images.current;
    const have = cache.get(url);
    if (have) return have.ok ? have.img : null;
    const img = new Image();
    const entry = { img, ok: false };
    cache.set(url, entry);
    img.onload = () => {
      entry.ok = true;
      schedule();
    };
    img.src = url;
    return null;
  }, [schedule]);

  /** Paint one frame, and ask for the next if something is still moving. */
  const frame = useCallback(() => {
    const el = canvas.current;
    if (!el || !size.current.w) return;
    const now = performance.now();
    let more = false;

    const f = flight.current;
    if (f) {
      const t = Math.min(1, (now - f.start) / f.ms);
      const e = 1 - (1 - t) ** 3;
      cam.current = { k: f.from.k + (f.to.k - f.from.k) * e, x: f.from.x + (f.to.x - f.from.x) * e, y: f.from.y + (f.to.y - f.from.y) * e };
      if (t < 1) more = true;
      else flight.current = null;
    }

    let fade = 1;
    if (intro.current.start !== null && !intro.current.done) {
      const t = Math.min(1, (now - intro.current.start) / INTRO_MS);
      fade = 1 - (1 - t) ** 2;
      if (t < 1) more = true;
      else intro.current.done = true;
    }

    const ctx = el.getContext('2d');
    if (!sprites.current) sprites.current = createSprites();
    const { dpr, w, h } = size.current;
    const l = live.current;
    const began = performance.now();
    drawSky(
      ctx,
      {
        w, h, dpr, cam: cam.current, intro: fade, items: l.items, byId: l.byId, threads: l.lines, adjacency: l.adjacency, hubs: l.hubs,
        selectedId: l.selectedId, hoverId: hover.current, cursorId: cursor.current, focused: focused.current, litIds: l.litIds, themes: l.themes,
        fontDisplay: font.current, image,
      },
      sprites.current
    );
    // Development only (removed from production builds): how long the last frame took, for checking a big library.
    if (process.env.NODE_ENV !== 'production') {
      const ms = performance.now() - began;
      window.__skyFrames = { last: ms, worst: Math.max(ms, window.__skyFrames?.worst ?? 0), count: (window.__skyFrames?.count ?? 0) + 1, stars: l.items.length };
    }

    // The faint stars and the moon behind drift a little as the camera moves.
    const c = cam.current;
    if (starsA.current) starsA.current.style.transform = `translate(${c.x * 0.03}px, ${c.y * 0.03}px)`;
    if (starsB.current) starsB.current.style.transform = `translate(${c.x * 0.07}px, ${c.y * 0.07}px)`;
    if (moon.current) moon.current.style.transform = `translate(${c.x * 0.02}px, ${c.y * 0.02}px)`;

    if (more) schedule();
  }, [image, schedule]);

  useEffect(() => {
    frameRef.current = frame;
  }, [frame]);

  // The size of the stage, and the sharpness of the canvas.
  useEffect(() => {
    const el = stage.current;
    if (!el) return undefined;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      size.current = { w: Math.round(rect.width), h: Math.round(rect.height), dpr };
      const c = canvas.current;
      c.width = Math.round(rect.width * dpr);
      c.height = Math.round(rect.height * dpr);
      c.style.width = `${rect.width}px`;
      c.style.height = `${rect.height}px`;
      if (autoFit.current && live.current.items?.length) cam.current = fitCamera(size.current, boundsOf(live.current.items), roomFor(size.current.w));
      schedule();
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [schedule]);

  // The display face, for the canvas, which cannot use a CSS variable.
  useEffect(() => {
    const probe = document.createElement('span');
    probe.className = 'serif';
    probe.style.cssText = 'position:absolute;visibility:hidden;font-weight:600';
    probe.textContent = 'Aa';
    document.body.append(probe);
    font.current = getComputedStyle(probe).fontFamily || 'Georgia, serif';
    probe.remove();
    let live = true;
    document.fonts?.load(`600 15px ${font.current}`).then(() => live && schedule());
    return () => {
      live = false;
    };
  }, [schedule]);

  /** Move the camera, smoothly unless motion is unwelcome. */
  const moveTo = useCallback((target, animate = true) => {
    if (!animate || reduced()) {
      flight.current = null;
      cam.current = target;
    } else {
      flight.current = { from: cam.current, to: target, start: performance.now(), ms: FLIGHT_MS };
    }
    schedule();
  }, [schedule]);

  const fit = useCallback((animate = true, only = null) => {
    // Fitting to some stars (a lit theme) is a deliberate view: it stays until the reader moves the camera.
    autoFit.current = !only;
    const all = live.current.items ?? [];
    const some = only ? all.filter((item) => only.has(item.node.id)) : all;
    moveTo(fitCamera(size.current, boundsOf(some.length ? some : all), roomFor(size.current.w)), animate);
  }, [moveTo]);

  const flyTo = useCallback((id) => {
    const item = live.current.byId?.get(id);
    const { w, h } = size.current;
    if (!item || !w) return;
    autoFit.current = false;
    const fitK = fitCamera(size.current, boundsOf(live.current.items), roomFor(w)).k;
    const k = Math.max(cam.current.k, Math.min(1.6, fitK * 2));
    const wide = w > 860;
    moveTo(centreOn(size.current, item, k, { shiftX: wide ? -190 : 0, shiftY: wide ? 0 : -h * 0.16 }));
  }, [moveTo]);

  const zoomBy = useCallback((factor) => {
    const { w, h } = size.current;
    flight.current = null;
    autoFit.current = false;
    cam.current = zoomAt(cam.current, w / 2, h / 2, factor);
    schedule();
  }, [schedule]);

  useImperativeHandle(controlRef, () => ({ fit, flyTo, zoomBy }), [fit, flyTo, zoomBy]);

  // A new filter shows different stars: the camera is let go back to fitting them.
  const lastFit = useRef(fitKey);
  useEffect(() => {
    if (lastFit.current !== fitKey) {
      lastFit.current = fitKey;
      autoFit.current = true;
    }
  }, [fitKey]);

  // New stars (first layout, a filter, a new book): show them, and fit the camera unless the reader has moved it.
  useEffect(() => {
    if (items.length === 0) {
      schedule();
      return;
    }
    if (autoFit.current) {
      moveTo(fitCamera(size.current, boundsOf(items), roomFor(size.current.w)), fitted.current && !settling);
      fitted.current = true;
    }
    if (intro.current.start === null && !reduced()) intro.current = { start: performance.now(), done: false };
    schedule();
  }, [items, settling, moveTo, schedule]);

  // Anything that changes how the frame looks.
  useEffect(() => {
    schedule();
  }, [selectedId, litIds, themes, lines, adjacency, hubs, schedule]);

  // Wheel zoom needs a listener that may stop the page from scrolling.
  useEffect(() => {
    const el = stage.current;
    if (!el) return undefined;
    const onWheel = (e) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      flight.current = null;
      autoFit.current = false;
      cam.current = zoomAt(cam.current, e.clientX - rect.left, e.clientY - rect.top, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)));
      schedule();
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [schedule]);

  /** The star under a point of the screen, if any: the one drawn on top. */
  function starAt(clientX, clientY) {
    const rect = stage.current.getBoundingClientRect();
    const k = cam.current.k;
    const x = (clientX - rect.left - cam.current.x) / k;
    const y = (clientY - rect.top - cam.current.y) / k;
    let found = null;
    const list = live.current.items;
    for (let i = list.length - 1; i >= 0; i--) {
      const item = list[i];
      const reach = item.r + 6 / k;
      if ((item.x - x) ** 2 + (item.y - y) ** 2 <= reach * reach) {
        found = item;
        break;
      }
    }
    return found;
  }

  function onPointerDown(event) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    try {
      stage.current.setPointerCapture?.(event.pointerId);
    } catch {
      // The pointer is already gone (a very quick tap): the gesture still works without capture.
    }
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    flight.current = null;
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      gesture.current = { type: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, cam0: cam.current };
      return;
    }
    const hit = starAt(event.clientX, event.clientY);
    gesture.current = hit
      ? { type: 'star', id: hit.node.id, sx: event.clientX, sy: event.clientY, moved: false }
      : { type: 'pan', sx: event.clientX, sy: event.clientY, cam0: cam.current, moved: false };
  }

  function onPointerMove(event) {
    if (!pointers.current.has(event.pointerId)) {
      // Not holding anything: a mouse hovering lights up the star under it.
      if (event.pointerType === 'mouse') {
        const hit = starAt(event.clientX, event.clientY);
        const id = hit ? hit.node.id : null;
        if (id !== hover.current) {
          hover.current = id;
          stage.current.style.cursor = id ? 'pointer' : '';
          schedule();
        }
      }
      return;
    }
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const g = gesture.current;
    if (!g) return;
    const rect = stage.current.getBoundingClientRect();

    if (g.type === 'pinch' && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()];
      autoFit.current = false;
      cam.current = zoomAt(g.cam0, (a.x + b.x) / 2 - rect.left, (a.y + b.y) / 2 - rect.top, Math.hypot(a.x - b.x, a.y - b.y) / g.d0);
      schedule();
      return;
    }
    const dx = event.clientX - g.sx;
    const dy = event.clientY - g.sy;
    if (!g.moved && Math.hypot(dx, dy) > 5) g.moved = true;
    if (!g.moved) return;
    if (g.type === 'pan') {
      autoFit.current = false;
      cam.current = { ...g.cam0, x: g.cam0.x + dx, y: g.cam0.y + dy };
    } else if (g.type === 'star') {
      const item = live.current.byId.get(g.id);
      if (item) {
        item.x = (event.clientX - rect.left - cam.current.x) / cam.current.k;
        item.y = (event.clientY - rect.top - cam.current.y) / cam.current.k;
      }
    }
    schedule();
  }

  function onPointerUp(event) {
    const g = gesture.current;
    pointers.current.delete(event.pointerId);
    if (g?.type === 'star') {
      if (!g.moved) {
        cursor.current = g.id;
        onSelect(g.id);
      } else {
        const item = live.current.byId.get(g.id);
        if (item) onMoved?.(g.id, Math.round(item.x), Math.round(item.y));
      }
    } else if (g?.type === 'pan' && !g.moved) {
      onSelect(null);
    }
    if (pointers.current.size === 0) gesture.current = null;
    else if (g?.type === 'pinch') {
      const [p] = [...pointers.current.values()];
      gesture.current = { type: 'pan', sx: p.x, sy: p.y, cam0: cam.current, moved: true };
    }
  }

  function onPointerLeave() {
    if (hover.current) {
      hover.current = null;
      stage.current.style.cursor = '';
      schedule();
    }
  }

  /** Bring the star the cursor is on into view, if it is near the edge. */
  function keepInView(id) {
    const item = live.current.byId.get(id);
    const { w, h } = size.current;
    if (!item) return;
    const sx = item.x * cam.current.k + cam.current.x;
    const sy = item.y * cam.current.k + cam.current.y;
    const m = 90;
    if (sx < m || sx > w - m || sy < m + 40 || sy > h - m) {
      autoFit.current = false;
      moveTo(centreOn(size.current, item, cam.current.k));
    }
  }

  function moveCursor(id) {
    cursor.current = id;
    setSaid(describe(id));
    keepInView(id);
    schedule();
  }

  function onKeyDown(event) {
    const arrows = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
    const list = live.current.items;
    if (arrows[event.key]) {
      event.preventDefault();
      const start = cursor.current ?? live.current.selectedId ?? [...live.current.hubs][0] ?? null;
      if (cursor.current === null && start) return moveCursor(start);
      const next = neighbourInDirection(list.map((item) => ({ id: item.node.id, x: item.x, y: item.y })), start, arrows[event.key]);
      if (next) moveCursor(next);
    } else if ((event.key === 'Enter' || event.key === ' ') && cursor.current) {
      event.preventDefault();
      onSelect(cursor.current);
    } else if (event.key === 'Escape') {
      cursor.current = null;
      onSelect(null);
      schedule();
    } else if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      zoomBy(1.3);
    } else if (event.key === '-' || event.key === '_') {
      event.preventDefault();
      zoomBy(1 / 1.3);
    } else if (event.key === '0' || event.key === 'Home') {
      event.preventDefault();
      fit(true);
    }
  }

  function onFocus() {
    // Only focus that came from the keyboard shows the cursor; a click on the sky does not.
    focused.current = stage.current.matches(':focus-visible');
    if (focused.current && cursor.current === null) {
      const start = live.current.selectedId ?? [...(live.current.hubs ?? [])][0] ?? null;
      if (start) moveCursor(start);
    }
    schedule();
  }

  function onBlur() {
    focused.current = false;
    schedule();
  }

  return (
    <>
      <div className="sky-stars sky-stars-a" ref={starsA} aria-hidden="true" />
      <div className="sky-stars sky-stars-b" ref={starsB} aria-hidden="true" />
      <div className="sky-moon" ref={moon} aria-hidden="true" />
      <div
        ref={stage}
        className="sky-stage"
        tabIndex={0}
        role="application"
        aria-label="Your reading constellation. Use the arrow keys to move between books, Enter to open one, plus and minus to zoom, zero to see everything."
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={onPointerLeave}
        onKeyDown={onKeyDown}
        onFocus={onFocus}
        onBlur={onBlur}
      >
        <canvas ref={canvas} aria-hidden="true" />
        <p className="sr-only" role="status" aria-live="polite">{said}</p>
      </div>
    </>
  );
}

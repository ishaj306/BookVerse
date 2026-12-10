'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { layoutSky } from './sky-layout.js';

/** What the layout needs of a book: not its title or its cover, so less is sent to the worker. */
const forLayout = (node) => ({ id: node.id, tags: node.tags, genres: node.genres, rating: node.rating });

/**
 * Where the stars go. The layout runs in a Web Worker so even a thousand books
 * do not freeze the page; the places it has found so far arrive while it works.
 *
 * It starts again only when the set of books changes (or `restart` changes), never
 * because of a change to tags or threads: books that already have a place keep it.
 * A change of `restart` lays everything out again from scratch.
 *
 * @param {{ nodes: any[], edges: any[], saved: Record<string, [number, number]> | null } | null} input null waits
 * @param {number} [restart]
 * @returns {{ positions: Record<string, [number, number]> | null, placed: string[], status: 'idle' | 'running' | 'done' }}
 */
export function useSkyLayout(input, restart = 0) {
  const [answer, setAnswer] = useState({ positions: null, placed: /** @type {string[]} */ ([]), status: /** @type {'idle' | 'running' | 'done'} */ ('idle'), key: '' });

  // The latest inputs, read when a run starts: they are not reasons to start one.
  const latest = useRef(input);
  const startedFor = useRef(restart);
  useEffect(() => {
    latest.current = input;
  });

  const key = useMemo(() => {
    if (!input || input.nodes.length === 0) return '';
    return `${restart}:${input.nodes.length}:${input.nodes.map((n) => n.id).join(',')}`;
  }, [input, restart]);

  useEffect(() => {
    const current = latest.current;
    if (!key || !current) return undefined;

    // The run that follows a change of `restart` ignores the places that were saved.
    const fromScratch = startedFor.current !== restart;
    startedFor.current = restart;
    const request = {
      nodes: current.nodes.map(forLayout),
      edges: current.edges,
      saved: fromScratch ? {} : current.saved ?? {},
    };

    let cancelled = false;
    /** @type {Worker | null} */
    let worker = null;
    /** @type {ReturnType<typeof setTimeout> | null} */
    let timer = null;

    /** @param {Record<string, [number, number]>} positions @param {string[]} placed @param {'running' | 'done'} status */
    const arrive = (positions, placed, status) => {
      if (!cancelled) setAnswer({ positions, placed, status, key });
    };

    const onMain = () => {
      // No worker here (or it failed): do it on the page, after a breath so the page can paint first.
      timer = setTimeout(() => {
        const result = layoutSky(request);
        arrive(result.positions, result.placed, 'done');
      }, 30);
    };

    try {
      worker = new Worker(new URL('./sky-worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = (event) => {
        if (event.data.type === 'progress') arrive(event.data.positions, [], 'running');
        else arrive(event.data.positions, event.data.placed, 'done');
      };
      worker.onerror = () => {
        worker?.terminate();
        worker = null;
        if (!cancelled) onMain();
      };
      worker.postMessage(request);
    } catch {
      worker = null;
      onMain();
    }

    return () => {
      cancelled = true;
      worker?.terminate();
      if (timer) clearTimeout(timer);
    };
  }, [key, restart]);

  return key && answer.key === key ? answer : { positions: null, placed: [], status: key ? 'running' : 'idle' };
}

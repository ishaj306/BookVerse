// The layout, run off the page's main thread (see lib/use-sky-layout.js). It receives
// { nodes, edges, saved } and answers with { type: 'progress', positions } now and then,
// and a last { type: 'done', positions, placed }.
import { layoutSky } from './sky-layout.js';

self.onmessage = (event) => {
  const { nodes, edges, saved } = event.data;
  const result = layoutSky({
    nodes,
    edges,
    saved,
    onProgress: (positions) => self.postMessage({ type: 'progress', positions }),
  });
  self.postMessage({ type: 'done', ...result });
};

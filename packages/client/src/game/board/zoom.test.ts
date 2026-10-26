import { describe, expect, it } from 'vitest';
import { MAX_SCALE, panBy, UNZOOMED, zoomAt, type Box, type ZoomView } from './zoom';

const BOX: Box = { x: -400, y: -300, w: 800, h: 600 };

const onScreen = (view: ZoomView, p: { x: number; y: number }) => ({ x: view.x + view.scale * p.x, y: view.y + view.scale * p.y });

describe('board zoom', () => {
  it('keeps the point under the cursor fixed while zooming', () => {
    const anchor = { x: 120, y: -80 };
    const zoomed = zoomAt(UNZOOMED, BOX, anchor, 2);
    const contentUnderCursor = { x: (anchor.x - UNZOOMED.x) / UNZOOMED.scale, y: (anchor.y - UNZOOMED.y) / UNZOOMED.scale };
    expect(onScreen(zoomed, contentUnderCursor)).toEqual(anchor);
  });

  it('never zooms past the limits', () => {
    expect(zoomAt(UNZOOMED, BOX, { x: 0, y: 0 }, 50).scale).toBe(MAX_SCALE);
    expect(zoomAt(UNZOOMED, BOX, { x: 0, y: 0 }, 0.1)).toEqual(UNZOOMED);
  });

  it('cannot pan when not zoomed', () => {
    expect(panBy(UNZOOMED, BOX, 300, -200)).toEqual(UNZOOMED);
  });

  it('stops panning at the board edge so the board always fills the view', () => {
    const zoomed = zoomAt(UNZOOMED, BOX, { x: 0, y: 0 }, 2);
    const dragged = panBy(zoomed, BOX, 10_000, 10_000);
    expect(onScreen(dragged, { x: BOX.x, y: BOX.y })).toEqual({ x: BOX.x, y: BOX.y });
    const draggedBack = panBy(zoomed, BOX, -10_000, -10_000);
    expect(onScreen(draggedBack, { x: BOX.x + BOX.w, y: BOX.y + BOX.h })).toEqual({ x: BOX.x + BOX.w, y: BOX.y + BOX.h });
  });

  it('zooming back out to 1x recenters the board', () => {
    const zoomed = panBy(zoomAt(UNZOOMED, BOX, { x: 200, y: 100 }, 3), BOX, 50, 50);
    expect(zoomAt(zoomed, BOX, { x: -300, y: 0 }, 1 / 3)).toEqual(UNZOOMED);
  });
});

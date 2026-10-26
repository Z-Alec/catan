import type { Point } from '@hexlands/engine';

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ZoomView {
  scale: number;
  x: number;
  y: number;
}

export const MIN_SCALE = 1;
export const MAX_SCALE = 3;
export const UNZOOMED: ZoomView = { scale: 1, x: 0, y: 0 };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function clampView(view: ZoomView, box: Box): ZoomView {
  const scale = clamp(view.scale, MIN_SCALE, MAX_SCALE);
  const shift = (edge: number) => edge - scale * edge;
  return {
    scale,
    x: clamp(view.x, shift(box.x + box.w), shift(box.x)),
    y: clamp(view.y, shift(box.y + box.h), shift(box.y)),
  };
}

export function zoomAt(view: ZoomView, box: Box, anchor: Point, factor: number): ZoomView {
  const scale = clamp(view.scale * factor, MIN_SCALE, MAX_SCALE);
  const ratio = scale / view.scale;
  return clampView({ scale, x: anchor.x - (anchor.x - view.x) * ratio, y: anchor.y - (anchor.y - view.y) * ratio }, box);
}

export function panBy(view: ZoomView, box: Box, dx: number, dy: number): ZoomView {
  return clampView({ ...view, x: view.x + dx, y: view.y + dy }, box);
}

export const boxCenter = (box: Box): Point => ({ x: box.x + box.w / 2, y: box.y + box.h / 2 });

export const isUnzoomed = (view: ZoomView) => view.scale === MIN_SCALE;

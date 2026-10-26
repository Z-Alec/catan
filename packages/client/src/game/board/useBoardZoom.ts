import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import type { Point } from '@hexlands/engine';
import { boxCenter, panBy, UNZOOMED, zoomAt, type Box, type ZoomView } from './zoom';

const DRAG_THRESHOLD_PX = 5;
const WHEEL_RATE = 0.0018;
const PINCH_RATE = 0.012;
const LINE_HEIGHT_PX = 16;
const BUTTON_STEP = 1.5;

interface SafariGestureEvent extends UIEvent {
  scale: number;
  clientX: number;
  clientY: number;
}

interface Gesture {
  start: Point;
  moved: boolean;
}

function toBoardPoint(svg: SVGSVGElement, clientX: number, clientY: number): Point {
  const ctm = svg.getScreenCTM();
  if (!ctm) return { x: 0, y: 0 };
  const p = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
  return { x: p.x, y: p.y };
}

const pixelsPerUnit = (svg: SVGSVGElement) => svg.getScreenCTM()?.a ?? 1;

export function useBoardZoom(box: Box, resetKey: string) {
  const svgRef = useRef<SVGSVGElement>(null);
  const boxRef = useRef(box);
  boxRef.current = box;
  const [view, setView] = useState<ZoomView>(UNZOOMED);
  const [dragging, setDragging] = useState(false);
  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<Gesture | null>(null);
  const swallowClick = useRef(false);

  useEffect(() => setView(UNZOOMED), [resetKey]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? e.deltaY * LINE_HEIGHT_PX : e.deltaY;
      const factor = Math.exp(-delta * (e.ctrlKey ? PINCH_RATE : WHEEL_RATE));
      const anchor = toBoardPoint(svg, e.clientX, e.clientY);
      setView((v) => zoomAt(v, boxRef.current, anchor, factor));
    };
    let lastGestureScale = 1;
    const onGestureStart = (e: Event) => {
      e.preventDefault();
      lastGestureScale = 1;
    };
    const onGestureChange = (e: Event) => {
      e.preventDefault();
      const g = e as SafariGestureEvent;
      const factor = g.scale / lastGestureScale;
      lastGestureScale = g.scale;
      const anchor = toBoardPoint(svg, g.clientX, g.clientY);
      setView((v) => zoomAt(v, boxRef.current, anchor, factor));
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    svg.addEventListener('gesturestart', onGestureStart);
    svg.addEventListener('gesturechange', onGestureChange);
    return () => {
      svg.removeEventListener('wheel', onWheel);
      svg.removeEventListener('gesturestart', onGestureStart);
      svg.removeEventListener('gesturechange', onGestureChange);
    };
  }, []);

  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 1) {
      gesture.current = { start: { x: e.clientX, y: e.clientY }, moved: false };
      swallowClick.current = false;
    } else if (gesture.current) {
      gesture.current.moved = true;
    }
  };

  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    const prev = pointers.current.get(e.pointerId);
    const g = gesture.current;
    if (!svg || !prev || !g) return;
    const next = { x: e.clientX, y: e.clientY };
    if (!g.moved && Math.hypot(next.x - g.start.x, next.y - g.start.y) < DRAG_THRESHOLD_PX) return;
    if (!g.moved || !svg.hasPointerCapture(e.pointerId)) {
      g.moved = true;
      svg.setPointerCapture(e.pointerId);
      setDragging(true);
    }
    pointers.current.set(e.pointerId, next);
    const other = [...pointers.current].find(([id]) => id !== e.pointerId)?.[1];
    const unit = pixelsPerUnit(svg);
    if (other) {
      const factor = Math.hypot(next.x - other.x, next.y - other.y) / Math.max(1, Math.hypot(prev.x - other.x, prev.y - other.y));
      const anchor = toBoardPoint(svg, (next.x + other.x) / 2, (next.y + other.y) / 2);
      setView((v) => panBy(zoomAt(v, boxRef.current, anchor, factor), boxRef.current, (next.x - prev.x) / 2 / unit, (next.y - prev.y) / 2 / unit));
      return;
    }
    setView((v) => panBy(v, boxRef.current, (next.x - prev.x) / unit, (next.y - prev.y) / unit));
  };

  const onPointerEnd = (e: PointerEvent<SVGSVGElement>) => {
    if (!pointers.current.delete(e.pointerId)) return;
    if (gesture.current?.moved) swallowClick.current = true;
    if (pointers.current.size > 0) return;
    gesture.current = null;
    setDragging(false);
  };

  const onClickCapture = (e: MouseEvent<SVGSVGElement>) => {
    if (!swallowClick.current) return;
    swallowClick.current = false;
    e.stopPropagation();
    e.preventDefault();
  };

  const center = boxCenter(box);
  return {
    view,
    dragging,
    svgProps: { ref: svgRef, onPointerDown, onPointerMove, onPointerUp: onPointerEnd, onPointerCancel: onPointerEnd, onClickCapture },
    zoomIn: () => setView((v) => zoomAt(v, box, center, BUTTON_STEP)),
    zoomOut: () => setView((v) => zoomAt(v, box, center, 1 / BUTTON_STEP)),
    reset: () => setView(UNZOOMED),
  };
}

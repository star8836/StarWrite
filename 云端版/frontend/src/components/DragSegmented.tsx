'use client';

import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';

export interface SegmentOption<T extends string> {
  value: T;
  label: ReactNode;
  ariaLabel?: string;
}

interface DragSegmentedProps<T extends string> {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
  ariaLabel?: string;
  scrollable?: boolean;
}

export default function DragSegmented<T extends string>({ options, value, onChange, className = '', ariaLabel, scrollable = false }: DragSegmentedProps<T>) {
  const rootRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);
  const gestureModeRef = useRef<'select' | 'scroll'>('select');
  const suppressClickRef = useRef(false);
  const startXRef = useRef(0);
  const startScrollLeftRef = useRef(0);
  const previewValueRef = useRef(value);
  const segmentMetricsRef = useRef<Array<{ value: T; center: number; width: number }>>([]);
  const rootLeftRef = useRef(0);
  const indicatorFrameRef = useRef<number | null>(null);
  const pendingIndicatorRef = useRef({ left: 3, width: 0 });
  const [dragging, setDragging] = useState(false);
  const [indicator, setIndicator] = useState({ left: 3, width: 0 });

  useEffect(() => { previewValueRef.current = value; }, [value]);

  useEffect(() => () => {
    if (indicatorFrameRef.current) window.cancelAnimationFrame(indicatorFrameRef.current);
  }, []);

  function measureSegments() {
    const root = rootRef.current;
    if (!root) return;
    const rootRect = root.getBoundingClientRect();
    rootLeftRef.current = rootRect.left;
    segmentMetricsRef.current = Array.from(root.querySelectorAll<HTMLElement>('[data-segment]')).map(button => {
      const rect = button.getBoundingClientRect();
      const left = rect.left - rootRect.left + root.scrollLeft;
      return { value: button.dataset.segment as T, center: left + rect.width / 2, width: rect.width };
    });
  }

  function scheduleIndicator(left: number, width: number) {
    pendingIndicatorRef.current = { left, width };
    if (indicatorFrameRef.current != null) return;
    indicatorFrameRef.current = window.requestAnimationFrame(() => {
      setIndicator(pendingIndicatorRef.current);
      indicatorFrameRef.current = null;
    });
  }

  const snapToValue = useCallback(() => {
    if (dragging || !rootRef.current) return;
    const rootRect = rootRef.current.getBoundingClientRect();
    const button = rootRef.current.querySelector(`[data-segment="${value}"]`) as HTMLElement | null;
    if (!button) return;
    const rect = button.getBoundingClientRect();
    setIndicator({ left: rect.left - rootRect.left + rootRef.current.scrollLeft, width: rect.width });
  }, [dragging, value]);

  useEffect(() => {
    snapToValue();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(snapToValue);
    if (rootRef.current) observer.observe(rootRef.current);
    return () => observer.disconnect();
  }, [options.length, snapToValue]);

  function updateFromPointer(clientX: number) {
    const root = rootRef.current;
    if (!root) return;
    if (!segmentMetricsRef.current.length) measureSegments();
    const metrics = segmentMetricsRef.current;
    if (!metrics.length) return;
    const contentX = clientX - rootLeftRef.current + root.scrollLeft;
    const nearest = metrics.reduce((best, item) => Math.abs(contentX - item.center) < best.distance
      ? { item, distance: Math.abs(contentX - item.center) }
      : best, { item: metrics[0], distance: Number.POSITIVE_INFINITY });
    const width = nearest.item.width;
    const left = Math.max(3, Math.min(root.scrollWidth - width - 3, contentX - width / 2));
    scheduleIndicator(left, width);
    const next = nearest.item.value;
    if (next !== previewValueRef.current) {
      previewValueRef.current = next;
      onChange(next);
    }
  }

  function valueFromPointer(clientX: number): T | null {
    const root = rootRef.current;
    if (!root) return null;
    measureSegments();
    const metrics = segmentMetricsRef.current;
    if (!metrics.length) return null;
    const contentX = clientX - rootLeftRef.current + root.scrollLeft;
    return metrics.reduce((best, item) => Math.abs(contentX - item.center) < best.distance
      ? { value: item.value, distance: Math.abs(contentX - item.center) }
      : best, { value: metrics[0].value, distance: Number.POSITIVE_INFINITY }).value;
  }

  function pointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    draggingRef.current = false;
    startXRef.current = event.clientX;
    startScrollLeftRef.current = event.currentTarget.scrollLeft;
    previewValueRef.current = value;
    measureSegments();
    const pressedButton = (event.target as HTMLElement).closest<HTMLElement>('[data-segment]');
    const hasOverflow = event.currentTarget.scrollWidth > event.currentTarget.clientWidth + 1;
    // 溢出时：从当前白色选中项起拖为“滑动选择”，从其他位置拖为“滚动目录”。
    gestureModeRef.current = scrollable && hasOverflow && pressedButton?.dataset.segment !== value ? 'scroll' : 'select';
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // 部分移动端 WebView 不支持指针捕获，回退到 click 激活。
    }
  }

  function pointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (typeof event.currentTarget.hasPointerCapture === 'function' && !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    if (!draggingRef.current && Math.abs(event.clientX - startXRef.current) < 5) return;
    if (!draggingRef.current) {
      draggingRef.current = true;
      setDragging(true);
    }
    if (gestureModeRef.current === 'scroll') {
      event.currentTarget.scrollLeft = startScrollLeftRef.current - (event.clientX - startXRef.current);
      return;
    }
    updateFromPointer(event.clientX);
  }

  function pointerUp(event: React.PointerEvent<HTMLDivElement>) {
    const wasDragging = draggingRef.current;
    const hadCapture = typeof event.currentTarget.hasPointerCapture === 'function' && event.currentTarget.hasPointerCapture(event.pointerId);
    draggingRef.current = false;
    setDragging(false);
    if (hadCapture) {
      try { event.currentTarget.releasePointerCapture(event.pointerId); } catch {}
    }
    if (hadCapture) suppressClickRef.current = true;
    if (!wasDragging) {
      const next = valueFromPointer(event.clientX);
      if (next) activateOption(next);
    }
    if (hadCapture) setTimeout(() => { suppressClickRef.current = false; }, 0);
  }

  function activateOption(optionValue: T) {
    onChange(optionValue);
    requestAnimationFrame(() => {
      const root = rootRef.current;
      if (!root) return;
      const button = root.querySelector(`[data-segment="${optionValue}"]`) as HTMLElement | null;
      if (!button) return;
      const rect = button.getBoundingClientRect();
      const rootRect = root.getBoundingClientRect();
      setIndicator({ left: rect.left - rootRect.left + root.scrollLeft, width: rect.width });
    });
    if (scrollable) {
      requestAnimationFrame(() => {
        const button = rootRef.current?.querySelector(`[data-segment="${optionValue}"]`) as HTMLElement | null;
        button?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
      });
    }
  }

  return <div ref={rootRef} className={`drag-segmented ${scrollable ? 'is-scrollable' : ''} ${dragging ? 'is-dragging' : ''} ${className}`} role="tablist" aria-label={ariaLabel} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={() => { draggingRef.current = false; setDragging(false); }}>
    <span className="drag-segmented-indicator" style={{ transform: `translate3d(${indicator.left}px,0,0)`, width: indicator.width }} />
    {options.map(option => <button key={option.value} type="button" role="tab" aria-selected={value === option.value} aria-label={option.ariaLabel} data-segment={option.value} className={value === option.value ? 'active' : ''} onClick={event => { if (suppressClickRef.current) return; activateOption(option.value); }}>{option.label}</button>)}
  </div>;
}

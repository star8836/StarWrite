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
  const [dragging, setDragging] = useState(false);
  const [indicator, setIndicator] = useState({ left: 3, width: 0 });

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
    const observer = new ResizeObserver(snapToValue);
    if (rootRef.current) observer.observe(rootRef.current);
    return () => observer.disconnect();
  }, [options.length, snapToValue]);

  function updateFromPointer(clientX: number) {
    const root = rootRef.current;
    if (!root) return;
    const rootRect = root.getBoundingClientRect();
    const buttons = Array.from(root.querySelectorAll<HTMLElement>('[data-segment]'));
    if (!buttons.length) return;
    const nearest = buttons.reduce((best, button) => {
      const rect = button.getBoundingClientRect();
      const distance = Math.abs(clientX - (rect.left + rect.width / 2));
      return distance < best.distance ? { button, rect, distance } : best;
    }, { button: buttons[0], rect: buttons[0].getBoundingClientRect(), distance: Number.POSITIVE_INFINITY });
    const width = nearest.rect.width;
    const left = Math.max(3, Math.min(root.scrollWidth - width - 3, clientX - rootRect.left + root.scrollLeft - width / 2));
    setIndicator({ left, width });
    const next = nearest.button.dataset.segment as T;
    if (next !== value) onChange(next);
  }

  function valueFromPointer(clientX: number): T | null {
    const root = rootRef.current;
    if (!root) return null;
    const buttons = Array.from(root.querySelectorAll<HTMLElement>('[data-segment]'));
    if (!buttons.length) return null;
    return buttons.reduce((best, button) => {
      const rect = button.getBoundingClientRect();
      const distance = Math.abs(clientX - (rect.left + rect.width / 2));
      return distance < best.distance ? { value: button.dataset.segment as T, distance } : best;
    }, { value: buttons[0].dataset.segment as T, distance: Number.POSITIVE_INFINITY }).value;
  }

  function pointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    draggingRef.current = false;
    startXRef.current = event.clientX;
    startScrollLeftRef.current = event.currentTarget.scrollLeft;
    const pressedButton = (event.target as HTMLElement).closest<HTMLElement>('[data-segment]');
    const hasOverflow = event.currentTarget.scrollWidth > event.currentTarget.clientWidth + 1;
    // 溢出时：从当前白色选中项起拖为“滑动选择”，从其他位置拖为“滚动目录”。
    gestureModeRef.current = scrollable && hasOverflow && pressedButton?.dataset.segment !== value ? 'scroll' : 'select';
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function pointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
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
    draggingRef.current = false;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    suppressClickRef.current = true;
    if (!wasDragging) {
      const next = valueFromPointer(event.clientX);
      if (next) activateOption(next);
    }
    setTimeout(() => { suppressClickRef.current = false; }, 0);
  }

  function activateOption(optionValue: T) {
    onChange(optionValue);
    if (scrollable) {
      requestAnimationFrame(() => {
        const button = rootRef.current?.querySelector(`[data-segment="${optionValue}"]`) as HTMLElement | null;
        button?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
      });
    }
  }

  return <div ref={rootRef} className={`drag-segmented ${scrollable ? 'is-scrollable' : ''} ${dragging ? 'is-dragging' : ''} ${className}`} role="tablist" aria-label={ariaLabel} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={() => { draggingRef.current = false; setDragging(false); }}>
    <span className="drag-segmented-indicator" style={{ transform: `translate3d(${indicator.left}px,0,0)`, width: indicator.width }} />
    {options.map(option => <button key={option.value} type="button" role="tab" aria-selected={value === option.value} aria-label={option.ariaLabel} data-segment={option.value} className={value === option.value ? 'active' : ''} onClick={event => { if (suppressClickRef.current) return; if (event.detail === 0) activateOption(option.value); }}>{option.label}</button>)}
  </div>;
}

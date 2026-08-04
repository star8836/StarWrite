'use client';

import { useRef, useState } from 'react';

interface GesturePatternProps {
  value: number[];
  onChange: (value: number[]) => void;
  ariaLabel?: string;
}

const DOTS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

function point(dot: number) {
  const index = dot - 1;
  return { x: 16.667 + (index % 3) * 33.333, y: 16.667 + Math.floor(index / 3) * 33.333 };
}

export default function GesturePattern({ value, onChange, ariaLabel = '九宫格手势，请按住并依次滑过圆点' }: GesturePatternProps) {
  const boardRef = useRef<HTMLDivElement>(null);
  const valueRef = useRef(value);
  valueRef.current = value;
  const [drawing, setDrawing] = useState(false);

  const dotAt = (clientX: number, clientY: number) => {
    const element = document.elementFromPoint(clientX, clientY)?.closest<HTMLElement>('[data-gesture-dot]');
    const dot = Number(element?.dataset.gestureDot);
    return DOTS.includes(dot) ? dot : null;
  };

  const append = (dot: number | null, base = valueRef.current) => {
    if (!dot || base.includes(dot)) return base;
    const next = [...base, dot];
    valueRef.current = next;
    onChange(next);
    return next;
  };

  return (
    <div className="gesture-pattern-wrap">
      <div ref={boardRef} className={`gesture-pattern-board ${drawing ? 'drawing' : ''}`} role="group" aria-label={ariaLabel}
        onPointerDown={event => {
          if (event.pointerType === 'mouse' && event.button !== 0) return;
          event.preventDefault();
          boardRef.current?.setPointerCapture(event.pointerId);
          const dot = dotAt(event.clientX, event.clientY);
          const next = dot ? [dot] : [];
          valueRef.current = next;
          onChange(next);
          setDrawing(true);
        }}
        onPointerMove={event => {
          if (!drawing) return;
          event.preventDefault();
          append(dotAt(event.clientX, event.clientY));
        }}
        onPointerUp={event => {
          if (!drawing) return;
          append(dotAt(event.clientX, event.clientY));
          setDrawing(false);
          if (boardRef.current?.hasPointerCapture(event.pointerId)) boardRef.current.releasePointerCapture(event.pointerId);
        }}
        onPointerCancel={() => setDrawing(false)}>
        <svg className="gesture-pattern-lines" viewBox="0 0 100 100" aria-hidden="true">
          {value.slice(1).map((dot, index) => {
            const from = point(value[index]);
            const to = point(dot);
            return <line key={`${value[index]}-${dot}`} x1={from.x} y1={from.y} x2={to.x} y2={to.y} />;
          })}
        </svg>
        {DOTS.map(dot => (
          <button key={dot} type="button" data-gesture-dot={dot}
            className={value.includes(dot) ? 'selected' : ''}
            aria-label={value.includes(dot) ? `第 ${value.indexOf(dot) + 1} 个点` : `点 ${dot}`}
            onClick={event => {
              // Keyboard users can still build the pattern one point at a time.
              if (event.detail === 0) append(dot);
            }}>
            {value.includes(dot) ? <span>{value.indexOf(dot) + 1}</span> : null}
          </button>
        ))}
      </div>
      <p>按住圆点并连续滑动绘制，也可以使用键盘逐点选择。</p>
    </div>
  );
}

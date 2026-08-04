'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

type ContentPhase = 'idle' | 'out' | 'in';

export default function useContentTransition(outDuration = 80, inDuration = 140) {
  const [phase, setPhase] = useState<ContentPhase>('idle');
  const outTimerRef = useRef<number | null>(null);
  const inTimerRef = useRef<number | null>(null);
  const transitionIdRef = useRef(0);

  const clearTimers = useCallback(() => {
    if (outTimerRef.current) window.clearTimeout(outTimerRef.current);
    if (inTimerRef.current) window.clearTimeout(inTimerRef.current);
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  const transition = useCallback((update: () => void | Promise<void>) => {
    if (typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      void update();
      return;
    }
    clearTimers();
    const transitionId = ++transitionIdRef.current;
    setPhase('out');
    outTimerRef.current = window.setTimeout(() => {
      if (transitionId !== transitionIdRef.current) return;
      void Promise.resolve(update()).finally(() => {
        if (transitionId !== transitionIdRef.current) return;
        setPhase('in');
        inTimerRef.current = window.setTimeout(() => {
          if (transitionId === transitionIdRef.current) setPhase('idle');
        }, inDuration);
      });
    }, outDuration);
  }, [clearTimers, inDuration, outDuration]);

  return { phase, transition, className: `ui-content-transition ui-content-${phase}` };
}

'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export interface SelectOption {
  value: string;
  label: string;
}

export default function CustomSelect({ value, options, onChange, ariaLabel, className = '' }: {
  value: string | number;
  options: SelectOption[];
  onChange: (value: string) => void;
  ariaLabel: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const normalizedValue = String(value);
  const selected = options.find(option => option.value === normalizedValue) || options[0];

  useEffect(() => {
    const close = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  return (
    <div ref={rootRef} className={`custom-select ${open ? 'is-open' : ''} ${className}`}>
      <button type="button" className="custom-select-trigger" aria-label={ariaLabel} aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(current => !current)}>
        <span>{selected?.label}</span><ChevronDown size={15} />
      </button>
      {open && (
        <div className="custom-select-menu" role="listbox" aria-label={ariaLabel}>
          {options.map(option => (
            <button type="button" key={option.value} role="option" aria-selected={option.value === normalizedValue}
              className={option.value === normalizedValue ? 'selected' : ''}
              onClick={() => { onChange(option.value); setOpen(false); }}>
              <span>{option.label}</span>{option.value === normalizedValue && <Check size={15} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

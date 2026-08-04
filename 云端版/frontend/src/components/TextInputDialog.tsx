'use client';

import { FormEvent, useEffect, useState } from 'react';
import { X } from 'lucide-react';

type Props = {
  open: boolean;
  title: string;
  description?: string;
  initialValue?: string;
  placeholder?: string;
  confirmLabel?: string;
  allowEmpty?: boolean;
  onCancel: () => void;
  onConfirm: (value: string) => void | Promise<void>;
};

export default function TextInputDialog({
  open, title, description, initialValue = '', placeholder, confirmLabel = '保存',
  allowEmpty = true, onCancel, onConfirm,
}: Props) {
  const [value, setValue] = useState(initialValue);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) setValue(initialValue); }, [open, initialValue]);
  if (!open) return null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!allowEmpty && !value.trim()) return;
    setBusy(true);
    try { await onConfirm(value.trim()); onCancel(); } finally { setBusy(false); }
  }

  return <div className="system-dialog-backdrop" onMouseDown={onCancel}>
    <form className="system-dialog" role="dialog" aria-modal="true" onSubmit={submit} onMouseDown={event => event.stopPropagation()}>
      <header><div><span>STARWRITE</span><h2>{title}</h2></div><button type="button" onClick={onCancel} aria-label="关闭"><X size={19} /></button></header>
      {description && <p>{description}</p>}
      <input autoFocus value={value} onChange={event => setValue(event.target.value)} placeholder={placeholder} maxLength={50} />
      <footer><button type="button" onClick={onCancel}>取消</button><button type="submit" disabled={busy || (!allowEmpty && !value.trim())}>{busy ? '保存中…' : confirmLabel}</button></footer>
    </form>
  </div>;
}

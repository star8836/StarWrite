'use client';

import { AlertTriangle, X } from 'lucide-react';

export default function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = '确认',
  danger = false,
  busy = false,
  showCancel = true,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  danger?: boolean;
  busy?: boolean;
  showCancel?: boolean;
  onCancel: () => void;
  onConfirm: () => void | Promise<void>;
}) {
  if (!open) return null;
  return (
    <div className="system-dialog-backdrop" role="presentation" onMouseDown={onCancel}>
      <section className="system-dialog confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="confirm-dialog-title" aria-describedby="confirm-dialog-description" onMouseDown={event => event.stopPropagation()}>
        <header>
          <span className={`confirm-dialog-icon ${danger ? 'danger' : ''}`}><AlertTriangle size={19} /></span>
          <div><span className="eyebrow">{danger ? 'IMPORTANT ACTION' : 'PLEASE CONFIRM'}</span><h2 id="confirm-dialog-title">{title}</h2></div>
          <button type="button" className="system-dialog-close" onClick={onCancel} aria-label="关闭"><X size={19} /></button>
        </header>
        <p id="confirm-dialog-description">{description}</p>
        <footer>
          {showCancel && <button type="button" onClick={onCancel} disabled={busy}>取消</button>}
          <button type="button" className={danger ? 'danger' : 'primary'} onClick={onConfirm} disabled={busy}>{busy ? '处理中…' : confirmLabel}</button>
        </footer>
      </section>
    </div>
  );
}

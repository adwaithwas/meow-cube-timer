import React from 'react';

interface Props {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function Drawer({ open, title, onClose, children, footer }: Props) {
  if (!open) return null;

  return (
    <div
      className="drawer-overlay fixed inset-0 z-50"
      role="presentation"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <aside className="drawer-panel" role="dialog" aria-modal="true" aria-label={title}>
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[var(--border)]">
          <h2 className="panel-title">{title}</h2>
          <button className="btn btn-ghost btn-sm" onClick={onClose}>Close</button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">{children}</div>
        {footer && <div className="border-t border-[var(--border)] px-5 py-3">{footer}</div>}
      </aside>
    </div>
  );
}

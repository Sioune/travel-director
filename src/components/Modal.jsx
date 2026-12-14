import React, { useEffect } from 'react';
import { X } from 'lucide-react';

export function Modal({ open, onClose, children, className = '', width = 720, closeOnBackdrop = true }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    document.body.classList.add('modal-open');
    return () => { document.removeEventListener('keydown', onKey); document.body.classList.remove('modal-open'); };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="overlay" onMouseDown={(e) => { if (closeOnBackdrop && e.target === e.currentTarget) onClose(); }}>
      <div className={`modal ${className}`} style={{ width }} role="dialog" aria-modal="true">
        {children}
      </div>
    </div>
  );
}

export function Drawer({ open, onClose, children, width = 440, className = '' }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    document.body.classList.add('modal-open');
    return () => { document.removeEventListener('keydown', onKey); document.body.classList.remove('modal-open'); };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="overlay drawer-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`drawer ${className}`} style={{ width }}>
        <button className="drawer-close" onClick={onClose} aria-label="关闭"><X size={18} /></button>
        {children}
      </div>
    </div>
  );
}

export function ModalHead({ title, sub, onClose, icon }) {
  return (
    <div className="modal-head">
      <div className="modal-title-row">
        {icon && <span className="modal-icon">{icon}</span>}
        <div>
          <div className="modal-title">{title}</div>
          {sub && <div className="modal-sub">{sub}</div>}
        </div>
      </div>
      {onClose && <button className="icon-btn" onClick={onClose} aria-label="关闭"><X size={18} /></button>}
    </div>
  );
}

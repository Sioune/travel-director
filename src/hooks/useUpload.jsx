import React, { useCallback, useRef, useState } from 'react';
import { AlertCircle, Check, FileVideo, Image as ImageIcon, Loader2, RotateCcw, UploadCloud, X } from 'lucide-react';
import { api } from '../lib/api';
import { fmtBytes } from '../lib/format';

let seq = 0;

export function useUpload(projectId, { onComplete, notify }) {
  const [queue, setQueue] = useState([]);
  const [open, setOpen] = useState(true);
  const running = useRef(false);
  const pending = useRef([]);
  const active = useRef(0);

  const patch = useCallback((id, data) => {
    setQueue((q) => q.map((it) => it.id === id ? { ...it, ...data } : it));
  }, []);

  const processItem = useCallback(async (item) => {
    patch(item.id, { status: 'uploading', progress: 0, error: null });
    try {
      const init = await api(`/api/projects/${projectId}/uploads`, {
        method: 'POST',
        body: {
          name: item.file.name, size: item.file.size, type: item.file.type,
          lastModified: item.file.lastModified, fingerprint: `${item.file.name}:${item.file.size}:${item.file.lastModified}`,
        },
      });
      const { uploadId, chunkSize, totalChunks, received = [] } = init;
      const have = new Set(received);
      let done = have.size;
      patch(item.id, { uploadId, total: totalChunks, progress: done / totalChunks });
      for (let i = 0; i < totalChunks; i++) {
        if (have.has(i)) continue;
        if (active.current !== item.id) return;
        const blob = item.file.slice(i * chunkSize, Math.min(item.file.size, (i + 1) * chunkSize));
        let ok = false;
        let lastErr = null;
        for (let attempt = 0; attempt < 3 && !ok; attempt++) {
          try {
            await api(`/api/uploads/${uploadId}/chunk/${i}`, { method: 'PUT', body: blob });
            ok = true;
          } catch (e) {
            lastErr = e;
            await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
          }
        }
        if (!ok) throw lastErr || new Error('分片上传失败');
        done++;
        patch(item.id, { progress: done / totalChunks });
      }
      patch(item.id, { status: 'processing', progress: 1 });
      const res = await api(`/api/uploads/${uploadId}/complete`, { method: 'POST', body: {} });
      patch(item.id, { status: 'done', media: res.media, project: res.project });
      onComplete?.(res.project, res.media);
    } catch (e) {
      patch(item.id, { status: 'error', error: e.message || '上传失败' });
      notify?.(`${item.file.name} 上传失败：${e.message}`, 'error');
    }
  }, [projectId, patch, onComplete, notify]);

  const pump = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    while (pending.current.length) {
      const item = pending.current.shift();
      active.current = item.id;
      await processItem(item);
    }
    active.current = 0;
    running.current = false;
  }, [processItem]);

  const addFiles = useCallback((files) => {
    const list = [...files].filter((f) => f && f.size > 0);
    if (!list.length) return;
    const items = list.map((file) => ({
      id: `u-${Date.now()}-${++seq}`,
      file,
      name: file.name,
      size: file.size,
      kind: file.type.startsWith('video') ? 'video' : 'photo',
      status: 'queued',
      progress: 0,
      error: null,
    }));
    setQueue((q) => [...q, ...items]);
    setOpen(true);
    pending.current.push(...items);
    pump();
  }, [pump]);

  const retry = useCallback((item) => {
    patch(item.id, { status: 'queued', progress: 0, error: null });
    pending.current.push(item);
    pump();
  }, [patch, pump]);

  const remove = useCallback((item) => {
    pending.current = pending.current.filter((x) => x.id !== item.id);
    setQueue((q) => q.filter((x) => x.id !== item.id));
  }, []);

  const clearDone = useCallback(() => setQueue((q) => q.filter((x) => x.status !== 'done')), []);

  return { queue, addFiles, retry, remove, clearDone, open, setOpen, activeCount: queue.filter((i) => ['queued', 'uploading', 'processing'].includes(i.status)).length };
}

export function UploadTray({ queue, open, setOpen, retry, remove, clearDone, onClose }) {
  if (!queue.length) return null;
  const done = queue.filter((i) => i.status === 'done').length;
  const failed = queue.filter((i) => i.status === 'error').length;
  const pct = Math.round(queue.reduce((a, i) => a + (i.status === 'done' ? 1 : i.progress || 0), 0) / queue.length * 100);
  return (
    <div className={`upload-tray ${open ? 'open' : ''}`}>
      <button className="upload-tray-head" onClick={() => setOpen(!open)}>
        <span className="upload-tray-icon"><UploadCloud size={15} /></span>
        <div className="upload-tray-title">
          <b>素材导入</b>
          <span>{done}/{queue.length} 完成{failed ? ` · ${failed} 个失败` : ''}</span>
        </div>
        <div className="upload-tray-pct">{pct}%</div>
        {onClose && <span className="upload-tray-close" onClick={(e) => { e.stopPropagation(); onClose(); }}><X size={14} /></span>}
      </button>
      <div className="upload-tray-progress"><i style={{ width: `${pct}%` }} /></div>
      {open && (
        <div className="upload-tray-list">
          {queue.map((item) => (
            <div key={item.id} className={`upload-item ${item.status}`}>
              <span className="upload-item-icon">{item.kind === 'video' ? <FileVideo size={14} /> : <ImageIcon size={14} />}</span>
              <div className="upload-item-main">
                <div className="upload-item-name">{item.name}</div>
                <div className="upload-item-bar"><i style={{ width: `${Math.round((item.status === 'done' ? 1 : item.progress || 0) * 100)}%` }} /></div>
                <div className="upload-item-sub">
                  {item.status === 'error' ? <span className="err">{item.error}</span> : item.status === 'processing' ? '正在读取拍摄信息与画面分析…' : `${fmtBytes(item.size)} · ${Math.round((item.progress || 0) * 100)}%`}
                </div>
              </div>
              <div className="upload-item-status">
                {item.status === 'done' ? <Check size={15} /> : item.status === 'error' ? (
                  <button className="icon-btn" onClick={() => retry(item)} title="重试"><RotateCcw size={14} /></button>
                ) : item.status === 'processing' ? <Loader2 size={15} className="spin" /> : <span>{Math.round((item.progress || 0) * 100)}%</span>}
              </div>
            </div>
          ))}
          {done > 0 && <button className="upload-clear" onClick={clearDone}>清除已完成</button>}
        </div>
      )}
    </div>
  );
}

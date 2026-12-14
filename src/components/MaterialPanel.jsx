import React, { useMemo, useState } from 'react';
import {
  AlertTriangle, Check, Clapperboard, Clock3, EyeOff, Film, Image as ImageIcon,
  Layers, MapPin, Search, Sparkles, UploadCloud, X,
} from 'lucide-react';
import { fmtBytes, fmtClock, fmtDay, fmtDuration, timeOfDay, weekday } from '../lib/format';

function QualityBadge({ q }) {
  if (!q) return null;
  if (q.status === 'soft') return <span className="quality-flag soft" title={q.note || '画面偏软'}><AlertTriangle size={10} /></span>;
  if (q.status === 'overexposed') return <span className="quality-flag over" title={q.note || '高光溢出'}><AlertTriangle size={10} /></span>;
  return <span className="quality-flag good" title={`清晰度 ${q.sharpness} · 曝光 ${q.exposure}`}><Check size={9} /></span>;
}

function MediaCard({ media, usedIn, selected, onClick }) {
  return (
    <button className={`mat-card ${selected ? 'selected' : ''} ${media.excluded ? 'excluded' : ''}`} onClick={() => onClick(media)} title={`${media.location} · ${media.capturedAt ? fmtClock(media.capturedAt) : '时间不明'}`}>
      <img src={media.thumb} alt={media.location} loading="lazy" />
      <div className="mat-top">
        <span className="mat-type">{media.type === 'video' ? <Film size={10} /> : null}{media.type === 'video' ? fmtDuration(media.duration) : null}</span>
        <QualityBadge q={media.quality} />
      </div>
      <div className="mat-bottom">
        <span className="mat-loc">{media.location}</span>
        <span className="mat-time">{media.capturedAt ? fmtClock(media.capturedAt) : '时间不明'}</span>
      </div>
      {media.primaryTag && <span className="mat-tag">{media.primaryTag}</span>}
      {media.transcript?.text && <span className="mat-speech" title="检测到现场语音">声</span>}
      {media.excluded && <span className="mat-excluded"><EyeOff size={11} /> 已排除</span>}
    </button>
  );
}

export default function MaterialPanel({
  project, selectedMedia, onPreview, onUpload, uploads, onDropFiles, onRenameScene,
  onToggleExclude, onEditMedia, plans,
}) {
  const [tab, setTab] = useState('grid');
  const [kind, setKind] = useState('all');
  const [day, setDay] = useState('all');
  const [query, setQuery] = useState('');
  const [dragOver, setDragOver] = useState(false);

  const usage = useMemo(() => {
    const map = {};
    for (const p of Object.values(plans || {})) {
      for (const c of p?.clips || []) map[c.mediaId] = (map[c.mediaId] || 0) + 1;
    }
    return map;
  }, [plans]);

  const days = useMemo(() => {
    const set = new Map();
    for (const m of project.media) {
      if (!m.capturedAt) continue;
      const d = new Date(m.capturedAt);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      set.set(key, (set.get(key) || 0) + 1);
    }
    return [...set.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [project.media]);

  const filtered = useMemo(() => {
    let list = [...project.media];
    if (kind !== 'all') list = list.filter((m) => m.type === kind);
    if (day !== 'all') {
      if (day === 'unknown') list = list.filter((m) => !m.capturedAt);
      else list = list.filter((m) => {
        if (!m.capturedAt) return false;
        const d = new Date(m.capturedAt);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` === day;
      });
    }
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      list = list.filter((m) => `${m.location} ${m.tags?.join(' ')} ${m.originalName || ''}`.toLowerCase().includes(q));
    }
    return list.sort((a, b) => {
      if (!a.capturedAt) return 1;
      if (!b.capturedAt) return -1;
      return new Date(a.capturedAt) - new Date(b.capturedAt);
    });
  }, [project.media, kind, day, query]);

  const grouped = useMemo(() => {
    const out = [];
    for (const m of filtered) {
      const key = m.capturedAt ? fmtDay(m.capturedAt) : '时间不明';
      let g = out[out.length - 1];
      if (!g || g.key !== key) { g = { key, day: m.capturedAt, items: [] }; out.push(g); }
      g.items.push(m);
    }
    return out;
  }, [filtered]);

  const totalBytes = project.media.reduce((a, m) => a + (m.bytes || 0), 0);

  return (
    <aside
      className={`panel left-panel ${dragOver ? 'drag-over' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDragOver(false); }}
      onDrop={(e) => { e.preventDefault(); setDragOver(false); onDropFiles(e.dataTransfer.files); }}
    >
      <div className="panel-head">
        <div>
          <div className="panel-title">素材库 <span className="panel-count">{project.media.length}</span></div>
          <div className="panel-sub">{project.stats.photos} 照片 · {project.stats.videos} 视频 · {fmtBytes(totalBytes)}</div>
        </div>
        <button className="icon-btn accent" onClick={onUpload} title="导入素材"><UploadCloud size={17} /></button>
      </div>

      <div className="panel-tools">
        <div className="seg-control small">
          <button className={tab === 'grid' ? 'active' : ''} onClick={() => setTab('grid')}><ImageIcon size={12} /> 缩略图</button>
          <button className={tab === 'scenes' ? 'active' : ''} onClick={() => setTab('scenes')}><Layers size={12} /> 场景段落</button>
        </div>
        {tab === 'grid' ? (
          <>
            <div className="input-icon search-input">
              <Search size={14} />
              <input className="input" placeholder="搜索地点、标签…" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
            <div className="filter-row">
              <div className="mini-tabs">
                {[['all', '全部'], ['photo', '照片'], ['video', '视频']].map(([k, n]) => (
                  <button key={k} className={kind === k ? 'active' : ''} onClick={() => setKind(k)}>{n}</button>
                ))}
              </div>
              <select className="sort-select tiny" value={day} onChange={(e) => setDay(e.target.value)}>
                <option value="all">全部日期</option>
                {days.map(([d, n]) => <option key={d} value={d}>{fmtDay(d)} · {n}</option>)}
                <option value="unknown">时间不明</option>
              </select>
            </div>
          </>
        ) : <div className="panel-hint">系统按地点与拍摄间隔自动分段，可重命名。</div>}
      </div>

      <div className="panel-scroll">
        {tab === 'grid' ? (
          grouped.length ? grouped.map((g) => (
            <div className="mat-day" key={g.key}>
              <div className="mat-day-head">
                <span>{g.key === '时间不明' ? '时间不明' : `${g.key} · ${weekday(g.day)}`}</span>
                <i />
                <span>{g.items.length}</span>
              </div>
              <div className="mat-grid">
                {g.items.map((m) => (
                  <MediaCard key={m.id} media={m} usedIn={usage[m.id] || 0} selected={selectedMedia?.id === m.id} onClick={onPreview} />
                ))}
              </div>
            </div>
          )) : (
            <div className="mat-empty">
              {query || kind !== 'all' || day !== 'all' ? <>没有符合条件的素材</> : (
                <>
                  <UploadCloud size={26} />
                  <b>还没有素材</b>
                  <span>拖入照片或视频，开始这段旅行</span>
                  <button className="btn primary small" onClick={onUpload}>选择文件</button>
                </>
              )}
            </div>
          )
        ) : (
          <div className="scene-list">
            {project.scenes.map((s, i) => (
              <div className="scene-row" key={s.id}>
                <div className="scene-cover" style={{ backgroundImage: `url(${s.cover || project.cover})` }}>
                  <span>{String(i + 1).padStart(2, '0')}</span>
                </div>
                <div className="scene-main">
                  <input
                    className="scene-name"
                    value={s.name}
                    onChange={(e) => onRenameScene(s, e.target.value)}
                    onBlur={(e) => onRenameScene(s, e.target.value, true)}
                  />
                  <div className="scene-meta">{s.count} 份素材 · {s.day ? `${fmtDay(s.startAt)} ${weekday(s.day)}` : '待归类'} · {s.day ? timeOfDay(s.startAt) : '—'}</div>
                </div>
                <div className="scene-count">{s.mediaIds.slice(0, 2).map((id) => {
                  const m = project.media.find((x) => x.id === id);
                  return m ? <img key={id} src={m.thumb} alt="" /> : null;
                })}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="mat-foot">
        <button className="upload-drop" onClick={onUpload}>
          <UploadCloud size={16} />
          <div><b>导入素材</b><span>照片 / 视频 · 支持断点续传</span></div>
          <span className="upload-plus">+</span>
        </button>
      </div>

      {dragOver && (
        <div className="drop-overlay">
          <UploadCloud size={34} />
          <b>松开导入这次旅行的素材</b>
          <span>支持 JPG / PNG / HEIC / MP4 / MOV</span>
        </div>
      )}
      {uploads?.activeCount > 0 && (
        <div className="upload-inline"><UploadCloud size={12} /> 正在导入 {uploads.activeCount} 个文件…</div>
      )}
    </aside>
  );
}

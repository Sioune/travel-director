import React, { useMemo, useState } from 'react';
import {
  CalendarClock, Check, Clock3, Eye, EyeOff, Film, Image as ImageIcon, MapPin,
  Search, SlidersHorizontal, Sparkles, Tag, X,
} from 'lucide-react';
import { Modal, ModalHead } from './Modal';
import { fmtBytes, fmtClock, fmtDay, fmtDuration, timeOfDay, weekday } from '../lib/format';

function isVideo(m) { return m.type === 'video'; }

export function MediaPicker({ open, onClose, project, mode, currentMediaId, onPick }) {
  const [kind, setKind] = useState('all');
  const [q, setQ] = useState('');
  const media = useMemo(() => {
    let list = project.media.filter((m) => !m.excluded);
    if (kind !== 'all') list = list.filter((m) => m.type === kind);
    if (q.trim()) list = list.filter((m) => `${m.location} ${m.tags?.join(' ')}`.toLowerCase().includes(q.toLowerCase()));
    return list.sort((a, b) => new Date(a.capturedAt || 0) - new Date(b.capturedAt || 0));
  }, [project.media, kind, q]);
  return (
    <Modal open={open} onClose={onClose} width={920} className="picker-modal">
      <ModalHead
        title={mode === 'replace' ? '替换这一段素材' : '插入一段新素材'}
        sub={mode === 'replace' ? '替换后保留当前片段时长，角标与文案可继续修改。' : '新片段会插入到当前片段之后。'}
        onClose={onClose}
        icon={<SlidersHorizontal size={16} />}
      />
      <div className="picker-tools">
        <div className="mini-tabs">
          {[['all', '全部'], ['photo', '照片'], ['video', '视频']].map(([k, n]) => (
            <button key={k} className={kind === k ? 'active' : ''} onClick={() => setKind(k)}>{n}</button>
          ))}
        </div>
        <div className="input-icon search-input">
          <Search size={14} /><input className="input" placeholder="搜索地点或标签" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <span className="picker-count">{media.length} 份可用素材</span>
      </div>
      <div className="picker-grid">
        {media.map((m) => (
          <button key={m.id} className={`picker-card ${currentMediaId === m.id ? 'current' : ''}`} onClick={() => onPick(m)}>
            <img src={m.thumb} alt="" loading="lazy" />
            <div className="picker-shade" />
            <span className="picker-loc">{m.location}</span>
            <span className="picker-time">{m.capturedAt ? `${fmtDay(m.capturedAt)} ${fmtClock(m.capturedAt)}` : '时间不明'}</span>
            {m.type === 'video' && <span className="picker-video"><Film size={10} /> {fmtDuration(m.duration)}</span>}
            {m.quality?.status !== 'good' && <span className="picker-warn">画质一般</span>}
            {currentMediaId === m.id && <span className="picker-current-label">当前</span>}
          </button>
        ))}
        {!media.length && <div className="picker-empty">没有可用的素材</div>}
      </div>
    </Modal>
  );
}

function localInput(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function MediaLightbox({ media, project, onClose, onSave, notify }) {
  const [when, setWhen] = useState(media ? localInput(media.capturedAt) : '');
  const [location, setLocation] = useState(media?.location || '');
  const [excluded, setExcluded] = useState(!!media?.excluded);
  const [busy, setBusy] = useState(false);
  React.useEffect(() => {
    setWhen(media ? localInput(media.capturedAt) : '');
    setLocation(media?.location || '');
    setExcluded(!!media?.excluded);
  }, [media]);
  if (!media) return null;
  const save = async () => {
    setBusy(true);
    try {
      await onSave(media, {
        capturedAt: when ? new Date(when).toISOString() : null,
        location: location.trim() || '未识别地点',
        excluded,
      });
      onClose();
    } catch (e) { notify?.(e.message, 'error'); } finally { setBusy(false); }
  };
  const meta = [
    ['拍摄时间', media.capturedAt ? `${fmtDay(media.capturedAt)} ${weekday(media.capturedAt)} · ${fmtClock(media.capturedAt)}` : '时间不明'],
    ['画面类型', media.tags?.join(' / ') || '待识别'],
    ['分辨率', `${media.width} × ${media.height}`],
    ['文件大小', fmtBytes(media.bytes)],
    ['清晰度', `${media.quality?.sharpness ?? '—'} / 100`],
    ['曝光', `${media.quality?.exposure ?? '—'} / 100`],
    ['人脸', media.faces ? `${media.faces} 张` : '未检测到'],
    ['视频镜头', media.shots?.length ? `${media.shots.length} 段` : (media.type === 'video' ? '单镜头' : '—')],
  ];
  return (
    <Modal open={!!media} onClose={onClose} width={1060} className="lightbox-modal">
      <div className="lightbox">
        <div className="lightbox-media">
          {isVideo(media) ? (
            <video src={media.file} controls autoPlay playsInline poster={media.thumb} />
          ) : (
            <img src={media.preview || media.file} alt={media.location} />
          )}
          <div className="lightbox-caption">
            <span>{media.location}</span>
            <span>{media.type === 'video' ? `视频 · ${fmtDuration(media.duration)}` : '照片'}</span>
          </div>
        </div>
        <div className="lightbox-info">
          <div className="lightbox-head">
            <div>
              <div className="eyebrow"><Sparkles size={11} /> MEDIA DETAIL</div>
              <h3>素材详情</h3>
            </div>
            <button className="icon-btn" onClick={onClose}><X size={17} /></button>
          </div>
          <div className="lightbox-tags">
            {media.tags?.map((t) => <span key={t}><Tag size={10} />{t}</span>)}
            {media.quality?.status !== 'good' && <span className="warn">{media.quality.note}</span>}
          </div>
          <div className="lightbox-fields">
            <label className="field">
              <span className="field-label"><CalendarClock size={12} /> 拍摄时间</span>
              <input className="input" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
            </label>
            <label className="field">
              <span className="field-label"><MapPin size={12} /> 拍摄地点</span>
              <input className="input" value={location} onChange={(e) => setLocation(e.target.value)} maxLength={40} />
            </label>
            {media.gps && <div className="place-memory-hint">保存地点后，附近同 GPS 的未命名素材会自动套用这个地名。</div>}
          </div>
          {!media.capturedAt && <div className="media-warning">这份素材缺少拍摄时间，已排在素材库末尾。补上时间后会自动回到正确位置。</div>}
          <div className="lightbox-meta">
            {meta.map(([k, v]) => <div key={k}><span>{k}</span><b>{v}</b></div>)}
          </div>

          {media.transcript?.text && (
            <div className="lightbox-transcript">
              <div><b>现场语音</b><span>{media.transcript.engine === 'windows-sapi' ? 'Windows 语音识别' : '自动转录'}</span></div>
              <p>“{media.transcript.text}”</p>
            </div>
          )}
          <div className="lightbox-toggle">
            <div><b>从方案中排除</b><span>排除后不会出现在新生成的方案里</span></div>
            <button className={`switch ${excluded ? 'on' : ''}`} onClick={() => setExcluded(!excluded)}><i /></button>
          </div>
          <div className="lightbox-actions">
            <button className="btn ghost" onClick={onClose}>取消</button>
            <button className="btn primary" onClick={save} disabled={busy}>{busy ? '保存中…' : '保存修改'}</button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

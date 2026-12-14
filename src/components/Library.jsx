import React, { useEffect, useRef, useState } from 'react';
import { Check, Music2, Pause, Play, Sparkles, UploadCloud, Wand2, X } from 'lucide-react';
import { Drawer } from './Modal';
import { fmtDuration } from '../lib/format';
import { api } from '../lib/api';
import { STYLE_META } from '../lib/constants';

export function Waveform({ peaks = [], progress = 0, color = 'currentColor', height = 30, bars = 64 }) {
  const data = peaks.length ? peaks : Array.from({ length: bars }, (_, i) => 0.25 + Math.abs(Math.sin(i * 1.7)) * 0.6);
  const step = Math.max(1, Math.floor(data.length / bars));
  const list = Array.from({ length: bars }, (_, i) => data[Math.min(data.length - 1, i * step)] || 0.2);
  return (
    <div className="waveform" style={{ height, color }}>
      {list.map((v, i) => (
        <i key={i} style={{ height: `${Math.max(9, v * 100)}%`, opacity: i / bars <= progress ? 1 : 0.32 }} />
      ))}
    </div>
  );
}

export function StyleDrawer({ open, onClose, styles, onApply, onUseStyle }) {
  const [selected, setSelected] = useState(styles?.[0]?.id || 'cinematic');
  useEffect(() => { if (styles?.length) setSelected(styles[0].id); }, [open, styles]);
  const cur = styles?.find((s) => s.id === selected);
  return (
    <Drawer open={open} onClose={onClose} width={480} className="style-drawer">
      <div className="drawer-head">
        <div className="eyebrow"><Sparkles size={12} /> STYLE LIBRARY</div>
        <h3>风格模板</h3>
        <p>换一种讲法，同一段旅途就有了不同的情绪。</p>
      </div>
      <div className="drawer-scroll">
        <div className="style-list">
          {styles?.map((s) => (
            <button key={s.id} className={`style-card ${selected === s.id ? 'active' : ''}`} onClick={() => setSelected(s.id)}>
              <div className="style-card-img" style={{ backgroundImage: `url(${s.preview})` }}>
                <span className="style-card-wash" style={{ background: `linear-gradient(135deg, ${s.accent}33, transparent)` }} />
                <span className="style-card-check">{selected === s.id && <Check size={13} />}</span>
                <span className="style-card-name">{s.name}</span>
              </div>
              <div className="style-card-copy">
                <div className="style-card-en">{s.en}</div>
                <p>{s.tagline}</p>
                <div className="style-card-meta">
                  <span>{s.transitions.slice(0, 2).map((t) => ({ fade: '淡入淡出', dissolve: '叠化', slideleft: '左滑', wipeleft: '擦除', circleopen: '圆形展开' }[t])).join(' · ')}</span>
                  <span>{s.pace.toFixed(1)}s / 镜</span>
                </div>
              </div>
            </button>
          ))}
        </div>
        {cur && (
          <div className="style-note">
            <div className="style-note-title">这套风格会改变什么</div>
            <p>{cur.description}</p>
            <div className="style-swatch-row">
              <span><i style={{ background: cur.accent }} />{cur.accent.toUpperCase()}</span>
              <span>推荐配乐 · {cur.music === 'kyoto-dusk' ? '鸭川晚风' : cur.music === 'arashiyama' ? '岚山清晨' : cur.music === 'gion-night' ? '祇园夜灯' : '向北的雪'}</span>
            </div>
          </div>
        )}
      </div>
      <div className="drawer-foot">
        {onApply ? (
          <button className="btn primary wide" onClick={() => { onApply(selected); onClose(); }}>
            <Wand2 size={15} /> 套用到当前方案
          </button>
        ) : (
          <button className="btn primary wide" onClick={() => { onUseStyle?.(selected); onClose(); }}>
            <Sparkles size={15} /> 用这个风格新建旅行
          </button>
        )}
      </div>
    </Drawer>
  );
}

export function MusicDrawer({ open, onClose, music, currentId, onApply, onUploaded, notify }) {
  const [playing, setPlaying] = useState(null);
  const [uploading, setUploading] = useState(false);
  const audioRef = useRef(null);
  const uploadRef = useRef(null);
  useEffect(() => {
    if (!open) { audioRef.current?.pause(); setPlaying(null); }
    return () => audioRef.current?.pause();
  }, [open]);
  const uploadMusic = async (file) => {
    if (!file) return;
    if (file.size > 35 * 1024 * 1024) { notify?.('音乐文件请小于 35MB', 'error'); return; }
    setUploading(true);
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result);
        r.onerror = reject;
        r.readAsDataURL(file);
      });
      const res = await api('/api/music', { method: 'POST', body: { name: file.name, dataUrl } });
      notify?.('音乐已加入曲库，可直接套用', 'success');
      onUploaded?.(res.music);
    } catch (e) {
      notify?.(e.message, 'error');
    } finally { setUploading(false); }
  };

  const toggle = (m) => {
    if (!audioRef.current) {
      audioRef.current = new Audio();
      audioRef.current.loop = true;
      audioRef.current.volume = 0.6;
    }
    if (playing === m.id) {
      audioRef.current.pause();
      setPlaying(null);
    } else {
      audioRef.current.src = m.file;
      audioRef.current.play().catch(() => {});
      setPlaying(m.id);
    }
  };
  return (
    <Drawer open={open} onClose={onClose} width={480} className="music-drawer">
      <div className="drawer-head">
        <div className="eyebrow"><Music2 size={12} /> ORIGINAL SCORE</div>
        <h3>配乐库</h3>
        <p>内置四段原创配乐，也可以上传自己的 MP3 / WAV。</p>
        <button className="music-upload-btn" disabled={uploading} onClick={() => uploadRef.current?.click()}>
          <UploadCloud size={13} /> {uploading ? '正在导入…' : '上传我的音乐'}
        </button>
        <input ref={uploadRef} type="file" accept=".mp3,.wav,audio/mpeg,audio/wav" hidden onChange={(e) => { uploadMusic(e.target.files?.[0]); e.target.value = ''; }} />
      </div>
      <div className="drawer-scroll">
        <div className="music-list">
          {music?.map((m) => (
            <div key={m.id} className={`music-row ${currentId === m.id ? 'current' : ''}`}>
              <button className="music-play" onClick={() => toggle(m)}>
                {playing === m.id ? <Pause size={14} /> : <Play size={14} fill="currentColor" />}
              </button>
              <div className="music-main">
                <div className="music-title-row">
                  <span className="music-title">{m.title}</span>
                  {currentId === m.id && <span className="music-current">当前使用</span>}
                </div>
                <div className="music-sub">{m.mood} · {m.bpm} BPM · {fmtDuration(m.duration)}</div>
                <Waveform peaks={m.peaks} color={m.color} height={22} bars={52} progress={playing === m.id ? 0.55 : 0.2} />
              </div>
              {onApply ? (
                <button className={`btn tiny ${currentId === m.id ? 'disabled' : 'ghost'}`} disabled={currentId === m.id} onClick={() => { onApply(m.id); onClose(); }}>
                  {currentId === m.id ? '使用中' : '套用'}
                </button>
              ) : <span className="music-hint">在工作台内套用</span>}
            </div>
          ))}
        </div>
        <div className="drawer-note">
          <Music2 size={13} />
          支持上传自有音乐（MP3 / WAV）与字体（TTF / OTF），上传即视为你拥有相应使用权。
        </div>
      </div>
    </Drawer>
  );
}

import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';

const MOTION = {
  'zoom-in': (p) => ({ scale: 1.02 + 0.085 * p, x: 0, y: 0 }),
  'zoom-out': (p) => ({ scale: 1.105 - 0.085 * p, x: 0, y: 0 }),
  'pan-right': (p) => ({ scale: 1.1, x: (p - 0.5) * 0.045, y: 0 }),
  'pan-left': (p) => ({ scale: 1.1, x: (0.5 - p) * 0.045, y: 0 }),
  'pan-up': (p) => ({ scale: 1.1, x: 0, y: (0.5 - p) * 0.04 }),
  'pan-down': (p) => ({ scale: 1.1, x: 0, y: (p - 0.5) * 0.04 }),
};

function font(size, family = 'sans', weight = 400) {
  const f = family === 'serif'
    ? '"STZhongsong","Songti SC","SimSun",serif'
    : family === 'sans'
      ? '"Microsoft YaHei","PingFang SC","Segoe UI",sans-serif'
      : `"${family}","Microsoft YaHei","PingFang SC",sans-serif`;
  return `${weight} ${size}px ${f}`;
}

function drawSpaced(ctx, text, x, y, opts) {
  const { size = 30, color = '#f4efe6', spacing = 2, align = 'center', family = 'sans', weight = 400, alpha = 1, stroke = 0, strokeColor = 'rgba(0,0,0,.55)', shadow = 0 } = opts;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = font(size, family, weight);
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  if (shadow) { ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = shadow; ctx.shadowOffsetY = 2; }
  const chars = [...String(text)];
  const widths = chars.map((c) => ctx.measureText(c).width);
  const total = widths.reduce((a, b) => a + b, 0) + spacing * Math.max(0, chars.length - 1);
  let cx = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
  for (let i = 0; i < chars.length; i++) {
    if (chars[i] !== ' ') {
      if (stroke) { ctx.lineWidth = stroke; ctx.strokeStyle = strokeColor; ctx.strokeText(chars[i], cx, y); }
      ctx.fillText(chars[i], cx, y);
    }
    cx += widths[i] + spacing;
  }
  ctx.restore();
  return total;
}

function wrapLines(ctx, text, maxWidth, size, family = 'sans') {
  ctx.save();
  ctx.font = font(size, family);
  const chars = [...String(text)];
  const lines = [];
  let line = '';
  for (const ch of chars) {
    const next = line + ch;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = ch;
    } else line = next;
  }
  if (line) lines.push(line);
  ctx.restore();
  return lines;
}

function drawMedia(ctx, media, source, W, H, clip, local, alpha = 1) {
  const p = Math.max(0, Math.min(1, local / Math.max(0.001, clip.duration)));
  const motion = media.type === 'video' ? { scale: 1.02, x: 0, y: 0 } : (MOTION[clip.motion] || MOTION['zoom-in'])(p);
  let iw = source?.videoWidth || source?.naturalWidth || media.width || 16;
  let ih = source?.videoHeight || source?.naturalHeight || media.height || 9;
  if (!iw || !ih) { iw = W; ih = H; }
  const s = Math.max(W / iw, H / ih) * motion.scale;
  const dw = iw * s;
  const dh = ih * s;
  const dx = (W - dw) / 2 + motion.x * W;
  const dy = (H - dh) / 2 + motion.y * H;
  ctx.globalAlpha = alpha;
  try { ctx.drawImage(source, dx, dy, dw, dh); } catch {}
  ctx.globalAlpha = 1;
}

export default forwardRef(function Player({ project, plan, playing, onPlayingChange, onTime, loopClipId, showText = true, musicTracks = [] }, ref) {
  const canvasRef = useRef(null);
  const wrapRef = useRef(null);
  const audioRef = useRef(null);
  const timeRef = useRef(0);
  const playingRef = useRef(playing);
  const rafRef = useRef(0);
  const lastTick = useRef(0);
  const lastReport = useRef(0);
  const imagesRef = useRef(new Map());
  const videosRef = useRef(new Map());
  const planRef = useRef(plan);
  const playingPropRef = useRef(playing);
  const [ready, setReady] = useState(false);

  const mediaMap = React.useMemo(() => Object.fromEntries(project.media.map((m) => [m.id, m])), [project.media]);
  const W = plan.size?.width || (plan.ratio === '9:16' ? 1080 : 1920);
  const H = plan.size?.height || (plan.ratio === '9:16' ? 1920 : 1080);
  const total = plan.totalDuration;

  useEffect(() => { planRef.current = plan; }, [plan]);
  useEffect(() => { playingPropRef.current = playing; playingRef.current = playing; }, [playing]);

  const emitTime = (t, force = false) => {
    const now = performance.now();
    if (force || now - lastReport.current > 95) {
      lastReport.current = now;
      onTime?.(Math.min(total, Math.max(0, t)));
    }
  };

  const seek = (t, { silent = false } = {}) => {
    const next = Math.min(total, Math.max(0, t));
    timeRef.current = next;
    if (audioRef.current && Number.isFinite(audioRef.current.duration)) {
      try { audioRef.current.currentTime = next % audioRef.current.duration; } catch {}
    }
    for (const [id, v] of videosRef.current) {
      const clip = planRef.current.clips.find((c) => c.mediaId === id && next >= c.start - 0.05 && next <= c.end + 0.2);
      if (clip) {
        try { v.currentTime = Math.max(0, (clip.sourceStart || 0) + Math.max(0, next - clip.start)); } catch {}
      }
    }
    if (!silent) emitTime(next, true);
    draw();
  };

  useImperativeHandle(ref, () => ({
    seek,
    play: () => { if (timeRef.current >= total - 0.03) timeRef.current = 0; onPlayingChange?.(true); },
    pause: () => onPlayingChange?.(false),
    toggle: () => onPlayingChange?.(!playingRef.current),
    getTime: () => timeRef.current,
    isPlaying: () => playingRef.current,
  }), [total, onPlayingChange]);

  // prepare media elements
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    imagesRef.current = new Map();
    for (const m of project.media) {
      const img = new Image();
      img.decoding = 'async';
      img.src = m.preview || m.thumb || m.file;
      imagesRef.current.set(m.id, img);
    }
    const vids = new Map();
    const created = [];
    for (const m of project.media.filter((x) => x.type === 'video')) {
      const v = document.createElement('video');
      v.src = m.file;
      v.muted = true;
      v.playsInline = true;
      v.preload = 'auto';
      v.loop = false;
      v.crossOrigin = 'anonymous';
      v.style.cssText = 'position:absolute;width:1px;height:1px;opacity:0;pointer-events:none;left:-10px;top:-10px';
      wrap.appendChild(v);
      vids.set(m.id, v);
      created.push(v);
    }
    videosRef.current = vids;
    setReady(false);
    const t = setTimeout(() => setReady(true), 80);
    return () => {
      clearTimeout(t);
      for (const v of created) { v.pause(); v.removeAttribute('src'); v.load(); v.remove(); }
      videosRef.current = new Map();
    };
  }, [project.id, plan.id]);

  // music source
  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    const track = plan.musicId;
    if (a.dataset.track === track) return;
    a.dataset.track = track;
    const found = musicTracks.find((m) => m.id === track);
    a.src = found?.file || `/media/music/${track}.mp3`;
    a.load();
    a.currentTime = 0;
  }, [plan.musicId, musicTracks]);

  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    if (playing) {
      const p = a.play();
      if (p?.catch) p.catch(() => {});
    } else a.pause();
  }, [playing]);

  useEffect(() => {
    if (playing) {
      const a = audioRef.current;
      if (a && Number.isFinite(a.duration)) {
        try { a.currentTime = timeRef.current % a.duration; } catch {}
      }
    }
  }, [playing]);

  // main render loop
  useEffect(() => {
    let stopped = false;
    const loop = (now) => {
      if (stopped) return;
      const dt = lastTick.current ? Math.min(0.12, (now - lastTick.current) / 1000) : 0;
      lastTick.current = now;
      let t = timeRef.current;
      if (playingPropRef.current) {
        t += dt;
        const lp = loopClipId ? plan.clips.find((c) => c.id === loopClipId) : null;
        if (lp && t >= lp.end - 0.04) {
          t = lp.start + 0.02;
          seek(t, { silent: true });
        }
        if (t >= total) {
          t = total;
          timeRef.current = t;
          playingRef.current = false;
          playingPropRef.current = false;
          onPlayingChange?.(false);
          audioRef.current?.pause();
          emitTime(t, true);
        } else {
          timeRef.current = t;
          if (Math.floor(t * 10) !== Math.floor(lastReport.current)) emitTime(t);
        }
      }
      draw();
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => { stopped = true; cancelAnimationFrame(rafRef.current); };
  }, [plan, total, loopClipId, onPlayingChange]);

  // sync video playback
  useEffect(() => {
    const sync = () => {
      const t = timeRef.current;
      for (const [id, v] of videosRef.current) {
        const active = plan.clips.find((c) => c.mediaId === id && t >= c.start - 0.15 && t <= c.end + 0.15);
        if (!active) { if (!v.paused) v.pause(); continue; }
        const desired = Math.max(0, (active.sourceStart || 0) + Math.max(0, t - active.start));
        if (Math.abs(v.currentTime - desired) > 0.28 || v.readyState < 2) {
          try { v.currentTime = desired; } catch {}
        }
        if (playingRef.current) {
          if (v.paused) { const p = v.play(); if (p?.catch) p.catch(() => {}); }
        } else if (!v.paused) v.pause();
      }
    };
    const timer = setInterval(sync, 120);
    return () => clearInterval(timer);
  }, [plan]);

  const draw = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const t = timeRef.current;
    const p = planRef.current;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#050607';
    ctx.fillRect(0, 0, W, H);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    // active clip
    let idx = 0;
    for (let i = 0; i < p.clips.length; i++) if (t >= p.clips[i].start) idx = i;
    const clip = p.clips[idx];
    if (!clip) return;
    const prev = idx > 0 ? p.clips[idx - 1] : null;
    const trans = clip.transition || { duration: 0 };
    const inTrans = prev && t < clip.start + trans.duration;
    const local = Math.max(0, t - clip.start);

    const paintClip = (c, localTime, mode = 'full', alpha = 1) => {
      const m = mediaMap[c.mediaId];
      if (!m) return;
      let src = imagesRef.current.get(m.id);
      if (m.type === 'video') {
        const v = videosRef.current.get(m.id);
        if (v && v.readyState >= 2) src = v;
        else src = imagesRef.current.get(m.id);
      }
      if (!src) return;
      ctx.save();
      ctx.filter = 'contrast(1.03) saturate(1.06)';
      if (mode === 'slide-left') ctx.translate(-W * (1 - alpha), 0);
      if (mode === 'slide-in') ctx.translate(W * (1 - alpha), 0);
      drawMedia(ctx, m, src, W, H, c, localTime, mode === 'slide-in' ? Math.min(1, alpha * 1.6) : 1);
      ctx.filter = 'none';
      ctx.restore();
    };

    if (inTrans) {
      const tp = Math.min(1, Math.max(0, (t - clip.start) / Math.max(0.01, trans.duration)));
      const prevLocal = Math.max(0, t - prev.start);
      if (trans.type === 'slideleft') {
        ctx.save(); ctx.translate(-W * tp, 0); paintClip(prev, prevLocal); ctx.restore();
        ctx.save(); ctx.translate(W * (1 - tp), 0); paintClip(clip, local); ctx.restore();
      } else if (trans.type === 'wipeleft') {
        paintClip(prev, prevLocal);
        ctx.save();
        ctx.beginPath();
        ctx.rect(W * (1 - tp), 0, W * tp, H);
        ctx.clip();
        paintClip(clip, local);
        ctx.restore();
      } else if (trans.type === 'circleopen') {
        paintClip(prev, prevLocal);
        ctx.save();
        ctx.beginPath();
        const r = Math.hypot(W, H) * tp;
        ctx.arc(W / 2, H / 2, r, 0, Math.PI * 2);
        ctx.clip();
        paintClip(clip, local);
        ctx.restore();
      } else {
        paintClip(prev, prevLocal);
        paintClip(clip, local, 'fade', tp);
      }
    } else {
      paintClip(clip, local);
    }

    const titleEnd = p.titleCard?.enabled !== false ? Math.min(p.titleCard?.duration || 3.2, total * 0.3) : 0;
    const endDur = p.endCard?.enabled !== false ? Math.min(p.endCard?.duration || 3.4, total * 0.28) : 0;
    const endStart = total - endDur;

    if (showText && titleEnd > 0 && t < titleEnd + 0.05) {
      const a = Math.min(1, Math.max(0, (titleEnd - t) / 0.7));
      ctx.save();
      ctx.fillStyle = `rgba(0,0,0,${0.48 * a})`;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
      const cx = W / 2;
      const cy = H * 0.465;
      const to = { ...project, destinationEn: project.destinationEn };
      drawSpaced(ctx, `${(to.destinationEn || project.destination || '').toUpperCase()}  ·  ${project.countryEn || 'TRAVEL'}`, cx, cy - 196, { size: W === 1080 ? 21 : 19, color: '#e2c79d', spacing: 10, alpha: a });
      drawSpaced(ctx, project.title, cx, cy, { size: W === 1080 ? 112 : 98, family: 'serif', color: '#fffdf7', spacing: 12, alpha: a, shadow: 24 });
      drawSpaced(ctx, `${project.startDate.replaceAll('-', '.')}  —  ${project.endDate.replaceAll('-', '.')}`, cx, cy + 176, { size: W === 1080 ? 23 : 21, color: '#e9dcc7', spacing: 5, alpha: a * 0.92 });
      drawSpaced(ctx, '旅 忆 导 演  ·  旅 行 影 片', cx, cy + 236, { size: W === 1080 ? 17 : 15, color: '#d8c6a8', spacing: 8, alpha: a * 0.8 });
    }

    if (showText && endDur > 0 && t >= endStart) {
      const a = Math.min(1, (t - endStart) / 0.55, Math.max(0, (total - t) / 0.45));
      ctx.save();
      ctx.fillStyle = `rgba(0,0,0,${0.56 * a})`;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
      const cx = W / 2;
      const cy = H * 0.47;
      drawSpaced(ctx, '旅 忆 导 演', cx, H * 0.42, { size: W === 1080 ? 19 : 17, color: '#d8c6a8', spacing: 9, alpha: a * 0.9 });
      drawSpaced(ctx, p.endLine || '把旅途，剪成一部电影', cx, cy, { size: W === 1080 ? 78 : 72, family: 'serif', color: '#fffdf7', spacing: 6, alpha: a, shadow: 18 });
      drawSpaced(ctx, `${project.title}  ·  ${project.startDate.replaceAll('-', '.')} — ${project.endDate.replaceAll('-', '.')}`, cx, cy + (W === 1080 ? 176 : 148), { size: W === 1080 ? 23 : 21, color: '#e9dcc7', spacing: 4, alpha: a * 0.9 });
    }

    if (showText && t >= titleEnd + 0.15 && t < endStart - 0.1) {
      const labelStart = clip.start + 0.18;
      const labelEnd = Math.min(clip.end - 0.1, labelStart + 2.7);
      if (clip.label?.enabled && t >= labelStart && t <= labelEnd) {
        const a = Math.min(1, (t - labelStart) / 0.24, (labelEnd - t) / 0.32);
        const size = W === 1080 ? 30 : 27;
        ctx.save();
        ctx.font = font(size, p.captionStyle?.fontFamily || 'sans');
        const text = `${clip.label.location}  ·  ${clip.label.date}`;
        const width = ctx.measureText(text).width + 22 + 2.4 * Math.max(0, [...text].length - 1);
        const x = W === 1080 ? 54 : 70;
        const y = W === 1080 ? 132 : 76;
        ctx.globalAlpha = a;
        ctx.fillStyle = 'rgba(0,0,0,.55)';
        const rr = 3;
        const w = width + 32;
        const h = size + 20;
        ctx.beginPath();
        ctx.moveTo(x, y - h / 2 + rr);
        ctx.arcTo(x, y - h / 2, x + rr, y - h / 2, rr);
        ctx.lineTo(x + w - rr, y - h / 2);
        ctx.arcTo(x + w, y - h / 2, x + w, y - h / 2 + rr, rr);
        ctx.lineTo(x + w, y + h / 2 - rr);
        ctx.arcTo(x + w, y + h / 2, x + w - rr, y + h / 2, rr);
        ctx.lineTo(x + rr, y + h / 2);
        ctx.arcTo(x, y + h / 2, x, y + h / 2 - rr, rr);
        ctx.closePath();
        ctx.fill();
        drawSpaced(ctx, text, x + 16, y + 1, { size, family: p.captionStyle?.fontFamily || 'sans', color: '#f4efe6', spacing: 2.4, align: 'left', alpha: a });
        ctx.restore();
      }

      if (clip.caption?.enabled && clip.caption.text) {
        const cs = clip.start + Math.min(0.62, clip.duration * 0.18);
        const ce = Math.min(clip.end - 0.5, endStart - 0.15);
        if (t >= cs && t <= ce) {
          const a = Math.min(1, (t - cs) / 0.3, (ce - t) / 0.32);
          const size = p.captionStyle?.fontSize || (W === 1080 ? 46 : 42);
          const maxW = W * 0.78;
          const lines = wrapLines(ctx, clip.caption.text, maxW, size, p.captionStyle?.fontFamily || 'sans');
          const pos = p.captionStyle?.position || 'bottom';
          const baseY = pos === 'top' ? (W === 1080 ? 250 : 170) : pos === 'center' ? H / 2 + (W === 1080 ? 80 : 50) : H - (W === 1080 ? 230 : 118);
          const lh = size * 1.5;
          const startY = baseY - ((lines.length - 1) * lh) / 2;
          const strokeOn = p.captionStyle?.stroke !== false;
          lines.forEach((line, li) => {
            drawSpaced(ctx, line, W / 2, startY + li * lh, {
              size, family: p.captionStyle?.fontFamily || 'sans', color: '#fbf7ef', spacing: 0.4, alpha: a,
              stroke: strokeOn ? Math.max(2, size * 0.07) : 0, strokeColor: 'rgba(0,0,0,.55)',
            });
          });
        }
      }
    }
  };

  return (
    <div className="player-wrap" ref={wrapRef}>
      <canvas ref={canvasRef} width={W} height={H} className="film-canvas" />
      <audio ref={audioRef} preload="auto" loop />
      {!ready && <div className="player-loading"><span /></div>}
      <div className="player-grain" />
    </div>
  );
});

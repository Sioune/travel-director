import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(HERE);
const FONT_MAP = {
  'Microsoft YaHei': 'Microsoft YaHei',
  STZhongsong: 'STZhongsong',
  SimSun: 'SimSun',
  KaiTi: 'KaiTi',
  'Microsoft YaHei UI': 'Microsoft YaHei UI',
};

function assColor(hex, alpha = '00') {
  const h = hex.replace('#', '');
  return `&H${alpha}${h.slice(4, 6)}${h.slice(2, 4)}${h.slice(0, 2)}`.toUpperCase();
}

function assTime(sec) {
  const t = Math.max(0, sec);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = Math.floor(t % 60);
  const cs = Math.floor((t - Math.floor(t)) * 100);
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function esc(text = '') {
  return String(text).replace(/\\/g, '\\\\').replace(/\{/g, '\\{').replace(/\}/g, '\\}').replace(/\r?\n/g, '\\N');
}

export function buildAss(project, plan) {
  const W = plan.size?.width || (plan.ratio === '9:16' ? 1080 : 1920);
  const H = plan.size?.height || (plan.ratio === '9:16' ? 1920 : 1080);
  const vertical = plan.ratio === '9:16';
  const accent = plan.accent || '#d8a25e';
  const font = FONT_MAP[plan.captionStyle?.fontFamily] || plan.captionStyle?.fontFamily || 'Microsoft YaHei';
  const titleFont = FONT_MAP[plan.titleFont] || 'STZhongsong';
  const capSize = Math.round((plan.captionStyle?.fontSize || 42) * (vertical ? 1.04 : 1));
  const outline = plan.captionStyle?.stroke === false ? 0 : 3;
  const marginX = vertical ? 78 : 96;
  const labelY = vertical ? 132 : 76;
  const capPos = plan.captionStyle?.position || 'bottom';
  const capY = capPos === 'top' ? (vertical ? 250 : 170) : capPos === 'center' ? Math.round(H / 2 + (vertical ? 80 : 50)) : H - (vertical ? 230 : 118);

  const lines = [];
  const titleEnd = plan.titleCard?.enabled !== false ? Math.min(plan.titleCard?.duration || 3.2, plan.totalDuration * 0.3) : 0;
  const endDur = plan.endCard?.enabled !== false ? Math.min(plan.endCard?.duration || 3.4, plan.totalDuration * 0.28) : 0;
  const endStart = plan.totalDuration - endDur;
  lines.push('[Script Info]');
  lines.push('ScriptType: v4.00+');
  lines.push(`PlayResX: ${W}`);
  lines.push(`PlayResY: ${H}`);
  lines.push('WrapStyle: 0');
  lines.push('ScaledBorderAndShadow: yes');
  lines.push('YCbCr Matrix: TV.709');
  lines.push('');
  lines.push('[V4+ Styles]');
  lines.push('Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding');
  lines.push(`Style: Corner,${font},${vertical ? 30 : 27},${assColor('#f4efe6')},${assColor('#f4efe6')},${assColor('#000000', '6e')},${assColor('#000000', '78')},0,0,0,0,100,100,2.4,0,3,10,0,7,0,0,0,1`);
  lines.push(`Style: Cap,${font},${capSize},${assColor('#fbf7ef')},${assColor('#fbf7ef')},${assColor('#000000', '60')},${assColor('#000000', '60')},0,0,0,0,100,100,0.4,0,1,${outline},1.2,2,${marginX},${marginX},0,1`);
  lines.push(`Style: Title,${titleFont},${vertical ? 104 : 96},${assColor('#faf3e6')},${assColor('#faf3e6')},${assColor('#000000', '60')},${assColor('#000000', '00')},0,0,0,0,100,100,8,0,1,0,2,5,${marginX},${marginX},0,1`);
  lines.push(`Style: Sub,${font},${vertical ? 28 : 24},${assColor('#e7d9c2')},${assColor('#e7d9c2')},${assColor('#000000', '60')},${assColor('#000000', '00')},0,0,0,0,100,100,7,0,1,0,1,5,${marginX},${marginX},0,1`);
  lines.push(`Style: EndTitle,${titleFont},${vertical ? 78 : 72},${assColor('#fbf5e9')},${assColor('#fbf5e9')},${assColor('#000000', '60')},${assColor('#000000', '00')},0,0,0,0,100,100,4,0,1,0,2,5,${marginX},${marginX},0,1`);
  lines.push('');
  lines.push('[Events]');
  lines.push('Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text');

  for (const clip of plan.clips) {
    if (clip.label?.enabled) {
      const start = Math.max(clip.start + 0.18, titleEnd + 0.25);
      const end = Math.min(clip.end - 0.1, start + 2.7, endStart - 0.15);
      if (end > start + 0.3) {
        lines.push(`Dialogue: 0,${assTime(start)},${assTime(end)},Corner,,0,0,0,,{\\an7\\pos(${vertical ? 54 : 70},${labelY})\\fad(240,320)}${esc(clip.label.location)}  ·  ${esc(clip.label.date)}`);
      }
    }
    if (clip.caption?.enabled && clip.caption.text) {
      const start = Math.max(clip.start + Math.min(0.62, clip.duration * 0.18), titleEnd + 0.45);
      const end = Math.min(clip.end - Math.min(0.5, clip.duration * 0.14), endStart - 0.15);
      if (end > start + 0.5) {
        lines.push(`Dialogue: 1,${assTime(start)},${assTime(end)},Cap,,0,0,0,,{\\an2\\pos(${W / 2},${capY})\\fad(300,320)}${esc(clip.caption.text)}`);
      }
    }
  }

  if (titleEnd > 0) {
    const d = titleEnd;
    const cx = W / 2;
    const cy = vertical ? H * 0.465 : H * 0.47;
    lines.push(`Dialogue: 3,0.12,${assTime(d)},EndTitle,,0,0,0,,{\\an7\\pos(0,0)\\p1\\bord0\\shad0\\1c&H000000&\\1a&H58&}m 0 0 l ${W} 0 ${W} ${H} 0 ${H}{\\p0}`);
    lines.push(`Dialogue: 3,0.4,${assTime(d)},Sub,,0,0,0,,{\\an5\\pos(${cx},${cy - (vertical ? 196 : 168)})\\fad(700,600)\\fsp(10)\\fs${vertical ? 21 : 19}\\c${assColor('#e2c79d')}}${esc((project.destinationEn || project.destination || '').toUpperCase())}  ·  ${esc(project.countryEn || 'TRAVEL')}`);
    lines.push(`Dialogue: 3,0.45,${assTime(d)},Title,,0,0,0,,{\\an5\\pos(${cx},${cy})\\fad(800,650)\\fsp(12)\\fs${vertical ? 112 : 98}}${esc(project.title)}`);
    lines.push(`Dialogue: 3,0.65,${assTime(d)},Sub,,0,0,0,,{\\an5\\pos(${cx},${cy + (vertical ? 176 : 150)})\\fad(800,650)\\fsp(5)\\fs${vertical ? 23 : 21}\\c${assColor('#e9dcc7')}}${esc(project.startDate.replaceAll('-', '.'))}  —  ${esc(project.endDate.replaceAll('-', '.'))}`);
    lines.push(`Dialogue: 3,0.8,${assTime(d)},Sub,,0,0,0,,{\\an5\\pos(${cx},${cy + (vertical ? 236 : 202)})\\fad(800,650)\\fsp(8)\\fs${vertical ? 17 : 15}\\c${assColor('#d8c6a8')}}旅 忆 导 演  ·  旅 行 影 片`);
  }

  if (endDur > 0) {
    const d = endDur;
    const start = endStart;
    lines.push(`Dialogue: 4,${assTime(start)},${assTime(plan.totalDuration)},EndTitle,,0,0,0,,{\\an7\\pos(0,0)\\p1\\bord0\\shad0\\1c&H000000&\\1a&H50&}m 0 0 l ${W} 0 ${W} ${H} 0 ${H}{\\p0}`);
    lines.push(`Dialogue: 5,${assTime(start + 0.3)},${assTime(plan.totalDuration - 0.08)},Sub,,0,0,0,,{\\an5\\pos(${W / 2},${H * 0.42})\\fad(500,500)\\fsp(9)\\fs${vertical ? 19 : 17}\\c${assColor('#d8c6a8')}}旅 忆 导 演`);
    lines.push(`Dialogue: 5,${assTime(start + 0.35)},${assTime(plan.totalDuration - 0.08)},EndTitle,,0,0,0,,{\\an5\\pos(${W / 2},${H * 0.47})\\fad(500,500)\\fsp(6)}${esc(plan.endLine || '把旅途，剪成一部电影')}`);
    lines.push(`Dialogue: 5,${assTime(start + 0.55)},${assTime(plan.totalDuration - 0.08)},Sub,,0,0,0,,{\\an5\\pos(${W / 2},${H * 0.47 + (vertical ? 176 : 148)})\\fad(500,500)\\fsp(4)\\fs${vertical ? 23 : 21}}${esc(project.title)}  ·  ${esc(project.startDate.replaceAll('-', '.'))} — ${esc(project.endDate.replaceAll('-', '.'))}`);
  }

  return { content: lines.join('\n'), W, H };
}

function mediaPath(file) {
  if (file.startsWith('/media/')) return path.join(ROOT, 'public', file);
  if (file.startsWith('/uploads/')) return path.join(ROOT, 'data', file);
  return path.join(ROOT, 'public', file);
}

function zoompanExpr(motion, frames) {
  const f = Math.max(1, frames);
  switch (motion) {
    case 'zoom-in':
      return { z: "min(zoom+0.00075,1.12)", x: 'iw/2-(iw/zoom/2)', y: 'ih/2-(ih/zoom/2)' };
    case 'zoom-out':
      return { z: "max(zoom-0.00075,1.0)", x: 'iw/2-(iw/zoom/2)', y: 'ih/2-(ih/zoom/2)' };
    case 'pan-right':
      return { z: '1.10', x: `(iw-iw/zoom)*min(on/${f},1)`, y: 'ih/2-(ih/zoom/2)' };
    case 'pan-left':
      return { z: '1.10', x: `(iw-iw/zoom)*(1-min(on/${f},1))`, y: 'ih/2-(ih/zoom/2)' };
    case 'pan-up':
      return { z: '1.10', x: 'iw/2-(iw/zoom/2)', y: `(ih-ih/zoom)*(1-min(on/${f},1))` };
    case 'pan-down':
      return { z: '1.10', x: 'iw/2-(iw/zoom/2)', y: `(ih-ih/zoom)*min(on/${f},1)` };
    default:
      return { z: '1.06', x: 'iw/2-(iw/zoom/2)', y: 'ih/2-(ih/zoom/2)' };
  }
}

export function buildCommand(project, plan, mediaMap, opts) {
  const { outPath, assName, renderDir } = opts;
  const W = plan.size.width, H = plan.size.height;
  const fps = 30;
  const inputs = [];
  const filters = [];
  const clip = plan.clips;

  for (let i = 0; i < clip.length; i++) {
    const c = clip[i];
    const m = mediaMap[c.mediaId];
    if (!m) throw new Error(`素材缺失：${c.mediaId}`);
    const p = mediaPath(m.file);
    if (m.type === 'video') {
      inputs.push('-ss', String(c.sourceStart || 0), '-t', String(c.duration + 0.2), '-i', p);
      filters.push(`[${i}:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},fps=${fps},setsar=1,settb=AVTB,trim=duration=${c.duration},setpts=PTS-STARTPTS[v${i}]`);
    } else {
      inputs.push('-loop', '1', '-framerate', String(fps), '-t', String(c.duration + 0.4), '-i', p);
      const z = zoompanExpr(c.motion, Math.round(c.duration * fps));
      filters.push(`[${i}:v]scale=${Math.round(W * 1.25)}:${Math.round(H * 1.25)}:force_original_aspect_ratio=increase,crop=${Math.round(W * 1.25)}:${Math.round(H * 1.25)},zoompan=z='${z.z}':x='${z.x}':y='${z.y}':d=1:s=${W}x${H}:fps=${fps},setsar=1,settb=AVTB,trim=duration=${c.duration},setpts=PTS-STARTPTS[v${i}]`);
    }
  }

  const audioLabels = [];
  for (let i = 0; i < clip.length; i++) {
    const c = clip[i];
    const m = mediaMap[c.mediaId];
    if (m?.type === 'video' && m.hasAudio) {
      const delay = Math.round(c.start * 1000);
      const delayFilter = delay > 0 ? `adelay=${delay}|${delay}` : 'anull';
      filters.push(`[${i}:a]atrim=0:${c.duration},asetpts=PTS-STARTPTS,volume=0.22,${delayFilter},aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[a${i}]`);
      audioLabels.push(`[a${i}]`);
    }
  }

  let current = 'v0';
  filters.push(`[v0]fade=t=in:st=0:d=0.8[v0f]`);
  current = 'v0f';
  for (let i = 1; i < clip.length; i++) {
    const c = clip[i];
    const tr = c.transition || { type: 'fade', duration: 0.5 };
    const name = tr.type === 'dissolve' ? 'dissolve' : tr.type;
    const label = i === clip.length - 1 ? 'vfinal0' : `x${i}`;
    filters.push(`[${current}][v${i}]xfade=transition=${name}:duration=${tr.duration}:offset=${c.start}[${label}]`);
    current = label;
  }
  const total = plan.totalDuration;
  filters.push(`[${current}]fade=t=out:st=${Math.max(0, total - 0.9)}:d=0.9,eq=contrast=1.03:saturation=1.06:gamma=0.99,unsharp=5:5:0.3:5:5:0.0,ass=filename=${assName}:fontsdir=fonts[vout]`);

  const musicIndex = clip.length;
  const music = mpath(project, plan, opts);
  inputs.push('-stream_loop', '-1', '-i', music);
  const fadeStart = Math.max(0, total - 2.2);
  const musicFilter = `[${musicIndex}:a]atrim=0:${(total + 0.2).toFixed(2)},asetpts=PTS-STARTPTS,volume=0.82,afade=t=in:st=0:d=1.2,afade=t=out:st=${fadeStart.toFixed(2)}:d=2.2[music]`;
  filters.push(musicFilter);
  if (audioLabels.length) {
    let amb = audioLabels[0];
    if (audioLabels.length > 1) {
      filters.push(`${audioLabels.join('')}amix=inputs=${audioLabels.length}:duration=longest:dropout_transition=0:normalize=0[amb]`);
      amb = '[amb]';
    }
    filters.push(`${amb}asplit=2[amb1][amb2]`);
    filters.push(`[music][amb1]sidechaincompress=threshold=0.02:ratio=4:attack=20:release=420:makeup=1[mduck]`);
    filters.push(`[mduck][amb2]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11,alimiter=limit=0.95,aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[aout]`);
  } else {
    filters.push(`[music]loudnorm=I=-16:TP=-1.5:LRA=11,alimiter=limit=0.95,aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[aout]`);
  }

  const args = [
    '-y', '-hide_banner', '-loglevel', 'error',
    ...inputs,
    '-filter_complex', filters.join(';'),
    '-map', '[vout]', '-map', '[aout]',
    '-t', String(total),
    '-r', String(fps), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18',
    '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000',
    '-movflags', '+faststart', outPath,
  ];
  return { args, total };
}

function prepareFonts(renderDir) {
  const dir = path.join(renderDir, 'fonts');
  fs.mkdirSync(dir, { recursive: true });
  const src = path.join(ROOT, 'public', 'media', 'fonts');
  try {
    for (const f of fs.readdirSync(src)) {
      if (/\.(ttf|otf|ttc)$/i.test(f)) fs.copyFileSync(path.join(src, f), path.join(dir, f));
    }
  } catch {}
}

function mpath(project, plan, opts) {
  const m = opts.musicMap[plan.musicId] || Object.values(opts.musicMap)[0];
  return path.join(ROOT, 'public', m.file);
}

export async function renderPlan(project, plan, mediaMap, opts) {
  const renderDir = path.dirname(opts.outPath);
  fs.mkdirSync(renderDir, { recursive: true });
  const ass = buildAss(project, plan);
  const assName = 'job.ass';
  fs.writeFileSync(path.join(renderDir, assName), ass.content, 'utf8');
  const { args, total } = buildCommand(project, plan, mediaMap, { ...opts, assName, renderDir });

  return new Promise((resolve, reject) => {
    const ff = spawn('ffmpeg', args, { cwd: renderDir });
    let err = '';
    let last = 0;
    ff.stderr.on('data', (d) => { err += d.toString(); });
    const started = Date.now();
    ff.stdout.on('data', () => {});
    // progress is emitted on stdout via -progress only if requested; use stderr stats instead.
    const timer = setInterval(() => {
      try {
        const st = fs.statSync(opts.outPath);
        if (st.size > 0) {
          last = st.size;
        }
      } catch {}
    }, 1000);
    ff.on('error', (e) => { clearInterval(timer); reject(e); });
    ff.on('close', (code) => {
      clearInterval(timer);
      if (code === 0) resolve({ total, elapsed: (Date.now() - started) / 1000 });
      else reject(new Error(err.slice(-1200) || `ffmpeg exited ${code}`));
    });
  });
}

export function buildRenderArgsWithProgress(project, plan, mediaMap, opts) {
  const renderDir = path.dirname(opts.outPath);
  fs.mkdirSync(renderDir, { recursive: true });
  const ass = buildAss(project, plan);
  fs.writeFileSync(path.join(renderDir, 'job.ass'), ass.content, 'utf8');
  prepareFonts(renderDir);
  const { args, total } = buildCommand(project, plan, mediaMap, { ...opts, assName: 'job.ass', renderDir });
  return { args: [...args.slice(0, 1), '-progress', 'pipe:1', '-nostats', ...args.slice(1)], total, renderDir };
}

export async function runRender(project, plan, mediaMap, opts, onProgress) {
  const { args, total, renderDir } = buildRenderArgsWithProgress(project, plan, mediaMap, opts);
  return new Promise((resolve, reject) => {
    const ff = spawn('ffmpeg', args, { cwd: renderDir });
    let err = '';
    let buf = '';
    const started = Date.now();
    ff.stdout.on('data', (d) => {
      buf += d.toString();
      const lines = buf.split('\n');
      buf = lines.pop() || '';
      for (const line of lines) {
        const [k, v] = line.split('=');
        if (!k || !v) continue;
        if (k === 'out_time_us' || k === 'out_time_ms') {
          const sec = Number(v) / 1_000_000;
          if (Number.isFinite(sec) && sec > 0) {
            const pct = Math.min(0.97, sec / total);
            const elapsed = (Date.now() - started) / 1000;
            const eta = pct > 0.02 ? Math.max(0, elapsed / pct - elapsed) : null;
            onProgress?.({ progress: pct, eta, seconds: sec, total });
          }
        }
      }
    });
    ff.stderr.on('data', (d) => { err += d.toString(); });
    ff.on('error', reject);
    ff.on('close', (code) => {
      if (code === 0) {
        onProgress?.({ progress: 1, eta: 0, seconds: total, total });
        resolve({ elapsed: (Date.now() - started) / 1000, total });
      } else {
        reject(new Error(err.slice(-1600) || `ffmpeg exited ${code}`));
      }
    });
  });
}

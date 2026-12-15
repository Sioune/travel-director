import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { pythonAnalysis, normalizeAnalysis } from './analysis.mjs';
import { reverseGeocode } from './geocode.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(HERE);

export function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { ...opts });
    const out = [];
    const err = [];
    p.stdout.on('data', (d) => out.push(d));
    p.stderr.on('data', (d) => err.push(d));
    p.on('error', reject);
    p.on('close', (code) => {
      if (code === 0) resolve(Buffer.concat(out));
      else reject(new Error(Buffer.concat(err).toString().slice(-1200) || `${cmd} exited ${code}`));
    });
  });
}

export async function analyzeMusic(file) {
  try {
    const out = await run(process.env.PYTHON || 'python', [path.join(ROOT, 'tools', 'analyze_music.py'), '--file', file], {
      env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
    });
    const text = out.toString('utf8').trim().split(/\r?\n/).filter(Boolean).pop();
    const data = JSON.parse(text);
    if (data.error) return {};
    return data;
  } catch { return {}; }
}

async function transcribeRemote(wav, culture, config = {}) {
  const base = (config.baseUrl || process.env.ASR_BASE_URL || '').replace(/\/+$/, '');
  const key = config.apiKey || process.env.ASR_API_KEY || '';
  const model = config.model || process.env.ASR_MODEL || 'whisper-1';
  if (!base) return null;
  try {
    const form = new FormData();
    form.append('file', new Blob([fs.readFileSync(wav)], { type: 'audio/wav' }), 'audio.wav');
    form.append('model', model);
    form.append('language', (culture || 'zh-CN').split('-')[0]);
    form.append('response_format', 'verbose_json');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60000);
    const res = await fetch(`${base}/audio/transcriptions`, {
      method: 'POST',
      headers: key ? { Authorization: `Bearer ${key}` } : {},
      body: form,
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    if (!data.text) return null;
    return {
      text: data.text,
      segments: (data.segments || []).map((x) => ({ text: x.text?.trim(), start: x.start, end: x.end, confidence: null })),
      engine: 'openai-compatible-asr',
      culture,
      confidence: null,
    };
  } catch { return null; }
}

export async function transcribeMedia(file, culture = 'zh-CN', config = {}) {
  const tmpDir = path.join(ROOT, 'data', 'uploads', 'tmp');
  fs.mkdirSync(tmpDir, { recursive: true });
  const wav = path.join(tmpDir, `asr-${Date.now()}.wav`);
  try {
    await run('ffmpeg', ['-v', 'error', '-i', file, '-t', '120', '-vn', '-ac', '1', '-ar', '16000', '-f', 'wav', wav]);
    const remote = await transcribeRemote(wav, culture, config);
    if (remote) return remote;
    const out = await run('powershell.exe', [
      '-NoProfile', '-ExecutionPolicy', 'Bypass',
      '-File', path.join(ROOT, 'tools', 'transcribe.ps1'),
      '-File', wav, '-Culture', culture,
    ], { env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
    const text = out.toString('utf8').trim().split(/\r?\n/).filter(Boolean).pop();
    const data = JSON.parse(text);
    if (!data.ok || !data.text) return null;
    const segments = data.segments || [];
    const avg = segments.length ? segments.reduce((a, x) => a + (Number(x.confidence) || 0), 0) / segments.length : 0;
    if (String(data.text).replace(/\s/g, '').length < 4 || avg < 0.1) return null;
    return { text: data.text, segments, confidence: Number(avg.toFixed(3)), engine: data.engine || 'windows-sapi', culture };
  } catch { return null; }
  finally { try { fs.unlinkSync(wav); } catch {} }
}

export function runWithStderr(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { ...opts });
    const out = [];
    const err = [];
    p.stdout.on('data', (d) => out.push(d));
    p.stderr.on('data', (d) => err.push(d));
    p.on('error', reject);
    p.on('close', (code) => resolve({ code, stdout: Buffer.concat(out).toString('utf8'), stderr: Buffer.concat(err).toString('utf8') }));
  });
}

export async function ffprobe(file) {
  const raw = await run('ffprobe', [
    '-v', 'error', '-print_format', 'json',
    '-show_format', '-show_streams', file,
  ]);
  return JSON.parse(raw.toString());
}

export function extractExif(buf) {
  try {
    if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
    let off = 2;
    while (off + 4 < buf.length) {
      if (buf[off] !== 0xff) { off++; continue; }
      const marker = buf[off + 1];
      const size = buf.readUInt16BE(off + 2);
      if (marker === 0xe1) {
        const start = off + 4;
        if (buf.toString('ascii', start, start + 6) !== 'Exif\u0000\u0000') return null;
        const tiff = start + 6;
        const endian = buf.toString('ascii', tiff, tiff + 2);
        const le = endian === 'II';
        const u16 = (o) => le ? buf.readUInt16LE(o) : buf.readUInt16BE(o);
        const u32 = (o) => le ? buf.readUInt32LE(o) : buf.readUInt32BE(o);
        if (u16(tiff + 2) !== 42) return null;
        const ifd0 = tiff + u32(tiff + 4);
        const readIfd = (ifd) => {
          const n = u16(ifd);
          const tags = {};
          for (let i = 0; i < n; i++) {
            const e = ifd + 2 + i * 12;
            const tag = u16(e);
            const type = u16(e + 2);
            const count = u32(e + 4);
            const sizeMap = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };
            const len = (sizeMap[type] || 1) * count;
            const vo = len <= 4 ? e + 8 : tiff + u32(e + 8);
            tags[tag] = { type, count, vo, raw: buf.slice(vo, vo + Math.min(len, 64)) };
          }
          return tags;
        };
        const ascii = (t) => {
          if (!t) return null;
          return t.raw.toString('ascii').replace(/\0+$/, '').trim();
        };
        const rational = (t, i) => {
          if (!t) return null;
          const o = t.vo + i * 8;
          const num = u32(o), den = u32(o + 4);
          return den ? num / den : 0;
        };
        const th = readIfd(ifd0);
        const exifPtr = th[0x8769] ? u32(th[0x8769].vo) + tiff : null;
        const exif = exifPtr ? readIfd(exifPtr) : {};
        const gpsPtr = th[0x8825] ? u32(th[0x8825].vo) + tiff : null;
        const gps = gpsPtr ? readIfd(gpsPtr) : {};
        let date = ascii(exif[0x9003]) || ascii(exif[0x9004]) || ascii(th[0x0132]);
        let iso = null;
        if (date) {
          const m = date.match(/^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
          if (m) iso = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}+08:00`;
        }
        let coords = null;
        if (gps[0x0002] && gps[0x0004]) {
          const lat = rational(gps[0x0002], 0) + rational(gps[0x0002], 1) / 60 + rational(gps[0x0002], 2) / 3600;
          const lng = rational(gps[0x0004], 0) + rational(gps[0x0004], 1) / 60 + rational(gps[0x0004], 2) / 3600;
          const latRef = ascii(gps[0x0001]) || 'N';
          const lngRef = ascii(gps[0x0003]) || 'E';
          coords = { lat: latRef === 'S' ? -lat : lat, lng: lngRef === 'W' ? -lng : lng };
        }
        return { capturedAt: iso, gps: coords, rawDate: date };
      }
      if (marker === 0xda || marker === 0xd9) break;
      off += 2 + size;
    }
  } catch {
    return null;
  }
  return null;
}

export async function analyzeVisual(file, isVideo) {
  const w = 320;
  const args = ['-v', 'error'];
  if (isVideo) args.push('-ss', '1');
  args.push('-i', file, '-frames:v', '1', '-vf', `scale=${w}:-2,format=gray`, '-f', 'rawvideo', 'pipe:1');
  const buf = await run('ffmpeg', args);
  const h = Math.floor(buf.length / w);
  if (!h) return { sharpness: 75, exposure: 80, brightness: 120, status: 'good' };
  let sum = 0, sum2 = 0, over = 0, under = 0;
  for (let i = 0; i < w * h; i++) {
    const v = buf[i];
    sum += v; sum2 += v * v;
    if (v > 246) over++;
    if (v < 8) under++;
  }
  const n = w * h;
  const mean = sum / n;
  const std = Math.sqrt(Math.max(0, sum2 / n - mean * mean));
  let lapSum = 0, lapSum2 = 0, lapN = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const lap = 4 * buf[i] - buf[i - 1] - buf[i + 1] - buf[i - w] - buf[i + w];
      lapSum += lap; lapSum2 += lap * lap; lapN++;
    }
  }
  const lapMean = lapSum / lapN;
  const lapVar = lapSum2 / lapN - lapMean * lapMean;
  const sharpness = Math.max(8, Math.min(99, Math.round(Math.sqrt(Math.max(0, lapVar)) * 1.65)));
  const overRatio = over / n;
  const underRatio = under / n;
  let status = 'good';
  let note = '';
  if (overRatio > 0.12 || mean > 232) { status = 'overexposed'; note = '高光溢出，建议少用'; }
  else if (sharpness < 50 || underRatio > 0.35) { status = 'soft'; note = '画面偏软，建议少用'; }
  const exposure = Math.max(10, Math.min(99, Math.round(100 - Math.abs(128 - mean) * 0.55 - overRatio * 160)));
  return { sharpness, exposure, brightness: Math.round(mean), contrast: Math.round(std), status, note, overRatio };
}

export function guessTags(name, analysis) {
  const s = (name || '').toLowerCase();
  const tags = [];
  if (/夜|night|夜景|灯光|lantern/.test(s)) tags.push('夜景');
  if (/食|餐|food|meal|lunch|dinner|coffee|cafe|dessert|ramen|sushi/.test(s)) tags.push('餐食');
  if (/街|street|road|town|market|巷|町/.test(s)) tags.push('街景');
  if (/车|train|bus|metro|交通|station/.test(s)) tags.push('交通');
  if (/人|portrait|people|friend|selfie|family|合影/.test(s)) tags.push('人物');
  if (!tags.length) {
    if (analysis.brightness < 55) tags.push('夜景');
    else tags.push('风景');
  }
  return [...new Set(tags)].slice(0, 3);
}

export function gpsKey(gps) {
  if (!gps) return null;
  return `${Number(gps.lat).toFixed(3)},${Number(gps.lng).toFixed(3)}`;
}

export function nearestLocation(project, gps) {
  if (!gps) return { location: '未识别地点', distance: null };
  const key = gpsKey(gps);
  const remembered = project.placeMemory?.[key];
  if (remembered) return { location: remembered, distance: 0, source: 'place-memory' };
  let best = null;
  for (const m of project.media) {
    if (!m.gps) continue;
    const dLat = (m.gps.lat - gps.lat) * 111;
    const dLng = (m.gps.lng - gps.lng) * 111 * Math.cos((gps.lat * Math.PI) / 180);
    const d = Math.sqrt(dLat * dLat + dLng * dLng);
    if (!best || d < best.distance) best = { location: (m.location || '').split('·')[0], distance: d };
  }
  if (best && best.distance < 6) return best;
  return { location: '未识别地点', distance: best?.distance ?? null };
}

export async function makeThumbs(src, destBase, isVideo, duration = 0) {
  const t = isVideo ? Math.max(0.2, Math.min(duration / 3, 2)) : 0;
  const base = isVideo ? ['-ss', String(t)] : [];
  await run('ffmpeg', ['-y', '-v', 'error', ...base, '-i', src, '-frames:v', '1', '-vf', 'scale=520:-2', '-q:v', '3', `${destBase}_t.jpg`]);
  await run('ffmpeg', ['-y', '-v', 'error', ...base, '-i', src, '-frames:v', '1', '-vf', 'scale=1400:-2', '-q:v', '3', `${destBase}_p.jpg`]);
}

export async function inspectMedia(file, type, originalName, project) {
  const probe = await ffprobe(file);
  const stream = (probe.streams || []).find((s) => s.codec_type === 'video') || {};
  const width = stream.width || 0;
  const height = stream.height || 0;
  const duration = Number(probe.format?.duration || stream.duration || 0);
  let exif = null;
  if (type === 'photo') {
    const fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(Math.min(1024 * 1024, fs.statSync(file).size));
    fs.readSync(fd, buf, 0, buf.length, 0);
    fs.closeSync(fd);
    exif = extractExif(buf);
  }
  const creation = probe.format?.tags?.creation_time || stream.tags?.creation_time;
  const visual = await analyzeVisual(file, type === 'video');
  let engine = null;
  try {
    engine = await pythonAnalysis(file, type === 'video' ? 'video' : 'photo');
  } catch (e) {
    console.warn('[analysis] fallback:', String(e.message).slice(0, 160));
  }
  const norm = engine ? normalizeAnalysis(engine, { tags: guessTags(originalName, visual), ...visual }) : null;
  const tags = norm?.tags || guessTags(originalName, visual);
  const loc = nearestLocation(project, exif?.gps || null);
  let location = loc.location;
  let geo = null;
  if (location === '未识别地点' && exif?.gps) {
    geo = await reverseGeocode(exif.gps.lat, exif.gps.lng);
    if (geo.label && geo.label !== '未识别地点') location = geo.label;
  }
  const hasAudio = (probe.streams || []).some((s) => s.codec_type === 'audio');
  return {
    width, height, duration, exif,
    capturedAt: exif?.capturedAt || (creation ? new Date(creation).toISOString() : null),
    gps: exif?.gps || null,
    location,
    locationSource: loc.location !== '未识别地点' ? 'project-known' : (geo?.source || 'unknown'),
    geo,
    locationDistance: loc.distance,
    tags,
    primaryTag: norm?.primaryTag || tags[0],
    faces: norm?.faces || 0,
    hash: norm?.hash || null,
    shots: norm?.shots || [],
    aestheticScore: norm?.aestheticScore || null,
    analysis: norm?.analysis || null,
    hasAudio,
    quality: norm?.quality || {
      sharpness: visual.sharpness,
      exposure: visual.exposure,
      brightness: visual.brightness,
      status: visual.status,
      note: visual.note,
    },
  };
}

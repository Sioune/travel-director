import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { buildSeed } from './lib/seed.mjs';
import { buildScenes, generatePlan, recalcPlan, applyStyle, retoneCaptions, projectStatus, STATUS_META, dateLabel } from './lib/planner.mjs';
import { enrichStoryWithLLM } from './lib/story-llm.mjs';
import { evaluatePlan } from './lib/quality.mjs';
import { reviewPlan } from './lib/review.mjs';
import { inspectMedia, makeThumbs, ffprobe, run, runWithStderr, analyzeMusic, transcribeMedia, gpsKey } from './lib/media.mjs';
import { runRender } from './lib/render.mjs';
import { STYLES, TRANSITIONS } from './lib/content.mjs';
import { hashPassword, verifyPassword, publicUser, newSessionToken, sessionHash, SESSION_TTL_MS } from './lib/auth.mjs';
import { encryptSecret, decryptSecret, keyHint } from './lib/secrets.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = HERE;
const DATA = path.join(ROOT, 'data');
const PUBLIC = path.join(ROOT, 'public');
const DIST = path.join(ROOT, 'dist');
const DB_PATH = path.join(DATA, 'db.json');
const CHUNK = 8 * 1024 * 1024;
const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '127.0.0.1';
const SESSION_COOKIE = 'td_session';

fs.mkdirSync(path.join(DATA, 'uploads', 'tmp'), { recursive: true });
fs.mkdirSync(path.join(DATA, 'renders'), { recursive: true });

function loadDb() {
  if (fs.existsSync(DB_PATH)) {
    try { return JSON.parse(fs.readFileSync(DB_PATH, 'utf8')); } catch (e) { console.error('db parse failed', e); }
  }
  const db = buildSeed();
  fs.mkdirSync(DATA, { recursive: true });
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
  return db;
}

let db = loadDb();
if (!db.uploads) db.uploads = [];
if (!db.fonts) db.fonts = [];
if (!db.users) db.users = [];
if (!db.sessions) db.sessions = [];
db.sessions = db.sessions.filter((s) => s.expiresAt && Date.parse(s.expiresAt) > Date.now());
function assignOrphans(userId) {
  if (!userId) return;
  for (const p of db.projects) if (!p.ownerId) p.ownerId = userId;
  for (const m of db.music || []) if (m.uploaded && !m.ownerId) m.ownerId = userId;
  for (const f of db.fonts || []) if (!f.ownerId) f.ownerId = userId;
  for (const u of db.uploads || []) if (!u.ownerId) u.ownerId = userId;
}
if (db.users.length) assignOrphans(db.users[0].id);
// Published source bundles do not ship rendered MP4s; hide stale render cards.
for (const p of db.projects) {
  p.renders = (p.renders || []).filter((r) => fs.existsSync(path.join(DATA, String(r.file || '').replace(/^\/+/, ''))));
  p.renderJobs = (p.renderJobs || []).filter((j) => j.status === 'completed' || j.status === 'queued' || j.status === 'rendering');
}
// interrupted jobs from a previous process cannot resume ffmpeg
for (const p of db.projects) {
  for (const j of p.renderJobs || []) {
    if (j.status === 'rendering' || j.status === 'queued') {
      j.status = 'failed';
      j.error = '服务重启，渲染已中断，请重新提交';
      j.finishedAt = j.finishedAt || new Date().toISOString();
    }
  }
}
saveDb();

function saveDb() {
  const tmp = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_PATH);
}

function json(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

function fail(res, code, message, extra = {}) {
  json(res, code, { error: message, ...extra });
}

function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function authUser(req) {
  const token = parseCookies(req)[SESSION_COOKIE];
  if (!token) return null;
  const hash = sessionHash(token);
  const session = db.sessions.find((s) => s.hash === hash && Date.parse(s.expiresAt) > Date.now());
  if (!session) return null;
  return db.users.find((u) => u.id === session.userId) || null;
}

function setSessionCookie(res, token) {
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`);
}

function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`);
}

function createSession(res, userId) {
  const token = newSessionToken();
  db.sessions.push({ hash: sessionHash(token), userId, createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString() });
  db.sessions = db.sessions.slice(-1000);
  setSessionCookie(res, token);
}

function llmConfigFor(user) {
  const s = user?.byok?.llm || {};
  return { baseUrl: s.baseUrl || '', apiKey: decryptSecret(s.keyEnc), model: s.model || '' };
}
function asrConfigFor(user) {
  const s = user?.byok?.asr || {};
  return { baseUrl: s.baseUrl || '', apiKey: decryptSecret(s.keyEnc), model: s.model || '' };
}

function readBody(req, limit = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (d) => {
      size += d.length;
      if (size > limit) { reject(new Error('请求体过大')); req.destroy(); return; }
      chunks.push(d);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJson(req, limit) {
  const buf = await readBody(req, limit);
  if (!buf.length) return {};
  return JSON.parse(buf.toString('utf8'));
}

function findProject(id, ownerId) {
  return db.projects.find((p) => p.id === id && p.ownerId === ownerId);
}

function findProjectAny(id) {
  return db.projects.find((p) => p.id === id);
}

function findAllRenders(ownerId) {
  const out = [];
  for (const p of db.projects) if (!ownerId || p.ownerId === ownerId) for (const r of p.renders || []) out.push({ project: p, render: r });
  return out;
}

function fileSize(file) {
  try { return fs.statSync(file).size; } catch { return 0; }
}

function normRender(r) {
  const bytes = r.bytes || fileSize(path.join(DATA, r.file.replace(/^\/renders\//, 'renders/')));
  return {
    ...r,
    bytes,
    url: r.file,
    downloadUrl: `${r.file}?download=1`,
    shareUrl: r.shareEnabled && r.shareToken ? `/s/${r.shareToken}` : null,
  };
}

function normJob(j) {
  const { planSnapshot, ...rest } = j;
  return rest;
}

function statsFor(p) {
  const photos = p.media.filter((m) => m.type === 'photo').length;
  const videos = p.media.filter((m) => m.type === 'video').length;
  const bytes = p.media.reduce((a, m) => a + (m.bytes || 0), 0);
  return { photos, videos, count: p.media.length, bytes, scenes: p.scenes.length, renders: p.renders?.length || 0 };
}

function normProject(p) {
  const status = projectStatus(p);
  return {
    ...p,
    status,
    statusLabel: STATUS_META[status]?.label || status,
    stats: statsFor(p),
    scenes: [...p.scenes].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    renders: [...(p.renders || [])].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).map(normRender),
    renderJobs: (p.renderJobs || []).slice(0, 6).map(normJob),
  };
}

function state(user) {
  const uid = user.id;
  return {
    user: publicUser(user),
    styles: STYLES,
    transitions: TRANSITIONS,
    music: (db.music || []).filter((m) => !m.ownerId || m.ownerId === uid),
    fonts: (db.fonts || []).filter((f) => !f.ownerId || f.ownerId === uid),
    projects: db.projects.filter((p) => p.ownerId === uid).map(normProject),
    updatedAt: db.updatedAt,
  };
}

function touch(p) {
  p.updatedAt = new Date().toISOString();
  db.updatedAt = p.updatedAt;
}

function rebuildScenes(p) {
  p.scenes = buildScenes(p);
  if (p.media.some((m) => !m.capturedAt)) {
    p.scenes.push({
      id: 'scene-unknown', location: '待归类', name: '时间不明', day: null,
      startAt: null, endAt: null, mediaIds: p.media.filter((m) => !m.capturedAt).map((m) => m.id),
      order: 999, cover: p.media.find((m) => !m.capturedAt)?.thumb, count: 1, manualName: null,
    });
  }
}

async function qcRender(file, plan) {
  try {
    const probe = await ffprobe(file);
    const v = (probe.streams || []).find((x) => x.codec_type === 'video') || {};
    const hasAudio = (probe.streams || []).some((x) => x.codec_type === 'audio');
    const duration = Number(probe.format?.duration || 0);
    const loud = await runWithStderr('ffmpeg', ['-hide_banner', '-i', file, '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json', '-f', 'null', '-']);
    let lufs = null, peak = null;
    try {
      const m = loud.stderr.match(/\{[^{}]*"input_i"[^{}]*\}/);
      if (m) { const j = JSON.parse(m[0]); lufs = Number(j.input_i); peak = Number(j.input_tp); }
    } catch {}
    const black = await runWithStderr('ffmpeg', ['-hide_banner', '-i', file, '-vf', 'blackdetect=d=0.12:pix_th=0.10', '-an', '-f', 'null', '-']);
    const blackSegments = [...black.stderr.matchAll(/black_start:([\d.]+) black_end:([\d.]+) black_duration:([\d.]+)/g)]
      .map((m) => ({ start: Number(m[1]), end: Number(m[2]), duration: Number(m[3]) }))
      .filter((x) => x.duration > 0.2 && x.end > 1.2 && x.start < Math.max(1.2, duration - 1.6));
    const durationOk = Math.abs(duration - plan.totalDuration) < 1.5;
    const resolutionOk = v.width === plan.size.width && v.height === plan.size.height;
    const loudnessOk = !lufs || (lufs > -20 && lufs < -11);
    const passed = durationOk && resolutionOk && hasAudio && loudnessOk && blackSegments.length === 0;
    return {
      passed, durationOk, resolutionOk, audioOk: hasAudio, loudnessOk,
      duration: Number(duration.toFixed(2)), width: v.width, height: v.height,
      integratedLufs: lufs, truePeak: peak, blackSegments,
      checkedAt: new Date().toISOString(),
      notes: [
        !durationOk ? '时长与方案不一致' : null,
        !resolutionOk ? '分辨率不符合输出规格' : null,
        !hasAudio ? '成片缺少音轨' : null,
        !loudnessOk ? '响度偏离 -16 LUFS 目标' : null,
        blackSegments.length ? `检测到 ${blackSegments.length} 段黑场` : null,
      ].filter(Boolean),
    };
  } catch (e) {
    return { passed: false, error: String(e.message || e).slice(0, 240), checkedAt: new Date().toISOString() };
  }
}

async function saveCover(id, dataUrl) {
  const m = String(dataUrl || '').match(/^data:image\/(png|jpe?g|webp);base64,(.+)$/);
  if (!m) return null;
  const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
  const dir = path.join(PUBLIC, 'media', 'covers');
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, `${id}.upload.${ext}`);
  fs.writeFileSync(tmp, Buffer.from(m[2], 'base64'));
  const dest = path.join(dir, `${id}.jpg`);
  try {
    await new Promise((resolve, reject) => {
      import('node:child_process').then(({ spawn }) => {
        const ff = spawn('ffmpeg', ['-y', '-v', 'error', '-i', tmp, '-vf', 'scale=1600:-2', '-q:v', '3', dest]);
        ff.on('error', reject);
        ff.on('close', (c) => c === 0 ? resolve() : reject(new Error('cover decode failed')));
      });
    });
  } catch {
    fs.copyFileSync(tmp, dest);
  }
  fs.rmSync(tmp, { force: true });
  return `/media/covers/${id}.jpg?t=${Date.now()}`;
}

// ---------- render queue ----------
const queue = [];
let active = false;
let lastSave = 0;

function startQueue() {
  if (active) return;
  const job = queue.shift();
  if (!job) return;
  active = true;
  runJob(job).finally(() => {
    active = false;
    setTimeout(startQueue, 250);
  });
}

async function runJob(job) {
  const p = findProjectAny(job.projectId);
  if (!p) return;
  const plan = job.planSnapshot;
  const mediaMap = Object.fromEntries(p.media.map((m) => [m.id, m]));
  const musicMap = Object.fromEntries(db.music.filter((m) => !m.ownerId || m.ownerId === p.ownerId).map((m) => [m.id, m]));
  const ownerSeg = p.ownerId || '_legacy';
  const outRel = `/renders/${ownerSeg}/${p.id}/${job.id}-${plan.ratio.replace(':', '')}.mp4`;
  const outAbs = path.join(DATA, outRel);
  fs.mkdirSync(path.dirname(outAbs), { recursive: true });
  job.status = 'rendering';
  job.stage = '渲染中';
  job.startedAt = new Date().toISOString();
  job.progress = 0.01;
  touch(p);
  saveDb();

  try {
    const synthetic = {
      ...p,
      title: p.title,
      destinationEn: p.destinationEn,
      startDate: p.startDate,
      endDate: p.endDate,
    };
    const result = await runRender(synthetic, plan, mediaMap, { outPath: outAbs, musicMap }, (prog) => {
      job.progress = Math.min(0.97, 0.02 + prog.progress * 0.95);
      job.eta = prog.eta;
      job.seconds = prog.seconds;
      if (Date.now() - lastSave > 2500) { lastSave = Date.now(); saveDb(); }
    });
    const stat = fs.statSync(outAbs);
    const probe = await ffprobe(outAbs);
    const duration = Number(probe.format?.duration || plan.totalDuration);
    const qc = await qcRender(outAbs, plan);
    const posterRel = `/renders/${ownerSeg}/${p.id}/${job.id}-poster.jpg`;
    try {
      await run('ffmpeg', ['-y', '-v', 'error', '-ss', '1.2', '-i', outAbs, '-frames:v', '1', '-vf', 'scale=800:-2', '-q:v', '3', path.join(DATA, posterRel)]);
    } catch {}
    const token = uniqueToken(p.id, plan.ratio);
    const render = {
      id: `render-${Date.now().toString(36)}`,
      projectId: p.id,
      planVersion: plan.version,
      ratio: plan.ratio,
      title: `${plan.ratio === '9:16' ? '竖屏快剪' : '横屏纪念'} · 第${plan.version}版`,
      status: 'completed',
      file: outRel,
      poster: fs.existsSync(path.join(DATA, posterRel)) ? posterRel : (p.media.find((m) => m.id === plan.clips[0]?.mediaId)?.preview || p.cover),
      width: plan.size.width,
      height: plan.size.height,
      duration,
      bytes: stat.size,
      specLabel: `${plan.size.width} × ${plan.size.height} · H.264`,
      createdAt: new Date().toISOString(),
      shareToken: token,
      shareEnabled: true,
      planSnapshotDate: plan.createdAt,
      qc,
    };
    p.renders.unshift(render);
    plan.status = 'rendered';
    if (p.plans[plan.ratio] && p.plans[plan.ratio].version === plan.version) p.plans[plan.ratio].status = 'rendered';
    job.status = 'completed';
    job.stage = '已完成';
    job.progress = 1;
    job.eta = 0;
    job.renderId = render.id;
    job.qc = qc;
    job.finishedAt = new Date().toISOString();
    job.elapsed = Math.round(result.elapsed);
    touch(p);
    saveDb();
    console.log(`[render] done ${p.title} ${plan.ratio} in ${result.elapsed.toFixed(0)}s`);
  } catch (e) {
    console.error('[render] failed', e.message);
    job.status = 'failed';
    job.stage = '失败';
    job.error = String(e.message || '渲染失败').slice(0, 500);
    job.finishedAt = new Date().toISOString();
    touch(p);
    saveDb();
  }
}

function uniqueToken(id, ratio) {
  const base = `${id}-${ratio.replace(':', '')}`;
  let token;
  let n = 0;
  do {
    token = `${base}-${crypto.randomBytes(3).toString('hex')}`;
    n++;
  } while (findAllRenders().some(({ render }) => render.shareToken === token) && n < 20);
  return token;
}

function enqueueRender(p, plan) {
  const job = {
    id: `job-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
    projectId: p.id,
    ratio: plan.ratio,
    planVersion: plan.version,
    status: 'queued',
    stage: '排队中',
    progress: 0,
    eta: null,
    createdAt: new Date().toISOString(),
    planSnapshot: JSON.parse(JSON.stringify(plan)),
  };
  p.renderJobs = p.renderJobs || [];
  p.renderJobs.unshift(job);
  p.renderJobs = p.renderJobs.slice(0, 20);
  queue.push(job);
  touch(p);
  saveDb();
  setTimeout(startQueue, 120);
  return job;
}

// ---------- static ----------
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
  '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
};

function serveFile(req, res, file, contentType, download = false) {
  let stat;
  try { stat = fs.statSync(file); } catch { return fail(res, 404, '文件不存在'); }
  if (!stat.isFile()) return fail(res, 404, '文件不存在');
  const type = contentType || MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
  const headers = {
    'Content-Type': type,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'public, max-age=3600',
  };
  if (download) headers['Content-Disposition'] = `attachment; filename*=UTF-8''${encodeURIComponent(path.basename(file))}`;
  const range = req.headers.range;
  if (range) {
    const m = /bytes=(\d*)-(\d*)/.exec(range);
    if (!m) return fail(res, 416, '无效的 Range');
    let start = m[1] ? Number(m[1]) : 0;
    let end = m[2] ? Number(m[2]) : stat.size - 1;
    if (start >= stat.size) { res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` }); return res.end(); }
    end = Math.min(end, stat.size - 1);
    res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${stat.size}`, 'Content-Length': end - start + 1 });
    fs.createReadStream(file, { start, end }).pipe(res);
  } else {
    res.writeHead(200, { ...headers, 'Content-Length': stat.size });
    fs.createReadStream(file).pipe(res);
  }
}

function safeJoin(base, rel) {
  const p = path.resolve(base, '.' + rel);
  if (!p.startsWith(path.resolve(base))) return null;
  return p;
}

function shareHtml(p, r, token, origin) {
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const video = `${origin}/share-media/${token}`;
  const poster = `${origin}/share-media/${token}/poster`;
  let bytes = r.bytes || 0;
  try { bytes = bytes || fs.statSync(path.join(DATA, r.file.replace(/^\/renders\//, 'renders/'))).size; } catch {}
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${esc(p.title)} · 旅忆导演</title>
<meta property="og:title" content="${esc(p.title)} · 旅忆导演"/>
<meta property="og:description" content="${esc(p.destination)} · ${esc(p.startDate)} — ${esc(p.endDate)}"/>
<meta property="og:image" content="${poster}"/>
<meta property="og:video" content="${video}"/>
<style>
*{box-sizing:border-box}body{margin:0;background:#08090b;color:#f3eee5;font-family:"PingFang SC","Microsoft YaHei",system-ui,sans-serif}
.wrap{min-height:100vh;display:flex;flex-direction:column;align-items:center;padding:34px 20px 60px}
.brand{display:flex;align-items:center;gap:10px;font-size:14px;letter-spacing:.28em;color:#cdbfa9;margin-bottom:26px}
.mark{width:26px;height:26px;border:1px solid #b98b53;display:grid;place-items:center;color:#d8a25e;font-size:11px}
.shell{width:min(1120px,100%);display:grid;grid-template-columns:minmax(0,1.55fr) minmax(260px,.75fr);gap:34px;align-items:start}
@media(max-width:840px){.shell{grid-template-columns:1fr}}
.video{background:#000;border-radius:14px;overflow:hidden;box-shadow:0 30px 80px rgba(0,0,0,.55);border:1px solid rgba(255,255,255,.08);display:flex;align-items:center;justify-content:center;min-height:260px}
video{display:block;width:auto;height:auto;max-width:100%;max-height:78vh;background:#000}
.info{padding-top:10px}.eyebrow{font-size:11px;letter-spacing:.3em;color:#b99a72;margin-bottom:14px}
h1{font-family:"Songti SC","STZhongsong",serif;font-size:clamp(30px,4vw,46px);font-weight:500;letter-spacing:.06em;margin:0 0 12px}
.meta{color:#a9a198;font-size:13px;line-height:2;letter-spacing:.06em}
.rule{height:1px;background:linear-gradient(90deg,#8c6a41,transparent);margin:22px 0}
.desc{color:#c7bfb3;font-size:13px;line-height:1.9}
.actions{display:flex;gap:12px;flex-wrap:wrap;margin-top:24px}
a.btn{display:inline-flex;align-items:center;gap:8px;padding:11px 18px;border:1px solid rgba(255,255,255,.16);color:#eee6d8;text-decoration:none;border-radius:7px;font-size:13px;letter-spacing:.08em}
a.btn.primary{background:#d8a25e;color:#1a120a;border-color:#d8a25e;font-weight:600}
.foot{margin-top:42px;color:#6f6a63;font-size:11px;letter-spacing:.22em}
</style></head>
<body><div class="wrap">
<div class="brand"><span class="mark">忆</span>旅 忆 导 演</div>
<div class="shell">
 <div class="video"><video controls autoplay playsinline preload="metadata" poster="${poster}" src="${video}"></video></div>
 <div class="info">
  <div class="eyebrow">${esc(r.ratio === '9:16' ? 'VERTICAL FILM' : 'CINEMATIC FILM')} · ${esc(r.specLabel)}</div>
  <h1>${esc(p.title)}</h1>
  <div class="meta">${esc(p.destination)} · ${esc(p.startDate.replaceAll('-', '.'))} — ${esc(p.endDate.replaceAll('-', '.'))}<br/>${Math.floor(r.duration / 60)} 分 ${String(Math.round(r.duration % 60)).padStart(2, '0')} 秒 · ${(bytes / 1048576).toFixed(1)} MB</div>
  <div class="rule"></div>
  <div class="desc">这是由「旅忆导演」自动编排的旅行影片。${esc(p.stats?.count || p.media.length)} 份素材，被剪成了这一段旅程。</div>
  <div class="actions"><a class="btn primary" href="${video}?download=1">下载影片</a><a class="btn" href="/">用旅忆导演剪我的旅行</a></div>
 </div>
</div>
<div class="foot">旅 忆 导 演 · AI TRAVEL FILM</div>
</div></body></html>`;
}

function parseFontFamily(buf) {
  try {
    const numTables = buf.readUInt16BE(4);
    let nameOffset = 0;
    for (let i = 0; i < numTables; i++) {
      const o = 12 + i * 16;
      const tag = buf.toString('ascii', o, o + 4);
      if (tag === 'name') { nameOffset = buf.readUInt32BE(o + 8); break; }
    }
    if (!nameOffset) return null;
    const count = buf.readUInt16BE(nameOffset + 2);
    const stringOffset = nameOffset + buf.readUInt16BE(nameOffset + 4);
    let fallback = null;
    for (let i = 0; i < count; i++) {
      const r = nameOffset + 6 + i * 12;
      const platform = buf.readUInt16BE(r);
      const nameId = buf.readUInt16BE(r + 6);
      if (nameId !== 1) continue;
      const len = buf.readUInt16BE(r + 8);
      const off = stringOffset + buf.readUInt16BE(r + 10);
      if (!len || off + len > buf.length) continue;
      const raw = buf.slice(off, off + len);
      let value = '';
      if (platform === 3) {
        for (let j = 0; j + 1 < raw.length; j += 2) value += String.fromCharCode(raw.readUInt16BE(j));
      } else value = raw.toString('latin1');
      value = value.replace(/\0/g, '').trim();
      if (value) { if (platform === 3) return value; fallback = fallback || value; }
    }
    return fallback;
  } catch { return null; }
}

// ---------- server ----------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = decodeURIComponent(url.pathname);
  const parts = pathname.split('/').filter(Boolean);
  const method = req.method;

  try {
    if (pathname.startsWith('/api/')) {
      if (method === 'GET' && pathname === '/api/health') return json(res, 200, { ok: true, at: new Date().toISOString() });

      if (method === 'GET' && pathname === '/api/auth/me') {
        const u = authUser(req);
        return json(res, 200, { user: u ? publicUser(u) : null, bootstrap: db.users.length === 0 });
      }

      if (method === 'POST' && pathname === '/api/auth/register') {
        const body = await readJson(req);
        const username = String(body.username || '').trim().toLowerCase();
        const password = String(body.password || '');
        if (!/^[a-z0-9_]{3,24}$/.test(username)) return fail(res, 400, '用户名需为 3–24 位小写字母、数字或下划线');
        if (password.length < 8) return fail(res, 400, '密码至少 8 位');
        if (db.users.some((x) => x.username === username)) return fail(res, 409, '用户名已存在');
        const first = db.users.length === 0;
        const { salt, hash } = hashPassword(password);
        const now = new Date().toISOString();
        const user = {
          id: `u-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`,
          username, displayName: String(body.displayName || body.name || username).slice(0, 30),
          email: String(body.email || '').slice(0, 80),
          passwordSalt: salt, passwordHash: hash, createdAt: now,
          byok: {
            llm: { baseUrl: '', model: '', keyEnc: '', keyHint: '' },
            asr: { baseUrl: '', model: '', keyEnc: '', keyHint: '' },
          },
          creativeMemory: {},
        };
        db.users.push(user);
        if (first) assignOrphans(user.id);
        createSession(res, user.id);
        db.updatedAt = now;
        saveDb();
        return json(res, 201, { user: publicUser(user) });
      }

      if (method === 'POST' && pathname === '/api/auth/login') {
        const body = await readJson(req);
        const username = String(body.username || '').trim().toLowerCase();
        const user = db.users.find((x) => x.username === username);
        if (!user || !verifyPassword(body.password, user.passwordSalt, user.passwordHash)) return fail(res, 401, '用户名或密码错误');
        createSession(res, user.id);
        saveDb();
        return json(res, 200, { user: publicUser(user) });
      }

      if (method === 'POST' && pathname === '/api/auth/logout') {
        const token = parseCookies(req)[SESSION_COOKIE];
        if (token) db.sessions = db.sessions.filter((s) => s.hash !== sessionHash(token));
        clearSessionCookie(res);
        saveDb();
        return json(res, 200, { ok: true });
      }

      if (method === 'GET' && pathname === '/api/me/settings') {
        const u = authUser(req);
        if (!u) return fail(res, 401, '请先登录');
        return json(res, 200, { settings: publicUser(u).byok });
      }

      if (method === 'PUT' && pathname === '/api/me/settings') {
        const u = authUser(req);
        if (!u) return fail(res, 401, '请先登录');
        const body = await readJson(req);
        u.byok = u.byok || {};
        for (const key of ['llm', 'asr']) {
          const incoming = body[key];
          if (!incoming || typeof incoming !== 'object') continue;
          const cur = u.byok[key] || {};
          const next = { ...cur };
          if (incoming.baseUrl !== undefined) {
            const base = String(incoming.baseUrl || '').trim().slice(0, 300);
            if (base && !/^https?:\/\//i.test(base)) return fail(res, 400, 'Base URL 需以 http:// 或 https:// 开头');
            next.baseUrl = base;
          }
          if (incoming.model !== undefined) next.model = String(incoming.model || '').trim().slice(0, 120);
          if (incoming.clearKey) { next.keyEnc = ''; next.keyHint = ''; }
          else if (incoming.apiKey) {
            const plain = String(incoming.apiKey).trim();
            if (plain.length > 400) return fail(res, 400, 'API Key 过长');
            next.keyEnc = encryptSecret(plain);
            next.keyHint = keyHint(plain);
          }
          u.byok[key] = next;
        }
        saveDb();
        return json(res, 200, { settings: publicUser(u).byok });
      }

      const user = authUser(req);
      if (!user) return fail(res, 401, '请先登录');
      if (method === 'GET' && pathname === '/api/state') return json(res, 200, state(user));

      if (method === 'POST' && pathname === '/api/music') {
        const body = await readJson(req, 60 * 1024 * 1024);
        const m = String(body.dataUrl || '').match(/^data:audio\/(mpeg|mp3|wav|x-wav|wave);base64,(.+)$/i);
        const name = String(body.name || '我的音乐').replace(/\.[^.]+$/, '').slice(0, 60);
        if (!m) return fail(res, 400, '请上传 MP3 或 WAV 文件');
        const ext = m[1].toLowerCase().includes('wav') ? 'wav' : 'mp3';
        const buf = Buffer.from(m[2], 'base64');
        if (buf.length > 40 * 1024 * 1024) return fail(res, 400, '音乐文件请小于 40MB');
        const dir = path.join(PUBLIC, 'media', 'music', 'uploads', user.id);
        fs.mkdirSync(dir, { recursive: true });
        const id = 'my-' + Date.now().toString(36) + '-' + crypto.randomBytes(2).toString('hex');
        const dest = path.join(dir, id + '.' + ext);
        fs.writeFileSync(dest, buf);
        const probe = await ffprobe(dest);
        const duration = Number(probe.format?.duration || 0);
        const beatInfo = await analyzeMusic(dest);
        let peaks = [];
        try {
          const raw = await run('ffmpeg', ['-v', 'error', '-i', dest, '-ac', '1', '-ar', '8000', '-f', 's16le', 'pipe:1']);
          const arr = new Int16Array(raw.buffer, raw.byteOffset, Math.floor(raw.length / 2));
          const count = 220;
          const step = Math.max(1, Math.floor(arr.length / count));
          for (let i = 0; i < count; i++) {
            let peak = 0;
            for (let j = i * step; j < Math.min(arr.length, (i + 1) * step); j++) peak = Math.max(peak, Math.abs(arr[j]) / 32768);
            peaks.push(peak);
          }
        } catch {}
        const track = {
          id, file: '/media/music/uploads/' + user.id + '/' + id + '.' + ext, title: name, artist: '我的音乐',
          mood: '自定义 / 上传', tags: ['我的音乐'], bpm: beatInfo.bpm || 0, beats: beatInfo.beats || [],
          beatConfidence: beatInfo.confidence || 0, duration, peaks, color: '#b9a68c', uploaded: true, ownerId: user.id,
        };
        db.music.push(track);
        saveDb();
        return json(res, 201, { track, music: db.music.filter((m) => !m.ownerId || m.ownerId === user.id) });
      }

      if (method === 'POST' && pathname === '/api/fonts') {
        const body = await readJson(req, 60 * 1024 * 1024);
        const raw = String(body.dataUrl || '');
        const m = raw.match(/^data:(?:font\/|application\/octet-stream)[^;]*;base64,(.+)$/i) || raw.match(/^data:application\/x-font-[^;]*;base64,(.+)$/i);
        const name = String(body.name || '我的字体').slice(0, 80);
        if (!m) return fail(res, 400, '请上传 TTF 或 OTF 字体文件');
        const ext = /\.otf$/i.test(name) ? 'otf' : 'ttf';
        const buf = Buffer.from(m[1], 'base64');
        if (buf.length > 30 * 1024 * 1024) return fail(res, 400, '字体文件请小于 30MB');
        const dir = path.join(PUBLIC, 'media', 'fonts', user.id);
        fs.mkdirSync(dir, { recursive: true });
        const id = 'font-' + Date.now().toString(36) + '-' + crypto.randomBytes(2).toString('hex');
        const dest = path.join(dir, id + '.' + ext);
        fs.writeFileSync(dest, buf);
        const family = parseFontFamily(buf) || name.replace(/\.[^.]+$/, '');
        const font = { id, name: family, family, file: '/media/fonts/' + user.id + '/' + id + '.' + ext, uploaded: true, ownerId: user.id };
        db.fonts = db.fonts || [];
        db.fonts.push(font);
        saveDb();
        return json(res, 201, { font, fonts: db.fonts.filter((f) => !f.ownerId || f.ownerId === user.id) });
      }

      if (method === 'POST' && pathname === '/api/projects') {
        const body = await readJson(req, 12 * 1024 * 1024);
        if (!body.title || !body.startDate || !body.endDate) return fail(res, 400, '名称与日期区间为必填项');
        const id = `trip-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
        const p = {
          id, title: String(body.title).slice(0, 40), destination: String(body.destination || '未填写').slice(0, 30),
          ownerId: user.id,
          destinationEn: String(body.destinationEn || body.destination || '').slice(0, 30),
          countryEn: String(body.countryEn || 'CHINA').slice(0, 20),
          startDate: body.startDate, endDate: body.endDate, cover: body.cover || null,
          createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
          media: [], scenes: [], plans: { '9:16': null, '16:9': null }, planHistory: { '9:16': [], '16:9': [] },
          renders: [], renderJobs: [],
          settings: {
            styleId: body.styleId || 'cinematic', captionTone: 'literary',
            audience: user.creativeMemory?.audience || 'self',
            genre: user.creativeMemory?.genre || 'scenic',
            mode: user.creativeMemory?.mode || 'pro',
            targetVertical: 90, targetHorizontal: 150,
          },
        };
        if (body.coverData) {
          const cover = await saveCover(id, body.coverData);
          if (cover) p.cover = cover;
        }
        db.projects.unshift(p);
        touch(p);
        saveDb();
        return json(res, 201, { project: normProject(p) });
      }

      if (parts[1] === 'projects' && parts[2]) {
        const p = findProject(parts[2], user.id);
        if (!p) return fail(res, 404, '项目不存在');
        const sub = parts[3];

        if (method === 'GET' && !sub) return json(res, 200, { project: normProject(p) });

        if (method === 'PATCH' && !sub) {
          const body = await readJson(req, 12 * 1024 * 1024);
          if (body.title !== undefined) p.title = String(body.title).slice(0, 40);
          if (body.destination !== undefined) p.destination = String(body.destination).slice(0, 30);
          if (body.destinationEn !== undefined) p.destinationEn = String(body.destinationEn).slice(0, 30);
          if (body.startDate) p.startDate = body.startDate;
          if (body.endDate) p.endDate = body.endDate;
          if (body.cover) p.cover = body.cover;
          if (body.coverData) { const c = await saveCover(p.id, body.coverData); if (c) p.cover = c; }
          if (body.settings) p.settings = { ...p.settings, ...body.settings };
          touch(p); saveDb();
          return json(res, 200, { project: normProject(p) });
        }

        if (method === 'DELETE' && !sub) {
          db.projects = db.projects.filter((x) => x.id !== p.id);
          db.uploads = db.uploads.filter((u) => u.projectId !== p.id);
          fs.rmSync(path.join(DATA, 'uploads', p.id), { recursive: true, force: true });
          fs.rmSync(path.join(DATA, 'renders', p.id), { recursive: true, force: true });
          if (p.ownerId) {
            fs.rmSync(path.join(DATA, 'uploads', p.ownerId, p.id), { recursive: true, force: true });
            fs.rmSync(path.join(DATA, 'renders', p.ownerId, p.id), { recursive: true, force: true });
          }
          saveDb();
          return json(res, 200, { ok: true });
        }

        if (method === 'POST' && sub === 'plans' && parts[4] === 'generate') {
          const body = await readJson(req);
          if (!p.media.some((m) => !m.excluded && m.capturedAt && m.quality?.status === 'good')) {
            return fail(res, 400, '还没有可用于编排的素材，请先导入并检查素材');
          }
          const styleId = body.styleId || p.settings.styleId;
          const ratios = Array.isArray(body.ratios) && body.ratios.length ? body.ratios : ['9:16', '16:9'];
          const created = {};
          try {
            for (const ratio of ratios) {
              if (!['9:16', '16:9'].includes(ratio)) continue;
              const prev = p.plans[ratio];
              if (prev) {
                p.planHistory[ratio] = [prev, ...(p.planHistory[ratio] || [])].slice(0, 4);
              }
              const plan = generatePlan(p, ratio, {
                styleId, tone: body.tone || p.settings.captionTone,
                targetDuration: ratio === '9:16' ? (body.targetVertical || p.settings.targetVertical) : (body.targetHorizontal || p.settings.targetHorizontal),
                audience: body.audience, genre: body.genre, mode: body.mode,
                musicCatalog: db.music.filter((m) => !m.ownerId || m.ownerId === user.id),
              });
              await enrichStoryWithLLM(p, plan, llmConfigFor(user)).catch(() => plan);
              plan.quality = evaluatePlan(p, plan);
              plan.review = reviewPlan(p, plan);
              p.plans[ratio] = plan;
              created[ratio] = plan;
            }
          } catch (e) {
            return fail(res, 400, '生成失败：' + e.message);
          }
          p.settings.styleId = styleId;
          if (body.audience) p.settings.audience = body.audience;
          if (body.genre) p.settings.genre = body.genre;
          if (body.mode) p.settings.mode = body.mode;
          if (body.tone) p.settings.captionTone = body.tone;
          user.creativeMemory = {
            audience: p.settings.audience, genre: p.settings.genre, mode: p.settings.mode,
            lastProjectId: p.id, updatedAt: new Date().toISOString(),
          };
          if (body.targetVertical) p.settings.targetVertical = body.targetVertical;
          if (body.targetHorizontal) p.settings.targetHorizontal = body.targetHorizontal;
          touch(p); saveDb();
          return json(res, 200, { project: normProject(p), plans: created });
        }

        if (method === 'PUT' && sub === 'plans' && parts[4]) {
          const ratio = parts[4];
          if (!['9:16', '16:9'].includes(ratio)) return fail(res, 400, '画幅无效');
          const body = await readJson(req, 4 * 1024 * 1024);
          const incoming = body.plan;
          if (!incoming || !Array.isArray(incoming.clips) || incoming.clips.length === 0) return fail(res, 400, '方案片段为空');
          if (incoming.clips.length > 80) return fail(res, 400, '片段数量超出限制');
          const plan = p.plans[ratio];
          if (!plan) return fail(res, 404, '方案不存在');
          const validT = new Set(TRANSITIONS.map((t) => t.id));
          const clips = incoming.clips.map((c, i) => {
            const m = p.media.find((x) => x.id === c.mediaId);
            if (!m) throw new Error('片段引用了不存在的素材');
            const dur = Math.max(0.8, Math.min(12, Number(c.duration) || 2.5));
            return {
              id: String(c.id || `c-${m.id}-${i}`).slice(0, 80),
              mediaId: m.id,
              sceneId: c.sceneId || m.sceneId || null,
              duration: Number(dur.toFixed(2)),
              sourceStart: Math.max(0, Number(c.sourceStart) || 0),
              role: c.role || 'explore',
              roleLabel: c.roleLabel || '展开',
              transition: {
                type: validT.has(c.transition?.type) ? c.transition.type : 'fade',
                duration: Math.max(0.15, Math.min(2.5, Number(c.transition?.duration) || 0.5)),
              },
              motion: c.motion || 'zoom-in',
              label: {
                enabled: c.label?.enabled !== false,
                location: String(c.label?.location ?? m.location ?? '').slice(0, 40),
                date: String(c.label?.date ?? dateLabel(m.capturedAt)).slice(0, 20),
              },
              caption: {
                enabled: c.caption?.enabled !== false,
                text: String(c.caption?.text ?? '').slice(0, 160),
                tone: c.caption?.tone || plan.tone,
                edited: !!c.caption?.edited,
              },
            };
          });
          const next = {
            ...plan,
            ...incoming,
            id: plan.id,
            version: plan.version,
            ratio,
            clips,
            captionStyle: { ...plan.captionStyle, ...(incoming.captionStyle || {}) },
            titleCard: { ...plan.titleCard, ...(incoming.titleCard || {}) },
            endCard: { ...plan.endCard, ...(incoming.endCard || {}) },
            status: 'draft',
            editedAt: new Date().toISOString(),
          };
          next.size = ratio === '9:16' ? { width: 1080, height: 1920 } : { width: 1920, height: 1080 };
          const musicChanged = incoming.musicId && incoming.musicId !== plan.musicId;
          const track = db.music.find((m) => m.id === next.musicId && (!m.ownerId || m.ownerId === user.id));
          if (musicChanged && track) {
            next.bpm = Number(track.bpm) || 0;
            next.beatSync = !!next.bpm;
            if (next.bpm) {
              const grid = 60 / next.bpm / 2;
              next.clips.forEach((c) => {
                c.duration = Number(Math.max(1.4, Math.min(8, Math.round(c.duration / grid) * grid)).toFixed(2));
              });
            }
            if (next.storyline?.rhythm) {
              next.storyline.rhythm.bpm = next.bpm || null;
              next.storyline.rhythm.beatSync = !!next.bpm;
            }
          }
          recalcPlan(next);
          next.quality = evaluatePlan(p, next);
          next.review = reviewPlan(p, next);
          if (next.storyline?.rhythm) {
            next.storyline.rhythm.averageShot = Number((next.clips.reduce((a, c) => a + c.duration, 0) / Math.max(1, next.clips.length)).toFixed(2));
            next.storyline.rhythm.totalDuration = next.totalDuration;
          }
          p.plans[ratio] = next;
          if (incoming.musicId) p.plans[ratio].musicId = incoming.musicId;
          touch(p); saveDb();
          return json(res, 200, { plan: next, project: normProject(p) });
        }

        if (method === 'POST' && sub === 'media' && parts[4]) {
          const media = p.media.find((m) => m.id === parts[4]);
          if (!media) return fail(res, 404, '素材不存在');
          const body = await readJson(req);
          if (body.capturedAt !== undefined) {
            media.capturedAt = body.capturedAt || null;
            media.unknownTime = !media.capturedAt;
          }
          if (body.location !== undefined) {
            media.location = String(body.location).slice(0, 40);
            if (media.gps && media.location && media.location !== '未识别地点') {
              p.placeMemory = p.placeMemory || {};
              const key = gpsKey(media.gps);
              p.placeMemory[key] = media.location;
              for (const other of p.media) {
                if (other.id !== media.id && gpsKey(other.gps) === key && (!other.location || other.location === '未识别地点')) other.location = media.location;
              }
            }
          }
          if (body.excluded !== undefined) media.excluded = !!body.excluded;
          rebuildScenes(p);
          if (media.excluded) {
            for (const ratio of ['9:16', '16:9']) {
              if (p.plans[ratio]?.clips.some((c) => c.mediaId === media.id)) {
                p.plans[ratio].clips = p.plans[ratio].clips.filter((c) => c.mediaId !== media.id);
                recalcPlan(p.plans[ratio]);
              }
            }
          }
          touch(p); saveDb();
          return json(res, 200, { project: normProject(p), media });
        }

        if (method === 'PATCH' && sub === 'scenes' && parts[4]) {
          const scene = p.scenes.find((s) => s.id === parts[4]);
          if (!scene) return fail(res, 404, '场景不存在');
          const body = await readJson(req);
          if (body.name) {
            scene.name = String(body.name).slice(0, 40);
            scene.manualName = scene.name;
          }
          touch(p); saveDb();
          return json(res, 200, { project: normProject(p) });
        }

        if (method === 'POST' && sub === 'render') {
          const body = await readJson(req);
          const ratio = body.ratio;
          if (!['9:16', '16:9'].includes(ratio)) return fail(res, 400, '请选择输出画幅');
          const plan = p.plans[ratio];
          if (!plan) return fail(res, 404, '该版本还没有方案');
          if ((p.renderJobs || []).some((j) => (j.status === 'queued' || j.status === 'rendering') && j.ratio === ratio)) {
            return fail(res, 409, '该画幅已有渲染任务在进行');
          }
          const job = enqueueRender(p, plan);
          return json(res, 202, { job: normJob(job), project: normProject(p) });
        }

        if (method === 'GET' && sub === 'jobs') {
          return json(res, 200, { jobs: (p.renderJobs || []).slice(0, 12).map(normJob), project: normProject(p) });
        }

        if (method === 'POST' && sub === 'renders' && parts[4] && parts[5] === 'share') {
          const r = p.renders.find((x) => x.id === parts[4]);
          if (!r) return fail(res, 404, '成片不存在');
          if (!r.shareToken) r.shareToken = uniqueToken(p.id, r.ratio);
          r.shareEnabled = true;
          touch(p); saveDb();
          return json(res, 200, { shareUrl: `/s/${r.shareToken}` });
        }

        if (method === 'PATCH' && sub === 'renders' && parts[4]) {
          const r = p.renders.find((x) => x.id === parts[4]);
          if (!r) return fail(res, 404, '成片不存在');
          const body = await readJson(req);
          if (body.title) r.title = String(body.title).slice(0, 60);
          if (body.shareEnabled !== undefined) r.shareEnabled = !!body.shareEnabled;
          touch(p); saveDb();
          return json(res, 200, { render: normRender(r), project: normProject(p) });
        }

        if (method === 'POST' && sub === 'uploads') {
          const body = await readJson(req);
          const name = String(body.name || '').slice(0, 200);
          const size = Number(body.size) || 0;
          const fingerprint = String(body.fingerprint || `${name}:${size}:${body.lastModified || 0}`).slice(0, 300);
          const existing = db.uploads.find((u) => u.projectId === p.id && u.fingerprint === fingerprint && u.status === 'uploading');
          if (existing) {
            return json(res, 200, {
              uploadId: existing.id, chunkSize: CHUNK, totalChunks: existing.totalChunks,
              received: existing.received, resumed: true,
            });
          }
          const MAX_UPLOAD_BYTES = 10 * 1024 * 1024 * 1024;
          if (size > MAX_UPLOAD_BYTES) return fail(res, 413, '单文件超过 10GB 上限');
          if (size > 0) {
            try {
              const stat = fs.statfsSync(path.join(DATA, 'uploads'));
              const free = Number(stat.bavail) * Number(stat.bsize);
              if (free < size * 1.15) return fail(res, 507, '本机磁盘剩余空间不足，至少需要文件大小的 1.15 倍');
            } catch {}
          }
          const id = `up-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
          const upload = {
            id, projectId: p.id, ownerId: user.id, name, size, type: body.type || '', lastModified: body.lastModified || null,
            fingerprint, chunkSize: CHUNK, totalChunks: Math.max(1, Math.ceil(size / CHUNK)),
            received: [], status: 'uploading', createdAt: new Date().toISOString(),
          };
          db.uploads.push(upload);
          fs.mkdirSync(path.join(DATA, 'uploads', 'tmp', id), { recursive: true });
          saveDb();
          return json(res, 201, { uploadId: id, chunkSize: CHUNK, totalChunks: upload.totalChunks, received: [], maxBytes: MAX_UPLOAD_BYTES });
        }
      }

      if (parts[1] === 'uploads' && parts[2]) {
        const upload = db.uploads.find((u) => u.id === parts[2]);
        if (!upload) return fail(res, 404, '上传任务不存在');
        const p = findProject(upload.projectId, user.id);
        if (!p || (upload.ownerId && upload.ownerId !== user.id)) return fail(res, 404, '上传任务不存在');

        if (method === 'PUT' && parts[3] === 'chunk') {
          const index = Number(parts[4]);
          if (!Number.isInteger(index) || index < 0 || index >= upload.totalChunks) return fail(res, 400, '分片序号无效');
          const dir = path.join(DATA, 'uploads', 'tmp', upload.id);
          fs.mkdirSync(dir, { recursive: true });
          const part = path.join(dir, `${index}.part`);
          let bytes = 0;
          try {
            await pipeline(req, new (await import('node:stream')).Transform({
              transform(chunk, enc, cb) {
                bytes += chunk.length;
                if (bytes > CHUNK + 1024) return cb(new Error('分片过大'));
                cb(null, chunk);
              },
            }), fs.createWriteStream(part));
          } catch (e) {
            return fail(res, 400, e.message);
          }
          if (!upload.received.includes(index)) upload.received.push(index);
          upload.received.sort((a, b) => a - b);
          upload.receivedBytes = (upload.receivedBytes || 0) + bytes;
          saveDb();
          return json(res, 200, { ok: true, index, received: upload.received.length, total: upload.totalChunks });
        }

        if (method === 'POST' && parts[3] === 'complete') {
          const dir = path.join(DATA, 'uploads', 'tmp', upload.id);
          const missing = [];
          for (let i = 0; i < upload.totalChunks; i++) {
            if (!fs.existsSync(path.join(dir, `${i}.part`))) missing.push(i);
          }
          if (missing.length) return fail(res, 400, `还缺少 ${missing.length} 个分片`, { missing });
          const extMatch = upload.name.match(/\.(jpe?g|png|webp|heic|heif|mp4|mov|m4v|webm|avi|mkv)$/i);
          const ext = extMatch ? extMatch[1].toLowerCase().replace('jpeg', 'jpg') : '';
          if (!ext) return fail(res, 400, '不支持的文件格式');
          const isVideo = ['mp4', 'mov', 'm4v', 'webm', 'avi', 'mkv'].includes(ext);
          const isPhoto = ['jpg', 'png', 'webp', 'heic', 'heif'].includes(ext);
          if (!isVideo && !isPhoto) return fail(res, 400, '不支持的文件格式');
          let actualBytes = 0;
          for (let i = 0; i < upload.totalChunks; i++) {
            try { actualBytes += fs.statSync(path.join(dir, `${i}.part`)).size; } catch {}
          }
          if (upload.size > 0 && actualBytes < upload.size * 0.99) {
            return fail(res, 400, '上传数据不完整，请重试');
          }
          const mediaId = `m-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
          const ownerSeg = p.ownerId || user.id;
          const destDir = path.join(DATA, 'uploads', ownerSeg, p.id);
          fs.mkdirSync(destDir, { recursive: true });
          const dest = path.join(destDir, `${mediaId}.${ext}`);
          const fd = fs.openSync(dest, 'w');
          for (let i = 0; i < upload.totalChunks; i++) {
            fs.writeSync(fd, fs.readFileSync(path.join(dir, `${i}.part`)));
          }
          fs.closeSync(fd);
          let info;
          try {
            info = await inspectMedia(dest, isVideo ? 'video' : 'photo', upload.name, p);
          } catch (e) {
            fs.rmSync(dest, { force: true });
            return fail(res, 400, `无法解析该文件：${String(e.message).slice(0, 120)}`);
          }
          if (isVideo && (!info.duration || !info.width)) {
            fs.rmSync(dest, { force: true });
            return fail(res, 400, '视频无法解码或缺少有效画面');
          }
          let transcript = null;
          if (isVideo && info.hasAudio) transcript = await transcribeMedia(dest, 'zh-CN', asrConfigFor(user)).catch(() => null);
          const base = path.join(destDir, mediaId);
          try { await makeThumbs(dest, base, isVideo, info.duration); } catch {}
          const capturedAt = info.capturedAt || null;
          const media = {
            id: mediaId,
            type: isVideo ? 'video' : 'photo',
            file: `/uploads/${ownerSeg}/${p.id}/${mediaId}.${ext}`,
            thumb: `/uploads/${ownerSeg}/${p.id}/${mediaId}_t.jpg`,
            preview: `/uploads/${ownerSeg}/${p.id}/${mediaId}_p.jpg`,
            width: info.width || 1200,
            height: info.height || 800,
            bytes: fs.statSync(dest).size,
            duration: isVideo ? info.duration : 0,
            capturedAt,
            unknownTime: !capturedAt,
            timeSource: info.exif?.capturedAt ? 'exif' : info.capturedAt ? 'metadata' : 'unknown',
            location: info.location,
            gps: info.gps,
            tags: info.tags,
            primaryTag: info.primaryTag,
            faces: info.faces || 0,
            hash: info.hash || null,
            shots: info.shots || [],
            aestheticScore: info.aestheticScore || null,
            analysis: info.analysis || null,
            hasAudio: info.hasAudio || false,
            transcript,
            quality: info.quality,
            excluded: false,
            source: 'upload',
            originalName: upload.name,
            addedAt: new Date().toISOString(),
          };
          p.media.push(media);
          rebuildScenes(p);
          upload.status = 'complete';
          upload.mediaId = mediaId;
          fs.rmSync(dir, { recursive: true, force: true });
          touch(p); saveDb();
          return json(res, 200, { project: normProject(p), media });
        }

        if (method === 'DELETE') {
          fs.rmSync(path.join(DATA, 'uploads', 'tmp', upload.id), { recursive: true, force: true });
          db.uploads = db.uploads.filter((u) => u.id !== upload.id);
          saveDb();
          return json(res, 200, { ok: true });
        }
      }

      if (method === 'POST' && parts[1] === 'jobs' && parts[3] === 'retry') {
        const job = db.projects.flatMap((p) => p.renderJobs || []).find((j) => j.id === parts[2]);
        if (!job) return fail(res, 404, '任务不存在');
        const p = findProject(job.projectId, user.id);
        if (!p) return fail(res, 404, '项目不存在');
        const plan = p.plans[job.ratio];
        if (!plan) return fail(res, 404, '方案不存在');
        return json(res, 202, { job: normJob(enqueueRender(p, plan)), project: normProject(p) });
      }

      return fail(res, 404, '接口不存在');
    }

    if (pathname.startsWith('/share-media/')) {
      const token = parts[1];
      const found = findAllRenders().find(({ render }) => render.shareToken === token && render.shareEnabled);
      if (!found) return fail(res, 404, '分享已关闭或链接无效');
      const target = parts[2] === 'poster' ? found.render.poster : found.render.file;
      const file = target ? (String(target).startsWith('/media/') ? safeJoin(PUBLIC, String(target)) : safeJoin(DATA, String(target))) : null;
      if (!file) return fail(res, 404, '文件不存在');
      return serveFile(req, res, file, null, url.searchParams.get('download') === '1');
    }

    if (pathname.startsWith('/media/')) {
      const privateMedia = pathname.startsWith('/media/music/uploads/') || pathname.startsWith('/media/fonts/') || pathname.startsWith('/media/covers/');
      if (privateMedia) {
        const viewer = authUser(req);
        const allowed = !!viewer && (
          pathname.startsWith(`/media/music/uploads/${viewer.id}/`) ||
          pathname.startsWith(`/media/fonts/${viewer.id}/`) ||
          (db.music || []).some((m) => m.ownerId === viewer.id && m.file === pathname) ||
          (db.fonts || []).some((f) => f.ownerId === viewer.id && f.file === pathname) ||
          db.projects.some((p) => p.ownerId === viewer.id && String(p.cover || '').split('?')[0] === pathname)
        );
        if (!allowed) return fail(res, 401, '请先登录');
      }
      const file = safeJoin(PUBLIC, pathname);
      if (!file) return fail(res, 403, '非法路径');
      return serveFile(req, res, file);
    }
    if (pathname.startsWith('/uploads/')) {
      const viewer = authUser(req);
      const allowed = !!viewer && (
        pathname.startsWith(`/uploads/${viewer.id}/`) ||
        db.projects.some((p) => p.ownerId === viewer.id && (p.media || []).some((m) => [m.file, m.thumb, m.preview].includes(pathname)))
      );
      if (!allowed) return fail(res, 401, '请先登录');
      const file = safeJoin(DATA, pathname);
      if (!file) return fail(res, 403, '非法路径');
      return serveFile(req, res, file, null, url.searchParams.get('download') === '1');
    }
    if (pathname.startsWith('/renders/')) {
      const viewer = authUser(req);
      const allowed = !!viewer && db.projects.some((p) => p.ownerId === viewer.id && (p.renders || []).some((r) => r.file === pathname || r.poster === pathname));
      if (!allowed) return fail(res, 401, '请先登录');
      const file = safeJoin(DATA, pathname);
      if (!file) return fail(res, 403, '非法路径');
      return serveFile(req, res, file, null, url.searchParams.get('download') === '1');
    }

    if (pathname.startsWith('/s/')) {
      const token = pathname.slice(3);
      const found = findAllRenders().find(({ render }) => render.shareToken === token && render.shareEnabled);
      if (!found) {
        res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
        return res.end('<!doctype html><meta charset="utf-8"><body style="background:#08090b;color:#eee;font-family:sans-serif;padding:60px"><h1>链接无效或已关闭分享</h1><p><a style="color:#d8a25e" href="/">返回旅忆导演</a></p></body>');
      }
      const origin = `${url.protocol}//${req.headers.host}`;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(shareHtml(found.project, found.render, token, origin));
    }

    // built app
    let file = path.join(DIST, pathname === '/' ? 'index.html' : pathname);
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) file = path.join(DIST, 'index.html');
    if (fs.existsSync(file)) return serveFile(req, res, file, null, false);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><meta charset="utf-8"><title>旅忆导演</title><body style="background:#0b0c0e;color:#eee;font-family:sans-serif;padding:50px"><h1>旅忆导演</h1><p>前端尚未构建。请运行 <code>npm run build</code>，或使用 <code>npm run dev</code> 开发模式。</p></body>');
  } catch (e) {
    console.error('[server]', e);
    if (!res.headersSent) fail(res, 500, e.message || '服务器错误');
    else res.end();
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Travel Director server: http://${HOST}:${PORT}`);
  console.log(`data dir: ${DATA}`);
});

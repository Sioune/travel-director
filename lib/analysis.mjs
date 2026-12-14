import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(HERE);
const PY = process.env.PYTHON || 'python';

export function pythonAnalysis(file, type, timeoutMs = 240000) {
  return new Promise((resolve, reject) => {
    const script = path.join(ROOT, 'tools', 'analyze_media.py');
    const child = spawn(PY, [script, '--file', file, '--type', type], {
      env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
    });
    const out = [];
    const err = [];
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { child.kill(); } catch {}
      reject(new Error('媒体分析超时'));
    }, timeoutMs);
    child.stdout.on('data', (d) => out.push(d));
    child.stderr.on('data', (d) => err.push(d));
    child.on('error', (e) => {
      if (settled) return;
      settled = true; clearTimeout(timer); reject(e);
    });
    child.on('close', (code) => {
      if (settled) return;
      settled = true; clearTimeout(timer);
      const text = Buffer.concat(out).toString('utf8').trim();
      const last = text.split(/\r?\n/).filter(Boolean).pop();
      try {
        const data = JSON.parse(last);
        if (data.error) reject(new Error(data.error));
        else resolve(data);
      } catch (e) {
        reject(new Error(Buffer.concat(err).toString('utf8').slice(-500) || '分析结果无法解析'));
      }
    });
  });
}

const TYPE_ORDER = ['餐食', '夜景', '街景', '交通', '人物', '风景', '建筑', '室内'];

export function normalizeAnalysis(raw, fallback = {}) {
  const tech = raw?.technical || {};
  const scores = raw?.tags || {};
  const scene = raw?.scenes || {};
  const faces = Number(tech.faces || 0);
  let tags = [];
  if ((scores['餐食'] || 0) >= 0.30) tags.push('餐食');
  if ((scores['夜景'] || 0) >= 0.20) tags.push('夜景');
  if ((scores['街景'] || 0) >= 0.30 || (scene['市场'] || 0) >= 0.45 || (scene['街道'] || 0) >= 0.55) tags.push('街景');
  if ((scores['交通'] || 0) >= 0.30) tags.push('交通');
  if ((scores['人物'] || 0) >= 0.22 || (scores['合影'] || 0) >= 0.20 || faces >= 2) tags.push('人物');
  const scenic = Math.max(
    scores['风景'] || 0, scene['寺庙'] || 0, scene['神社'] || 0, scene['竹林'] || 0,
    scene['河流'] || 0, scene['桥梁'] || 0, scene['山'] || 0, scene['湖'] || 0, scene['雪'] || 0,
  );
  if (scenic >= 0.22 || (scores['自然特写'] || 0) >= 0.45) tags.push('风景');
  if ((scores['建筑'] || 0) >= 0.40 || (scene['寺庙'] || 0) >= 0.45) tags.push('建筑');
  if ((scores['室内'] || 0) >= 0.40) tags.push('室内');
  tags = [...new Set(tags)];
  if (!tags.length) tags = fallback.tags?.length ? fallback.tags : ['风景'];
  tags.sort((a, b) => TYPE_ORDER.indexOf(a) - TYPE_ORDER.indexOf(b));

  const sceneType = Object.entries(scene).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  const sharpness = tech.sharpness ?? fallback.sharpness ?? 70;
  const exposure = tech.exposure ?? fallback.exposure ?? 75;
  let status = 'good';
  let note = '';
  if ((tech.overRatio || 0) > 0.28 || (tech.brightness || 0) > 246) { status = 'overexposed'; note = '高光溢出，建议少用'; }
  else if (sharpness < 20 || (tech.underRatio || 0) > 0.52) { status = 'soft'; note = '画面偏软，建议少用'; }

  const aesthetic = raw?.aesthetic || {};
  const aestheticScore = Math.round(Math.max(0, Math.min(100,
    sharpness * 0.30 + exposure * 0.22 + Math.min(100, (tech.composition || 0) * 220) * 0.16 +
    Math.min(100, (tech.colorfulness || 0) * 1.2) * 0.12 + Math.min(faces, 4) * 2.2 +
    (aesthetic.pro || 0.5) * 16,
  )));

  return {
    tags,
    primaryTag: tags[0],
    quality: {
      sharpness: Math.round(sharpness), exposure: Math.round(exposure),
      brightness: Math.round(tech.brightness ?? 120), contrast: Math.round(tech.contrast ?? 0),
      colorfulness: tech.colorfulness || 0, faces,
      status, note,
    },
    faces,
    faceBoxes: tech.faceBoxes || [],
    hash: tech.hash || fallback.hash || null,
    composition: tech.composition || 0,
    aestheticScore,
    sceneType,
    sceneScores: scene,
    shots: (raw?.shots || []).map((s) => ({
      start: s.start, end: s.end, duration: s.duration, thumbTime: s.thumbTime,
      motion: s.motion, quality: s.technical ? {
        sharpness: Math.round(s.technical.sharpness || 0),
        exposure: Math.round(s.technical.exposure || 0),
        faces: s.technical.faces || 0,
        colorfulness: s.technical.colorfulness || 0,
      } : null,
      tags: s.tags || {},
      sceneScores: s.scenes || {},
      hash: s.technical?.hash || null,
    })),
    analysis: {
      model: 'clip-vit-base-patch32 + yunet + opencv',
      scores, scenes: scene, aesthetic,
      composition: tech.composition || 0,
      colorfulness: tech.colorfulness || 0,
      analyzedAt: new Date().toISOString(),
    },
  };
}

export function loadEngineAnalysis(file, type) {
  try {
    const cacheFile = path.join(ROOT, 'data', 'analysis-cache.json');
    if (!fs.existsSync(cacheFile)) return null;
    const cache = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
    return cache[file] || null;
  } catch { return null; }
}

export function hammingHex(a, b) {
  if (!a || !b) return 64;
  let x = BigInt('0x' + a) ^ BigInt('0x' + b);
  let n = 0;
  while (x) { n += Number(x & 1n); x >>= 1n; }
  return n;
}

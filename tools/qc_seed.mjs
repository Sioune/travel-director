import fs from 'node:fs';
import path from 'node:path';
import { ffprobe, runWithStderr } from '../lib/media.mjs';

const db = JSON.parse(fs.readFileSync('data/db.json', 'utf8'));
for (const project of db.projects) {
  for (const r of project.renders || []) {
    const file = path.join('data', r.file.replace(/^\/renders\//, 'renders/'));
    if (!fs.existsSync(file)) { console.log('missing', file); continue; }
    const probe = await ffprobe(file);
    const v = (probe.streams || []).find((s) => s.codec_type === 'video') || {};
    const a = (probe.streams || []).some((s) => s.codec_type === 'audio');
    const duration = Number(probe.format?.duration || r.duration);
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
    const durationOk = Math.abs(duration - r.duration) < 1.5;
    const resolutionOk = v.width === r.width && v.height === r.height;
    const loudnessOk = !lufs || (lufs > -20 && lufs < -11);
    r.duration = Number(duration.toFixed(2));
    r.bytes = fs.statSync(file).size;
    r.qc = {
      passed: durationOk && resolutionOk && a && loudnessOk && blackSegments.length === 0,
      durationOk, resolutionOk, audioOk: a, loudnessOk,
      duration: r.duration, width: v.width, height: v.height,
      integratedLufs: lufs, truePeak: peak, blackSegments,
      checkedAt: new Date().toISOString(),
      notes: [
        !durationOk ? '时长与方案不一致' : null,
        !resolutionOk ? '分辨率不符合输出规格' : null,
        !a ? '成片缺少音轨' : null,
        !loudnessOk ? '响度偏离 -16 LUFS 目标' : null,
        blackSegments.length ? `检测到 ${blackSegments.length} 段黑场` : null,
      ].filter(Boolean),
    };
    console.log(project.id, r.ratio, r.duration, (r.bytes / 1048576).toFixed(1) + 'MB', 'LUFS', lufs, 'QC', r.qc.passed, r.qc.notes);
  }
}
fs.writeFileSync('data/db.json', JSON.stringify(db, null, 2));
fs.writeFileSync('data/db.seed-backup.json', JSON.stringify(db, null, 2));
console.log('updated QC');

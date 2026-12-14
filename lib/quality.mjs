/**
 * Deterministic, inspectable quality report for a plan.
 * This is not a substitute for human taste; it catches structural problems:
 * rushed/static pacing, weak scene/tag variety, missing story beats and
 * duration drift.
 */
export function evaluatePlan(project, plan) {
  const clips = plan?.clips || [];
  if (!clips.length) {
    return { score: 0, grade: 'D', issues: ['方案没有镜头'], metrics: {}, evaluatedAt: new Date().toISOString() };
  }
  const media = new Map((project.media || []).map((m) => [m.id, m]));
  const used = clips.map((c) => media.get(c.mediaId)).filter(Boolean);
  const scenes = new Set(used.map((m) => m.sceneId).filter(Boolean));
  const tags = [...new Set(used.map((m) => m.primaryTag).filter(Boolean))];
  const roles = clips.reduce((a, c) => { a[c.role || 'explore'] = (a[c.role || 'explore'] || 0) + 1; return a; }, {});
  const avgShot = clips.reduce((a, c) => a + c.duration, 0) / clips.length;
  const beat = plan.bpm ? 60 / plan.bpm : 0;
  const halfBeat = beat / 2;
  const aligned = halfBeat ? clips.filter((c) => {
    const r = Math.abs(c.duration / halfBeat - Math.round(c.duration / halfBeat));
    return r < 0.16;
  }).length / clips.length : 0;
  const videoRatio = used.filter((m) => m.type === 'video').length / Math.max(1, used.length);
  const goodRatio = used.filter((m) => ['good', 'ok', ''].includes(m.quality?.status || 'good')).length / Math.max(1, used.length);
  const durationRatio = plan.targetDuration ? plan.totalDuration / plan.targetDuration : 1;
  const chapters = plan.storyline?.chapters?.length || 0;
  const highlights = plan.storyline?.highlights?.length || 0;

  const issues = [];
  if (avgShot < 2.2) issues.push('镜头偏碎，平均镜头短于 2.2 秒');
  if (avgShot > 6.5) issues.push('镜头偏长，平均镜头超过 6.5 秒');
  if (beat && aligned < 0.65) issues.push('卡点率偏低，部分镜头时长没有对齐节拍网格');
  if (scenes.size < Math.min(5, Math.max(2, Math.round(clips.length / 4)))) issues.push('场景覆盖偏窄，画面容易重复');
  if (tags.length < 3) issues.push('画面类型单一，缺少人物/餐食/街景等变化');
  if (!roles.opening) issues.push('缺少明确开场');
  if (!roles.closing) issues.push('缺少明确收束');
  if (highlights < 2) issues.push('高光镜头不足');
  if (chapters < 2) issues.push('章节结构不足');
  if (Math.abs(durationRatio - 1) > 0.18) issues.push('成片时长与目标偏差超过 18%');
  if (goodRatio < 0.75) issues.push('可用高质量素材占比偏低');

  const rhythm = 25 * (avgShot >= 2.2 && avgShot <= 6.5 ? 1 : 0.55) * (beat ? 0.6 + 0.4 * aligned : 0.7);
  const variety = 25 * (0.5 * Math.min(1, scenes.size / Math.max(4, Math.ceil(clips.length / 4))) + 0.5 * Math.min(1, tags.length / 5));
  const structure = 20 * ((roles.opening ? 0.3 : 0) + (roles.closing ? 0.3 : 0) + Math.min(0.4, highlights / 4 * 0.4));
  const material = 15 * (0.7 * goodRatio + 0.3 * Math.min(1, videoRatio + 0.3));
  const durationScore = 15 * Math.max(0, 1 - Math.abs(durationRatio - 1));
  const score = Math.max(0, Math.min(100, Math.round(rhythm + variety + structure + material + durationScore)));
  const grade = score >= 85 ? 'A' : score >= 72 ? 'B' : score >= 58 ? 'C' : 'D';
  return {
    score, grade,
    metrics: {
      clips: clips.length,
      averageShot: Number(avgShot.toFixed(2)),
      beatAligned: Number((aligned * 100).toFixed(1)),
      scenes: scenes.size,
      tags: tags.length,
      videoRatio: Number((videoRatio * 100).toFixed(1)),
      goodRatio: Number((goodRatio * 100).toFixed(1)),
      durationRatio: Number(durationRatio.toFixed(2)),
      highlights,
      chapters,
    },
    issues,
    evaluatedAt: new Date().toISOString(),
  };
}

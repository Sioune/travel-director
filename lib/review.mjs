/**
 * Independent review scorecard (100 points) modelled on the StarNext method.
 * It checks the plan, not the rendered pixels; render QC covers technical errors.
 */
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

export function reviewPlan(project, plan) {
  const clips = plan?.clips || [];
  const media = new Map((project.media || []).map((m) => [m.id, m]));
  const used = clips.map((c) => media.get(c.mediaId)).filter(Boolean);
  if (!clips.length) return { total: 0, grade: 'D', verdict: '需重做', items: [], issues: [] };
  const opening = clips[0];
  const closing = clips[clips.length - 1];
  const roles = new Set(clips.map((c) => c.role));
  const tags = [...new Set(used.map((m) => m.primaryTag).filter(Boolean))];
  const faces = used.reduce((a, m) => a + (m.faces || 0), 0);
  const withSpeech = used.filter((m) => m.transcript?.text).length;
  const emotionKinds = new Set((plan.storyline?.emotionCurve || []).map((e) => e.id)).size;
  const avgShot = clips.reduce((a, c) => a + c.duration, 0) / clips.length;
  const beat = plan.bpm ? 60 / plan.bpm / 2 : 0;
  const beatAligned = beat ? clips.filter((c) => Math.abs(c.duration / beat - Math.round(c.duration / beat)) < 0.16).length / clips.length : 0;
  const good = used.filter((m) => ['good', 'ok', ''].includes(m.quality?.status || 'good')).length / Math.max(1, used.length);
  const sharp = used.reduce((a, m) => a + (m.quality?.sharpness || 55), 0) / Math.max(1, used.length);
  const aesthetic = used.reduce((a, m) => a + (m.aestheticScore || 50), 0) / Math.max(1, used.length);
  const transitionTypes = new Set(clips.map((c) => c.transition?.type).filter(Boolean));
  const longFades = clips.filter((c) => c.transition?.type === 'fade' && c.transition.duration > 1.0).length;
  const hook = clamp(
    (opening.role === 'opening' ? 4 : 0) +
    (opening.duration <= 4.2 ? 3 : 1) +
    ((media.get(opening.mediaId)?.faces || 0) > 0 ? 2 : 0) +
    (opening.caption?.enabled ? 2 : 0) +
    (['夜景', '街景', '人物', '餐食'].includes(media.get(opening.mediaId)?.primaryTag) ? 2 : 0) +
    (plan.genre === 'hype' ? 2 : 0), 0, 15);
  const story = clamp(
    ((plan.storyline?.chapters?.length || 0) >= 3 ? 4 : 1) +
    (opening.role === 'opening' ? 3 : 0) + (closing.role === 'closing' ? 3 : 0) +
    ((plan.storyline?.highlights?.length || 0) >= 2 ? 3 : 0) +
    (plan.concept ? 1 : 0) + (roles.size >= 3 ? 1 : 0), 0, 15);
  const emotion = clamp(
    Math.min(6, Math.round(faces / Math.max(1, clips.length) * 1.5)) +
    Math.min(4, withSpeech) +
    (['人物', '餐食', '室内'].filter((t) => tags.includes(t)).length * 1.5) +
    Math.min(3, tags.length / 2) + Math.min(3, emotionKinds) + 2, 0, 20);
  const visual = clamp(good * 4 + (sharp / 100) * 3 + (aesthetic / 100) * 3, 0, 10);
  const rhythm = clamp((avgShot >= 2.2 && avgShot <= 6.8 ? 4 : 1) + beatAligned * 4 + (plan.beatSync ? 2 : 0), 0, 10);
  const transitions = clamp(Math.min(4, transitionTypes.size) + (longFades === 0 ? 3 : 0) + (clips.length > 12 ? 2 : 1), 0, 10);
  const music = clamp((plan.bpm ? 4 : 0) + (plan.beatSync ? 3 : 0) + (clips.some((c) => media.get(c.mediaId)?.hasAudio) ? 1 : 0) + 2, 0, 10);
  const ending = clamp((closing.role === 'closing' ? 4 : 0) + (plan.endLine ? 3 : 0) + (closing.caption?.enabled ? 2 : 0) + 1, 0, 10);

  const items = [
    { key: 'hook', label: '前三秒吸引力', score: hook, max: 15, note: '开场是否建立问题、动作或视觉钩子' },
    { key: 'story', label: '故事完整性', score: story, max: 15, note: '开场、铺垫、高潮、结尾能否互相解释' },
    { key: 'emotion', label: '情感共鸣', score: emotion, max: 20, note: '人物关系与情绪是否有真实素材支撑' },
    { key: 'visual', label: '画面美感', score: visual, max: 10, note: '清晰度、审美分与构图质量' },
    { key: 'rhythm', label: '剪辑节奏', score: rhythm, max: 10, note: '轻重、快慢与呼吸空间' },
    { key: 'transition', label: '转场与视觉创意', score: transitions, max: 10, note: '衔接是否有动机，特效是否抢戏' },
    { key: 'music', label: '音乐与音效', score: music, max: 10, note: '音乐是否帮助叙事，原声是否清楚' },
    { key: 'ending', label: '结尾记忆点', score: ending, max: 10, note: '最后几秒是否回应主题' },
  ];
  const total = Math.round(items.reduce((a, x) => a + x.score, 0));
  const grade = total >= 90 ? 'A' : total >= 80 ? 'B' : total >= 70 ? 'C' : 'D';
  const verdict = total >= 90 ? '优先交付' : total >= 80 ? '薄弱项优化' : total >= 70 ? '重排关键段落' : '重新策划创意';
  const issues = [];
  if (hook < 10) issues.push({ stage: '03 创意策划', problem: '前三秒缺少钩子', action: '把最强动作/人脸/夜景前置，缩短开场镜头' });
  if (story < 10) issues.push({ stage: '04 故事编排', problem: '故事段落不完整', action: '补齐开场、高潮铺垫与结尾回应' });
  if (emotion < 12) issues.push({ stage: '03 创意策划', problem: '情感支撑不足', action: '增加人物同框/现场原声，减少纯风景堆叠' });
  if (visual < 6) issues.push({ stage: '05 视听设计', problem: '画面质量或审美分偏低', action: '替换低分素材，统一调色与构图' });
  if (rhythm < 6) issues.push({ stage: '04 故事编排', problem: '节奏失衡', action: '重新安排镜头时长与快慢段落' });
  if (transitions < 6) issues.push({ stage: '05 视听设计', problem: '转场缺少动机', action: '优先动作/形状匹配，减少无意义特效' });
  if (music < 6) issues.push({ stage: '05 视听设计', problem: '音乐与画面未协同', action: '重选配乐或重新卡点' });
  if (ending < 6) issues.push({ stage: '04 故事编排', problem: '结尾缺少记忆点', action: '用人物原声/地标定格/首尾呼应收束' });
  return { total, grade, verdict, items, issues, checkedAt: new Date().toISOString() };
}

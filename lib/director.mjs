/**
 * StarNext-style director layer: audience, genre, weighting and creative intent.
 * The editor stays deterministic; these profiles change what the editor values.
 */
export const AUDIENCES = [
  { id: 'self', name: '自己', hint: '个人经历、细节与记忆' },
  { id: 'partner', name: '爱人', hint: '关注、陪伴、情感表达' },
  { id: 'child', name: '孩子', hint: '成长、探索、共同经历' },
  { id: 'friends', name: '朋友圈', hint: '精彩瞬间与生活体验' },
  { id: 'douyin', name: '抖音陌生观众', hint: '前三秒吸引力、视觉奇观' },
  { id: 'client', name: '商业客户', hint: '品牌价值、目的地卖点' },
];

export const GENRES = [
  {
    id: 'scenic', name: '风光大片', short: '风光',
    hint: '地理路线 + 视觉呼吸 + 山水记忆',
    weights: { visual: 30, emotion: 10, people: 5, narrative: 15, motion: 15, rarity: 15, transition: 10 },
    pace: { vertical: 3.5, horizontal: 4.7, maxShot: 5.4 },
    concept: '以地理与光影为线索，把一路的山河剪成一条有呼吸的路线。',
    strategy: '空间路线；开场用环境建立尺度，中段用移动镜头推进，结尾回到一个安静的地标。',
    openingDesign: { id: 'establish', label: '环境建立', description: '用宽景/航拍/环境声建立尺度，前三秒给一个地理钩子。' },
    endingDesign: { id: 'landmark', label: '地标定格', description: '最后一个地标定格，片尾字与开场地点形成回声。' },
  },
  {
    id: 'family', name: '家庭纪念片', short: '家庭',
    hint: '人物关系 + 共同记忆 + 情绪递进',
    weights: { visual: 10, emotion: 30, people: 25, narrative: 20, motion: 5, rarity: 5, transition: 5 },
    pace: { vertical: 4.4, horizontal: 6.2, maxShot: 9 },
    concept: '以人物关系和共同记忆为线索，把旅行剪成一段可以一起重看的家庭记忆。',
    strategy: '情绪递进；开场给人物一个动作，中段保留对话和同框，结尾让人物回到画面中心。',
    openingDesign: { id: 'people', label: '人物动作', description: '优先用有人脸/现场原声的镜头开场，让观众先认识人。' },
    endingDesign: { id: 'return', label: '回到人物', description: '结尾回到人物同框或一句原声，字幕只留一句家常话。' },
  },
  {
    id: 'hype', name: '高燃旅行片', short: '高燃',
    hint: '前三秒钩子 + 快节奏 + 视觉冲击',
    weights: { visual: 20, emotion: 15, people: 10, narrative: 15, motion: 20, rarity: 5, transition: 15 },
    pace: { vertical: 2.9, horizontal: 3.9, maxShot: 4.2 },
    concept: '以前三秒的视觉钩子开场，用快节奏和动作匹配把旅行剪成一支高能预告。',
    strategy: '悬念揭晓；开场前置最强镜头，中段用短镜头和动作匹配推进，结尾留一个反差或回声。',
    openingDesign: { id: 'cold-open', label: '高光前置', description: '把全程最强动作/夜景/人脸放到第一镜，先给冲击再解释。' },
    endingDesign: { id: 'echo', label: '反差回声', description: '结尾用一个安静的反差镜头或回望，快速收束不拖尾。' },
  },
];

export const MODES = [
  { id: 'fast', name: '快速成片', hint: '更少镜头 · 快速交付' },
  { id: 'pro', name: '专业导演', hint: '标准覆盖 · 结构评分' },
  { id: 'master', name: '大师创作', hint: '更宽覆盖 · 更多备选镜头' },
];

const byId = (list, id) => list.find((x) => x.id === id) || list[0];

export function genreFromStyle(styleId) {
  if (styleId === 'family') return 'family';
  if (styleId === 'vivid') return 'hype';
  return 'scenic';
}

export function directorProfile({ audience = 'self', genre, styleId = 'cinematic', mode = 'pro' } = {}) {
  const g = byId(GENRES, genre || genreFromStyle(styleId));
  const a = byId(AUDIENCES, audience);
  const voice = {
    self: '第一人称、具体、保留私人细节',
    partner: '克制、关注对方、少用宏大词',
    child: '温柔、蹲下来、保留动作和笑声',
    friends: '轻快、有梗、有现场感',
    douyin: '短句、先给钩子、少解释',
    client: '清晰、可信、突出目的地卖点',
  }[a.id];
  return {
    id: `${g.id}-${a.id}`,
    audience: a.id, audienceName: a.name,
    genre: g.id, genreName: g.name, genreShort: g.short,
    mode,
    weights: g.weights,
    pace: g.pace,
    concept: g.concept,
    strategy: g.strategy,
    openingDesign: g.openingDesign,
    endingDesign: g.endingDesign,
    voice,
    note: `${a.name} · ${g.name}：${g.concept} ${voice}`, 
  };
}

export function audienceBoost(media, profile) {
  const a = profile.audience;
  const faces = media.faces || 0;
  const tag = media.primaryTag || '风景';
  let s = 0;
  if (a === 'partner') s += Math.min(faces, 3) * 1.6 + (tag === '人物' ? 1.2 : 0);
  if (a === 'child') s += Math.min(faces, 4) * 1.4 + (['人物', '餐食', '室内'].includes(tag) ? 1 : 0);
  if (a === 'friends') s += (['餐食', '街景', '人物'].includes(tag) ? 1.4 : 0) + Math.min(faces, 3) * 0.5;
  if (a === 'douyin') s += (media.type === 'video' ? 1.8 : 0) + Math.min(faces, 3) * 0.8 + (tag === '夜景' ? 1 : 0);
  if (a === 'client') s += (['建筑', '风景', '夜景'].includes(tag) ? 1.2 : 0) + (media.aestheticScore || 0) / 50;
  if (a === 'self') s += media.transcript?.text ? 2.0 : 0;
  return s;
}

export function genreBoost(unit, profile) {
  const m = unit.media;
  const tag = m.primaryTag || '风景';
  const motion = unit.shot?.motion || 0;
  const faces = m.faces || 0;
  const g = profile.genre;
  let s = 0;
  if (g === 'scenic') {
    s += (['风景', '建筑', '夜景'].includes(tag) ? 2.2 : 0) + (m.aestheticScore || 0) / 40;
    s += m.type === 'video' ? 0.8 : 0;
  }
  if (g === 'family') {
    s += (faces ? Math.min(faces, 4) * 2.0 : 0) + (m.transcript?.text ? 2.6 : 0);
    s += (['人物', '餐食', '室内'].includes(tag) ? 1.6 : 0);
  }
  if (g === 'hype') {
    s += m.type === 'video' ? 2.4 : 0;
    s += Math.min(motion, 0.3) * 10;
    s += (['街景', '夜景', '餐食'].includes(tag) ? 1.0 : 0) + (faces ? 0.8 : 0);
  }
  return s + audienceBoost(m, profile);
}

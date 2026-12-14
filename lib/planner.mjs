import { CAPTIONS, GENERIC_CAPTIONS, END_LINES, STYLES, styleById } from './content.mjs';
import { directorProfile, genreBoost } from './director.mjs';

const RATIO_SIZE = {
  '9:16': { width: 1080, height: 1920 },
  '16:9': { width: 1920, height: 1080 },
};

const TIME_OF_DAY = [
  [0, 5, '凌晨'], [5, 8, '清晨'], [8, 11, '上午'], [11, 13, '午间'], [13, 17, '午后'], [17, 19, '傍晚'], [19, 24, '夜间'],
];

const TAG_BONUS = { 人物: 5.5, 餐食: 4.4, 夜景: 4.2, 街景: 2.6, 交通: 1.6, 风景: 1.8, 建筑: 1.5, 室内: 1.2 };
const STORY_ROLE_LABEL = {
  opening: '开场', explore: '展开', detail: '细节', highlight: '高光', closing: '收束',
};

const CONTEXT_CAPTIONS = {
  风景: {
    documentary: ['这一路的风景，替我们记住了{month}。', '把车窗摇下来，风里都是{season}的味道。', '有些风景，不需要滤镜。'],
    literary: ['风景从窗外流过，时间也跟着慢了下来。', '这一眼，够我们在很多年后想起。', '光落在远处，旅途忽然有了形状。'],
    humorous: ['说好只看一眼，结果又拍了二十张。', '风景很美，就是风有点不配合。', '这一站，手机内存开始告急。'],
  },
  人物: {
    documentary: ['镜头里有人，旅途才算真正发生。', '同行的人，是这趟旅行最好的注释。', '我们在画面里，也在彼此的回忆里。'],
    literary: ['有人同行，风景才不只是风景。', '你站在光里，旅途就有了温度。', '很多年后，我们会记得这一刻的并肩。'],
    humorous: ['说好只拍风景，最后全是人。', '笑得最自然的，往往是没准备好的那张。', '合影的秘诀：多拍，总有一张能看。'],
  },
  餐食: {
    documentary: ['在{location}坐下，吃一口当地的味道。', '旅行的一半，在餐桌上。', '热腾腾的一口，比攻略更可靠。'],
    literary: ['食物冒着热气，陌生的城市就有了温度。', '把当地的味道，留在这一天的最后。', '一顿饭的工夫，我们和这座城市熟了起来。'],
    humorous: ['说好少吃一点，最后又加了一碗。', '菜单看不懂，但点什么都好吃。', '这趟旅行的卡路里，回去再算。'],
  },
  街景: {
    documentary: ['拐进{location}的街巷，时间慢了一拍。', '街角的光，比景点更像日常。', '沿着这条路走，城市慢慢展开。'],
    literary: ['街巷把光切成一段一段，我们慢慢走。', '城市的秘密，都藏在拐角后面。', '没有目的地的时候，反而看见了更多。'],
    humorous: ['导航说直走，我们拐进了最好看的那条巷子。', '说好只逛十分钟，结果又迷路了。', '这条街很适合散步，也很适合走丢。'],
  },
  交通: {
    documentary: ['在路上，是旅行最诚实的一部分。', '从一个地方到另一个地方，风景换了。', '车窗外的世界，一帧一帧往后退。'],
    literary: ['车窗外，风景和心事一起后退。', '在路上，时间有了另一种速度。', '去往下一站的路上，我们都不说话。'],
    humorous: ['坐错一次车，多看一座城。', '导航很努力，我们很随缘。', '赶车的时候，人人都是短跑选手。'],
  },
  夜景: {
    documentary: ['灯亮起来之后，{location}才露出另一面。', '夜色把城市的声音调低了。', '一天的疲惫，在灯下慢慢散开。'],
    literary: ['灯一盏盏亮起，夜就有了层次。', '夜色把陌生城市泡得很软。', '灯光落在肩上，像一句晚安。'],
    humorous: ['白天没拍够，晚上继续。', '夜景很美，就是手有点抖。', '灯火通明，我们的电量见底。'],
  },
  建筑: {
    documentary: ['木头和石头，替这座城记着时间。', '抬头看，屋檐把天空切成了几块。', '老建筑不说话，但到处都是细节。'],
    literary: ['一千年的木头，接住了这一季的光。', '屋檐下走过，像穿过一段旧时光。', '建筑把时间留在了原地。'],
    humorous: ['仰拍到脖子酸，才换来这一张。', '这里的每一根柱子，都比我们年纪大。', '拍照五分钟，看说明牌半小时。'],
  },
  室内: {
    documentary: ['推门进去，光线忽然安静下来。', '室内的一盏灯，让旅途有了停顿。', '在这里坐一会儿，再出发。'],
    literary: ['窗内是另一个季节，窗外是整座城。', '光线落在桌面上，时间也跟着停下来。', '旅行中的停顿，往往最像生活。'],
    humorous: ['进来躲雨，顺便点了一杯。', '本来只想坐十分钟，结果待了一下午。', '这里的椅子，比景点更让人留恋。'],
  },
};

export function timeOfDay(date) {
  const text = String(date || '');
  const wall = text.match(/T(\d{2}):/);
  const h = wall ? Number(wall[1]) : new Date(date).getHours();
  for (const [start, end, label] of TIME_OF_DAY) if (h >= start && h < end) return label;
  return '夜间';
}

export function pad2(n) { return String(n).padStart(2, '0'); }

export function dayKey(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function dateLabel(iso) {
  if (!iso) return '时间不明';
  const d = new Date(iso);
  return `${pad2(d.getMonth() + 1)}.${pad2(d.getDate())}`;
}

export function fmtDuration(sec = 0) {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${pad2(s % 60)}`;
}

function hamming(a, b) {
  if (!a || !b) return 64;
  try {
    let x = BigInt('0x' + a) ^ BigInt('0x' + b);
    let n = 0;
    while (x) { n += Number(x & 1n); x >>= 1n; }
    return n;
  } catch { return 64; }
}

export function buildScenes(project) {
  const old = new Map((project.scenes || []).map((s) => [s.id, s]));
  const media = [...project.media].sort((a, b) => {
    if (!a.capturedAt) return 1;
    if (!b.capturedAt) return -1;
    return new Date(a.capturedAt) - new Date(b.capturedAt);
  });
  const groups = [];
  let current = null;
  for (const m of media) {
    if (!m.capturedAt) { m.sceneId = 'scene-unknown'; continue; }
    const sameDay = current && dayKey(current.startAt) === dayKey(m.capturedAt);
    const gap = current ? (new Date(m.capturedAt) - new Date(current.endAt)) / 60000 : Infinity;
    const samePlace = current && current.location === m.location;
    if (!current || !sameDay || !samePlace || gap > 50) {
      current = {
        id: `scene-${groups.length + 1}`,
        location: m.location,
        startAt: m.capturedAt,
        endAt: m.capturedAt,
        day: dayKey(m.capturedAt),
        mediaIds: [],
      };
      groups.push(current);
    }
    current.endAt = m.capturedAt;
    current.mediaIds.push(m.id);
    m.sceneId = current.id;
  }
  return groups.map((g, i) => {
    const prev = old.get(g.id);
    return {
      ...g,
      name: prev?.manualName || `${g.location}·${timeOfDay(g.startAt)}`,
      manualName: prev?.manualName || null,
      order: i,
      cover: project.media.find((m) => m.id === g.mediaIds[0])?.thumb,
      count: g.mediaIds.length,
    };
  });
}

function pickFromBank(bank, tone, seed, used, key) {
  const list = (bank && (bank[tone] || bank.literary)) || GENERIC_CAPTIONS[tone] || GENERIC_CAPTIONS.literary;
  const usedSet = used[key] || new Set();
  for (let k = 0; k < list.length; k++) {
    const idx = (seed + k) % list.length;
    if (!usedSet.has(idx)) { usedSet.add(idx); used[key] = usedSet; return list[idx]; }
  }
  return list[seed % list.length];
}

function fillContext(text, media, project) {
  const month = media.capturedAt ? `${new Date(media.capturedAt).getMonth() + 1}月` : '这个季节';
  const season = media.capturedAt ? ({ 3: '春天', 4: '春天', 5: '春天', 6: '夏天', 7: '夏天', 8: '夏天', 9: '秋天', 10: '秋天', 11: '秋天', 12: '冬天', 1: '冬天', 2: '冬天' }[new Date(media.capturedAt).getMonth() + 1] || '旅途') : '旅途';
  const location = media.location && media.location !== '未识别地点' ? media.location : (project?.destination || '这里');
  return text.replaceAll('{month}', month).replaceAll('{season}', season).replaceAll('{location}', location);
}

function speechLine(media) {
  const text = media?.transcript?.text || '';
  if (!text) return '';
  const parts = text.split(/[。！？!?；;\n]/).map((x) => x.trim()).filter((x) => x.length >= 6);
  const line = parts[0] || text.trim();
  return line.length > 30 ? line.slice(0, 28) + '…' : line;
}

const EMOTIONS = [
  { id: 'calm', label: '宁静' },
  { id: 'warm', label: '温馨' },
  { id: 'joy', label: '快乐' },
  { id: 'excited', label: '兴奋' },
  { id: 'awe', label: '震撼' },
  { id: 'farewell', label: '告别' },
];

function emotionFor(media, role, index) {
  let id = 'calm';
  if (role === 'closing') id = 'farewell';
  else if (role === 'opening') id = 'calm';
  else if (role === 'highlight') id = (media.transcript?.text || (media.faces || 0) >= 3 || media.primaryTag === '人物') ? 'warm' : 'awe';
  else if (media.transcript?.text || (media.faces || 0) >= 3 || media.primaryTag === '人物') id = 'warm';
  else if (media.primaryTag === '夜景') id = 'awe';
  else if (media.type === 'video' && (index % 3 !== 0)) id = 'excited';
  else if (['餐食', '街景'].includes(media.primaryTag)) id = 'joy';
  const base = { opening: 52, explore: 62, detail: 48, highlight: 86, closing: 74 }[role] || 60;
  const intensity = Math.round(Math.max(25, Math.min(96, base + Math.min(media.faces || 0, 4) * 3 + (media.type === 'video' ? 3 : 0))));
  return { id, label: EMOTIONS.find((x) => x.id === id)?.label || '宁静', intensity };
}

function captionFor(media, role, tone, seed, used, project, idxInScene) {
  const speech = speechLine(media);
  if (speech && role !== 'detail' && !used[`speech:${media.id}`]) {
    used[`speech:${media.id}`] = true;
    return speech;
  }
  if (role === 'opening') {
    const bank = {
      documentary: ['{destination}，我们到了。', '第一站，{location}。'],
      literary: ['从{location}开始，把{season}装进行李。', '{destination}的第一眼，比想象中更安静。'],
      humorous: ['到{location}的第一件事，先发个呆。', '{destination}，请多关照。'],
    };
    const text = pickFromBank(bank, tone, seed, used, `open:${media.id}`);
    return fillContext(text, media, project).replaceAll('{destination}', project?.destination || '目的地');
  }
  if (role === 'closing') {
    const bank = {
      documentary: ['最后一眼，留给{location}。', '旅程到这里，先告一段落。'],
      literary: ['把{season}装进口袋，和{destination}说再见。', '最后一场灯，替我们收好这趟旅行。'],
      humorous: ['行李超重，回忆也超重。', '{destination}，下次还来。'],
    };
    const text = pickFromBank(bank, tone, seed, used, `close:${media.id}`);
    return fillContext(text, media, project).replaceAll('{destination}', project?.destination || '这里');
  }
  const bank = CAPTIONS[media.location];
  if (bank && bank[tone]?.length) {
    return pickFromBank(bank, tone, seed + idxInScene, used, `loc:${media.location}`);
  }
  return fillContext(pickFromBank(CONTEXT_CAPTIONS[media.primaryTag] || CONTEXT_CAPTIONS.风景, tone, seed, used, `tag:${media.primaryTag || '风景'}`), media, project);
}

function motionFor(media, index) {
  const portrait = (media.height || 0) >= (media.width || 0);
  const pool = portrait
    ? ['pan-up', 'zoom-in', 'pan-down', 'zoom-out']
    : ['zoom-in', 'pan-right', 'zoom-out', 'pan-left'];
  return pool[index % pool.length];
}

export function makeClip(media, dur, options) {
  const { style, ratio, index, variantSeed = 0, used = {}, tone = 'literary', project, role = 'explore', sourceStart = 0, sceneIndex = 0 } = options;
  const t = style.transitions[index % style.transitions.length];
  const transition = {
    type: t,
    duration: index === 0 ? 0.8 : Math.min(ratio === '9:16' ? 0.48 : 0.68, dur * 0.2),
  };
  return {
    id: `c-${media.id}-${index}`,
    mediaId: media.id,
    sceneId: media.sceneId,
    sourceStart: Number(sourceStart.toFixed(2)),
    duration: Number(dur.toFixed(2)),
    transition,
    motion: motionFor(media, index),
    role,
    roleLabel: STORY_ROLE_LABEL[role] || role,
    emotion: emotionFor(media, role, index),
    label: {
      enabled: true,
      location: media.location || '未识别地点',
      date: dateLabel(media.capturedAt),
    },
    caption: {
      enabled: false,
      text: captionFor(media, role, tone, variantSeed, used, project, sceneIndex),
      tone,
      edited: false,
    },
  };
}

export function recalcPlan(plan) {
  let cursor = 0;
  plan.clips.forEach((clip, i) => {
    let start = 0;
    if (i > 0) {
      const prev = plan.clips[i - 1];
      const t = Math.min(clip.transition.duration || 0.5, prev.duration * 0.45, clip.duration * 0.45);
      clip.transition.duration = Number(Math.max(0.15, t).toFixed(2));
      start = Math.max(0, prev.end - clip.transition.duration);
    } else {
      clip.transition = { ...clip.transition, duration: Math.min(clip.transition.duration || 0.8, clip.duration * 0.4) };
    }
    clip.start = Number(start.toFixed(2));
    clip.end = Number((start + clip.duration).toFixed(2));
    cursor = clip.end;
  });
  plan.totalDuration = Number((plan.clips.length ? plan.clips[plan.clips.length - 1].end : 0).toFixed(2));
  plan.size = RATIO_SIZE[plan.ratio];
  return plan;
}

function sceneOf(project, media) {
  return project.scenes.find((s) => s.id === media.sceneId);
}

function unitScore(unit, project, ratio, profile) {
  const m = unit.media;
  const q = m.quality || {};
  const shotQ = unit.shot?.quality || {};
  const sharp = shotQ.sharpness ?? q.sharpness ?? 60;
  const exposure = shotQ.exposure ?? q.exposure ?? 70;
  const faces = Math.max(m.faces || 0, shotQ.faces || 0);
  const aesthetic = m.aestheticScore ?? 55;
  const tag = m.primaryTag || '风景';
  let score = sharp * 0.32 + exposure * 0.20 + aesthetic * 0.22 + (TAG_BONUS[tag] || 0) * 1.8;
  score += Math.min(faces, 5) * 2.2;
  score += (m.type === 'video' ? 2.0 : 0) + Math.min(unit.shot?.motion || 0, 0.25) * 8;
  if (ratio === '9:16') score += faces >= 2 ? 2.5 : 0;
  else score += (tag === '风景' || tag === '建筑') ? 2.2 : 0;
  if (m.source === 'upload') score += 0.5;
  if (m.transcript?.text) score += 3.0;
  if (profile) score += genreBoost(unit, profile);
  return score;
}

function buildUnits(project, ratio, profile) {
  const eligible = project.media.filter((m) => !m.excluded && m.capturedAt && m.quality?.status !== 'soft' && m.quality?.status !== 'overexposed');
  const units = [];
  for (const m of eligible) {
    const scene = sceneOf(project, m);
    if (!scene) continue;
    if (m.type === 'video' && Array.isArray(m.shots) && m.shots.length >= 2) {
      const shots = [...m.shots]
        .filter((s) => s.duration >= 1.0)
        .sort((a, b) => (b.quality?.sharpness + (b.tags?.风景 || 0) * 20) - (a.quality?.sharpness + (a.tags?.风景 || 0) * 20))
        .slice(0, 3)
        .sort((a, b) => a.start - b.start);
      for (const shot of shots) {
        units.push({
          key: `${m.id}@${shot.start}`,
          media: m,
          scene,
          shot,
          sourceStart: shot.start,
          maxDuration: Math.max(1.2, Math.min(shot.duration, 7)),
          time: new Date(m.capturedAt).getTime() + shot.start * 1000,
        });
      }
    } else {
      units.push({
        key: m.id,
        media: m,
        scene,
        shot: m.shots?.[0] || null,
        sourceStart: 0,
        maxDuration: m.type === 'video' ? Math.min(m.duration || 8, 8) : null,
        time: new Date(m.capturedAt).getTime(),
      });
    }
  }
  // Drop near-duplicates in the same scene, keeping the stronger frame.
  units.forEach((u) => { u.score = unitScore(u, project, ratio, profile); });
  units.sort((a, b) => b.score - a.score);
  const kept = [];
  for (const u of units) {
    const dup = kept.find((k) => k.scene.id === u.scene.id && hamming(k.media.hash, u.media.hash) <= 6 && k.sourceStart === 0 && u.sourceStart === 0);
    if (dup) continue;
    kept.push(u);
  }
  kept.sort((a, b) => a.time - b.time);
  return kept;
}

function unitsByDay(units) {
  const map = new Map();
  for (const u of units) {
    const day = dayKey(u.media.capturedAt);
    if (!map.has(day)) map.set(day, []);
    map.get(day).push(u);
  }
  return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
}

function chooseStoryUnits(project, ratio, target, profile) {
  const units = buildUnits(project, ratio, profile);
  if (!units.length) return [];
  const days = unitsByDay(units);
  const vertical = ratio === '9:16';
  const maxClips = profile?.mode === 'fast' ? (vertical ? 24 : 28) : profile?.mode === 'master' ? 40 : (vertical ? 30 : 34);
  const pace = profile?.pace || { vertical: 3.35, horizontal: 4.55 };
  let targetCount = Math.round(target / (vertical ? pace.vertical : pace.horizontal));
  if (profile?.mode === 'fast') targetCount -= 3;
  if (profile?.mode === 'master') targetCount += 3;
  targetCount = Math.max(10, Math.min(maxClips, targetCount));
  const byKey = new Map(units.map((u) => [u.key, u]));
  const sceneCap = Math.max(vertical ? 2 : 3, Math.ceil(targetCount / Math.max(1, project.scenes.length)) + 1);
  const selected = new Map();
  const sceneCount = new Map();
  const dayCount = new Map();
  const add = (u, role) => {
    if (!u || selected.size >= maxClips) return;
    if ((sceneCount.get(u.scene.id) || 0) >= sceneCap) return;
    if (selected.has(u.key)) return;
    selected.set(u.key, { ...u, role });
    sceneCount.set(u.scene.id, (sceneCount.get(u.scene.id) || 0) + 1);
    dayCount.set(dayKey(u.media.capturedAt), (dayCount.get(dayKey(u.media.capturedAt)) || 0) + 1);
  };

  // Opening and closing are the earliest and latest moments of the trip.
  const firstDay = days[0]?.[1] || [];
  const lastDay = days[days.length - 1]?.[1] || [];
  const hooky = profile?.genre === 'hype' || profile?.audience === 'douyin';
  const opening = hooky
    ? [...firstDay].sort((a, b) => b.score - a.score)[0]
    : profile?.genre === 'family'
      ? [...firstDay].sort((a, b) => {
        const pa = (a.media.faces || 0) + (a.media.transcript?.text ? 3 : 0);
        const pb = (b.media.faces || 0) + (b.media.transcript?.text ? 3 : 0);
        return pb - pa || a.time - b.time;
      })[0]
      : [...firstDay].sort((a, b) => a.time - b.time)[0];
  const closing = [...lastDay].sort((a, b) => b.time - a.time)[0];
  if (opening) add(opening, 'opening');
  if (closing && closing.key !== opening?.key) add(closing, 'closing');

  // Each day gets at least one highlight and one quiet detail when possible.
  for (const [, dayUnits] of days) {
    const sorted = [...dayUnits].sort((a, b) => b.score - a.score);
    const highlight = sorted[0];
    add(highlight, 'highlight');
    const detail = [...dayUnits].sort((a, b) => {
      const q = (x) => (x.media.primaryTag === '风景' || x.media.primaryTag === '建筑' ? 4 : 0) + (x.media.type === 'video' ? -1 : 1);
      return q(b) - q(a);
    })[0];
    if (detail) add(detail, 'detail');
  }

  // Fill by score with day/scene balance.
  const dayCap = Math.ceil(targetCount / Math.max(1, days.length)) + 1;
  const pool = [...units].sort((a, b) => b.score - a.score);
  for (const u of pool) {
    if (selected.size >= targetCount) break;
    const dk = dayKey(u.media.capturedAt);
    if ((dayCount.get(dk) || 0) >= dayCap + 1) continue;
    add(u, u.score > (pool[0]?.score || 0) * 0.78 ? 'highlight' : 'explore');
  }
  // If still short, relax scene caps.
  for (const u of pool) {
    if (selected.size >= targetCount) break;
    if (!selected.has(u.key)) add(u, 'explore');
  }

  const ordered = [...selected.values()].sort((a, b) => a.time - b.time).slice(0, maxClips);
  ordered.forEach((u, i) => {
    if (i === 0) u.role = 'opening';
    else if (i === ordered.length - 1) u.role = 'closing';
    else if (u.role === 'opening' || u.role === 'closing') u.role = 'explore';
  });
  return ordered;
}

function beatInfo(project, ratio, style, options) {
  const musicId = options.musicId || (ratio === '9:16'
    ? (style.id === 'city' ? 'gion-night' : 'arashiyama')
    : (style.id === 'family' ? 'north-snow' : 'kyoto-dusk'));
  const catalog = options.musicCatalog || [];
  const track = catalog.find((m) => m.id === musicId);
  const bpm = Number(track?.bpm || options.bpm || 0) || 0;
  return { musicId, bpm, beat: bpm ? 60 / bpm : 0 };
}

function buildStoryline(project, clips, selected, ratio, music, options) {
  const days = [...new Set(clips.map((c) => dayKey(project.media.find((m) => m.id === c.mediaId)?.capturedAt)).filter(Boolean))];
  const chapters = [];
  for (const day of days) {
    const dayClips = clips.filter((c) => dayKey(project.media.find((m) => m.id === c.mediaId)?.capturedAt) === day);
    if (!dayClips.length) continue;
    const first = project.media.find((m) => m.id === dayClips[0].mediaId);
    const last = project.media.find((m) => m.id === dayClips[dayClips.length - 1].mediaId);
    const scenes = [...new Set(dayClips.map((c) => project.scenes.find((s) => s.id === c.sceneId)?.name).filter(Boolean))];
    const roles = dayClips.map((c) => c.role);
    const role = roles.includes('opening') ? 'opening' : roles.includes('closing') ? 'closing' : roles.includes('highlight') ? 'highlight' : 'explore';
    const date = new Date(`${day}T00:00:00`);
    const weekday = ['日', '一', '二', '三', '四', '五', '六'][date.getDay()];
    const title = role === 'opening'
      ? `抵达 · ${scenes[0] || first.location}`
      : role === 'closing' ? `告别 · ${last.location}` : `${pad2(date.getMonth() + 1)}.${pad2(date.getDate())} 周${weekday} · ${scenes[0] || first.location}`;
    chapters.push({
      id: `ch-${chapters.length + 1}`,
      day,
      date: day,
      title,
      role,
      summary: `${scenes.slice(0, 2).join('、')}${scenes.length > 2 ? ' 等' : ''} · ${dayClips.length} 个镜头`,
      clipIds: dayClips.map((c) => c.id),
      start: dayClips[0].start,
      end: dayClips[dayClips.length - 1].end,
    });
  }
  const highlights = clips
    .filter((c) => c.role === 'highlight' || c.role === 'closing')
    .slice(0, 4)
    .map((c) => {
      const m = project.media.find((x) => x.id === c.mediaId);
      let reason = '画质与构图综合得分最高';
      if (m.transcript?.text) reason = '有现场原声，保留旅行中的一句话';
      else if ((m.faces || 0) >= 3) reason = '画面中有人，情绪更近';
      else if (m.primaryTag === '夜景') reason = '夜景收束当天的情绪';
      else if (m.primaryTag === '餐食') reason = '餐食让旅行落地';
      else if (m.primaryTag === '风景') reason = '风景开阔，适合作为章节的呼吸点';
      return { clipId: c.id, mediaId: c.mediaId, reason, tag: m.primaryTag || '风景' };
    });
  const destinations = [...new Set(clips.map((c) => project.media.find((m) => m.id === c.mediaId)?.location).filter((x) => x && x !== '未识别地点'))];
  const first = project.media.find((m) => m.id === clips[0]?.mediaId);
  const last = project.media.find((m) => m.id === clips[clips.length - 1]?.mediaId);
  const daysCount = days.length || 1;
  const logline = `${first?.location || project.destination}的${timeOfDay(first?.capturedAt)}，到${last?.location || project.destination}的${timeOfDay(last?.capturedAt)}。${daysCount} 天，${clips.length} 个镜头。`;
  return {
    logline,
    arc: ['抵达', '展开', '高光', '收束'],
    chapters,
    highlights,
    destinations,
    emotionCurve: clips.map((c) => ({
      clipId: c.id,
      at: c.start,
      role: c.role,
      id: c.emotion?.id || 'calm',
      label: c.emotion?.label || '宁静',
      intensity: c.emotion?.intensity || 50,
    })),
    rhythm: {
      bpm: music.bpm || null,
      beatSync: !!music.bpm,
      averageShot: Number((clips.reduce((a, c) => a + c.duration, 0) / Math.max(1, clips.length)).toFixed(2)),
      cutsPerMinute: Number((60 / Math.max(0.1, clips.reduce((a, c) => a + c.duration, 0) / Math.max(1, clips.length))).toFixed(1)),
    },
    analysis: {
      mediaUsed: new Set(clips.map((c) => c.mediaId)).size,
      scenesUsed: new Set(clips.map((c) => c.sceneId)).size,
      facesUsed: clips.reduce((a, c) => a + (project.media.find((m) => m.id === c.mediaId)?.faces || 0), 0),
      ratio,
    },
    selectedCount: selected.length,
  };
}

export function generatePlan(project, ratio, options = {}) {
  const style = styleById(options.styleId || project.settings?.styleId || 'cinematic');
  const tone = options.tone || 'literary';
  const vertical = ratio === '9:16';
  const target = Number(options.targetDuration) || (vertical ? 96 : 156);
  const profile = directorProfile({
    audience: options.audience || project.settings?.audience || 'self',
    genre: options.genre || project.settings?.genre,
    styleId: style.id,
    mode: options.mode || project.settings?.mode || 'pro',
  });
  const music = beatInfo(project, ratio, style, options);
  const selected = chooseStoryUnits(project, ratio, target, profile);
  if (!selected.length) throw new Error('没有可用于编排的素材');
  const overlap = vertical ? 0.48 : 0.68;
  let base = (target + (selected.length - 1) * overlap) / selected.length;
  const maxShot = vertical
    ? (selected.length < 15 ? Math.max(profile?.pace?.maxShot || 5.4, 7.5) : (profile?.pace?.maxShot || 5.4))
    : Math.max(9, profile?.pace?.maxShot || 9);
  base = Math.max(vertical ? 2.0 : 3.0, Math.min(maxShot, base));
  const used = {};
  const sceneCounters = {};
  const clips = selected.map((u, i) => {
    const m = u.media;
    const sceneIdx = sceneCounters[m.sceneId] ?? 0;
    sceneCounters[m.sceneId] = sceneIdx + 1;
    const roleFactor = u.role === 'opening' ? 1.2 : u.role === 'closing' ? 1.22 : u.role === 'highlight' ? 1.08 : u.role === 'detail' ? 0.9 : 1;
    let dur = base * roleFactor;
    if (music.beat) {
      // Snap shot lengths to a musical phrase grid (half-beat granularity).
      const grid = music.beat / 2;
      dur = Math.round(dur / grid) * grid;
      if (dur < 1.8) dur = 2 / (music.bpm / 60 || 1);
      if (dur > (vertical ? 7.5 : 9)) dur = Math.min(vertical ? 7.5 : 9, Math.round(dur / music.beat) * music.beat);
    }
    dur = Math.max(1.4, Math.min(maxShot, dur));
    if (u.maxDuration) dur = Math.min(dur, Math.max(1.2, u.maxDuration));
    const clip = makeClip(m, dur, { style, ratio, index: i, variantSeed: sceneIdx, used, tone, project, role: u.role, sourceStart: u.sourceStart, sceneIndex: sceneIdx });
    clip.caption.enabled = u.role === 'opening' || u.role === 'closing' || u.role === 'highlight' || i % 4 === 1 || i % 5 === 2;
    clip.storyBeat = i;
    return clip;
  });
  // Keep the planned duration close to the target.
  const plan = {
    id: `plan-${project.id}-${ratio.replace(':', '')}-${Date.now()}`,
    version: (project.plans?.[ratio]?.version || 0) + 1,
    ratio,
    styleId: style.id,
    tone,
    musicId: music.musicId,
    bpm: music.bpm || null,
    beatSync: !!music.bpm,
    audience: profile.audience,
    genre: profile.genre,
    mode: profile.mode,
    concept: profile.concept,
    director: {
      audienceName: profile.audienceName, genreName: profile.genreName,
      concept: profile.concept, strategy: profile.strategy, note: profile.note,
    },
    openingDesign: profile.openingDesign,
    endingDesign: profile.endingDesign,
    title: `${project.title} · ${vertical ? '竖屏快剪' : '横屏纪念'}`,
    endLine: END_LINES[project.title] || END_LINES[project.destination] || '把旅途，剪成一部电影',
    targetDuration: target,
    captionStyle: {
      fontSize: vertical ? 46 : 42,
      fontFamily: 'Microsoft YaHei',
      position: 'bottom',
      stroke: true,
      letterSpacing: 0,
    },
    titleCard: { enabled: true, duration: 3.2 },
    endCard: { enabled: true, duration: 3.4 },
    clips,
    createdAt: new Date().toISOString(),
    status: 'draft',
  };
  recalcPlan(plan);
  plan.storyline = buildStoryline(project, clips, selected, ratio, music, options);
  plan.storyline.rhythm.totalDuration = plan.totalDuration;
  return plan;
}

export function applyStyle(plan, styleId) {
  const style = styleById(styleId);
  const oldStyle = styleById(plan.styleId);
  const factor = Math.max(0.88, Math.min(1.12, style.pace / oldStyle.pace));
  plan.clips.forEach((clip, i) => {
    clip.duration = Number(Math.max(1.6, Math.min(8, clip.duration * factor)).toFixed(2));
    if (i > 0) {
      clip.transition.type = style.transitions[i % style.transitions.length];
      clip.transition.duration = Math.min(plan.ratio === '9:16' ? 0.48 : 0.68, clip.duration * 0.2);
    }
  });
  const STYLE_BPM = { 'kyoto-dusk': 76, arashiyama: 96, 'gion-night': 70, 'north-snow': 60 };
  plan.styleId = style.id;
  plan.musicId = style.music;
  plan.bpm = STYLE_BPM[style.music] || plan.bpm || null;
  plan.beatSync = !!plan.bpm;
  plan.captionStyle.fontFamily = style.titleFont === 'Microsoft YaHei' ? 'Microsoft YaHei' : 'STZhongsong';
  recalcPlan(plan);
  if (plan.storyline?.rhythm) {
    plan.storyline.rhythm.averageShot = Number((plan.clips.reduce((a, c) => a + c.duration, 0) / Math.max(1, plan.clips.length)).toFixed(2));
    plan.storyline.rhythm.totalDuration = plan.totalDuration;
    plan.storyline.rhythm.bpm = plan.bpm;
    plan.storyline.rhythm.beatSync = !!plan.bpm;
  }
  return plan;
}

export function retoneCaptions(plan, tone) {
  const used = {};
  plan.clips.forEach((clip, i) => {
    if (clip.caption.edited) return;
    const media = { id: clip.mediaId, location: clip.label.location, capturedAt: null, primaryTag: null };
    // Keep hand-edited location captions; regenerate only with the same tone bank.
    const bank = CAPTIONS[clip.label.location];
    if (bank && bank[tone]?.length) {
      const list = bank[tone];
      const idx = i % list.length;
      clip.caption.text = list[idx];
    } else {
      clip.caption.text = pickFromBank(GENERIC_CAPTIONS, tone, i, used, `generic:${tone}`);
    }
    clip.caption.tone = tone;
  });
  plan.tone = tone;
  return plan;
}

export function projectStatus(project) {
  const jobs = project.renderJobs || [];
  if (jobs.some((j) => j.status === 'rendering' || j.status === 'queued')) return 'rendering';
  if (project.renders?.some((r) => r.status === 'completed')) return 'rendered';
  if (project.plans?.['9:16'] || project.plans?.['16:9']) return 'planned';
  if (project.media?.length) return 'ready';
  return 'empty';
}

export const STATUS_META = {
  empty: { label: '未导入素材', tone: 'muted' },
  ready: { label: '素材已就绪', tone: 'amber' },
  planned: { label: '已生成方案', tone: 'blue' },
  rendering: { label: '渲染中', tone: 'violet' },
  rendered: { label: '已成片', tone: 'green' },
};

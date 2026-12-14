import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildScenes, generatePlan, projectStatus } from './planner.mjs';
import { normalizeAnalysis } from './analysis.mjs';
import { STYLES } from './content.mjs';
import { evaluatePlan } from './quality.mjs';
import { reviewPlan } from './review.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const dims = JSON.parse(fs.readFileSync(path.join(HERE, 'media_dims.json'), 'utf8'));
const musicMeta = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'public', 'media', 'music', 'music.json'), 'utf8'));
let demoAnalysis = {};
try { demoAnalysis = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'data', 'analysis-demo.json'), 'utf8')); } catch {}

const q = (sharpness, exposure, status = 'good', note = '') => ({ sharpness, exposure, status, note });

const KYOTO = [
  ['k22', 'photo', '2026-11-12T15:40:00+09:00', '鸭川河畔', [35.0116, 135.772], ['风景'], q(78, 82)],
  ['k23', 'photo', '2026-11-12T16:05:00+09:00', '鸭川河畔', [35.0116, 135.772], ['风景'], q(86, 88)],
  ['kv1', 'video', '2026-11-12T16:10:00+09:00', '鸭川河畔', [35.0116, 135.772], ['风景'], q(84, 86)],
  ['k17', 'photo', '2026-11-12T17:10:00+09:00', '祇园·八坂通', [34.9985, 135.7805], ['街景'], q(82, 86)],
  ['k19', 'photo', '2026-11-12T18:45:00+09:00', '先斗町', [35.0052, 135.7712], ['餐食'], q(80, 84)],

  ['k01', 'photo', '2026-11-13T08:35:00+09:00', '清水寺', [34.9949, 135.785], ['风景'], q(88, 92)],
  ['k03', 'photo', '2026-11-13T08:44:00+09:00', '清水寺', [34.9949, 135.785], ['风景'], q(90, 90)],
  ['k04', 'photo', '2026-11-13T08:52:00+09:00', '清水寺', [34.9949, 135.785], ['风景'], q(84, 88)],
  ['k05', 'photo', '2026-11-13T09:01:00+09:00', '清水寺', [34.9949, 135.785], ['风景'], q(87, 90)],
  ['k18', 'photo', '2026-11-13T11:20:00+09:00', '八坂通', [34.9985, 135.7805], ['街景'], q(85, 88)],
  ['k40', 'photo', '2026-11-13T11:35:00+09:00', '八坂塔', [34.9985, 135.7805], ['风景'], q(48, 85, 'soft', '边缘偏软，建议少用')],
  ['k27', 'photo', '2026-11-13T14:35:00+09:00', '永观堂', [35.015, 135.7944], ['风景'], q(84, 86)],
  ['k28', 'photo', '2026-11-13T14:48:00+09:00', '永观堂', [35.015, 135.7944], ['风景'], q(86, 88)],

  ['k06', 'photo', '2026-11-14T07:05:00+09:00', '伏见稻荷', [34.9671, 135.7727], ['风景'], q(88, 90)],
  ['kv2', 'video', '2026-11-14T07:12:00+09:00', '伏见稻荷', [34.9671, 135.7727], ['风景'], q(86, 88)],
  ['k09', 'photo', '2026-11-14T07:25:00+09:00', '伏见稻荷', [34.9671, 135.7727], ['风景'], q(85, 88)],
  ['kv4', 'video', '2026-11-14T10:20:00+09:00', '东福寺', [34.9761, 135.7739], ['风景'], q(86, 86)],
  ['k24', 'photo', '2026-11-14T10:30:00+09:00', '东福寺', [34.9761, 135.7739], ['风景'], q(92, 90)],
  ['k25', 'photo', '2026-11-14T10:42:00+09:00', '东福寺', [34.9761, 135.7739], ['风景'], q(90, 88)],
  ['k26', 'photo', '2026-11-14T10:55:00+09:00', '东福寺', [34.9761, 135.7739], ['风景'], q(89, 90)],
  ['k21', 'photo', '2026-11-14T12:40:00+09:00', '锦市场', [35.005, 135.7649], ['街景'], q(76, 78)],
  ['k38', 'photo', '2026-11-14T12:52:00+09:00', '锦市场', [35.005, 135.7649], ['街景', '人物'], q(79, 58, 'overexposed', '高光溢出，建议少用')],
  ['k39', 'photo', '2026-11-14T13:05:00+09:00', '锦市场', [35.005, 135.7649], ['餐食'], q(81, 84)],

  ['k32', 'photo', '2026-11-15T07:10:00+09:00', '岚山竹林', [35.0172, 135.6712], ['风景'], q(85, 88)],
  ['kv3', 'video', '2026-11-15T07:18:00+09:00', '岚山竹林', [35.0172, 135.6712], ['风景'], q(84, 86)],
  ['k33', 'photo', '2026-11-15T07:30:00+09:00', '岚山竹林', [35.0172, 135.6712], ['风景'], q(88, 90)],
  ['k34', 'photo', '2026-11-15T07:42:00+09:00', '岚山竹林', [35.0172, 135.6712], ['风景'], q(83, 86)],
  ['k29', 'photo', '2026-11-15T10:15:00+09:00', '渡月桥', [35.0128, 135.6779], ['风景'], q(80, 84)],
  ['k30', 'photo', '2026-11-15T10:36:00+09:00', '渡月桥', [35.0128, 135.6779], ['风景'], q(52, 70, 'soft', '画面偏灰，建议少用')],
  ['k41', 'photo', '2026-11-15T11:00:00+09:00', '岚山小径', [35.0172, 135.6712], ['风景'], q(84, 88)],

  ['k35', 'photo', '2026-11-16T09:05:00+09:00', '金阁寺', [35.0394, 135.7292], ['风景'], q(88, 92)],
  ['k36', 'photo', '2026-11-16T09:20:00+09:00', '金阁寺', [35.0394, 135.7292], ['风景'], q(87, 90)],
  ['k16', 'photo', '2026-11-16T18:25:00+09:00', '祇园', [35.0037, 135.7788], ['夜景', '街景'], q(75, 80)],
  ['kv5', 'video', '2026-11-16T18:32:00+09:00', '祇园', [35.0037, 135.7788], ['夜景'], q(74, 78)],
  ['k37', 'photo', null, '京都·东山', [34.9985, 135.7805], ['街景'], q(82, 86)],
];

const DALI = [
  ['d01', 'photo', '2026-10-03T17:30:00+08:00', '洱海西岸', [25.72, 100.16], ['风景'], q(86, 88)],
  ['dv1', 'video', '2026-10-03T17:36:00+08:00', '洱海西岸', [25.72, 100.16], ['风景'], q(84, 86)],
  ['d02', 'photo', '2026-10-03T17:42:00+08:00', '洱海西岸', [25.72, 100.16], ['风景', '人物'], q(82, 84)],
  ['d03', 'photo', '2026-10-03T17:55:00+08:00', '洱海西岸', [25.72, 100.16], ['风景'], q(80, 84)],
  ['d11', 'photo', '2026-10-03T18:10:00+08:00', '洱海西岸', [25.72, 100.16], ['风景'], q(90, 90)],
  ['d05', 'photo', '2026-10-04T10:15:00+08:00', '大理古城', [25.69, 100.16], ['街景', '人物'], q(82, 86)],
  ['d06', 'photo', '2026-10-04T20:40:00+08:00', '大理古城', [25.69, 100.16], ['夜景', '街景'], q(78, 82)],
  ['d12', 'photo', '2026-10-05T09:20:00+08:00', '苍山', [25.68, 100.12], ['风景'], q(86, 88)],
  ['d09', 'photo', '2026-10-05T11:10:00+08:00', '苍山', [25.68, 100.12], ['风景'], q(84, 86)],
  ['d10', 'photo', '2026-10-05T15:30:00+08:00', '洱海·双廊', [25.9, 100.19], ['风景'], q(88, 90)],
];

const VIDEO_INFO = {
  kv1: [1920, 1080, 8], kv2: [1920, 1080, 9], kv3: [1080, 1920, 8],
  kv4: [1920, 1080, 7], kv5: [1080, 1920, 8], dv1: [1920, 1080, 8],
};

function makeMedia(group, slug, type, capturedAt, location, gps, tags, quality, addedAt) {
  const info = dims[slug] || {};
  const [vw, vh, vd] = VIDEO_INFO[slug] || [];
  return {
    id: slug,
    type,
    file: `/media/${group}/${slug}.${type === 'video' ? 'mp4' : 'jpg'}`,
    thumb: `/media/${group}/${slug}_t.jpg`,
    preview: `/media/${group}/${slug}_p.jpg`,
    width: type === 'video' ? vw : info.width,
    height: type === 'video' ? vh : info.height,
    bytes: info.bytes || 0,
    duration: type === 'video' ? vd : 0,
    capturedAt,
    unknownTime: !capturedAt,
    location,
    gps: { lat: gps[0], lng: gps[1] },
    tags,
    quality,
    excluded: false,
    source: 'demo',
    addedAt,
  };
}

const kyotoMedia = KYOTO.map(([slug, type, at, loc, gps, tags, quality]) =>
  makeMedia('kyoto', slug, type, at, loc, gps, tags, quality, '2026-11-17T10:12:00+08:00'));
const daliMedia = DALI.map(([slug, type, at, loc, gps, tags, quality]) =>
  makeMedia('dali', slug, type, at, loc, gps, tags, quality, '2026-10-08T21:30:00+08:00'));

function makeProject({ id, title, destination, destinationEn, countryEn, startDate, endDate, cover, media, settings, createdAt, updatedAt }) {
  const project = {
    id, title, destination, destinationEn, countryEn, startDate, endDate, cover,
    createdAt, updatedAt, media, plans: { '9:16': null, '16:9': null },
    planHistory: { '9:16': [], '16:9': [] },
    renders: [], renderJobs: [], scenes: [], settings, placeMemory: {},
    captionPresets: [], notes: '',
  };
  project.scenes = buildScenes(project);
  if (media.some((m) => !m.capturedAt)) {
    project.scenes.push({
      id: 'scene-unknown', location: '待归类', name: '时间不明', day: null,
      startAt: null, endAt: null, mediaIds: media.filter((m) => !m.capturedAt).map((m) => m.id),
      order: 999, cover: media.find((m) => !m.capturedAt)?.thumb, count: 1, manualName: null,
    });
  }
  return project;
}

const kyoto = makeProject({
  id: 'kyoto', title: '京都五日', destination: '京都', destinationEn: 'KYOTO', countryEn: 'JAPAN', startDate: '2026-11-12', endDate: '2026-11-16',
  cover: '/media/kyoto/k01_p.jpg', media: kyotoMedia,
  settings: { styleId: 'cinematic', captionTone: 'literary', audience: 'self', genre: 'scenic', mode: 'pro', targetVertical: 96, targetHorizontal: 156 },
  createdAt: '2026-11-17T09:30:00+08:00', updatedAt: '2026-11-29T11:40:00+08:00',
});
kyoto.heroCover = '/media/kyoto/k16_p.jpg';
const dali = makeProject({
  id: 'dali', title: '大理·洱海', destination: '大理', destinationEn: 'DALI', countryEn: 'YUNNAN', startDate: '2026-10-02', endDate: '2026-10-06',
  cover: '/media/dali/d11_p.jpg', media: daliMedia,
  settings: { styleId: 'light', captionTone: 'literary', audience: 'friends', genre: 'scenic', mode: 'pro', targetVertical: 60, targetHorizontal: 78 },
  createdAt: '2026-10-08T20:10:00+08:00', updatedAt: '2026-10-09T11:42:00+08:00',
});
dali.heroCover = '/media/dali/d01_p.jpg';
const hokkaido = makeProject({
  id: 'hokkaido', title: '北海道·道东', destination: '北海道', destinationEn: 'HOKKAIDO', countryEn: 'JAPAN', startDate: '2027-01-08', endDate: '2027-01-15',
  cover: '/media/hokkaido/h01_p.jpg', media: [],
  settings: { styleId: 'family', captionTone: 'literary', audience: 'child', genre: 'family', mode: 'pro', targetVertical: 90, targetHorizontal: 150 },
  createdAt: '2026-11-20T14:20:00+08:00', updatedAt: '2026-11-20T14:20:00+08:00',
});

hokkaido.heroCover = '/media/hokkaido/h01_p.jpg';
for (const p of [kyoto, dali, hokkaido]) {
  for (const m of p.media) {
    const raw = demoAnalysis[m.id];
    if (!raw || raw.error) continue;
    const n = normalizeAnalysis(raw, { tags: m.tags, ...m.quality });
    m.tags = n.tags;
    m.primaryTag = n.primaryTag;
    m.faces = n.faces;
    m.hash = n.hash;
    m.aestheticScore = n.aestheticScore;
    m.shots = n.shots || [];
    m.analysis = n.analysis;
    m.quality = {
      ...m.quality,
      ...n.quality,
      status: m.quality.status === 'good' ? n.quality.status : m.quality.status,
      note: m.quality.note || n.quality.note,
    };
  }
}
const musicCatalog = [
  { id: 'kyoto-dusk', bpm: 76 }, { id: 'arashiyama', bpm: 96 },
  { id: 'gion-night', bpm: 70 }, { id: 'north-snow', bpm: 60 },
];
kyoto.plans['9:16'] = generatePlan(kyoto, '9:16', { styleId: 'light', tone: 'humorous', targetDuration: 96, musicCatalog });
kyoto.plans['16:9'] = generatePlan(kyoto, '16:9', { styleId: 'cinematic', tone: 'literary', targetDuration: 156, musicCatalog });
dali.plans['9:16'] = generatePlan(dali, '9:16', { styleId: 'light', tone: 'literary', targetDuration: 60, musicCatalog });
dali.plans['16:9'] = generatePlan(dali, '16:9', { styleId: 'cinematic', tone: 'literary', targetDuration: 78, musicCatalog });

for (const p of [kyoto, dali, hokkaido]) for (const ratio of ['9:16', '16:9']) if (p.plans[ratio]) {
  p.plans[ratio].quality = evaluatePlan(p, p.plans[ratio]);
  p.plans[ratio].review = reviewPlan(p, p.plans[ratio]);
}
kyoto.plans['9:16'].status = 'rendered';
kyoto.plans['16:9'].status = 'rendered';
kyoto.plans['9:16'].version = 1;
kyoto.plans['16:9'].version = 1;

for (const p of [kyoto, dali, hokkaido]) {
  p.status = projectStatus(p);
}

kyoto.renders = [
  {
    id: 'render-kyoto-v', projectId: 'kyoto', planVersion: 1, ratio: '9:16',
    title: '竖屏快剪 · 第一版', status: 'completed', file: '/renders/kyoto/kyoto-vertical.mp4',
    poster: '/media/kyoto/k18_p.jpg', width: 1080, height: 1920,
    duration: kyoto.plans['9:16'].totalDuration, bytes: 0,
    specLabel: '1080 × 1920 · H.264', createdAt: '2026-11-17T23:08:00+08:00',
    shareToken: 'kyoto-vertical', shareEnabled: true,
  },
  {
    id: 'render-kyoto-h', projectId: 'kyoto', planVersion: 1, ratio: '16:9',
    title: '横屏纪念 · 第一版', status: 'completed', file: '/renders/kyoto/kyoto-horizontal.mp4',
    poster: '/media/kyoto/k24_p.jpg', width: 1920, height: 1080,
    duration: kyoto.plans['16:9'].totalDuration, bytes: 0,
    specLabel: '1920 × 1080 · H.264', createdAt: '2026-11-17T23:11:00+08:00',
    shareToken: 'kyoto-horizontal', shareEnabled: true,
  },
];
kyoto.status = 'rendered';

const music = [
  { ...musicMeta[0], title: '鸭川晚风', artist: '旅忆原声', mood: '温暖 / 叙事', tags: ['钢琴', '弦乐', '黄昏'], color: '#c99b62' },
  { ...musicMeta[1], title: '岚山清晨', artist: '旅忆原声', mood: '轻快 / 明亮', tags: ['拨弦', '清晨', '轻快'], color: '#9db08a' },
  { ...musicMeta[2], title: '祇园夜灯', artist: '旅忆原声', mood: '夜色 / Lo-fi', tags: ['电钢', '夜色', '慢拍'], color: '#8d8ab0' },
  { ...musicMeta[3], title: '向北的雪', artist: '旅忆原声', mood: '安静 / 辽阔', tags: ['氛围', '雪原', '留白'], color: '#9eb3c4' },
];

export function buildSeed() {
  return {
    version: 1,
    user: { name: '林一', email: 'linyi@travel.demo', initials: 'LY', plan: '单人工作区' },
    projects: [kyoto, dali, hokkaido],
    styles: STYLES,
    music,
    fonts: [],
    updatedAt: new Date().toISOString(),
  };
}

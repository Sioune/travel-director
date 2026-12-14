import path from 'node:path';
import fs from 'node:fs';
import { buildSeed } from '../lib/seed.mjs';
import { runRender } from '../lib/render.mjs';

const seed = buildSeed();
const project = seed.projects.find((p) => p.id === 'kyoto');
const mediaMap = Object.fromEntries(project.media.map((m) => [m.id, m]));
const musicMap = Object.fromEntries(seed.music.map((m) => [m.id, m]));

for (const [ratio, name] of [['9:16', 'kyoto-vertical'], ['16:9', 'kyoto-horizontal']]) {
  const plan = project.plans[ratio];
  const outPath = path.resolve('data/renders/kyoto', `${name}.mp4`);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  console.log(`start ${ratio} ${plan.totalDuration}s -> ${outPath}`);
  try {
    const r = await runRender(project, plan, mediaMap, { outPath, musicMap }, (p) => {
      const pct = (p.progress * 100).toFixed(0);
      if (Number(pct) % 10 === 0) console.log(`${ratio} ${pct}% eta ${p.eta?.toFixed(0)}s`);
    });
    const st = fs.statSync(outPath);
    console.log(`done ${ratio} ${r.elapsed.toFixed(0)}s ${(st.size / 1048576).toFixed(1)}MB`);
  } catch (e) {
    console.error(`FAILED ${ratio}`, e.message);
  }
}

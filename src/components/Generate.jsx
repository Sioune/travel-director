import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Clapperboard, Film, Loader2, Sparkles, Wand2 } from 'lucide-react';
import { Modal, ModalHead } from './Modal';
import { api } from '../lib/api';
import { fmtDuration } from '../lib/format';
import { TONES } from '../lib/constants';
import { AUDIENCES, GENRES, MODES } from '../../lib/director.mjs';

const STEPS = [
  { key: 'read', title: '读取素材', detail: '解析拍摄时间、地点与画面质量' },
  { key: 'scene', title: '场景分段', detail: '按地点与拍摄间隔归组' },
  { key: 'cut', title: '节奏编排', detail: '挑选镜头，安排时长与转场' },
  { key: 'copy', title: '撰写文案', detail: '按语气生成角标与短文' },
  { key: 'mix', title: '合成预览', detail: '配乐、字幕与转场预演' },
];

export default function GenerateModal({ open, onClose, project, styles, onGenerated, notify }) {
  const [phase, setPhase] = useState('setup');
  const [styleId, setStyleId] = useState(project.settings?.styleId || 'cinematic');
  const [tone, setTone] = useState(project.settings?.captionTone || 'literary');
  const [audience, setAudience] = useState(project.settings?.audience || 'self');
  const [genre, setGenre] = useState(project.settings?.genre || 'scenic');
  const [mode, setMode] = useState(project.settings?.mode || 'pro');
  const [vertical, setVertical] = useState(project.settings?.targetVertical || 96);
  const [horizontal, setHorizontal] = useState(project.settings?.targetHorizontal || 156);
  const [ratios, setRatios] = useState(['9:16', '16:9']);
  const [step, setStep] = useState(0);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const timers = useRef([]);

  useEffect(() => {
    if (open) {
      setPhase('setup'); setStep(0); setError(''); setResult(null);
      setStyleId(project.settings?.styleId || 'cinematic');
      setTone(project.settings?.captionTone || 'literary');
      setAudience(project.settings?.audience || 'self');
      setGenre(project.settings?.genre || 'scenic');
      setMode(project.settings?.mode || 'pro');
      setVertical(project.settings?.targetVertical || 96);
      setHorizontal(project.settings?.targetHorizontal || 156);
      setRatios(['9:16', '16:9']);
    }
    return () => { timers.current.forEach(clearTimeout); timers.current = []; };
  }, [open, project]);

  const hasPlan = !!(project.plans?.['9:16'] || project.plans?.['16:9']);

  const start = async () => {
    if (!project.media.length) { setError('请先导入素材，再生成方案'); return; }
    if (!ratios.length) { setError('至少选择一个画幅'); return; }
    setPhase('running'); setStep(0); setError(''); setResult(null);
    const started = Date.now();
    let apiDone = false;
    let apiError = null;
    let data = null;
    try {
      data = await api(`/api/projects/${project.id}/plans/generate`, {
        method: 'POST',
        body: {
          styleId, tone, targetVertical: vertical, targetHorizontal: horizontal,
          audience, genre, mode, ratios,
        },
      });
      apiDone = true;
      setResult(data);
    } catch (e) {
      apiError = e; apiDone = true;
    }
    // choreograph the visible steps, independent of the fast local API
    let i = 0;
    const tick = () => {
      i += 1;
      setStep(i);
      if (i < STEPS.length) timers.current.push(setTimeout(tick, 680 + Math.random() * 260));
      else {
        const wait = Math.max(0, 3800 - (Date.now() - started));
        timers.current.push(setTimeout(() => {
          if (apiError) { setPhase('setup'); setError(apiError.message); return; }
          if (!apiDone) { timers.current.push(setTimeout(() => setPhase('done'), 500)); return; }
          setPhase('done');
          timers.current.push(setTimeout(() => {
            onGenerated?.(data?.project || result?.project);
            notify?.('两版方案已生成', 'success');
            onClose();
          }, 900));
        }, wait));
      }
    };
    timers.current.push(setTimeout(tick, 620));
    // if API is slower than the animation, hold at last step until it finishes
    const poll = setInterval(() => {
      if (apiDone) clearInterval(poll);
    }, 300);
    timers.current.push(setTimeout(() => clearInterval(poll), 60000));
  };

  const chosenStyle = styles.find((s) => s.id === styleId);

  return (
    <Modal open={open} onClose={() => phase !== 'running' && onClose()} width={880} className="generate-modal">
      <ModalHead
        title={phase === 'running' ? '正在生成两版方案' : phase === 'done' ? '方案已生成' : '生成剪辑方案'}
        sub={phase === 'setup' ? 'AI 会按素材的时间、地点与画面，先替你剪一版。' : phase === 'running' ? '正在读懂这次旅行，请稍候。' : '已按你的风格偏好完成编排。'}
        onClose={phase !== 'running' ? onClose : undefined}
        icon={<Sparkles size={17} />}
      />
      {phase === 'setup' && (
        <>
          <div className="modal-body generate-body">
            <div className="gen-section">
              <div className="gen-section-head"><span>01</span> 创作方向 <em>先确定给谁看，再决定怎么剪</em></div>
              <div className="gen-audiences">
                {AUDIENCES.map((a) => (
                  <button key={a.id} className={`gen-audience ${audience === a.id ? 'active' : ''}`} onClick={() => setAudience(a.id)} title={a.hint}>
                    {a.name}
                  </button>
                ))}
              </div>
              <div className="gen-genres">
                {GENRES.map((g) => (
                  <button key={g.id} className={`gen-genre ${genre === g.id ? 'active' : ''}`} onClick={() => setGenre(g.id)}>
                    <b>{g.name}</b>
                    <span>{g.hint}</span>
                  </button>
                ))}
              </div>
              <div className="gen-modes">
                {MODES.map((m) => (
                  <button key={m.id} className={`gen-mode ${mode === m.id ? 'active' : ''}`} onClick={() => setMode(m.id)}>
                    <b>{m.name}</b><span>{m.hint}</span>
                  </button>
                ))}
              </div>
              <div className="gen-director-note">
                <b>{GENRES.find((g) => g.id === genre)?.name} · {AUDIENCES.find((a) => a.id === audience)?.name}</b>
                <span>{GENRES.find((g) => g.id === genre)?.concept}</span>
              </div>
            </div>

            <div className="gen-section">
              <div className="gen-section-head"><span>02</span> 风格模板 <em>决定节奏、转场与字幕气质</em></div>
              <div className="gen-styles">
                {styles.map((s) => (
                  <button key={s.id} className={`gen-style ${styleId === s.id ? 'active' : ''}`} onClick={() => setStyleId(s.id)}>
                    <div className="gen-style-img" style={{ backgroundImage: `url(${s.preview})` }}>
                      <span className="gen-style-overlay" style={{ background: `linear-gradient(180deg, transparent 30%, rgba(5,6,8,.92))` }} />
                      <span className="gen-style-check">{styleId === s.id && <Check size={12} />}</span>
                      <span className="gen-style-name">{s.name}</span>
                    </div>
                    <div className="gen-style-desc">{s.tagline}</div>
                  </button>
                ))}
              </div>
              {chosenStyle && <div className="gen-style-note">{chosenStyle.description}</div>}
            </div>

            <div className="gen-row">
              <div className="gen-section half">
                <div className="gen-section-head"><span>03</span> 文案语气</div>
                <div className="gen-tones">
                  {TONES.map((t) => (
                    <button key={t.id} className={`gen-tone ${tone === t.id ? 'active' : ''}`} onClick={() => setTone(t.id)}>
                      <b>{t.name}</b><span>{t.hint}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="gen-section half">
                <div className="gen-section-head"><span>04</span> 目标时长</div>
                <div className="gen-duration">
                  <div className="gen-duration-row"><span>竖屏快剪</span><b>{fmtDuration(vertical)}</b></div>
                  <input className="range" type="range" min="45" max="180" step="3" value={vertical} onChange={(e) => setVertical(Number(e.target.value))} />
                  <div className="gen-duration-row"><span>横屏纪念</span><b>{fmtDuration(horizontal)}</b></div>
                  <input className="range" type="range" min="60" max="210" step="3" value={horizontal} onChange={(e) => setHorizontal(Number(e.target.value))} />
                  <div className="range-scale"><span>1 分钟</span><span>3 分钟</span></div>
                </div>
              </div>
            </div>

            <div className="gen-section">
              <div className="gen-section-head"><span>05</span> 输出画幅</div>
              <div className="gen-ratios">
                {[['9:16', '竖屏快剪', '1080 × 1920 · 节奏明快'], ['16:9', '横屏纪念', '1920 × 1080 · 叙事完整']].map(([id, name, sub]) => (
                  <button key={id} className={`gen-ratio ${ratios.includes(id) ? 'active' : ''}`} onClick={() => setRatios((r) => r.includes(id) ? r.filter((x) => x !== id) : [...r, id])}>
                    <i className={`ratio-box ${id === '9:16' ? 'v' : 'h'}`} />
                    <div><b>{name}</b><span>{sub}</span></div>
                    <span className="gen-ratio-check">{ratios.includes(id) && <Check size={11} />}</span>
                  </button>
                ))}
              </div>
            </div>

            {hasPlan && <div className="gen-warning">重新生成会保留当前版本，可在「方案 → 版本」里恢复。</div>}
            {error && <div className="form-error">{error}</div>}
          </div>
          <div className="modal-foot">
            <span className="foot-hint"><Clapperboard size={14} /> 基于 {project.stats.count} 份素材 · {project.scenes.length} 个场景</span>
            <div className="foot-actions">
              <button className="btn ghost" onClick={onClose}>取消</button>
              <button className="btn primary" disabled={!project.media.length} onClick={start}><Wand2 size={15} /> 开始生成</button>
            </div>
          </div>
        </>
      )}

      {(phase === 'running' || phase === 'done') && (
        <div className="gen-progress">
          <div className="gen-progress-visual">
            <div className="gen-ring" style={{ '--p': `${(step / STEPS.length) * 100}%` }}>
              <div className="gen-ring-inner">
                {phase === 'done' ? <Check size={30} /> : <span>{Math.round((step / STEPS.length) * 100)}<small>%</small></span>}
              </div>
            </div>
            <div className="gen-progress-caption">{phase === 'done' ? '编排完成' : 'AI 正在编排'}</div>
            {phase === 'done' && result && (
              <div className="gen-result">
                {Object.entries(result.plans || {}).map(([ratio, plan]) => (
                  <div key={ratio} className="gen-result-row">
                    <span>{ratio === '9:16' ? '竖屏快剪' : '横屏纪念'}</span>
                    <b>{plan.clips.length} 个片段 · {fmtDuration(plan.totalDuration)}</b>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="gen-steps">
            {STEPS.map((s, i) => (
              <div key={s.key} className={`gen-step ${i < step ? 'done' : i === step ? 'active' : ''}`}>
                <div className="gen-step-icon">{i < step ? <Check size={12} /> : i === step ? <Loader2 size={12} className="spin" /> : <span />}</div>
                <div><b>{s.title}</b><span>{s.detail}</span></div>
              </div>
            ))}
          </div>
        </div>
      )}
    </Modal>
  );
}

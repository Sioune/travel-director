import React, { useRef, useState } from 'react';
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Captions, ChevronDown, Clock3, Film,
  GripVertical, Layers, MessageSquareText, Music2, Palette, Plus, RefreshCw, Repeat,
  Replace, Settings2, Sparkles, Trash2, Type, Wand2, X,
} from 'lucide-react';
import StoryPanel from './StoryPanel';
import ReviewPanel from './ReviewPanel';
import { fmtClock, fmtDuration, fmtBytes, clipTone } from '../lib/format';
import { api } from '../lib/api';
import { FONT_OPTIONS, TRANSITION_NAMES, TONES } from '../lib/constants';

function Switch({ checked, onChange, label }) {
  return (
    <button type="button" className={`switch ${checked ? 'on' : ''}`} onClick={() => onChange(!checked)} aria-label={label}>
      <i />
    </button>
  );
}

function Section({ title, icon, children, action }) {
  return (
    <section className="ins-section">
      <div className="ins-section-head">
        <span>{icon}{title}</span>
        {action}
      </div>
      {children}
    </section>
  );
}

export default function Inspector({
  project, plan, clip, clipIndex, media, music, styles, fonts, historyCount,
  onChangeClip, onChangePlan, onReplace, onInsert, onDelete, onMove, onLoop,
  loopClipId, onOpenStyle, onOpenMusic, onRegenerate, onRestore, onRetone, onFontUploaded, onStorySeek, notify,
}) {
  const [tab, setTab] = useState('clip');
  const goStage = (stage = '') => {
    if (stage.startsWith('03')) onRegenerate?.();
    else if (stage.startsWith('04')) setTab('story');
    else if (stage.startsWith('05')) onOpenStyle?.();
  };
  const [fontBusy, setFontBusy] = useState(false);
  const fontRef = useRef(null);
  const fontOptions = [...FONT_OPTIONS];
  for (const f of fonts || []) {
    if (!fontOptions.some((x) => x.id === f.family)) fontOptions.push({ id: f.family, name: f.name });
  }
  const clipMedia = media || project.media.find((m) => m.id === clip?.mediaId);
  const currentMusic = music.find((m) => m.id === plan.musicId);
  const currentStyle = styles.find((s) => s.id === plan.styleId);

  if (!clip) {
    return (
      <aside className="panel right-panel">
        <div className="panel-head"><div className="panel-title">方案设置</div></div>
        <div className="panel-scroll"><div className="empty-inspector">在时间线上选择一个片段开始编辑</div></div>
      </aside>
    );
  }

  return (
    <aside className="panel right-panel">
      <div className="inspector-tabs">
        <button className={tab === 'clip' ? 'active' : ''} onClick={() => setTab('clip')}>片段</button>
        <button className={tab === 'plan' ? 'active' : ''} onClick={() => setTab('plan')}>方案</button>
        <button className={tab === 'story' ? 'active' : ''} onClick={() => setTab('story')}>故事线</button>
        <button className={tab === 'review' ? 'active' : ''} onClick={() => setTab('review')}>审片</button>
        <span className="ins-save"><i /> 自动保存</span>
      </div>
      <div className="panel-scroll inspector-scroll">
        {tab === 'story' ? (
          <StoryPanel project={project} plan={plan} onSeek={onStorySeek} onReview={(review) => onChangePlan({ reviews: [...(plan.reviews || []), review] })} />
        ) : tab === 'review' ? (
          <ReviewPanel plan={plan} onGoStage={goStage} />
        ) : tab === 'clip' ? (
          <>
            <div className="ins-clip-head">
              <div className="ins-clip-thumb">
                <img src={clipMedia?.thumb || project.cover} alt="" />
                {clipMedia?.type === 'video' && <span className="ins-video-badge"><Film size={10} /> 视频</span>}
              </div>
              <div className="ins-clip-title">
                <div className="ins-kicker">片段 {String(clipIndex + 1).padStart(2, '0')} <span>/ {plan.clips.length}</span></div>
                <div className="ins-loc">{clip.label.location}</div>
                <div className="ins-meta">{clipMedia?.type === 'photo' ? '照片' : `视频 · ${fmtDuration(clipMedia?.duration || 0)}`} · {clipMedia?.width}×{clipMedia?.height}</div>
              </div>
            </div>
            <div className="ins-quick-row">
              <button className={`quick-btn ${loopClipId === clip.id ? 'active' : ''}`} onClick={() => onLoop(clip)}><Repeat size={14} /> 循环</button>
              <button className="quick-btn" onClick={() => onReplace(clip)}><Replace size={14} /> 换素材</button>
              <button className="quick-btn danger" onClick={() => onDelete(clip)}><Trash2 size={14} /> 删除</button>
            </div>

            <Section title="镜头时长" icon={<Clock3 size={13} />} action={<span className="ins-value">{clip.duration.toFixed(1)}s</span>}>
              <input className="range" type="range" min="0.8" max="10" step="0.1" value={clip.duration}
                onChange={(e) => onChangeClip({ duration: Number(e.target.value) })} />
              <div className="range-scale"><span>0.8s</span><span>10s</span></div>
              <div className="stepper-row">
                <button className="step-btn" onClick={() => onChangeClip({ duration: Math.max(0.8, +(clip.duration - 0.1).toFixed(1)) })}>− 0.1</button>
                <button className="step-btn" onClick={() => onChangeClip({ duration: Math.min(10, +(clip.duration + 0.1).toFixed(1)) })}>+ 0.1</button>
                <span className="stepper-hint">总时长 {fmtDuration(plan.totalDuration)}</span>
              </div>
            </Section>

            <Section title="转场" icon={<Layers size={13} />} action={<span className="ins-value">{TRANSITION_NAMES[clip.transition.type]}</span>}>
              <div className="transition-grid">
                {Object.entries(TRANSITION_NAMES).map(([id, name]) => (
                  <button key={id} className={`transition-chip ${clip.transition.type === id ? 'active' : ''}`} onClick={() => onChangeClip({ transition: { ...clip.transition, type: id } })}>
                    <i className={`tr-icon tr-${id}`} />{name}
                  </button>
                ))}
              </div>
            </Section>

            <Section title="客观信息角标" icon={<MapPinIcon />} action={<Switch checked={clip.label.enabled} onChange={(v) => onChangeClip({ label: { ...clip.label, enabled: v } })} label="角标显示" />}>
              <div className="form-grid two tight">
                <label className="field"><span className="field-label">地点</span><input className="input" value={clip.label.location} onChange={(e) => onChangeClip({ label: { ...clip.label, location: e.target.value } })} /></label>
                <label className="field"><span className="field-label">日期</span><input className="input" value={clip.label.date} onChange={(e) => onChangeClip({ label: { ...clip.label, date: e.target.value } })} /></label>
              </div>
              <p className="field-note">角标在片段入画时出现约 2.7 秒，可在成片中单独关闭。</p>
            </Section>

            <Section title="文案短文" icon={<MessageSquareText size={13} />} action={<Switch checked={clip.caption.enabled} onChange={(v) => onChangeClip({ caption: { ...clip.caption, enabled: v } })} label="文案显示" />}>
              <textarea className="input textarea" rows={3} maxLength={80} value={clip.caption.text}
                onChange={(e) => onChangeClip({ caption: { ...clip.caption, text: e.target.value, edited: true } })} />
              <div className="textarea-foot"><span>{clip.caption.text.length}/80</span><button className="text-btn" onClick={() => onChangeClip({ caption: { ...clip.caption, text: '', edited: false } }, true)}>清空</button></div>
              <div className="tone-row">
                <span>全片语气</span>
                <span className="tone-current">{TONES.find((t) => t.id === (clip.caption.tone || plan.tone))?.name}</span>
                <button className="text-btn" onClick={() => onRetone(clip.caption.tone || plan.tone)}><RefreshCw size={11} /> 重新生成</button>
              </div>
            </Section>

            <Section title="镜头运动" icon={<GripVertical size={13} />}>
              <select className="input select" value={clip.motion} onChange={(e) => onChangeClip({ motion: e.target.value })}>
                <option value="zoom-in">缓慢推进</option>
                <option value="zoom-out">缓慢拉远</option>
                <option value="pan-right">向右横移</option>
                <option value="pan-left">向左横移</option>
                <option value="pan-up">向上移动</option>
                <option value="pan-down">向下移动</option>
              </select>
            </Section>

            <div className="ins-move-row">
              <button className="btn ghost small" disabled={clipIndex === 0} onClick={() => onMove(clipIndex, clipIndex - 1)}><ArrowLeft size={13} /> 前移</button>
              <button className="btn ghost small" disabled={clipIndex === plan.clips.length - 1} onClick={() => onMove(clipIndex, clipIndex + 1)}>后移 <ArrowRight size={13} /></button>
              <button className="btn ghost small" onClick={() => onInsert(clip)}><Plus size={13} /> 在此后插入</button>
            </div>
          </>
        ) : (
          <>
            <div className="plan-summary">
              <div className="plan-summary-bg" style={{ backgroundImage: `url(${project.cover})` }} />
              <div className="plan-summary-body">
                <div className="ins-kicker">CURRENT CUT · 当前方案</div>
                <h3>{plan.ratio === '9:16' ? '竖屏快剪' : '横屏纪念'}</h3>
                <div className="plan-summary-meta">{plan.clips.length} 个片段 · {fmtDuration(plan.totalDuration)} · {plan.ratio}</div>
                <div className="plan-summary-tags">
                  <span>{currentStyle?.name}</span><span>{currentMusic?.title}</span><span>{clipTone(plan)}</span>
                </div>
              </div>
            </div>

            <Section title="风格模板" icon={<Palette size={13} />} action={<button className="text-btn" onClick={onOpenStyle}>更换</button>}>
              <div className="setting-row"><span className="setting-name">{currentStyle?.name}</span><span className="setting-sub">{currentStyle?.tagline}</span></div>
            </Section>

            <Section title="配乐" icon={<Music2 size={13} />} action={<button className="text-btn" onClick={onOpenMusic}>更换</button>}>
              <div className="setting-row"><span className="setting-name">{currentMusic?.title}</span><span className="setting-sub">{currentMusic?.mood} · {currentMusic?.bpm} BPM</span></div>
            </Section>

            <Section title="文案语气" icon={<Type size={13} />}>
              <div className="tone-pills">
                {TONES.map((t) => (
                  <button key={t.id} className={`tone-pill ${plan.tone === t.id ? 'active' : ''}`} onClick={() => onRetone(t.id)} title={t.hint}>{t.name}</button>
                ))}
              </div>
              <p className="field-note">切换语气会重写未手动修改过的文案。</p>
            </Section>

            <Section title="字幕样式" icon={<Captions size={13} />}>
              <div className="field">
                <span className="field-label">字体</span>
                <div className="font-row">
                  <select className="input select" value={plan.captionStyle.fontFamily} onChange={(e) => onChangePlan({ captionStyle: { ...plan.captionStyle, fontFamily: e.target.value } })}>
                    {fontOptions.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                  </select>
                  <button type="button" className="text-btn font-upload" disabled={fontBusy} onClick={() => fontRef.current?.click()}>{fontBusy ? '导入中' : '上传'}</button>
                  <input ref={fontRef} type="file" accept=".ttf,.otf,font/ttf,font/otf" hidden onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    if (file.size > 30 * 1024 * 1024) { notify?.('字体文件请小于 30MB', 'error'); return; }
                    setFontBusy(true);
                    try {
                      const dataUrl = await new Promise((resolve, reject) => {
                        const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = reject; r.readAsDataURL(file);
                      });
                      const res = await api('/api/fonts', { method: 'POST', body: { name: file.name, dataUrl } });
                      try {
                        const face = new FontFace(res.font.family, `url("${res.font.file}")`);
                        await face.load();
                        document.fonts.add(face);
                      } catch {}
                      onChangePlan({ captionStyle: { ...plan.captionStyle, fontFamily: res.font.family } });
                      onFontUploaded?.();
                      notify?.('字体已导入并套用', 'success');
                    } catch (err) { notify?.(err.message, 'error'); }
                    finally { setFontBusy(false); }
                  }} />
                </div>
              </div>
              <div className="field">
                <span className="field-label">字号 <em>{plan.captionStyle.fontSize}px</em></span>
                <input className="range" type="range" min="28" max="64" value={plan.captionStyle.fontSize} onChange={(e) => onChangePlan({ captionStyle: { ...plan.captionStyle, fontSize: Number(e.target.value) } })} />
              </div>
              <div className="field">
                <span className="field-label">位置</span>
                <div className="seg-control small wide">
                  {[['top', '上'], ['center', '中'], ['bottom', '下']].map(([id, n]) => (
                    <button key={id} className={plan.captionStyle.position === id ? 'active' : ''} onClick={() => onChangePlan({ captionStyle: { ...plan.captionStyle, position: id } })}>{n}</button>
                  ))}
                </div>
              </div>
              <div className="setting-row"><span className="setting-name">文字描边</span><Switch checked={plan.captionStyle.stroke !== false} onChange={(v) => onChangePlan({ captionStyle: { ...plan.captionStyle, stroke: v } })} label="描边" /></div>
            </Section>

            <Section title="片头与片尾" icon={<Sparkles size={13} />}>
              <div className="setting-row"><span className="setting-name">片头标题</span><Switch checked={plan.titleCard?.enabled !== false} onChange={(v) => onChangePlan({ titleCard: { ...plan.titleCard, enabled: v } })} label="片头" /></div>
              <div className="setting-row"><span className="setting-name">片尾落版</span><Switch checked={plan.endCard?.enabled !== false} onChange={(v) => onChangePlan({ endCard: { ...plan.endCard, enabled: v } })} label="片尾" /></div>
            </Section>

            <Section title="版本" icon={<Wand2 size={13} />}>
              <div className="version-row">
                <div><b>v{plan.version}</b><span>{plan.clips.length} 个片段 · {fmtDuration(plan.totalDuration)}</span></div>
                {historyCount > 0 && <button className="btn ghost small" onClick={onRestore}>恢复上一版</button>}
              </div>
              <button className="btn ghost wide small" onClick={onRegenerate}><Sparkles size={13} /> 用新风格重新生成</button>
            </Section>

            <div className="ins-note">预览与导出使用同一份方案；修改后请重新渲染以更新成片。</div>
          </>
        )}
      </div>
    </aside>
  );
}

function MapPinIcon() {
  return <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>;
}

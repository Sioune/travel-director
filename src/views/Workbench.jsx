import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft, Captions, Clapperboard, Maximize2, Pause, Play, RefreshCw, Repeat,
  RotateCcw, Sparkles, UploadCloud,
} from 'lucide-react';
import MaterialPanel from '../components/MaterialPanel';
import Timeline from '../components/Timeline';
import Inspector from '../components/Inspector';
import Player from '../components/Player';
import GenerateModal from '../components/Generate';
import { MediaPicker, MediaLightbox } from '../components/Media';
import { StyleDrawer, MusicDrawer } from '../components/Library';
import { RenderModal, RenderTray, RendersDrawer, FilmModal, ShareModal, RenameRenderModal } from '../components/Render';
import { useUpload, UploadTray } from '../hooks/useUpload.jsx';
import { api } from '../lib/api';
import { fmtDay, fmtDuration, fmtLongDate, fmtBytes, tripDays } from '../lib/format';
import { STYLE_META, TONES } from '../lib/constants';
import { recalcPlan, applyStyle, retoneCaptions } from '../../lib/planner.mjs';

function clone(x) { return JSON.parse(JSON.stringify(x)); }

function EmptyStage({ project, onUpload, onGenerate, onDropFiles }) {
  const hasMedia = project.media.length > 0;
  return (
    <div className="empty-stage" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); onDropFiles(e.dataTransfer.files); }}>
      <div className="empty-stage-inner">
        <div className="empty-mark"><Clapperboard size={28} /></div>
        <div className="eyebrow">{hasMedia ? 'MATERIALS READY' : 'START A NEW JOURNEY'}</div>
        <h2>{hasMedia ? '素材已经就绪。' : '先放进这次旅行的画面。'}</h2>
        <p>{hasMedia ? '系统会按拍摄时间与地点自动分段，再生成竖屏快剪与横屏纪念两版方案。' : '把手机里的照片和视频拖进来，或选择文件。支持 JPG / PNG / HEIC / MP4 / MOV。'}</p>
        <div className="empty-actions">
          {hasMedia ? (
            <button className="btn primary" onClick={onGenerate}><Sparkles size={15} /> 生成两版方案</button>
          ) : (
            <button className="btn primary" onClick={onUpload}><UploadCloud size={15} /> 导入素材</button>
          )}
          <span className="empty-hint">{hasMedia ? `${project.media.length} 份素材 · ${project.stats.videos} 段视频` : '单项目支持 10GB 量级'}</span>
        </div>
        <div className="empty-steps">
          <div className={hasMedia ? 'done' : 'active'}><i>01</i><b>导入素材</b><span>照片与视频</span></div>
          <div className={hasMedia ? 'active' : ''}><i>02</i><b>生成方案</b><span>两版同时生成</span></div>
          <div><i>03</i><b>预览调整</b><span>片段级编辑</span></div>
          <div><i>04</i><b>渲染分享</b><span>下载或链接</span></div>
        </div>
      </div>
    </div>
  );
}

export default function Workbench({
  initialProject, data, onProject, onRefresh, notify, setSaveState, onNavigate,
  rendersOpen, setRendersOpen, styleDrawer, setStyleDrawer,
}) {
  const [project, setProject] = useState(initialProject);
  const initialRatio = initialProject.plans?.['9:16'] ? '9:16' : initialProject.plans?.['16:9'] ? '16:9' : '9:16';
  const [ratio, setRatio] = useState(initialRatio);
  const plan = project.plans?.[ratio];
  const [selectedClipId, setSelectedClipId] = useState(plan?.clips?.[0]?.id || null);
  const [selectedMedia, setSelectedMedia] = useState(null);
  const [previewMedia, setPreviewMedia] = useState(null);
  const [picker, setPicker] = useState(null);
  const [genOpen, setGenOpen] = useState(false);
  const [renderOpen, setRenderOpen] = useState(false);
  const [localStyleOpen, setLocalStyleOpen] = useState(false);
  const [localMusicOpen, setLocalMusicOpen] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [loopClipId, setLoopClipId] = useState(null);
  const [showText, setShowText] = useState(true);
  const [film, setFilm] = useState(null);
  const [shareRender, setShareRender] = useState(null);
  const [renameRender, setRenameRender] = useState(null);
  const [trayDismissed, setTrayDismissed] = useState(false);
  const [dragStage, setDragStage] = useState(false);
  const playerRef = useRef(null);
  const fileRef = useRef(null);
  const saveTimer = useRef(null);
  const saveSeq = useRef(0);
  const latestPlan = useRef(plan);
  const sceneTimer = useRef(null);
  const notifiedJobs = useRef(new Set());
  const stageRef = useRef(null);

  useEffect(() => { latestPlan.current = plan; }, [plan]);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('tab') === 'renders') setRendersOpen(true);
  }, []);

  const mediaMap = useMemo(() => Object.fromEntries(project.media.map((m) => [m.id, m])), [project.media]);
  const selectedIndex = plan ? Math.max(0, plan.clips.findIndex((c) => c.id === selectedClipId)) : 0;
  const selectedClip = plan?.clips?.[selectedIndex] || null;
  const selectedClipMedia = selectedClip ? mediaMap[selectedClip.mediaId] : null;
  const music = data.music;

  useEffect(() => {
    if (!plan) { setSelectedClipId(null); return; }
    if (!plan.clips.some((c) => c.id === selectedClipId)) setSelectedClipId(plan.clips[0]?.id || null);
  }, [plan, selectedClipId]);

  useEffect(() => {
    setPlaying(false);
    setTime(0);
    setLoopClipId(null);
    playerRef.current?.seek(0);
  }, [ratio, plan?.id]);

  const handleTime = useCallback((t) => setTime(t), []);

  const pushSave = useCallback(async (next, seq) => {
    try {
      const res = await api(`/api/projects/${project.id}/plans/${next.ratio}`, { method: 'PUT', body: { plan: next } });
      if (seq === saveSeq.current) {
        setProject((prev) => ({
          ...prev,
          plans: { ...prev.plans, [next.ratio]: res.plan },
          updatedAt: res.project.updatedAt,
        }));
        setSaveState('saved');
        onProject?.({ ...project, plans: { ...project.plans, [next.ratio]: res.plan }, updatedAt: res.project.updatedAt });
      }
    } catch (e) {
      if (seq === saveSeq.current) {
        setSaveState('saved');
        notify?.(`保存失败：${e.message}`, 'error');
      }
    }
  }, [project, onProject, notify, setSaveState]);

  const savePlan = useCallback((next, immediate = false) => {
    latestPlan.current = next;
    setProject((prev) => ({ ...prev, plans: { ...prev.plans, [next.ratio]: next } }));
    setSaveState('saving');
    const seq = ++saveSeq.current;
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => pushSave(next, seq), immediate ? 20 : 520);
  }, [pushSave, setSaveState]);

  const mutatePlan = useCallback((fn, opts = {}) => {
    const cur = latestPlan.current;
    if (!cur) return null;
    const next = clone(cur);
    fn(next);
    recalcPlan(next);
    savePlan(next, opts.immediate);
    if (opts.reselect) setSelectedClipId(opts.reselect);
    if (opts.seek !== undefined) { playerRef.current?.seek(opts.seek); setTime(opts.seek); }
    return next;
  }, [savePlan]);

  const upload = useUpload(project.id, {
    notify,
    onComplete: (p, media) => {
      setProject((prev) => ({ ...prev, media: p.media, scenes: p.scenes, stats: p.stats, updatedAt: p.updatedAt }));
      onProject?.(p);
      setSelectedMedia(media);
      notify?.(`「${media.originalName || media.location}」已导入`, 'success');
    },
  });

  const activeJobs = (project.renderJobs || []).filter((j) => j.status === 'queued' || j.status === 'rendering');
  const hasActive = activeJobs.length > 0;
  useEffect(() => {
    if (!hasActive) return;
    let disposed = false;
    const tick = async () => {
      try {
        const res = await api(`/api/projects/${project.id}/jobs`);
        if (disposed) return;
        const jobs = res.project.renderJobs || [];
        setProject((prev) => ({
          ...prev,
          renderJobs: jobs,
          renders: res.project.renders,
          status: res.project.status,
          statusLabel: res.project.statusLabel,
        }));
        for (const j of jobs) {
          if (j.status === 'completed' && !notifiedJobs.current.has(j.id)) {
            notifiedJobs.current.add(j.id);
            setTrayDismissed(false);
            notify?.('成片已渲染完成，可在「成片」中查看', 'success');
            onRefresh?.();
          }
          if (j.status === 'failed' && !notifiedJobs.current.has(j.id)) {
            notifiedJobs.current.add(j.id);
            notify?.(`渲染失败：${j.error || '未知原因'}`, 'error');
          }
        }
      } catch {}
    };
    tick();
    const timer = setInterval(tick, 1500);
    return () => { disposed = true; clearInterval(timer); };
  }, [hasActive, project.id, notify, onRefresh]);

  const recentComplete = (project.renderJobs || []).find((j) => j.status === 'completed' && j.finishedAt && Date.now() - new Date(j.finishedAt).getTime() < 120000);
  const trayJobs = hasActive || (recentComplete && !trayDismissed) ? project.renderJobs : [];

  const seek = (t) => { playerRef.current?.seek(t); setTime(t); };
  const togglePlay = () => { playerRef.current?.toggle(); };

  useEffect(() => {
    const onKey = (e) => {
      const tag = document.activeElement?.tagName;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;
      if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
      if (e.code === 'ArrowLeft') { e.preventDefault(); seek(Math.max(0, (playerRef.current?.getTime?.() || 0) - 1)); }
      if (e.code === 'ArrowRight') { e.preventDefault(); seek(Math.min(plan?.totalDuration || 0, (playerRef.current?.getTime?.() || 0) + 1)); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [plan]);

  const changeClip = (patch) => {
    if (!selectedClip) return;
    const idx = selectedIndex;
    mutatePlan((next) => {
      const c = next.clips[idx];
      c.duration = patch.duration !== undefined ? Math.max(0.8, Math.min(10, Number(patch.duration))) : c.duration;
      if (patch.transition) c.transition = { ...c.transition, ...patch.transition };
      if (patch.label) c.label = { ...c.label, ...patch.label };
      if (patch.caption) c.caption = { ...c.caption, ...patch.caption };
      if (patch.motion) c.motion = patch.motion;
    }, { seek: patch.duration !== undefined ? plan.clips[idx].start : undefined });
  };

  const deleteClip = () => {
    if (!plan || plan.clips.length <= 1) { notify?.('方案至少需要保留一个片段', 'error'); return; }
    const idx = selectedIndex;
    const nextId = plan.clips[idx + 1]?.id || plan.clips[idx - 1]?.id;
    mutatePlan((next) => { next.clips.splice(idx, 1); }, { immediate: true, reselect: nextId, seek: plan.clips[Math.max(0, idx - 1)]?.start || 0 });
    notify?.('片段已删除，相邻片段自动衔接', 'info');
  };

  const moveClip = (from, to) => {
    if (to < 0 || to >= plan.clips.length) return;
    mutatePlan((next) => { const [c] = next.clips.splice(from, 1); next.clips.splice(to, 0, c); }, { immediate: true });
  };

  const toggleLoop = (clip) => {
    if (loopClipId === clip.id) { setLoopClipId(null); return; }
    setLoopClipId(clip.id);
    seek(clip.start + 0.02);
    setPlaying(true);
    playerRef.current?.play();
  };

  const applyMediaPick = (m) => {
    if (!picker) return;
    const clip = picker.clip;
    const idx = plan.clips.findIndex((c) => c.id === clip.id);
    if (picker.mode === 'replace') {
      mutatePlan((next) => {
        const c = next.clips[idx];
        c.mediaId = m.id;
        c.sceneId = m.sceneId;
        c.label = { ...c.label, location: m.location, date: fmtDay(m.capturedAt) };
        c.sourceStart = m.type === 'video' ? 0.4 : 0;
      }, { immediate: true });
      notify?.('片段素材已替换', 'success');
    } else {
      const newClip = {
        id: `c-${m.id}-${Date.now().toString(36)}`,
        mediaId: m.id, sceneId: m.sceneId, duration: 2.6, sourceStart: m.type === 'video' ? 0.4 : 0,
        transition: { type: 'fade', duration: 0.5 }, motion: 'zoom-in',
        label: { enabled: true, location: m.location, date: fmtDay(m.capturedAt) },
        caption: { enabled: false, text: '', tone: plan.tone, edited: true },
      };
      mutatePlan((next) => { next.clips.splice(idx + 1, 0, newClip); }, { immediate: true, reselect: newClip.id, seek: clip.end });
      notify?.('新片段已插入', 'success');
    }
    setPicker(null);
  };

  const openReplace = (clip) => setPicker({ mode: 'replace', clip });
  const openInsert = (clip) => setPicker({ mode: 'insert', clip });

  const changePlan = (patch) => {
    if (!plan) return;
    const next = clone(plan);
    Object.assign(next, patch);
    if (patch.captionStyle) next.captionStyle = { ...plan.captionStyle, ...patch.captionStyle };
    if (patch.titleCard) next.titleCard = { ...plan.titleCard, ...patch.titleCard };
    if (patch.endCard) next.endCard = { ...plan.endCard, ...patch.endCard };
    savePlan(next);
  };

  const doRetone = (tone) => {
    if (!plan) return;
    const next = retoneCaptions(clone(plan), tone);
    savePlan(next, true);
    notify?.(`文案已按「${TONES.find((t) => t.id === tone)?.name || '新语气'}」重写`, 'success');
  };

  const doApplyStyle = (styleId) => {
    if (!plan) return;
    const next = applyStyle(clone(plan), styleId);
    savePlan(next, true);
    notify?.(`已套用「${STYLE_META[styleId]?.name || '新风格'}」，片段选择已尽量保留`, 'success');
  };

  const onGenerated = (p) => {
    if (!p) return;
    setProject(p);
    onProject?.(p);
    const nextRatio = p.plans?.['9:16'] ? '9:16' : '16:9';
    setRatio(nextRatio);
    setSelectedClipId(p.plans?.[nextRatio]?.clips?.[0]?.id || null);
    setTime(0);
    setPlaying(false);
    setGenOpen(false);
  };

  const onRenderSubmit = async (jobs) => {
    try {
      const res = await api(`/api/projects/${project.id}`);
      setProject((prev) => ({ ...prev, renderJobs: res.project.renderJobs, renders: res.project.renders, status: res.project.status, statusLabel: res.project.statusLabel }));
      onRefresh?.();
      setTrayDismissed(false);
      notify?.('渲染任务已提交，可离开页面等待', 'success');
    } catch (e) { notify?.(e.message, 'error'); }
  };

  const saveMedia = async (media, patch) => {
    const res = await api(`/api/projects/${project.id}/media/${media.id}`, { method: 'POST', body: patch });
    setProject(res.project);
    onProject?.(res.project);
    notify?.('素材信息已更新', 'success');
  };

  const renameScene = (scene, name, commit) => {
    setProject((prev) => ({ ...prev, scenes: prev.scenes.map((s) => s.id === scene.id ? { ...s, name } : s) }));
    clearTimeout(sceneTimer.current);
    sceneTimer.current = setTimeout(async () => {
      try {
        const res = await api(`/api/projects/${project.id}/scenes/${scene.id}`, { method: 'PATCH', body: { name } });
        onProject?.(res.project);
      } catch {}
    }, commit ? 0 : 450);
  };

  const openUpload = () => fileRef.current?.click();
  const onFiles = (files) => { if (files?.length) upload.addFiles(files); };
  const total = plan?.totalDuration || 0;
  const activeRatioMeta = ratio === '9:16' ? { name: '竖屏快剪', spec: '1080 × 1920' } : { name: '横屏纪念', spec: '1920 × 1080' };
  const latestRender = project.renders?.[0];
  const planHasEdits = !!(plan?.editedAt && (!latestRender || new Date(plan.editedAt) > new Date(latestRender.createdAt)));
  const retryJob = async (job) => {
    try {
      const res = await api(`/api/jobs/${job.id}/retry`, { method: 'POST' });
      setProject((prev) => ({ ...prev, renderJobs: res.project.renderJobs, renders: res.project.renders, status: res.project.status, statusLabel: res.project.statusLabel }));
      setTrayDismissed(false);
      onRefresh?.();
      notify?.('渲染任务已重新提交', 'success');
    } catch (e) { notify?.(e.message, 'error'); }
  };

  return (
    <main className="workbench">
      <div className="wb-toolbar">
        <button className="back-btn" onClick={() => onNavigate('/')}><ArrowLeft size={17} /></button>
        <div className="wb-title">
          <div className="wb-title-row">
            <h1>{project.title}</h1>
            <span className={`status-chip tone-${project.status}`}>{project.statusLabel || project.status}</span>
            {plan && <span className="wb-version">方案 v{plan.version}</span>}
            {planHasEdits && <span className="edit-flag"><i />有修改未渲染</span>}
          </div>
          <div className="wb-meta">
            <span>{project.destination}</span><i />
            <span>{fmtLongDate(project.startDate)} — {fmtLongDate(project.endDate)}</span><i />
            <span>{tripDays(project.startDate, project.endDate)} 天</span><i />
            <span>{project.stats.count} 份素材</span><i />
            <span>{fmtBytes(project.stats.bytes)}</span>
          </div>
        </div>
        <div className="wb-spacer" />
        <div className="ratio-tabs">
          {[['9:16', '竖屏快剪'], ['16:9', '横屏纪念']].map(([r, n]) => {
            const p = project.plans?.[r];
            return (
              <button key={r} className={`ratio-tab ${ratio === r ? 'active' : ''} ${!p ? 'missing' : ''}`}
                onClick={() => p ? setRatio(r) : project.media.length ? setGenOpen(true) : notify?.('请先导入素材，再生成方案', 'info')}>
                <i className={r === '9:16' ? 'v' : 'h'} />
                <span>{n}<em>{p ? fmtDuration(p.totalDuration) : '未生成'}</em></span>
              </button>
            );
          })}
        </div>
        <button className="btn ghost small" disabled={!project.media.length} onClick={() => setGenOpen(true)} title={!project.media.length ? '请先导入素材' : '生成两版方案'}><Sparkles size={14} /> 生成方案</button>
        <button id="wb-render" className="btn primary small" disabled={!plan} onClick={() => setRenderOpen(true)}><Clapperboard size={14} /> 渲染成片</button>
      </div>

      <div className="wb-grid">
        <MaterialPanel
          project={project}
          plans={project.plans}
          selectedMedia={selectedMedia}
          uploads={upload}
          onUpload={openUpload}
          onDropFiles={onFiles}
          onPreview={(m) => { setSelectedMedia(m); setPreviewMedia(m); }}
          onRenameScene={renameScene}
        />

        <section className="center-panel">
          {plan ? (
            <>
              <div
                className={`stage ${dragStage ? 'dragging' : ''}`}
                ref={stageRef}
                onDragOver={(e) => { e.preventDefault(); setDragStage(true); }}
                onDragLeave={(e) => { if (e.currentTarget === e.target) setDragStage(false); }}
                onDrop={(e) => { e.preventDefault(); setDragStage(false); onFiles(e.dataTransfer.files); }}
              >
                <div className="stage-top">
                  <div className="stage-label"><span className="live-dot" /> 预览 · {activeRatioMeta.name} <em>{activeRatioMeta.spec}</em></div>
                  <div className="stage-tools">
                    <button className={`icon-text ${showText ? 'on' : ''}`} onClick={() => setShowText(!showText)} title="显示/隐藏字幕"><Captions size={15} /> 字幕</button>
                    <button className="icon-text" onClick={() => stageRef.current?.requestFullscreen?.()} title="全屏"><Maximize2 size={15} /> 全屏</button>
                  </div>
                </div>
                <div className={`player-shell ${ratio === '9:16' ? 'vertical' : 'horizontal'}`} style={{ '--ar': ratio === '9:16' ? '9 / 16' : '16 / 9' }}>
                  <Player
                    key={plan.id}
                    ref={playerRef}
                    project={project}
                    plan={plan}
                    playing={playing}
                    onPlayingChange={setPlaying}
                    onTime={handleTime}
                    loopClipId={loopClipId}
                    showText={showText}
                    musicTracks={music}
                  />
                </div>
                {dragStage && <div className="stage-drop"><UploadCloud size={30} /> 松开导入素材</div>}
              </div>

              <div className="transport">
                <div className="transport-left">
                  <button className="play-btn" onClick={togglePlay} aria-label={playing ? '暂停' : '播放'}>
                    {playing ? <Pause size={19} fill="currentColor" /> : <Play size={19} fill="currentColor" />}
                  </button>
                  <button className="icon-btn" onClick={() => seek(Math.max(0, time - 5))} title="后退 5 秒"><RotateCcw size={16} /></button>
                  <button className="icon-btn" onClick={() => seek(Math.min(total, time + 5))} title="前进 5 秒"><RefreshCw size={16} /></button>
                  <div className="time-read"><b>{fmtDuration(time)}</b><span>/ {fmtDuration(total)}</span></div>
                </div>
                <div className="transport-center">
                  <div className="scrub">
                    <div className="scrub-bg" />
                    <div className="scrub-fill" style={{ width: `${total ? Math.min(100, (time / total) * 100) : 0}%` }} />
                    {plan.clips.map((c) => <i key={c.id} className="scrub-tick" style={{ left: `${(c.start / total) * 100}%` }} />)}
                    <div className="scrub-head" style={{ left: `${total ? Math.min(100, (time / total) * 100) : 0}%` }} />
                    <input className="scrub-input" type="range" min="0" max={total} step="0.05" value={Math.min(time, total)} onChange={(e) => seek(Number(e.target.value))} aria-label="预览进度" />
                  </div>
                </div>
                <div className="transport-right">
                  <button className={`icon-text ${loopClipId ? 'on' : ''}`} onClick={() => selectedClip && toggleLoop(selectedClip)} disabled={!selectedClip}><Repeat size={15} /> 循环本段</button>
                  <span className="transport-hint">空格 播放 · ← → 逐秒</span>
                </div>
              </div>

              <Timeline
                plan={plan}
                project={project}
                time={time}
                selectedClipId={selectedClipId}
                onSelect={(c) => { setSelectedClipId(c.id); setSelectedMedia(mediaMap[c.mediaId]); }}
                onSeek={seek}
                onReorder={moveClip}
                loopClipId={loopClipId}
                onToggleLoop={toggleLoop}
              />
            </>
          ) : (
            <EmptyStage
              project={project}
              onUpload={openUpload}
              onGenerate={() => setGenOpen(true)}
              onDropFiles={onFiles}
            />
          )}
        </section>

        {plan ? (
          <Inspector
            project={project}
            plan={plan}
            clip={selectedClip}
            clipIndex={selectedIndex}
            media={selectedClipMedia}
            music={music}
            styles={data.styles}
            fonts={data.fonts || []}
            historyCount={project.planHistory?.[ratio]?.length || 0}
            onChangeClip={changeClip}
            onChangePlan={changePlan}
            onReplace={openReplace}
            onInsert={openInsert}
            onDelete={deleteClip}
            onMove={moveClip}
            onLoop={toggleLoop}
            loopClipId={loopClipId}
            onOpenStyle={() => setLocalStyleOpen(true)}
            onOpenMusic={() => setLocalMusicOpen(true)}
            onRegenerate={() => setGenOpen(true)}
            onRestore={() => {
              const prev = project.planHistory?.[ratio]?.[0];
              if (!prev) return;
              const next = clone(prev);
              next.ratio = ratio;
              setProject((p) => ({ ...p, plans: { ...p.plans, [ratio]: next }, planHistory: { ...p.planHistory, [ratio]: p.planHistory[ratio].slice(1) } }));
              savePlan(next, true);
              notify?.('已恢复上一版方案', 'success');
            }}
            onRetone={doRetone}
            onFontUploaded={() => onRefresh?.()}
            onStorySeek={(t) => seek(Math.max(0, t))}
            notify={notify}
          />
        ) : (
          <aside className="panel right-panel">
            <div className="panel-head"><div className="panel-title">方案设置</div></div>
            <div className="panel-scroll"><div className="empty-inspector">导入素材并生成方案后，这里会出现片段与字幕设置。</div></div>
          </aside>
        )}
      </div>

      <input ref={fileRef} type="file" multiple hidden accept="image/*,video/*,.heic,.heif,.mov,.mp4" onChange={(e) => { onFiles(e.target.files); e.target.value = ''; }} />

      <UploadTray
        queue={upload.queue}
        open={upload.open}
        setOpen={upload.setOpen}
        retry={upload.retry}
        remove={upload.remove}
        clearDone={upload.clearDone}
      />

      <RenderTray jobs={trayJobs} onOpen={() => setRendersOpen(true)} onDismiss={() => setTrayDismissed(true)} />

      <GenerateModal open={genOpen} onClose={() => setGenOpen(false)} project={project} styles={data.styles} onGenerated={onGenerated} notify={notify} />
      <RenderModal open={renderOpen} onClose={() => setRenderOpen(false)} project={project} onSubmit={onRenderSubmit} notify={notify} />
      <MediaPicker open={!!picker} onClose={() => setPicker(null)} project={project} mode={picker?.mode || 'replace'} currentMediaId={selectedClip?.mediaId} onPick={applyMediaPick} />
      <MediaLightbox media={previewMedia} project={project} onClose={() => setPreviewMedia(null)} onSave={saveMedia} notify={notify} />
      <RendersDrawer
        open={rendersOpen}
        onClose={() => { setRendersOpen(false); if (window.location.search.includes('tab=renders')) window.history.replaceState({}, '', `/project/${project.id}`); }}
        renders={project.renders}
        jobs={project.renderJobs || []}
        onPlay={(r) => setFilm(r)}
        onShare={(r) => setShareRender(r)}
        onRename={(r) => setRenameRender(r)}
        onRetry={retryJob}
        notify={notify}
      />
      <FilmModal render={film} project={project} onClose={() => setFilm(null)} onShare={(r) => { setFilm(null); setShareRender(r); }} />
      <ShareModal render={shareRender} onClose={() => setShareRender(null)} notify={notify} />
      <RenameRenderModal render={renameRender} onClose={() => setRenameRender(null)} onSaved={async () => { const res = await api(`/api/projects/${project.id}`); setProject(res.project); }} notify={notify} />
      <StyleDrawer open={localStyleOpen} onClose={() => setLocalStyleOpen(false)} styles={data.styles} onApply={doApplyStyle} />
      <MusicDrawer open={localMusicOpen} onClose={() => setLocalMusicOpen(false)} music={data.music} currentId={plan?.musicId} onApply={(id) => { if (plan) changePlan({ musicId: id }); notify?.('配乐已套用', 'success'); }} onUploaded={() => onRefresh?.()} notify={notify} />
      {styleDrawer && <StyleDrawer open={styleDrawer} onClose={() => setStyleDrawer(false)} styles={data.styles} onApply={doApplyStyle} />}
    </main>
  );
}

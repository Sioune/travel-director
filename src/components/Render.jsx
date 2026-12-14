import React, { useEffect, useRef, useState } from 'react';
import {
  Check, Clapperboard, Clock3, Copy, Download, ExternalLink, Film, Loader2,
  MonitorPlay, Play, RotateCcw, Share2, Smartphone, X, AlertTriangle, CheckCircle2,
} from 'lucide-react';
import { Modal, ModalHead, Drawer } from './Modal';
import { api, absoluteUrl, copyText } from '../lib/api';
import { fmtBytes, fmtDuration, relativeTime } from '../lib/format';

export function RenderModal({ open, onClose, project, onSubmit, notify }) {
  const [ratios, setRatios] = useState(['9:16', '16:9']);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      const available = ['9:16', '16:9'].filter((r) => project.plans[r]);
      setRatios(available.length ? available : ['16:9']);
      setBusy(false);
    }
  }, [open, project]);
  const options = [
    { id: '9:16', name: '竖屏快剪', spec: '1080 × 1920', sub: '适合分享到手机与社交平台', icon: Smartphone, plan: project.plans['9:16'] },
    { id: '16:9', name: '横屏纪念', spec: '1920 × 1080', sub: '适合电视、投影与长期保存', icon: MonitorPlay, plan: project.plans['16:9'] },
  ];
  const total = ratios.reduce((a, r) => a + (project.plans[r]?.totalDuration || 0), 0);
  const submit = async () => {
    if (!ratios.length) return;
    setBusy(true);
    try {
      const jobs = [];
      for (const ratio of ratios) {
        const res = await api(`/api/projects/${project.id}/render`, { method: 'POST', body: { ratio } });
        jobs.push(res.job);
      }
      onSubmit?.(jobs);
      onClose();
    } catch (e) {
      notify?.(e.message, 'error');
    } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} width={720} className="render-modal">
      <ModalHead title="渲染成片" sub="方案会按顺序渲染。渲染期间可以离开页面，回来仍能看到进度。" onClose={onClose} icon={<Clapperboard size={17} />} />
      <div className="modal-body">
        <div className="render-options">
          {options.map(({ id, name, spec, sub, icon: Icon, plan }) => {
            const disabled = !plan;
            const on = ratios.includes(id);
            return (
              <button key={id} disabled={disabled} className={`render-option ${on ? 'active' : ''} ${disabled ? 'disabled' : ''}`}
                onClick={() => setRatios((r) => on ? r.filter((x) => x !== id) : [...r, id])}>
                <div className="render-option-icon"><Icon size={20} /></div>
                <div className="render-option-main">
                  <div className="render-option-title">{name} <span>{spec}</span></div>
                  <div className="render-option-sub">{disabled ? '尚未生成该画幅方案' : sub}</div>
                  {plan && <div className="render-option-meta"><Clock3 size={11} />{plan.clips.length} 个片段 · {fmtDuration(plan.totalDuration)}</div>}
                </div>
                <span className={`render-check ${on ? 'on' : ''}`}>{on && <Check size={12} />}</span>
              </button>
            );
          })}
        </div>
        <div className="render-summary">
          <div><span>本次输出</span><b>{ratios.length} 部影片</b></div>
          <div><span>总时长</span><b>{fmtDuration(total)}</b></div>
          <div><span>编码</span><b>H.264 · 30fps</b></div>
          <div><span>预计用时</span><b>约 {Math.max(1, Math.round(total / 60))} 分钟</b></div>
        </div>
        <div className="render-note"><AlertTriangle size={14} /> 单项目串行渲染。若同时提交两版，将按提交顺序排队；关闭页面不会中断渲染。</div>
      </div>
      <div className="modal-foot">
        <span className="foot-hint"><Film size={14} /> 渲染完成后自动出现在「成片」区</span>
        <div className="foot-actions"><button className="btn ghost" onClick={onClose}>取消</button><button className="btn primary" disabled={busy || !ratios.length} onClick={submit}>{busy ? <><Loader2 size={14} className="spin" /> 提交中…</> : <><Clapperboard size={15} /> 开始渲染</>}</button></div>
      </div>
    </Modal>
  );
}

export function RenderTray({ jobs, onOpen, onDismiss }) {
  const active = jobs.filter((j) => j.status === 'queued' || j.status === 'rendering');
  const latest = jobs[0];
  if (!active.length && (!latest || latest.status !== 'completed')) return null;
  if (!active.length && latest?.status === 'completed') {
    return (
      <div className="render-tray complete" onClick={onOpen}>
        <div className="render-tray-icon"><CheckCircle2 size={18} /></div>
        <div className="render-tray-main">
          <b>成片已渲染完成</b>
          <span>{latest.ratio === '9:16' ? '竖屏快剪' : '横屏纪念'} · 用时 {fmtDuration(latest.elapsed || 0)}</span>
        </div>
        <button className="btn tiny ghost" onClick={(e) => { e.stopPropagation(); onOpen(); }}>查看</button>
        <button className="icon-btn" onClick={(e) => { e.stopPropagation(); onDismiss?.(); }}><X size={13} /></button>
      </div>
    );
  }
  const job = active[0];
  return (
    <div className="render-tray" onClick={onOpen}>
      <div className="render-tray-icon loading"><Loader2 size={18} className="spin" /></div>
      <div className="render-tray-main">
        <b>{job.status === 'queued' ? '渲染排队中' : job.stage || '渲染中'} <span>{job.ratio === '9:16' ? '竖屏' : '横屏'}</span></b>
        <div className="render-tray-bar"><i style={{ width: `${Math.round((job.progress || 0) * 100)}%` }} /></div>
        <span>{Math.round((job.progress || 0) * 100)}%{job.eta != null ? ` · 预计剩余 ${Math.ceil(job.eta)} 秒` : ' · 正在准备'}</span>
      </div>
      <button className="btn tiny ghost" onClick={(e) => { e.stopPropagation(); onOpen(); }}>队列</button>
    </div>
  );
}

export function RendersDrawer({ open, onClose, renders, jobs, onPlay, onShare, onRename, onRetry, notify }) {
  const [tab, setTab] = useState('films');
  return (
    <Drawer open={open} onClose={onClose} width={520} className="renders-drawer">
      <div className="drawer-head">
        <div className="eyebrow"><Film size={12} /> FINISHED FILMS</div>
        <h3>成片</h3>
        <p>{renders.length} 部成片 · 同一项目可保留多个版本</p>
      </div>
      <div className="drawer-tabs">
        <button className={tab === 'films' ? 'active' : ''} onClick={() => setTab('films')}>成片 {renders.length}</button>
        <button className={tab === 'jobs' ? 'active' : ''} onClick={() => setTab('jobs')}>渲染记录 {jobs.length}</button>
      </div>
      <div className="drawer-scroll">
        {tab === 'films' ? (
          renders.length ? (
            <div className="render-list">
              {renders.map((r) => (
                <article key={r.id} className={`render-card ${r.ratio === '9:16' ? 'vertical' : 'horizontal'}`}>
                  <button className="render-poster" onClick={() => onPlay(r)}>
                    <img src={r.poster} alt={r.title} />
                    <span className="render-play"><Play size={18} fill="currentColor" /></span>
                    <span className="render-ratio">{r.ratio}</span>
                    <span className="render-duration">{fmtDuration(r.duration)}</span>
                  </button>
                  <div className="render-card-body">
                    <div className="render-card-title">{r.title}</div>
                    <div className="render-card-meta">{r.specLabel} · {fmtBytes(r.bytes)} · {relativeTime(r.createdAt)}</div>
                    {r.qc && <div className={`qc-badge ${r.qc.passed ? 'pass' : 'warn'}`}>{r.qc.passed ? 'QC 通过' : 'QC 注意'} {r.qc.integratedLufs ? `${r.qc.integratedLufs.toFixed(1)} LUFS` : ''}</div>}
                    <div className="render-card-actions">
                      <button className="btn tiny ghost" onClick={() => onPlay(r)}><Play size={12} /> 播放</button>
                      <a className="btn tiny ghost" href={r.downloadUrl} download><Download size={12} /> 下载</a>
                      <button className="btn tiny ghost" onClick={() => onShare(r)}><Share2 size={12} /> 分享</button>
                      <button className="btn tiny ghost" onClick={() => onRename(r)}>重命名</button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="drawer-empty"><Film size={26} /><b>还没有成片</b><span>在方案确认后提交渲染，成片会出现在这里。</span></div>
          )
        ) : (
          <div className="job-list">
            {jobs.map((j) => (
              <div key={j.id} className={`job-row ${j.status}`}>
                <div className="job-icon">
                  {j.status === 'rendering' ? <Loader2 size={14} className="spin" /> : j.status === 'queued' ? <Clock3 size={14} /> : j.status === 'completed' ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
                </div>
                <div className="job-main">
                  <b>{j.ratio === '9:16' ? '竖屏快剪' : '横屏纪念'} · v{j.planVersion}</b>
                  <span>{j.status === 'completed' ? `完成于 ${relativeTime(j.finishedAt)}` : j.status === 'failed' ? j.error : j.status === 'queued' ? '排队中' : `${Math.round((j.progress || 0) * 100)}% · ${j.stage}`}</span>
                  {j.status === 'rendering' && <div className="job-bar"><i style={{ width: `${Math.round((j.progress || 0) * 100)}%` }} /></div>}
                </div>
                {j.status === 'completed' && <span className="job-done">已完成</span>}
                {j.status === 'failed' && <button className="btn tiny ghost" onClick={() => onRetry?.(j)}>重试</button>}
              </div>
            ))}
            {!jobs.length && <div className="drawer-empty"><Clock3 size={24} /><b>暂无渲染记录</b></div>}
          </div>
        )}
      </div>
      <div className="drawer-foot"><div className="drawer-foot-note">成片会保留在当前项目中，可随时下载或分享。</div></div>
    </Drawer>
  );
}

export function FilmModal({ render, onClose, onShare, project }) {
  if (!render) return null;
  return (
    <Modal open={!!render} onClose={onClose} width={1060} className="film-modal">
      <div className="film-player-shell">
        <video key={render.id} src={render.file} poster={render.poster} controls autoPlay playsInline />
      </div>
      <div className="film-info">
        <div>
          <div className="eyebrow">SCREENING ROOM · {render.ratio}</div>
          <h3>{render.title}</h3>
          <div className="film-meta">{project.title} · {render.specLabel} · {fmtDuration(render.duration)} · {fmtBytes(render.bytes)}{render.qc?.integratedLufs ? ` · ${render.qc.integratedLufs.toFixed(1)} LUFS` : ''}</div>
        </div>
        <div className="film-actions">
          <a className="btn ghost" href={render.downloadUrl} download><Download size={14} /> 下载 MP4</a>
          <button className="btn primary" onClick={() => onShare(render)}><Share2 size={14} /> 分享给旅伴</button>
          <button className="icon-btn" onClick={onClose}><X size={17} /></button>
        </div>
      </div>
    </Modal>
  );
}

export function ShareModal({ render, onClose, notify }) {
  const [copying, setCopying] = useState(false);
  if (!render) return null;
  const url = absoluteUrl(render.shareUrl);
  const copy = async () => {
    await copyText(url);
    setCopying(true);
    notify?.('分享链接已复制', 'success');
    setTimeout(() => setCopying(false), 1600);
  };
  return (
    <Modal open={!!render} onClose={onClose} width={560}>
      <ModalHead title="分享这部成片" sub="任何拿到链接的人都可以直接观看，不需要登录。" onClose={onClose} icon={<Share2 size={16} />} />
      <div className="modal-body">
        <div className={`share-preview ${render.ratio === '9:16' ? 'vertical' : ''}`}>
          <img src={render.poster} alt="" />
          <div className="share-preview-shade" />
          <div className="share-preview-title">{render.title}</div>
          <div className="share-preview-sub">{fmtDuration(render.duration)} · {render.ratio}</div>
        </div>
        <div className="share-link-row">
          <input className="input" readOnly value={url} onFocus={(e) => e.target.select()} />
          <button className="btn primary" onClick={copy}><Copy size={14} /> {copying ? '已复制' : '复制链接'}</button>
        </div>
        <div className="share-actions">
          <a className="btn ghost" href={render.shareUrl} target="_blank" rel="noreferrer"><ExternalLink size={14} /> 打开分享页</a>
          <a className="btn ghost" href={render.downloadUrl} download><Download size={14} /> 下载 MP4</a>
        </div>
        <div className="share-note">分享页会以全屏播放器呈现成片，并附带旅行名称、目的地与日期。关闭分享后链接立即失效。</div>
      </div>
    </Modal>
  );
}

export function RenameRenderModal({ render, onClose, onSaved, notify }) {
  const [title, setTitle] = useState(render?.title || '');
  useEffect(() => setTitle(render?.title || ''), [render]);
  if (!render) return null;
  const save = async () => {
    try {
      await api(`/api/projects/${render.projectId}/renders/${render.id}`, { method: 'PATCH', body: { title: title.trim() } });
      onSaved?.(title.trim());
      onClose();
    } catch (e) { notify?.(e.message, 'error'); }
  };
  return (
    <Modal open={!!render} onClose={onClose} width={440}>
      <ModalHead title="重命名成片" sub="方便区分不同版本" onClose={onClose} icon={<Film size={16} />} />
      <div className="modal-body"><label className="field"><span className="field-label">成片名称</span><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus /></label></div>
      <div className="modal-foot"><div /><div className="foot-actions"><button className="btn ghost" onClick={onClose}>取消</button><button className="btn primary" onClick={save}>保存</button></div></div>
    </Modal>
  );
}

import React, { useMemo, useState, useEffect } from 'react';
import {
  ArrowRight, CalendarDays, Clapperboard, Film, FolderOpen, Image as ImageIcon,
  MoreHorizontal, Pencil, Play, Plus, Search, Sparkles, Trash2, MapPin, Layers, Music2, Clock3,
} from 'lucide-react';
import NewProjectModal from '../components/NewProject';
import { StyleDrawer, MusicDrawer } from '../components/Library';
import { Modal, ModalHead } from '../components/Modal';
import { api } from '../lib/api';
import { dateRange, fmtBytes, fmtDuration, statusMeta, tripDays } from '../lib/format';
import { STYLE_META } from '../lib/constants';

function StatusChip({ status, small }) {
  const m = statusMeta(status);
  return <span className={`status-chip tone-${m.tone} ${small ? 'small' : ''}`}><i />{m.label}</span>;
}

function ProjectStats({ p }) {
  return (
    <div className="card-stats">
      <span><ImageIcon size={12} />{p.stats.photos} 照片</span>
      <span><Clapperboard size={12} />{p.stats.videos} 视频</span>
      <span><Film size={12} />{p.stats.renders} 成片</span>
    </div>
  );
}

function Featured({ project, onOpen }) {
  const v = project.plans?.['9:16'];
  const h = project.plans?.['16:9'];
  return (
    <section className="featured" onClick={() => onOpen(project.id)} role="button" tabIndex={0}>
      <img className="featured-bg" src={project.heroCover || project.cover} alt={project.title} />
      <div className="featured-shade" />
      <div className="featured-top">
        <StatusChip status={project.status} />
        <div className="featured-spec">
          {project.stats.count} 份素材 <span /> {tripDays(project.startDate, project.endDate)} 天 <span /> {fmtBytes(project.stats.bytes)}
        </div>
      </div>
      <div className="featured-body">
        <div className="eyebrow">FEATURED JOURNEY · 正在展映</div>
        <h2>{project.title}</h2>
        <div className="featured-meta">
          <span><MapPin size={14} />{project.destination}</span>
          <span><CalendarDays size={14} />{dateRange(project.startDate, project.endDate)}</span>
        </div>
        <p className="featured-quote">“{v?.endLine || '把秋天装进口袋'}”</p>
        <div className="featured-actions">
          <button className="btn light" onClick={(e) => { e.stopPropagation(); onOpen(project.id); }}>
            继续编辑 <ArrowRight size={15} />
          </button>
          {project.renders[0] && (
            <button className="btn glass" onClick={(e) => { e.stopPropagation(); onOpen(project.id, 'renders'); }}>
              <Play size={14} fill="currentColor" /> 看成片
            </button>
          )}
        </div>
      </div>
      <div className="featured-side">
        <div className="featured-films">
          <div className="film-mini vertical" style={{ backgroundImage: `url(${v?.clips?.[Math.min(5, (v?.clips?.length || 1) - 1)] ? project.media.find((m) => m.id === v.clips[5]?.mediaId)?.thumb : project.cover})` }}>
            <span>9:16</span>
          </div>
          <div className="film-mini horizontal" style={{ backgroundImage: `url(${project.media.find((m) => m.id === h?.clips?.[10]?.mediaId)?.thumb || project.cover})` }}>
            <span>16:9</span>
          </div>
        </div>
        <div className="featured-durations">
          {v && <div><b>{fmtDuration(v.totalDuration)}</b><span>竖屏快剪</span></div>}
          {h && <div><b>{fmtDuration(h.totalDuration)}</b><span>横屏纪念</span></div>}
          <div><b>{project.renders.length}</b><span>部成片</span></div>
        </div>
      </div>
    </section>
  );
}

function ProjectCard({ project, onOpen, onMenu, menuOpen, onRename, onDelete }) {
  return (
    <article className="project-card" onClick={() => onOpen(project.id)} tabIndex={0}>
      <div className="card-cover">
        {project.cover ? <img src={project.cover} alt={project.title} loading="lazy" /> : (
          <div className="cover-fallback"><span>{project.destination?.[0] || '旅'}</span></div>
        )}
        <div className="cover-shade" />
        <StatusChip status={project.status} small />
        <button className="card-menu-btn" onClick={(e) => { e.stopPropagation(); onMenu(menuOpen ? null : project.id); }} aria-label="项目菜单">
          <MoreHorizontal size={17} />
        </button>
        {menuOpen && (
          <div className="card-menu" onClick={(e) => e.stopPropagation()}>
            <button onClick={() => onRename(project)}><Pencil size={13} /> 重命名</button>
            <button className="danger" onClick={() => onDelete(project)}><Trash2 size={13} /> 删除项目</button>
          </div>
        )}
        <div className="card-hover-cta">打开工作台 <ArrowRight size={14} /></div>
      </div>
      <div className="card-body">
        <div className="card-title-row">
          <h3>{project.title}</h3>
          <span className="card-days">{tripDays(project.startDate, project.endDate)} 天</span>
        </div>
        <div className="card-meta">
          <span><MapPin size={12} />{project.destination}</span>
          <span className="dot" />
          <span>{dateRange(project.startDate, project.endDate)}</span>
        </div>
        <ProjectStats p={project} />
      </div>
    </article>
  );
}

function NewCard({ onClick }) {
  return (
    <button className="project-card new-card" onClick={onClick}>
      <div className="new-card-plus"><Plus size={26} /></div>
      <div className="new-card-title">新建一趟旅行</div>
      <div className="new-card-sub">导入照片与视频，生成两版方案</div>
    </button>
  );
}

function RenameModal({ project, onClose, onSaved, notify }) {
  const [title, setTitle] = useState(project?.title || '');
  const [busy, setBusy] = useState(false);
  useEffect(() => setTitle(project?.title || ''), [project]);
  if (!project) return null;
  const save = async () => {
    if (!title.trim()) return;
    setBusy(true);
    try {
      await api(`/api/projects/${project.id}`, { method: 'PATCH', body: { title: title.trim() } });
      notify?.('项目已重命名', 'success');
      onSaved?.();
      onClose();
    } catch (e) { notify?.(e.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <Modal open={!!project} onClose={onClose} width={440}>
      <ModalHead title="重命名旅行" sub="这个名字会出现在项目卡片与成片片头。" onClose={onClose} icon={<Pencil size={16} />} />
      <div className="modal-body">
        <label className="field"><span className="field-label">旅行名称</span>
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus onKeyDown={(e) => e.key === 'Enter' && save()} />
        </label>
      </div>
      <div className="modal-foot"><div /><div className="foot-actions"><button className="btn ghost" onClick={onClose}>取消</button><button className="btn primary" onClick={save} disabled={busy}>{busy ? '保存中…' : '保存'}</button></div></div>
    </Modal>
  );
}

function DeleteModal({ project, onClose, onDeleted, notify }) {
  const [busy, setBusy] = useState(false);
  if (!project) return null;
  const del = async () => {
    setBusy(true);
    try {
      await api(`/api/projects/${project.id}`, { method: 'DELETE' });
      notify?.('项目已删除', 'success');
      onDeleted?.();
      onClose();
    } catch (e) { notify?.(e.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <Modal open={!!project} onClose={onClose} width={460}>
      <ModalHead title="删除这个项目？" sub="项目内的素材与成片记录会一并移除，无法恢复。" onClose={onClose} icon={<Trash2 size={16} />} />
      <div className="modal-body">
        <div className="delete-quote">“{project.title}”</div>
        <p className="muted-text">已有 {project.stats.count} 份素材、{project.stats.renders} 部成片。删除前请确认。</p>
      </div>
      <div className="modal-foot"><div /><div className="foot-actions"><button className="btn ghost" onClick={onClose}>保留项目</button><button className="btn danger" onClick={del} disabled={busy}>{busy ? '删除中…' : '确认删除'}</button></div></div>
    </Modal>
  );
}

export default function Projects({ data, onNavigate, notify, onRefresh, onNew, newOpen, setNewOpen, onTemplates, onMusic, styleDrawer, setStyleDrawer, musicDrawer, setMusicDrawer }) {
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState('updated');
  const [menuFor, setMenuFor] = useState(null);
  const [renameTarget, setRenameTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [initialStyle, setInitialStyle] = useState(null);

  useEffect(() => {
    const close = () => setMenuFor(null);
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, []);

  const projects = data.projects;
  const featured = projects.find((p) => p.renders.length > 0) || projects[0];
  const counts = {
    all: projects.length,
    rendered: projects.filter((p) => p.status === 'rendered').length,
    planned: projects.filter((p) => p.status === 'planned').length,
    rendering: projects.filter((p) => p.status === 'rendering').length,
    empty: projects.filter((p) => p.status === 'empty').length,
  };
  const filtered = useMemo(() => {
    let list = filter === 'all' ? [...projects] : projects.filter((p) => p.status === filter);
    if (sort === 'name') list.sort((a, b) => a.title.localeCompare(b.title, 'zh-CN'));
    else if (sort === 'date') list.sort((a, b) => new Date(b.startDate) - new Date(a.startDate));
    else list.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
    return list;
  }, [projects, filter, sort]);

  const totals = projects.reduce((a, p) => ({
    media: a.media + p.stats.count, films: a.films + p.stats.renders, bytes: a.bytes + p.stats.bytes,
  }), { media: 0, films: 0, bytes: 0 });

  const open = (id, tab) => {
    onNavigate(`/project/${id}${tab === 'renders' ? '?tab=renders' : ''}`);
  };

  const filters = [
    ['all', '全部', counts.all],
    ['rendered', '已成片', counts.rendered],
    ['planned', '已生成方案', counts.planned],
    ['rendering', '渲染中', counts.rendering],
    ['empty', '未导入素材', counts.empty],
  ];

  return (
    <main className="page projects-page">
      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow"><span className="eyebrow-line" /> YOUR TRAVEL ARCHIVE · 2026</div>
          <h1>把旅途，<em>剪成一部电影。</em></h1>
          <p>导入照片与视频，AI 读懂场景与时间，生成竖屏快剪与横屏纪念两版方案。<br />你只需要看，然后改到喜欢为止。</p>
          <div className="hero-actions">
            <button className="btn primary" onClick={() => setNewOpen(true)}><Plus size={16} /> 新建旅行项目</button>
            <button className="btn ghost" onClick={onTemplates}><Sparkles size={16} /> 浏览风格模板</button>
          </div>
        </div>
        <div className="hero-side">
          <div className="hero-orbit"><i /><i /><i /></div>
          <div className="hero-stats">
            <div><b>{projects.length}</b><span>趟旅行</span></div>
            <div><b>{totals.media}</b><span>份素材</span></div>
            <div><b>{totals.films}</b><span>部成片</span></div>
          </div>
          <div className="hero-storage">
            <div className="hero-storage-row"><span>素材库占用</span><span>{fmtBytes(totals.bytes)} / 100 GB</span></div>
            <div className="hero-storage-bar"><i style={{ width: `${Math.min(100, Math.max(2, (totals.bytes / (100 * 1024 ** 3)) * 100))}%` }} /></div>
            <div className="hero-storage-note">本地工作区 · 单项目支持 10GB 量级</div>
          </div>
        </div>
      </section>

      {featured && <Featured project={featured} onOpen={open} />}

      <section className="library-section">
        <div className="section-head">
          <div>
            <h2>全部旅行</h2>
            <p>{projects.length} 个项目 · {totals.media} 份素材 · 最近编辑 {projects.length ? new Date(Math.max(...projects.map((p) => new Date(p.updatedAt)))).toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' }) : '—'}</p>
          </div>
          <div className="section-tools">
            <div className="filter-chips">
              {filters.map(([key, label, n]) => (
                <button key={key} className={`filter-chip ${filter === key ? 'active' : ''}`} onClick={() => setFilter(key)}>
                  {label}<span>{n}</span>
                </button>
              ))}
            </div>
            <select className="sort-select" value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="updated">最近更新</option>
              <option value="date">旅行日期</option>
              <option value="name">名称排序</option>
            </select>
          </div>
        </div>

        {filtered.length === 0 && filter !== 'all' ? (
          <div className="empty-filter">
            <FolderOpen size={28} />
            <p>这个状态下还没有项目</p>
            <button className="btn ghost small" onClick={() => setFilter('all')}>查看全部</button>
          </div>
        ) : (
          <div className="project-grid">
            {filtered.map((p) => (
              <ProjectCard
                key={p.id}
                project={p}
                onOpen={open}
                onMenu={setMenuFor}
                menuOpen={menuFor === p.id}
                onRename={(x) => { setRenameTarget(x); setMenuFor(null); }}
                onDelete={(x) => { setDeleteTarget(x); setMenuFor(null); }}
              />
            ))}
            <NewCard onClick={() => setNewOpen(true)} />
          </div>
        )}

        <div className="status-legend">
          <span><i className="tone-muted" />未导入素材</span>
          <span><i className="tone-amber" />待生成方案</span>
          <span><i className="tone-blue" />已生成方案</span>
          <span><i className="tone-violet" />渲染中</span>
          <span><i className="tone-green" />已成片</span>
          <em>状态会自动更新，渲染期间可以离开页面。</em>
        </div>
      </section>

      <footer className="page-foot">
        <div className="foot-brand"><Clapperboard size={14} /> 旅忆导演 · AI TRAVEL FILM</div>
        <div>演示数据：京都五日 / 大理·洱海 / 北海道·道东 · 图片素材来自 Wikimedia Commons（CC 授权）</div>
      </footer>

      <NewProjectModal
        open={newOpen}
        onClose={() => { setNewOpen(false); setInitialStyle(null); }}
        initialStyle={initialStyle}
        notify={notify}
        onCreated={(p) => { onRefresh(); onNavigate(`/project/${p.id}`); }}
      />
      <RenameModal
        project={renameTarget}
        onClose={() => setRenameTarget(null)}
        onSaved={onRefresh}
        notify={notify}
      />
      <DeleteModal
        project={deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onDeleted={onRefresh}
        notify={notify}
      />
      <StyleDrawer
        open={styleDrawer}
        onClose={() => setStyleDrawer(false)}
        styles={data.styles}
        onUseStyle={(id) => { setInitialStyle(id); setNewOpen(true); }}
      />
      <MusicDrawer
        open={musicDrawer}
        onClose={() => setMusicDrawer(false)}
        music={data.music}
        currentId={null}
        onUploaded={onRefresh}
        notify={notify}
      />
    </main>
  );
}

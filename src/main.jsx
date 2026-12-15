import React, { useEffect, useState, useCallback, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { Clapperboard, LayoutGrid, Music2, Plus, ChevronRight, Film, Sparkles, X, AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { api } from './lib/api';
import Projects from './views/Projects';
import Workbench from './views/Workbench';
import { AuthScreen, ByokModal } from './components/Auth';
import './styles.css';

function AppHeader({ route, project, data, onNavigate, onTemplates, onMusic, onRenders, onNew, onSettings, renderCount, saveState }) {
  const isProject = route.startsWith('/project/');
  return (
    <header className={`app-header ${isProject ? 'compact' : ''}`}>
      <a className="brand" href="/" onClick={(e) => { e.preventDefault(); onNavigate('/'); }}>
        <span className="brand-mark"><span className="brand-tri" /></span>
        <span className="brand-copy">
          <span className="brand-name">旅忆导演</span>
          <span className="brand-en">TRAVEL DIRECTOR</span>
        </span>
      </a>
      {isProject && project ? (
        <>
          <div className="crumb">
            <a href="/" onClick={(e) => { e.preventDefault(); onNavigate('/'); }}>项目</a>
            <ChevronRight size={13} />
            <span>{project.title}</span>
            <span className={`status-chip tone-${project.status}`}>{project.statusLabel || project.status}</span>
          </div>
          <div className="header-spacer" />
          <div className={`save-state ${saveState === 'saving' ? 'saving' : ''}`}>
            <span className="save-dot" />
            {saveState === 'saving' ? '正在保存…' : '已自动保存'}
          </div>
          <button className="btn ghost small" onClick={onRenders}>
            <Film size={15} /> 成片 <span className="count-badge">{renderCount || 0}</span>
          </button>
        </>
      ) : (
        <>
          <nav className="nav">
            <a className="active" href="/" onClick={(e) => { e.preventDefault(); onNavigate('/'); }}>我的项目</a>
            <a href="#" onClick={(e) => { e.preventDefault(); onTemplates(); }}>风格模板</a>
            <a href="#" onClick={(e) => { e.preventDefault(); onMusic(); }}>曲库</a>
          </nav>
          <div className="header-spacer" />
          <div className="header-note"><Sparkles size={13} /> AI 编排 · 片段级编辑</div>
          <button className="btn ghost small" onClick={onNew}><Plus size={15} /> 新建旅行</button>
          <button className="avatar avatar-btn" title={`${data?.user?.name || '账号'} · 账号与 BYOK`} onClick={onSettings}>{data?.user?.initials || 'U'}</button>
        </>
      )}
    </header>
  );
}

function Toasts({ items, dismiss }) {
  return (
    <div className="toasts">
      {items.map((t) => (
        <div key={t.id} className={`toast ${t.type || 'info'}`}>
          {t.type === 'error' ? <AlertTriangle size={16} /> : t.type === 'success' ? <CheckCircle2 size={16} /> : <Info size={16} />}
          <span>{t.message}</span>
          <button onClick={() => dismiss(t.id)}><X size={13} /></button>
        </div>
      ))}
    </div>
  );
}

function Loading() {
  return (
    <div className="app-loading">
      <div className="loading-mark"><span /></div>
      <div className="loading-name">旅 忆 导 演</div>
      <div className="loading-sub">正在整理你的旅途…</div>
    </div>
  );
}

function App() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState(null);
  const [bootstrap, setBootstrap] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [route, setRoute] = useState(window.location.pathname);
  const [toasts, setToasts] = useState([]);
  const [saveState, setSaveState] = useState('saved');
  const [styleDrawer, setStyleDrawer] = useState(false);
  const [musicDrawer, setMusicDrawer] = useState(false);
  const [rendersOpen, setRendersOpen] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const seq = useRef(0);

  const notify = useCallback((message, type = 'info') => {
    const id = ++seq.current;
    setToasts((t) => [...t, { id, message, type }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3600);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const next = await api('/api/state');
      setData(next);
      return next;
    } catch (e) {
      if (e.status === 401) { setUser(null); setData(null); return null; }
      throw e;
    }
  }, []);

  useEffect(() => {
    if (!data?.fonts?.length) return;
    for (const f of data.fonts) {
      try {
        const face = new FontFace(f.family, `url("${f.file}")`);
        face.load().then((loaded) => document.fonts.add(loaded)).catch(() => {});
      } catch {}
    }
  }, [data?.fonts]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const me = await api('/api/auth/me');
        if (cancelled) return;
        setBootstrap(!!me.bootstrap);
        if (me.user) {
          setUser(me.user);
          await refresh();
        }
      } catch (e) { notify(e.message, 'error'); }
      finally { if (!cancelled) setLoading(false); }
    })();
    return () => { cancelled = true; };
  }, [refresh, notify]);

  useEffect(() => {
    const onPop = () => setRoute(window.location.pathname);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    const onUnauthorized = () => { setUser(null); setData(null); setSettingsOpen(false); };
    window.addEventListener('td:unauthorized', onUnauthorized);
    return () => window.removeEventListener('td:unauthorized', onUnauthorized);
  }, []);

  const navigate = useCallback((path) => {
    if (path === window.location.pathname) return;
    window.history.pushState({}, '', path);
    setRoute(path);
    window.scrollTo(0, 0);
  }, []);

  const updateProject = useCallback((project) => {
    setData((d) => d ? { ...d, projects: d.projects.map((p) => p.id === project.id ? project : p) } : d);
  }, []);

  const removeProject = useCallback((id) => {
    setData((d) => d ? { ...d, projects: d.projects.filter((p) => p.id !== id) } : d);
  }, []);

  if (loading) return <Loading />;
  if (!user) return <AuthScreen bootstrap={bootstrap} onAuth={async (u) => { setUser(u); await refresh(); }} />;
  if (!data) return <div className="app-error">无法连接到旅忆导演服务，请确认本地服务已启动。</div>;

  const project = route.startsWith('/project/') ? data.projects.find((p) => p.id === route.split('/')[2]) : null;
  const renderCount = project ? project.renders.length : data.projects.reduce((a, p) => a + p.renders.length, 0);

  return (
    <div className="app-shell">
      <AppHeader
        route={route}
        project={project}
        data={data}
        onNavigate={navigate}
        onTemplates={() => setStyleDrawer(true)}
        onMusic={() => setMusicDrawer(true)}
        onRenders={() => setRendersOpen(true)}
        onNew={() => setNewOpen(true)}
        onSettings={() => setSettingsOpen(true)}
        renderCount={renderCount}
        saveState={saveState}
      />
      {route === '/' || !route.startsWith('/project/') ? (
        <Projects
          data={data}
          onNavigate={navigate}
          notify={notify}
          onRefresh={refresh}
          onNew={() => setNewOpen(true)}
          newOpen={newOpen}
          setNewOpen={setNewOpen}
          onTemplates={() => setStyleDrawer(true)}
          onMusic={() => setMusicDrawer(true)}
          styleDrawer={styleDrawer}
          setStyleDrawer={setStyleDrawer}
          musicDrawer={musicDrawer}
          setMusicDrawer={setMusicDrawer}
        />
      ) : project ? (
        <Workbench
          key={project.id}
          initialProject={project}
          data={data}
          onProject={updateProject}
          onRefresh={refresh}
          notify={notify}
          setSaveState={setSaveState}
          onNavigate={navigate}
          rendersOpen={rendersOpen}
          setRendersOpen={setRendersOpen}
          styleDrawer={styleDrawer}
          setStyleDrawer={setStyleDrawer}
          musicDrawer={musicDrawer}
          setMusicDrawer={setMusicDrawer}
        />
      ) : (
        <div className="not-found">
          <div className="not-found-code">404</div>
          <h2>这趟旅行不存在</h2>
          <button className="btn primary" onClick={() => navigate('/')}>回到项目列表</button>
        </div>
      )}
      <Toasts items={toasts} dismiss={(id) => setToasts((t) => t.filter((x) => x.id !== id))} />
      <ByokModal
        open={settingsOpen}
        user={data.user}
        onClose={() => setSettingsOpen(false)}
        onSaved={async () => { await refresh(); }}
        onLogout={async () => {
          await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
          setSettingsOpen(false); setUser(null); setData(null);
        }}
      />
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);

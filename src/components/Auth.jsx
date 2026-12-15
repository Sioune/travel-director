import React, { useEffect, useState } from 'react';
import { KeyRound, LockKeyhole, LogOut, Save, Sparkles, UserPlus, X } from 'lucide-react';
import { api } from '../lib/api';

export function AuthScreen({ bootstrap, onAuth }) {
  const [mode, setMode] = useState(bootstrap ? 'register' : 'login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const res = await api(mode === 'register' ? '/api/auth/register' : '/api/auth/login', {
        method: 'POST',
        body: mode === 'register' ? { username, password, displayName } : { username, password },
      });
      onAuth(res.user);
    } catch (err) { setError(err.message || '操作失败'); }
    finally { setBusy(false); }
  };

  return (
    <div className="auth-screen">
      <div className="auth-card">
        <div className="auth-mark"><span className="brand-tri" /></div>
        <div className="auth-kicker">TRAVEL DIRECTOR · PERSONAL WORKSPACE</div>
        <h1>旅忆导演</h1>
        <p className="auth-sub">登录后，你的项目、素材、成片、评分和 API Key 只属于你。</p>
        <div className="auth-tabs">
          <button className={mode === 'login' ? 'active' : ''} onClick={() => { setMode('login'); setError(''); }}>登录</button>
          <button className={mode === 'register' ? 'active' : ''} onClick={() => { setMode('register'); setError(''); }}>注册</button>
        </div>
        {bootstrap && (
          <div className="auth-hint">首次注册会接管本机已有的演示项目与上传素材；之后注册的用户从空工作区开始。</div>
        )}
        <form className="auth-form" onSubmit={submit}>
          {mode === 'register' && (
            <label className="field">
              <span className="field-label">显示名称</span>
              <input className="input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="例如：林一" maxLength={30} />
            </label>
          )}
          <label className="field">
            <span className="field-label">用户名</span>
            <input className="input" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="3–24 位小写字母 / 数字 / 下划线" autoComplete="username" required />
          </label>
          <label className="field">
            <span className="field-label">密码</span>
            <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={mode === 'register' ? '至少 8 位' : '输入密码'} autoComplete={mode === 'register' ? 'new-password' : 'current-password'} required />
          </label>
          {error && <div className="form-error">{error}</div>}
          <button className="btn primary wide" disabled={busy} type="submit">
            {mode === 'register' ? <UserPlus size={15} /> : <LockKeyhole size={15} />}
            {busy ? '处理中…' : mode === 'register' ? '创建账号并进入' : '登录工作台'}
          </button>
        </form>
        <div className="auth-foot">BYOK · 每人自己的 LLM / ASR 配置，密钥加密保存在服务端，不会回传给浏览器。</div>
      </div>
    </div>
  );
}

const keyPlaceholder = (info) => info?.hasKey ? `已保存 ${info.keyHint || '••••'}，留空保持不变` : '粘贴 API Key';

export function ByokModal({ open, user, onClose, onSaved, onLogout }) {
  const [llm, setLlm] = useState({ baseUrl: '', model: '', apiKey: '' });
  const [asr, setAsr] = useState({ baseUrl: '', model: '', apiKey: '' });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (open && user) {
      setLlm({ baseUrl: user.byok?.llm?.baseUrl || '', model: user.byok?.llm?.model || '', apiKey: '' });
      setAsr({ baseUrl: user.byok?.asr?.baseUrl || '', model: user.byok?.asr?.model || '', apiKey: '' });
      setMessage('');
    }
  }, [open, user]);

  if (!open) return null;
  const save = async () => {
    setBusy(true); setMessage('');
    try {
      await api('/api/me/settings', { method: 'PUT', body: { llm, asr } });
      setMessage('已保存。API Key 只保存在加密凭据中。');
      await onSaved?.();
    } catch (e) { setMessage(e.message || '保存失败'); }
    finally { setBusy(false); }
  };
  const clear = async (key) => {
    setBusy(true); setMessage('');
    try {
      await api('/api/me/settings', { method: 'PUT', body: { [key]: { clearKey: true } } });
      setMessage('已清除该 API Key。');
      await onSaved?.();
    } catch (e) { setMessage(e.message || '清除失败'); }
    finally { setBusy(false); }
  };

  return (
    <div className="byok-mask" onClick={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className="byok-modal">
        <div className="byok-head">
          <div>
            <div className="auth-kicker"><KeyRound size={12} /> BYOK · AI 能力配置</div>
            <h2>我的 AI 配置</h2>
            <p>只对当前账号生效。未配置时，系统保留规则方案与 Windows 本地 ASR。</p>
          </div>
          <button className="icon-btn" onClick={onClose}><X size={17} /></button>
        </div>

        <div className="byok-section">
          <div className="byok-title"><Sparkles size={14} /> 故事编排 LLM <em>OpenAI-compatible</em></div>
          <div className="byok-grid">
            <label className="field"><span className="field-label">Base URL</span><input className="input" value={llm.baseUrl} onChange={(e) => setLlm({ ...llm, baseUrl: e.target.value })} placeholder="https://api.example.com/v1" /></label>
            <label className="field"><span className="field-label">Model</span><input className="input" value={llm.model} onChange={(e) => setLlm({ ...llm, model: e.target.value })} placeholder="模型 ID" /></label>
            <label className="field byok-key"><span className="field-label">API Key</span><input className="input" type="password" value={llm.apiKey} onChange={(e) => setLlm({ ...llm, apiKey: e.target.value })} placeholder={keyPlaceholder(user.byok?.llm)} autoComplete="new-password" /></label>
          </div>
          {user.byok?.llm?.hasKey && <button className="text-btn" onClick={() => clear('llm')}>清除已保存的 LLM Key</button>}
        </div>

        <div className="byok-section">
          <div className="byok-title">现场语音 ASR <em>OpenAI-compatible</em></div>
          <div className="byok-grid">
            <label className="field"><span className="field-label">Base URL</span><input className="input" value={asr.baseUrl} onChange={(e) => setAsr({ ...asr, baseUrl: e.target.value })} placeholder="https://api.example.com/v1" /></label>
            <label className="field"><span className="field-label">Model</span><input className="input" value={asr.model} onChange={(e) => setAsr({ ...asr, model: e.target.value })} placeholder="whisper-1" /></label>
            <label className="field byok-key"><span className="field-label">API Key</span><input className="input" type="password" value={asr.apiKey} onChange={(e) => setAsr({ ...asr, apiKey: e.target.value })} placeholder={keyPlaceholder(user.byok?.asr)} autoComplete="new-password" /></label>
          </div>
          {user.byok?.asr?.hasKey && <button className="text-btn" onClick={() => clear('asr')}>清除已保存的 ASR Key</button>}
        </div>

        {message && <div className="byok-message">{message}</div>}
        <div className="byok-foot">
          <button className="btn ghost small" onClick={onLogout}><LogOut size={14} /> 退出登录</button>
          <div className="byok-actions">
            <button className="btn ghost" onClick={onClose}>取消</button>
            <button className="btn primary" disabled={busy} onClick={save}><Save size={14} /> {busy ? '保存中…' : '保存配置'}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

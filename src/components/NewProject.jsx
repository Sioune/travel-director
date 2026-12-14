import React, { useMemo, useRef, useState } from 'react';
import { Camera, ImagePlus, MapPin, Sparkles, X } from 'lucide-react';
import { Modal, ModalHead } from './Modal';
import { api } from '../lib/api';
import { STYLE_META } from '../lib/constants';

const EN = {
  京都: 'KYOTO', 大阪: 'OSAKA', 东京: 'TOKYO', 奈良: 'NARA', 北海道: 'HOKKAIDO',
  大理: 'DALI', 丽江: 'LIJIANG', 香格里拉: 'SHANGRI-LA', 冰岛: 'ICELAND',
  巴黎: 'PARIS', 里斯本: 'LISBON', 清迈: 'CHIANG MAI', 曼谷: 'BANGKOK',
};

function isoOffset(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export default function NewProjectModal({ open, onClose, onCreated, initialStyle, notify }) {
  const [title, setTitle] = useState('');
  const [destination, setDestination] = useState('');
  const [startDate, setStartDate] = useState(isoOffset(14));
  const [endDate, setEndDate] = useState(isoOffset(18));
  const [coverData, setCoverData] = useState(null);
  const [coverPreview, setCoverPreview] = useState(null);
  const [styleId, setStyleId] = useState(initialStyle || 'cinematic');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef(null);

  React.useEffect(() => {
    if (open) {
      setTitle('');
      setDestination('');
      setStartDate(isoOffset(14));
      setEndDate(isoOffset(18));
      setCoverData(null);
      setCoverPreview(null);
      setStyleId(initialStyle || 'cinematic');
      setError('');
    }
  }, [open, initialStyle]);

  const pickCover = (file) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) { setError('封面需要是图片文件'); return; }
    if (file.size > 8 * 1024 * 1024) { setError('封面图片请小于 8MB'); return; }
    const reader = new FileReader();
    reader.onload = () => { setCoverData(reader.result); setCoverPreview(reader.result); };
    reader.readAsDataURL(file);
  };

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (!title.trim()) { setError('给这趟旅行起个名字吧'); return; }
    if (!startDate || !endDate) { setError('请选择出发与返程日期'); return; }
    if (new Date(endDate) < new Date(startDate)) { setError('返程日期不能早于出发日期'); return; }
    setBusy(true);
    try {
      const res = await api('/api/projects', {
        method: 'POST',
        body: {
          title: title.trim(), destination: destination.trim() || '未填写',
          destinationEn: EN[destination.trim()] || destination.trim().toUpperCase(),
          countryEn: ['京都', '大阪', '东京', '奈良', '北海道'].includes(destination.trim()) ? 'JAPAN' : 'CHINA',
          startDate, endDate, coverData, styleId,
        },
      });
      notify?.('旅行项目已创建', 'success');
      onCreated?.(res.project);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} width={640} className="new-project-modal">
      <ModalHead title="新建旅行" sub="一趟旅行，一部片子。先给这段旅程一个名字。" onClose={onClose} icon={<Sparkles size={17} />} />
      <form onSubmit={submit}>
        <div className="modal-body">
          <div className="cover-picker" onClick={() => fileRef.current?.click()}>
            {coverPreview ? (
              <>
                <img src={coverPreview} alt="封面预览" />
                <div className="cover-picker-overlay"><span>更换封面</span></div>
              </>
            ) : (
              <div className="cover-empty">
                <ImagePlus size={26} />
                <span>添加一张封面</span>
                <small>可选 · 建议横图</small>
              </div>
            )}
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => pickCover(e.target.files?.[0])} />
          </div>
          <div className="form-grid two">
            <label className="field">
              <span className="field-label">旅行名称 <em>*</em></span>
              <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="例如：京都五日" maxLength={40} autoFocus />
            </label>
            <label className="field">
              <span className="field-label">目的地</span>
              <div className="input-icon">
                <MapPin size={15} />
                <input className="input" value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="京都" maxLength={30} />
              </div>
            </label>
          </div>
          <div className="form-grid two">
            <label className="field">
              <span className="field-label">出发日期 <em>*</em></span>
              <input className="input" type="date" value={startDate} onChange={(e) => {
                setStartDate(e.target.value);
                if (e.target.value > endDate) setEndDate(e.target.value);
              }} />
            </label>
            <label className="field">
              <span className="field-label">返程日期 <em>*</em></span>
              <input className="input" type="date" value={endDate} min={startDate} onChange={(e) => setEndDate(e.target.value)} />
            </label>
          </div>
          <div className="field">
            <span className="field-label">默认风格</span>
            <div className="style-pills">
              {Object.values(STYLE_META).map((s) => (
                <button type="button" key={s.id} className={`style-pill ${styleId === s.id ? 'active' : ''}`} onClick={() => setStyleId(s.id)}>
                  <i style={{ background: s.accent }} />{s.name}
                </button>
              ))}
            </div>
          </div>
          {error && <div className="form-error">{error}</div>}
        </div>
        <div className="modal-foot">
          <span className="foot-hint"><Camera size={14} /> 素材可以稍后导入，单项目支持 10GB 量级</span>
          <div className="foot-actions">
            <button type="button" className="btn ghost" onClick={onClose}>取消</button>
            <button type="submit" className="btn primary" disabled={busy}>{busy ? '创建中…' : '创建并进入工作台'}</button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

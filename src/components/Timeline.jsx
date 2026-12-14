import React, { useEffect, useMemo, useRef } from 'react';
import { Clock3, Film, Layers, MessageSquareText, MoveHorizontal, Play, Repeat } from 'lucide-react';
import { fmtDuration } from '../lib/format';
import { TRANSITION_NAMES } from '../lib/constants';

const PX = 16;

export default function Timeline({ plan, time, selectedClipId, onSelect, onSeek, onReorder, loopClipId, onToggleLoop, project }) {
  const trackRef = useRef(null);
  const scrollRef = useRef(null);
  const width = Math.max(640, plan.totalDuration * PX);

  const scenes = useMemo(() => {
    const groups = [];
    for (const c of plan.clips) {
      const scene = project.scenes.find((s) => s.id === c.sceneId);
      const key = c.sceneId || 'none';
      let g = groups[groups.length - 1];
      if (!g || g.key !== key) { g = { key, name: scene?.name || c.label?.location || '未分组', start: c.start, end: c.end, count: 0 }; groups.push(g); }
      g.end = c.end;
      g.count++;
    }
    return groups;
  }, [plan, project.scenes]);

  useEffect(() => {
    const el = scrollRef.current?.querySelector(`[data-clip="${selectedClipId}"]`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
  }, [selectedClipId]);

  const seekFromEvent = (e) => {
    const track = trackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    onSeek(x / PX);
  };

  return (
    <section className="timeline">
      <div className="timeline-head">
        <div className="timeline-title">
          <span>分段时间线</span>
          <em>{plan.clips.length} 个片段 · {fmtDuration(plan.totalDuration)}</em>
        </div>
        <div className="timeline-tools">
          {loopClipId && <span className="loop-indicator"><Repeat size={11} /> 循环本段</span>}
          <span className="timeline-hint"><MoveHorizontal size={12} /> 拖动片段调整顺序 · 点击定位预览</span>
        </div>
      </div>
      <div className="timeline-scroll" ref={scrollRef}>
        <div className="timeline-inner" style={{ width }}>
          <div className="scene-ribbon" style={{ width }}>
            {scenes.map((s) => (
              <div key={`${s.key}-${s.name}`} className="scene-seg" style={{ width: (s.end - s.start) * PX }} title={`${s.name} · ${s.count} 个片段`}>
                <span>{s.name}</span>
              </div>
            ))}
          </div>
          <div className="ruler" style={{ width }} onClick={(e) => seekFromEvent(e)}>
            {Array.from({ length: Math.floor(plan.totalDuration / 5) + 1 }, (_, i) => (
              <div key={i} className="ruler-tick" style={{ left: i * 5 * PX }}>
                <i /><span>{fmtDuration(i * 5)}</span>
              </div>
            ))}
          </div>
          <div className="timeline-track" ref={trackRef} style={{ width }} onClick={(e) => { if (e.target === e.currentTarget) seekFromEvent(e); }}>
            {plan.clips.map((c, i) => {
              const m = project.media.find((x) => x.id === c.mediaId);
              const selected = c.id === selectedClipId;
              return (
                <div
                  key={c.id}
                  data-clip={c.id}
                  className={`tl-clip ${selected ? 'selected' : ''} ${loopClipId === c.id ? 'looped' : ''} role-${c.role || 'explore'}`}
                  style={{ width: Math.max(34, c.duration * PX) }}
                  draggable
                  onDragStart={(e) => { e.dataTransfer.setData('text/plain', String(i)); e.dataTransfer.effectAllowed = 'move'; }}
                  onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }}
                  onDrop={(e) => { e.preventDefault(); const from = Number(e.dataTransfer.getData('text/plain')); if (Number.isInteger(from)) onReorder(from, i); }}
                  onClick={(e) => { e.stopPropagation(); onSelect(c); onSeek(c.start + 0.04); }}
                  title={`${m?.location || ''} · ${c.duration.toFixed(1)}s`}
                >
                  <img src={m?.thumb} alt="" draggable={false} loading="lazy" />
                  <span className="tl-num">{String(i + 1).padStart(2, '0')}</span>
                  <span className="tl-dur">{c.duration.toFixed(1)}s</span>
                  {c.caption?.enabled && <span className="tl-cap"><MessageSquareText size={9} /></span>}
                  {m?.type === 'video' && <span className="tl-vid"><Film size={9} /></span>}
                  {i > 0 && <span className="tl-trans" title={TRANSITION_NAMES[c.transition?.type] || '转场'} />}
                </div>
              );
            })}
            <div className="tl-playhead" style={{ left: Math.min(width - 1, time * PX) }}>
              <span />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

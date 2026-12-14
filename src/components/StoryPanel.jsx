import React, { useState } from 'react';

const ROLE_NAME = { opening: '开场', explore: '展开', detail: '细节', highlight: '高光', closing: '收束' };

export default function StoryPanel({ project, plan, onSeek, onReview }) {
  const story = plan.storyline;
  const reviews = plan.reviews || [];
  const reviewAvg = reviews.length ? reviews.reduce((a, r) => a + (Number(r.score) || 0), 0) / reviews.length : 0;
  const [score, setScore] = useState(0);
  const [note, setNote] = useState('');
  if (!story) {
    return (
      <div className="story-empty">
        <b>还没有故事线</b>
        <span>用新版「生成方案」重新生成后，会在这里给出章节、节奏与选镜理由。</span>
      </div>
    );
  }
  const thumbFor = (clipIds) => {
    const c = plan.clips.find((x) => clipIds?.includes(x.id));
    return project.media.find((m) => m.id === c?.mediaId)?.thumb || project.cover;
  };
  return (
    <div className="story-panel">
      <div className="story-logline">
        <div className="ins-kicker">STORYLINE · 叙事线</div>
        <p>{story.logline}</p>
        <div className="story-arc">
          {(story.arc || []).map((a, i) => (
            <span key={a}>{a}{i < story.arc.length - 1 ? <i>→</i> : null}</span>
          ))}
        </div>
        {plan.director && (
          <div className="story-director">
            <b>{plan.director.genreName} · {plan.director.audienceName}</b>
            <span>{plan.director.concept}</span>
          </div>
        )}
        {(plan.openingDesign || plan.endingDesign) && (
          <div className="story-designs">
            {plan.openingDesign && <span><b>开场</b>{plan.openingDesign.label}</span>}
            {plan.endingDesign && <span><b>结尾</b>{plan.endingDesign.label}</span>}
          </div>
        )}
      </div>

      {plan.quality && (
        <div className="story-quality">
          <span className={`story-quality-score grade-${plan.quality.grade}`}>{plan.quality.score}</span>
          <span className="story-quality-main">
            <b>结构评分 · {plan.quality.grade}</b>
            <em>{plan.quality.issues?.length ? plan.quality.issues[0] : '开场/章节/节奏/多样性无结构性问题'}</em>
          </span>
          <span className="story-quality-meta">卡点 {plan.quality.metrics?.beatAligned ?? '—'}%</span>
        </div>
      )}

      <div className="story-review">
        <div className="story-review-head">
          <span>人工审美评分</span>
          <em>{reviews.length ? `${reviewAvg.toFixed(1)} / 5 · ${reviews.length} 次` : '还没有人工评分'}</em>
        </div>
        <div className="story-stars">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} className={n <= score ? 'on' : ''} onClick={() => setScore(n)} aria-label={`${n} 分`}>★</button>
          ))}
        </div>
        <input className="input story-review-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="可选：一句话判断（故事/节奏/调色）" />
        <button className="btn ghost small" disabled={!score} onClick={() => { onReview?.({ score, note: note.trim(), at: new Date().toISOString() }); setScore(0); setNote(''); }}>保存评分</button>
      </div>

      <div className="story-rhythm">
        <div><b>{story.rhythm?.bpm || '—'}</b><span>BPM</span></div>
        <div><b>{story.rhythm?.averageShot || '—'}<small>s</small></b><span>平均镜头</span></div>
        <div><b>{story.rhythm?.cutsPerMinute || '—'}</b><span>次/分钟</span></div>
        <div><b>{story.rhythm?.beatSync ? '卡点' : '自由'}</b><span>音乐同步</span></div>
      </div>

      {story.emotionCurve?.length > 0 && (
        <div className="story-emotion">
          <div className="story-section-head">情绪曲线 <em>宁静 → 高光 → 告别</em></div>
          <div className="emotion-bars">
            {story.emotionCurve.map((e, i) => (
              <i
                key={e.clipId}
                className={`emotion-bar e-${e.id}`}
                style={{ height: `${Math.max(8, e.intensity * 0.42)}px` }}
                title={`${e.label} · ${e.intensity}`}
              />
            ))}
          </div>
          <div className="emotion-legend">
            <span>开场</span><span>高光</span><span>收束</span>
          </div>
        </div>
      )}

      <div className="story-section-head">章节 <em>{story.chapters?.length || 0}</em></div>
      <div className="story-chapters">
        {(story.chapters || []).map((ch, i) => (
          <button key={ch.id} className="story-chapter" onClick={() => onSeek?.(ch.start)}>
            <span className="story-chapter-index">{String(i + 1).padStart(2, '0')}</span>
            <img src={thumbFor(ch.clipIds)} alt="" />
            <span className="story-chapter-main">
              <b>{ch.title}</b>
              <span>{ch.summary}</span>
            </span>
            <span className={`story-role role-${ch.role}`}>{ROLE_NAME[ch.role] || '展开'}</span>
          </button>
        ))}
      </div>

      <div className="story-section-head">高光 <em>{story.highlights?.length || 0}</em></div>
      <div className="story-highlights">
        {(story.highlights || []).map((h) => {
          const clip = plan.clips.find((c) => c.id === h.clipId);
          const media = project.media.find((m) => m.id === h.mediaId);
          return (
            <button key={h.clipId} className="story-highlight" onClick={() => onSeek?.(clip?.start || 0)}>
              <img src={media?.thumb || project.cover} alt="" />
              <span><b>{h.reason}</b><em>{media?.location} · {h.tag}</em></span>
            </button>
          );
        })}
      </div>

      <div className="story-analysis">
        使用 {story.analysis?.mediaUsed || 0} 份素材 / {story.analysis?.scenesUsed || 0} 个场景 · 识别 {story.analysis?.facesUsed || 0} 张人脸
      </div>
    </div>
  );
}

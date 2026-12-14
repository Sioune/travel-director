import React from 'react';

const STAGE_TONE = { '03': 'warm', '04': 'cool', '05': 'warm', '06': 'cool' };

export default function ReviewPanel({ plan, onGoStage }) {
  const review = plan.review;
  if (!review) {
    return (
      <div className="story-empty">
        <b>还没有审片报告</b>
        <span>保存一次方案或重新生成后，会按 100 分制检查开场、故事、情感、节奏、转场、音乐与结尾。</span>
      </div>
    );
  }
  return (
    <div className="review-panel">
      <div className="review-hero">
        <div className={`review-total grade-${review.grade}`}>
          <b>{review.total}</b><span>/ 100</span>
        </div>
        <div className="review-hero-main">
          <div className="ins-kicker">INDEPENDENT REVIEW · 独立审片</div>
          <h3>{review.verdict}</h3>
          <p>90+ 优先交付 · 80–89 薄弱项优化 · 70–79 重排关键段落 · &lt;70 重新策划</p>
        </div>
      </div>

      <div className="review-items">
        {review.items.map((item) => (
          <div key={item.key} className="review-item">
            <div className="review-item-head">
              <b>{item.label}</b>
              <span>{Number(item.score).toFixed(1)} / {item.max}</span>
            </div>
            <div className="review-bar"><i style={{ width: `${Math.min(100, item.score / item.max * 100)}%` }} /></div>
            <em>{item.note}</em>
          </div>
        ))}
      </div>

      <div className="story-section-head">返工清单 <em>{review.issues.length}</em></div>
      <div className="review-issues">
        {review.issues.length ? review.issues.map((x, i) => (
          <div key={i} className={`review-issue ${STAGE_TONE[x.stage.slice(0, 2)] || ''}`}>
            <span>{x.stage}</span>
            <b>{x.problem}</b>
            <em>{x.action}</em>
            {onGoStage && <button className="review-go" onClick={() => onGoStage(x.stage)}>去处理</button>}
          </div>
        )) : <div className="review-clear">没有需要返工的硬性问题，可以进入成片验收。</div>}
      </div>
      <div className="review-foot">审片分数用于内部筛选，不替代真实观众反馈；技术错误由 QC 单独拦截。</div>
    </div>
  );
}

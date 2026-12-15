/**
 * Optional story-polishing adapter for an OpenAI-compatible chat endpoint.
 *
 * The deterministic planner always produces a complete, valid plan first.
 * When STORY_LLM_BASE_URL / STORY_LLM_API_KEY / STORY_LLM_MODEL are set, this
 * adapter can rewrite chapter titles, summaries, logline and highlight
 * rationales using the structured evidence. It never changes clip selection or
 * timing, and any failure returns the original plan unchanged.
 */
export async function enrichStoryWithLLM(project, plan, config = {}) {
  const base = (config.baseUrl || process.env.STORY_LLM_BASE_URL || process.env.OPENAI_BASE_URL || '').replace(/\/+$/, '');
  const key = config.apiKey || process.env.STORY_LLM_API_KEY || process.env.OPENAI_API_KEY || '';
  const model = config.model || process.env.STORY_LLM_MODEL || process.env.OPENAI_MODEL || '';
  if (!base || !key || !model || !plan?.storyline) return plan;

  const evidence = {
    title: project.title,
    destination: project.destination,
    startDate: project.startDate,
    endDate: project.endDate,
    duration: plan.totalDuration,
    bpm: plan.bpm,
    chapters: plan.storyline.chapters.map((c, i) => ({
      index: i,
      date: c.day,
      title: c.title,
      clips: c.clipIds.length,
      scenes: [...new Set(c.clipIds.map((id) => {
        const clip = plan.clips.find((x) => x.id === id);
        const media = project.media.find((m) => m.id === clip?.mediaId);
        return media?.location;
      }).filter(Boolean))],
      speech: [...new Set(c.clipIds.map((id) => {
        const clip = plan.clips.find((x) => x.id === id);
        return project.media.find((m) => m.id === clip?.mediaId)?.transcript?.text;
      }).filter(Boolean))].slice(0, 3),
    })),
    highlights: plan.storyline.highlights.map((h) => {
      const media = project.media.find((m) => m.id === h.mediaId);
      return { tag: h.tag, location: media?.location, reason: h.reason };
    }),
  };

  const system = `你是旅行 Vlog 的剪辑导演。根据结构化素材证据，为方案写一段克制、具体、不煽情的中文叙事。只输出 JSON，不要 Markdown。字段：logline（不超过45字）、chapters（数组，每项 {title, summary}，与输入章节一一对应）、highlights（数组，每项 reason，与输入高光一一对应）、endLine（不超过18字）。不要编造输入中没有的地点、人物或事件。`;
  const user = JSON.stringify(evidence);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        temperature: 0.5,
        response_format: { type: 'json_object' },
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      }),
      signal: controller.signal,
    });
    if (!res.ok) return plan;
    const data = await res.json();
    const text = data?.choices?.[0]?.message?.content || '';
    const parsed = JSON.parse(String(text).replace(/^```(?:json)?/i, '').replace(/```$/, '').trim());
    if (parsed.logline) plan.storyline.logline = String(parsed.logline).slice(0, 80);
    if (parsed.endLine) plan.endLine = String(parsed.endLine).slice(0, 30);
    if (Array.isArray(parsed.chapters)) {
      plan.storyline.chapters.forEach((c, i) => {
        const next = parsed.chapters[i];
        if (!next) return;
        if (next.title) c.title = String(next.title).slice(0, 40);
        if (next.summary) c.summary = String(next.summary).slice(0, 80);
      });
    }
    if (Array.isArray(parsed.highlights)) {
      plan.storyline.highlights.forEach((h, i) => {
        if (parsed.highlights[i]?.reason) h.reason = String(parsed.highlights[i].reason).slice(0, 60);
      });
    }
    plan.storyline.llm = { enhanced: true, model, at: new Date().toISOString() };
    return plan;
  } catch {
    return plan;
  } finally {
    clearTimeout(timer);
  }
}

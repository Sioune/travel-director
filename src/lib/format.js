export function fmtDuration(sec = 0) {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function fmtLongDate(date) {
  if (!date) return '';
  const d = new Date(`${date}T00:00:00`);
  const w = ['日', '一', '二', '三', '四', '五', '六'][d.getDay()];
  return `${d.getFullYear()} . ${String(d.getMonth() + 1).padStart(2, '0')} . ${String(d.getDate()).padStart(2, '0')}  周${w}`;
}

export function fmtShortDate(date) {
  if (!date) return '';
  const d = new Date(`${date}T00:00:00`);
  return `${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
}

export function dateRange(start, end) {
  if (!start) return '';
  const a = new Date(`${start}T00:00:00`);
  const b = new Date(`${end || start}T00:00:00`);
  const sameYear = a.getFullYear() === b.getFullYear();
  const f = (d, withYear) => `${withYear ? d.getFullYear() + '.' : ''}${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
  return `${f(a, true)} — ${f(b, !sameYear)}`;
}

export function tripDays(start, end) {
  if (!start || !end) return 0;
  return Math.max(1, Math.round((new Date(`${end}T00:00:00`) - new Date(`${start}T00:00:00`)) / 86400000) + 1);
}

export function fmtBytes(bytes = 0) {
  if (!bytes) return '0 MB';
  if (bytes > 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  return `${Math.max(1, Math.round(bytes / 1024 ** 2))} MB`;
}

export function fmtClock(iso) {
  if (!iso) return '时间不明';
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function fmtDay(iso) {
  if (!iso) return '时间不明';
  const d = new Date(iso);
  return `${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
}

export function dayKey(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function weekday(date) {
  if (!date) return '';
  const value = String(date);
  const d = value.length <= 10 ? new Date(`${value}T00:00:00`) : new Date(value);
  return `周${['日', '一', '二', '三', '四', '五', '六'][d.getDay()]}`;
}

export function statusMeta(status) {
  return {
    empty: { label: '未导入素材', tone: 'muted' },
    ready: { label: '待生成方案', tone: 'amber' },
    planned: { label: '已生成方案', tone: 'blue' },
    rendering: { label: '渲染中', tone: 'violet' },
    rendered: { label: '已成片', tone: 'green' },
  }[status] || { label: status, tone: 'muted' };
}

export function timeOfDay(iso) {
  if (!iso) return '时间不明';
  const h = new Date(iso).getHours();
  if (h < 5) return '凌晨';
  if (h < 8) return '清晨';
  if (h < 11) return '上午';
  if (h < 13) return '午间';
  if (h < 17) return '午后';
  if (h < 19) return '傍晚';
  return '夜间';
}

export function clipTone(plan) {
  return plan?.tone === 'humorous' ? '轻松幽默' : plan?.tone === 'documentary' ? '纪实简洁' : '抒情文艺';
}

export function relativeTime(iso) {
  if (!iso) return '';
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return '刚刚';
  if (diff < 3600) return `${Math.floor(diff / 60)} 分钟前`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} 小时前`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)} 天前`;
  return new Date(iso).toLocaleDateString('zh-CN');
}

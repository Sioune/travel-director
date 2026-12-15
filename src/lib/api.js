export async function api(path, options = {}) {
  const { method = 'GET', body, headers = {}, ...rest } = options;
  const res = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers: body instanceof Blob ? headers : { 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : body instanceof Blob ? body : JSON.stringify(body),
    ...rest,
  });
  let data = null;
  try { data = await res.json(); } catch { data = null; }
  if (!res.ok) {
    if (res.status === 401) {
      try { window.dispatchEvent(new Event('td:unauthorized')); } catch {}
    }
    const err = new Error(data?.error || `请求失败 (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export function projectUrl(id) { return `/project/${id}`; }

export function copyText(text) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text);
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  document.execCommand('copy');
  document.body.removeChild(ta);
  return Promise.resolve();
}

export function absoluteUrl(path) {
  if (!path) return '';
  if (/^https?:\/\//.test(path)) return path;
  return `${window.location.origin}${path}`;
}

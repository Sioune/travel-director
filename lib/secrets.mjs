import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.join(HERE, '..', 'data');
const KEY_FILE = path.join(DATA, '.secret.key');

function loadKey() {
  if (process.env.TD_SECRET_KEY) {
    const raw = process.env.TD_SECRET_KEY.trim();
    try {
      const buf = /^[0-9a-f]{64}$/i.test(raw) ? Buffer.from(raw, 'hex') : Buffer.from(raw, 'base64');
      if (buf.length === 32) return buf;
    } catch {}
  }
  try {
    const buf = Buffer.from(fs.readFileSync(KEY_FILE, 'utf8').trim(), 'base64');
    if (buf.length === 32) return buf;
  } catch {}
  fs.mkdirSync(DATA, { recursive: true });
  const buf = crypto.randomBytes(32);
  fs.writeFileSync(KEY_FILE, buf.toString('base64'), { mode: 0o600 });
  return buf;
}

let cachedKey = null;
function key() { if (!cachedKey) cachedKey = loadKey(); return cachedKey; }

export function encryptSecret(plain) {
  if (!plain) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${tag.toString('base64')}:${enc.toString('base64')}`;
}

export function decryptSecret(value) {
  if (!value) return '';
  try {
    const [v, iv, tag, enc] = String(value).split(':');
    if (v !== 'v1') return '';
    const decipher = crypto.createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64'));
    decipher.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(enc, 'base64')), decipher.final()]).toString('utf8');
  } catch { return ''; }
}

export function keyHint(plain) {
  const s = String(plain || '');
  if (!s) return '';
  if (s.length <= 8) return '••••' + s.slice(-2);
  return s.slice(0, 4) + '…' + s.slice(-4);
}

import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CACHE_FILE = path.join(HERE, '..', 'data', 'geocode-cache.json');
let cache = {};
try { cache = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8')); } catch {}

function save() {
  try { fs.writeFileSync(CACHE_FILE, JSON.stringify(cache, null, 1)); } catch {}
}

export function reverseGeocode(lat, lng, timeoutMs = 9000) {
  const key = `${Number(lat).toFixed(4)},${Number(lng).toFixed(4)}`;
  if (cache[key]) return Promise.resolve(cache[key]);
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=16&addressdetails=1&accept-language=zh-CN`;
  return new Promise((resolve) => {
    const req = https.get(url, { headers: { 'User-Agent': 'TravelDirector/1.0 (local prototype)' } }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (d) => body += d);
      res.on('end', () => {
        try {
          const j = JSON.parse(body);
          const a = j.address || {};
          const city = a.city || a.town || a.village || a.county || '';
          const district = a.suburb || a.city_district || a.neighbourhood || '';
          const label = [city, district].filter(Boolean).join(' · ') || a.state || j.display_name?.split(',')[0] || '';
          const result = {
            label: label || '未识别地点',
            city, district,
            displayName: j.display_name || '',
            country: a.country || '',
            source: 'nominatim',
          };
          if (result.label && result.label !== '未识别地点') { cache[key] = result; save(); }
          resolve(result);
        } catch {
          resolve({ label: '未识别地点', source: 'nominatim-error' });
        }
      });
    });
    req.setTimeout(timeoutMs, () => { req.destroy(); resolve({ label: '未识别地点', source: 'timeout' }); });
    req.on('error', () => resolve({ label: '未识别地点', source: 'error' }));
  });
}

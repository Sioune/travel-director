import json, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from analyze_media import analyze_photo, analyze_video, ascii_path

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
db = json.load(open(os.path.join(ROOT, 'data', 'db.json'), encoding='utf-8'))
out = {}
for project in db['projects']:
    for m in project['media']:
        slug = m['id']
        rel = m['file'].lstrip('/')
        path = os.path.join(ROOT, 'public', rel)
        if not os.path.exists(path):
            print('missing', slug, path)
            continue
        t0 = time.time()
        try:
            data = analyze_video(path) if m['type'] == 'video' else analyze_photo(path)
            out[slug] = data
            print(slug, m['type'], 'tags', data.get('tags'), 'shots', len(data.get('shots', [])), f'{time.time()-t0:.1f}s')
        except Exception as e:
            print('FAIL', slug, e)
            out[slug] = {'error': str(e)}
json.dump(out, open(os.path.join(ROOT, 'data', 'analysis-demo.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('wrote', len(out))

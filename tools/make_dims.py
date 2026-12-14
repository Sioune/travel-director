import json, os
from PIL import Image
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = {}
for group in ('kyoto', 'dali', 'hokkaido'):
    folder = os.path.join(ROOT, 'public', 'media', group)
    for f in sorted(os.listdir(folder)):
        if f.endswith('.jpg') and not f.endswith(('_p.jpg', '_t.jpg')):
            slug = f[:-4]
            im = Image.open(os.path.join(folder, f))
            OUT[slug] = {'width': im.width, 'height': im.height,
                         'bytes': os.path.getsize(os.path.join(folder, f))}
for group in ('kyoto', 'dali'):
    folder = os.path.join(ROOT, 'public', 'media', group)
    for f in sorted(os.listdir(folder)):
        if f.endswith('.mp4'):
            slug = f[:-4]
            OUT[slug] = {'bytes': os.path.getsize(os.path.join(folder, f))}
json.dump(OUT, open(os.path.join(ROOT, 'lib', 'media_dims.json'), 'w'), indent=1)
print(len(OUT))

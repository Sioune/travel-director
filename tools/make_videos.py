import os, subprocess

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MEDIA = os.path.join(ROOT, 'public', 'media')
FF = 'ffmpeg'

# name, source, w, h, duration, motion, zoom
CLIPS = [
    ('kv1', 'kyoto/k23.jpg', 1920, 1080, 8.0, 'pan-right', 1.08),
    ('kv2', 'kyoto/k06.jpg', 1920, 1080, 9.0, 'zoom-in', 1.12),
    ('kv3', 'kyoto/k32.jpg', 1080, 1920, 8.0, 'pan-up', 1.10),
    ('kv4', 'kyoto/k24.jpg', 1920, 1080, 7.0, 'zoom-out', 1.14),
    ('kv5', 'kyoto/k16.jpg', 1080, 1920, 8.0, 'zoom-in', 1.10),
    ('dv1', 'dali/d01.jpg', 1920, 1080, 8.0, 'pan-left', 1.08),
]

for name, rel, w, h, dur, motion, z in CLIPS:
    src = os.path.join(MEDIA, rel)
    dest = os.path.join(os.path.dirname(src), name + '.mp4')
    d = int(dur * 30)
    if motion == 'zoom-in':
        zp = f"z='min(1+{(z-1)/d:.6f}*on,{z})':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'"
    elif motion == 'zoom-out':
        zp = f"z='max({z}-{(z-1)/d:.6f}*on,1.0)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'"
    elif motion == 'pan-right':
        zp = f"z='{z}':x='(iw-iw/zoom)*on/{d}':y='ih/2-(ih/zoom/2)'"
    elif motion == 'pan-left':
        zp = f"z='{z}':x='(iw-iw/zoom)*(1-on/{d})':y='ih/2-(ih/zoom/2)'"
    elif motion == 'pan-up':
        zp = f"z='{z}':x='iw/2-(iw/zoom/2)':y='(ih-ih/zoom)*(1-on/{d})'"
    vf = (f"scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h},"
          f"zoompan={zp}:d={d}:s={w}x{h}:fps=30,setsar=1,format=yuv420p")
    cmd = [FF, '-y', '-i', src, '-vf', vf, '-frames:v', str(d), '-r', '30',
           '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-movflags', '+faststart', dest]
    print(name, 'rendering...')
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        print(r.stderr[-1500:])
        continue
    # posters
    for suffix, width in (('_p', 1400), ('_t', 520)):
        subprocess.run([FF, '-y', '-ss', '1.0', '-i', dest, '-frames:v', '1',
                        '-vf', f'scale={width}:-1', '-q:v', '3',
                        os.path.join(os.path.dirname(src), name + suffix + '.jpg')],
                       capture_output=True)
    print('OK', name, os.path.getsize(dest))

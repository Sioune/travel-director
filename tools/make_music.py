import json, os, subprocess
import numpy as np
from scipy.signal import fftconvolve

SR = 44100
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'public', 'media', 'music')
os.makedirs(OUT, exist_ok=True)

def midi(n):
    return 440.0 * 2 ** ((n - 69) / 12)

def env_ad(n, attack, decay, sr=SR):
    a = max(1, int(attack * sr))
    d = max(1, n - a)
    e = np.ones(n)
    e[:a] = np.linspace(0, 1, a) ** 0.6
    e[a:] = np.exp(-np.linspace(0, 1, d) * decay)
    return e

def piano(freq, dur, vel=1.0):
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    for h in range(1, 9):
        amp = vel / h ** 1.55
        det = 1 + (0.0004 * (h % 3 - 1))
        out += amp * np.sin(2 * np.pi * freq * h * det * t + h * 0.4) * np.exp(-t * (1.4 + h * 0.7))
    out *= np.minimum(1, t / 0.006)
    return out

def rhodes(freq, dur, vel=1.0):
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.sin(2 * np.pi * freq * t + 0.2 * np.sin(2 * np.pi * 5 * t))
    out += 0.22 * np.sin(2 * np.pi * freq * 4 * t) * np.exp(-t * 6)
    out += 0.08 * np.sin(2 * np.pi * freq * 2.01 * t)
    out *= np.exp(-t * 1.8) * np.minimum(1, t / 0.01)
    return out * vel

def pluck(freq, dur, vel=1.0):
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    for h in range(1, 7):
        out += (1 / h ** 1.2) * np.sin(2 * np.pi * freq * h * t) * np.exp(-t * (3 + h * 2))
    out *= np.minimum(1, t / 0.004)
    return out * vel

def pad(freq, dur, vel=1.0):
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    for h in range(1, 6):
        out += (1 / h ** 2.1) * np.sin(2 * np.pi * freq * h * t + h * 0.7)
        out += (0.7 / h ** 2.1) * np.sin(2 * np.pi * freq * h * 1.003 * t + 1.1)
    e = np.minimum(1, t / 0.9) * np.minimum(1, (dur - t) / 0.9)
    return out * e * vel * 0.5

def bass(freq, dur, vel=1.0):
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.sin(2 * np.pi * freq * t) + 0.25 * np.sin(2 * np.pi * freq * 2 * t)
    out *= np.exp(-t * 2.2) * np.minimum(1, t / 0.012)
    return out * vel

def shaker(dur=0.12, vel=0.4):
    n = int(dur * SR)
    x = np.random.RandomState(int(dur * 99999) % 9999).randn(n)
    x = np.diff(np.concatenate([[0], x]))
    return x * np.exp(-np.linspace(0, 1, n) * 18) * vel * 0.35

def kick(dur=0.35, vel=1.0):
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = 95 * np.exp(-t * 22) + 42
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 8) * vel * 0.9

def brush(dur=0.18, vel=0.5):
    n = int(dur * SR)
    x = np.random.RandomState(7).randn(n)
    x = np.diff(np.concatenate([[0], x]))
    return x * np.exp(-np.linspace(0, 1, n) * 14) * vel * 0.3

def reverb(x, decay=1.8, mix=0.28, seed=3):
    rng = np.random.RandomState(seed)
    n = int(decay * SR)
    t = np.arange(n) / SR
    ir = rng.randn(n) * np.exp(-t * (5.0 / decay))
    ir[:int(0.02 * SR)] *= np.linspace(0, 1, int(0.02 * SR))
    ir /= np.sqrt(np.sum(ir ** 2)) + 1e-9
    wet = fftconvolve(x, ir)[:len(x)]
    return x * (1 - mix) + wet * mix

def add(buf, sig, at, pan=0.0):
    i = int(at * SR)
    if i >= len(buf):
        return
    n = min(len(sig), len(buf) - i)
    l = np.sqrt(0.5 * (1 - pan))
    r = np.sqrt(0.5 * (1 + pan))
    buf[i:i+n, 0] += sig[:n] * l
    buf[i:i+n, 1] += sig[:n] * r

def normalize(x):
    x = x - np.mean(x, axis=0)
    x = np.tanh(x * 1.05) * 0.96
    peak = np.max(np.abs(x)) + 1e-9
    return x / peak * 0.92

def write(name, x):
    import wave
    data = (np.clip(x, -1, 1) * 32767).astype('<i2')
    path = os.path.join(OUT, name + '.wav')
    with wave.open(path, 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes(data.tobytes())
    mp3 = os.path.join(OUT, name + '.mp3')
    subprocess.run(['ffmpeg', '-y', '-i', path, '-codec:a', 'libmp3lame', '-b:a', '192k', mp3], capture_output=True)
    os.remove(path)
    return mp3

def make_track(spec):
    bpm = spec['bpm']
    beat = 60 / bpm
    bar = 4 * beat
    bars = spec['bars']
    total = bars * bar + 2.0
    buf = np.zeros((int(total * SR), 2))
    prog = spec['prog']
    rng = np.random.RandomState(spec['seed'])
    for b in range(bars):
        chord = prog[b % len(prog)]
        at = b * bar
        root = chord[0]
        # pad
        for note in chord:
            add(buf, pad(midi(note), bar * 1.05, 0.55), at, pan=0.15)
        # bass
        add(buf, bass(midi(root - 12), bar * 0.5, 0.8), at, pan=0)
        add(buf, bass(midi(root - 12), bar * 0.45, 0.5), at + bar * 0.5, pan=0)
        # arpeggio / comping
        if spec['feel'] == 'piano':
            for k, off in enumerate([0, 0.66, 1.33, 2.0, 2.66, 3.33]):
                n = chord[(k + 1) % len(chord)] + 12
                add(buf, piano(midi(n), beat * 1.4, 0.34), at + off * beat, pan=0.25)
        elif spec['feel'] == 'pluck':
            pattern = [0, 1, 2, 1, 3, 2, 1, 2]
            for k in range(8):
                n = chord[pattern[k] % len(chord)] + 12
                add(buf, pluck(midi(n), beat * 0.9, 0.46), at + k * beat / 2, pan=0.3 if k % 2 else -0.2)
        elif spec['feel'] == 'rhodes':
            for k, off in enumerate([0, 0.75, 1.5, 2.5]):
                n = chord[k % len(chord)] + 12
                add(buf, rhodes(midi(n), beat * 1.2, 0.3), at + off * beat, pan=-0.15)
        elif spec['feel'] == 'pulse':
            for k in range(4):
                n = chord[k % len(chord)] + 12
                add(buf, pluck(midi(n), beat * 1.2, 0.3), at + k * beat, pan=0.2)
        # melody on later bars
        if b >= spec.get('mel_start', 4) and b % 2 == 0:
            mot = spec['motif']
            pos = 0
            for deg, ln in mot:
                n = chord[0] + deg
                add(buf, spec['lead'](midi(n), beat * ln * 1.1, 0.5), at + pos * beat, pan=0.1)
                pos += ln
        # percussion
        if spec.get('perc') == 'soft':
            for k in range(8):
                if k % 2 == 1:
                    add(buf, shaker(0.1, 0.35 if k % 4 == 3 else 0.2), at + k * beat / 2, pan=0.4)
            add(buf, kick(0.3, 0.5), at, pan=0)
        elif spec.get('perc') == 'brush':
            for k in range(4):
                add(buf, brush(0.16, 0.4), at + k * beat, pan=0.2)
            add(buf, kick(0.28, 0.4), at, pan=0)
            add(buf, kick(0.28, 0.3), at + 2.5 * beat, pan=0)
    # global reverb / noise
    left = reverb(buf[:, 0], spec.get('rev', 1.8), 0.3, spec['seed'])
    right = reverb(buf[:, 1], spec.get('rev', 1.8) * 1.05, 0.3, spec['seed'] + 1)
    out = np.stack([left, right], axis=1)
    if spec.get('vinyl'):
        n = len(out)
        crackle = (rng.rand(n) < 0.0008) * rng.randn(n) * 0.15
        hiss = rng.randn(n) * 0.002
        out[:, 0] += crackle + hiss
        out[:, 1] += np.roll(crackle, 37) + hiss
    fade = int(2.0 * SR)
    out[-fade:] *= np.linspace(1, 0, fade)[:, None]
    out[:int(0.4 * SR)] *= np.linspace(0, 1, int(0.4 * SR))[:, None]
    return normalize(out)

TRACKS = [
    dict(name='kyoto-dusk', bpm=76, bars=32, seed=11, feel='piano', lead=piano,
         prog=[[62, 66, 69, 73], [59, 62, 66, 69], [55, 59, 62, 66], [57, 61, 64, 68]],
         motif=[(12, 1.0), (9, 0.5), (7, 1.5), (4, 1.0)],
         perc='soft', mel_start=8, rev=2.2),
    dict(name='arashiyama', bpm=96, bars=28, seed=21, feel='pluck', lead=pluck,
         prog=[[55, 59, 62, 66], [52, 55, 59, 62], [48, 52, 55, 59], [50, 54, 57, 62]],
         motif=[(12, 0.5), (14, 0.5), (16, 1.0), (14, 0.5), (12, 1.5)],
         perc='soft', mel_start=6, rev=1.5),
    dict(name='gion-night', bpm=70, bars=30, seed=31, feel='rhodes', lead=rhodes,
         prog=[[57, 60, 64, 67, 71], [53, 57, 60, 64, 67], [48, 52, 55, 59, 62], [55, 59, 62, 66, 69]],
         motif=[(12, 1.0), (10, 0.5), (7, 1.0), (5, 2.0)],
         perc='brush', mel_start=8, rev=1.7, vinyl=True),
    dict(name='north-snow', bpm=60, bars=24, seed=41, feel='pulse', lead=rhodes,
         prog=[[60, 64, 67, 74], [55, 59, 62, 67], [57, 60, 64, 67], [53, 57, 60, 65]],
         motif=[(12, 1.5), (16, 1.0), (14, 2.0), (11, 1.0)],
         perc=None, mel_start=6, rev=2.6),
]

meta = []
for spec in TRACKS:
    print('composing', spec['name'])
    x = make_track(spec)
    path = write(spec['name'], x)
    # waveform peaks
    mono = x.mean(axis=1)
    chunks = np.array_split(mono, 220)
    peaks = [float(np.max(np.abs(c))) for c in chunks]
    meta.append({'id': spec['name'], 'file': f'/media/music/{spec["name"]}.mp3',
                 'duration': round(len(x) / SR, 2), 'bpm': spec['bpm'], 'peaks': peaks})
    print('  ', os.path.getsize(path), 'bytes', round(len(x)/SR,1), 's')

json.dump(meta, open(os.path.join(OUT, 'music.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
print('done')

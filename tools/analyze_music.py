#!/usr/bin/env python3
"""BPM/beat analysis using librosa (preferred) with a graceful error response."""
import argparse
import json
import sys

import librosa
import numpy as np


def analyze(path):
    y, sr = librosa.load(path, sr=22050, mono=True)
    if len(y) < sr * 2:
        return {"bpm": 90.0, "beats": [], "confidence": 0, "engine": "librosa"}
    # Use a fixed hop for speed; librosa's beat tracker handles tempo octave ambiguity.
    onset_env = librosa.onset.onset_strength(y=y, sr=sr, hop_length=512, aggregate=np.median)
    tempo, beat_frames = librosa.beat.beat_track(
        onset_envelope=onset_env, sr=sr, hop_length=512,
        start_bpm=110, tightness=100, trim=False,
    )
    bpm = float(np.atleast_1d(tempo)[0])
    while bpm < 65:
        bpm *= 2
    while bpm > 180:
        bpm /= 2
    # Re-track at the folded tempo for a clean grid.
    tempo2, beat_frames2 = librosa.beat.beat_track(
        onset_envelope=onset_env, sr=sr, hop_length=512,
        bpm=bpm, tightness=100, trim=False,
    )
    beats = librosa.frames_to_time(beat_frames2, sr=sr, hop_length=512)
    return {
        "bpm": round(float(np.atleast_1d(tempo2)[0] if np.size(tempo2) else bpm), 2),
        "beats": [round(float(x), 3) for x in beats[:500]],
        "confidence": round(float(np.mean(onset_env[beat_frames2]) if len(beat_frames2) else 0), 4),
        "duration": round(float(len(y) / sr), 2),
        "engine": "librosa",
    }


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--file", required=True)
    args = ap.parse_args()
    try:
        print(json.dumps(analyze(args.file), ensure_ascii=False))
    except Exception as e:
        print(json.dumps({"error": str(e)}, ensure_ascii=False))
        sys.exit(1)

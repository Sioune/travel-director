#!/usr/bin/env python3
"""Local media understanding for Travel Director.

Reads a photo or video, detects shots/faces, computes technical quality and
zero-shot travel-content tags with a quantized CLIP ONNX model. Outputs JSON on
stdout. Falls back gracefully if the model is not installed.
"""
import argparse
import json
import math
import os
import sys

import cv2
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASCII_ROOT = "C:\\td-travel"

def ascii_path(path):
    """OpenCV's Windows build has trouble with non-ASCII paths."""
    try:
        if os.path.exists(ASCII_ROOT) and os.path.abspath(path).startswith(ROOT):
            return os.path.join(ASCII_ROOT, os.path.relpath(os.path.abspath(path), ROOT))
    except Exception:
        pass
    return path

MODEL_DIR = ascii_path(os.path.join(ROOT, "data", "models", "clip"))
MEAN = np.array([0.48145466, 0.4578275, 0.40821073], dtype=np.float32)
STD = np.array([0.26862954, 0.26130258, 0.27577711], dtype=np.float32)

TAG_PROMPTS = {
    "风景": ["a scenic landscape travel photo", "a wide view of mountains, rivers or sky", "beautiful nature scenery"],
    "人物": ["a photo of a person", "people in the frame", "a portrait of a traveler"],
    "餐食": ["food on a table", "a meal at a restaurant", "a close-up of food"],
    "街景": ["a street in a town", "an alley with buildings", "a city street scene"],
    "交通": ["a train or bus", "transportation on a trip", "a vehicle on the road"],
    "夜景": ["a night scene with lights", "a city at night", "lanterns glowing at night"],
    "建筑": ["a temple or shrine", "traditional architecture", "an old wooden building"],
    "室内": ["an indoor scene", "inside a room or shop", "interior of a cafe"],
    "自然特写": ["a close-up of leaves or flowers", "a detail of nature", "autumn foliage close-up"],
    "合影": ["a group of people posing", "friends taking a selfie", "a family photo"],
}
SCENE_PROMPTS = {
    "寺庙": ["a Japanese temple", "a Buddhist temple building"],
    "神社": ["a Shinto shrine", "a torii gate"],
    "竹林": ["a bamboo forest path", "tall bamboo trees"],
    "河流": ["a river in a town", "a riverside walk"],
    "桥梁": ["a bridge over water", "a bridge in the mountains"],
    "山": ["a mountain landscape", "a mountain range"],
    "湖": ["a lake with reflections", "a calm lake"],
    "市场": ["a food market", "a narrow market street"],
    "街道": ["a traditional Japanese street", "a narrow old town street"],
    "车站": ["a train station", "a railway platform"],
    "城市": ["a city skyline", "urban buildings"],
    "雪": ["a snowy landscape", "snow covered trees"],
}
AESTHETIC_PROMPTS = {
    "pro": ["a beautiful professional travel photograph", "a cinematic travel photo with good composition", "an inspiring travel magazine photo"],
    "bad": ["a boring snapshot", "a blurry amateur photo", "an overexposed bad photo"],
}

_face = None
_clip = None


def face_detector(width, height):
    global _face
    if _face is None:
        path = ascii_path(os.path.join(ROOT, "data", "models", "face", "face_detection_yunet.onnx"))
        if not os.path.exists(path):
            return None
        _face = cv2.FaceDetectorYN_create(path, "", (320, 320), 0.6, 0.3, 5000)
    _face.setInputSize((int(width), int(height)))
    return _face


def colorfulness(img):
    b, g, r = cv2.split(img.astype(np.float32))
    rg = np.abs(r - g)
    yb = np.abs(0.5 * (r + g) - b)
    return float(np.sqrt(np.var(rg) + np.var(yb)) + 0.3 * np.sqrt(np.var(rg)) + 0.3 * np.sqrt(np.var(yb)))


def technical(img):
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    lap = cv2.Laplacian(gray, cv2.CV_64F)
    sharp = float(np.sqrt(np.var(lap)) * 1.65)
    mean = float(np.mean(gray))
    std = float(np.std(gray))
    over = float(np.mean(gray > 246))
    under = float(np.mean(gray < 8))
    cf = colorfulness(img)
    det = face_detector(img.shape[1], img.shape[0])
    faces = []
    if det is not None:
        _, found = det.detect(img)
        if found is not None:
            faces = found
    # rule-of-thirds subject spread: center energy vs edges
    h, w = gray.shape
    grid = cv2.resize(gray, (3, 3), interpolation=cv2.INTER_AREA).astype(np.float32)
    comp = float(np.std(grid) / 255.0)
    return {
        "sharpness": int(max(8, min(99, sharp))),
        "exposure": int(max(10, min(99, 100 - abs(128 - mean) * 0.55 - over * 160))),
        "brightness": int(mean),
        "contrast": int(std),
        "colorfulness": round(cf, 1),
        "faces": int(len(faces)),
        "faceBoxes": [[int(f[0]), int(f[1]), int(f[2]), int(f[3])] for f in faces[:6]],
        "overRatio": round(over, 3),
        "underRatio": round(under, 3),
        "composition": round(comp, 3),
        "hash": dhash(img),
    }


def dhash(img, size=8):
    small = cv2.resize(cv2.cvtColor(img, cv2.COLOR_BGR2GRAY), (size + 1, size), interpolation=cv2.INTER_AREA)
    diff = small[:, 1:] > small[:, :-1]
    bits = "".join("1" if v else "0" for v in diff.flatten())
    return f"{int(bits, 2):016x}"


class Clip:
    def __init__(self):
        import onnxruntime as ort
        from tokenizers import Tokenizer

        opts = ort.SessionOptions()
        opts.intra_op_num_threads = 4
        self.vision = ort.InferenceSession(os.path.join(MODEL_DIR, "vision_model_quantized.onnx"), opts, providers=["CPUExecutionProvider"])
        self.text = ort.InferenceSession(os.path.join(MODEL_DIR, "text_model_quantized.onnx"), opts, providers=["CPUExecutionProvider"])
        self.tok = Tokenizer.from_file(os.path.join(MODEL_DIR, "tokenizer.json"))
        self.tok.enable_truncation(max_length=77)
        self.tok.enable_padding(length=77)
        self.text_embeds = {}

    def embed_texts(self, prompts):
        key = tuple(prompts)
        if key in self.text_embeds:
            return self.text_embeds[key]
        enc = self.tok.encode_batch(list(prompts))
        ids = np.array([e.ids for e in enc], dtype=np.int64)
        out = self.text.run(["text_embeds"], {"input_ids": ids})[0]
        out = out / np.linalg.norm(out, axis=1, keepdims=True)
        self.text_embeds[key] = out
        return out

    def embed_image(self, img):
        rgb = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)
        pil = Image.fromarray(rgb)
        w, h = pil.size
        scale = 224 / min(w, h)
        pil = pil.resize((round(w * scale), round(h * scale)), Image.Resampling.BICUBIC)
        w, h = pil.size
        left, top = (w - 224) // 2, (h - 224) // 2
        pil = pil.crop((left, top, left + 224, top + 224))
        arr = np.asarray(pil, dtype=np.float32) / 255.0
        arr = (arr - MEAN) / STD
        arr = np.transpose(arr, (2, 0, 1))[None, ...].astype(np.float32)
        emb = self.vision.run(["image_embeds"], {"pixel_values": arr})[0]
        return emb[0] / (np.linalg.norm(emb[0]) + 1e-9)

    def classify(self, img):
        emb = self.embed_image(img)
        result = {}
        for taxonomy, prompts in (("tags", TAG_PROMPTS), ("scenes", SCENE_PROMPTS), ("aesthetic", AESTHETIC_PROMPTS)):
            keys = list(prompts.keys())
            flat = []
            for k in keys:
                flat.extend(prompts[k])
            text = self.embed_texts(flat)
            sims = text @ emb
            scores = {}
            i = 0
            for k in keys:
                n = len(prompts[k])
                scores[k] = float(np.max(sims[i:i + n]))
                i += n
            # softmax over category maxima; CLIP logits scale
            vals = np.array([scores[k] for k in keys], dtype=np.float32) * 100
            vals -= vals.max()
            probs = np.exp(vals) / np.exp(vals).sum()
            result[taxonomy] = {k: round(float(p), 4) for k, p in zip(keys, probs)}
        return result


def get_clip():
    global _clip
    if _clip is None:
        if not os.path.exists(os.path.join(MODEL_DIR, "vision_model_quantized.onnx")):
            return None
        try:
            _clip = Clip()
        except Exception as e:
            print("CLIP init failed:", e, file=sys.stderr)
            return None
    return _clip


def clip_scores(img):
    c = get_clip()
    if not c:
        return {}
    try:
        return c.classify(img)
    except Exception as e:
        print("CLIP infer failed:", e, file=sys.stderr)
        return {}


def analyze_photo(file):
    img = cv2.imread(ascii_path(file))
    if img is None:
        raise RuntimeError("cannot read image")
    tech = technical(img)
    scores = clip_scores(img)
    return {"kind": "photo", "width": int(img.shape[1]), "height": int(img.shape[0]), "technical": tech, **scores}


def analyze_video(file, max_samples=240):
    cap = cv2.VideoCapture(ascii_path(file))
    if not cap.isOpened():
        raise RuntimeError("cannot open video")
    fps = cap.get(cv2.CAP_PROP_FPS) or 30
    frames = cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0
    duration = frames / fps if frames else 0
    if duration <= 0:
        # fall back to ffprobe? server already has duration
        duration = 1.0
    step = max(1.0 / max(1.0, min(2.0, fps)), duration / max_samples)
    times = np.arange(0, max(0.01, duration - 0.05), step)
    samples = []
    for t in times:
        cap.set(cv2.CAP_PROP_POS_MSEC, float(t) * 1000)
        ok, frame = cap.read()
        if not ok or frame is None:
            continue
        small = cv2.resize(frame, (320, 180))
        hsv = cv2.cvtColor(small, cv2.COLOR_BGR2HSV)
        hist = cv2.calcHist([hsv], [0, 1], None, [32, 32], [0, 180, 0, 256])
        cv2.normalize(hist, hist, 0, 1, cv2.NORM_MINMAX)
        gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
        samples.append({"t": float(t), "hist": hist, "gray": gray, "frame": frame})
    cap.release()
    if not samples:
        raise RuntimeError("no video frames decoded")

    cuts = [0.0]
    last_cut = 0.0
    prev = samples[0]["hist"]
    for s in samples[1:]:
        diff = 1.0 - float(cv2.compareHist(prev, s["hist"], cv2.HISTCMP_CORREL))
        if diff > 0.38 and s["t"] - last_cut > 1.2:
            cuts.append(s["t"])
            last_cut = s["t"]
        prev = s["hist"]
    cuts.append(duration)

    shots = []
    for i in range(len(cuts) - 1):
        start, end = cuts[i], cuts[i + 1]
        if end - start < 0.25:
            continue
        mid = start + (end - start) / 2
        s = min(samples, key=lambda x: abs(x["t"] - mid))
        tech = technical(s["frame"])
        scores = clip_scores(s["frame"])
        motion = 0.0
        idx = samples.index(s)
        if idx + 1 < len(samples) and 0 <= samples[idx + 1]["t"] - s["t"] < 1.5:
            motion = float(np.mean(cv2.absdiff(s["gray"], samples[idx + 1]["gray"])) / 255.0)
        shots.append({
            "start": round(float(start), 2), "end": round(float(end), 2), "duration": round(float(end - start), 2),
            "thumbTime": round(float(mid), 2), "technical": tech, "motion": round(motion, 3),
            **scores,
        })
    tags = {}
    for shot in shots:
        for k, v in (shot.get("tags") or {}).items():
            tags[k] = max(tags.get(k, 0), v)
    total = max(0.1, sum(s["duration"] for s in shots))
    weighted = {}
    for k in tags:
        weighted[k] = round(sum((s.get("tags") or {}).get(k, 0) * s["duration"] for s in shots) / total, 4)
    return {"kind": "video", "width": int(samples[0]["frame"].shape[1]), "height": int(samples[0]["frame"].shape[0]), "duration": round(float(duration), 2), "fps": round(float(fps), 3), "shots": shots, "tags": weighted}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--file", required=True)
    ap.add_argument("--type", choices=["photo", "video"], required=True)
    args = ap.parse_args()
    try:
        data = analyze_photo(args.file) if args.type == "photo" else analyze_video(args.file)
        print(json.dumps(data, ensure_ascii=False))
    except Exception as e:
        print(json.dumps({"error": str(e)}, ensure_ascii=False))
        sys.exit(1)


if __name__ == "__main__":
    main()

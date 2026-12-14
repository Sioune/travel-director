import os, json, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'data', 'models', 'clip')
os.makedirs(OUT, exist_ok=True)

FILES = {
    'vision_model_quantized.onnx': 'https://huggingface.co/Xenova/clip-vit-base-patch32/resolve/main/onnx/vision_model_quantized.onnx',
    'text_model_quantized.onnx': 'https://huggingface.co/Xenova/clip-vit-base-patch32/resolve/main/onnx/text_model_quantized.onnx',
    'tokenizer.json': 'https://huggingface.co/Xenova/clip-vit-base-patch32/resolve/main/tokenizer.json',
    'preprocessor_config.json': 'https://huggingface.co/Xenova/clip-vit-base-patch32/resolve/main/preprocessor_config.json',
}

for name, url in FILES.items():
    dest = os.path.join(OUT, name)
    if os.path.exists(dest) and os.path.getsize(dest) > 1000:
        print('cached', name, os.path.getsize(dest))
        continue
    print('download', name)
    req = urllib.request.Request(url, headers={'User-Agent': 'TravelDirector/1.0'})
    with urllib.request.urlopen(req, timeout=180) as r, open(dest + '.part', 'wb') as f:
        while True:
            chunk = r.read(1024 * 1024)
            if not chunk:
                break
            f.write(chunk)
    os.replace(dest + '.part', dest)
    print('saved', name, os.path.getsize(dest))

print(json.dumps({k: os.path.getsize(os.path.join(OUT, k)) for k in FILES}, indent=2))

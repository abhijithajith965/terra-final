"""Leaf-disease inference. YOU provide: ai/models/disease.onnx, ai/models/labels.json, ai/kb/treatments.json.

labels.json     -> ["Tomato___Early_blight", "Tomato___healthy", ...]  (same order as the model's outputs)
treatments.json -> see ai/kb/treatments.json (agronomist-reviewed text, English + Malayalam)
"""
import io, json, os
from pathlib import Path

HERE = Path(__file__).parent
MODEL_PATH = Path(os.getenv("DISEASE_MODEL", HERE / "models" / "disease.onnx"))
LABELS_PATH = HERE / "models" / "labels.json"
KB_PATH = HERE / "kb" / "treatments.json"
INPUT_SIZE = 224                      # change if you trained at another size
MIN_CONF = 60.0                       # below this the UI says "not sure, retake photo"
RESIZE_EDGE = 256                     # shorter side is scaled to this, then the centre INPUT_SIZE square is used
MEAN, STD = (0.5, 0.5, 0.5), (0.5, 0.5, 0.5)   # from this model's preprocessor_config.json; match your training!

class ModelNotInstalled(RuntimeError): ...

_sess = None
def _load():
    global _sess
    if _sess is None:
        if not (MODEL_PATH.exists() and LABELS_PATH.exists()):
            raise ModelNotInstalled("Disease model is not installed on the server yet.")
        import onnxruntime as ort
        _sess = ort.InferenceSession(str(MODEL_PATH), providers=["CPUExecutionProvider"])
    return _sess

def _prep(data: bytes):
    import numpy as np
    from PIL import Image, ImageOps
    img = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert("RGB")
    k = RESIZE_EDGE / min(img.size)
    img = img.resize((round(img.width * k), round(img.height * k)), Image.BILINEAR)
    l, t = (img.width - INPUT_SIZE) // 2, (img.height - INPUT_SIZE) // 2
    img = img.crop((l, t, l + INPUT_SIZE, t + INPUT_SIZE))
    x = (np.asarray(img, dtype="float32") / 255.0 - MEAN) / STD
    return x.transpose(2, 0, 1)[None].astype("float32")          # NCHW

def predict(data: bytes, lang: str = "en") -> dict:
    sess = _load()                      # raises ModelNotInstalled first (before heavy imports)
    import numpy as np
    labels = json.loads(LABELS_PATH.read_text(encoding="utf-8"))
    kb = json.loads(KB_PATH.read_text(encoding="utf-8")) if KB_PATH.exists() else {}
    logits = sess.run(None, {sess.get_inputs()[0].name: _prep(data)})[0][0]
    p = np.exp(logits - logits.max()); p /= p.sum()
    order = p.argsort()[::-1][:3]
    top = [{"label": kb.get(labels[i], {}).get("condition", {}).get(lang) or labels[i].replace("___", " – ").replace("_", " "),
            "conf": round(float(p[i]) * 100, 1)} for i in order]
    key = labels[order[0]]; e = kb.get(key, {}); L = lambda f, d: (e.get(f, {}) or {}).get(lang) or (e.get(f, {}) or {}).get("en") or d
    conf = top[0]["conf"]
    is_healthy = bool(e.get("healthy", "healthy" in key.lower()))
    return {"plant": e.get("plant", key.split("___")[0].replace("_", " ")), "condition": top[0]["label"],
            "healthy": is_healthy, "confidence": conf, "low_confidence": conf < MIN_CONF, "top": top,
            "means": L("means", ""), "treatment": L("treatment", []), "prevention": L("prevention", []),
            "model_version": MODEL_PATH.name}

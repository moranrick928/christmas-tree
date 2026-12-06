# -*- coding: utf-8 -*-
"""把 22 张照片压成可内嵌的 base64，并提取每张的主色。"""
import base64, io, json, os
from PIL import Image, ImageOps

SRC = r"D:\20261206照片"
OUT = r"D:\agent work\圣诞树\gift\assets\photos.json"
MAXDIM = 1000
QUALITY = 80

def exif_date(im):
    try:
        ex = im.getexif()
        if not ex:
            return None
        # 36867 DateTimeOriginal, 306 DateTime
        for tag in (36867, 306):
            v = ex.get(tag)
            if v:
                s = str(v).strip()
                if len(s) >= 10 and s[:4].isdigit():
                    return s[:10].replace(":", ".")
    except Exception:
        pass
    return None

def palette(im, n=6):
    small = im.convert("RGB").resize((64, 64), Image.LANCZOS)
    q = small.quantize(colors=n, method=Image.MEDIANCUT).convert("RGB")
    counts = {}
    for px in q.getdata():
        counts[px] = counts.get(px, 0) + 1
    top = sorted(counts.items(), key=lambda kv: -kv[1])[:n]
    return ["#%02x%02x%02x" % c for c, _ in top]

files = sorted(
    [f for f in os.listdir(SRC) if f.lower().endswith((".jpg", ".jpeg", ".png", ".webp"))]
)
items = []
for i, fn in enumerate(files):
    p = os.path.join(SRC, fn)
    im = Image.open(p)
    im = ImageOps.exif_transpose(im)
    d = exif_date(im)
    w0, h0 = im.size
    scale = min(1.0, MAXDIM / max(w0, h0))
    if scale < 1.0:
        im = im.resize((round(w0 * scale), round(h0 * scale)), Image.LANCZOS)
    pal = palette(im)
    buf = io.BytesIO()
    im.convert("RGB").save(buf, "JPEG", quality=QUALITY, optimize=True, progressive=True)
    raw = buf.getvalue()
    items.append({
        "id": i + 1,
        "file": fn,
        "date": d,
        "w": im.size[0],
        "h": im.size[1],
        "palette": pal,
        "b64": base64.b64encode(raw).decode("ascii"),
        "kb": round(len(raw) / 1024, 1),
    })
    print(f"{i+1:02d} {fn[:12]} {im.size[0]}x{im.size[1]} {d} {len(raw)/1024:.0f}KB {pal[0]}")

data = {"items": items}
os.makedirs(os.path.dirname(OUT), exist_ok=True)
with open(OUT, "w", encoding="utf-8") as f:
    json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
print("total payload: %.2f MB -> %s" % (os.path.getsize(OUT) / 1024 / 1024, OUT))

# -*- coding: utf-8 -*-
"""把 ui.html + three.js + 照片 + main.js 拼成一个单文件 index.html"""
import json, os

ROOT = os.path.dirname(os.path.abspath(__file__))
def read(p):
    with open(os.path.join(ROOT, p), "r", encoding="utf-8") as f:
        return f.read()

ui = read("ui.html")
three = read(os.path.join("assets", "three.min.js"))
main = read("main.js")
photos = json.load(open(os.path.join(ROOT, "assets", "photos.json"), encoding="utf-8"))["items"]

# 每张照片的小字（留空则不显示）。按 id 顺序。
cap_path = os.path.join(ROOT, "captions.json")
caps = json.load(open(cap_path, encoding="utf-8")) if os.path.exists(cap_path) else [""] * len(photos)

config = {
    "title": "二十二帧",
    "finale": "你被记住的每一帧，都在这里。",
    "captions": caps,
}

payload = photos_array = [
    {"id": p["id"], "w": p["w"], "h": p["h"], "palette": p["palette"], "b64": p["b64"]}
    for p in photos
]

parts = [
    ui,
    three,
    "\n</script>\n<script>\n",
    "window.__PHOTOS__=" + json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + ";\n",
    "window.__CONFIG__=" + json.dumps(config, ensure_ascii=False, separators=(",", ":")) + ";\n",
    main,
    "\n</script>\n</body>\n</html>\n",
]
out = "".join(parts)
dst = os.path.join(ROOT, "index.html")
with open(dst, "w", encoding="utf-8") as f:
    f.write(out)
print("wrote %s  %.2f MB  photos=%d" % (dst, len(out.encode("utf-8")) / 1024 / 1024, len(payload)))

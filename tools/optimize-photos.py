"""Generate optimized copies in place (dry-run by default).
Run: python -m pip install Pillow; python tools/optimize-photos.py --apply
Originals remain in Git history. Files are replaced only when smaller.
"""
from pathlib import Path
from PIL import Image, ImageOps
from io import BytesIO
import argparse
parser=argparse.ArgumentParser()
parser.add_argument("--apply",action="store_true")
args=parser.parse_args()
root=Path(__file__).resolve().parents[1]
total=0
for folder,limit in [("Recorridos",1200),("Memoria",600),("Fotos Bario Alberdi",1400),("Fotos sobre mí",1400)]:
    for path in sorted((root/folder).rglob("*")):
        if path.suffix.lower() not in {".jpg",".jpeg",".png",".webp"}: continue
        old=path.stat().st_size
        with Image.open(path) as im:
            im=ImageOps.exif_transpose(im)
            im.thumbnail((limit,limit),Image.Resampling.LANCZOS)
            buf=BytesIO()
            if path.suffix.lower() in {".jpg",".jpeg"}:
                im.convert("RGB").save(buf,format="JPEG",quality=82,optimize=True,progressive=True)
            elif path.suffix.lower()==".webp":
                im.save(buf,format="WEBP",quality=82,method=6)
            else:
                im.save(buf,format="PNG",optimize=True)
            data=buf.getvalue()
        if len(data)<old:
            total+=old-len(data)
            print(f"{path.relative_to(root)}: {old:,} -> {len(data):,} bytes")
            if args.apply: path.write_bytes(data)
print(f"Estimated savings: {total:,} bytes; applied: {args.apply}")

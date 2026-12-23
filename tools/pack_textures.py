"""Turns baked .npy images into the jpg / webp files the game loads. Usage: pack_textures.py <src> <dst>"""
import sys, os, glob
import numpy as np
from PIL import Image

src, dst = sys.argv[1], sys.argv[2]
os.makedirs(dst, exist_ok=True)
tot = 0
for f in sorted(glob.glob(src + '/*.npy')):
    a = np.load(f)
    n = os.path.basename(f)[:-4]
    if a[..., 3].min() < 255:
        p = f'{dst}/{n}.webp'
        Image.fromarray(a, 'RGBA').save(p, quality=88, method=6, exact=True)
    else:
        p = f'{dst}/{n}.jpg'
        nm = n.endswith('_n')
        Image.fromarray(a[..., :3], 'RGB').save(p, quality=90 if nm else 86, subsampling=0 if nm else 1)
    tot += os.path.getsize(p)
    print(n, os.path.getsize(p) // 1024, 'KB')
print('total', tot // 1024, 'KB')

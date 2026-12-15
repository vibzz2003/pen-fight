#!/usr/bin/env python3
"""Turn product/flat-lay pen photos into game sprites (img/pens/<id>.png).

Works on a pen photographed on a plain white background (any angle). It flood-fills
the background from the image border (so white barrels survive), rotates the pen
horizontal, crops tight and puts the thinner (tip) end on the LEFT.

Usage:  python3 tools/prep_pens.py <photo-folder> [out-folder]
Needs:  pip install pillow numpy scipy
"""
import sys, pathlib
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

MARK = (255, 0, 255)

# Photos that show several pens: crop (x0, y0, x1, y1 as fractions of the image) to ONE pen first.
CROPS = {
    'r045': (.80, 0, 1, 1), 'racer': (.71, 0, .96, 1), 'cross': (.15, 0, .30, 1), 'g2': (.44, 0, .55, 1),
    'energel': (.66, 0, .78, 1), 'butterflow': (.42, 0, .62, 1), 'gripper': (.64, .25, .78, .95), 'jetstream': (.34, 0, .41, 1),
}

def cutout(im, thresh=26):
    im = im.convert('RGB')
    w, h = im.size
    if max(w, h) > 1600:
        s = 1600 / max(w, h); im = im.resize((round(w * s), round(h * s)), Image.LANCZOS); w, h = im.size
    work = im.copy()
    step = max(6, min(w, h) // 50)
    seeds = [(x, 0) for x in range(0, w, step)] + [(x, h - 1) for x in range(0, w, step)] + [(0, y) for y in range(0, h, step)] + [(w - 1, y) for y in range(0, h, step)]
    px = im.load(); q = lambda c: (c[0] // 24, c[1] // 24, c[2] // 24)
    cnt = {}
    for xy in seeds: cnt[q(px[xy])] = cnt.get(q(px[xy]), 0) + 1
    palette = {k for k, v in cnt.items() if v >= .06 * len(seeds)}            # the colours the background really has
    for xy in seeds:                       # seed all round the border (two-tone backgrounds work), but never from the pen itself
        if q(px[xy]) in palette and work.getpixel(xy) != MARK:
            ImageDraw.floodfill(work, xy, MARK, thresh=thresh)
    a = np.asarray(work)
    fg = ~((a[..., 0] == 255) & (a[..., 1] == 0) & (a[..., 2] == 255))
    lab, n = ndimage.label(fg)             # keep only the biggest object (drops neighbouring pens / specks)
    if n > 1: fg = lab == (1 + np.argmax(ndimage.sum(fg, lab, range(1, n + 1))))
    fg = ndimage.binary_fill_holes(fg)
    core = ndimage.binary_opening(fg, iterations=3)          # drop hair-thin strays (ink needles, wisps) but keep tips next to the body
    if core.any(): fg = fg & ndimage.binary_dilation(core, iterations=14)
    m = Image.fromarray((fg * 255).astype('uint8'))
    m = m.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(.9))   # trim the white fringe, soften the edge
    rgba = im.convert('RGBA'); rgba.putalpha(m)
    return rgba

def orient(rgba):
    al = np.asarray(rgba)[..., 3] > 128
    ys, xs = np.nonzero(al)
    pts = np.stack([xs, ys], 1).astype(float); c = pts.mean(0); pts -= c
    vals, vecs = np.linalg.eigh(np.cov(pts.T)); vx, vy = vecs[:, 1]
    ang = np.degrees(np.arctan2(vy, vx))                      # direction of the long axis
    rgba = rgba.rotate(ang, expand=True, resample=Image.BICUBIC)
    rgba = rgba.crop(rgba.getbbox())
    al = np.asarray(rgba)[..., 3] > 128; cols = al.sum(0); n = max(6, len(cols) // 10)
    if cols[:n].mean() > cols[-n:].mean():                      # thicker end is on the left -> turn 180 deg (never mirror: text stays readable)
        rgba = rgba.rotate(180, expand=True)
    if rgba.width > 1400: rgba = rgba.resize((1400, round(rgba.height * 1400 / rgba.width)), Image.LANCZOS)
    return rgba

def crop(f):
    im = Image.open(f).convert('RGB'); c = CROPS.get(f.stem)
    if c: w, h = im.size; im = im.crop((round(c[0] * w), round(c[1] * h), round(c[2] * w), round(c[3] * h)))
    return im

if __name__ == '__main__':
    src = pathlib.Path(sys.argv[1])
    out = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else pathlib.Path(__file__).parent.parent / 'img' / 'pens'
    out.mkdir(parents=True, exist_ok=True)
    for f in sorted(src.iterdir()):
        if f.suffix.lower() in ('.jpg', '.jpeg', '.png', '.webp'):
            try: orient(cutout(crop(f))).save(out / (f.stem + '.png')); print('ok  ', f.stem)
            except Exception as e: print('FAIL', f.stem, e)

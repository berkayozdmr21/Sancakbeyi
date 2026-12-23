"""Builds the campaign map of a fictional continent: coastline, relief with droplet erosion, rivers, biome colour.
Usage: python tools/build_map.py www/assets/map"""
import sys, os, json
import numpy as np
from scipy import ndimage as ni
from PIL import Image, ImageDraw

OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
LON0, LON1, LAT0, LAT1 = 0., 20., 0., 11.      # map units: 1 = 100 km, y points north
KX, KY = 100., 100.
WK, HK = (LON1 - LON0) * KX, (LAT1 - LAT0) * KY      # km
W = 1536
H = int(W * HK / WK / 2) * 2
F = np.float32
rng = np.random.default_rng(1299)

MAIN = [(2.2, 11.6), (2.0, 10.2), (1.3, 9.6), (1.6, 8.9), (2.6, 8.5), (2.2, 7.8), (1.1, 7.7), (.5, 7.0), (.4, 6.1), (1.0, 5.3), (1.5, 4.9), (1.6, 4.4), (1.3, 3.6), (2.0, 3.0), (2.7, 3.1), (3.0, 2.7), (2.6, 1.9), (3.3, 1.3),
        (4.3, 1.2), (4.9, 1.7), (5.3, 2.5), (6.0, 2.9), (6.7, 2.5), (6.9, 1.6), (7.5, .9), (8.5, .7), (9.3, 1.0), (9.7, 1.8), (9.6, 2.7), (9.9, 3.6), (10.5, 4.2), (11.2, 4.3), (11.6, 3.7), (11.4, 2.9), (11.7, 2.1),
        (12.4, 1.5), (13.2, 1.3), (13.9, .8), (14.6, -.6), (20.6, -.6), (20.6, 11.6), (15.8, 11.6), (15.6, 10.7), (15.0, 10.2), (14.2, 10.3), (13.5, 9.8), (13.2, 9.0), (12.5, 8.5), (11.6, 8.4), (10.9, 8.8), (10.6, 9.5),
        (9.9, 9.9), (9.3, 9.2), (8.7, 8.95), (8.3, 9.4), (8.2, 10.2), (7.7, 10.9), (7.5, 11.6)]


def blob(cx, cy, rx, ry, seed, n=14):
    q = np.random.default_rng(seed)
    return [(cx + np.cos(a) * rx * (.72 + .5 * q.random()), cy + np.sin(a) * ry * (.72 + .5 * q.random())) for a in np.linspace(0, 2 * np.pi, n, endpoint=False)]


ISL = [blob(5.85, 1.15, .46, .34, 1), blob(12.0, 10.0, .62, .40, 2), blob(.45, 3.9, .26, .40, 3), blob(.8, 9.4, .20, .20, 4), blob(10.55, 1.75, .30, .42, 5), blob(10.9, .55, .34, .20, 6), blob(9.3, 10.75, .30, .26, 7),
       blob(.35, 2.3, .22, .34, 8), blob(4.0, .45, .22, .15, 9), blob(13.4, 10.85, .22, .16, 10)]
LAKES = [blob(16.35, 6.35, .80, .62, 21, 18), blob(6.2, 6.75, .26, .20, 22), blob(8.05, 4.55, .20, .24, 23), blob(13.4, 6.35, .22, .16, 24), blob(18.3, 9.05, .36, .20, 25), blob(4.3, 7.25, .15, .12, 26), blob(11.6, 7.2, .20, .13, 27)]
RID = [([(3.6, 8.9, 1500), (4.8, 8.1, 2600), (6.2, 7.9, 3000), (7.6, 8.35, 2400), (8.8, 8.1, 1500)], 34), ([(13.6, 8.0, 1800), (14.6, 7.4, 3000), (15.6, 7.9, 3800), (17.0, 7.6, 4200), (18.4, 8.0, 3700), (20.3, 7.7, 3300)], 40),
       ([(13.0, 2.8, 1400), (14.2, 3.4, 2300), (15.6, 3.2, 2600), (17.0, 3.9, 2200), (18.6, 3.5, 1800), (20.4, 3.9, 1500)], 30), ([(3.0, 4.7, 1400), (4.0, 4.2, 2400), (5.1, 4.1, 2100), (5.9, 3.6, 1300)], 24),
       ([(9.0, 5.6, 1300), (10.2, 5.8, 2200), (11.4, 5.5, 2000), (12.2, 5.0, 1300)], 24), ([(2.6, 9.7, 1000), (3.5, 10.4, 1800), (4.9, 10.6, 1700), (6.4, 10.3, 1300)], 28), ([(16.6, 9.9, 1500), (18.0, 10.3, 2200), (19.6, 10.0, 2300)], 30),
       ([(7.4, 1.6, 900), (8.3, 2.2, 1600), (8.7, 3.1, 1200)], 18), ([(6.6, 5.2, 900), (7.2, 5.5, 1700), (7.6, 6.1, 1100)], 20), ([(15.2, 1.6, 700), (16.4, 1.2, 1100), (17.0, 1.9, 700)], 18), ([(18.9, 5.6, 1300), (19.6, 6.3, 1900)], 22)]
CONE = [(12.6, 6.95, 3700, 15), (7.2, 5.5, 3000, 12), (16.95, 4.95, 3300, 14), (5.85, 1.18, 1500, 12)]
RIV = [[(6.2, 7.7), (6.35, 7.2), (6.0, 6.6), (5.2, 6.3), (4.3, 6.3), (3.0, 5.75), (2.0, 5.3), (1.35, 5.0)], [(8.6, 8.0), (8.8, 7.2), (8.3, 6.5), (8.4, 5.7), (8.1, 4.9), (7.7, 4.1), (6.9, 3.5), (6.1, 2.95)],
       [(15.2, 7.6), (14.8, 6.8), (14.3, 6.0), (13.5, 5.4), (12.8, 4.5), (12.0, 4.0), (11.55, 3.75)], [(17.0, 7.3), (16.8, 6.5), (17.4, 5.6), (18.0, 4.7), (18.3, 3.4), (17.8, 1.7), (17.5, -.4)],
       [(14.4, 7.7), (14.0, 8.6), (13.6, 9.2), (13.55, 9.75)], [(10.3, 6.0), (10.5, 6.9), (10.9, 7.8), (11.1, 8.6)], [(4.2, 4.4), (3.6, 3.7), (3.05, 2.8)], [(4.4, 8.3), (3.5, 8.6), (2.65, 8.52)],
       [(14.6, 3.2), (14.0, 2.4), (13.2, 1.4)], [(18.3, 8.2), (18.3, 9.0), (17.4, 9.5), (16.4, 10.2), (15.7, 10.7)], [(5.0, 10.4), (6.2, 9.6), (7.4, 9.6), (8.3, 10.0)], [(9.2, 5.5), (9.4, 4.7), (9.8, 3.7)]]


def px(lon, lat, w=W, h=H):
    return ((lon - LON0) / (LON1 - LON0) * w, (LAT1 - lat) / (LAT1 - LAT0) * h)


def fbm(shape, base, octv, seed, gain=.5, ridged=False):
    r = np.random.default_rng(seed)
    out = np.zeros(shape, F)
    amp, tot = 1, 0
    for o in range(octv):
        n = base * 2 ** o
        g = r.normal(size=(int(shape[0] / shape[1] * n) + 4, n + 4)).astype(F)
        yy = np.linspace(1, g.shape[0] - 3, shape[0])
        xx = np.linspace(1, g.shape[1] - 3, shape[1])
        v = ni.map_coordinates(g, np.meshgrid(yy, xx, indexing='ij'), order=3, mode='nearest') * .8
        if ridged:
            v = 1 - np.abs(v) * 1.7
        out += amp * v
        tot += amp
        amp *= gain
    return out / tot


# ---- land mask, rough coastline
S = 2
im = Image.new('L', (W * S, H * S), 0)
d = ImageDraw.Draw(im)
for poly in [MAIN] + ISL:
    d.polygon([px(a, b, W * S, H * S) for a, b in poly], fill=255)
land = np.asarray(im).astype(F) / 255
wx, wy = fbm(land.shape, 60, 4, 5) * 10 * S, fbm(land.shape, 60, 4, 6) * 10 * S
yy, xx = np.mgrid[0:H * S, 0:W * S].astype(F)
damp = 1.5
land = ni.map_coordinates(land, [yy + wy * damp, xx + wx * damp], order=1, mode='nearest')
land = ni.zoom(ni.gaussian_filter(land, 1.0), 1 / S, order=1)[:H, :W]
L = land > .5
lk = Image.new('L', (W, H), 0)
d = ImageDraw.Draw(lk)
for poly in LAKES:
    d.polygon([px(a, b) for a, b in poly], fill=255)
lk = ni.map_coordinates(np.asarray(lk).astype(F), [np.mgrid[0:H, 0:W][0] + wy[::S, ::S] * .4, np.mgrid[0:H, 0:W][1] + wx[::S, ::S] * .4], order=1) > 127
yy, xx = np.mgrid[0:H, 0:W].astype(F)
lon = LON0 + xx / W * (LON1 - LON0)
lat = LAT1 - yy / H * (LAT1 - LAT0)
kmpx = WK / W
coast = ni.distance_transform_edt(L) * kmpx
sea = ni.distance_transform_edt(~L) * kmpx

# ---- base elevation
ss = lambda a, b, x: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))
plate = 140 + 620 * ss(4, 7.5, lon) * ss(4.6, 6.2, lat) + 600 * ss(13, 16.5, lon) * ss(5.0, 6.6, lat) + 260 * ss(12, 15, lon) * (1 - ss(4.0, 5.2, lat))
base = np.maximum(plate, 60) * (1 - np.exp(-coast / 42)) + 25
ridge = np.zeros((H, W), F)
P = np.stack([lon * KX, lat * KY], 2)
wrp = np.stack([fbm((H, W), 24, 4, 31), fbm((H, W), 24, 4, 32)], 2) * 13
PW = P + wrp
for pts, wd in RID:
    best = np.zeros((H, W), F)
    for (a0, b0, h0), (a1, b1, h1) in zip(pts[:-1], pts[1:]):
        A = np.array([a0 * KX, b0 * KY]); B = np.array([a1 * KX, b1 * KY])
        t = np.clip(((PW - A) @ (B - A)) / ((B - A) @ (B - A)), 0, 1)
        dist = np.linalg.norm(PW - A - t[..., None] * (B - A), axis=2)
        best = np.maximum(best, (h0 + (h1 - h0) * t) * np.exp(-(dist / wd) ** 1.45))
    ridge = np.maximum(ridge, best) + .22 * np.minimum(ridge, best)
r1 = fbm((H, W), 34, 6, 41, .55, True)
r2 = fbm((H, W), 80, 5, 42, .55, True)
hl = fbm((H, W), 40, 5, 43)
mt = np.maximum(ridge - base * .75, 0)
h = base + mt * (.52 + .62 * np.clip(r1, 0, 1)) + (190 * ss(8, 60, coast) + 40 + .10 * ridge) * hl + mt * .20 * r2
for a, b, hh, w_ in CONE:
    dd = np.hypot((lon - a) * KX, (lat - b) * KY)
    h = np.maximum(h, 0) + np.maximum(0, hh - h) * np.exp(-(dd / w_) ** 1.15) * (dd < 60)
h *= ss(0, 9, coast) * .55 + ss(0, 30, coast) * .45
h = np.where(L, np.maximum(h, 6), 0)

# ---- rivers: carve valleys
def spline(pts, n=24):
    p = np.array(pts, float)
    p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    o = []
    for i in range(1, len(p) - 2):
        for t in np.linspace(0, 1, n, endpoint=False):
            o.append(.5 * ((2 * p[i]) + (-p[i - 1] + p[i + 1]) * t + (2 * p[i - 1] - 5 * p[i] + 4 * p[i + 1] - p[i + 2]) * t * t + (-p[i - 1] + 3 * p[i] - 3 * p[i + 1] + p[i + 2]) * t ** 3))
    o.append(p[-2])
    return np.array(o)


RS = 3072
RH = int(RS * H / W)
rim = Image.new('L', (RS, RH), 0)
rd = ImageDraw.Draw(rim)
rlow = Image.new('L', (W, H), 0)
rl = ImageDraw.Draw(rlow)
rprof = np.full((H, W), 1e9, F)
for r in RIV:
    s = spline(r)
    n = len(s)
    m = np.cumsum(rng.normal(size=(n, 2)), 0)
    m = (m - np.linspace(0, 1, n)[:, None] * m[-1]) * .006
    s = s + m
    q = [px(a, b, RS, RH) for a, b in s]
    for i in range(n - 1):
        rd.line([q[i], q[i + 1]], fill=255, width=2 if i < n * .45 else 3)
    q = [px(a, b) for a, b in s]
    rl.line(q, fill=255, width=1)
    hs = np.array([h[min(max(int(y), 0), H - 1), min(max(int(x), 0), W - 1)] for x, y in q])
    hs = np.minimum.accumulate(hs * .72)
    for (x, y), e in zip(q, hs):
        xi, yi = int(x), int(y)
        if 0 <= xi < W and 0 <= yi < H:
            rprof[yi, xi] = min(rprof[yi, xi], e)
known = rprof < 1e8
dist, (iy, ix) = ni.distance_transform_edt(~known, return_indices=True)
dist *= kmpx
floor = rprof[iy, ix]
k = np.exp(-(dist / 7) ** 1.3)
h = np.where(L, h * (1 - k) + np.minimum(h, floor + dist * 28) * k, 0)

# ---- hydraulic erosion, vectorised droplets
def erode(h, n, steps, seed, scale):
    r = np.random.default_rng(seed)
    hh = h.astype(np.float64) / scale
    HH, WW = hh.shape
    for rnd in range(14):
        x = r.random(n) * (WW - 3) + 1
        y = r.random(n) * (HH - 3) + 1
        dx, dy = np.zeros(n), np.zeros(n)
        v, w, s = np.ones(n), np.ones(n), np.zeros(n)
        for _ in range(steps):
            i, j = y.astype(int), x.astype(int)
            fy, fx = y - i, x - j
            a, b, c, d_ = hh[i, j], hh[i, j + 1], hh[i + 1, j], hh[i + 1, j + 1]
            gx = (b - a) * (1 - fy) + (d_ - c) * fy
            gy = (c - a) * (1 - fx) + (d_ - b) * fx
            z = a * (1 - fx) * (1 - fy) + b * fx * (1 - fy) + c * (1 - fx) * fy + d_ * fx * fy
            dx, dy = dx * .1 - gx * .9, dy * .1 - gy * .9
            l = np.hypot(dx, dy) + 1e-9
            dx, dy = dx / l, dy / l
            nx, ny = np.clip(x + dx, 1, WW - 3), np.clip(y + dy, 1, HH - 3)
            i2, j2 = ny.astype(int), nx.astype(int)
            f2, f1 = ny - i2, nx - j2
            z2 = hh[i2, j2] * (1 - f1) * (1 - f2) + hh[i2, j2 + 1] * f1 * (1 - f2) + hh[i2 + 1, j2] * (1 - f1) * f2 + hh[i2 + 1, j2 + 1] * f1 * f2
            dz = z2 - z
            cap = np.maximum(-dz, .004) * v * w * 5
            dep = np.where(dz > 0, np.minimum(dz, s), np.where(s > cap, (s - cap) * .25, -np.minimum((cap - s) * .25, -np.minimum(dz, 0))))
            s = s - dep
            idx = i * WW + j
            for ii, ww in ((idx, (1 - fx) * (1 - fy)), (idx + 1, fx * (1 - fy)), (idx + WW, (1 - fx) * fy), (idx + WW + 1, fx * fy)):
                hh += np.bincount(ii, dep * ww * .55, HH * WW).reshape(HH, WW)
            v = np.sqrt(np.maximum(v * v - dz * 4, .01))
            v = np.minimum(v, 3)
            w = w * .985
            x, y = nx, ny
    return (hh * scale).astype(F)


h0 = h.copy()
h = np.clip(erode(h, 60000, 48, 3, 190), h0 - 420, h0 + 160)
h = h * .85 + ni.gaussian_filter(h, .7) * .15
h = np.where(L, np.maximum(h, 5), -np.minimum(sea * 26 + 8, 1800) * (.7 + .3 * fbm((H, W), 20, 4, 51)))
lkh = np.where(lk, h, 1e9)
lab, nl = ni.label(lk)
for i in range(1, nl + 1):
    m = lab == i
    lvl = np.percentile(h[m], 25)
    ring = ni.binary_dilation(m, iterations=9)
    dr = ni.distance_transform_edt(~m)
    b = np.clip(1 - dr / 9, 0, 1)
    h = np.where(ring & ~m, h * (1 - b) + np.maximum(h, lvl + 15) * b * .4 + (lvl + 15) * b * .6, h)
    h[m] = lvl - 30
print('relief', h.min(), h.max())

# ---- mirror the continent east-west (biome functions below follow the mirrored longitude field)
flip = lambda a: a[:, ::-1].copy()
h, land, lk, coast, lon, L, sea = map(flip, (h, land, lk, coast, lon, L, sea))
rim = rim.transpose(Image.FLIP_LEFT_RIGHT)

# ---- high-res output
def up(a, order=1):
    return ni.zoom(a, (RH / H, RS / W), order=order, mode='nearest', grid_mode=True)


hz = up(h, 3)
det = fbm((RH, RS), 260, 4, 61, .55, True)
slope0 = np.hypot(*np.gradient(ni.gaussian_filter(hz, 2)))
landz = up(land.astype(F), 1) > .5
lkz = up(lk.astype(F), 1) > .5
hz = hz + np.where(landz & ~lkz, np.clip(slope0 * 1.1 + 5, 0, 130) * (det - .3), 0)
hz = np.where(landz, np.maximum(hz, 4), np.minimum(hz, -4))
km = WK / RS
gy, gx = np.gradient(hz / 1000 / km)
EX = 3.4
nx_, ny_ = -gx * EX, gy * EX
l = np.sqrt(nx_ ** 2 + ny_ ** 2 + 1)
nrm = np.stack([nx_ / l * .5 + .5, ny_ / l * .5 + .5, 1 / l], 2)
slope = np.hypot(gx, gy)
lonz, latz = up(lon.astype(F)), up(lat.astype(F))
cz = up(coast.astype(F))
n1, n2, n3 = fbm((RH, RS), 30, 5, 71), fbm((RH, RS), 120, 4, 72), fbm((RH, RS), 420, 3, 73)
cold = ss(8.9, 10.7, latz + .35 * n1)
desert = ss(11.6, 14.2, lonz + .6 * n1) * (1 - ss(4.0, 5.5, latz + .5 * n1))
moist = .30 + .52 * ss(6.8, 9.0, latz) * (1 - .45 * ss(14, 18, lonz)) + .46 * (1 - ss(2.6, 6.2, lonz)) + .40 * np.exp(-cz / 55) - .62 * desert
moist += .16 * n1 + .08 * n2
rmask = ni.gaussian_filter(np.asarray(rim).astype(F) / 255, 3)
moist += np.clip(rmask * 2.2, 0, .26) * (hz < 1500)
moist += .22 * ss(700, 1500, hz) * (hz < 2100)
moist = np.clip(moist, 0, 1.2)
C = lambda *a: np.array(a, F) / 255
dry, dry2, green, dgreen, rock, high, sand = C(176, 154, 108), C(158, 134, 92), C(118, 128, 72), C(74, 92, 50), C(134, 122, 106), C(150, 144, 112), C(196, 178, 138)
m = ss(.25, .62, moist)[..., None]
m2 = ss(.62, 1.02, moist)[..., None]
kk = np.clip(.5 + .5 * n2, 0, 1)[..., None]
col = (dry * kk + dry2 * (1 - kk)) * (1 - m) + green * m
col = col * (1 - m2) + dgreen * m2
dune = .5 + .5 * np.sin((np.mgrid[0:RH, 0:RS][0] * .9 + np.mgrid[0:RH, 0:RS][1] * .35 + n1 * 16 + n2 * 2.2))
ds = (desert * (1 - ss(.02, .10, slope)))[..., None]
col = col * (1 - ds * .85) + (C(214, 176, 120) * (.90 + .16 * dune[..., None])) * ds * .85
alp = ss(1700, 2400, hz + cold * 700)[..., None]
col = col * (1 - alp) + high * alp
rk = np.clip(ss(.16, .42, slope) + ss(2500, 3300, hz) * .6, 0, 1)[..., None]
col = col * (1 - rk * .8) + rock * rk * .8
bc = (np.exp(-cz / 1.3) * (slope < .05))[..., None]
col = col * (1 - bc * .7) + sand * bc * .7
# patchwork of fields in fertile lowlands
fx = np.floor((xx_ := np.mgrid[0:RH, 0:RS][1] + n1 * 9) / 8).astype(int); fy = np.floor((np.mgrid[0:RH, 0:RS][0] + n2 * 2.5) / 6).astype(int)
hs = ((fx * 73856093) ^ (fy * 19349663)) % 97 / 97.
fert = ss(.3, .55, moist) * (1 - ss(.02, .07, slope)) * (1 - ss(700, 1200, hz)) * ss(.0, .5, n1 + .3)
fc = np.where((hs < .35)[..., None], C(186, 160, 98), np.where((hs < .7)[..., None], C(126, 138, 74), C(142, 112, 78)))
col = col * (1 - fert[..., None] * .42) + fc * fert[..., None] * .42
col *= (1 + .10 * n3 + .08 * n2)[..., None]
# occlusion: darker valleys, lighter crests
occ = np.clip((hz - ni.gaussian_filter(hz, 9)) / 420, -1, 1)
col *= (1 + .26 * occ)[..., None]
# rivers
rv = ni.gaussian_filter(np.asarray(rim).astype(F) / 255, .6)[..., None] * landz[..., None]
col = col * (1 - rv * .85) + C(58, 84, 92) * rv * .85
# sea bed colour
dep = np.clip(-hz / 260, 0, 1)[..., None]
shallow, deep = C(70, 122, 124), C(20, 50, 70)
sc = shallow * (1 - dep ** .55) + deep * dep ** .55
wt = ~landz | lkz
col = np.where(wt[..., None], sc, col)
Image.fromarray((np.clip(col, 0, 1) * 255).astype(np.uint8)).save(f'{OUT}/renk.jpg', quality=88, subsampling=1)
Image.fromarray((np.clip(nrm, 0, 1) * 255).astype(np.uint8)).save(f'{OUT}/normal.jpg', quality=88, subsampling=0)

# ---- low-res data for the engine: 16-bit height + masks
GW = 768
GH = int(GW * H / W)
hg = ni.zoom(ni.gaussian_filter(h, .7), (GH / H, GW / W), order=1, mode='nearest', grid_mode=True)
u = np.clip((hg + 2000) / 8000 * 65535, 0, 65535).astype(np.uint16)
forest = np.clip(ss(.50, .90, moist) * (1 - ss(1900, 2300, hz + cold * 500)) * ss(.35, .6, .5 + .5 * n1 + .25 * n2) * (1 - fert) * (hz > 30) * ~wt, 0, 1)
fg = ni.zoom(ni.uniform_filter(forest, 4), (GH / RH, GW / RS), order=1, mode='nearest', grid_mode=True)
mg = ni.zoom(moist, (GH / RH, GW / RS), order=1, mode='nearest', grid_mode=True)
wg = ni.zoom(wt.astype(F), (GH / RH, GW / RS), order=1, mode='nearest', grid_mode=True)
A = np.stack([(u >> 8).astype(np.uint8), (u & 255).astype(np.uint8), (wg * 255).astype(np.uint8)], 2)
Image.fromarray(A).save(f'{OUT}/yukselti.png', optimize=True)
cg = ni.zoom(cold, (GH / RH, GW / RS), order=1, mode='nearest', grid_mode=True)
B = np.stack([fg, np.clip(mg / 1.2, 0, 1), cg], 2)
Image.fromarray((np.clip(B, 0, 1) * 255).astype(np.uint8)).save(f'{OUT}/maske.png', optimize=True)
json.dump(dict(lon0=LON0, lon1=LON1, lat0=LAT0, lat1=LAT1, wkm=WK, hkm=HK, gw=GW, gh=GH), open(f'{OUT}/harita.json', 'w'))
for f in sorted(os.listdir(OUT)):
    print(f, os.path.getsize(f'{OUT}/{f}') // 1024, 'KB')
if len(sys.argv) > 2:
    sh = np.clip(nrm[..., 0] * 2 - 1, -1, 1) * -.55 + np.clip(nrm[..., 1] * 2 - 1, -1, 1) * .55 + nrm[..., 2] * .75
    Image.fromarray((np.clip(col * (.35 + sh[..., None]), 0, 1) * 255).astype(np.uint8)).resize((1600, int(1600 * RH / RS))).save(sys.argv[2])

"""Builds every character / horse / weapon mesh procedurally.
Run: blender -b --factory-startup -P tools/build_models.py -- <out.json> [preview_dir] [only]"""
import sys, os, json, base64, math, time
import numpy as np
import bpy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sdf import *

argv = sys.argv[sys.argv.index('--') + 1:]
OUT = argv[0]
PREV = argv[1] if len(argv) > 1 else None
ONLY = argv[2].split(',') if len(argv) > 2 else None

# detail ids: 0 none 1 cloth 2 mail 3 lamellar 4 leather 5 hair 6 skin 7 wood 8 coat 9 steel
D = dict(none=0, cloth=1, mail=2, lam=3, leather=4, hair=5, skin=6, wood=7, coat=8, steel=9)

# ---------------------------------------------------------------- rigs
HJ = {
    'pelvis': (0, .96, 0), 'spine': (0, 1.10, 0), 'neck': (0, 1.47, -.01), 'head': (0, 1.56, .005), 'crown': (0, 1.79, .005),
    'shL': (.185, 1.415, -.01), 'elL': (.371, 1.193, -.01), 'wrL': (.538, .994, -.01), 'haL': (.602, .917, -.01),
    'hipL': (.095, .93, 0), 'knL': (.115, .51, .012), 'anL': (.12, .09, -.02), 'toL': (.135, .035, .13),
}
for k in list(HJ):
    if k.endswith('L'):
        a = HJ[k]
        HJ[k[:-1] + 'R'] = (-a[0], a[1], a[2])
Z = (0, 0, 1)
Y = (0, 1, 0)
BK = (0, 0, -1)
HB = [  # name, from, to, ref
    ('pelvis', 'pelvis', 'spine', Z), ('chest', 'spine', 'neck', Z), ('head', 'head', 'crown', Z),
    ('uaL', 'shL', 'elL', BK), ('faL', 'elL', 'wrL', BK), ('hnL', 'wrL', 'haL', BK),
    ('uaR', 'shR', 'elR', BK), ('faR', 'elR', 'wrR', BK), ('hnR', 'wrR', 'haR', BK),
    ('thL', 'hipL', 'knL', Z), ('snL', 'knL', 'anL', Z), ('ftL', 'anL', 'toL', Y),
    ('thR', 'hipR', 'knR', Z), ('snR', 'knR', 'anR', Z), ('ftR', 'anR', 'toR', Y),
]
RJ = {
    'mid': (0, 1.24, -.05), 'rump': (0, 1.24, -.72), 'chest': (0, 1.22, .62),
    'nk0': (0, 1.33, .58), 'nk1': (0, 1.66, .85), 'poll': (0, 1.95, 1.10), 'muz': (0, 1.60, 1.54),
    'tl0': (0, 1.42, -.83), 'tl1': (0, 1.10, -1.0), 'tl2': (0, .55, -1.03),
    'fsL': (.15, 1.10, .66), 'feL': (.168, .93, .50), 'fkL': (.16, .50, .53), 'ffL': (.155, .17, .505), 'fhL': (.155, .03, .56),
    'hhL': (.15, 1.20, -.52), 'hsL': (.19, .92, -.39), 'hkL': (.165, .58, -.77), 'hfL': (.16, .185, -.73), 'hoL': (.16, .03, -.665),
}
for k in list(RJ):
    if k.endswith('L') and k not in ():
        a = RJ[k]
        RJ[k[:-1] + 'R'] = (-a[0], a[1], a[2])
RB = [
    ('hind', 'mid', 'rump', Y), ('fore', 'mid', 'chest', Y), ('neck1', 'nk0', 'nk1', Y), ('neck2', 'nk1', 'poll', Y), ('head', 'poll', 'muz', Y),
    ('tail1', 'tl0', 'tl1', BK), ('tail2', 'tl1', 'tl2', BK),
]
for s in 'LR':
    RB += [('f1' + s, 'fs' + s, 'fe' + s, Z), ('f2' + s, 'fe' + s, 'fk' + s, Z), ('f3' + s, 'fk' + s, 'ff' + s, Z), ('f4' + s, 'ff' + s, 'fh' + s, Z)]
for s in 'LR':
    RB += [('h1' + s, 'hh' + s, 'hs' + s, Z), ('h2' + s, 'hs' + s, 'hk' + s, Z), ('h3' + s, 'hk' + s, 'hf' + s, Z), ('h4' + s, 'hf' + s, 'ho' + s, Z)]
HI = {b[0]: i for i, b in enumerate(HB)}
RI = {b[0]: i for i, b in enumerate(RB)}
W_R, W_L, W_S = 15, 16, 17  # human weapon bones: right item, left item, bow-string nock


class Mesh:
    def __init__(s, V, T, N, C, M, B, W):
        s.V, s.T, s.N, s.C, s.M, s.B, s.W = V, T, N, C, M, B, W

    @staticmethod
    def join(ms):
        o = 0
        T = []
        for m in ms:
            T.append(m.T + o)
            o += len(m.V)
        c = lambda k: np.concatenate([getattr(m, k) for m in ms])
        return Mesh(c('V'), np.concatenate(T), c('N'), c('C'), c('M'), c('B'), c('W'))


def decimate(V, T, target):
    if len(T) <= target:
        return V, T
    me = bpy.data.meshes.new('d')
    me.from_pydata(V.tolist(), [], T.tolist())
    ob = bpy.data.objects.new('d', me)
    bpy.context.collection.objects.link(ob)
    md = ob.modifiers.new('x', 'DECIMATE')
    md.ratio = target / len(T)
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg)
    m2 = ev.to_mesh()
    m2.calc_loop_triangles()
    nv = np.empty(len(m2.vertices) * 3, F)
    m2.vertices.foreach_get('co', nv)
    nt = np.empty(len(m2.loop_triangles) * 3, np.int32)
    m2.loop_triangles.foreach_get('vertices', nt)
    ev.to_mesh_clear()
    bpy.data.objects.remove(ob)
    bpy.data.meshes.remove(me)
    return nv.reshape(-1, 3), nt.reshape(-1, 3)


def compact(V, T):
    u, inv = np.unique(T.ravel(), return_inverse=True)
    return V[u], inv.reshape(-1, 3), u


class Layer:
    def __init__(s, name, f, lo, hi, h, share, col, detail='cloth', rough=.85, metal=0, mask=0, bones=None, wfn=None, k=5, lodmin=9):
        s.__dict__.update(locals())


def bone_weights(P, T, rig, joints, names, idx, k, side_lock):
    n = len(names)
    W = np.zeros((len(P), n))
    for j, nm in enumerate(names):
        b = rig[idx[nm]]
        d = seg_dist(P, joints[b[1]], joints[b[2]])
        w = 1 / (d + .012) ** k
        if side_lock and nm[-1] in 'LR':
            s = 1 if nm[-1] == 'L' else -1
            w *= np.clip((P[:, 0] * s + side_lock) / (2 * side_lock), 0, 1) ** 2 + 1e-9
        W[:, j] = w
    W /= W.sum(1, keepdims=True)
    return smooth_weights(W, T, 3)


def top3(W, ids):
    o = np.argsort(-W, 1)[:, :3]
    w = np.take_along_axis(W, o, 1)
    if w.shape[1] < 3:
        w = np.pad(w, ((0, 0), (0, 3 - w.shape[1])))
        o = np.pad(o, ((0, 0), (0, 3 - o.shape[1])))
    w = w / w.sum(1, keepdims=True)
    return np.asarray(ids)[o].astype(np.uint8), w


def build(layers, budgets, rig, joints, idx, side_lock, extra=None, aodist=.2):
    raw = []
    for L in layers:
        V, Q = surface_nets(L.f, L.lo, L.hi, L.h)
        if len(Q) == 0:
            print('EMPTY', L.name)
            continue
        T = np.concatenate([Q[:, [0, 1, 2]], Q[:, [0, 2, 3]]])
        raw.append((L, V, T))
    fs = [L.f for L, _, _ in raw]

    def allf(P):
        d = fs[0](P)
        for f in fs[1:]:
            d = np.minimum(d, f(P))
        return d
    out = []
    kept = []
    for L, V, T in raw:
        ins = np.zeros(len(V), bool)
        for f in fs:
            if f is not L.f:
                ins |= f(V) < -.007
        T = T[~ins[T].all(1)]
        V, T, _ = compact(V, T)
        kept.append((L, V, T))
    tot = sum(L.share for L, _, _ in kept)
    for li, b in enumerate(budgets):
        parts = []
        for L, V, T in kept:
            if li > L.lodmin:
                continue
            tg = max(int(b * L.share / tot), 12)
            v2, t2 = decimate(V, T, tg)
            v2, t2, _ = compact(v2, t2)
            d = L.f(v2)
            N = gradient(L.f, v2, max(L.h * .45, .0025) * (1 + li))
            v2 = v2 - N * np.clip(d, -.01, .01)[:, None]
            A = ao(allf, v2, N, aodist)
            col = L.col(v2, N) if callable(L.col) else np.tile(np.asarray(L.col, F), (len(v2), 1))
            C = np.concatenate([col, A[:, None]], 1)
            mk = L.mask(v2) if callable(L.mask) else np.full(len(v2), L.mask)
            M = np.stack([np.full(len(v2), L.rough), np.full(len(v2), L.metal), np.full(len(v2), D[L.detail] / 16.), mk / 4.], 1)
            if L.wfn:
                B, W = L.wfn(v2, t2)
            else:
                w = bone_weights(v2, t2, rig, joints, L.bones, idx, L.k, side_lock)
                B, W = top3(w, [idx[n] for n in L.bones])
            parts.append(Mesh(v2, t2, N, C, M, B, W))
        if extra:
            parts += extra(li)
        out.append(Mesh.join(parts))
    return out


# ---------------------------------------------------------------- hard-surface helper
def tube(pts, rad, col, bone, sides=6, flat=1.0, side=(1, 0, 0), detail='hair', rough=.7, metal=0, mask=0, ao_=None, wfn=None, cap=True):
    """Lofted tube through pts; radii may be (w, t) pairs. side = width direction."""
    pts = np.asarray(pts, F)
    n = len(pts)
    V, N, C, T = [], [], [], []
    side = np.asarray(side, F)
    for i in range(n):
        d = pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]
        d /= np.linalg.norm(d) + 1e-9
        s = side - d * (side @ d)
        s /= np.linalg.norm(s) + 1e-9
        u = np.cross(d, s)
        r = rad[i]
        w, t = r if hasattr(r, '__len__') else (r, r * flat)
        c = col[i] if hasattr(col[0], '__len__') else col
        for k in range(sides):
            a = 2 * math.pi * k / sides
            V.append(pts[i] + s * math.cos(a) * w + u * math.sin(a) * t)
            nn = s * math.cos(a) * t + u * math.sin(a) * w
            N.append(nn / (np.linalg.norm(nn) + 1e-9))
            A = ao_[i] if ao_ is not None else 1.
            C.append((*c, A))
    for i in range(n - 1):
        for k in range(sides):
            a, b = i * sides + k, i * sides + (k + 1) % sides
            T += [(a, b, a + sides), (b, b + sides, a + sides)]
    if cap:
        T += [(0, k + 1, k) for k in range(1, sides - 1)]
        o = (n - 1) * sides
        T += [(o, o + k, o + k + 1) for k in range(1, sides - 1)]
    V, N, C, T = np.array(V, F), np.array(N, F), np.array(C, F), np.array(T)
    M = np.tile(np.array([rough, metal, D[detail] / 16., mask / 4.], F), (len(V), 1))
    if wfn:
        B, W = wfn(V, T)
    else:
        B = np.zeros((len(V), 3), np.uint8)
        B[:, 0] = bone
        W = np.zeros((len(V), 3))
        W[:, 0] = 1
    # orient outward
    fn = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    if (fn * N[T[:, 0]]).sum() < 0:
        T = T[:, ::-1]
    return Mesh(V, T, N, C, M, B, W)


# ---------------------------------------------------------------- horse
def horse_trunk(P):
    p = absx(P)
    d = ell(p, (0, 1.16, -.06), (.275, .305, .66))
    d = smin(d, ell(p, (0, 1.13, .28), (.255, .35, .42)), .14)
    d = smin(d, rc(p, (0, 1.485, .40), .055, (0, 1.40, .02), .075), .14)
    d = smin(d, ell(p, (.10, 1.275, -.54), (.185, .245, .33)), .12)
    d = smin(d, rc(p, (.10, 1.34, .42), .12, (.155, 1.09, .67), .115), .13)
    d = smin(d, ell(p, (.08, 1.10, .74), (.115, .16, .11)), .08)
    d = smin(d, rc(p, (.12, 1.22, -.72), .125, (.165, .98, -.62), .10), .10)
    return d


def horse_neck(P):
    p = absx(P)
    d = rc(p, (0, 1.40, .50), .16, (0, 1.90, 1.045), .080, .72)
    d = smin(d, rc(p, (0, 1.22, .64), .185, (0, 1.78, 1.095), .083, .74), .12)
    d = smin(d, rc(p, (0, 1.52, .52), .07, (0, 1.985, 1.055), .045, .8), .08)
    return d


def horse_head(P):
    p = absx(P)
    d = rc(p, (0, 1.90, 1.165), .102, (0, 1.665, 1.455), .064, .86)
    d = smin(d, ell_rot(p, (.040, 1.805, 1.165), (.045, .125, .105), 0, -.35), .05)       # jowl
    d = smin(d, rc(p, (0, 1.965, 1.19), .050, (0, 1.70, 1.515), .034), .05)               # nasal ridge
    d = smin(d, ell(p, (0, 1.625, 1.50), (.056, .058, .066)), .05)                        # muzzle
    d = smin(d, ell(p, (0, 1.575, 1.475), (.040, .030, .045)), .03)                       # chin / lip
    d = smin(d, ell(p, (.070, 1.895, 1.235), (.028, .024, .036)), .03)                    # orbital
    d = smax(d, -ell(p, (.046, 1.642, 1.553), (.014, .020, .017)), .012)                  # nostril
    d = smax(d, -rc(p, (0, 1.600, 1.545), .0035, (.052, 1.607, 1.47), .003), .006)        # mouth line
    ear = rc(p, (.050, 2.00, 1.115), .030, (.066, 2.14, 1.125), .006, .8)
    ear = smax(ear, -rc(p, (.056, 2.04, 1.150), .016, (.068, 2.13, 1.145), .004), .01)
    return smin(d, ear, .03)


def horse_legs(P):
    p = absx(P)
    x = rc(p, (.155, 1.09, .66), .112, (.168, .93, .50), .098)
    x = smin(x, rc(p, (.168, .94, .50), .090, (.160, .56, .53), .044), .08)
    x = smin(x, ell(p, (.160, .505, .538), (.044, .060, .046)), .03)
    x = smin(x, rc(p, (.158, .48, .522), .032, (.155, .20, .503), .027), .03)
    x = smin(x, rc(p, (.158, .46, .500), .020, (.155, .20, .480), .020), .02)
    x = smin(x, ell(p, (.155, .172, .500), (.039, .043, .044)), .025)
    x = smin(x, rc(p, (.155, .165, .508), .032, (.155, .075, .552), .040), .02)
    h = rc(p, (.14, 1.16, -.50), .185, (.185, .92, -.40), .118)
    h = smin(h, rc(p, (.150, 1.10, -.68), .115, (.175, .86, -.58), .070), .10)
    h = smin(h, rc(p, (.187, .93, -.40), .115, (.166, .62, -.735), .043), .08)
    h = smin(h, rc(p, (.170, .84, -.66), .032, (.165, .64, -.805), .020), .05)
    h = smin(h, ell(p, (.165, .575, -.765), (.040, .065, .052)), .03)
    h = smin(h, rc(p, (.163, .55, -.765), .035, (.160, .21, -.728), .029), .03)
    h = smin(h, rc(p, (.163, .55, -.795), .020, (.160, .21, -.752), .021), .02)
    h = smin(h, ell(p, (.160, .185, -.732), (.040, .044, .045)), .025)
    h = smin(h, rc(p, (.160, .175, -.722), .033, (.160, .075, -.672), .040), .02)
    return x, h


def horse_body(P):
    d = smin(horse_trunk(P), horse_neck(P), .13)
    d = smin(d, horse_head(P), .05)
    a, b = horse_legs(P)
    d = smin(d, a, .07)
    d = smin(d, b, .09)
    return d


def horse_hoof(P):
    p = absx(P)
    r = 1e9
    for z, y0 in ((.575, 0), (-.648, 0)):
        q = p - np.array([.156, 0, z], F)
        t = np.clip(q[:, 1] / .085, 0, 1)
        R = .064 - .020 * t
        zc = -.026 * t
        l = np.sqrt((q[:, 0] / .93) ** 2 + ((q[:, 2] - zc) / 1.08) ** 2)
        d = np.maximum((l - R) * .9, np.abs(q[:, 1] - .043) - .043)
        r = np.minimum(r, d)
    return r


def horse_layers(barded):
    c0 = lambda c: (lambda P, N: np.tile(np.asarray(c, F), (len(P), 1)))

    def coat(P, N):
        leg = np.clip((.80 - P[:, 1]) / .35, 0, 1)
        muz = np.clip((P[:, 2] - 1.38) / .14, 0, 1)
        ear = np.clip((P[:, 1] - 2.06) / .06, 0, 1)
        dark = np.maximum(np.maximum(leg, muz * .85), ear * .6)
        L = .92 - .70 * dark
        L *= 1 + .07 * noise3(P, 6, 3) + .04 * noise3(P, 19, 5)
        belly = np.clip(-N[:, 1], 0, 1) * np.clip((P[:, 1] - .7) / .2, 0, 1)
        L = L * (1 - .18 * belly)
        c = np.stack([L, L, L], 1)
        return np.clip(c, .06, 1)
    lb = [b[0] for b in RB]
    layers = [
        Layer('body', horse_body, (-.34, .05, -1.0), (.34, 2.20, 1.62), .0115, 60, coat, 'coat', .58, 0, 1, lb, k=6),
        Layer('hoof', horse_hoof, (-.26, -.02, -.76), (.26, .12, .68), .008, 5, (.13, .11, .095), 'none', .55, 0, 0, ['f4L', 'f4R', 'h4L', 'h4R'], k=8),
        Layer('eye', lambda P: ell(absx(P), (.079, 1.893, 1.245), (.018, .019, .021)), (-.11, 1.85, 1.2), (.11, 1.93, 1.29), .005, 1.5,
              (.035, .022, .016), 'none', .08, 0, 0, ['head'], lodmin=1),
    ]

    def blanket(P):
        d = horse_trunk(P) - .017
        z = P[:, 2]
        y = P[:, 1]
        edge = np.maximum(np.abs(z + .02) - .42, 1.00 + .10 * np.cos(np.clip((z + .02) / .42, -1, 1) * 3.14159 * .5) * -1 - y)
        return smax(d, edge, .015)

    def blanket_col(P, N):
        z = np.abs(P[:, 2] + .02)
        return np.tile(v(.80, .80, .80), (len(P), 1))

    def btrim(P):
        zz = np.clip((P[:, 2] + .02) / .42, -1, 1)
        hem = 1.00 - .10 * np.cos(zz * 3.14159 * .5)
        e = np.maximum(np.abs(P[:, 2] + .02) - .42, hem - P[:, 1])
        return np.maximum(np.maximum(horse_trunk(P) - .0215, e - .004), -.030 - e)

    def blanket_mask(P):
        z = np.abs(P[:, 2] + .02)
        return np.where(z > 9, 0, 2)

    def saddle(P):
        p = absx(P)
        d = ell(p, (.05, 1.455, .10), (.17, .055, .27))
        d = smin(d, ell(p, (0, 1.545, .335), (.055, .085, .030)), .05)
        d = smin(d, ell_rot(p, (0, 1.53, -.165), (.165, .085, .030), 0, -.35), .05)
        d = smax(d, -(horse_trunk(P) - .012), .01)
        fl = np.maximum(horse_trunk(P) - .032, np.maximum(np.abs(P[:, 2] - .13) - .15, 1.12 - P[:, 1]))
        return smin(d, fl, .02)

    def straps(P):
        p = absx(P)
        t = horse_trunk(P)
        g = np.maximum(t - .012, np.abs(P[:, 2] - .20) - .035)                     # girth
        s = rc(p, (.305, 1.25, .17), .013, (.335, .90, .23), .012)
        s = np.minimum(s, torus(p, (.335, .825, .235), .060, .010, sx=.45, sz=1.0))
        s = np.minimum(s, np.abs(torus(P * 0 + p, (.335, .86, .235), .058, .011, sx=1, sz=1)) + 9)
        b = np.maximum(np.maximum(t - .016, np.abs((P[:, 1] - 1.12) + (P[:, 2] - .4) * .0) - .025), .36 - P[:, 2])  # breast collar
        r = np.maximum(np.maximum(t - .016, np.abs(P[:, 1] - 1.16 - (P[:, 2] + .4) * .25) - .020), P[:, 2] + .40)   # breeching
        return np.minimum(np.minimum(g, s), np.minimum(b, r))

    def bridle(P):
        p = absx(P)
        h = horse_head(P)
        ax = v(0, -.62, .78)
        t = (P - v(0, 1.95, 1.12)) @ ax
        band = np.minimum(np.abs(t - .335) - .013, np.abs(t - .085) - .012)
        a = np.maximum(h - .008, band)
        cheek = np.maximum(h - .008, np.maximum(np.abs((p[:, 1] - 1.80) * .78 + (p[:, 2] - 1.25) * .62) - .011, np.maximum(t - .34, .06 - t)))
        cheek = np.maximum(cheek, .03 - p[:, 0])
        bit = torus(p, (.068, 1.672, 1.455), .020, .006, sx=.35, sy=1)
        rein = rc(p, (.066, 1.66, 1.45), .007, (.135, 1.60, .98), .007)
        rein = np.minimum(rein, rc(p, (.135, 1.60, .98), .007, (.075, 1.70, .47), .007))
        return np.minimum(np.minimum(a, cheek), np.minimum(rein, bit))
    layers += [
        Layer('blanket', blanket, (-.36, .85, -.5), (.36, 1.6, .46), .010, 8, blanket_col, 'cloth', .92, 0, blanket_mask, ['hind', 'fore'], k=3),
        Layer('btrim', btrim, (-.38, .85, -.5), (.38, 1.6, .46), .008, 9, (.80, .60, .26), 'cloth', .7, .1, 0, ['hind', 'fore'], k=3, lodmin=1),
        Layer('saddle', saddle, (-.36, 1.08, -.3), (.36, 1.68, .42), .010, 9, (.30, .165, .085), 'leather', .5, 0, 0, ['hind', 'fore'], k=3),
        Layer('straps', straps, (-.42, .72, -.95), (.42, 1.5, .92), .0085, 9, (.20, .11, .06), 'leather', .55, 0, 0, ['hind', 'fore'], k=3, lodmin=1),
        Layer('bridle', bridle, (-.2, 1.5, .4), (.2, 2.1, 1.6), .0065, 9, (.17, .095, .05), 'leather', .5, 0, 0, ['fore', 'neck1', 'neck2', 'head'], k=8, lodmin=1),
    ]
    if barded:
        def bard(P):
            q = P.copy()
            q[:, 1] = np.maximum(q[:, 1], 1.02 + 0 * q[:, 1])
            aq = absx(q)
            d = smin(horse_trunk(q), rc(aq, (0, 1.40, .50), .17, (0, 1.80, .95), .115, .8), .12)
            d = smin(d, rc(aq, (.14, 1.16, -.50), .190, (.185, .92, -.40), .130), .08)
            d = smin(d, rc(aq, (.15, 1.10, .60), .125, (.168, .95, .50), .115), .08) - .035
            fold = .010 * np.sin(np.arctan2(P[:, 0], P[:, 2] + .05) * 26) * np.clip((1.1 - P[:, 1]) / .4, 0, 1)
            d = d + fold
            hem = .66 + .02 * np.sin(np.arctan2(P[:, 0], P[:, 2]) * 13)
            return smax(d, np.maximum(hem - P[:, 1], P[:, 2] * .72 + P[:, 1] * .69 - 1.93), .012)

        def bcol(P, N):
            c = np.tile(v(.80, .80, .80), (len(P), 1))
            fr = P[:, 2] > .46
            c[fr] = v(.42, .40, .37)
            return c

        def chan(P):
            h = horse_head(P)
            ax = v(0, -.62, .78)
            t = (P - v(0, 1.95, 1.12)) @ ax
            up = (P - v(0, 1.95, 1.12)) @ v(0, .78, .62)
            return smax(h - .014, np.maximum(np.maximum(.02 - t, t - .40), .035 - up), .008)
        layers += [
            Layer('bard', bard, (-.5, .60, -1.05), (.5, 1.95, 1.12), .013, 24, bcol, 'cloth', .8, 0,
                  lambda P: np.where(P[:, 2] > .46, 0, 2), ['hind', 'fore', 'neck1'], k=3),
            Layer('chanfron', chan, (-.16, 1.6, 1.0), (.16, 2.1, 1.65), .0075, 5, (.60, .58, .55), 'steel', .34, .95, 0, ['head']),
        ]
    return layers


def hair_locks(lod):
    rng = np.random.default_rng(4)
    out = []
    body = lambda P: smin(horse_neck(P), horse_trunk(P), .1)
    step = [1, 2, 4][lod]
    nb = 34
    lb = [b[0] for b in RB]
    neckb = ['fore', 'neck1', 'neck2', 'head']

    def wf(names):
        def g(V, T):
            w = bone_weights(V, T, RB, RJ, names, RI, 6, 0)
            return top3(w, [RI[n] for n in names])
        return g
    for i in range(0, nb, step):
        t = i / (nb - 1)
        c = np.array([0, 1.555 + t * .478, .47 + t * .605])
        if t > .5:
            c[1] += .012 * math.sin((t - .5) * 6.28)
        sd = 1 if rng.random() < .9 else -1
        L = (.25 + rng.random() * .10) * (1 - .30 * abs(t - .4))
        pts = [c + np.array([-.004 * sd, -.02, 0]), c + np.array([.022 * sd, .012, .004])]
        for j in range(1, 5):
            u = j / 4
            p = c + np.array([sd * (.035 + .055 * u ** .6), -L * u, -.05 * u + rng.normal() * .012])
            for _ in range(4):
                q = p[None].astype(F)
                dd = body(q)[0]
                if dd < .010:
                    p = p + gradient(body, q)[0] * (.012 - dd)
            pts.append(p)
        w = (.024 + rng.random() * .012) * (1 + .75 * (step - 1))
        r = [(w * .7, .010), (w, .013), (w * 1.05, .011), (w * .9, .009), (w * .6, .006), (.002, .002)]
        g = .30 + rng.random() * .22
        cols = [(g * .8,) * 3, (g,) * 3, (g,) * 3, (g * 1.05,) * 3, (g * 1.1,) * 3, (g * 1.2,) * 3]
        out.append(tube(pts, r, cols, 0, 4 if lod else 5, side=(0, .35, .94), detail='hair', rough=.5, mask=1, wfn=wf(neckb), ao_=[.4, .8, .85, .95, 1, 1], cap=False))
    # forelock
    if lod < 2:
        for i in range(5):
            x = (i - 2) * .013
            pts = [(x * .5, 2.04, 1.10), (x, 2.045, 1.16), (x * 1.6, 1.99, 1.225), (x * 2, 1.92, 1.272 + rng.random() * .01)]
            out.append(tube(pts, [(.015, .008), (.017, .009), (.013, .006), (.002, .002)], (.38, .38, .38), RI['head'], 4, side=(1, 0, 0), detail='hair', rough=.5, mask=1, cap=False))
    # tail
    n = [16, 8, 4][lod]
    for i in range(n):
        a = i / n * 6.283
        r0 = .024
        sp = .062 + rng.random() * .022
        ln = .78 + rng.random() * .20
        pts = []
        for j in range(7):
            u = j / 6
            cx = np.array([0, 1.43 - .06 * u - ln * u ** 1.15, -.815 - .20 * math.sin(min(u * 2.6, 1.57)) + .05 * u])
            sw = (r0 + (sp - r0) * math.sin(min(u * 1.9, 1.57)) * (1 - .45 * u * u))
            pts.append(cx + np.array([math.cos(a) * sw, 0, math.sin(a) * sw]))
        w = .020 * (16 / n) ** .7
        rr = [(w * .9, .014), (w * 1.1, .016), (w * 1.3, .015), (w * 1.3, .013), (w * 1.1, .011), (w * .8, .008), (.002, .002)]
        g = .26 + rng.random() * .2
        out.append(tube(pts, rr, (g, g, g), 0, 4 if lod else 5, side=(-math.sin(a), 0, math.cos(a)), detail='hair', rough=.5, mask=1,
                        wfn=wf(['hind', 'tail1', 'tail2']), ao_=[.6, .8, .85, .9, .95, 1, 1], cap=False))
    return out


# ---------------------------------------------------------------- human
def folds(P, amp, f=1.0, seed=1):
    q = P * np.array([1.0, .45, 1.0], F)
    return amp * (noise3(q, 13 * f, seed) + .5 * noise3(q, 29 * f, seed + 1))


def h_head(P):
    p = absx(P)
    d = ell(p, (0, 1.675, -.002), (.076, .104, .096))
    d = smin(d, ell(p, (0, 1.605, .030), (.056, .064, .066)), .045)
    d = smin(d, ell(p, (.040, 1.640, .062), (.026, .022, .026)), .025)          # cheekbone
    d = smin(d, ell(p, (0, 1.692, .080), (.054, .014, .018)), .020)              # brow
    d = smax(d, -ell(p, (.031, 1.668, .103), (.019, .012, .018)), .016)          # sockets
    d = smin(d, rc(p, (0, 1.672, .094), .0095, (0, 1.632, .117), .0135), .018)   # nose
    d = smin(d, ell(p, (.010, 1.626, .108), (.008, .007, .010)), .010)
    d = smin(d, ell(p, (0, 1.598, .096), (.022, .0055, .010)), .008)             # lips
    d = smin(d, ell(p, (0, 1.560, .078), (.022, .018, .020)), .025)              # chin
    d = smin(d, ell(p, (.078, 1.652, -.004), (.011, .030, .018)), .010)          # ear
    d = smin(d, rc(p, (0, 1.44, -.018), .062, (0, 1.60, -.004), .053), .03)
    return d


def h_torso(P, bulk=1.0):
    p = absx(P)
    d = ell(p, (0, 1.29, -.004), (.172 * bulk, .205, .122 * bulk))
    d = smin(d, rc(p, (.05, 1.435, -.015), .062, (.180, 1.405, -.012), .066), .07)
    d = smin(d, ell(p, (0, 1.09, 0), (.150 * bulk, .16, .112 * bulk)), .08)
    d = smin(d, ell(p, (0, .955, -.004), (.165, .12, .122)), .08)
    return d


def h_arm(P, r=1.0, cuff=0):
    p = absx(P)
    d = rc(p, (.180, 1.410, -.012), .066 * r, (.371, 1.193, -.012), .050 * r)
    d = smin(d, rc(p, (.371, 1.193, -.012), .050 * r, (.530, 1.004, -.010), .038 * r + cuff), .03)
    return d


def h_hand(P):
    p = absx(P)
    dr = v(.643, -.766, 0)
    a = v(.532, 1.002, -.01)
    d = rc(p, a, .030, a + dr * .045, .033)
    d = smin(d, ell(p, a + dr * .085 + v(0, 0, .004), (.036, .042, .046)), .025)
    for i in range(4):
        c = a + dr * (.108 - .004 * abs(i - 1)) + v(0, 0, -.030 + i * .021)
        d = smin(d, ell(p, c, (.021, .022, .0115)), .007)
    d = smin(d, rc(p, a + dr * .05 + v(-.010, -.004, .036), .013, a + dr * .098 + v(-.024, -.012, .034), .011), .012)
    return d


def h_skirt(P, y0, y1, r1, flare, seed=2, nf=11, amp=.018):
    y = P[:, 1]
    t = np.clip((y0 - y) / (y0 - y1), 0, 1)
    th = np.arctan2(P[:, 0], P[:, 2])
    rx = r1[0] + (flare[0] - r1[0]) * t ** .9
    rz = r1[1] + (flare[1] - r1[1]) * t ** .9
    w = 1 + (amp / rx) * t * (np.sin(th * nf + 1.3 * np.sin(th * 3 + seed)) + .4 * np.sin(th * (nf * 2 + 1) + seed))
    l = np.sqrt((P[:, 0] / (rx * w)) ** 2 + (P[:, 2] / (rz * w)) ** 2)
    d = (l - 1) * np.minimum(rx, rz) * .8
    hem = y1 + .012 * np.sin(th * nf)
    return smax(d, np.maximum(hem - y, y - y0), .02)


def h_legs(P, r=1.0):
    p = absx(P)
    d = rc(p, (.092, .95, -.004), .098 * r, (.113, .52, .008), .066 * r)
    d = smin(d, rc(p, (.113, .53, .008), .066 * r, (.119, .22, -.018), .052 * r), .04)
    return d


def h_boot(P, top=.40):
    p = absx(P)
    d = rc(p, (.114, .44, .002), .064, (.119, .12, -.022), .047)
    d = smin(d, ell(p, (.116, .33, -.022), (.058, .11, .062)), .04)
    f = rc(p, (.119, .072, -.035), .050, (.134, .043, .125), .036)
    f = smin(f, ell(p, (.137, .042, .165), (.034, .028, .045)), .03)
    d = smin(d, f, .05)
    d = np.maximum(d, -P[:, 1] + .006)
    cuff = np.maximum(np.abs(np.sqrt((p[:, 0] - .114) ** 2 + (p[:, 2] - .001) ** 2) - .066) - .009, np.abs(P[:, 1] - top) - .025)
    return np.minimum(np.maximum(d, P[:, 1] - top), cuff)


def revolve(P, ys, rs, sz=1.12, c=(0, 0, 0)):
    y = P[:, 1] - c[1]
    r = np.interp(y, ys, rs).astype(F)
    l = np.sqrt((P[:, 0] - c[0]) ** 2 + ((P[:, 2] - c[2]) / sz) ** 2)
    return np.maximum((l - r) * .75, np.maximum(ys[0] - y, y - ys[-1]))


def helmet(kind):
    if kind == 'cone':
        def f(P):
            d = revolve(P, [1.690, 1.72, 1.77, 1.82, 1.86, 1.89, 1.91, 1.985], [.098, .099, .092, .070, .042, .020, .010, .004], 1.13, (0, 0, .002))
            th = np.arctan2(P[:, 0], P[:, 2])
            d = d - .0025 * np.maximum(0, np.cos(th * 8)) ** 6 * np.clip((1.88 - P[:, 1]) / .05, 0, 1)
            rim = np.maximum(np.abs(np.sqrt(P[:, 0] ** 2 + ((P[:, 2] - .002) / 1.13) ** 2) - .098) - .009, np.abs(P[:, 1] - 1.698) - .014)
            nose = np.maximum(np.maximum(np.abs(P[:, 0]) - .009, np.abs(P[:, 2] - .122) - .006), np.maximum(1.625 - P[:, 1], P[:, 1] - 1.70))
            return np.minimum(np.minimum(d, rim), nose)
        return f
    if kind == 'kettle':
        def f(P):
            d = revolve(P, [1.690, 1.74, 1.79, 1.84, 1.87, 1.885], [.101, .099, .086, .058, .026, .003], 1.13)
            brim = revolve(P, [1.682, 1.688, 1.70, 1.706], [.150, .150, .108, .10], 1.10)
            ridge = np.maximum(np.abs(P[:, 0]) - .006, np.maximum(revolve(P, [1.690, 1.74, 1.79, 1.84, 1.87, 1.895], [.107, .105, .092, .065, .034, .003], 1.13), 0) - .001)
            return np.minimum(np.minimum(d, brim), ridge)
        return f
    if kind == 'bork':
        def f(P):
            y = P[:, 1]
            q = P.copy()
            q[:, 2] += np.clip(y - 1.86, 0, 1) ** 1.5 * 2.2
            d = revolve(q, [1.685, 1.75, 1.85, 1.95, 1.99], [.099, .100, .088, .080, .060], 1.10)
            d = d + folds(P, .003, 1.2, 9)
            back = rc(P, (0, 1.93, -.09), .055, (0, 1.70, -.165), .045)
            band = np.maximum(np.abs(np.sqrt(P[:, 0] ** 2 + (P[:, 2] / 1.10) ** 2) - .099) - .010, np.abs(y - 1.705) - .024)
            return np.minimum(smin(d, back, .05), band)
        return f
    if kind == 'turban':
        def f(P):
            d = ell(P, (0, 1.765, -.004), (.088, .085, .096))
            for i, (y, R, r, t) in enumerate([(1.712, .084, .031, .16), (1.738, .088, .034, -.20), (1.768, .080, .033, .10), (1.752, .086, .030, .32)]):
                d = smin(d, torus(P, (0, y, 0), R, r, 1, 1.1, 1, t), .008)
            d = d + folds(P, .003, 1.6, 14)
            return smin(d, rc(P, (-.02, 1.70, -.115), .024, (-.05, 1.50, -.150), .018, 1), .02)
        return f
    if kind == 'fur':
        def f(P):
            d = revolve(P, [1.70, 1.76, 1.82, 1.87, 1.90, 1.93], [.095, .093, .070, .040, .020, .006], 1.12)
            return d
        return f
    if kind == 'wrap':
        def f(P):
            d = ell(P, (0, 1.700, -.010), (.089, .097, .108)) + folds(P, .004, 1.3, 7)
            d = np.maximum(d, 1.68 - P[:, 1] - np.clip(-P[:, 2], 0, .1) * .8)
            return smin(d, rc(P, (0, 1.68, -.11), .025, (.03, 1.52, -.135), .02), .03)
        return f


def aventail(P):
    y = P[:, 1]
    t = np.clip((1.70 - y) / .27, 0, 1)
    R = .097 + .068 * t ** 1.7
    l = np.sqrt((P[:, 0] / (1 + .35 * t * t)) ** 2 + ((P[:, 2] + .004) / 1.12) ** 2)
    d = (l - R) * .8
    th = np.abs(np.arctan2(P[:, 0], P[:, 2]))
    face = np.maximum((th - .74) * .11, 1.560 - y)
    return smax(smax(d, np.maximum(y - 1.70, 1.425 - y), .01), -np.maximum(face, -9), .012)


SK = (.70, .52, .40)
VAR = {
    'sipahi': dict(helm='cone', hc=(.62, .61, .60), av=True, armor='lam', ac=(.55, .52, .48), alen=.74, skirt=(.47, .24, .22), pads=True, beard=(.10, .07, .05), quiver=False, plume=True),
    'bey': dict(helm='cone', hc=(.80, .66, .36), av=True, armor='lam', ac=(.62, .52, .34), alen=.72, skirt=(.42, .26, .24), pads=True, beard=(.09, .06, .045), quiver=True, plume=True, gold=True),
    'okcu': dict(helm='bork', hc=(.86, .84, .78), av=False, armor=None, skirt=(.46, .25, .23), beard=(.13, .085, .055), quiver=True, bracer=True),
    'azap': dict(helm='turban', hc=(.84, .82, .76), av=False, armor='mail', ac=(.47, .47, .48), alen=.80, skirt=(.50, .24, .22), beard=(.11, .08, .06), quiver=False),
    'bizans': dict(helm='kettle', hc=(.56, .56, .56), av=True, armor='scale', ac=(.52, .47, .38), alen=.98, skirt=(.56, .22, .20), pads=True, beard=(.17, .11, .07), quiver=False, pter=True),
    'mogol': dict(helm='fur', hc=(.40, .33, .26), av=False, armor='lamc', ac=(.33, .25, .19), alen=.58, skirt=(.42, .26, .24), pads=True, beard=None, quiver=True, furbrim=True),
    'haydut': dict(helm='wrap', hc=(.36, .29, .23), av=False, armor=None, skirt=(.60, .22, .20), beard=(.09, .065, .05), quiver=False, vest=True),
}


def human_layers(c):
    gold = c.get('gold')
    U = ['pelvis', 'chest', 'head', 'uaL', 'faL', 'uaR', 'faR']
    arms = ['uaL', 'faL', 'hnL', 'uaR', 'faR', 'hnR', 'chest']
    legs = ['pelvis', 'thL', 'snL', 'ftL', 'thR', 'snR', 'ftR']

    def skin(P, N):
        k = 1 + .06 * noise3(P, 22, 1)
        col = np.array(SK, F)[None] * k[:, None]
        ch = np.exp(-(((np.abs(P[:, 0]) - .042) / .022) ** 2 + ((P[:, 1] - 1.632) / .022) ** 2)) * (P[:, 2] > .03)
        nz = np.exp(-((P[:, 0] / .016) ** 2 + ((P[:, 1] - 1.632) / .016) ** 2)) * (P[:, 2] > .09)
        col = col * (1 - np.stack([.04 * (ch + nz), .20 * (ch + nz), .22 * (ch + nz)], 1))
        br = np.exp(-(((np.abs(P[:, 0]) - .032) / .022) ** 4 + ((P[:, 1] - 1.692 + .1 * (np.abs(P[:, 0]) - .03)) / .0068) ** 2)) * (P[:, 2] > .05)
        lp = np.exp(-((P[:, 0] / .026) ** 4 + ((P[:, 1] - 1.598) / .007) ** 2)) * (P[:, 2] > .07)
        col = col * (1 - br[:, None] * .82) * (1 - lp[:, None] * np.array([.18, .42, .42], F))
        return col

    def skirt_w(V, T):
        x = V[:, 0]
        low = np.clip((.99 - V[:, 1]) / .22, 0, 1)
        low = low * low * (3 - 2 * low) * .95
        l = np.clip((x + .11) / .22, 0, 1)
        l = l * l * (3 - 2 * l)
        sh = np.clip((.52 - V[:, 1]) / .3, 0, .35)
        W = np.stack([1 - low, low * l * (1 - sh), low * (1 - l) * (1 - sh), low * l * sh, low * (1 - l) * sh], 1)
        W = smooth_weights(W, T, 1)
        return top3(W, [HI['pelvis'], HI['thL'], HI['thR'], HI['snL'], HI['snR']])

    def cloth_col(P, N):
        k = 1 + .10 * noise3(P, 9, 4) + .05 * noise3(P, 40, 6)
        dirt = np.clip((.75 - P[:, 1]) / .5, 0, 1) * .25
        L = .80 * k * (1 - dirt)
        tr = np.abs(P[:, 0]) < .012
        col = np.stack([L, L, L * (1 - dirt * .3)], 1)
        if gold:
            pass
        return col
    ly = []
    ly.append(Layer('head', h_head, (-.11, 1.42, -.13), (.11, 1.80, .15), .0058, 12, skin, 'skin', .55, 0, 0, ['chest', 'head'], k=6))
    ly.append(Layer('eyes', lambda P: ell(absx(P), (.031, 1.667, .0835), (.0125, .0095, .0100)), (-.05, 1.64, .06), (.05, 1.69, .10), .003, 1,
                    lambda P, N: np.where(((np.abs(P[:, 0]) - .031) ** 2 + (P[:, 1] - 1.667) ** 2 < .0052 ** 2)[:, None], v(.05, .03, .02), v(.80, .77, .72)), 'none', .15, 0, 0, ['head'], lodmin=0))
    if c['beard']:
        def beard(P):
            p = absx(P)
            d = h_head(P) - .011
            reg = np.maximum(P[:, 1] - (1.618 + .9 * np.clip(p[:, 0] - .035, 0, .05)), .012 - P[:, 2])
            reg = np.maximum(reg, -ell(p, (0, 1.598, .115), (.021, .0085, .03)))
            d = smax(d, reg, .012)
            d = smin(d, ell(p, (0, 1.535, .078), (.040, .050, .032)), .03)
            m = rc(p, (.003, 1.6125, .116), .0085, (.043, 1.592, .088), .006)
            return smin(d, m, .006) - .0015 * noise3(P * np.array([1, .35, 1], F), 130, 2)
        ly.append(Layer('beard', beard, (-.1, 1.46, -.02), (.1, 1.68, .15), .0052, 6, lambda P, N: np.array(c['beard'], F)[None] * (1 + .5 * noise3(P * np.array([1, .3, 1], F), 90, 3))[:, None], 'hair', .75, 0, 0, ['chest', 'head'], k=8))
    # headgear
    hd = {'cone': 'steel', 'kettle': 'steel', 'bork': 'cloth', 'turban': 'cloth', 'fur': 'leather', 'wrap': 'cloth'}[c['helm']]
    met = 1.0 if hd == 'steel' else 0
    ly.append(Layer('helm', helmet(c['helm']), (-.20, 1.48, -.24), (.20, 2.0, .20), .0062, 10, lambda P, N: np.array(c['hc'], F)[None] * (1 + .08 * noise3(P, 30, 8))[:, None], hd, .36 if met else .9, met, 0, ['head']))
    if c.get('furbrim'):
        fb = lambda P: torus(P, (0, 1.712, 0), .090, .030, 1, 1.12, 1) - .004 * noise3(P, 110, 3)
        flap = lambda P: smin(fb(P), rc(absx(P), (.085, 1.70, -.01), .028, (.085, 1.57, .005), .020) - .003 * noise3(P, 110, 3), .02)
        ly.append(Layer('fur', flap, (-.15, 1.52, -.16), (.15, 1.77, .16), .0062, 6, (.30, .215, .145), 'hair', .95, 0, 0, ['head']))
    if c['av']:
        ly.append(Layer('aventail', aventail, (-.24, 1.40, -.21), (.24, 1.72, .20), .0068, 7, (.46, .46, .47), 'mail', .42, .9, 0, ['chest', 'head'], k=5))
    # body cloth
    def torso(P):
        return smin(h_torso(P), h_arm(P, 1.06, .006), .05) + folds(P, .0045)
    ly.append(Layer('torso', torso, (-.62, .82, -.18), (.62, 1.53, .18), .0085, 20, cloth_col, 'cloth', .9, 0, 1, U, k=6))
    coll = lambda P: torus(P, (0, 1.478, -.012), .064, .017, 1.05, 1.0, 1.1)
    ly.append(Layer('collar', coll, (-.1, 1.44, -.1), (.1, 1.51, .08), .006, 2, (.80, .74, .62), 'cloth', .9, 0, 0, ['chest'], lodmin=0))
    ly.append(Layer('hands', h_hand, (-.68, .84, -.08), (.68, 1.05, .08), .0055, 8, skin if not c.get('gold') else (.24, .13, .07), 'skin', .6, 0, 0, ['faL', 'hnL', 'faR', 'hnR'], k=8))
    if c.get('bracer') or c['armor']:
        br = lambda P: np.maximum(np.maximum(h_arm(P, 1.06, .012), np.abs((absx(P) - v(.47, 1.075, -.01)) @ v(.643, -.766, 0)) - .062), -9)
        ly.append(Layer('bracer', br, (-.58, .95, -.08), (.58, 1.2, .08), .0065, 4, (.62, .60, .57) if c['armor'] and c['armor'] != 'mail' else (.25, .14, .075),
                        'steel' if c['armor'] and c['armor'] != 'mail' else 'leather', .38 if c['armor'] and c['armor'] != 'mail' else .6, .9 if c['armor'] and c['armor'] != 'mail' else 0, 0, ['faL', 'faR'], lodmin=1))
    s = c['skirt']
    sk = lambda P: h_skirt(P, 1.03, s[0], (.158, .120), (s[1], s[2])) + folds(P, .003, 1, 5)
    ly.append(Layer('skirt', sk, (-.33, s[0] - .05, -.31), (.33, 1.06, .31), .0095, 16, cloth_col, 'cloth', .9, 0, 1, None, skirt_w))
    if gold or c['helm'] in ('cone', 'bork'):
        hemf = lambda P: np.maximum(sk(P) - .004, P[:, 1] - s[0] - .040)
        ly.append(Layer('hem', hemf, (-.33, s[0] - .05, -.31), (.33, s[0] + .08, .31), .0085, 5, (.80, .60, .26), 'cloth', .7, .1, 0, None, skirt_w, lodmin=1))
    ly.append(Layer('legs', h_legs, (-.24, .15, -.13), (.24, 1.06, .13), .009, 8, (.34, .27, .21) if not gold else (.30, .10, .08), 'cloth', .92, 0, 0, legs, k=6))
    ly.append(Layer('boots', h_boot, (-.21, -.01, -.12), (.21, .45, .23), .0068, 10, (.26, .15, .085), 'leather', .6, 0, 0, ['thL', 'snL', 'ftL', 'thR', 'snR', 'ftR'], k=7))
    bo = .034 if (c['armor'] and c['alen'] < .95) else (.022 if c['armor'] else .013)
    belt = lambda P: np.maximum(h_skirt(P, 1.2, .9, (.150, .116), (.176, .138), amp=0) - bo, np.abs(P[:, 1] - 1.035) - .026)
    ly.append(Layer('belt', belt, (-.22, .99, -.2), (.22, 1.08, .2), .007, 4, (.82, .62, .26) if gold else (.22, .12, .065), 'leather', .5, .2 if gold else 0, 0, ['pelvis'], lodmin=1))
    # armour
    ar = c['armor']
    if ar:
        bulk = 1.0
        al = c['alen']

        def armor(P):
            d = h_torso(P, 1.06) - .016
            if al < .95:
                lowk = h_skirt(P, 1.05, al, (.176, .138), (.176 + (1 - al) * .20, .138 + (1 - al) * .22), 5, 9, .008) - .012
                d = smin(np.maximum(d, .98 - P[:, 1]), lowk, .02)
            else:
                d = np.maximum(d, al - P[:, 1])
            sl = np.maximum(h_arm(P, 1.12) - .014, np.abs(P[:, 0]) - (.30 if ar == 'mail' else .235))
            d = smin(d, sl, .03)
            d = d + folds(P, .0025, .6, 31)
            return np.maximum(d, P[:, 1] - 1.485)

        def acol(P, N):
            k = 1 + .10 * noise3(P, 26, 11)
            col = np.array(c['ac'], F)[None] * k[:, None]
            return col

        def aw(V, T):
            w1 = bone_weights(V, T, HB, HJ, U, HI, 6, 0.0)
            B, W = top3(w1, [HI[n] for n in U])
            m = V[:, 1] < 1.03
            if al < .95 and m.any():
                B2, W2 = skirt_w(V, T)
                B[m], W[m] = B2[m], W2[m]
            return B, W
        dt = {'lam': 'lam', 'scale': 'lam', 'lamc': 'lam', 'mail': 'mail'}[ar]
        ly.append(Layer('armor', armor, (-.36, al - .05, -.30), (.36, 1.52, .30), .0085, 22, acol, dt, .44 if ar != 'lamc' else .62, .88 if ar != 'lamc' else .1, 0, None, aw))
        if c.get('pads'):
            def pads(P):
                p = absx(P)
                q = p - v(.215, 1.40, -.012)
                a = q @ v(.643, -.766, 0)
                rr = np.sqrt(np.maximum((q ** 2).sum(1) - a * a, 0))
                R = .088 - .10 * np.clip(a, -.04, .2) * .2 + .006 * np.clip((a - .10) / .04, 0, 1)
                d = np.maximum((rr - R) * .8, np.abs(a - .045) - .095)
                return smax(d, -(h_arm(P, 1.0) + .008) * 0 - 9, .01)
            ly.append(Layer('pads', pads, (-.40, 1.20, -.13), (.40, 1.55, .12), .0078, 8, acol, 'lam', .42 if ar != 'lamc' else .6, .85 if ar != 'lamc' else .1, 0, ['chest', 'uaL', 'uaR'], k=5))
    if c.get('pter'):
        def pt(P):
            d = h_skirt(P, 1.0, .76, (.172, .134), (.215, .185), amp=0) - .006
            th = np.arctan2(P[:, 0], P[:, 2])
            return np.maximum(d, (.32 - np.abs(np.sin(th * 9))) * .03 * (P[:, 1] < .96) - .0)
        ly.append(Layer('pter', pt, (-.27, .73, -.25), (.27, 1.01, .25), .0085, 7, (.60, .48, .34), 'leather', .7, 0, 0, None, skirt_w))
    if c.get('vest'):
        def vest(P):
            d = h_torso(P, 1.04) - .013 + folds(P, .005, 1.5, 21)
            d = np.maximum(d, np.maximum(.93 - P[:, 1] + .03 * noise3(P, 14, 3), np.abs(P[:, 0]) - .205))
            op = np.maximum(np.abs(P[:, 0]) - .045 - .1 * np.clip(P[:, 1] - 1.15, 0, .4), -P[:, 2])
            return smax(d, -op, .01)
        ly.append(Layer('vest', vest, (-.25, .88, -.18), (.25, 1.52, .18), .0085, 10, (.33, .235, .16), 'hair', .95, 0, 0, U, k=6))
    if c.get('quiver'):
        def quiver(P):
            a, b = v(-.185, 1.00, -.065), v(-.235, .60, -.155)
            d = rc(P, a, .050, b, .034)
            return np.maximum(d, (P - a) @ v(.12, .96, .22) - .012)
        ly.append(Layer('quiver', quiver, (-.32, .52, -.24), (-.10, 1.08, .02), .0075, 4, (.36, .11, .07) if gold else (.30, .175, .10), 'leather', .6, 0, 0, ['pelvis'], lodmin=1))
    return ly


def human_extra(c):
    def g(lod):
        o = []
        rng = np.random.default_rng(7)
        if c.get('quiver') and lod < 2:
            a, d = v(-.185, 1.00, -.065), v(.12, .96, .22)
            for i in range(9 if lod == 0 else 4):
                q = a + v(rng.normal() * .015, 0, rng.normal() * .015)
                o.append(tube([q, q + d * .13], [.0035, .0035], (.62, .50, .34), HI['pelvis'], 4, detail='wood'))
                for s in ((1, 0, 0), (0, 0, 1)):
                    o.append(tube([q + d * .055, q + d * .075, q + d * .135, q + d * .14], [(.003, .001), (.012, .001), (.012, .001), (.003, .001)], (.82, .80, .74), HI['pelvis'], 4, side=s, detail='none', cap=False))
        # sword scabbard, left hip
        if lod < 2:
            p = [(.175, 1.00, .05), (.20, .86, -.06), (.215, .70, -.19), (.21, .55, -.34)]
            o.append(tube(p, [(.024, .011), (.026, .011), (.026, .011), (.018, .008)], (.17, .085, .055) if not c.get('gold') else (.36, .07, .05), HI['pelvis'], 6, side=(0, .7, .7), detail='leather', rough=.45))
            o.append(tube([(.171, 1.02, .068), (.176, 1.0, .047)], [(.028, .014), (.028, .014)], (.78, .60, .28), HI['pelvis'], 6, side=(0, .7, .7), detail='steel', rough=.35, metal=.9))
        if c.get('plume') and lod < 2:
            for i in range(9 if lod == 0 else 5):
                a = rng.random() * 6.28
                pts = [(0, 1.975, .002)]
                for j in range(1, 5):
                    u = j / 4
                    pts.append((math.cos(a) * .035 * u + rng.normal() * .003, 1.975 + .055 * math.sin(u * 2.2) - .13 * u * u, .002 + math.sin(a) * .03 * u - .10 * u * u))
                o.append(tube(pts, [(.004, .003), (.011, .006), (.013, .006), (.010, .005), (.002, .002)], (.62, .09, .06), HI['head'], 4, detail='hair', rough=.8, cap=False))
        return o
    return g


# ---------------------------------------------------------------- weapons (single-bone meshes)
def weapons():
    out = {}
    steel, wood, gold_, lea = (.74, .74, .75), (.42, .28, .17), (.80, .62, .30), (.20, .11, .07)
    J = Mesh.join

    def sword(b, curved=True):
        pts, r = [], []
        n = 13
        for i in range(n):
            u = i / (n - 1)
            z = -(.16 * u ** 2.3) if curved else 0
            pts.append((0, .075 + u * .80, z))
            w = (.0185 - .004 * u + (.007 * math.exp(-((u - .80) / .12) ** 2) if curved else 0)) if u < .93 else .0125 * (1 - u) / .07 + .001
            r.append((w, .0034 * (1 - .55 * u)))
        bl = tube(pts, r, steel, b, 4, side=(0, 0, 1), detail='steel', rough=.20, metal=1)
        gr = tube([(0, -.055, .004), (0, -.02, 0), (0, .02, 0), (0, .06, 0)], [(.013, .010), (.0155, .012), (.0155, .012), (.013, .010)], lea, b, 6, side=(0, 0, 1), detail='leather', rough=.6)
        gd = tube([(0, .066, -.075), (0, .068, -.02), (0, .068, .02), (0, .066, .075)], [.007, .0095, .0095, .007], gold_, b, 6, detail='steel', rough=.35, metal=1)
        pm = tube([(0, -.078, .020), (0, -.064, .010), (0, -.050, .002)], [.010, .018, .013], gold_, b, 6, detail='steel', rough=.35, metal=1)
        return J([bl, gr, gd, pm])
    out['kilic'] = [sword(W_R), None]
    out['kilicduz'] = [sword(W_R, False), None]

    def pole(b, back, fwd, r, head):
        sh = tube([(0, -back, 0), (0, 0, 0), (0, fwd * .5, 0), (0, fwd, 0)], [r * .9, r, r * .95, r * .75], wood, b, 6, detail='wood', rough=.7)
        hd = tube([(0, fwd - .10, 0), (0, fwd - .01, 0), (0, fwd + .04, 0), (0, fwd + .10, 0), (0, fwd + head, 0)], [(r * 1.25, r * 1.25), (r * 1.1, r * 1.1), (.022, .008), (.026, .007), (.001, .001)], steel, b, 6, side=(0, 0, 1), detail='steel', rough=.28, metal=1)
        return [sh, hd]
    out['mizrak'] = [J(pole(W_R, .85, 1.35, .0145, .26)), None]
    ln = pole(W_R, .95, 2.05, .0165, .28)
    pn = [tube([(0, 1.86, 0), (0, 1.62, 0)], [(.001, .001), (.001, .001)], steel, W_R, 3)]
    out['kargi'] = [J(ln), None]

    def bow(b, s):
        up = []
        for sgn in (1, -1):
            P = [(0, 0, 0), (0, .07, .004), (0, .20, -.045), (0, .36, -.10), (0, .50, -.115), (0, .58, -.085), (0, .635, -.040)]
            R = [(.014, .015), (.013, .014), (.019, .008), (.019, .007), (.015, .007), (.010, .007), (.006, .006)]
            C = [lea, lea, (.36, .16, .08), (.42, .20, .10), (.36, .16, .08), (.62, .50, .34), (.70, .60, .44)]
            up.append(tube([(x, y * sgn, z) for x, y, z in P], R, C, b, 6, side=(1, 0, 0), detail='wood', rough=.42))
        for sgn in (1, -1):
            def wf(V, T):
                B = np.zeros((len(V), 3), np.uint8)
                m = np.abs(V[:, 1]) < .3
                B[:, 0] = np.where(m, s, b)
                W = np.zeros((len(V), 3))
                W[:, 0] = 1
                return B, W
            up.append(tube([(0, .625 * sgn, -.052), (0, 0, -.165)], [.0022, .0022], (.82, .76, .62), b, 3, detail='none', wfn=wf, cap=False))
        return J(up)
    out['yay'] = [bow(W_L, W_S), None]
    out['ok_el'] = [J([tube([(0, 0, 0), (0, 0, .80)], [.0042, .0042], (.62, .48, .30), W_S, 4, side=(1, 0, 0), detail='wood'),
                       tube([(0, 0, .79), (0, 0, .81), (0, 0, .85)], [(.006, .004), (.010, .003), (.001, .001)], steel, W_S, 4, side=(1, 0, 0), detail='steel', rough=.3, metal=1),
                       tube([(0, 0, .02), (0, 0, .05), (0, 0, .14), (0, 0, .16)], [(.003, .001), (.014, .001), (.012, .001), (.003, .001)], (.85, .82, .76), W_S, 4, side=(1, 0, 0), detail='none')]), None]

    def disc(b, R, bow_, rows, sides, kite=False):
        V, N, C, M, T = [], [], [], [], []
        for f in (0, 1):
            for i in range(rows + 1):
                u = i / rows
                for k in range(sides):
                    a = 6.28318 * k / sides
                    x, y = math.cos(a) * u * R, math.sin(a) * u * R
                    if kite:
                        x *= .80
                        y = y * 1.15 if y > 0 else y * (1.15 + .95 * (1 - abs(math.cos(a)) ** 2))
                    z = bow_ * (1 - u * u) if not kite else bow_ * (1 - (x / (R * .8)) ** 2)
                    V.append((x, y, z + (0 if f == 0 else -.012)))
                    nn = np.array([2 * bow_ * x / R / R, 2 * bow_ * y / R / R if not kite else 0, 1.0]) * (1 if f == 0 else -1)
                    N.append(nn / np.linalg.norm(nn))
                    boss = u < .24 and not kite
                    rim = u > .93
                    cross = kite and (abs(x) < .028 or abs(y - .05) < .028)
                    if f:
                        c, m = (.30, .20, .12, .6), (.8, 0, D['wood'] / 16., 0)
                    elif boss or rim:
                        c, m = (.72, .60, .36, 1), (.36, .95, D['steel'] / 16., 0)
                    elif cross:
                        c, m = (.86, .74, .42, 1), (.5, .3, D['none'] / 16., 0)
                    else:
                        ring = int(u * 10) % 3 == 0 and not kite
                        L = .62 if ring else .82
                        c, m = (L, L, L, 1), (.62, 0, D['leather'] / 16., .25)
                    if boss:
                        V[-1] = (x, y, z + (.035 * (1 - (u / .24) ** 2) + .006) * (1 if f == 0 else 0) - .012 * f)
                    C.append(c)
                    M.append(m)
            o = f * (rows + 1) * sides
            for i in range(rows):
                for k in range(sides):
                    a, b2 = o + i * sides + k, o + i * sides + (k + 1) % sides
                    t = [(a, a + sides, b2), (b2, a + sides, b2 + sides)]
                    T += t if f == 0 else [x[::-1] for x in t]
        n1 = (rows + 1) * sides
        for k in range(sides):
            a, b2 = rows * sides + k, rows * sides + (k + 1) % sides
            T += [(a, a + n1, b2), (b2, a + n1, b2 + n1)]
        V = np.array(V, F)
        B = np.zeros((len(V), 3), np.uint8)
        B[:, 0] = b
        W = np.zeros((len(V), 3))
        W[:, 0] = 1
        return Mesh(V, np.array(T), np.array(N, F), np.array(C, F), np.array(M, F), B, W)
    out['kalkan'] = [disc(W_L, .315, .075, 9, 22), disc(W_L, .315, .075, 5, 10)]
    out['kalkanuzun'] = [disc(W_L, .36, .07, 9, 22, True), disc(W_L, .36, .07, 5, 10, True)]
    ax = [tube([(0, -.32, 0), (0, .42, 0)], [.013, .013], wood, W_R, 6, detail='wood'),
          tube([(0, .36, -.03), (0, .36, .02), (0, .365, .08), (0, .37, .13)], [(.030, .014), (.030, .013), (.045, .006), (.085, .001)], steel, W_R, 4, side=(0, 1, 0), detail='steel', rough=.3, metal=1)]
    out['balta'] = [J(ax), None]
    # banner staff
    tug = [tube([(0, -1.0, 0), (0, 2.2, 0)], [.018, .015], wood, W_R, 6, detail='wood'),
           tube([(0, 2.18, 0), (0, 2.26, 0), (0, 2.31, 0), (0, 2.42, 0)], [.018, .042, .034, .002], gold_, W_R, 8, detail='steel', rough=.3, metal=1)]
    rng = np.random.default_rng(1)
    for i in range(12):
        a = i / 12 * 6.28
        tug.append(tube([(math.cos(a) * .03, 2.18, math.sin(a) * .03), (math.cos(a) * .07, 2.10, math.sin(a) * .07), (math.cos(a) * .06, 1.92 - rng.random() * .07, math.sin(a) * .06)], [(.012, .008), (.018, .009), (.002, .002)], (.14, .09, .07), W_R, 4, side=(-math.sin(a), 0, math.cos(a)), detail='hair', cap=False))
    out['tug'] = [J(tug), None]
    return out


# ---------------------------------------------------------------- output
def pack(m):
    lo, hi = m.V.min(0), m.V.max(0)
    ext = np.maximum(hi - lo, 1e-6)
    P = np.round((m.V - lo) / ext * 65535).astype(np.uint16)
    N = np.round(np.clip(m.N, -1, 1) * 127).astype(np.int8)
    C = np.round(np.clip(m.C, 0, 1) * 255).astype(np.uint8)
    M = np.round(np.clip(m.M, 0, 1) * 255).astype(np.uint8)
    w = np.round(m.W * 255).astype(int)
    w[:, 0] += 255 - w.sum(1)
    W = np.clip(w, 0, 255).astype(np.uint8)
    b = lambda a: base64.b64encode(a.tobytes()).decode()
    pad = lambda a: np.concatenate([a, np.zeros((len(a), 1), a.dtype)], 1)
    return dict(n=len(m.V), t=len(m.T), lo=lo.tolist(), ext=ext.tolist(), p=b(pad(P)), nr=b(pad(N)), c=b(C), m=b(M), bi=b(pad(m.B)), bw=b(pad(W)), i=b(m.T.astype(np.uint16)))


def preview(name, m, path, dist, cz):
    sc = bpy.context.scene
    me = bpy.data.meshes.new(name)
    me.from_pydata([(a, -c, b) for a, b, c in m.V.tolist()], [], m.T.tolist())
    ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    tint = np.ones((len(m.V), 3), F)
    mk = np.round(m.M[:, 3] * 4)
    tint[mk == 1] = v(.45, .24, .13) if 'at' in name[:3] else v(.55, .10, .08)
    tint[mk == 2] = v(.55, .08, .07)
    col = np.concatenate([(m.C[:, :3] * tint) ** 2.2 * m.C[:, 3:4], np.ones((len(m.V), 1))], 1)
    ca.data.foreach_set('color', col.astype(F).ravel())
    ob = bpy.data.objects.new(name, me)
    sc.collection.objects.link(ob)
    mat = bpy.data.materials.new('m')
    mat.use_nodes = True
    nt = mat.node_tree
    bs = nt.nodes['Principled BSDF']
    vc = nt.nodes.new('ShaderNodeVertexColor')
    vc.layer_name = 'Col'
    nt.links.new(vc.outputs[0], bs.inputs['Base Color'])
    bs.inputs['Roughness'].default_value = .6
    me.materials.append(mat)
    me.normals_split_custom_set_from_vertices([(a, -c, b) for a, b, c in m.N.tolist()])
    for i, ang in enumerate((35, 90, 205)):
        a = math.radians(ang)
        cam = bpy.data.objects.new('c', bpy.data.cameras.new('c'))
        cam.data.lens = 60
        sc.collection.objects.link(cam)
        cam.location = (math.sin(a) * dist, -math.cos(a) * dist, cz + .25)
        from mathutils import Vector
        cam.rotation_euler = (Vector((0, 0, cz)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
        sc.camera = cam
        sc.render.filepath = os.path.join(path, f'{name}_{i}.png')
        bpy.ops.render.render(write_still=True)
        bpy.data.objects.remove(cam)
    bpy.data.objects.remove(ob)


def main():
    t0 = time.time()
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    if PREV:
        os.makedirs(PREV, exist_ok=True)
        sc = bpy.context.scene
        sc.render.engine = 'CYCLES'
        sc.cycles.samples = 24
        sc.cycles.use_denoising = False
        sc.render.resolution_x, sc.render.resolution_y = 560, 640
        w = bpy.data.worlds.new('w')
        w.use_nodes = True
        w.node_tree.nodes['Background'].inputs[0].default_value = (.55, .62, .72, 1)
        w.node_tree.nodes['Background'].inputs[1].default_value = .7
        sc.world = w
        s = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN'))
        s.data.energy = 3.5
        s.rotation_euler = (.8, .2, .7)
        sc.collection.objects.link(s)
    res = {}
    if os.path.exists(OUT) and ONLY:
        res = json.load(open(OUT))['meshes']
    for name, b in (('at', 0), ('atzirh', 1)):
        if ONLY and name not in ONLY:
            continue
        ms = build(horse_layers(b), [9000, 2600, 700] if not b else [10500, 3000, 800], RB, RJ, RI, .10, hair_locks, .35)
        print(name, [len(m.T) for m in ms], round(time.time() - t0, 1), flush=True)
        res[name] = [pack(m) for m in ms]
        if PREV:
            preview(name, ms[0], PREV, 7.2, 1.1)
    for name, c in VAR.items():
        if ONLY and name not in ONLY:
            continue
        bud = [7600, 2000, 560] if name != 'bey' else [13000, 2600, 600]
        ms = build(human_layers(c), bud, HB, HJ, HI, .03, human_extra(c), .16)
        print(name, [len(m.T) for m in ms], round(time.time() - t0, 1), flush=True)
        res[name] = [pack(m) for m in ms]
        if PREV:
            preview(name, ms[0], PREV, 4.6, 1.0)
    if not ONLY or 'silah' in ONLY:
        for k, ms in weapons().items():
            res[k] = [pack(m) for m in ms if m]
            if PREV and k in ('kilic', 'yay', 'kalkan', 'kalkanuzun'):
                preview(k, ms[0], PREV, 2.6, .2)
    rig = dict(human=dict(joints=HJ, bones=[list(b) for b in HB]), horse=dict(joints=RJ, bones=[list(b) for b in RB]))
    json.dump(dict(rig=rig, meshes=res), open(OUT, 'w'))
    print('done', os.path.getsize(OUT) // 1024, 'KB', round(time.time() - t0, 1), 's')


main()

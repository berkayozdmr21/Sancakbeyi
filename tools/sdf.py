"""Signed-distance modelling helpers: primitives, surface-nets mesher, AO, skin weights."""
import numpy as np

F = np.float32


def v(*a):
    return np.array(a, dtype=F)


def smin(a, b, k):
    if k <= 0:
        return np.minimum(a, b)
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def smax(a, b, k):
    return -smin(-a, -b, k)


def ell(p, c, r):
    r = np.asarray(r, F)
    q = p - np.asarray(c, F)
    k0 = np.sqrt(((q / r) ** 2).sum(1)) + 1e-9
    k1 = np.sqrt(((q / (r * r)) ** 2).sum(1)) + 1e-9
    return k0 * (k0 - 1.0) / k1


def ell_rot(p, c, r, ax, ang):
    """Ellipsoid rotated around the x axis (ax=0) or z axis (ax=2) by ang radians."""
    q = p - np.asarray(c, F)
    s, co = np.sin(-ang), np.cos(-ang)
    o = q.copy()
    if ax == 0:
        o[:, 1] = q[:, 1] * co - q[:, 2] * s
        o[:, 2] = q[:, 1] * s + q[:, 2] * co
    else:
        o[:, 0] = q[:, 0] * co - q[:, 1] * s
        o[:, 1] = q[:, 0] * s + q[:, 1] * co
    return ell(o, (0, 0, 0), r)


def rc(p, a, ra, b, rb, sx=1.0):
    """Tapered capsule; sx squashes it along x."""
    a = np.asarray(a, F).copy()
    b = np.asarray(b, F).copy()
    if sx != 1.0:
        p = p.copy()
        p[:, 0] /= sx
        a[0] /= sx
        b[0] /= sx
    ba = b - a
    pa = p - a
    t = np.clip(pa @ ba / max(float(ba @ ba), 1e-9), 0, 1)
    d = np.sqrt(((pa - t[:, None] * ba) ** 2).sum(1)) - (ra + (rb - ra) * t)
    return d * min(sx, 1.0)


def box(p, c, h, r=0.0):
    q = np.abs(p - np.asarray(c, F)) - (np.asarray(h, F) - r)
    return np.sqrt((np.maximum(q, 0) ** 2).sum(1)) + np.minimum(q.max(1), 0) - r


def torus(p, c, R, r, sx=1.0, sz=1.0, sy=1.0, tilt=0.0):
    q = p - np.asarray(c, F)
    if tilt:
        s, co = np.sin(tilt), np.cos(tilt)
        y = q[:, 1] * co - q[:, 2] * s
        z = q[:, 1] * s + q[:, 2] * co
        q = np.stack([q[:, 0], y, z], 1)
    l = np.sqrt((q[:, 0] / sx) ** 2 + (q[:, 2] / sz) ** 2) - R
    return np.sqrt(l * l + (q[:, 1] / sy) ** 2) - r


def absx(p):
    q = p.copy()
    q[:, 0] = np.abs(q[:, 0])
    return q


def surface_nets(f, lo, hi, h):
    """Naive surface nets on a sparse block grid. Returns verts, quads (outward winding)."""
    lo = np.asarray(lo, F)
    hi = np.asarray(hi, F)
    B = 12
    n = (np.ceil((hi - lo) / h).astype(int) // B + 1) * B + 1
    grid = np.full(n, 1.0, F)
    known = np.zeros(n, bool)
    bc = [np.arange(0, n[i] - 1, B) for i in range(3)]
    gx, gy, gz = np.meshgrid(*bc, indexing='ij')
    corners = np.stack([gx.ravel(), gy.ravel(), gz.ravel()], 1)
    cen = lo + (corners + B / 2) * h
    dc = f(cen.astype(F))
    keep = np.abs(dc) < B * h * 0.87 * 1.6 + 0.03
    sgn = np.where(dc > 0, 1.0, -1.0)
    off = np.stack(np.meshgrid(*[np.arange(B + 1)] * 3, indexing='ij'), -1).reshape(-1, 3)
    for ci, c in enumerate(corners):
        if not keep[ci]:
            s = (slice(c[0], c[0] + B + 1), slice(c[1], c[1] + B + 1), slice(c[2], c[2] + B + 1))
            m = ~known[s]
            grid[s][m] = sgn[ci]
    todo = corners[keep]
    step = 200
    for i in range(0, len(todo), step):
        idx = (todo[i:i + step, None, :] + off[None]).reshape(-1, 3)
        d = f((lo + idx * h).astype(F))
        grid[idx[:, 0], idx[:, 1], idx[:, 2]] = d
        known[idx[:, 0], idx[:, 1], idx[:, 2]] = True
    # cells with a sign change
    ins = grid < 0
    c = np.zeros(np.array(grid.shape) - 1, int)
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                c += ins[dx:n[0] - 1 + dx, dy:n[1] - 1 + dy, dz:n[2] - 1 + dz]
    act = (c > 0) & (c < 8)
    cells = np.argwhere(act)
    vid = np.full(act.shape, -1, int)
    vid[act] = np.arange(len(cells))
    acc = np.zeros((len(cells), 3), np.float64)
    cnt = np.zeros(len(cells))
    cor = [(x, y, z) for x in (0, 1) for y in (0, 1) for z in (0, 1)]
    for a in cor:
        for ax in range(3):
            if a[ax] == 1:
                continue
            b = list(a)
            b[ax] = 1
            pa = cells + np.array(a)
            pb = cells + np.array(b)
            da = grid[pa[:, 0], pa[:, 1], pa[:, 2]]
            db = grid[pb[:, 0], pb[:, 1], pb[:, 2]]
            m = (da < 0) != (db < 0)
            t = da[m] / (da[m] - db[m])
            acc[m] += pa[m] + t[:, None] * (pb[m] - pa[m])
            cnt[m] += 1
    V = lo + acc / cnt[:, None] * h
    quads = []
    for ax in range(3):
        o1, o2 = (ax + 1) % 3, (ax + 2) % 3
        sl0 = [slice(None)] * 3
        sl1 = [slice(None)] * 3
        sl0[ax] = slice(0, -1)
        sl1[ax] = slice(1, None)
        s0, s1 = ins[tuple(sl0)], ins[tuple(sl1)]
        e = np.argwhere(s0 != s1)
        ok = (e[:, o1] > 0) & (e[:, o2] > 0) & (e[:, o1] < n[o1] - 1) & (e[:, o2] < n[o2] - 1)
        e = e[ok]
        fl = s0[e[:, 0], e[:, 1], e[:, 2]]

        def cid(a, b):
            q = e.copy()
            q[:, o1] -= a
            q[:, o2] -= b
            return vid[q[:, 0], q[:, 1], q[:, 2]]
        q = np.stack([cid(1, 1), cid(0, 1), cid(0, 0), cid(1, 0)], 1)
        q[~fl] = q[~fl][:, ::-1]
        quads.append(q)
    Q = np.concatenate(quads)
    Q = Q[(Q >= 0).all(1)]
    return V.astype(F), Q


def gradient(f, P, e=0.003):
    g = np.zeros_like(P)
    for i in range(3):
        o = np.zeros(3, F)
        o[i] = e
        g[:, i] = f(P + o) - f(P - o)
    return g / (np.linalg.norm(g, axis=1, keepdims=True) + 1e-9)


def ao(f, P, N, dist=0.22, steps=6):
    o = np.zeros(len(P), F)
    w = 0
    for i in range(1, steps + 1):
        h = dist * (i / steps) ** 1.5
        d = f((P + N * h).astype(F))
        k = 1.0 / i
        o += np.clip((h - d) / h, 0, 1) * k
        w += k
    return np.clip(1 - o / w * 1.05, 0.12, 1)


def seg_dist(P, a, b):
    a = np.asarray(a, F)
    b = np.asarray(b, F)
    ba = b - a
    t = np.clip((P - a) @ ba / max(float(ba @ ba), 1e-9), 0, 1)
    return np.sqrt(((P - a - t[:, None] * ba) ** 2).sum(1))


def smooth_weights(W, tris, it=2):
    n = len(W)
    E = np.concatenate([tris[:, [0, 1]], tris[:, [1, 2]], tris[:, [2, 0]]])
    E = np.concatenate([E, E[:, ::-1]])
    for _ in range(it):
        acc = np.zeros_like(W)
        c = np.zeros(n)
        np.add.at(acc, E[:, 0], W[E[:, 1]])
        np.add.at(c, E[:, 0], 1)
        W = 0.5 * W + 0.5 * acc / np.maximum(c, 1)[:, None]
    return W


def noise3(P, freq, seed=0):
    """Cheap smooth value noise on points, returns -1..1."""
    q = P * freq + seed * 17.13
    i = np.floor(q).astype(np.int64)
    f = q - i
    f = f * f * (3 - 2 * f)

    def h(a):
        x = (a[:, 0] * 374761393 + a[:, 1] * 668265263 + a[:, 2] * 2147483647 + seed * 1274126177) & 0xffffffff
        x = ((x ^ (x >> 13)) * 1274126177) & 0xffffffff
        return ((x ^ (x >> 16)) & 0xffff) / 32767.5 - 1
    r = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (f[:, 0] if dx else 1 - f[:, 0]) * (f[:, 1] if dy else 1 - f[:, 1]) * (f[:, 2] if dz else 1 - f[:, 2])
                r = r + w * h(i + np.array([dx, dy, dz]))
    return r.astype(F)

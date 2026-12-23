"""Bakes tileable ground / masonry textures and foliage cards from real geometry with Cycles.
Run: blender -b --factory-startup -P tools/build_textures.py -- <outdir> [only]"""
import bpy, sys, os, math
import numpy as np
argv = sys.argv[sys.argv.index('--') + 1:]
OUT = argv[0]
ONLY = argv[1].split(',') if len(argv) > 1 else None
RES = 1024
os.makedirs(OUT, exist_ok=True)
TMP = os.path.join(bpy.app.tempdir, 'tx')
os.makedirs(TMP, exist_ok=True)
F = np.float32


def reset():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    for m in list(bpy.data.meshes):
        bpy.data.meshes.remove(m)


def pnoise(n, freq, seed, octv=5, gain=.5, ridged=False):
    """Periodic gradient noise on an n*n tile, about -1..1."""
    rng = np.random.default_rng(seed)
    out = np.zeros((n, n), F)
    a = 1
    tot = 0
    for o in range(octv):
        f = freq * 2 ** o
        if f > n // 2:
            break
        ang = rng.random((f, f)) * 2 * np.pi
        gx, gy = np.cos(ang), np.sin(ang)
        c = (np.arange(n) + .5) / n * f
        i = np.floor(c).astype(int)
        t = c - i
        u = t * t * t * (t * (t * 6 - 15) + 10)
        X0, Y0 = np.meshgrid(i % f, i % f)
        X1, Y1 = (X0 + 1) % f, (Y0 + 1) % f
        tx, ty = np.meshgrid(t, t)
        ux, uy = np.meshgrid(u, u)
        d = lambda X, Y, dx, dy: gx[Y, X] * dx + gy[Y, X] * dy
        v = (d(X0, Y0, tx, ty) * (1 - ux) + d(X1, Y0, tx - 1, ty) * ux) * (1 - uy) + (d(X0, Y1, tx, ty - 1) * (1 - ux) + d(X1, Y1, tx - 1, ty - 1) * ux) * uy
        v = v * 1.5
        if ridged:
            v = 1 - 2 * np.abs(v)
        out += a * v
        tot += a
        a *= gain
    return out / tot


def warp(img, dx, dy):
    n = img.shape[0]
    Y, X = np.mgrid[0:n, 0:n].astype(F)
    x, y = X + dx, Y + dy
    x0, y0 = np.floor(x).astype(int), np.floor(y).astype(int)
    fx, fy = x - x0, y - y0
    g = lambda a, b: img[b % n, a % n]
    return (g(x0, y0) * (1 - fx) + g(x0 + 1, y0) * fx) * (1 - fy) + (g(x0, y0 + 1) * (1 - fx) + g(x0 + 1, y0 + 1) * fx) * fy


def MAT():
    m = bpy.data.materials.get('vc')
    if m:
        return m
    m = bpy.data.materials.new('vc')
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    o = nt.nodes.new('ShaderNodeOutputMaterial')
    d = nt.nodes.new('ShaderNodeBsdfDiffuse')
    t = nt.nodes.new('ShaderNodeBsdfTranslucent')
    mx = nt.nodes.new('ShaderNodeMixShader')
    mx.inputs[0].default_value = .12
    c = nt.nodes.new('ShaderNodeVertexColor')
    c.layer_name = 'Col'
    nt.links.new(c.outputs[0], d.inputs[0])
    nt.links.new(c.outputs[0], t.inputs[0])
    nt.links.new(d.outputs[0], mx.inputs[1])
    nt.links.new(t.outputs[0], mx.inputs[2])
    nt.links.new(mx.outputs[0], o.inputs[0])
    return m


def mk(name, V, T, C, smooth=False):
    me = bpy.data.meshes.new(name)
    V = np.asarray(V, F).reshape(-1, 3)
    T = np.asarray(T, np.int32).reshape(-1, 3)
    me.vertices.add(len(V))
    me.vertices.foreach_set('co', V.ravel())
    me.loops.add(len(T) * 3)
    me.loops.foreach_set('vertex_index', T.ravel())
    me.polygons.add(len(T))
    me.polygons.foreach_set('loop_start', np.arange(len(T)) * 3)
    me.polygons.foreach_set('loop_total', np.full(len(T), 3))
    if smooth:
        me.polygons.foreach_set('use_smooth', np.ones(len(T), bool))
    me.update()
    a = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    C = np.asarray(C, F).reshape(-1, 3)
    a.data.foreach_set('color', np.concatenate([C, np.ones((len(C), 1), F)], 1).ravel())
    me.materials.append(MAT())
    return me


def place(me, S, tile=True):
    for i in ((-1, 0, 1) if tile else (0,)):
        for j in ((-1, 0, 1) if tile else (0,)):
            o = bpy.data.objects.new('o', me)
            o.location = (i * S, j * S, 0)
            bpy.context.scene.collection.objects.link(o)


def setup():
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    try:
        p = bpy.context.preferences.addons['cycles'].preferences
        for t in ('OPTIX', 'CUDA'):
            try:
                p.compute_device_type = t
                p.get_devices()
                break
            except Exception:
                pass
        for d in p.devices:
            d.use = d.type != 'CPU'
        sc.cycles.device = 'GPU'
    except Exception as e:
        print('gpu?', e)
    sc.cycles.samples = 48
    sc.cycles.use_denoising = False
    sc.cycles.max_bounces = 3
    sc.view_settings.view_transform = 'Standard'
    w = bpy.data.worlds.new('w')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1)
    sc.world = w
    vl = sc.view_layers[0]
    vl.use_pass_normal = True
    vl.use_pass_z = True
    sc.use_nodes = True
    nt = sc.node_tree
    nt.nodes.clear()
    rl = nt.nodes.new('CompositorNodeRLayers')
    comp = nt.nodes.new('CompositorNodeComposite')
    nt.links.new(rl.outputs['Image'], comp.inputs[0])
    for nm, out in (('col', 'Image'), ('nrm', 'Normal'), ('z', 'Depth')):
        f = nt.nodes.new('CompositorNodeOutputFile')
        f.base_path = TMP
        f.file_slots[0].path = nm
        f.format.file_format = 'OPEN_EXR'
        f.format.color_mode = 'RGBA' if nm == 'col' else 'RGB'
        f.format.color_depth = '32'
        nt.links.new(rl.outputs[out], f.inputs[0])
    sc.render.image_settings.file_format = 'PNG'


def load(nm):
    im = bpy.data.images.load(os.path.join(TMP, nm + '0001.exr'))
    im.colorspace_settings.name = 'Non-Color'
    a = np.empty(len(im.pixels), F)
    im.pixels.foreach_get(a)
    a = a.reshape(im.size[1], im.size[0], -1)
    bpy.data.images.remove(im)
    return a


def shoot(S, res=RES, loc=None, rot=(0, 0, 0), film=False, resy=None):
    sc = bpy.context.scene
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c'))
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = S
    cam.location = loc or (S / 2, S / 2, 3)
    cam.rotation_euler = rot
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.render.film_transparent = film
    sc.render.resolution_x = res
    sc.render.resolution_y = resy or res
    sc.render.resolution_percentage = 100
    sc.frame_set(1)
    bpy.ops.render.render(write_still=False)
    return load('col'), load('nrm'), load('z')


def srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x < .0031308, x * 12.92, 1.055 * x ** (1 / 2.4) - .055)


def lin(c):
    c = np.asarray(c, F)
    return np.where(c < .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


def save(name, rgb, alpha=None):
    h, w = rgb.shape[:2]
    a = np.ones((h, w, 1), F) if alpha is None else alpha[..., None]
    np.save(os.path.join(OUT, name + '.npy'), (np.clip(np.concatenate([rgb, a], 2), 0, 1) * 255 + .5).astype(np.uint8)[::-1])


def finish(name, S):
    c, n, z = shoot(S)
    h = -z[..., 0]
    lo, hi = np.percentile(h, 1), np.percentile(h, 99.5)
    H = np.clip((h - lo) / (hi - lo + 1e-6), 0, 1)
    save(name + '_a', srgb(c[..., :3]))
    save(name + '_n', np.stack([n[..., 0] * .5 + .5, n[..., 1] * .5 + .5, H], 2))
    print('baked', name, flush=True)


def from_height(name, H, rgb, strength):
    """H 0..1 height map, rgb sRGB."""
    dx = (np.roll(H, -1, 1) - np.roll(H, 1, 1)) * strength
    dy = (np.roll(H, -1, 0) - np.roll(H, 1, 0)) * strength
    l = np.sqrt(dx * dx + dy * dy + 1)
    save(name + '_a', rgb)
    save(name + '_n', np.stack([-dx / l * .5 + .5, -dy / l * .5 + .5, H], 2))
    print('made', name, flush=True)


# ------------------------------------------------------------- geometry builders
def plane(S, n, H, col):
    """Displaced tile, H n*n periodic, col n*n*3 linear."""
    g = np.arange(n + 1) / n * S
    X, Y = np.meshgrid(g, g)
    Hw = np.pad(H, ((0, 1), (0, 1)), mode='wrap')
    Cw = np.pad(col, ((0, 1), (0, 1), (0, 0)), mode='wrap')
    V = np.stack([X, Y, Hw], 2).reshape(-1, 3)
    i = np.arange(n)
    a = (i[None] + i[:, None] * (n + 1)).ravel()
    T = np.concatenate([np.stack([a, a + 1, a + n + 1], 1), np.stack([a + 1, a + n + 2, a + n + 1], 1)])
    return mk('p', V, T, Cw.reshape(-1, 3), True)


def blades(rng, N, S, L, W, cols, lean=(.4, 1.2), Hf=None, clump=None):
    """N bent grass blades of 3 segments."""
    x, y = rng.random(N) * S, rng.random(N) * S
    if clump is not None:
        k = clump[(y / S * clump.shape[0]).astype(int) % clump.shape[0], (x / S * clump.shape[1]).astype(int) % clump.shape[1]]
        m = rng.random(N) < k
        x, y = x[m], y[m]
        N = len(x)
    z = np.zeros(N) if Hf is None else Hf[(y / S * Hf.shape[0]).astype(int) % Hf.shape[0], (x / S * Hf.shape[1]).astype(int) % Hf.shape[1]]
    a = rng.random(N) * 6.283
    l = L[0] + rng.random(N) * (L[1] - L[0])
    w = W[0] + rng.random(N) * (W[1] - W[0])
    le = lean[0] + rng.random(N) * (lean[1] - lean[0])
    tw = a + 1.57 + rng.normal(size=N) * .5
    V = []
    seg = [0, .35, .7, 1.0]
    px, py, pz = x.copy(), y.copy(), z.copy() - .003
    pts = [(px, py, pz)]
    ang = le * .25
    for i in range(1, 4):
        ds = (seg[i] - seg[i - 1]) * l
        ang = np.minimum(ang + le * .42, 1.75)
        px = px + np.cos(a) * np.sin(ang) * ds
        py = py + np.sin(a) * np.sin(ang) * ds
        pz = np.maximum(pz + np.cos(ang) * ds, z + .001)
        pts.append((px, py, pz))
    ww = [.75, 1, .75]
    for i in range(3):
        for s in (-1, 1):
            V.append(np.stack([pts[i][0] + np.cos(tw) * w * ww[i] * s, pts[i][1] + np.sin(tw) * w * ww[i] * s, pts[i][2]], 1))
    V.append(np.stack(pts[3], 1))
    V = np.stack(V, 1)
    t = np.array([[0, 1, 2], [1, 3, 2], [2, 3, 4], [3, 5, 4], [4, 5, 6]])
    T = (np.arange(N)[:, None, None] * 7 + t[None]).reshape(-1, 3)
    cols = np.asarray(cols, F)
    c = cols[rng.integers(0, len(cols), N)] * (1 + rng.normal(size=(N, 1)) * .16)
    grad = np.array([.35, .35, .7, .7, 1, 1, 1.12])[None, :, None]
    C = np.clip(c[:, None] * grad, .004, 1)
    return mk('b', V.reshape(-1, 3), T, C.reshape(-1, 3))


ICO = None


def ico():
    global ICO
    if ICO is None:
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=1)
        o = bpy.context.object
        me = o.data
        V = np.array([v.co[:] for v in me.vertices], F)
        T = np.array([p.vertices[:] for p in me.polygons])
        bpy.data.objects.remove(o)
        ICO = (V, T)
    return ICO


def pebbles(rng, N, S, R, cols, Hf=None, flat=.6, sink=.35, power=2.5):
    V0, T0 = ico()
    Vs, Ts, Cs = [], [], []
    cols = np.asarray(cols, F)
    for i in range(N):
        r = R[0] + (R[1] - R[0]) * rng.random() ** power
        d = V0 * np.array([1, .65 + .35 * rng.random(), flat * (.7 + .5 * rng.random())])
        for _ in range(7):
            n = rng.normal(size=3)
            n /= np.linalg.norm(n)
            h = .62 + rng.random() * .3
            k = d @ n
            d = d - np.maximum(k - h, 0)[:, None] * n * .85
        a = rng.random() * 6.283
        c, s = math.cos(a), math.sin(a)
        d = np.stack([d[:, 0] * c - d[:, 1] * s, d[:, 0] * s + d[:, 1] * c, d[:, 2]], 1) * r
        x, y = rng.random() * S, rng.random() * S
        z = 0 if Hf is None else Hf[int(y / S * Hf.shape[0]) % Hf.shape[0], int(x / S * Hf.shape[1]) % Hf.shape[1]]
        Vs.append(d + np.array([x, y, z + r * flat * (1 - sink) * .5]))
        Ts.append(T0 + i * len(V0))
        cc = cols[rng.integers(0, len(cols))] * (1 + rng.normal() * .14)
        Cs.append(np.clip(np.tile(cc, (len(V0), 1)) * (1 + .12 * rng.normal(size=(len(V0), 1))), .01, 1))
    return mk('r', np.concatenate(Vs), np.concatenate(Ts), np.concatenate(Cs), True)


def rbox(rng, cx, cy, w, h, d, col, r=.02, rough=.006, nx=14):
    """Rounded rough block lying in the xy plane, top toward +z."""
    ny = max(6, int(nx * h / w))
    gx, gy = np.meshgrid(np.linspace(-1, 1, nx), np.linspace(-1, 1, ny))
    ex = np.maximum(np.abs(gx) * w / 2 - (w / 2 - r), 0) / r
    ey = np.maximum(np.abs(gy) * h / 2 - (h / 2 - r), 0) / r
    e = np.clip(np.sqrt(ex ** 2 + ey ** 2), 0, 1)
    z = d - r * (1 - np.sqrt(1 - e ** 2 * .98))
    f = rng.normal(size=(5, 5)) * rough
    ix = (gx + 1) / 2 * 3.99
    iy = (gy + 1) / 2 * 3.99
    x0, y0 = ix.astype(int), iy.astype(int)
    fx, fy = ix - x0, iy - y0
    fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    b = (f[y0, x0] * (1 - fx) + f[y0, x0 + 1] * fx) * (1 - fy) + (f[y0 + 1, x0] * (1 - fx) + f[y0 + 1, x0 + 1] * fx) * fy
    z = z + b + rng.normal(size=z.shape) * rough * .22
    jit = rng.normal(size=(2,) + z.shape) * r * .10
    V = np.stack([cx + gx * w / 2 + jit[0], cy + gy * h / 2 + jit[1], z], 2).reshape(-1, 3)
    i, j = np.meshgrid(np.arange(nx - 1), np.arange(ny - 1))
    a = (i + j * nx).ravel()
    T = np.concatenate([np.stack([a, a + 1, a + nx], 1), np.stack([a + 1, a + nx + 1, a + nx], 1)])
    per = np.concatenate([np.arange(nx), np.arange(1, ny) * nx + nx - 1, (ny - 1) * nx + np.arange(nx - 2, -1, -1), np.arange(ny - 2, 0, -1) * nx])
    n0 = len(V)
    B = V[per].copy()
    B[:, 2] = -.02
    V = np.concatenate([V, B])
    m = len(per)
    k = np.arange(m)
    T = np.concatenate([T, np.stack([per[k], n0 + k, per[(k + 1) % m]], 1), np.stack([per[(k + 1) % m], n0 + k, n0 + (k + 1) % m], 1)])
    C = np.clip(col * (1 + rng.normal(size=(len(V), 1)) * .06 + np.concatenate([b.ravel(), np.zeros(m)])[:, None] * 6), .01, 1)
    return V, T, C


def join(lst, name='j', smooth=True):
    o = 0
    Vs, Ts, Cs = [], [], []
    for V, T, C in lst:
        Vs.append(V)
        Ts.append(T + o)
        Cs.append(C)
        o += len(V)
    return mk(name, np.concatenate(Vs), np.concatenate(Ts), np.concatenate(Cs), smooth)


def want(n):
    return not ONLY or n in ONLY


def ground(seed, amp, c1, c2, n=256, freq=4):
    h = pnoise(n, freq, seed, 6)
    m = np.clip(pnoise(n, freq * 2, seed + 9, 5) * .9 + .5, 0, 1)[..., None]
    f = pnoise(n, 32, seed + 5, 3)
    col = lin(c1) * (1 - m) + lin(c2) * m
    col = col * (1 + .30 * f[..., None]) * (1 + .35 * h[..., None])
    return h * amp + f * amp * .12, np.clip(col, .01, 1).astype(F)


setup()
S = 2.4
if want('cim'):
    reset(); rng = np.random.default_rng(1)
    H, C = ground(2, .035, (.25, .20, .13), (.33, .27, .18))
    place(plane(S, 256, H, C), S)
    G = lin([(.34, .42, .17), (.30, .39, .15), (.40, .46, .20), (.27, .35, .14), (.46, .48, .24)])
    cl = np.clip(.72 + .5 * pnoise(128, 4, 3, 4), .15, 1)
    place(blades(rng, 52000, S, (.045, .13), (.0016, .0034), G, (.5, 1.5), H, cl), S)
    place(blades(rng, 7000, S, (.05, .13), (.0012, .0024), lin([(.62, .56, .34), (.55, .50, .30)]), (.9, 1.7), H, cl), S)
    place(blades(rng, 5000, S, (.018, .035), (.006, .011), lin([(.28, .40, .17), (.33, .43, .19)]), (.8, 1.6), H), S)
    finish('cim', S)
if want('bozkir'):
    reset(); rng = np.random.default_rng(2)
    H, C = ground(12, .035, (.47, .38, .26), (.58, .48, .34))
    place(plane(S, 256, H, C), S)
    cl = np.clip(.35 + 1.1 * pnoise(128, 6, 13, 4), .04, 1)
    place(blades(rng, 46000, S, (.04, .15), (.0012, .0026), lin([(.72, .62, .38), (.66, .56, .33), (.60, .52, .30), (.52, .49, .27), (.78, .68, .44)]), (.6, 1.6), H, cl), S)
    place(blades(rng, 7000, S, (.04, .10), (.0014, .0026), lin([(.42, .45, .22), (.47, .47, .24)]), (.5, 1.4), H, cl), S)
    place(pebbles(rng, 240, S, (.004, .030), lin([(.55, .49, .40), (.63, .57, .48), (.46, .41, .35)]), H), S)
    finish('bozkir', S)
if want('toprak'):
    reset(); rng = np.random.default_rng(3)
    H, C = ground(22, .045, (.40, .31, .22), (.52, .42, .31), 384, 5)
    place(plane(S, 384, H, C), S)
    place(pebbles(rng, 950, S, (.003, .036), lin([(.52, .45, .37), (.60, .53, .45), (.43, .37, .31), (.50, .40, .30)]), H, power=4), S)
    place(blades(rng, 2600, S, (.03, .10), (.001, .002), lin([(.66, .57, .36), (.58, .50, .31)]), (1.3, 1.9), H), S)
    finish('toprak', S)
if want('cakil'):
    reset(); rng = np.random.default_rng(4)
    H, C = ground(32, .012, (.36, .31, .25), (.45, .39, .31))
    place(plane(S, 256, H, C), S)
    lst = []
    pal = lin([(.56, .53, .47), (.50, .47, .42), (.62, .58, .50), (.45, .42, .38), (.55, .48, .40)])
    n = 13
    for j in range(n):
        for i in range(n):
            w, h = S / n * (.80 + rng.random() * .16), S / n * (.78 + rng.random() * .18)
            x = (i + .5 + (j % 2) * .5 + rng.normal() * .05) * S / n
            y = (j + .5 + rng.normal() * .05) * S / n
            V, T, Cc = rbox(rng, 0, 0, w, h, .030 + rng.random() * .012, pal[rng.integers(0, 5)], .034, .004, 13)
            a = rng.normal() * .12
            c, s = math.cos(a), math.sin(a)
            V = np.stack([V[:, 0] * c - V[:, 1] * s + x, V[:, 0] * s + V[:, 1] * c + y, V[:, 2]], 1)
            lst.append((V, T, Cc))
    place(join(lst), S)
    place(blades(rng, 6000, S, (.02, .05), (.001, .002), lin([(.40, .44, .22), (.52, .48, .28)]), (.6, 1.6), H), S)
    finish('cakil', S)
SW = 3.2
if want('duvar'):
    reset(); rng = np.random.default_rng(5)
    H, C = ground(42, .012, (.52, .47, .39), (.60, .55, .46))
    place(plane(SW, 256, H, C), SW)
    lst = []
    pal = lin([(.62, .57, .48), (.56, .52, .45), (.68, .62, .51), (.52, .49, .44), (.64, .55, .43), (.58, .56, .51)])
    y = 0
    rows = [.27, .22, .30, .24, .19, .28, .23, .26, .21, .29, .20, .25, .26]
    k = SW / sum(rows)
    for r_ in rows:
        r_ *= k
        ws = []
        while sum(ws) < SW - .2:
            ws.append(.24 + rng.random() * .36)
        ws = np.array(ws) * SW / sum(ws)
        x = rng.random() * .4
        for w in ws:
            g = .012 + rng.random() * .008
            lst.append(rbox(rng, x + w / 2, y + r_ / 2, w - g, r_ - g, .040 + rng.random() * .022, pal[rng.integers(0, 6)], .020, .0065, 18))
            x += w
        y += r_
    place(join(lst), SW)
    finish('duvar', SW)
if want('kiremit'):
    reset(); rng = np.random.default_rng(6)
    ST = 2.0
    place(plane(ST, 32, np.zeros((32, 32)), np.full((32, 32, 3), .05, F)), ST)
    lst = []
    nx, ny = 11, 6
    pal = lin([(.62, .34, .22), (.56, .30, .20), (.68, .40, .27), (.52, .31, .23), (.60, .42, .31)])
    for j in range(ny):
        for i in range(nx):
            for up in (0, 1):
                m, q = 9, 6
                A, U = np.meshgrid(np.linspace(0, math.pi, m), np.linspace(0, 1, q))
                R = (.098 if up else .085) * (1 - .10 * U) + rng.normal() * .002
                L = ST / ny * 1.28
                X = np.cos(A) * R
                Zz = np.sin(A) * R * (1 if up else -.8) + (.030 if up else .075) + (1 - U) * .040
                Yy = U * L
                rot = rng.normal() * .025
                cx = (i + (.5 if up else 0)) * ST / nx + rng.normal() * .003
                cy = j * ST / ny + rng.normal() * .008
                V = np.stack([cx + X + Yy * rot, cy + Yy, Zz], 2).reshape(-1, 3)
                ii, jj = np.meshgrid(np.arange(m - 1), np.arange(q - 1))
                b = (ii + jj * m).ravel()
                T = np.concatenate([np.stack([b, b + 1, b + m], 1), np.stack([b + 1, b + m + 1, b + m], 1)])
                c = pal[rng.integers(0, 5)] * (1 + rng.normal() * .10)
                lst.append((V, T, np.clip(c * (1 + rng.normal(size=(len(V), 1)) * .08), .01, 1)))
    place(join(lst), ST)
    finish('kiremit', ST)
if want('ahsap'):
    n = RES
    H = np.zeros((n, n), F)
    col = np.zeros((n, n, 3), F)
    rng = np.random.default_rng(7)
    g1 = pnoise(n, 2, 71, 3)
    Y, X = np.mgrid[0:n, 0:n] / n
    pn = 8
    for i in range(pn):
        x0, x1 = i / pn, (i + 1) / pn
        m = (X >= x0) & (X < x1)
        base = np.array([(.42, .30, .20), (.47, .34, .23), (.37, .27, .19), (.50, .38, .27)][rng.integers(0, 4)]) * (1 + rng.normal() * .08)
        gx = pnoise(256, 32, 700 + i, 3)
        s = gx[(Y * 64).astype(int) % 256, (X * 1024 + g1 * 6).astype(int) % 256]
        rg = np.sin((X * 60 + g1 * 2.2 + .5 * np.sin(Y * 6.283 + i * 2)) * 6.283) * .5 + .5
        e = np.minimum(X - x0, x1 - X) * pn
        gap = np.clip(e / .035, 0, 1)
        h = (.72 + .10 * s + .12 * rg + rng.normal() * .05) * gap ** .5
        H[m] = h[m]
        c = base[None, None] * (.78 + .16 * s + .22 * rg)[..., None] * (.25 + .75 * gap)[..., None]
        col[m] = c[m]
    from_height('ahsap', np.clip(H, 0, 1), np.clip(col, 0, 1), 9)
if want('kaya'):
    n = RES
    w1, w2 = pnoise(n, 3, 81, 4) * 70, pnoise(n, 3, 82, 4) * 70
    r1 = warp(pnoise(n, 3, 83, 6, .52, True), w1, w2)
    r2 = warp(pnoise(n, 7, 84, 6, .55, True), w2, w1)
    Y = np.mgrid[0:n, 0:n][0] / n
    st = (Y * 9 + pnoise(n, 2, 85, 4) * 1.6) % 1
    strata = np.where(st < .86, st / .86, (1 - st) / .14)
    H = .5 + .26 * r1 + .20 * r2 + .16 * (strata - .5) + .05 * pnoise(n, 48, 86, 4)
    H = (H - H.min()) / (H.max() - H.min())
    m = np.clip(pnoise(n, 4, 87, 5) + .5, 0, 1)[..., None]
    base = np.array((.50, .47, .42)) * (1 - m) + np.array((.60, .54, .45)) * m
    li = np.clip(pnoise(n, 9, 88, 5) * 2.2 - .35, 0, 1)[..., None]
    base = base * (1 - li * .6) + np.array((.50, .50, .36)) * li * .6
    col = base * (.52 + .62 * H[..., None] ** .8) * (1 + .10 * pnoise(n, 64, 89, 3)[..., None])
    from_height('kaya', H.astype(F), np.clip(col, 0, 1).astype(F), 26)
if want('kar'):
    n = RES
    H = .5 + .30 * pnoise(n, 3, 91, 4) + .10 * pnoise(n, 14, 92, 4) + .03 * pnoise(n, 90, 93, 2)
    c = np.array((.90, .925, .96))[None, None] * (.93 + .12 * (H[..., None] - .3))
    from_height('kar', np.clip(H, 0, 1).astype(F), np.clip(c, 0, 1).astype(F), 9)
if want('siva'):
    n = RES
    H = .6 + .14 * pnoise(n, 5, 101, 5) + .05 * pnoise(n, 40, 102, 4)
    cr = np.clip(np.abs(warp(pnoise(n, 5, 103, 4), pnoise(n, 9, 104, 3) * 25, pnoise(n, 9, 105, 3) * 25)) * 26, 0, 1)
    pat = np.clip((pnoise(n, 4, 106, 5) - .28) * 9, 0, 1)
    H = H * (.86 + .14 * cr) - pat * .22
    base = np.array((.80, .74, .63))[None, None] * (.92 + .20 * pnoise(n, 3, 107, 5)[..., None])
    brick = np.array((.55, .42, .31))[None, None] * (1 + .2 * pnoise(n, 30, 108, 3)[..., None])
    c = base * (1 - pat[..., None]) + brick * pat[..., None]
    c = c * (.82 + .18 * cr[..., None])
    from_height('siva', np.clip(H, 0, 1).astype(F), np.clip(c, 0, 1).astype(F), 14)


# ------------------------------------------------------------- foliage cards (alpha)
def leaf(rng, p, d, up, L, W, col):
    """Folded pointed leaf."""
    s = np.cross(d, up)
    s /= np.linalg.norm(s) + 1e-6
    n = np.cross(s, d)
    V = [p]
    for t, w in ((.3, .8), (.62, .85)):
        c = p + d * L * t - n * L * .10 * t * t
        V += [c - s * W * w + n * W * .3, c, c + s * W * w + n * W * .3]
    V.append(p + d * L - n * L * .14)
    T = [(0, 2, 1), (0, 3, 2), (1, 2, 5), (1, 5, 4), (2, 3, 6), (2, 6, 5), (4, 5, 7), (5, 6, 7)]
    C = np.clip(np.array(col) * (1 + rng.normal() * .15) * np.array([.7, 1, .75, 1, 1.05, .8, 1.05, 1.1])[:, None], .005, 1)
    return np.array(V), np.array(T), C


def twig(pts, r, col):
    V, T, C = [], [], []
    for i, p in enumerate(pts):
        rr = r * (1 - .7 * i / (len(pts) - 1))
        for k in range(4):
            a = k * 1.571
            V.append(np.array(p) + np.array([math.cos(a) * rr, math.sin(a) * rr * .3, math.sin(a) * rr]))
            C.append(col)
    for i in range(len(pts) - 1):
        for k in range(4):
            a, b = i * 4 + k, i * 4 + (k + 1) % 4
            T += [(a, b, a + 4), (b, b + 4, a + 4)]
    return np.array(V), np.array(T), np.array(C, F)


def card(name, lst, S, res):
    """Side-on alpha card, S metres square, x centred, z from 0."""
    reset()
    place(join(lst, 'c', False), 1, False)
    c, n, z = shoot(S, res, (0, -6, S / 2), (math.pi / 2, 0, 0), True)
    a = c[..., 3]
    rgb = c[..., :3] / np.maximum(a, 1e-3)[..., None]
    k = a > .4
    fill = np.where(k[..., None], rgb, 0)
    fw = k.astype(F)
    for s in (1, 2, 4, 8, 16, 32, 64):      # bleed colours outward so mipmaps have no dark halo
        acc, aw = fill * fw[..., None], fw.copy()
        for dx, dy in ((s, 0), (-s, 0), (0, s), (0, -s)):
            acc = acc + np.roll(np.roll(fill * fw[..., None], dx, 1), dy, 0)
            aw = aw + np.roll(np.roll(fw, dx, 1), dy, 0)
        m = fw < .5
        fill[m] = (acc / np.maximum(aw, 1e-3)[..., None])[m]
        fw = np.where(m, (aw > 0).astype(F), fw)
    out = np.where((fw > 0)[..., None], fill, rgb[k].mean(0))
    save(name, srgb(np.where(k[..., None], rgb, out)), a)
    print('card', name, flush=True)


if want('yaprak'):
    rng = np.random.default_rng(20)
    lst = []
    pal = lin([(.33, .42, .17), (.28, .37, .14), (.38, .46, .20), (.42, .47, .22)])
    bc = lin((.30, .23, .17))
    lst.append(twig([(0, 0, .02), (.02, 0, .3), (-.01, 0, .6), (.02, 0, .88)], .010, bc))
    for i in range(22):
        t = .12 + i / 22 * .8
        b = np.array([0, 0, .02 + t * .88])
        sd = 1 if i % 2 else -1
        L = (.36 - .20 * abs(t - .45)) * (.8 + rng.random() * .4)
        d = np.array([sd * (.85 + rng.random() * .2), rng.normal() * .4, .45 + rng.random() * .35])
        d /= np.linalg.norm(d)
        lst.append(twig([b + d * L * u + np.array([0, 0, -.05 * u * u]) for u in (0, .4, .75, 1)], .005, bc))
        for q in range(17):
            u = .15 + rng.random() * .9
            p = b + d * L * u + rng.normal(size=3) * .018
            ld = d + rng.normal(size=3) * .75
            ld /= np.linalg.norm(ld)
            up = rng.normal(size=3) * .5 + np.array([0, -.9, .5])
            lst.append(leaf(rng, p, ld, up, .070 + rng.random() * .035, .019 + rng.random() * .008, pal[rng.integers(0, 4)]))
    card('yaprak', lst, 1, 512)
if want('cam'):
    rng = np.random.default_rng(21)
    V, T, C = [], [], []
    lst = []
    bc = lin((.33, .24, .17))
    pal = lin([(.20, .30, .16), (.24, .34, .18), (.17, .26, .14), (.28, .36, .19)])
    lst.append(twig([(0, 0, .02), (0, 0, .4), (0, 0, .75), (0, 0, .97)], .011, bc))
    sticks = [((0, 0, .02), (0, 0, .97))]
    for i in range(18):
        t = .06 + i / 18 * .84
        sd = 1 if i % 2 else -1
        L = .46 * (1 - t) ** .75 + .07
        a = np.array([0, 0, t])
        e = a + np.array([sd * L, rng.normal() * .1, L * .55])
        lst.append(twig([a, (a + e) / 2 + np.array([0, 0, -.012]), e], .005, bc))
        sticks.append((a, e))
    n = 0
    for a, e in sticks:
        a, e = np.array(a, float), np.array(e, float)
        L = np.linalg.norm(e - a)
        ax = (e - a) / L
        for _ in range(int(L * 760)):
            p = a + (e - a) * rng.random()
            d = ax * (.75 + rng.random() * .4) + rng.normal(size=3) * .62
            d /= np.linalg.norm(d)
            l = .055 + rng.random() * .03
            s = np.cross(d, [0, 1, 0])
            s /= np.linalg.norm(s) + 1e-6
            c = pal[rng.integers(0, 4)] * (1 + rng.normal() * .15)
            V.append([p - s * .0028, p + s * .0028, p + d * l])
            C.append([c * .75, c * .75, c * 1.15])
            T.append([n, n + 1, n + 2])
            n += 3
    lst.append((np.array(V).reshape(-1, 3), np.array(T), np.clip(np.array(C).reshape(-1, 3), .005, 1)))
    card('cam', lst, 1, 512)


def tuft(rng, N, hmax, spread, cols, seeds=0):
    V, T, C = [], [], []
    n = 0
    cols = np.asarray(cols)
    for i in range(N):
        x = rng.normal() * spread * .33
        h = hmax * (.45 + rng.random() * .55)
        lean = x * .9 + rng.normal() * .16
        w = .0045 + rng.random() * .0045
        c = cols[rng.integers(0, len(cols))] * (1 + rng.normal() * .14)
        y = rng.normal() * .05
        for k in range(6):
            u = k / 5
            cx = x + lean * u ** 1.8 * h * 1.1
            cz = h * (u - .16 * abs(lean) * u ** 2.5) - .01
            ww = w * (1 - u ** 1.6) + .0004
            V += [(cx - ww, y, cz), (cx + ww, y, cz)]
            g = .38 + .72 * u
            C += [c * g, c * g]
            if k:
                T += [(n - 2, n - 1, n), (n - 1, n + 1, n)]
            n += 2
        if seeds and rng.random() < seeds:
            for q in range(9):
                bx, bz = cx + rng.normal() * .006, cz - .10 * q / 9
                V += [(bx - .004, y - .001, bz), (bx + .004, y - .001, bz), (bx + rng.normal() * .006, y - .001, bz + .022)]
                C += [c * 1.25] * 3
                T.append((n, n + 1, n + 2))
                n += 3
    return np.array(V), np.array(T), np.clip(np.array(C), .005, 1)


if want('ot'):
    card('ot', [tuft(np.random.default_rng(22), 95, .92, .75, lin([(.36, .44, .18), (.31, .40, .15), (.43, .48, .22), (.50, .50, .27)]), .05)], 1, 512)
if want('kuruot'):
    card('kuruot', [tuft(np.random.default_rng(23), 80, .92, .75, lin([(.74, .64, .40), (.68, .58, .35), (.60, .53, .31), (.80, .71, .47), (.54, .51, .28)]), .45)], 1, 512)
if want('cali'):
    rng = np.random.default_rng(24)
    lst = []
    pal = lin([(.36, .40, .20), (.31, .36, .17), (.42, .44, .24), (.46, .44, .27)])
    for i in range(46):
        a = rng.normal() * .62
        L = .50 + rng.random() * .34
        d = np.array([math.sin(a) * .8, rng.normal() * .3, math.cos(a)])
        b = np.array([rng.normal() * .05, 0, 0])
        lst.append(twig([b + d * L * u + np.array([0, 0, -.08 * u * u * abs(a)]) for u in (0, .35, .7, 1)], .007, lin((.34, .27, .20))))
        for q in range(26):
            p = b + d * L * (.25 + rng.random() * .8) + rng.normal(size=3) * .025
            ld = d + rng.normal(size=3) * .9
            ld /= np.linalg.norm(ld)
            lst.append(leaf(rng, p, ld, rng.normal(size=3) + np.array([0, -1, .5]), .045 + rng.random() * .02, .012, pal[rng.integers(0, 4)]))
    card('cali', lst, 1.1, 512)
print('textures done')

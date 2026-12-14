import glob, json, math, os, random, sys
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = sys.argv[1]
OUT = sys.argv[2]

B = dict(north=18.888385, south=18.886315, west=98.8611, east=98.86285)
W, H = 1440, 1800
rng = random.Random(7)
nrng = np.random.default_rng(7)


def mercY(lat):
    r = math.radians(lat)
    return math.log(math.tan(r) + 1 / math.cos(r))


def px(p):
    lat, lng = p
    return (
        (lng - B["west"]) / (B["east"] - B["west"]) * W,
        (mercY(B["north"]) - mercY(lat)) / (mercY(B["north"]) - mercY(B["south"])) * H,
    )


M_PER_PX = (B["east"] - B["west"]) * 111320 * math.cos(math.radians((B["north"] + B["south"]) / 2)) / W


def m(v):
    return v / M_PER_PX


def tile_xy(lat, lng, z=18):
    n = 2**z
    return (lng + 180) / 360 * n, (1 - mercY(lat) / math.pi) / 2 * n


def satellite():
    x0, y0 = tile_xy(B["north"], B["west"])
    x1, y1 = tile_xy(B["south"], B["east"])
    tx0, ty0, tx1, ty1 = int(x0), int(y0), int(x1), int(y1)
    mos = np.zeros(((ty1 - ty0 + 1) * 256, (tx1 - tx0 + 1) * 256, 3), np.uint8)
    for tx in range(tx0, tx1 + 1):
        for ty in range(ty0, ty1 + 1):
            t = cv2.imread(f"{ROOT}/map-preview/_raw/sat/18_{tx}_{ty}.jpg")
            mos[(ty - ty0) * 256 : (ty - ty0 + 1) * 256, (tx - tx0) * 256 : (tx - tx0 + 1) * 256] = t
    sx, sy = W / ((x1 - x0) * 256), H / ((y1 - y0) * 256)
    M = np.float32([[sx, 0, -(x0 - tx0) * 256 * sx], [0, sy, -(y0 - ty0) * 256 * sy]])
    return cv2.warpAffine(mos, M, (W, H), flags=cv2.INTER_CUBIC)


data = json.load(open(f"{ROOT}/tools/data/greenhouse-osm.json", encoding="utf-8"))
feats = data["features"]
of = lambda k: [f for f in feats if f["kind"] == k]
roads = [[px(p) for p in f["line"]] for f in of("road")]
foots = [[px(p) for p in f["line"]] for f in of("foot")]
houses = [[px(p) for p in f["line"]] for f in of("glasshouse")]
waters = [[px(p) for p in f["line"]] for f in of("water")]

sat = satellite()
hsv = cv2.cvtColor(cv2.GaussianBlur(sat, (0, 0), 3), cv2.COLOR_BGR2HSV)
Hh, S, V = hsv[..., 0].astype(int), hsv[..., 1].astype(int), hsv[..., 2].astype(int)
canopy = ((Hh > 44) & (Hh < 95) & (V < 108) & (S > 45)).astype(np.uint8) * 255
canopy = cv2.morphologyEx(canopy, cv2.MORPH_OPEN, np.ones((9, 9), np.uint8))
canopy = cv2.morphologyEx(canopy, cv2.MORPH_CLOSE, np.ones((21, 21), np.uint8))
paved = ((S < 80) & (V > 145) & (Hh < 30)).astype(np.uint8) * 255
paved = cv2.morphologyEx(paved, cv2.MORPH_OPEN, np.ones((11, 11), np.uint8))
paved = cv2.morphologyEx(paved, cv2.MORPH_CLOSE, np.ones((25, 25), np.uint8))

block = np.zeros((H, W), np.uint8)
for r in roads:
    cv2.polylines(block, [np.int32(r)], False, 255, int(m(9)))
for f in foots:
    cv2.polylines(block, [np.int32(f)], False, 255, int(m(4.5)))
houseMask = np.zeros((H, W), np.uint8)
for h in houses:
    cv2.fillPoly(houseMask, [np.int32(h)], 255)
    cv2.fillPoly(block, [np.int32(h)], 255)
    cv2.polylines(block, [np.int32(h)], True, 255, int(m(5)))
for w in waters:
    cv2.fillPoly(block, [np.int32(w)], 255)
    cv2.polylines(block, [np.int32(w)], True, 255, int(m(3)))
paved[cv2.dilate(houseMask, np.ones((15, 15), np.uint8)) > 0] = 0

PLAZA = px((18.88774, 98.86163))
PLAZA_R = m(11.5)
cv2.circle(block, (int(PLAZA[0]), int(PLAZA[1])), int(PLAZA_R + m(2)), 255, -1)

paved = cv2.morphologyEx(paved, cv2.MORPH_CLOSE, np.ones((41, 41), np.uint8))
paved = cv2.morphologyEx(paved, cv2.MORPH_OPEN, np.ones((31, 31), np.uint8))
cs, _ = cv2.findContours(paved, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
cands = [c for c in cs if not (cv2.boundingRect(c)[0] + cv2.boundingRect(c)[2] / 2 < W * 0.65 or cv2.boundingRect(c)[1] + cv2.boundingRect(c)[3] / 2 < H * 0.6)]
lotMask = np.zeros((H, W), np.uint8)
lot = None
if cands:
    lot = cv2.approxPolyDP(max(cands, key=cv2.contourArea), 10, True)[:, 0, :]
    cv2.fillPoly(lotMask, [np.int32(lot)], 255)
block = cv2.max(block, cv2.dilate(lotMask, np.ones((17, 17), np.uint8)))

def samples(l, step=4):
    out = []
    for (x0, y0), (x1, y1) in zip(l, l[1:]):
        n = max(1, int(math.hypot(x1 - x0, y1 - y0) / step))
        out += [(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n) for i in range(n)]
    return out + [l[-1]]


def inside(mask, x, y):
    return 0 <= x < W and 0 <= y < H and mask[int(y), int(x)] > 0


def frac(mask, l):
    pts = [p for p in samples(l) if 0 <= p[0] < W and 0 <= p[1] < H]
    return float(np.mean([inside(mask, x, y) for x, y in pts])) if pts else 0.0


canopy_wide = cv2.dilate(canopy, np.ones((15, 15), np.uint8))
aisles = [r for r in roads if frac(lotMask, r) > 0.35]
roads = [r for r in roads if frac(lotMask, r) <= 0.35]
lot_wide = cv2.dilate(lotMask, np.ones((9, 9), np.uint8))
tunnels = []
lot_roads = []
for r in aisles:
    cur = []
    for x, y in samples(r):
        if inside(lot_wide, x, y):
            if len(cur) > 1:
                lot_roads.append(cur)
            cur = []
        else:
            cur.append((x, y))
    if len(cur) > 1:
        lot_roads.append(cur)
roads += lot_roads
tunnel_foots = [f for f in foots if frac(canopy_wide, f) >= 0.4]
tunnels += tunnel_foots
walks = foots + [t for t in tunnels if t not in tunnel_foots]
open_foots = [f for f in foots if f not in tunnel_foots]

ART = cv2.imread(f"{ROOT}/frontend/public/assets/images/map_park.webp").astype(np.float32)


def noise(scale, amp):
    n = nrng.standard_normal((H // 4 + 2, W // 4 + 2)).astype(np.float32)
    n = cv2.GaussianBlur(n, (0, 0), max(scale / 4, 0.6))
    n /= n.std() + 1e-6
    return cv2.resize(n, (W, H), interpolation=cv2.INTER_CUBIC)[..., None] * amp


def over(canvas, layer, alpha):
    a = alpha[..., None] if alpha.ndim == 2 else alpha
    canvas[:] = canvas * (1 - a) + layer * a


def soft(mask, blur):
    a = mask.astype(np.float32) / 255
    return cv2.GaussianBlur(a, (0, 0), blur) if blur > 0 else a


def shadow(canvas, mask, dx, dy, blur, strength):
    M = np.float32([[1, 0, dx], [0, 1, dy]])
    sh = soft(cv2.warpAffine(mask, M, (W, H)), blur) * strength
    canvas[:] = canvas * (1 - sh[..., None] * np.float32([0.62, 0.55, 0.62]))


canvas = np.zeros((H, W, 3), np.float32)
canvas[:] = np.float32([58, 156, 122])
lawn_tex = noise(220, 12) + noise(60, 9) + noise(14, 6) + noise(3, 7)
canvas += lawn_tex * np.float32([0.6, 1.0, 0.85])
clump = np.clip(noise(5, 1.0)[..., 0] - 1.2, 0, None)
canvas -= (clump * 26)[..., None] * np.float32([0.6, 0.7, 0.9])
stripe = np.fromfunction(lambda y, x: np.sin((x * 0.55 + y) / m(2.4)), (H, W), dtype=np.float32)
canvas += (stripe * 3.0)[..., None]

POOL = [(165, 1590, 1440, 1800), (1060, 0, 1440, 380), (1250, 380, 1440, 1040), (0, 0, 96, 1800)]


def take_patch(size, bright=0.0):
    while True:
        x0, y0, x1, y1 = rng.choice(POOL)
        if x1 - x0 < size or y1 - y0 < size:
            continue
        x, y = rng.randint(x0, x1 - size), rng.randint(y0, y1 - size)
        p = ART[y : y + size, x : x + size]
        c = size // 2
        if bright and p[c // 2 : c + c // 2, c // 2 : c + c // 2].mean() < bright:
            continue
        hs = cv2.cvtColor(p.astype(np.uint8), cv2.COLOR_BGR2HSV)
        if ((hs[..., 1] < 45) & (hs[..., 2] > 60)).mean() > 0.03:
            continue
        return p


def disc(size, core):
    r = size / 2
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    d = np.hypot(xx - r + 0.5, yy - r + 0.5)
    return np.clip((r - d) / max(r - core, 1), 0, 1)


def splat(layer, weight, cx, cy, size, core, bright=0.0):
    p = take_patch(size, bright)
    a = disc(size, core)
    x0, y0 = int(cx - size / 2), int(cy - size / 2)
    xa, ya, xb, yb = max(x0, 0), max(y0, 0), min(x0 + size, W), min(y0 + size, H)
    if xa >= xb or ya >= yb:
        return
    pp = p[ya - y0 : yb - y0, xa - x0 : xb - x0]
    aa = a[ya - y0 : yb - y0, xa - x0 : xb - x0][..., None]
    layer[ya:yb, xa:xb] = layer[ya:yb, xa:xb] * (1 - aa) + pp * aa
    weight[ya:yb, xa:xb] = np.maximum(weight[ya:yb, xa:xb], aa[..., 0])


forest_area = cv2.morphologyEx(canopy, cv2.MORPH_OPEN, np.ones((15, 15), np.uint8))
forest_area[cv2.dilate(block, np.ones((5, 5), np.uint8)) > 0] = 0
edge = np.zeros_like(forest_area)
cs, _ = cv2.findContours(forest_area, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
for c in cs:
    if cv2.contourArea(c) < 400:
        cv2.drawContours(forest_area, [c], -1, 0, -1)
        continue
    for i in range(0, len(c), 9):
        x, y = c[i][0]
        cv2.circle(edge, (int(x), int(y)), rng.randint(int(m(1.6)), int(m(3.2))), 255, -1)
forest_area = cv2.max(forest_area, edge)
forest_area[cv2.dilate(block, np.ones((3, 3), np.uint8)) > 0] = 0

singles = []
keep_out = cv2.dilate(cv2.max(block, lotMask), np.ones((int(m(3)), int(m(3))), np.uint8))
hub = np.zeros((H, W), np.uint8)
cv2.fillPoly(hub, [cv2.convexHull(np.int32([p for h in houses for p in h]))], 255)
hub = cv2.dilate(hub, np.ones((121, 121), np.uint8))
for _ in range(260):
    x, y = rng.uniform(0, W), rng.uniform(0, H)
    if keep_out[int(y), int(x)] or forest_area[int(y), int(x)]:
        continue
    if hub[int(y), int(x)]:
        singles.append((x, y, rng.uniform(m(1.3), m(2.0))))
    elif rng.random() < 0.55:
        singles.append((x, y, rng.uniform(m(1.8), m(3.0))))
single_mask = np.zeros((H, W), np.uint8)
for x, y, r in singles:
    cv2.circle(single_mask, (int(x), int(y)), int(r), 255, -1)
single_mask[block > 0] = 0

shadow(canvas, cv2.max(forest_area, single_mask), m(1.0), m(1.6), 5, 0.75)

flayer = canvas.copy()
fweight = np.zeros((H, W), np.float32)
step = 70
grid = {}
for y in range(0, H, step):
    for x in range(0, W, step):
        grid[(x, y)] = (x + rng.randint(-20, 20), y + rng.randint(-20, 20))
fa_big = cv2.dilate(forest_area, np.ones((81, 81), np.uint8))
for (x, y), (jx, jy) in sorted(grid.items(), key=lambda k: k[0][1]):
    if 0 <= jx < W and 0 <= jy < H and fa_big[jy, jx]:
        splat(flayer, fweight, jx, jy, 150, 40)
fa = soft(forest_area, 1.2)
over(canvas, flayer, fa)

slayer = canvas.copy()
sweight = np.zeros((H, W), np.float32)
for x, y, r in singles:
    splat(slayer, sweight, x, y, int(r * 2 + 8), r * 0.7, bright=95)
over(canvas, slayer, soft(single_mask, 1.0))

rim = cv2.morphologyEx(cv2.max(forest_area, single_mask), cv2.MORPH_GRADIENT, np.ones((3, 3), np.uint8))
canvas[:] = canvas * (1 - soft(rim, 0.8)[..., None] * 0.25)

if lot is not None:
    asphalt = np.zeros((H, W, 3), np.float32) + np.float32([124, 122, 120]) + noise(20, 5) + noise(3, 4)
    shadow(canvas, lotMask, m(0.4), m(0.6), 3, 0.4)
    over(canvas, asphalt, soft(lotMask, 0.8))
    seg = None
    for r in aisles:
        for a, b in zip(r, r[1:]):
            L = math.hypot(b[0] - a[0], b[1] - a[1])
            if inside(lotMask, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2) and (seg is None or L > seg[0]):
                seg = (L, a, b)
    if seg:
        _, a, b = seg
        ux, uy = (b[0] - a[0]) / seg[0], (b[1] - a[1]) / seg[0]
        ax, ay = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
    else:
        (ax, ay), (rw, rh), ang = cv2.minAreaRect(np.float32(lot))
        ux, uy = math.cos(math.radians(ang)), math.sin(math.radians(ang))
    nx, ny = -uy, ux
    pu = [(x - ax) * ux + (y - ay) * uy for x, y in lot]
    pn = [(x - ax) * nx + (y - ay) * ny for x, y in lot]
    inner = cv2.erode(lotMask, np.ones((int(m(1.6)), int(m(1.6))), np.uint8))
    lines = np.zeros((H, W), np.uint8)
    cars = []
    stall_w, stall_l, aisle_w = m(2.6), m(5.0), m(6.5)
    period = 2 * stall_l + aisle_w
    at = lambda t, o: (ax + ux * t + nx * o, ay + uy * t + ny * o)
    for k in range(int(min(pn) // period) - 1, int(max(pn) // period) + 2):
        start = k * period + aisle_w / 2
        t = min(pu)
        while t < max(pu):
            for side in (0, 1):
                o0 = start + side * stall_l
                p0, p1 = at(t, o0), at(t, o0 + stall_l)
                q0, q1 = at(t + stall_w, o0), at(t + stall_w, o0 + stall_l)
                if all(inside(inner, *p) for p in (p0, p1, q0, q1)):
                    cv2.line(lines, tuple(map(int, p0)), tuple(map(int, p1)), 255, 2, cv2.LINE_AA)
                    cv2.line(lines, tuple(map(int, q0)), tuple(map(int, q1)), 255, 2, cv2.LINE_AA)
                    c0, c1 = at(t, start + stall_l), at(t + stall_w, start + stall_l)
                    cv2.line(lines, tuple(map(int, c0)), tuple(map(int, c1)), 255, 2, cv2.LINE_AA)
                    if rng.random() < 0.3:
                        cars.append(at(t + stall_w / 2, o0 + stall_l / 2))
            t += stall_w
    over(canvas, np.full((H, W, 3), 236, np.float32), soft(lines, 0.4) * 0.85)
    for mx, my in cars:
        body = np.zeros((H, W), np.uint8)
        L, Wd = m(4.4) / 2, m(1.8) / 2
        corners = [(mx + nx * sl + ux * sw, my + ny * sl + uy * sw) for sl, sw in ((-L, -Wd), (L, -Wd), (L, Wd), (-L, Wd))]
        cv2.fillPoly(body, [np.int32(corners)], 255, cv2.LINE_AA)
        shadow(canvas, body, m(0.5), m(0.7), 2, 0.6)
        col = rng.choice([(245, 245, 245), (240, 240, 240), (60, 60, 200), (200, 120, 50), (90, 90, 90)])
        over(canvas, np.full((H, W, 3), col, np.float32), soft(body, 0.6))
        glass = np.zeros((H, W), np.uint8)
        g = [(mx + nx * sl + ux * sw, my + ny * sl + uy * sw) for sl, sw in ((-L * 0.15, -Wd * 0.8), (L * 0.45, -Wd * 0.8), (L * 0.45, Wd * 0.8), (-L * 0.15, Wd * 0.8))]
        cv2.fillPoly(glass, [np.int32(g)], 255, cv2.LINE_AA)
        over(canvas, np.full((H, W, 3), (70, 55, 45), np.float32), soft(glass, 0.5) * 0.9)


lot_img = canvas.copy()


def stroke(lines, width, color, tex=None):
    mk = np.zeros((H, W), np.uint8)
    for l in lines:
        cv2.polylines(mk, [np.int32(l)], False, 255, max(1, int(width)), cv2.LINE_AA)
    layer = np.zeros((H, W, 3), np.float32) + np.float32(color)
    if tex is not None:
        layer += tex
    over(canvas, layer, soft(mk, 0.6))
    return mk


all_house_block = np.zeros((H, W), np.uint8)
for h in houses:
    cv2.fillPoly(all_house_block, [np.int32(h)], 255)
road_all = np.zeros((H, W), np.uint8)
for r in roads:
    cv2.polylines(road_all, [np.int32(r)], False, 255, int(m(7.2)), cv2.LINE_AA)
shadow(canvas, road_all, 0, m(0.3), 2, 0.35)
foot_all = np.zeros((H, W), np.uint8)
for l in foots:
    cv2.polylines(foot_all, [np.int32(l)], False, 255, int(m(3.0)), cv2.LINE_AA)
for l in tunnels:
    cv2.polylines(foot_all, [np.int32(l)], False, 255, int(m(3.0)), cv2.LINE_AA)
shadow(canvas, foot_all, 0, m(0.25), 2, 0.25)
sand_tex = noise(10, 6) + noise(2, 4)
stroke(walks, m(3.0), (92, 152, 196), sand_tex)
stroke(walks, m(2.3), (128, 190, 226), sand_tex)
tun_mask = np.zeros((H, W), np.uint8)
for l in tunnels:
    cv2.polylines(tun_mask, [np.int32(l)], False, 255, int(m(3.0)), cv2.LINE_AA)
dapple = np.clip(noise(5, 0.5)[..., 0] + 0.6, 0.2, 1.0)
canvas[:] = canvas * (1 - (soft(tun_mask, 0.8) * 0.32 * dapple)[..., None])
tlayer = canvas.copy()
dummy_w = np.zeros((H, W), np.float32)
tmask = np.zeros((H, W), np.uint8)
for l in tunnels:
    for (x0, y0), (x1, y1) in zip(l, l[1:]):
        L = math.hypot(x1 - x0, y1 - y0)
        if L < 1:
            continue
        tx, ty = -(y1 - y0) / L, (x1 - x0) / L
        n = int(L / m(2.0)) + 1
        for i in range(n):
            t = (i + rng.random()) / n
            for side in (-1, 1):
                r = m(rng.uniform(1.8, 2.6))
                off = side * (r + m(rng.uniform(1.0, 1.4)))
                cx, cy = x0 + (x1 - x0) * t + tx * off, y0 + (y1 - y0) * t + ty * off
                splat(tlayer, dummy_w, cx, cy, int(2 * r + 6), r * 0.7, bright=85)
                cv2.circle(tmask, (int(cx), int(cy)), int(r), 255, -1, cv2.LINE_AA)
tmask[cv2.dilate(cv2.max(all_house_block, road_all), np.ones((3, 3), np.uint8)) > 0] = 0
tmask[cv2.dilate(lotMask, np.ones((int(m(1.5)), int(m(1.5))), np.uint8)) > 0] = 0
shadow(canvas, tmask, m(0.6), m(0.9), 4, 0.6)
over(canvas, tlayer, soft(tmask, 1.0))
stroke(roads, m(7.2), (110, 165, 200), sand_tex)
stroke(roads, m(6.0), (236, 236, 232))
stroke(roads, m(5.5), (100, 99, 97), noise(4, 4))
dash = np.zeros((H, W), np.uint8)
for l in roads:
    for (x0, y0), (x1, y1) in zip(l, l[1:]):
        L = math.hypot(x1 - x0, y1 - y0)
        t = 0.0
        while t < L:
            a, b = t / L, min(t + m(1.6), L) / L
            cv2.line(dash, (int(x0 + (x1 - x0) * a), int(y0 + (y1 - y0) * a)), (int(x0 + (x1 - x0) * b), int(y0 + (y1 - y0) * b)), 255, 2, cv2.LINE_AA)
            t += m(3.4)
over(canvas, np.full((H, W, 3), (120, 205, 240), np.float32), soft(dash, 0.3) * 0.9)
if lot is not None:
    over(canvas, lot_img, soft(lotMask, 0.8))

FLOWER_SRC = (418, 288, 525, 428)
fx0, fy0, fx1, fy1 = FLOWER_SRC
outer = np.zeros((H, W), np.uint8)
for l in open_foots:
    cv2.polylines(outer, [np.int32(l)], False, 255, int(m(5.6)), cv2.LINE_AA)
bed = cv2.subtract(outer, cv2.dilate(foot_all, np.ones((3, 3), np.uint8)))
bed = cv2.bitwise_and(bed, hub)
bed[cv2.dilate(cv2.max(road_all, cv2.max(all_house_block, lotMask)), np.ones((9, 9), np.uint8)) > 0] = 0
bed[(noise(18, 1.0)[..., 0] < -0.55)] = 0
bed = cv2.morphologyEx(bed, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
blayer = canvas.copy()
ys, xs = np.where(bed > 0)
for k in range(0, len(xs), 10):
    i = rng.randrange(len(xs))
    x, y = int(xs[i]), int(ys[i])
    sz = int(m(2.4))
    sx, sy = rng.randint(fx0, fx1 - sz), rng.randint(fy0, fy1 - sz)
    a = disc(sz, sz * 0.25)[..., None]
    xa, ya = x - sz // 2, y - sz // 2
    if xa < 0 or ya < 0 or xa + sz > W or ya + sz > H:
        continue
    blayer[ya : ya + sz, xa : xa + sz] = blayer[ya : ya + sz, xa : xa + sz] * (1 - a) + ART[sy : sy + sz, sx : sx + sz] * a
bh = cv2.cvtColor(np.clip(blayer, 0, 255).astype(np.uint8), cv2.COLOR_BGR2HSV).astype(np.float32)
bh[..., 1] = np.clip(bh[..., 1] * 1.25, 0, 255)
bh[..., 2] = np.clip(bh[..., 2] * 1.1, 0, 255)
blayer = cv2.cvtColor(bh.astype(np.uint8), cv2.COLOR_HSV2BGR).astype(np.float32)
shadow(canvas, bed, m(0.3), m(0.4), 2, 0.45)
over(canvas, blayer, soft(bed, 0.7))

plaza = np.zeros((H, W), np.uint8)
P = (int(PLAZA[0]), int(PLAZA[1]))
cv2.circle(plaza, P, int(PLAZA_R), 255, -1, cv2.LINE_AA)
shadow(canvas, plaza, 0, m(0.4), 3, 0.35)
over(canvas, np.zeros((H, W, 3), np.float32) + np.float32((128, 186, 222)) + sand_tex, soft(plaza, 0.6))
for rr, col in ((1.0, (80, 135, 175)), (0.72, (100, 160, 200)), (0.45, (100, 160, 200))):
    ring = np.zeros((H, W), np.uint8)
    cv2.circle(ring, P, int(PLAZA_R * rr), 255, 2, cv2.LINE_AA)
    over(canvas, np.full((H, W, 3), col, np.float32), soft(ring, 0.4))
centre = np.zeros((H, W), np.uint8)
cv2.circle(centre, P, int(PLAZA_R * 0.22), 255, -1, cv2.LINE_AA)
shadow(canvas, centre, m(0.5), m(0.7), 3, 0.6)
clayer = canvas.copy()
splat(clayer, np.zeros((H, W), np.float32), P[0], P[1], int(PLAZA_R * 0.44) + 4, PLAZA_R * 0.15, bright=105)
over(canvas, clayer, soft(centre, 0.6))

for w in waters:
    pm = np.zeros((H, W), np.uint8)
    cv2.fillPoly(pm, [np.int32(w)], 255, cv2.LINE_AA)
    stone = cv2.dilate(pm, np.ones((int(m(2.2)), int(m(2.2))), np.uint8))
    shadow(canvas, stone, 0, m(0.4), 3, 0.4)
    over(canvas, np.zeros((H, W, 3), np.float32) + np.float32((150, 165, 175)) + noise(2, 8), soft(stone, 0.6))
    ys, xs = np.where(pm > 0)
    cx, cy = (xs.mean(), ys.mean()) if len(xs) else (0, 0)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    d = np.clip(np.hypot(xx - cx, yy - cy) / m(14), 0, 1)[..., None]
    water = np.float32((200, 175, 60)) * (1 - d) + np.float32((150, 120, 40)) * d
    rip = np.sin((xx * 0.8 + yy * 0.3) / 6 + noise(30, 1.6)[..., 0] * 3)[..., None]
    water = water + rip * 7 + noise(3, 3)
    inner = cv2.erode(pm, np.ones((5, 5), np.uint8))
    over(canvas, water, soft(inner, 0.8))
    for _ in range(6):
        k = rng.randrange(len(xs))
        x, y = xs[k], ys[k]
        sz = int(m(3))
        if inner[min(H - 1, y + sz // 2), min(W - 1, x + sz // 2)] == 0 or inner[max(0, y - sz // 2), max(0, x - sz // 2)] == 0:
            continue
        sx, sy = rng.randint(385, 428 - min(sz, 40)), rng.randint(332, 397 - min(sz, 40))
        pl = cv2.resize(ART[sy : sy + min(sz, 40), sx : sx + min(sz, 40)], (sz, sz))
        a = disc(sz, sz * 0.25)[..., None]
        xa, ya = x - sz // 2, y - sz // 2
        if xa < 0 or ya < 0 or xa + sz > W or ya + sz > H:
            continue
        canvas[ya : ya + sz, xa : xa + sz] = canvas[ya : ya + sz, xa : xa + sz] * (1 - a) + pl * a


def dedupe(poly):
    return poly[:-1] if poly[0] == poly[-1] else poly


def order_quad(q):
    q = np.float32(q)
    c = q.mean(0)
    ang = np.arctan2(q[:, 1] - c[1], q[:, 0] - c[0])
    q = q[np.argsort(ang)]
    k = int(np.argmin(q[:, 1]))
    return np.roll(q, -k, 0)


TUNNEL = np.float32([(222, 687), (372, 687), (372, 719), (222, 719)])
GABLE = np.float32([(728, 634), (822, 700), (600, 972), (518, 920)])
PYRAMID = np.float32([(885, 405), (1088, 475), (992, 640), (792, 575)])


def warp_onto(src_quad, dst_quad, mask, tile=False):
    dst_quad = np.float32(dst_quad)
    if not tile:
        cells = [dst_quad]
    else:
        sl = np.linalg.norm(src_quad[1] - src_quad[0])
        sw = np.linalg.norm(src_quad[2] - src_quad[1])
        dl = np.linalg.norm(dst_quad[1] - dst_quad[0])
        dw = np.linalg.norm(dst_quad[2] - dst_quad[1])
        nl = max(1, round(dl / (sl * 1.15)))
        nw = max(1, round(dw / (sw * 2.5)))
        a, b, c, d = dst_quad
        lerp = lambda p, q, t: p + (q - p) * t
        cells = []
        for i in range(nl):
            for j in range(nw):
                t0, t1, u0, u1 = i / nl, (i + 1) / nl, j / nw, (j + 1) / nw
                if i % 2:
                    t0, t1 = t1, t0
                if j % 2:
                    u0, u1 = u1, u0
                top0, top1 = lerp(a, b, t0), lerp(a, b, t1)
                bot0, bot1 = lerp(d, c, t0), lerp(d, c, t1)
                cells.append(np.float32([lerp(top0, bot0, u0), lerp(top1, bot1, u0), lerp(top1, bot1, u1), lerp(top0, bot0, u1)]))
    roof = np.zeros((H, W, 3), np.float32)
    for q in cells:
        Mx = cv2.getPerspectiveTransform(np.float32(src_quad), q)
        part = cv2.warpPerspective(ART, Mx, (W, H), flags=cv2.INTER_CUBIC)
        cm = np.zeros((H, W), np.uint8)
        cv2.fillPoly(cm, [np.int32(np.round(q))], 255)
        cm = cv2.dilate(cm, np.ones((3, 3), np.uint8))
        roof[cm > 0] = part[cm > 0]
    roof = cv2.addWeighted(roof, 1.5, cv2.GaussianBlur(roof, (0, 0), 1.4), -0.5, 0)
    over(canvas, roof, soft(mask, 0.7))


def long_rect(poly):
    (cx, cy), (rw, rh), ang = cv2.minAreaRect(np.float32(poly))
    box = cv2.boxPoints(((cx, cy), (rw, rh), ang))
    box = order_quad(box)
    e0 = np.linalg.norm(box[1] - box[0])
    e1 = np.linalg.norm(box[2] - box[1])
    return box, e0 >= e1


all_houses = np.zeros((H, W), np.uint8)
for h in houses:
    cv2.fillPoly(all_houses, [np.int32(dedupe(h))], 255, cv2.LINE_AA)
shadow(canvas, all_houses, m(1.4), m(2.0), 4, 0.8)

for h in houses:
    poly = dedupe(h)
    mk = np.zeros((H, W), np.uint8)
    cv2.fillPoly(mk, [np.int32(poly)], 255, cv2.LINE_AA)
    wall = cv2.warpAffine(mk, np.float32([[1, 0, 0], [0, 1, m(0.9)]]), (W, H))
    over(canvas, np.full((H, W, 3), (120, 140, 105), np.float32), soft(wall, 0.6))
    box, long_first = long_rect(poly)
    e = [np.linalg.norm(box[(i + 1) % 4] - box[i]) for i in range(4)]
    aspect = max(e) / max(1, min(e))
    cx, cy = np.float32(poly).mean(0)
    if aspect < 1.6 and len(poly) == 4:
        warp_onto(PYRAMID, order_quad(poly), mk)
    else:
        dst = box if long_first else np.roll(box, -1, 0)
        src = TUNNEL if cx < W * 0.5 and cy > H * 0.35 else GABLE
        if src is GABLE:
            g = order_quad(GABLE)
            ge = [np.linalg.norm(g[(i + 1) % 4] - g[i]) for i in range(4)]
            src = g if ge[0] >= ge[1] else np.roll(g, -1, 0)
        warp_onto(src, dst, mk, tile=src is TUNNEL)
    outline = np.zeros((H, W), np.uint8)
    cv2.polylines(outline, [np.int32(poly)], True, 255, 2, cv2.LINE_AA)
    over(canvas, np.full((H, W, 3), (235, 245, 240), np.float32), soft(outline, 0.3) * 0.8)

yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
light = 1.06 - 0.12 * ((xx / W) * 0.4 + (yy / H) * 0.6)
canvas *= light[..., None]
canvas *= np.float32([0.95, 1.0, 1.06])
vig = 1 - 0.16 * np.clip((np.hypot((xx - W / 2) / (W / 2), (yy - H / 2) / (H / 2)) - 0.6) / 0.8, 0, 1) ** 1.5
canvas *= vig[..., None]
img = np.clip(canvas, 0, 255).astype(np.uint8)

pil = Image.fromarray(cv2.cvtColor(img, cv2.COLOR_BGR2RGB))
dr = ImageDraw.Draw(pil)
font = ImageFont.truetype("C:/Windows/Fonts/arialbd.ttf", int(m(3.4)))
for f in feats:
    if f["kind"] not in ("parking", "toilets"):
        continue
    x, y = px(f["pt"])
    if not (0 <= x <= W and 0 <= y <= H):
        continue
    label = "P" if f["kind"] == "parking" else "WC"
    w = m(5) if label == "P" else m(7.5)
    hh = m(4.6)
    fill = (43, 127, 174) if label == "P" else (255, 253, 248)
    tc = (255, 255, 255) if label == "P" else (27, 90, 51)
    dr.rounded_rectangle([x - w / 2 + 2, y - hh / 2 + 3, x + w / 2 + 2, y + hh / 2 + 3], radius=m(1.2), fill=(20, 40, 25))
    dr.rounded_rectangle([x - w / 2, y - hh / 2, x + w / 2, y + hh / 2], radius=m(1.2), fill=fill, outline=(27, 90, 51), width=int(m(0.5)))
    dr.text((x, y), label, font=font, fill=tc, anchor="mm")
pil.save(OUT)
print("trees", len(singles), "lot", lot is not None, "cars", len(cars) if lot is not None else 0)

import json, math, random, sys
import cv2
import numpy as np

ROOT = sys.argv[1]
OUT = sys.argv[2]
SAT = sys.argv[3]

B = dict(north=18.888385, south=18.886315, west=98.8611, east=98.86285)
W, H = 1440, 1800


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


data = json.load(open(f"{ROOT}/tools/data/greenhouse-osm.json", encoding="utf-8"))
feats = data["features"]
of = lambda k: [f for f in feats if f["kind"] == k]

rng = random.Random(11)
f1 = lambda v: f"{v:.1f}"


def d_line(pts, close=False):
    s = "M" + " L".join(f"{f1(x)},{f1(y)}" for x, y in pts)
    return s + (" Z" if close else "")


roads = [[px(p) for p in f["line"]] for f in of("road")]
foots = [[px(p) for p in f["line"]] for f in of("foot")]
houses = [[px(p) for p in f["line"]] for f in of("glasshouse")]
waters = [[px(p) for p in f["line"]] for f in of("water")]

sat = cv2.imread(SAT)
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
for h in houses:
    cv2.fillPoly(block, [np.int32(h)], 255)
    cv2.polylines(block, [np.int32(h)], True, 255, int(m(5)))
for w in waters:
    cv2.fillPoly(block, [np.int32(w)], 255)
    cv2.polylines(block, [np.int32(w)], True, 255, int(m(3)))

houseMask = np.zeros((H, W), np.uint8)
for h in houses:
    cv2.fillPoly(houseMask, [np.int32(h)], 255)
paved[cv2.dilate(houseMask, np.ones((15, 15), np.uint8)) > 0] = 0

PLAZA = px((18.88774, 98.86163))
PLAZA_R = m(11.5)
cv2.circle(block, (int(PLAZA[0]), int(PLAZA[1])), int(PLAZA_R + m(2)), 255, -1)

lot_contours = []
paved = cv2.morphologyEx(paved, cv2.MORPH_CLOSE, np.ones((41, 41), np.uint8))
paved = cv2.morphologyEx(paved, cv2.MORPH_OPEN, np.ones((31, 31), np.uint8))
cs, _ = cv2.findContours(paved, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
cands = []
for c in cs:
    x, y, w, h = cv2.boundingRect(c)
    if x + w / 2 < W * 0.65 or y + h / 2 < H * 0.6:
        continue
    cands.append(c)
if cands:
    c = max(cands, key=cv2.contourArea)
    lot_contours.append(cv2.approxPolyDP(c, 10, True)[:, 0, :].tolist())
lotMask = np.zeros((H, W), np.uint8)
for c in lot_contours:
    cv2.fillPoly(lotMask, [np.int32(c)], 255)
block = cv2.max(block, cv2.dilate(lotMask, np.ones((17, 17), np.uint8)))

forest_contours = []
floor = cv2.erode(canopy, np.ones((25, 25), np.uint8))
floor = cv2.threshold(cv2.GaussianBlur(floor, (0, 0), 6), 127, 255, cv2.THRESH_BINARY)[1]
cs, _ = cv2.findContours(floor, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
for c in cs:
    if cv2.contourArea(c) < 6000:
        continue
    forest_contours.append(cv2.approxPolyDP(c, 5, True)[:, 0, :].tolist())

out = []
add = out.append
add(f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">')
add("<defs>")
add('<linearGradient id="glass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F4FBF8"/><stop offset="1" stop-color="#BFE1DE"/></linearGradient>')
add('<radialGradient id="pond" cx="0.45" cy="0.4" r="0.7"><stop offset="0" stop-color="#7FD0E6"/><stop offset="1" stop-color="#3E9BBE"/></radialGradient>')
add('<radialGradient id="plaza" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#E9D2A6"/><stop offset="1" stop-color="#D4B27C"/></radialGradient>')
add("</defs>")

add('<g id="ground">')
add(f'<rect width="{W}" height="{H}" fill="#A6CC6B"/>')
for _ in range(420):
    x, y = rng.uniform(0, W), rng.uniform(0, H)
    rx, ry = rng.uniform(m(3), m(9)), rng.uniform(m(2), m(6))
    col = rng.choice(["#B4D57A", "#98C25F", "#B9D985", "#9BC463"])
    add(f'<ellipse cx="{f1(x)}" cy="{f1(y)}" rx="{f1(rx)}" ry="{f1(ry)}" fill="{col}" opacity="0.55" transform="rotate({rng.randint(0, 179)} {f1(x)} {f1(y)})"/>')
add("</g>")

add('<g id="forest-floor">')
for c in forest_contours:
    add(f'<path d="{d_line(c, True)}" fill="#5E9444" stroke="#557F3B" stroke-width="{f1(m(1.2))}" stroke-linejoin="round"/>')
add("</g>")

add('<g id="car-park">')
for c in lot_contours:
    add(f'<path d="{d_line(c, True)}" fill="#C9C3B4" stroke="#EFE8D6" stroke-width="{f1(m(1.4))}" stroke-linejoin="round"/>')
add("</g>")

add('<g id="pond">')
for w in waters:
    add(f'<path d="{d_line(w, True)}" fill="#8B8676" stroke="#8B8676" stroke-width="{f1(m(2.4))}" stroke-linejoin="round"/>')
    add(f'<path d="{d_line(w, True)}" fill="url(#pond)" stroke="#B7E3EE" stroke-width="{f1(m(0.6))}" stroke-linejoin="round"/>')
    cx = sum(p[0] for p in w) / len(w)
    cy = sum(p[1] for p in w) / len(w)
    for i in range(7):
        a = rng.uniform(0, 6.28)
        r = rng.uniform(m(1.5), m(6))
        x, y = cx + math.cos(a) * r * 1.6, cy + math.sin(a) * r * 0.8
        if cv2.pointPolygonTest(np.float32(w), (x, y), True) < m(1.5):
            continue
        add(f'<circle cx="{f1(x)}" cy="{f1(y)}" r="{f1(m(0.9))}" fill="#4FA05A"/>')
        add(f'<circle cx="{f1(x + m(0.2))}" cy="{f1(y - m(0.2))}" r="{f1(m(0.35))}" fill="#F3B6D0"/>')
add("</g>")


def edge_stroke(lines, outer, inner, wo, wi, gid):
    add(f'<g id="{gid}">')
    for l in lines:
        add(f'<path d="{d_line(l)}" fill="none" stroke="{outer}" stroke-width="{f1(wo)}" stroke-linecap="round" stroke-linejoin="round"/>')
    for l in lines:
        add(f'<path d="{d_line(l)}" fill="none" stroke="{inner}" stroke-width="{f1(wi)}" stroke-linecap="round" stroke-linejoin="round"/>')
    add("</g>")


edge_stroke(foots, "#C4A466", "#E8D3A0", m(2.6), m(1.9), "footpaths")
edge_stroke(roads, "#EDE5CF", "#A9A497", m(6.6), m(5.0), "roads")
add('<g id="road-centre">')
for l in roads:
    add(f'<path d="{d_line(l)}" fill="none" stroke="#D9D3C2" stroke-width="{f1(m(0.25))}" stroke-dasharray="{f1(m(1.6))} {f1(m(1.8))}" stroke-linecap="round"/>')
add("</g>")

add('<g id="plaza">')
add(f'<circle cx="{f1(PLAZA[0])}" cy="{f1(PLAZA[1])}" r="{f1(PLAZA_R)}" fill="url(#plaza)" stroke="#B48C55" stroke-width="{f1(m(0.7))}"/>')
for rr in (0.7, 0.42):
    add(f'<circle cx="{f1(PLAZA[0])}" cy="{f1(PLAZA[1])}" r="{f1(PLAZA_R * rr)}" fill="none" stroke="#C29E68" stroke-width="{f1(m(0.4))}"/>')
add(f'<circle cx="{f1(PLAZA[0])}" cy="{f1(PLAZA[1])}" r="{f1(PLAZA_R * 0.18)}" fill="#7DB35A" stroke="#B48C55" stroke-width="{f1(m(0.4))}"/>')
add("</g>")

add('<g id="flowerbeds">')
core = np.zeros((H, W), np.uint8)
allh = np.int32([p for h in houses for p in h])
cv2.fillPoly(core, [cv2.convexHull(allh)], 255)
core = cv2.dilate(core, np.ones((61, 61), np.uint8))
FLOWERS = ["#E8507A", "#F2A1C2", "#F6D046", "#FFFFFF", "#B57AD6", "#E8603C"]
for l in foots:
    for (x0, y0), (x1, y1) in zip(l, l[1:]):
        seg = math.hypot(x1 - x0, y1 - y0)
        n = int(seg / m(5))
        for i in range(n):
            if rng.random() < 0.45:
                continue
            t = (i + rng.random()) / max(n, 1)
            nx, ny = -(y1 - y0) / seg, (x1 - x0) / seg
            side = rng.choice([-1, 1]) * m(2.6)
            x, y = x0 + (x1 - x0) * t + nx * side, y0 + (y1 - y0) * t + ny * side
            if not (0 <= int(x) < W and 0 <= int(y) < H) or core[int(y), int(x)] == 0 or houseMask[int(y), int(x)]:
                continue
            add(f'<ellipse cx="{f1(x)}" cy="{f1(y)}" rx="{f1(m(1.6))}" ry="{f1(m(1.0))}" fill="#5A9440"/>')
            col = rng.choice(FLOWERS)
            for _ in range(5):
                add(f'<circle cx="{f1(x + rng.uniform(-m(1.1), m(1.1)))}" cy="{f1(y + rng.uniform(-m(0.6), m(0.6)))}" r="{f1(m(0.32))}" fill="{col}"/>')
add("</g>")


def long_axis(poly):
    best = None
    for (x0, y0), (x1, y1) in zip(poly, poly[1:] + poly[:1]):
        L = math.hypot(x1 - x0, y1 - y0)
        if best is None or L > best[0]:
            best = (L, (x1 - x0) / L, (y1 - y0) / L)
    return best[1], best[2]


def clip_lines(poly, ux, uy, step):
    nx, ny = -uy, ux
    proj = [x * nx + y * ny for x, y in poly]
    lo, hi = min(proj), max(proj)
    res = []
    k = lo + step / 2
    while k < hi:
        hits = []
        for (x0, y0), (x1, y1) in zip(poly, poly[1:] + poly[:1]):
            p0, p1 = x0 * nx + y0 * ny - k, x1 * nx + y1 * ny - k
            if (p0 < 0) != (p1 < 0):
                t = p0 / (p0 - p1)
                hx, hy = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
                hits.append((hx * ux + hy * uy, hx, hy))
        hits.sort()
        for a, b in zip(hits[0::2], hits[1::2]):
            res.append(((a[1], a[2]), (b[1], b[2])))
        k += step
    return res


def dedupe(poly):
    if poly[0] == poly[-1]:
        poly = poly[:-1]
    return poly


add('<g id="glasshouse-shadows">')
for h in houses:
    sh = [(x + m(1.3), y + m(1.8)) for x, y in dedupe(h)]
    add(f'<path d="{d_line(sh, True)}" fill="#24452A" opacity="0.35"/>')
add("</g>")

add('<g id="glasshouses">')
for idx, h in enumerate(houses):
    poly = dedupe(h)
    ux, uy = long_axis(poly)
    xs, ys = [p[0] for p in poly], [p[1] for p in poly]
    proj_u = [x * ux + y * uy for x, y in poly]
    proj_n = [-x * uy + y * ux for x, y in poly]
    aspect = (max(proj_u) - min(proj_u)) / max(1, (max(proj_n) - min(proj_n)))
    add(f'<g id="house-{idx + 1}">')
    if aspect < 1.6 and len(poly) == 4:
        cx, cy = sum(xs) / 4, sum(ys) / 4
        shades = ["#DDF0EC", "#B4D9D6", "#9CCBCB", "#C8E6E2"]
        add(f'<path d="{d_line(poly, True)}" fill="#A9D3D1"/>')
        for i in range(4):
            a, b = poly[i], poly[(i + 1) % 4]
            add(f'<path d="{d_line([a, b, (cx, cy)], True)}" fill="{shades[i]}"/>')
            for t in (0.33, 0.66):
                pa = (a[0] + (cx - a[0]) * t, a[1] + (cy - a[1]) * t)
                pb = (b[0] + (cx - b[0]) * t, b[1] + (cy - b[1]) * t)
                add(f'<path d="{d_line([pa, pb])}" fill="none" stroke="#FFFFFF" stroke-opacity="0.6" stroke-width="{f1(m(0.25))}"/>')
            add(f'<path d="{d_line([a, (cx, cy)])}" fill="none" stroke="#5F8C8E" stroke-width="{f1(m(0.45))}"/>')
        add(f'<circle cx="{f1(cx)}" cy="{f1(cy)}" r="{f1(m(1.4))}" fill="#E8F6F4" stroke="#5F8C8E" stroke-width="{f1(m(0.35))}"/>')
    else:
        add(f'<path d="{d_line(poly, True)}" fill="url(#glass)"/>')
        for a, b in clip_lines(poly, ux, uy, m(1.05)):
            add(f'<path d="M{f1(a[0])},{f1(a[1])} L{f1(b[0])},{f1(b[1])}" stroke="#FFFFFF" stroke-opacity="0.75" stroke-width="{f1(m(0.28))}"/>')
        for a, b in clip_lines(poly, -uy, ux, m(3.2)):
            add(f'<path d="M{f1(a[0])},{f1(a[1])} L{f1(b[0])},{f1(b[1])}" stroke="#8DB4B4" stroke-opacity="0.8" stroke-width="{f1(m(0.22))}"/>')
        if len(poly) == 4:
            mids = []
            for (x0, y0), (x1, y1) in zip(poly, poly[1:] + poly[:1]):
                L = math.hypot(x1 - x0, y1 - y0)
                if abs((x1 - x0) / L * uy - (y1 - y0) / L * ux) > 0.7:
                    mids.append(((x0 + x1) / 2, (y0 + y1) / 2))
            if len(mids) == 2:
                add(f'<path d="{d_line(mids)}" stroke="#FFFFFF" stroke-width="{f1(m(0.6))}" stroke-linecap="round"/>')
    add(f'<path d="{d_line(poly, True)}" fill="none" stroke="#2F7D4A" stroke-width="{f1(m(0.85))}" stroke-linejoin="round"/>')
    add("</g>")
add("</g>")

pts = []
cell = m(3.6)
yy = 0.0
while yy < H:
    xx = 0.0
    while xx < W:
        x, y = xx + rng.uniform(0, cell), yy + rng.uniform(0, cell)
        ix, iy = int(x), int(y)
        if 0 <= ix < W and 0 <= iy < H and canopy[iy, ix] and not block[iy, ix]:
            pts.append((x, y, rng.uniform(m(2.6), m(4.6))))
        xx += cell
    yy += cell
for _ in range(60):
    x, y = rng.uniform(0, W), rng.uniform(0, H)
    if not block[int(y), int(x)] and not canopy[int(y), int(x)] and not lotMask[int(y), int(x)]:
        pts.append((x, y, rng.uniform(m(1.8), m(2.8))))
pts.sort(key=lambda p: p[1])

CROWNS = [("#3F7F3A", "#5FA04B", "#86C064"), ("#467F33", "#6AA543", "#93C86A"), ("#356E3B", "#4F8F47", "#77B062"), ("#4C8A2F", "#73AE3E", "#A3D16A")]
BLOSSOM = [("#B5446A", "#E0679A", "#F4A3C5"), ("#C0392B", "#E05A45", "#F59A7C"), ("#B08A1E", "#E2B83A", "#F4DC7A")]
add('<g id="tree-shadows">')
for x, y, r in pts:
    add(f'<circle cx="{f1(x + r * 0.35)}" cy="{f1(y + r * 0.45)}" r="{f1(r)}" fill="#1F3D22" opacity="0.28"/>')
add("</g>")
add('<g id="trees">')
for x, y, r in pts:
    dark, mid, light = rng.choice(BLOSSOM) if rng.random() < 0.025 else rng.choice(CROWNS)
    add(f'<circle cx="{f1(x)}" cy="{f1(y)}" r="{f1(r)}" fill="{dark}"/>')
    for k in range(3):
        a = rng.uniform(0, 6.28)
        add(f'<circle cx="{f1(x + math.cos(a) * r * 0.45)}" cy="{f1(y + math.sin(a) * r * 0.45)}" r="{f1(r * 0.55)}" fill="{mid}"/>')
    add(f'<circle cx="{f1(x - r * 0.28)}" cy="{f1(y - r * 0.3)}" r="{f1(r * 0.38)}" fill="{light}"/>')
add("</g>")

add('<g id="signs">')
for f in feats:
    if f["kind"] not in ("parking", "toilets"):
        continue
    x, y = px(f["pt"])
    if not (0 <= x <= W and 0 <= y <= H):
        continue
    label = "P" if f["kind"] == "parking" else "WC"
    w = m(5) if label == "P" else m(7.5)
    fill = "#2B7FAE" if label == "P" else "#FFFDF8"
    tc = "#FFFFFF" if label == "P" else "#1B5A33"
    add(f'<g transform="translate({f1(x)},{f1(y)})"><rect x="{f1(-w / 2)}" y="{f1(-m(2.3))}" width="{f1(w)}" height="{f1(m(4.6))}" rx="{f1(m(1.2))}" fill="{fill}" stroke="#1B5A33" stroke-width="{f1(m(0.5))}"/><text y="{f1(m(1.3))}" text-anchor="middle" font-family="Arial, sans-serif" font-weight="700" font-size="{f1(m(3.4))}" fill="{tc}">{label}</text></g>')
add("</g>")
add("</svg>")

open(OUT, "w", encoding="utf-8").write("\n".join(out))
print("trees", len(pts), "forest", len(forest_contours), "lots", len(lot_contours), "elements", len(out), "bytes", sum(len(s) for s in out))

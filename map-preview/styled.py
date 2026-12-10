# Preview only: draw the glasshouse area from OpenStreetMap data (_raw/garden.json, ODbL) in the game's colours,
# with station badges and a sample "you are here" dot. Writes B-game-style.html (inline SVG); render.mjs turns it
# into B-game-style.png. The same lat/lng box as osm_tiles.py, Web Mercator, so both pictures line up.
import json, math, os

HERE = os.path.dirname(os.path.abspath(__file__))
BOX = dict(north=18.8890, south=18.8860, west=98.8608, east=98.8634)
W = 1152


def my(lat):
    r = math.radians(lat)
    return math.log(math.tan(r) + 1 / math.cos(r))


H = round(W * (my(BOX['north']) - my(BOX['south'])) / math.radians(BOX['east'] - BOX['west']))


def px(lat, lng):
    x = (lng - BOX['west']) / (BOX['east'] - BOX['west']) * W
    y = (my(BOX['north']) - my(lat)) / (my(BOX['north']) - my(BOX['south'])) * H
    return x, y


M_PER_PX = (BOX['east'] - BOX['west']) * 111_320 * math.cos(math.radians(18.8875)) / W

# station → OSM glasshouse way (name in OSM). 2 and 3 are the two unnamed houses in the row: a guess.
STATIONS = {
    1: (242937666, 'พืชกินแมลง'),
    2: (None, 'ไม้ใบ'),
    3: (None, 'พฤกษศาสตร์พื้นบ้าน'),
    4: (242937674, 'พืชสมุนไพร'),
    5: (242937665, 'วงศ์สับปะรด'),
    6: (242937677, 'บัว'),
    7: (242937652, 'พืชทนแล้ง'),
    8: (242937679, 'ป่าดิบชื้น'),
    9: (242937681, 'กล้วยไม้'),
    10: (242937661, 'ไม้น้ำและผีเสื้อ'),
}
SAMPLE_ME = dict(lat=18.88700, lng=98.86232, acc=8)  # sample position: on the path east of the row


def main():
    d = json.load(open(os.path.join(HERE, '_raw', 'garden.json'), encoding='utf-8'))
    nodes = {e['id']: (e['lat'], e['lon']) for e in d['elements'] if e['type'] == 'node'}
    ways = [e for e in d['elements'] if e['type'] == 'way']

    def pts(w):
        return [px(*nodes[n]) for n in w['nodes'] if n in nodes]

    def path(w, close):
        p = pts(w)
        s = 'M' + ' L'.join(f'{x:.1f},{y:.1f}' for x, y in p)
        return s + (' Z' if close else '')

    def centre(w):
        p = pts(w)[:-1] or pts(w)
        return sum(x for x, _ in p) / len(p), sum(y for _, y in p) / len(p)

    houses = [w for w in ways if w.get('tags', {}).get('building') == 'glasshouse']
    unnamed = sorted([w for w in houses if 'name' not in w['tags']], key=lambda w: centre(w)[1], reverse=True)
    by_id = {w['id']: w for w in houses}
    st_centre = {}
    for sid, (wid, _) in STATIONS.items():
        w = by_id.get(wid) if wid else None
        if w is None:
            w = unnamed[0] if sid == 2 else unnamed[1]
        st_centre[sid] = centre(w)

    out = []
    add = out.append
    # paths and roads
    for w in ways:
        t = w.get('tags', {})
        hw = t.get('highway')
        if hw in ('secondary', 'road', 'service', 'track', 'unclassified', 'residential'):
            add(f'<path d="{path(w, False)}" class="road-edge"/>')
    for w in ways:
        t = w.get('tags', {})
        hw = t.get('highway')
        if hw in ('secondary', 'road', 'service', 'track', 'unclassified', 'residential'):
            add(f'<path d="{path(w, False)}" class="road"/>')
        elif hw in ('footway', 'path', 'steps', 'pedestrian', 'corridor'):
            add(f'<path d="{path(w, False)}" class="foot"/>')
    for w in ways:
        t = w.get('tags', {})
        if t.get('natural') == 'water' or t.get('amenity') == 'fountain':
            add(f'<path d="{path(w, True)}" class="water"/>')
    # glasshouses
    station_way = {}
    for sid, c in st_centre.items():
        station_way[c] = sid
    for w in houses:
        add(f'<path d="{path(w, True)}" class="house"/>')
    for w in ways:
        if w.get('tags', {}).get('building') == 'yes':
            add(f'<path d="{path(w, True)}" class="bldg"/>')
    # parking / toilets
    for e in d['elements']:
        t = e.get('tags', {})
        kind = {'parking': 'P', 'toilets': 'WC'}.get(t.get('amenity'))
        if not kind:
            continue
        if e['type'] == 'node':
            x, y = px(e['lat'], e['lon'])
        elif e['type'] == 'way':
            x, y = centre(e)
        else:
            continue
        if 0 <= x <= W and 0 <= y <= H:
            add(f'<g class="poi" transform="translate({x:.1f},{y:.1f})"><rect x="-22" y="-16" width="44" height="32" rx="9"/><text y="7">{kind}</text></g>')
    # sample "you are here"
    mx, myy = px(SAMPLE_ME['lat'], SAMPLE_ME['lng'])
    r_acc = SAMPLE_ME['acc'] / M_PER_PX
    add(f'<circle cx="{mx:.1f}" cy="{myy:.1f}" r="{r_acc:.1f}" class="acc"/><circle cx="{mx:.1f}" cy="{myy:.1f}" r="13" class="me"/>')
    add(f'<g class="melabel" transform="translate({mx:.1f},{myy - 34:.1f})"><rect x="-70" y="-22" width="140" height="36" rx="18"/><text y="4">คุณอยู่ที่นี่</text></g>')
    # station badges
    for sid, (x, y) in st_centre.items():
        name = STATIONS[sid][1]
        add(f'<g class="st" transform="translate({x:.1f},{y:.1f})"><circle r="24"/><text y="9">{sid}</text></g>')
    svg = '\n'.join(out)
    legend = ''.join(f'<li><b>{sid}</b> {STATIONS[sid][1]}{" (เดา)" if STATIONS[sid][0] is None else ""}</li>' for sid in STATIONS)
    html = f'''<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><title>B game style</title>
<style>
body{{margin:0;background:#fff}}
svg{{display:block;font-family:Prompt,'Leelawadee UI',sans-serif}}
.bg{{fill:#cfe5bf}}
.road-edge{{fill:none;stroke:#c9b98f;stroke-width:30;stroke-linecap:round;stroke-linejoin:round}}
.road{{fill:none;stroke:#f7f2e6;stroke-width:24;stroke-linecap:round;stroke-linejoin:round}}
.foot{{fill:none;stroke:#fffdf8;stroke-width:7;stroke-dasharray:2 11;stroke-linecap:round;opacity:.95}}
.water{{fill:#8ccbe0;stroke:#5aa9c4;stroke-width:3}}
.house{{fill:#e9f6f1;stroke:#2f7d4a;stroke-width:5;stroke-linejoin:round}}
.bldg{{fill:#efe6d2;stroke:#b8a77e;stroke-width:3}}
.poi rect{{fill:#fff;stroke:#2f7d4a;stroke-width:3}}
.poi text{{text-anchor:middle;font-size:20px;font-weight:700;fill:#1b5a33}}
.st circle{{fill:#e8c95a;stroke:#0e2419;stroke-width:4}}
.st text{{text-anchor:middle;font-size:26px;font-weight:700;fill:#0e2419}}
.acc{{fill:rgba(47,125,74,.18);stroke:rgba(47,125,74,.6);stroke-width:2}}
.me{{fill:#2b7de9;stroke:#fff;stroke-width:5}}
.melabel rect{{fill:#0e2419}} .melabel text{{text-anchor:middle;font-size:20px;font-weight:500;fill:#fff}}
.attr{{font-size:18px;fill:#0e2419;opacity:.7}}
</style></head><body>
<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">
<rect class="bg" width="{W}" height="{H}"/>
{svg}
<text class="attr" x="{W - 14}" y="{H - 14}" text-anchor="end">© OpenStreetMap contributors</text>
</svg>
<ul id="legend" style="display:none">{legend}</ul>
</body></html>'''
    open(os.path.join(HERE, 'B-game-style.html'), 'w', encoding='utf-8').write(html)
    print('size', W, H, 'm/px', round(M_PER_PX, 3))
    for sid, (x, y) in st_centre.items():
        print(sid, round(x), round(y))


if __name__ == '__main__':
    main()

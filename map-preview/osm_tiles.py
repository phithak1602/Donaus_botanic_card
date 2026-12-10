# Preview only: stitch the standard OpenStreetMap tiles of the glasshouse area into one picture and crop it to
# an exact lat/lng box (Web Mercator). One-time download of ~30 tiles, cached in _raw/tiles (OSM tile policy:
# no bulk downloading, a clear User-Agent, attribution "© OpenStreetMap contributors").
import math, os, sys, time, urllib.request
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
BOX = dict(north=18.8890, south=18.8860, west=98.8608, east=98.8634)
Z = 19
TS = 256


def merc(lat, lng, z):
    n = 2 ** z
    x = (lng + 180) / 360 * n
    r = math.radians(lat)
    y = (1 - math.log(math.tan(r) + 1 / math.cos(r)) / math.pi) / 2 * n
    return x, y


def main():
    x0, y0 = merc(BOX['north'], BOX['west'], Z)
    x1, y1 = merc(BOX['south'], BOX['east'], Z)
    tx0, ty0, tx1, ty1 = int(x0), int(y0), int(x1), int(y1)
    cache = os.path.join(HERE, '_raw', 'tiles')
    os.makedirs(cache, exist_ok=True)
    big = Image.new('RGB', ((tx1 - tx0 + 1) * TS, (ty1 - ty0 + 1) * TS))
    for tx in range(tx0, tx1 + 1):
        for ty in range(ty0, ty1 + 1):
            f = os.path.join(cache, f'{Z}_{tx}_{ty}.png')
            if not os.path.exists(f):
                req = urllib.request.Request(f'https://tile.openstreetmap.org/{Z}/{tx}/{ty}.png', headers={'User-Agent': 'bcq-map-preview/1.0'})
                with urllib.request.urlopen(req, timeout=30) as r, open(f, 'wb') as o:
                    o.write(r.read())
                time.sleep(0.3)
            big.paste(Image.open(f).convert('RGB'), ((tx - tx0) * TS, (ty - ty0) * TS))
    crop = big.crop((round((x0 - tx0) * TS), round((y0 - ty0) * TS), round((x1 - tx0) * TS), round((y1 - ty0) * TS)))
    crop.save(os.path.join(HERE, 'A-osm-standard.png'))
    print('tiles', (tx1 - tx0 + 1) * (ty1 - ty0 + 1), 'crop', crop.size)


if __name__ == '__main__':
    sys.exit(main())

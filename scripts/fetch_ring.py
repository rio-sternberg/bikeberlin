"""Downloads the open data for everything inside Berlin's S-Bahn ring into data/raw/ring:
the outline (OpenStreetMap), LoD2 buildings and the tree register (Geoportal Berlin, dl-de-zero), streets and shops (OpenStreetMap, ODbL)."""
import json, math, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent)); from build_world import utm, OX, OY
RAW = Path(__file__).resolve().parent.parent / "data/raw/ring"; UA = {"User-Agent": "bikeberlin-data-script", "Accept": "*/*"}
OVER = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter"]

def get(url, data=None, tries=5):
    for n in range(tries):
        try: return urllib.request.urlopen(urllib.request.Request(url, data=data, headers=UA), timeout=170).read()
        except Exception as e:
            if n == tries - 1: raise
            time.sleep(4 * (n + 1))
def over(q, n=0):  # the server may break off early and still answer; it only says so in a remark
    for t in range(5):
        d = json.loads(get(OVER[(n + t) % 2], urllib.parse.urlencode({"data": q}).encode()))
        if "remark" not in d: return d["elements"]
        time.sleep(3 * t + 2)
    raise RuntimeError("incomplete: " + d["remark"][:60])

def ring():
    f = RAW / "ring.json"
    if f.exists(): return json.loads(f.read_text())
    ways = [[(g["lat"], g["lon"]) for g in m["geometry"]] for r in over('[out:json][timeout:60];relation["route"="light_rail"]["ref"="S41"](52.4,13.2,52.6,13.6);out geom;')[:1] for m in r["members"] if m["type"] == "way" and not m["role"].startswith(("platform", "stop"))]
    line = ways.pop(0)
    while ways: # chain the track pieces end to end
        d = lambda a, b: math.hypot(a[0] - b[0], (a[1] - b[1]) * .61)
        i, back = min(((i, b) for i in range(len(ways)) for b in (0, 1)), key=lambda c: d(line[-1], ways[c[0]][-1 if c[1] else 0])); w = ways.pop(i); line += w[::-1] if back else w
    out = [[round(c, 1) for c in utm(*p)] for p in line]; f.write_text(json.dumps(out)); return out

def border():  # the ring, plus the part of Prenzlauer Berg north of the tracks up to Wisbyer Straße
    r = ring(); near = lambda x, y: min(range(len(r)), key=lambda i: math.hypot(r[i][0] - x, r[i][1] - y)); a, b = near(-279, 943), near(1237, 187)
    more = [[-300, 1540], [230, 1530], [620, 1430], [900, 1340], [1290, 1160], [1400, 1060]]
    if a > b: a, b, more = b, a, more[::-1]
    out = r[:a + 1] + more + r[b:]; (RAW / "border.json").write_text(json.dumps(out)); return out

def inside(x, y, r):
    k = False
    for (ax, ay), (bx, by) in zip(r, r[-1:] + r[:-1]):
        if (ay > y) != (by > y) and x < (bx - ax) * (y - ay) / (by - ay) + ax: k = not k
    return k

def save(path, make):
    if not path.exists() or not path.stat().st_size: data = make(); path.with_suffix(".part").write_bytes(data); path.with_suffix(".part").rename(path)
    return path.stat().st_size

if __name__ == "__main__":
    RAW.mkdir(parents=True, exist_ok=True); R = border(); xs, ys = [p[0] for p in R], [p[1] for p in R]
    print("ring", len(R), "points, box", min(xs), max(xs), min(ys), max(ys), "area km2", round(abs(sum(a[0]*b[1]-b[0]*a[1] for a, b in zip(R, R[1:] + R[:1])))/2e6, 1), flush=True)
    km = [(e, n) for e in range(378, 402) for n in range(5810, 5830) if any(inside(e*1000+i*125-OX, n*1000+j*125-OY, R) for i in range(9) for j in range(9))]
    jobs = [(f"lod2 {e}_{n}", RAW/f"LoD2_{e}_{n}.zip", lambda e=e, n=n: get(f"https://gdi.berlin.de/data/a_lod2/atom/LoD2_{e}_{n}.zip")) for e, n in km]
    for t in ("strassenbaeume", "anlagenbaeume"):
        for e, n in km:
            q = urllib.parse.urlencode({"service": "WFS", "version": "2.0.0", "request": "GetFeature", "typeNames": f"baumbestand:{t}", "srsName": "EPSG:25833", "bbox": f"{e*1000},{n*1000},{e*1000+1000},{n*1000+1000},EPSG:25833", "outputFormat": "application/json"})
            jobs.append((t, RAW/f"{t}_{e}_{n}.json", lambda q=q: get("https://gdi.berlin.de/services/wfs/baumbestand?" + q)))
        # bike paths with their own strip of pavement
    x0, x1, y0, y1 = min(xs)+OX, max(xs)+OX, min(ys)+OY, max(ys)+OY
    q = urllib.parse.urlencode({"service": "WFS", "version": "2.0.0", "request": "GetFeature", "typeNames": "radverkehrsanlagen:b_radverkehrsanlagen", "srsName": "EPSG:25833", "bbox": f"{x0},{y0},{x1},{y1},EPSG:25833", "outputFormat": "application/json"})
    jobs.append(("bike paths", RAW/"b_radverkehrsanlagen.json", lambda: get("https://gdi.berlin.de/services/wfs/radverkehrsanlagen?" + q)))
    q2 = urllib.parse.urlencode({"service": "WFS", "version": "2.0.0", "request": "GetFeature", "typeNames": "alkis_ortsteile:ortsteile", "srsName": "EPSG:25833", "outputFormat": "application/json"})
    jobs.append(("districts", RAW/"ortsteile.json", lambda: get("https://gdi.berlin.de/services/wfs/alkis_ortsteile?" + q2)))
    bad = []
    def run(j):
        try: return save(j[1], j[2])
        except Exception as e: bad.append((j[0], str(e)[:80])); return 0
    def osm():
        W, S, E, N = 13.27, 52.462, 13.49, 52.562; k = 4  # small squares, so the public server never runs into its time limit
        for i in range(k):
            for j in range(k):
                b = f"{S+(N-S)*j/k:.4f},{W+(E-W)*i/k:.4f},{S+(N-S)*(j+1)/k:.4f},{W+(E-W)*(i+1)/k:.4f}"
                run((f"osm {i}{j}", RAW/f"osm_{i}{j}.json", lambda b=b, n=i+j: json.dumps(over(f'[out:json][timeout:160];(way[highway]({b});way[railway~"^(tram|light_rail|subway|rail|platform)$"]({b});way[natural=water]({b});way[waterway]({b});relation[natural=water]({b});way[landuse]({b});way[leisure]({b});relation[leisure=park]({b});way[bridge]({b});way[man_made=bridge]({b});nwr[shop]({b});nwr[amenity~"^(cafe|restaurant|bar|pub|fast_food|ice_cream|pharmacy|bank|cinema|theatre)$"]({b});node[highway~"^(traffic_signals|crossing|bus_stop|street_lamp)$"]({b});node[railway~"^(tram_stop|station|subway_entrance)$"]({b}););out body geom;', n)).encode()))
                print("osm", i, j, "ok" if (RAW/f"osm_{i}{j}.json").exists() else "FEHLT", flush=True)
    with ThreadPoolExecutor(7) as p: o = p.submit(osm); total = sum(p.map(run, jobs)); o.result()
    print(len(km), "km tiles,", len(jobs), "files,", round(total/1e6), "MB, failed", len(bad), bad[:4])

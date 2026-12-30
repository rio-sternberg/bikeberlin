"""Turns the raw open data into one compact world file.

Local frame: x = east, y = north, z = up, in metres, origin at U Eberswalder Strasse.
"""
import glob, json, math, sys
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW, OUT = ROOT/"data/raw", ROOT/"public/world"
OX, OY, OZ = 392320.0, 5822430.0, 50.0
RADIUS = 330
B, G = "{http://www.opengis.net/citygml/building/1.0}", "{http://www.opengis.net/gml}"

def utm(lat, lon):
    a, f, k0 = 6378137, 1/298.257222101, .9996
    e2 = f*(2-f); ep = e2/(1-e2); p, l = math.radians(lat), math.radians(lon-15)
    n = a/math.sqrt(1-e2*math.sin(p)**2); t = math.tan(p)**2; c = ep*math.cos(p)**2; A = l*math.cos(p)
    m = a*((1-e2/4-3*e2**2/64-5*e2**3/256)*p-(3*e2/8+3*e2**2/32+45*e2**3/1024)*math.sin(2*p)
           + (15*e2**2/256+45*e2**3/1024)*math.sin(4*p)-(35*e2**3/3072)*math.sin(6*p))
    return (k0*n*(A+(1-t+c)*A**3/6)+500000-OX, k0*(m+n*math.tan(p)*(A*A/2+(5-t+9*c+4*c*c)*A**4/24))-OY)

def ring(el):
    v = list(map(float, el.find(f".//{G}posList").text.split()))
    pts = [(round(v[i]-OX, 3), round(v[i+1]-OY, 3), round(v[i+2]-OZ, 3)) for i in range(0, len(v), 3)]
    out = [p for i, p in enumerate(pts) if i == 0 or p != pts[i-1]]
    return out[:-1] if len(out) > 1 and out[0] == out[-1] else out

def surfaces(part, kind):
    res = []
    for bb in part.findall(f"{B}boundedBy"):
        for s in bb.findall(f"{B}{kind}"):
            for poly in s.iter(f"{G}Polygon"):
                ext = ring(poly.find(f"{G}exterior"))
                holes = [ring(h) for h in poly.findall(f"{G}interior")]
                if len(ext) > 2: res.append([ext, *holes])
    return res

def buildings():
    out = []
    for path in sorted(glob.glob(str(RAW/"lod2_*/*.xml"))):
        for _, b in ET.iterparse(path):
            if b.tag != f"{B}Building": continue
            fn = b.findtext(f"{B}function") or ""
            for part in b.findall(f".//{B}BuildingPart") or [b]:
                walls, roofs = surfaces(part, "WallSurface"), surfaces(part, "RoofSurface")
                if walls:
                    pts = [p for w in walls for p in w[0]]
                    cx, cy = (sum(p[i] for p in pts)/len(pts) for i in (0, 1))
                    if math.hypot(cx, cy) < RADIUS:
                        out.append({"id": b.get(f"{G}id"), "fn": fn.split("_")[-1], "roof": part.findtext(f"{B}roofType"),
                                    "h": float(part.findtext(f"{B}measuredHeight") or 0), "z0": min(p[2] for p in pts),
                                    "walls": walls, "roofs": roofs})
            b.clear()
    return out

def near(line, r=RADIUS): return any(math.hypot(*p[:2]) < r for p in line)

def main():
    blds = buildings()
    osm = json.load(open(RAW/"osm.json"))["elements"]
    ways, nodes = [], []
    keep = ("name", "highway", "railway", "surface", "width", "lanes", "oneway", "bridge", "layer", "footway", "leisure", "landuse",
            "man_made", "area", "shop", "amenity", "barrier", "advertising", "crossing", "tunnel", "service", "bicycle_parking", "cuisine",
            "sidewalk", "sidewalk:both:width", "building:levels", "electrified", "embedded", "level")
    for e in osm:
        t = {k: v for k, v in e.get("tags", {}).items() if k in keep}
        if e["type"] == "way" and "building" not in e["tags"]:
            line = [[round(c, 2) for c in utm(p["lat"], p["lon"])] for p in e["geometry"]]
            if near(line): ways.append({"t": t, "p": line})
        elif e["type"] == "node":
            p = [round(c, 2) for c in utm(e["lat"], e["lon"])]
            if near([p]): nodes.append({"t": t, "p": p})
    trees = []
    for n in ("strassenbaeume", "anlagenbaeume"):
        for f in json.load(open(RAW/f"{n}.json"))["features"]:
            x, y = f["geometry"]["coordinates"][:2]; q = f["properties"]
            if math.hypot(x-OX, y-OY) < RADIUS:
                trees.append({"p": [round(x-OX, 2), round(y-OY, 2)], "g": q["gattung"], "h": q["baumhoehe"], "c": q["kronedurch"], "u": q["stammumfg"]})
    bikes = []
    for f in json.load(open(RAW/"b_radverkehrsanlagen.json"))["features"]:
        for ln in f["geometry"]["coordinates"]:
            line = [[round(p[0]-OX, 2), round(p[1]-OY, 2)] for p in ln]
            if near(line): bikes.append({"t": f["properties"]["rva_typ"], "p": line})
    OUT.mkdir(parents=True, exist_ok=True)
    world = {"buildings": blds, "ways": ways, "nodes": nodes, "trees": trees, "bikes": bikes}
    json.dump(world, open(OUT/"world.json", "w"), separators=(",", ":"))
    print({k: len(v) for k, v in world.items()}, f"{(OUT/'world.json').stat().st_size/1e6:.1f} MB")
    if "--map" in sys.argv: debug_map(world, sys.argv[sys.argv.index("--map")+1])

def debug_map(w, path):
    s = 3; P = lambda l: " ".join(f"{(p[0]+RADIUS)*s:.1f},{(RADIUS-p[1])*s:.1f}" for p in l); o = []
    for b in w["buildings"]:
        for r in b["roofs"]: o.append(f'<polygon points="{P(r[0])}" fill="hsl({30 if b["fn"]=="1010" else 10 if b["fn"]=="1120" else 210} 45% {max(35,85-b["h"]*1.8):.0f}%)" stroke="#555" stroke-width=".4"/>')
    col = {"tram": "#d00", "subway": "#e90", "platform": "#084"}
    for y in w["ways"]:
        t = y["t"]; c = col.get(t.get("railway")); hw = t.get("highway")
        if c: o.append(f'<polyline points="{P(y["p"])}" fill="none" stroke="{c}" stroke-width="3"/>')
        elif hw in ("primary", "secondary", "tertiary", "residential"): o.append(f'<polyline points="{P(y["p"])}" fill="none" stroke="#333" stroke-width="5" opacity=".5"/>')
        elif hw in ("footway", "cycleway"): o.append(f'<polyline points="{P(y["p"])}" fill="none" stroke="#39c" stroke-width="1"/>')
    for t in w["trees"]: x, y = P([t["p"]]).split(","); o.append(f'<circle cx="{x}" cy="{y}" r="4" fill="#2a2" opacity=".6"/>')
    seen = set()
    for y in w["ways"]:
        n = y["t"].get("name")
        if n and "highway" in y["t"] and n not in seen:
            m = y["p"][len(y["p"])//2]
            if math.hypot(*m) < RADIUS*.9: seen.add(n); x, yy = P([m]).split(","); o.append(f'<text x="{x}" y="{yy}" font-size="22" font-family="sans-serif" font-weight="700" stroke="#fff" stroke-width="5" paint-order="stroke">{n}</text>')
    d = RADIUS*2*s
    Path(path).write_text(f'<svg xmlns="http://www.w3.org/2000/svg" width="{d}" height="{d}" viewBox="0 0 {d} {d}"><rect width="{d}" height="{d}" fill="#f4f2ec"/>{"".join(o)}</svg>')

if __name__ == "__main__": main()

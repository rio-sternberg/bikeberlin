"""Lists the street photos (Mapillary, CC BY-SA 4.0) around U Eberswalder Strasse: data/raw/mapillary/list.json
Needs a free access token in data/raw/mapillary-token.txt (never commit it)."""
import collections, json, pathlib, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
RAW = pathlib.Path(__file__).resolve().parent.parent / 'data/raw'
KEY = (RAW / 'mapillary-token.txt').read_text().strip()
FIELDS = 'id,computed_geometry,geometry,computed_rotation,computed_altitude,camera_type,camera_parameters,captured_at,width,height,quality_score,creator,sequence,is_pano,make,model,sfm_cluster'

def get(url):
    for n in range(3):
        try: return json.load(urllib.request.urlopen(urllib.request.Request(url, headers={'Authorization': 'OAuth ' + KEY}), timeout=40))
        except urllib.error.HTTPError as e:
            if e.code < 500 or n == 2: return {'error': f'{e.code} ' + e.read(300).decode('utf8', 'replace').replace(KEY, '***')}
        except Exception as e:
            if n == 2: return {'error': str(e).replace(KEY, '***')}
        time.sleep(1 + n)

def cell(b): return b, get('https://graph.mapillary.com/images?' + urllib.parse.urlencode({'fields': FIELDS, 'bbox': ','.join(f'{v:.6f}' for v in b), 'limit': 2000}))

if __name__ == '__main__':
    W, S, E, N, K = 13.4090, 52.5393, 13.4155, 52.5433, 6
    cells = [(W + (E - W) * i / K, S + (N - S) * j / K, W + (E - W) * (i + 1) / K, S + (N - S) * (j + 1) / K) for i in range(K) for j in range(K)]
    found, bad = {}, []
    with ThreadPoolExecutor(6) as pool:
        for b, r in pool.map(cell, cells):
            if 'data' not in r: bad.append(r.get('error')); continue
            for p in r['data']: found[p['id']] = p
    (RAW / 'mapillary/list.json').write_text(json.dumps(list(found.values())))
    P = found.values(); print(len(P), 'photos,', len(bad), 'cells failed', bad[:2])
    print('year', sorted(collections.Counter(time.gmtime(p['captured_at'] / 1000).tm_year for p in P).items()))
    print('camera', collections.Counter(p.get('camera_type') for p in P).most_common(5), 'located', sum('computed_rotation' in p for p in P))
    print('size', collections.Counter(f"{p.get('width')}x{p.get('height')}" for p in P).most_common(8))

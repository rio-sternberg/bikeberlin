"""Shops from OpenStreetMap: only what kind of business stands where. Names stay out, the game invents its own."""
import json, math
from build_world import RAW, OUT, RADIUS, utm

KINDS = ["spaeti", "baecker", "cafe", "restaurant", "imbiss", "bar", "friseur", "mode", "supermarkt", "apotheke",
         "blumen", "buch", "rad", "deko", "buero", "kita", "leer", "service"]
MAP = {"spaeti": "convenience kiosk tobacco beverages e-cigarette newsagent alcohol", "baecker": "bakery pastry confectionery", "cafe": "cafe ice_cream coffee",
       "restaurant": "restaurant", "imbiss": "fast_food deli", "bar": "bar pub nightclub biergarten adult_gaming_centre", "friseur": "hairdresser beauty massage cosmetics tattoo",
       "mode": "clothes shoes second_hand jewelry fabric boutique bag fashion_accessories", "supermarkt": "supermarket chemist department_store organic", "apotheke": "pharmacy",
       "blumen": "florist", "buch": "books stationery music art_supplies", "rad": "bicycle bicycle_rental car_repair", "deko": "art gallery furniture houseware interior_decoration gift bed pottery antiques theatre cinema photo",
       "kita": "kindergarten", "leer": "vacant"}
WHAT = {v: k for k, l in MAP.items() for v in l.split()}

def main():
    out, seen = [], set()
    for e in json.load(open(RAW/"shops/shops.json"))["elements"]:
        t, c = e["tags"], e.get("center", e)
        v = t.get("shop") or t.get("amenity") or t.get("craft") or t.get("office") or t.get("leisure") or t.get("tourism")
        if not v or v in ("artwork", "information", "hotel", "apartment", "guest_house", "hostel") or "lat" not in c: continue
        if t.get("level", "0").split(";")[0] not in ("0", "", "-1", "0.5"): continue  # only what you see from the street
        kind = WHAT.get(v) or ("buero" if "office" in t or v in ("dentist", "doctors", "coworking_space", "therapist") else "service")
        x, y = utm(c["lat"], c["lon"])
        key = (round(x), round(y), kind)
        if math.hypot(x, y) > RADIUS or key in seen: continue
        seen.add(key); out.append([round(x, 1), round(y, 1), KINDS.index(kind), int(t.get("outdoor_seating") == "yes")])
    (OUT/"shops.json").write_text(json.dumps(out, separators=(",", ":")))
    print(len(out), "shops", {k: sum(s[2] == i for s in out) for i, k in enumerate(KINDS)})

if __name__ == "__main__": main()

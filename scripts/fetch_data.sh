#!/bin/bash
# Downloads the open data for the first area (U Eberswalder Strasse) into data/raw.
set -euo pipefail
cd "$(dirname "$0")/.."
RAW=data/raw; mkdir -p "$RAW"
BBOX="391870,5822000,392770,5822880"        # EPSG:25833
LL="52.5373,13.4055,52.5455,13.4190"        # south,west,north,east

for t in 391_5822 392_5822; do
  mkdir -p "$RAW/lod2_$t"
  [ -s "$RAW/lod2_$t.zip" ] || curl -fsSL -m 300 "https://gdi.berlin.de/data/a_lod2/atom/LoD2_$t.zip" -o "$RAW/lod2_$t.zip"
  unzip -qo "$RAW/lod2_$t.zip" -d "$RAW/lod2_$t"
done

wfs() { curl -fsS -m 180 -G "https://gdi.berlin.de/services/wfs/$1" -d service=WFS -d version=2.0.0 -d request=GetFeature \
  --data-urlencode "typeNames=$1:$2" --data-urlencode "srsName=EPSG:25833" --data-urlencode "bbox=$BBOX,EPSG:25833" \
  --data-urlencode "outputFormat=application/json" -o "$RAW/$2.json"; }
wfs baumbestand strassenbaeume
wfs baumbestand anlagenbaeume
wfs radverkehrsanlagen b_radverkehrsanlagen

curl -fsS -m 240 -A "bikeberlin-data-script" https://overpass-api.de/api/interpreter --data-urlencode "data=[out:json][timeout:180];
(way[highway]($LL);way[railway]($LL);way[building]($LL);way[landuse]($LL);way[leisure]($LL);way[bridge]($LL);way[man_made]($LL);
node[amenity]($LL);node[shop]($LL);node[highway]($LL);node[railway]($LL);node[barrier]($LL);node[advertising]($LL););out body geom;" -o "$RAW/osm.json"

mkdir -p "$RAW/shops"; AT="(around:360,52.5413,13.4122)"
curl -fsS -m 120 -A "bikeberlin-data-script" https://overpass-api.de/api/interpreter --data-urlencode "data=[out:json][timeout:90];
(nwr[shop]$AT;nwr[amenity~\"^(cafe|restaurant|bar|pub|fast_food|ice_cream|pharmacy|bank|nightclub|theatre|cinema|doctors|dentist|kindergarten|post_office|biergarten)\$\"]$AT;
nwr[craft]$AT;nwr[office]$AT;nwr[leisure~\"fitness|adult_gaming\"]$AT;nwr[tourism]$AT;);out center tags;" -o "$RAW/shops/shops.json"

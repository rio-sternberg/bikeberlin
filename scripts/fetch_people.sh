#!/bin/bash
# Downloads twelve rigged people and ten movements from Microsoft Rocketbox (MIT) into data/raw/people.
set -euo pipefail
OUT="$(cd "$(dirname "$0")/.." && pwd)/data/raw/people"; REPO=microsoft/Microsoft-Rocketbox; RAW="https://raw.githubusercontent.com/$REPO/master"
WHO="Female_Adult_04 Female_Adult_07 Female_Adult_09 Female_Adult_11 Female_Adult_14 Female_Adult_15 Male_Adult_03 Male_Adult_04 Male_Adult_10 Male_Adult_12 Male_Adult_17 Male_Adult_18"
MOVES="xy/f_walk_neutral_01 xy/f_walk_stroll_01 xy/m_walk_neutral_01 xy/m_walk_fast_01 static/f_idle_neutral_01 static/m_idle_neutral_01 static/f_sit_chair_idle_neutral_01 static/m_sit_chair_idle_neutral_01 static/m_gestic_talk_neutral_01 static/m_cell_phone_textmessage"
mkdir -p "$OUT"; LIST="$OUT/list.txt"; echo LICENSE.md > "$LIST"
curl -fsSL "https://api.github.com/repos/$REPO/git/trees/master:Assets/Avatars/Adults?recursive=1" | python3 -c '
import sys, json, re
who = sys.argv[1].split()
for f in json.load(sys.stdin)["tree"]:
    p = f["path"]; n = p.rsplit("/", 1)[-1].lower()
    if f["type"] == "blob" and p.split("/")[0] in who and "wrinkle" not in n and "facial" not in n and re.search(r"\.fbx$|_(color|normal)\.tga$", n): print("Assets/Avatars/Adults/" + p)' "$WHO" >> "$LIST"
for m in $MOVES; do echo "Assets/Animations/all_animations_max_motextr_$m.max.fbx" >> "$LIST"; done
while read -r p; do f="$OUT/$(basename "$p")"; [ -s "$f" ] || printf 'url="%s/%s"\noutput="%s"\n' "$RAW" "$p" "$f"; done < "$LIST" > "$OUT/curl.cfg"
[ -s "$OUT/curl.cfg" ] && curl -fL --retry 3 --parallel --parallel-max 6 --no-progress-meter -K "$OUT/curl.cfg"
wc -l < "$LIST"; du -sh "$OUT"

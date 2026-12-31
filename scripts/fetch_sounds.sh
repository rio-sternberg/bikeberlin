#!/bin/bash
# Downloads sixteen field recordings by Joseph Sardin from BigSoundBank (CC0) into data/raw/sounds.
OUT="$(cd "$(dirname "$0")/.." && pwd)/data/raw/sounds"; mkdir -p "$OUT"
for i in 1102 0028 0140 1282 1087 3540 3539 3541 3595 3596 2987 3344 0527 3575 0514 0840; do
  [ -s "$OUT/$i.ogg" ] || curl -fsSL -m 60 -A 'Mozilla/5.0' -o "$OUT/$i.ogg" "https://bigsoundbank.com/UPLOAD/ogg/$i.ogg" || echo "failed $i"
done
du -sh "$OUT"

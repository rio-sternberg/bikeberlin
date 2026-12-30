"""Downloads CC0 photo textures from ambientCG and shrinks them for the game."""
import subprocess, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW, OUT = ROOT/"data/raw/textures", ROOT/"public/tex"
# game name: (ambientCG id, download size, size in the game)
TEX = {
    "asphalt": ("Asphalt031", "2K", 2048), "cracks": ("Asphalt022", "1K", 1024), "sett": ("PavingStones070", "2K", 2048),
    "mosaic": ("PavingStones150", "2K", 1024), "granite": ("Granite002A", "2K", 1024), "render": ("PaintedPlaster017", "2K", 1024),
    "plaster": ("Plaster001", "1K", 1024), "brick": ("Bricks059", "1K", 1024), "tiles": ("RoofingTiles006", "1K", 1024),
    "slate": ("RoofingTiles013A", "1K", 1024), "concrete": ("Concrete034", "1K", 1024), "bark": ("Bark001", "1K", 1024),
    "paint": ("PaintedMetal006", "1K", 1024), "litter": ("ScatteredLeaves001", "1K", 1024), "leaf": ("LeafSet014", "1K", 1024),
    "soil": ("Ground037", "1K", 512),
}

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for name, (aid, res, px) in TEX.items():
        z, d = RAW/f"{aid}_{res}.zip", RAW/f"{aid}_{res}"
        RAW.mkdir(parents=True, exist_ok=True)
        if not z.exists():
            tmp = z.with_suffix(".part")
            subprocess.run(["curl", "-fsSL", "-m", "300", "-A", "bikeberlin-data-script", f"https://ambientcg.com/get?file={aid}_{res}-JPG.zip", "-o", tmp], check=True)
            tmp.rename(z)
        d.mkdir(exist_ok=True)
        with zipfile.ZipFile(z) as f:
            for m in f.infolist():  # flat, images only
                n = Path(m.filename).name
                if n.lower().endswith((".jpg", ".png")): (d/n).write_bytes(f.read(m))
        for suffix, part in (("c", "Color"), ("n", "NormalGL"), ("a", "Opacity")):
            src = next(d.glob(f"*_{part}.jpg"), None)
            if src and not (suffix == "n" and name == "leaf"):
                subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", src, "-vf", f"scale={px}:{px}:flags=lanczos", "-q:v", "3" if suffix != "n" else "2", OUT/f"{name}_{suffix}.jpg"], check=True)
        print(name, aid, f"{z.stat().st_size/1e6:.1f} MB", sorted(p.name for p in OUT.glob(f"{name}_*")))

if __name__ == "__main__": main()

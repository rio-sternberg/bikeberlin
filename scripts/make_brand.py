"""Draws the bikeberlin icon, README banner and social preview as SVG."""
import math, random
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "assets"
INK, YELLOW, RED = "#14243a", "#f7c600", "#e2412e"

def wheel(r, stroke, spokes=10, w=3):
    s = "".join(f'<path d="M0 0L{r*math.cos(a):.1f} {r*math.sin(a):.1f}"/>'
                for a in (2*math.pi*i/spokes for i in range(spokes)))
    return (f'<g fill="none" stroke="{stroke}"><g stroke-width="{w*.35:.2f}">{s}</g>'
            f'<circle r="{r}" stroke-width="{w}"/></g><circle r="{w*.9:.1f}" fill="{stroke}"/>')

def icon_art():
    """TV tower whose sphere is a bicycle wheel, on a 128 square."""
    return (f'<rect width="128" height="128" rx="28" fill="{YELLOW}"/>'
            f'<path d="M64 9V26" stroke="{RED}" stroke-width="5" stroke-linecap="round"/>'
            f'<path d="M59 70h10l8 58H51z" fill="{INK}"/>'
            f'<g transform="translate(64 52)"><circle r="27" fill="#fff"/>{wheel(27, INK, 12, 7)}</g>')

def wordmark(x, y, s, col):
    """'bikeberlin' drawn from strokes, so it needs no font. x-height 44, stem 72."""
    e = "M2 22H42A20 20 0 1 0 36 36"
    b = "M2 -28V22M2 22a20 20 0 1 0 40 0a20 20 0 1 0 -40 0"
    i = "M2 2V42M2 -17V-16.9"
    glyphs = {"b": (b, 57), "i": (i, 18), "k": ("M2 -28V42M32 2L2 27M14 18L34 42", 48),
              "e": (e, 56), "r": ("M2 2V42M2 20Q4 2 24 3", 36), "l": ("M2 -28V42", 18),
              "n": ("M2 2V42M2 20A17 17 0 0 1 36 20V42", 50)}
    out, cx = [], 0
    for ch in "bikeberlin":
        d, adv = glyphs[ch]
        out.append(f'<path transform="translate({cx} 0)" d="{d}"/>')
        cx += adv
    return (f'<g transform="translate({x} {y}) scale({s})" fill="none" stroke="{col}" stroke-width="10" '
            f'stroke-linecap="round" stroke-linejoin="round">{"".join(out)}</g>')

def altbau(x, w, top, wall, trim, rnd, base=372):
    """One Berlin tenement: shop floor, four storeys, stucco, balconies, tiled roof."""
    o = [f'<path d="M{x} {top}L{x+7} {top-20}H{x+w-7}L{x+w} {top}z" fill="#a4503c"/>',
         f'<rect x="{x}" y="{top}" width="{w}" height="{base-top}" fill="{wall}"/>',
         f'<rect x="{x-2}" y="{top-3}" width="{w+4}" height="7" fill="{trim}"/>']
    for k in range(rnd.choice([1, 2])):
        dx = x + w*(k+1)/3
        o.append(f'<path d="M{dx-7:.0f} {top-3}v-10l7-6l7 6v10z" fill="{trim}"/><rect x="{dx-3:.0f}" y="{top-13}" width="6" height="9" fill="{INK}"/>')
    n = max(3, round(w/25)); pitch = w/n; shop = base-36; fl = (shop-top-8)/4
    balcony = rnd.randrange(n)
    for f in range(4):
        fy = top+10+f*fl
        for c in range(n):
            wx = x+pitch*(c+.5); lit = rnd.random() < .16
            o.append(f'<rect x="{wx-7:.1f}" y="{fy:.1f}" width="14" height="{fl-10:.1f}" fill="{trim}"/>'
                     f'<rect x="{wx-5:.1f}" y="{fy+3:.1f}" width="10" height="{fl-14:.1f}" fill="{"#ffdf8a" if lit else "#3d5872"}"/>'
                     f'<path d="M{wx:.1f} {fy+3:.1f}v{fl-14:.1f}" stroke="{trim}" stroke-width="1.4"/>')
            if f in (1, 2): o.append(f'<path d="M{wx-9:.1f} {fy-1:.1f}l9 -5l9 5z" fill="{trim}"/>')
            if f and c == balcony:
                by = fy+fl-16
                o.append(f'<rect x="{wx-11:.1f}" y="{by:.1f}" width="22" height="9" fill="{INK}"/>'
                         f'<path d="M{wx-10:.1f} {by:.1f}q5 -6 10 0q5 -6 10 0z" fill="#4d8a4a"/>')
    o.append(f'<rect x="{x}" y="{shop-3}" width="{w}" height="4" fill="{trim}"/>')
    aw = rnd.choice([RED, "#2f7d6b", YELLOW, "#33567d"])
    o.append(f'<rect x="{x+5}" y="{shop+6}" width="{w-32}" height="{base-shop-6}" fill="#29435c"/>'
             f'<path d="M{x+3} {shop+4}h{w-28}l3 9h-{w-22}z" fill="{aw}"/>'
             f'<rect x="{x+w-21}" y="{shop+6}" width="14" height="{base-shop-6}" fill="#5a3a2c"/>')
    return "".join(o)

def viaduct():
    g = "#2f6152"; d = "#234a3e"; o = []
    for x in range(-40, 1330, 114):
        o.append(f'<path d="M{x-5} 300h10v82h-10z" fill="{d}"/><path d="M{x-24} 303Q{x-5} 304 {x-5} 326h10Q{x+5} 304 {x+24} 303z" fill="{g}"/>'
                 f'<rect x="{x-9}" y="376" width="18" height="8" fill="#8d9298"/>')
    o.append(f'<rect x="0" y="288" width="1280" height="16" fill="{g}"/><rect x="0" y="286" width="1280" height="3" fill="{d}"/>')
    o += [f'<path d="M{x} 290v12" stroke="{d}" stroke-width="2"/>' for x in range(17, 1280, 19)]
    return "".join(o)

def train():
    o = []
    for c in range(4):
        x = c*108
        o.append(f'<rect x="{x}" y="0" width="105" height="29" rx="4" fill="{YELLOW}"/><rect x="{x}" y="22" width="105" height="4" fill="#d9a900"/>')
        o += [f'<rect x="{x+6+k*24}" y="5" width="19" height="11" rx="1.5" fill="{INK}"/>' for k in range(4)]
        o += [f'<path d="M{x+k} 3v22" stroke="#c79a00" stroke-width="1.4"/>' for k in (27.5, 75.5)]
    return "".join(o)

HIP, BB, THIGH, SHIN, CRANK, STEPS = (17, -46), (28, 1), 27, 27, 9, 16
def leg_angles(phase):
    a = 2*math.pi*phase
    dx, dy = BB[0]+CRANK*math.cos(a)-HIP[0], BB[1]+CRANK*math.sin(a)-HIP[1]
    dist = min(math.hypot(dx, dy), THIGH+SHIN-.01)
    inner = math.acos((THIGH**2+dist**2-SHIN**2)/(2*THIGH*dist))
    t = math.atan2(dy, dx)-inner
    kx, ky = THIGH*math.cos(t), THIGH*math.sin(t)
    s = math.atan2(dy-ky, dx-kx)
    return math.degrees(t), math.degrees(s-t)

def leg_css():
    css = ""
    for name, off in (("a", 0), ("b", .5)):
        for part in (0, 1):
            css += f"@keyframes {name}{part}{{" + "".join(
                f"{100*k/STEPS:g}%{{transform:rotate({leg_angles(k/STEPS+off)[part]:.2f}deg)}}" for k in range(STEPS+1)) + "}"
            css += f".{name}{part}{{animation:{name}{part} 1.5s linear infinite}}"
    return css

def leg(name, off, col):
    t, s = leg_angles(off)
    return (f'<g transform="translate{HIP}"><g class="{name}0" transform="rotate({t:.2f})">'
            f'<path d="M0 0H{THIGH}" stroke="{col}" stroke-width="10"/><g transform="translate({THIGH} 0)">'
            f'<g class="{name}1" transform="rotate({s:.2f})"><path d="M0 0H{SHIN}" stroke="{col}" stroke-width="8"/>'
            f'<path d="M{SHIN} 1v-8" stroke="#fff" stroke-width="6"/></g></g></g></g>')

def cyclist():
    w = f'<g class="spin">{wheel(24, "#10151c", 12, 3.4)}</g>'
    return (f'<ellipse cx="34" cy="26" rx="62" ry="4" fill="#000" opacity=".25"/><g stroke-linecap="round" stroke-linejoin="round" fill="none">'
            f'{leg("b", .5, "#1b2f4a")}{w}<g transform="translate(68 0)">{w}</g>'
            f'<path d="M0 0L28 1L18 -36L54 -38L28 1M0 0L18 -36M52 -46L68 0" stroke="#fff" stroke-width="4"/>'
            f'<path d="M10 -40H25M50 -48L60 -52" stroke="#10151c" stroke-width="5"/>'
            f'{leg("a", 0, "#274a73")}'
            f'<path d="M18 -49L37 -80" stroke="{RED}" stroke-width="17"/><path d="M38 -79L45 -60L59 -54" stroke="#b92f20" stroke-width="7"/>'
            f'</g><circle cx="46" cy="-98" r="9" fill="#e0a983"/><path d="M35 -99a11.500 11.500 0 0 1 22 -3z" fill="#fff"/>')

def tower(x, base, h):
    c = "#7ba6c4"
    return (f'<g fill="{c}"><path d="M{x-4} {base}L{x-2} {base-h*.62:.0f}h4L{x+4} {base}z"/><circle cx="{x}" cy="{base-h*.65:.0f}" r="12"/>'
            f'<path d="M{x-3} {base-h*.7:.0f}h6L{x+1} {base-h:.0f}h-2z"/></g>')

CSS = ("@keyframes spin{to{transform:rotate(360deg)}}.spin{animation:spin 1.5s linear infinite}"
       "@keyframes ride{0%{transform:translateX(0)}38%{transform:translateX(570px)}38.01%{transform:translateX(-930px)}100%{transform:translateX(0)}}"
       ".ride{animation:ride 15s linear infinite}"
       "@keyframes train{0%{transform:translateX(0)}45%{transform:translateX(-700px)}45.01%{transform:translateX(1100px)}100%{transform:translateX(0)}}"
       ".train{animation:train 16s linear infinite}"
       "@keyframes drift{to{transform:translateX(60px)}}.drift{animation:drift 30s ease-in-out infinite alternate}")

def scene(height, mark_y, mark_s):
    rnd = random.Random(7); up = 420-height
    walls = [("#e9c98f", "#fbf0d8"), ("#d99a86", "#f7e3d6"), ("#c9d0c4", "#f4f5ee"), ("#e6b56a", "#fbeccb"),
             ("#b9c7d2", "#f0f4f6"), ("#dcb9a4", "#f8ebe0")]
    houses, x, i = [], -14, 0
    while x < 1280:
        w = rnd.choice([92, 104, 118, 128]); wall, trim = walls[i % len(walls)]
        houses.append(altbau(x, w, 204+rnd.choice([0, 5, 10, -5]), wall, trim, rnd)); x += w; i += 1
    clouds = "".join(f'<g transform="translate({cx} {cy}) scale({s})" fill="#fff" opacity=".9"><path d="M0 0h110a17 17 0 0 0 -8 -32a26 26 0 0 0 -46 -12a20 20 0 0 0 -34 12a16 16 0 0 0 -22 32z"/></g>'
                     for cx, cy, s in ((760, up+92, .9), (1130, up+66, .65), (1010 if height > 500 else 640, up+150, .5)))
    icon_s = mark_s*.86
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 {up} 1280 {height}" width="1280" height="{height}" role="img" aria-label="bikeberlin: a cyclist rides past tenement houses in Prenzlauer Berg while a yellow train crosses the elevated railway">'
            f'<style>{CSS}{leg_css()}@media(prefers-reduced-motion:reduce){{*{{animation:none!important}}}}</style>'
            f'<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6fb4e0"/><stop offset="1" stop-color="#d5ecf5"/></linearGradient></defs>'
            f'<rect y="{up}" width="1280" height="{height}" fill="url(#s)"/><g class="drift">{clouds}</g>{tower(1000, 210, 190)}'
            f'<g transform="translate(56 {mark_y-34*mark_s}) scale({icon_s})">{icon_art()}</g>{wordmark(56+128*icon_s+26*mark_s, mark_y+24*mark_s, mark_s, INK)}'
            f'{"".join(houses)}<rect y="372" width="1280" height="12" fill="#b9b6ae"/>'
            f'<g transform="translate(560 257)"><g class="train">{train()}</g></g>{viaduct()}'
            f'<rect y="382" width="1280" height="38" fill="#3f454d"/><rect y="382" width="1280" height="3" fill="#dcdad3"/>'
            f'<path d="M0 415H1280" stroke="#fff" stroke-width="2.500" stroke-dasharray="30 22" opacity=".8"/>'
            f'<g transform="translate(800 384)"><g class="ride">{cyclist()}</g></g></svg>')

(OUT/"icon.svg").write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128" role="img" aria-label="bikeberlin">{icon_art()}</svg>\n')
(OUT/"banner.svg").write_text(scene(420, 62, 1.0)+"\n")
(OUT/"social-preview.svg").write_text(scene(640, -90, 1.6)+"\n")

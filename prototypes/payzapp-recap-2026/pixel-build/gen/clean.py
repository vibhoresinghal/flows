#!/usr/bin/env python3
"""Turn AI-generated pixel art (made in ChatGPT, cash-note style) into true pixel art:
sprite sheets (gen/raw/sheet-*.png) and full card backgrounds (gen/raw/bg-N.png, see scene()).

Each sheet holds a few sprites on a flat magenta (or transparent) background. For every
sprite this cuts the background away, finds the sheet's real pixel pitch, and resamples
the sprite to one colour per pixel cell, so the result is genuine low-resolution pixel
art (gen/<name>.png, one image pixel per art pixel). pipeline.js scales these up with
nearest-neighbour and places them over the original asset's bounds.

Needs only Pillow. Run from anywhere:  python3 pixel-build/gen/clean.py
"""
from pathlib import Path
from PIL import Image, ImageChops, ImageFilter

HERE = Path(__file__).resolve().parent
RAW = HERE / 'raw'

# Sprites on each sheet in reading order (rows top to bottom, left to right). '_' skips one.
SHEETS = {
    'a': ['chai'],
    'b': ['heart', 'calendar', 'calendar-tick', 'smartphone'],
    'c': ['bubble1', 'bubble2', 'bubble3', 'bubble4'],
    'd': ['l-hand'],
    'e': ['r-hand', 'handshake'],
    'f': ['product-iphone', 'product-samsung', 'product-ps5', 'product-speaker'],
    'g': ['product-watch', 'vehicle-aprilia', 'vehicle-enfield', 'feature-3'],
    'h': ['vehicle-tiago', 'vehicle-compass', 'vehicle-byd', 'vehicle-fortuner'],
    'i': ['vehicle-mercedes', 'vehicle-defender', 'feature-4', 'trophy'],
    'j': ['feature-2', 'feature-5', 'feature-6', 'steam'],
    'k': ['vehicle-thar'],
}
KEY_DISTANCE = 90      # how close to the background colour counts as background
COLOURS = 40           # palette size per sprite after clean-up


def opaque_mask(im):
    """L image: 255 where the sheet has art, 0 where it is background."""
    r, g, b, a = im.split()
    if a.getextrema()[0] < 128:                      # real transparency
        return a.point(lambda v: 255 if v >= 128 else 0)
    bg = im.getpixel((4, 4))[:3]
    flat = Image.new('RGB', im.size, bg)
    diff = ImageChops.difference(im.convert('RGB'), flat)
    dr, dg, db = diff.split()
    # Squared distance, scaled into 8 bits.
    sq = lambda ch: ch.point(lambda v: min(255, v * v // 96))
    dist = ImageChops.add(ImageChops.add(sq(dr), sq(dg)), sq(db))
    limit = KEY_DISTANCE * KEY_DISTANCE // 96
    return dist.point(lambda v: 255 if v > limit else 0)


def components(mask, merge):
    """Bounding boxes of the sprites, found on an 8x-reduced, dilated copy of the mask."""
    w, h = mask.size[0] // 8, mask.size[1] // 8
    small = mask.resize((w, h), Image.BOX).point(lambda v: 255 if v > 24 else 0)
    fat = small.filter(ImageFilter.MaxFilter(merge * 2 + 1))
    px, tight = fat.load(), small.load()
    seen = [[False] * w for _ in range(h)]
    boxes = []
    for y0 in range(h):
        for x0 in range(w):
            if seen[y0][x0] or not px[x0, y0]:
                continue
            stack, box, area = [(x0, y0)], None, 0
            seen[y0][x0] = True
            while stack:
                x, y = stack.pop()
                if tight[x, y]:
                    area += 1
                    box = (x, y, x, y) if box is None else (min(box[0], x), min(box[1], y), max(box[2], x), max(box[3], y))
                for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                    if 0 <= nx < w and 0 <= ny < h and not seen[ny][nx] and px[nx, ny]:
                        seen[ny][nx] = True
                        stack.append((nx, ny))
            if box and area > 40:
                boxes.append((box[0] * 8, box[1] * 8, (box[2] + 1) * 8, (box[3] + 1) * 8))
    # Reading order: group into rows by vertical centre, then left to right.
    boxes.sort(key=lambda b: (b[1] + b[3]) / 2)
    rows, row = [], []
    for b in boxes:
        if row and (b[1] + b[3]) / 2 - (row[-1][1] + row[-1][3]) / 2 > mask.size[1] * 0.18:
            rows.append(row); row = []
        row.append(b)
    if row:
        rows.append(row)
    return [b for r in rows for b in sorted(r, key=lambda b: b[0])]


def edge_profile(im, axis):
    """Mean colour change across each column (axis 0) or row (axis 1)."""
    rgb = im.convert('RGB')
    shifted = ImageChops.offset(rgb, 1 if axis == 0 else 0, 0 if axis == 0 else 1)
    diff = ImageChops.difference(rgb, shifted).convert('L')
    line = diff.resize((im.size[0], 1) if axis == 0 else (1, im.size[1]), Image.BOX)
    return list(line.tobytes())


def best_grid(profiles):
    """Pixel pitch shared by both axes, plus a phase per axis."""
    def score(profile, pitch, phase):
        total, n, pos = 0, 0, phase
        while pos < len(profile) - 1:
            i = int(round(pos))
            total += max(profile[max(0, i - 1):i + 2]); n += 1
            pos += pitch
        return total / max(1, n)

    results = []
    pitch = 5.0
    while pitch <= 20.0:
        phases, total = [], 0
        for profile in profiles:
            best = max(((score(profile, pitch, ph / 4), ph / 4) for ph in range(int(pitch * 4))), key=lambda t: t[0])
            total += best[0]; phases.append(best[1])
        results.append((total, pitch, phases))
        pitch += 0.05
    top = max(r[0] for r in results)
    # A multiple of the true pitch scores as well as the pitch itself, so take the smallest good one.
    return next(r for r in results if r[0] >= top * 0.72)


def resample(im, mask, box, pitch, phases):
    x0, y0, x1, y1 = box
    start = lambda lo, phase: phase + pitch * int((lo - phase) // pitch)
    gx, gy = start(x0, phases[0]), start(y0, phases[1])
    cols = int((x1 - gx) / pitch + 0.999)
    rows = int((y1 - gy) / pitch + 0.999)
    out = Image.new('RGBA', (cols, rows), (0, 0, 0, 0))
    src, m, dst = im.load(), mask.load(), out.load()
    W, H = im.size
    inset = pitch * 0.28
    for j in range(rows):
        for i in range(cols):
            ax, ay = gx + i * pitch + inset, gy + j * pitch + inset
            bx, by = gx + (i + 1) * pitch - inset, gy + (j + 1) * pitch - inset
            reds, greens, blues, clear = [], [], [], 0
            for y in range(max(0, int(ay)), min(H, int(by) + 1)):
                for x in range(max(0, int(ax)), min(W, int(bx) + 1)):
                    if m[x, y]:
                        r, g, b = src[x, y][:3]
                        reds.append(r); greens.append(g); blues.append(b)
                    else:
                        clear += 1
            if len(reds) > clear:
                mid = len(reds) // 2
                dst[i, j] = (sorted(reds)[mid], sorted(greens)[mid], sorted(blues)[mid], 255)
    return out.crop(out.getbbox())


def defringe(sprite):
    """Edge pixels still tinted by the magenta key colour are removed (the art has no outline)."""
    px = sprite.load()
    w, h = sprite.size
    fixes = []
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if not a or not (r > 90 and b > 90 and g < 0.55 * min(r, b)):
                continue
            edge = any(not (0 <= nx < w and 0 <= ny < h) or not px[nx, ny][3]
                       for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)))
            if edge:
                fixes.append((x, y))
    for x, y in fixes:
        px[x, y] = (0, 0, 0, 0)
    return sprite


def tidy(sprite):
    """Fewer, steadier colours: flat areas stop shimmering between near-identical shades."""
    alpha = sprite.getchannel('A')
    rgb = sprite.convert('RGB').quantize(COLOURS, method=Image.MEDIANCUT, dither=Image.NONE).convert('RGB')
    rgb.putalpha(alpha)
    return rgb


# ---- Touch-ups applied to cleaned sprites (also runnable alone: clean.py --touch-up) ----

def taller_phone(im):
    """The generated phone is stubby (46x72). Repeat plain screen rows above and below
    the QR code so it has a phone's proportions; nothing is stretched or redrawn."""
    if im.size != (46, 72):
        return im
    order = list(range(0, 20)) + list(range(12, 20)) + list(range(20, 60)) + list(range(52, 60)) + list(range(60, 72))
    out = Image.new('RGBA', (46, len(order)))
    for y, src in enumerate(order):
        out.paste(im.crop((0, src, 46, src + 1)), (0, y))
    return out


def vivid_calendar(im):
    """The generated calendar is cream on tan, which melts into the peach sky behind it.
    Give it a periwinkle binder strip and page edge and a whiter page; shapes unchanged."""
    px = im.load()
    w, h = im.size
    if any(px[x, y][3] and px[x, y][2] > px[x, y][0] + 20 for y in range(h) for x in range(w)):
        return im                                         # already recoloured
    lerp = lambda a, b, t: tuple(round(a[k] + (b[k] - a[k]) * t) for k in range(3))
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if not a:
                continue
            lum = (r * 3 + g * 6 + b) // 10
            if max(r, g, b) - min(r, g, b) < 34 and lum < 215:
                continue                                  # the grey rings
            if lum >= 236:
                px[x, y] = (255, 251, 240, a)             # page
                continue
            t = max(0, min(1, (lum - 190) / 40))
            strip = y < h * 0.27
            px[x, y] = (lerp((122, 130, 222), (168, 176, 245), t) if strip
                        else lerp((176, 170, 226), (214, 210, 246), t)) + (a,)
    return im


TOUCH_UPS = {'smartphone': taller_phone, 'calendar': vivid_calendar}


def touch_up(names=None):
    for name, fix in TOUCH_UPS.items():
        if names is None or name in names:
            path = HERE / f'{name}.png'
            fix(Image.open(path).convert('RGBA')).save(path)


SCENES = range(1, 7)            # raw/bg-N.png: full-canvas card backgrounds (1254px square)
SCENE_GRID = (208, 200)         # art pixels; pipeline.js scales it x3 to the 624x600 card scene
SCENE_STEP = 6


def scene(n):
    """A full-canvas background resampled to a fixed pixel grid (the generator's own
    grid is not regular enough to detect), with a single flat colour across the top
    so the card page above it can take that colour and the join disappears."""
    im = Image.open(RAW / f'bg-{n}.png').convert('RGB')
    cols, rows = SCENE_GRID
    W, H = im.size
    keep = round(W * rows / cols)                    # crop the empty top to the card's 624:600
    im = im.crop((0, H - keep, W, H))
    W, H = im.size
    out = Image.new('RGB', (cols, rows))
    src, dst = im.load(), out.load()
    cw, ch = W / cols, H / rows
    for j in range(rows):
        for i in range(cols):
            xs = range(int(i * cw + cw * .25), min(W, int((i + 1) * cw - cw * .25) + 1))
            ys = range(int(j * ch + ch * .25), min(H, int((j + 1) * ch - ch * .25) + 1))
            px = [src[x, y] for y in ys for x in xs]
            mid = len(px) // 2
            dst[i, j] = tuple(sorted(p[k] for p in px)[mid] for k in range(3))
    # Steady colour steps without a shared palette, which would starve the small details.
    out = out.point(lambda v: min(255, (v + SCENE_STEP // 2) // SCENE_STEP * SCENE_STEP))
    dst = out.load()
    # Flat top: the most common colour of the first rows, carried down until a row
    # is mostly something else.
    counts = {}
    for j in range(8):
        for i in range(cols):
            counts[dst[i, j]] = counts.get(dst[i, j], 0) + 1
    top = max(counts, key=counts.get)
    near = lambda c: sum(abs(a - b) for a, b in zip(c, top)) <= 14
    for j in range(rows // 3):
        if sum(near(dst[i, j]) for i in range(cols)) < cols * 0.9:
            break
        for i in range(cols):
            if near(dst[i, j]):
                dst[i, j] = top
    out.save(HERE / f'scene-{n}.png')
    return '#%02X%02X%02X' % top


def main():
    for n in SCENES:
        if (RAW / f'bg-{n}.png').exists():
            print(f'scene-{n}: {SCENE_GRID[0]}x{SCENE_GRID[1]}, top {scene(n)}')
    done = []
    for key, names in SHEETS.items():
        if not (RAW / f'sheet-{key}.png').exists():
            continue
        im = Image.open(RAW / f'sheet-{key}.png').convert('RGBA')
        mask = opaque_mask(im)
        # Loose parts of a sprite (a coin, steam wisps) are joined by growing the mask; use the
        # largest growth that still separates the sheet into the expected number of sprites.
        for merge in range(7, -1, -1):
            boxes = components(mask, merge)
            if len(boxes) == len(names):
                break
        else:
            raise SystemExit(f'sheet-{key}: expected {len(names)} sprites, found {len(boxes)}: {boxes}')
        _, pitch, phases = best_grid([edge_profile(im, 0), edge_profile(im, 1)])
        for name, box in zip(names, boxes):
            if name == '_':
                continue
            sprite = resample(im, mask, box, pitch, phases)
            if im.getchannel('A').getextrema()[0] >= 128:      # keyed from magenta, not real alpha
                sprite = defringe(sprite)
            sprite = tidy(sprite)
            sprite.save(HERE / f'{name}.png')
            done.append((name, sprite.size))
        print(f'sheet-{key}: pitch {pitch:.2f}px, ' + ', '.join(f'{n} {s[0]}x{s[1]}' for n, s in done[-len([n for n in names if n != "_"]):]))
    touch_up({name for name, _ in done})
    if not done:
        return
    # Contact sheet for review.
    scale, pad = 5, 12
    width = 1500
    x = y = pad; row_h = 0
    sheet = Image.new('RGB', (width, 3000), (150, 205, 240))
    for name, size in done:
        big = Image.open(HERE / f'{name}.png').resize((size[0] * scale, size[1] * scale), Image.NEAREST)
        if x + big.width + pad > width:
            x = pad; y += row_h + pad; row_h = 0
        sheet.paste(big, (x, y), big)
        x += big.width + pad; row_h = max(row_h, big.height)
    sheet.crop((0, 0, width, y + row_h + pad)).save(HERE / 'raw' / 'contact.png')


if __name__ == '__main__':
    import sys
    touch_up() if '--touch-up' in sys.argv else main()

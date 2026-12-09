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
    'b': ['heart', '_', 'calendar-tick', '_'],
    'c': ['bubble1', 'bubble2', 'bubble3', 'bubble4'],
    'd': ['l-hand'],
    'e': ['r-hand', 'handshake'],
    'f': ['product-iphone', 'product-samsung', 'product-ps5', 'product-speaker'],
    'g': ['product-watch', 'vehicle-aprilia', 'vehicle-enfield', 'feature-3'],
    'h': ['vehicle-tiago', 'vehicle-compass', 'vehicle-byd', 'vehicle-fortuner'],
    'i': ['vehicle-mercedes', 'vehicle-defender', 'feature-4', 'trophy'],
    'j': ['feature-2', 'feature-5', 'feature-6', 'steam'],
    'k': ['vehicle-thar'],
    'l': ['calendar'],             # blue-header redo; replaces the calendar on sheet b
    'm': ['smartphone'],           # tall indigo redo; replaces the phone on sheet b
}
FINER = {'m': 2}        # sheets whose real pixel pitch is the detected one divided by this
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

TOUCH_UPS = {}                     # name -> function(image) -> image; none needed at present


def touch_up(names=None):
    for name, fix in TOUCH_UPS.items():
        if names is None or name in names:
            path = HERE / f'{name}.png'
            fix(Image.open(path).convert('RGBA')).save(path)


# ---- Streak card: parts for the domino topple animation ----
# The generated scene has seven dominoes baked in: four fallen on the left (drawn smaller
# than the rest), three standing. The card instead shows the four as real sprites that
# start upright and topple (experience.js; pipeline.js draws them fallen in the share
# image). So this takes the fallen four and their sparkles out of scene-4.png, keeping
# their floor shadow, and makes four upright sprites from a standing domino.
# Safe to run again on an already-edited scene.
STREAK_DIR = HERE.parent.parent / 'assets' / 'themes' / 'pixel' / 'streak'
STREAK_STANDING = (117, 105, 142, 157)        # one standing domino in scene-4 (art pixels)
STREAK_CLEAR = (0, 78, 116, 164)              # the fallen four with their sparkles
STREAK_FLOOR = 155                            # from this row down their shadow is kept
STREAK_PIPS = [(1, 2), (2, 3), (3, 4), (4, 4)]   # pips on the (top, bottom) half, left to right


def streak_parts():
    path = HERE / 'scene-4.png'
    scene = Image.open(path).convert('RGB')
    W, H = scene.size
    px = scene.load()
    STREAK_DIR.mkdir(parents=True, exist_ok=True)
    cream = lambda p: p[0] > 225 and p[1] > 205 and p[0] >= p[2] and p[0] - p[2] < 45

    # The wall and floor are one colour per row, so a row's own right-edge colour erases
    # anything above the floor line. On the floor only the dominoes go; where they stood
    # becomes shadow.
    x0, y0, x1, y1 = STREAK_CLEAR
    shadow = px[STREAK_STANDING[0] + 12, STREAK_STANDING[3] - 1]
    for y in range(y0, y1):
        for x in range(x0, x1):
            if y < STREAK_FLOOR:
                px[x, y] = px[W - 1, y]
            elif px[x, y][0] > 212:                      # domino or its soft edge
                px[x, y] = shadow
    scene.save(path)

    # A blank upright domino: the standing one, cut out along its cream silhouette, pips painted over.
    bx0, by0, bx1, by1 = STREAK_STANDING
    w, h = bx1 - bx0, by1 - by0
    purple = lambda p: p[1] < 220 and p[2] >= 212      # pips and the divider, not the shaded edge
    body = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    bp = body.load()
    rows = []
    for y in range(h):
        xs = [x for x in range(w) if cream(px[bx0 + x, by0 + y])]
        rows.append((min(xs), max(xs)) if xs else None)
    solid = [y for y, r in enumerate(rows) if r and r[1] - r[0] > w * 0.5]
    top, bottom = solid[0], solid[-1]
    edge = sorted(r[1] for r in rows if r)[len(solid) // 2]      # the usual right edge
    rows = [r and (r[0], min(r[1], edge)) for r in rows]
    for y in range(top, bottom + 1):
        lo, hi = rows[y]
        for x in range(lo, hi + 1):
            bp[x, y] = px[bx0 + x, by0 + y] + (255,)
    left = sorted(r[0] for r in rows if r)[len(solid) // 2]
    for y in range(top + 4, bottom - 3):                 # straight sides: close any notch
        for x in range(left, edge + 1):
            if not bp[x, y][3]:
                bp[x, y] = bp[x, y - 1]
    marks = [(x, y) for y in range(h) for x in range(w) if bp[x, y][3] and purple(bp[x, y])]
    # The divider is the one row of marks that runs most of the width; everything else is a pip.
    per_row = {}
    for x, y in marks:
        per_row.setdefault(y, []).append(x)
    divider = {y for y, xs in per_row.items() if max(xs) - min(xs) > w * 0.55 and len(xs) > w * 0.5}
    pips = [(x, y) for x, y in marks if y not in divider]
    mid = sum(divider) / len(divider)

    # One pip to stamp: the top-left cluster.
    first = min(pips, key=lambda p: p[0] + p[1])
    cluster, todo, pipset = set(), [first], set(pips)
    while todo:
        q = todo.pop()
        if q in cluster or q not in pipset:
            continue
        cluster.add(q)
        todo += [(q[0] + dx, q[1] + dy) for dx in (-1, 0, 1) for dy in (-1, 0, 1)]
    cx = sum(x for x, _ in cluster) / len(cluster)
    cy = sum(y for _, y in cluster) / len(cluster)
    stamp = [(x - round(cx), y - round(cy), bp[x, y]) for x, y in cluster]
    # Paint the pips out with their row's face colour, one pixel wider to take their soft edges.
    grown = {(x + ox, y + oy) for x, y in pips for ox in (-1, 0, 1) for oy in (-1, 0, 1)}
    for y in {y for _, y in grown} - divider:
        plain = [bp[x, y] for x in range(rows[y][0] + 2, rows[y][1] - 3) if (x, y) not in grown]
        fill = max(set(plain), key=plain.count)
        for x in range(rows[y][0] + 2, rows[y][1] - 3):
            if (x, y) in grown:
                bp[x, y] = fill

    centre_x = (rows[top + 6][0] + rows[top + 6][1]) / 2
    dx = centre_x - cx                                   # pip columns sit this far from the centre line

    def spots(n, y_from, y_to):
        yc = (y_from + y_to) / 2
        dy = (y_to - y_from) * 0.27
        tl, tr = (centre_x - dx, yc - dy), (centre_x + dx, yc - dy)
        bl, br = (centre_x - dx, yc + dy), (centre_x + dx, yc + dy)
        return {1: [(centre_x, yc)], 2: [bl, tr], 3: [bl, (centre_x, yc), tr], 4: [tl, tr, bl, br]}[n]

    for i, (upper, lower) in enumerate(STREAK_PIPS, 1):
        tile = body.copy()
        tp = tile.load()
        for sx, sy in spots(upper, top + 2, mid - 1) + spots(lower, mid + 1, bottom - 2):
            for ox, oy, colour in stamp:
                x, y = round(sx) + ox, round(sy) + oy
                if 0 <= x < w and 0 <= y < h and tp[x, y][3]:
                    tp[x, y] = colour
        tile.crop((0, top, w, bottom + 1)).save(STREAK_DIR / f'domino-{i}.png')
    return w, bottom - top + 1


# The dominoes painted standing on the right become sprites too, so the whole row topples
# as one chain (experience.js STREAK). Cuts out the 5|5 and 6|6 ones with their own pips
# (domino-5.png and domino-6.png, 25x50, the bottom-right corner at x 24 like the first
# four; the 4|5 one is not used, so the row of six fits the card with room for the last
# to fall flat), then clears all three from scene-4.png. Run after streak_parts(), which needs the
# first standing domino as its model. Does nothing if the three are already gone.
STREAK_RIGHT = [118, 146, 176]                # left edge of each standing body (art pixels)
STREAK_KEEP = {146: 5, 176: 6}                # which of them become sprites, and their number
STREAK_BODY = (106, 156)                      # rows of a standing domino (top, floor)


def streak_standing_parts():
    path = HERE / 'scene-4.png'
    scene = Image.open(path).convert('RGB')
    W, H = scene.size
    px = scene.load()
    top, floor = STREAK_BODY
    # Cream body or its warm soft edge; the lilac wall and floor are bluer than they are red.
    is_domino = lambda p: p[0] > 212 and p[0] >= p[2] - 8
    if not any(is_domino(px[x, top + 10]) for x in range(STREAK_RIGHT[0], W)):
        return 0
    shadow = px[129, floor]                            # the floor's shadow tone under the dominoes
    for left, n in STREAK_KEEP.items():
        body = [x for x in range(left, min(W, left + 26)) if any(is_domino(px[x, y]) for y in range(top, floor))]
        pivot = max(body) + 1                          # bottom-right corner, where it tips
        x0 = pivot - 24
        tile = Image.new('RGBA', (25, floor - top), (0, 0, 0, 0))
        tp = tile.load()
        for y in range(top, floor):
            xs = [x for x in range(x0, x0 + 25) if is_domino(px[x, y])]
            if not xs:
                continue
            for x in range(min(xs), max(xs) + 1):      # the pips inside the silhouette come along
                tp[x - x0, y - top] = px[x, y] + (255,)
        tile.save(STREAK_DIR / f'domino-{n}.png')
    # Clear them by copying the same rows from further left, where nothing stands: the wall
    # is one colour per row with a faint texture, and the floor keeps its shadow strip, so
    # all seven dominoes now stand on the same strip. (Painting with one colour per row
    # left their faint outlines and gap shading behind.)
    shift = STREAK_RIGHT[0] - 22
    for y in range(top - 10, min(H, floor + 5)):
        for x in range(STREAK_RIGHT[0] - 6, W):
            px[x, y] = px[x - shift, y]
    scene.save(path)
    return len(STREAK_KEEP)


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
    print('streak parts: scene-4 cleared, four upright dominoes, each %dx%d' % streak_parts())
    print('streak parts: %d standing dominoes cut out, all three cleared from scene-4' % streak_standing_parts())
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
        if key in FINER:                                   # detected a multiple of the real pitch
            pitch /= FINER[key]
            phases = [ph % pitch for ph in phases]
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

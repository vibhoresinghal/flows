/* Pixel-fi sprites: hand-built pixel art for every card object except the cash note.
   Each sprite is drawn on a small cell grid with flat colours, a highlight and a
   shadow band, then ringed with a one-cell ink outline. The grid is placed over the
   original asset's bounding box at a fixed cell size, so every image keeps its
   original canvas size and the card layout and animations are unchanged.

   Drawing kit (cell coordinates):
     g.rect / g.rrect / g.ellipse / g.poly   filled shapes (canvas path, hard edges)
     g.line(x0, y0, x1, y1, colour, width)   straight strokes
     g.in(colour, shapeFn)                   paint only cells that are already filled
     g.outline()                             one-cell ink ring around the filled cells
     g.merge(other, dx, dy)                  layer another grid on top
   Used by pipeline.js; runs only at build time. */
(function () {
    const INK = '#1B0F4A';

    class Grid {
        constructor(w, h) { this.w = w; this.h = h; this.c = new Array(w * h).fill(null); }
        ok(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h; }
        get(x, y) { return this.ok(x, y) ? this.c[y * this.w + x] : null; }
        set(x, y, col) { if (this.ok(x, y)) this.c[y * this.w + x] = col; }
        // Rasterise a canvas path at cell resolution and keep cells at least half covered.
        mask(pathFn) {
            const cv = document.createElement('canvas');
            cv.width = this.w; cv.height = this.h;
            const cx = cv.getContext('2d', { willReadFrequently: true });
            cx.beginPath(); pathFn(cx); cx.fill();
            const d = cx.getImageData(0, 0, this.w, this.h).data, out = [];
            for (let i = 0; i < this.w * this.h; i++) if (d[i * 4 + 3] >= 128) out.push(i);
            return out;
        }
        paint(cells, col, onlyFilled) {
            for (const i of cells) if (!onlyFilled || this.c[i]) this.c[i] = typeof col === 'function' ? col(i % this.w, (i / this.w) | 0) : col;
            return this;
        }
        rect(x, y, w, h, col) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.set(i, j, col); return this; }
        rrect(x, y, w, h, r, col, only) { return this.paint(this.mask(c => c.roundRect(x, y, w, h, r)), col, only); }
        ellipse(cx, cy, rx, ry, col, only) { return this.paint(this.mask(c => c.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2)), col, only); }
        poly(pts, col, only) {
            return this.paint(this.mask(c => { c.moveTo(pts[0][0], pts[0][1]); pts.slice(1).forEach(p => c.lineTo(p[0], p[1])); c.closePath(); }), col, only);
        }
        line(x0, y0, x1, y1, col, width = 1) {
            const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1) * 2;
            for (let s = 0; s <= steps; s++) {
                const x = Math.round(x0 + (x1 - x0) * s / steps - (width - 1) / 2), y = Math.round(y0 + (y1 - y0) * s / steps - (width - 1) / 2);
                this.rect(x, y, width, width, typeof col === 'function' ? col(s / steps) : col);
            }
            return this;
        }
        // Paint a shape only where the sprite already has colour (shading, details).
        in(col, shapeFn) {
            const probe = new Grid(this.w, this.h);
            shapeFn(probe, '#000');
            probe.c.forEach((v, i) => { if (v && this.c[i]) this.c[i] = col; });
            return this;
        }
        outline(col = INK) {
            const add = [];
            for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
                if (this.get(x, y)) continue;
                if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => this.get(x + dx, y + dy))) add.push([x, y]);
            }
            add.forEach(([x, y]) => this.set(x, y, col));
            return this;
        }
        merge(g, dx = 0, dy = 0) { for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) { const v = g.get(x, y); if (v) this.set(x + dx, y + dy, v); } return this; }
        mirror() { const m = new Grid(this.w, this.h); for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) m.set(this.w - 1 - x, y, this.get(x, y)); return m; }
        recolor(map) { this.c = this.c.map(v => (v && map[v]) || v); return this; }
    }

    // 3x5 digits for the watch face.
    const DIGITS = { 1: ['.1.', '11.', '.1.', '.1.', '111'], 2: ['111', '..1', '111', '1..', '111'], 3: ['111', '..1', '.11', '..1', '111'],
        6: ['111', '1..', '111', '1.1', '111'], 9: ['111', '1.1', '111', '..1', '111'] };
    const digit = (g, n, x, y, col) => DIGITS[n].forEach((row, j) => [...row].forEach((c, i) => { if (c === '1') g.set(x + i, y + j, col); }));

    // A deterministic QR-like module pattern with the three finder squares.
    // Light modules are painted `light`, or left transparent when light is null.
    function qr(g, x, y, n, dark, light, f = 7) {
        let seed = 7;
        const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
        const on = [];
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) on.push(rnd() < 0.5);
        const half = (f - 1) / 2;
        for (const [fx, fy] of [[0, 0], [n - f, 0], [0, n - f]]) {
            for (let j = -1; j <= f; j++) for (let i = -1; i <= f; i++) {
                const X = fx + i, Y = fy + j;
                if (X < 0 || Y < 0 || X >= n || Y >= n) continue;
                const ring = Math.max(Math.abs(i - half), Math.abs(j - half));
                on[Y * n + X] = ring === half || ring <= half - 2;
            }
        }
        on.forEach((v, k) => g.set(x + (k % n), y + ((k / n) | 0), v ? dark : light));
    }

    /* ---------------- card objects ---------------- */
    const S = {};

    // Gold phone with a QR code (card 2). Rises from the bottom edge, so no bottom outline.
    S.smartphone = () => {
        const g = new Grid(38, 62);
        g.rrect(1, 1, 36, 70, 6, '#C98A2E');
        g.rrect(3, 3, 32, 66, 4, '#F2C455');
        g.in('#F8DA80', (p, c) => p.rect(4, 4, 4, 70, c));
        g.in('#E4AE3E', (p, c) => p.rect(31, 4, 3, 70, c));
        g.rrect(13, 3, 12, 3, 1, '#8A5A1E');
        g.rect(17, 4, 4, 1, '#5A3812');
        g.set(22, 4, '#5A3812');
        qr(g, 8, 18, 21, '#6B3E12', '#F2C455');
        return g.outline();
    };

    // Translucent bubble with a brown icon (card 2).
    const BROWN = '#B06E3A', BROWN_DARK = '#86502A', BROWN_LIGHT = '#D08E55';
    function bubble(drawIcon) {
        const g = new Grid(50, 50);
        g.ellipse(25, 25, 24, 24, 'rgba(255,255,255,0.28)');
        const ring = new Grid(50, 50);
        ring.ellipse(25, 25, 24, 24, 'rgba(255,255,255,0.75)');
        ring.ellipse(25, 25, 22.6, 22.6, null);
        for (let i = 0; i < ring.c.length; i++) if (ring.c[i]) g.c[i] = ring.c[i];
        g.rect(14, 12, 3, 1, 'rgba(255,255,255,0.8)'); g.rect(12, 13, 2, 2, 'rgba(255,255,255,0.8)');
        const icon = new Grid(50, 50);
        drawIcon(icon);
        return g.merge(icon.outline());
    }
    S.bubble1 = () => bubble(i => {
        [15, 18, 21].forEach(x => i.rect(x, 13, 2, 8, BROWN));
        i.rrect(15, 19, 8, 5, 2, BROWN);
        i.rrect(17, 22, 4, 15, 2, BROWN);
        i.poly([[27, 13], [31, 13], [34, 17], [34, 27], [27, 27]], BROWN);
        i.rrect(28, 25, 5, 12, 2, BROWN);
        i.in(BROWN_DARK, (p, c) => { p.rect(20, 13, 3, 25, c); p.rect(32, 13, 3, 25, c); });
        i.in(BROWN_LIGHT, (p, c) => { p.rect(28, 14, 1, 12, c); p.rect(18, 24, 1, 10, c); });
    });
    S.bubble2 = () => bubble(i => {
        i.rrect(19, 12, 12, 12, 5, BROWN); i.rrect(21, 14, 8, 12, 3, null);
        for (let y = 14; y < 20; y++) for (let x = 21; x < 29; x++) i.set(x, y, null);
        i.poly([[14, 21], [36, 21], [37, 37], [13, 37]], BROWN);
        i.in(BROWN_DARK, (p, c) => p.rect(13, 33, 25, 5, c));
        i.in(BROWN_LIGHT, (p, c) => p.rect(15, 22, 2, 9, c));
        i.rrect(21, 25, 8, 6, 3, '#F3D2A6'); i.rrect(23, 25, 4, 4, 2, BROWN);
    });
    S.bubble3 = () => bubble(i => {
        i.ellipse(19.5, 20.5, 6.5, 6.5, '#F0566E'); i.ellipse(30.5, 20.5, 6.5, 6.5, '#F0566E');
        i.poly([[13.2, 22], [36.8, 22], [25, 35]], '#F0566E');
        i.in('#C93B57', (p, c) => p.poly([[25, 35], [37, 21], [37, 26], [28, 36]], c));
        i.rect(17, 17, 2, 2, '#FFC6CF'); i.set(16, 19, '#FFC6CF');
    });
    S.bubble4 = () => bubble(i => {
        i.line(16, 34, 34, 16, BROWN, 4);
        i.poly([[22, 22], [12, 20], [10, 22], [21, 27]], BROWN);
        i.poly([[28, 28], [30, 38], [28, 40], [23, 29]], BROWN);
        i.poly([[17, 30], [12, 30], [12, 32], [19, 33]], BROWN);
        i.poly([[20, 33], [20, 38], [18, 38], [17, 31]], BROWN);
        i.in(BROWN_DARK, (p, c) => p.line(19, 35, 35, 19, c, 2));
        i.set(33, 16, BROWN_LIGHT); i.set(32, 17, BROWN_LIGHT);
    });

    // Fists with sleeves (card 3). The left one is drawn; the right is its mirror.
    const SKIN = '#F2B27A', SKIN_DARK = '#D58A52', SKIN_LIGHT = '#FBD0A0';
    function fist(sleeve, sleeveDark, sleeveLight) {
        const g = new Grid(66, 49);
        // Sleeve, then a cuff where the wrist goes in.
        g.poly([[0, 9], [31, 15], [32, 41], [0, 46]], sleeve);
        g.in(sleeveDark, (p, c) => p.poly([[0, 38], [32, 34], [32, 42], [0, 47]], c));
        g.in(sleeveLight, (p, c) => p.poly([[0, 9], [31, 15], [31, 18], [0, 13]], c));
        g.rect(29, 14, 4, 28, sleeveDark);
        // Back of the hand.
        g.rrect(32, 16, 18, 24, 7, SKIN);
        // Four curled fingers stacked at the front, knuckles to the right.
        [[19, 6], [25, 6], [31, 5], [36, 4]].forEach(([y, h], k) => {
            g.rrect(40, y, 21 - k, h, Math.min(3, h / 2), SKIN);
            g.rect(41, y + h - 1, 19 - k, 1, SKIN_DARK);
            g.rect(58 - k, y + 1, 2, h - 2, SKIN_DARK);
        });
        // Thumb wrapped across the top fingers, with its nail.
        g.rrect(36, 14, 20, 7, 3.5, SKIN);
        g.rect(37, 20, 18, 1, SKIN_DARK);
        g.rect(50, 15, 4, 3, SKIN_LIGHT);
        g.in(SKIN_LIGHT, (p, c) => p.rect(34, 17, 8, 2, c));
        g.in(SKIN_DARK, (p, c) => p.rect(32, 37, 12, 4, c));
        return g.outline();
    }
    S['l-hand'] = () => fist('#2A9B85', '#1E7564', '#47B9A1');
    S['r-hand'] = () => fist('#2F72D8', '#2155A8', '#5A94EC').mirror();

    // Clasped hands (bestie card for some segments).
    S.handshake = () => {
        const g = new Grid(104, 49);
        g.poly([[0, 8], [36, 16], [38, 40], [0, 46]], '#2A9B85');
        g.in('#1E7564', (p, c) => p.poly([[0, 38], [38, 33], [38, 41], [0, 47]], c));
        g.poly([[104, 2], [66, 12], [64, 34], [104, 40]], '#2F72D8');
        g.in('#2155A8', (p, c) => p.poly([[104, 32], [64, 28], [64, 35], [104, 41]], c));
        g.rrect(36, 17, 30, 20, 7, SKIN);
        g.rrect(48, 13, 22, 18, 7, '#E9A56C');
        g.in(SKIN_DARK, (p, c) => p.rect(36, 32, 32, 6, c));
        [[52, 17], [57, 17], [62, 17]].forEach(([x, y]) => g.line(x, y, x - 3, y + 12, SKIN_DARK));
        g.rrect(38, 20, 16, 5, 2, SKIN_LIGHT);
        return g.outline();
    };

    S.heart = () => {
        const g = new Grid(24, 22);
        g.ellipse(7, 7.5, 6, 6, '#F0566E'); g.ellipse(17, 7.5, 6, 6, '#F0566E');
        g.poly([[1.2, 9], [22.8, 9], [12, 20.5]], '#F0566E');
        g.in('#C93B57', (p, c) => p.poly([[12, 21], [24, 7], [24, 13], [15, 21]], c));
        g.rect(4, 4, 2, 2, '#FFC6CF'); g.set(3, 6, '#FFC6CF');
        return g.outline();
    };

    // Ringed notepad (card 4) and the rainbow tick stamped on it.
    S.calendar = () => {
        const g = new Grid(53, 62);
        g.rrect(1, 6, 51, 55, 3, '#DED5B6');
        g.rrect(1, 5, 51, 52, 3, '#FBF6E4');
        g.in('#F3E9C8', (p, c) => p.rect(1, 5, 51, 7, c));
        g.in('#EDE3C4', (p, c) => p.rect(47, 5, 5, 52, c));
        g.rect(2, 58, 49, 1, '#EFE8CF');
        for (let i = 0; i < 6; i++) {
            const x = 7 + i * 8;
            g.rect(x, 7, 2, 2, '#A89F86');
            g.rect(x, 1, 2, 7, '#C4C7D4'); g.rect(x + 1, 1, 1, 7, '#8F93A6');
        }
        return g.outline();
    };
    const RAINBOW = ['#7FE0C0', '#7FC8F0', '#A99BF2', '#E58BE0', '#F5A3A3', '#F2D27A'];
    const along = t => RAINBOW[Math.min(RAINBOW.length - 1, Math.floor(t * RAINBOW.length))];
    S['calendar-tick'] = () => {
        const g = new Grid(33, 27);
        g.line(4, 15, 11, 22, t => along(t * 0.3), 4);
        g.line(11, 22, 28, 5, t => along(0.3 + t * 0.7), 4);
        return g.outline();
    };

    // Cutting-chai glass (card 5) and its steam.
    S.chai = () => {
        const g = new Grid(58, 67);
        const top = [1, 57], bottom = [8, 50];
        const edge = y => [top[0] + (bottom[0] - top[0]) * y / 66, top[1] + (bottom[1] - top[1]) * y / 66];
        g.poly([[top[0], 0], [top[1], 0], [bottom[1], 66], [bottom[0], 66]], 'rgba(255,226,220,0.9)');
        // Foam, smooth tea, then the ridged lower half of a cutting-chai glass.
        g.in('#E3B48C', (p, c) => p.rect(0, 7, 58, 5, c));
        [[12, 8], [19, 9], [27, 8], [34, 10], [42, 8], [47, 10], [23, 10]].forEach(([x, y]) => g.set(x, y, '#F6DAB8'));
        g.in('#B8764A', (p, c) => p.rect(0, 12, 58, 47, c));
        for (let y = 27; y < 59; y++) {
            const [l, r] = edge(y), facets = 7, step = (r - l) / facets;
            for (let k = 0; k <= facets; k++) g.set(Math.round(l + k * step), y, '#8F522C');
            for (let k = 0; k < facets; k++) g.set(Math.round(l + (k + 0.4) * step), y, '#CF915F');
        }
        g.in('#C98858', (p, c) => p.rect(0, 26, 58, 1, c));
        g.in('#E0AD85', (p, c) => p.rect(0, 59, 58, 8, c));
        g.in('#EFC6A2', (p, c) => p.rect(0, 60, 58, 2, c));
        g.in('rgba(255,255,255,0.7)', (p, c) => p.line(6, 2, 8, 24, c));
        g.in('#FFF2EE', (p, c) => p.rect(0, 0, 58, 2, c));
        return g.outline();
    };
    S.steam = () => {
        const g = new Grid(30, 49);
        [[8, 0], [15, 2.2], [22, 4.4]].forEach(([base, phase]) => {
            for (let y = 3; y < 46; y++) {
                const x = Math.round(base + 3 * Math.sin(y / 5 + phase));
                const a = (0.25 + 0.55 * Math.sin(Math.PI * (y - 3) / 43)).toFixed(2);
                g.rect(x, y, 2, 1, `rgba(255,255,255,${a})`);
            }
        });
        return g;
    };

    /* ---------------- milestone products ---------------- */
    function phoneBack(body, side, light, cams) {
        const g = new Grid(34, 63);
        g.rrect(1, 1, 32, 70, 6, body);
        g.in(side, (p, c) => p.rect(29, 0, 5, 70, c));
        g.in(light, (p, c) => p.rect(2, 4, 2, 70, c));
        cams(g);
        return g.outline();
    }
    function lens(g, x, y, r, ring, glass) {
        g.ellipse(x, y, r, r, ring); g.ellipse(x, y, r - 1, r - 1, glass); g.set(Math.round(x - r / 3), Math.round(y - r / 3), '#9C9CB4');
    }
    S['product-iphone'] = () => phoneBack('#3D3D48', '#2E2E37', '#55556A', g => {
        g.rrect(3, 3, 10, 19, 5, '#2A2A33');
        lens(g, 8, 8, 3.6, '#5E5E6C', '#111118');
        lens(g, 8, 16.5, 3.6, '#5E5E6C', '#111118');
        g.rect(15, 6, 2, 2, '#ECECF4');
        g.ellipse(17, 33, 3, 3.4, '#565664'); g.rect(17, 28, 2, 2, '#565664'); g.set(19, 33, '#3D3D48');
    });
    S['product-samsung'] = () => phoneBack('#B9B9C0', '#9C9CA4', '#D6D6DC', g => {
        [7, 14, 21].forEach(y => lens(g, 7, y, 3.4, '#3A3A40', '#15151A'));
        g.ellipse(13.5, 8, 1.4, 1.4, '#3A3A40'); g.ellipse(13.5, 13, 1.4, 1.4, '#3A3A40');
        g.rect(12, 55, 10, 1, '#A4A4AC');
    });
    S['product-ps5'] = () => {
        const g = new Grid(53, 56);
        g.rrect(26, 1, 25, 52, 4, '#F4F5FA');
        g.rect(37, 3, 4, 48, '#1C1C24');
        g.in('#D9DCE8', (p, c) => p.rect(41, 0, 12, 56, c));
        g.line(26, 30, 37, 25, '#1C1C24');
        g.rect(29, 6, 1, 10, '#FFFFFF');
        g.rect(38, 5, 2, 1, '#5A8CFF');
        g.rect(27, 52, 24, 3, '#2A2A33');
        const pad = new Grid(53, 56);
        pad.ellipse(5, 50, 3.5, 5, '#F2F3F8'); pad.ellipse(17, 50, 3.5, 5, '#F2F3F8');
        pad.rrect(2, 41, 19, 9, 3, '#F2F3F8');
        pad.in('#D4D7E2', (p, c) => p.rect(0, 50, 22, 6, c));
        pad.rect(8, 42, 7, 3, '#2A2A33');
        pad.set(9, 47, '#2A2A33'); pad.set(13, 47, '#2A2A33');
        pad.rect(4, 44, 2, 1, '#8A8E9C'); pad.rect(17, 43, 1, 1, '#5A8CFF'); pad.rect(18, 44, 1, 1, '#E8394A');
        g.merge(pad.outline());
        return g.outline();
    };
    S['product-speaker'] = () => {
        const g = new Grid(76, 40);
        g.rrect(3, 5, 70, 30, 4, '#24211E');
        for (let y = 10; y < 31; y++) for (let x = 6; x < 70; x++) if ((x + y) % 2 === 0) g.set(x, y, '#302C28');
        g.rect(3, 5, 70, 4, '#33302C');
        g.rect(36, 6, 3, 2, '#C9A55A'); g.rect(62, 6, 3, 2, '#D63A3A');
        const gold = '#D8B46A';
        [[27, 22, 31, 15], [31, 15, 33, 22], [33, 22, 36, 16], [36, 16, 37, 22], [38, 21, 42, 19], [42, 19, 43, 22], [44, 22, 47, 18], [47, 18, 48, 22], [49, 16, 50, 22], [51, 16, 52, 22]]
            .forEach(([a, b, c, d]) => g.line(a, b, c, d, gold));
        g.rect(8, 35, 6, 2, '#24211E'); g.rect(62, 35, 6, 2, '#24211E');
        return g.outline();
    };
    S['product-watch'] = () => {
        const g = new Grid(43, 47);
        g.rrect(11, 0, 19, 12, 2, '#2E313C');
        g.rrect(11, 35, 19, 12, 2, '#2E313C');
        g.rrect(5, 9, 31, 29, 7, '#454956');
        g.rrect(8, 12, 25, 23, 5, '#15161C');
        g.rect(36, 18, 3, 6, '#5A5E6C');
        g.in('#5E6272', (p, c) => p.rect(5, 9, 31, 2, c));
        digit(g, 1, 16, 14, '#EDE3C8'); digit(g, 2, 20, 14, '#EDE3C8');
        digit(g, 9, 10, 21, '#EDE3C8'); digit(g, 3, 28, 21, '#EDE3C8');
        digit(g, 6, 19, 28, '#EDE3C8');
        g.line(20, 24, 24, 20, '#F2C84B');
        return g.outline();
    };

    /* ---------------- vehicles (side views) ---------------- */
    function wheel(g, x, y, r, rim) {
        g.ellipse(x, y, r, r, '#1E1E26');
        g.ellipse(x, y, r * 0.58, r * 0.58, rim);
        g.ellipse(x, y, r * 0.32, r * 0.32, '#5A5E6C');
        g.set(Math.round(x - r * 0.35), Math.round(y - r * 0.35), '#E4E7EE');
    }
    const GLASS = '#9FB8D8', GLASS_LIGHT = '#D3E2F4';
    // Side view facing right. profile: body silhouette; windows: glass polygons.
    function car({ w = 84, h = 44, body, dark, light, profile, windows, wheels, r = 7.5, rim, extras }) {
        const g = new Grid(w, h), cy = h - 9;
        g.poly(profile, body);
        const belt = Math.max(...windows.flat().map(([, y]) => y)) + 1;
        g.in(light, (p, c) => p.rect(0, belt, w, 1, c));
        g.in(dark, (p, c) => p.rect(0, h - 11, w, 4, c));
        windows.forEach(win => {
            g.poly(win, GLASS);
            const [x0, y0] = win[0];
            g.in(GLASS_LIGHT, (p, c) => p.line(x0 + 1, y0 + 4, x0 + 4, y0 + 1, c));
        });
        // Door seams and handles between the windows.
        windows.slice(0, -1).forEach((win, k) => {
            const x = Math.round((win[1][0] + windows[k + 1][0][0]) / 2);
            g.in(dark, (p, c) => p.rect(x, belt, 1, h - 11 - belt, c));
            g.in(dark, (p, c) => p.rect(x + 3, belt + 3, 3, 1, c));
        });
        // Wheel arches cut out of the body, then the wheels.
        wheels.forEach(x => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if ((i - x) ** 2 + (j - cy) ** 2 <= (r + 2.2) ** 2) g.set(i, j, null); });
        if (extras) extras(g);
        wheels.forEach(x => wheel(g, x, cy, r, rim));
        return g.outline();
    }
    const front = (y, grille) => g => { g.rect(80, y, 3, 2, '#FFF3B0'); if (grille) g.rect(82, y + 3, 1, 4, grille); };
    const rear = y => g => g.rect(2, y, 2, 3, '#E8394A');
    const both = (...fns) => g => fns.forEach(f => f(g));
    const SEDAN = (o) => car({ ...o,
        profile: [[2, 26], [6, 22], [22, 20], [32, 12], [54, 12], [64, 20], [80, 22], [83, 26], [83, 37], [2, 37]],
        windows: [[[33, 14], [42, 14], [42, 20], [26, 20]], [[44, 14], [53, 14], [60, 20], [44, 20]]], wheels: [18, 68] });
    const HATCH = (o) => car({ ...o,
        profile: [[4, 26], [6, 14], [14, 11], [48, 11], [62, 20], [78, 22], [81, 26], [81, 37], [4, 37]],
        windows: [[[9, 13], [20, 13], [20, 19], [8, 19]], [[22, 13], [35, 13], [35, 19], [22, 19]], [[37, 13], [47, 13], [56, 19], [37, 19]]], wheels: [18, 66] });
    const SUV = (o) => car({ ...o, r: 8,
        profile: [[2, 24], [4, 10], [10, 8], [56, 8], [66, 18], [80, 20], [83, 24], [83, 37], [2, 37]],
        windows: [[[7, 11], [20, 11], [20, 18], [6, 18]], [[22, 11], [37, 11], [37, 18], [22, 18]], [[39, 11], [54, 11], [62, 18], [39, 18]]], wheels: [17, 68] });
    const BOXY = (o) => car({ ...o, r: 8.5,
        profile: [[2, 24], [3, 6], [66, 6], [70, 17], [82, 18], [83, 22], [83, 37], [2, 37]],
        windows: [[[6, 9], [21, 9], [21, 16], [6, 16]], [[23, 9], [41, 9], [41, 16], [23, 16]], [[43, 9], [62, 9], [66, 16], [43, 16]]], wheels: [17, 68] });

    function spoked(g, x, y, r, metal) {
        g.ellipse(x, y, r, r, '#1E1E26');
        g.ellipse(x, y, r - 2, r - 2, null);
        for (let a = 0; a < 8; a++) g.line(x, y, x + Math.cos(a * Math.PI / 4) * (r - 2), y + Math.sin(a * Math.PI / 4) * (r - 2), metal);
        g.ellipse(x, y, 1.6, 1.6, metal);
    }
    const CHROME = '#C4C8D4', CHROME_DARK = '#8A8E9C';
    function sportBike() {
        const g = new Grid(70, 46), body = '#3A3D48', dark = '#24262E', red = '#E8394A';
        g.line(14, 36, 32, 30, dark, 2);
        g.line(56, 36, 50, 16, CHROME_DARK, 2);
        g.poly([[6, 13], [24, 17], [28, 23], [12, 21]], body);
        g.poly([[20, 16], [32, 16], [32, 19], [22, 19]], '#1C1D24');
        g.poly([[30, 13], [44, 11], [46, 18], [30, 20]], body);
        g.poly([[44, 11], [52, 6], [58, 12], [61, 22], [50, 26], [46, 18]], body);
        g.poly([[50, 6], [55, 3], [58, 8], [53, 9]], GLASS);
        g.poly([[28, 20], [50, 21], [55, 28], [46, 33], [30, 32]], dark);
        g.line(8, 15, 22, 18, red); g.line(32, 24, 50, 25, red); g.line(46, 12, 52, 8, '#5A5E6C');
        g.rect(57, 15, 3, 2, '#FFF3B0');
        g.in('#5A5E6C', (p, c) => p.rect(30, 13, 14, 1, c));
        [14, 56].forEach(x => { g.ellipse(x, 36, 9, 9, '#1E1E26'); g.ellipse(x, 36, 6.5, 6.5, red); g.ellipse(x, 36, 5, 5, '#1E1E26'); g.line(x - 5, 36, x + 5, 36, red); g.line(x, 31, x, 41, red); g.ellipse(x, 36, 1.5, 1.5, CHROME); });
        return g.outline();
    }
    function cruiser() {
        const g = new Grid(70, 46), body = '#2A2C34';
        g.poly([[3, 31], [7, 25], [21, 25], [25, 31]], body);
        g.poly([[47, 31], [51, 26], [61, 26], [65, 31]], body);
        g.line(14, 36, 30, 31, CHROME_DARK, 2);
        g.line(56, 36, 48, 11, CHROME, 2);
        g.line(44, 16, 40, 31, body, 2);
        g.rrect(15, 20, 15, 5, 2, '#5A3A26'); g.rect(16, 20, 13, 1, '#7A5236');
        g.ellipse(38, 19, 8.5, 5, body); g.in('#4A4E5C', (p, c) => p.rect(32, 15, 12, 2, c)); g.rect(34, 19, 9, 1, CHROME);
        g.rrect(28, 26, 15, 9, 2, CHROME); for (let x = 30; x < 42; x += 2) g.rect(x, 27, 1, 7, CHROME_DARK);
        g.line(27, 37, 5, 39, CHROME, 2);
        g.line(43, 9, 53, 9, '#1C1D24'); g.rect(42, 8, 2, 2, '#1C1D24');
        g.ellipse(54, 16, 3.2, 3.2, CHROME); g.ellipse(54, 16, 2, 2, '#FFF3B0');
        spoked(g, 14, 36, 9, CHROME); spoked(g, 56, 36, 9, CHROME);
        return g.outline();
    }

    S['vehicle-aprilia'] = sportBike;
    S['vehicle-enfield'] = cruiser;
    S['vehicle-tiago'] = () => HATCH({ body: '#6C6E76', dark: '#4E5058', light: '#8E9098', rim: '#A8ACB8',
        extras: both(front(22, '#2A2A30'), rear(23), g => g.rect(40, 30, 7, 1, '#5FD08A')) });
    S['vehicle-thar'] = () => BOXY({ body: '#C8283A', dark: '#8E1A28', light: '#E85A68', rim: '#4A4E5C',
        extras: both(front(19, '#1E1E24'), rear(20), g => { g.rect(3, 5, 63, 3, '#1E1E24'); g.ellipse(1, 25, 2, 6, '#1E1E24'); g.rect(70, 34, 13, 3, '#1E1E24'); g.rect(2, 34, 8, 3, '#1E1E24'); }) });
    S['vehicle-compass'] = () => SUV({ body: '#C42A30', dark: '#8A1C22', light: '#E45A5F', rim: '#3A3D48',
        extras: both(front(21, '#1E1E24'), rear(21), g => g.rect(10, 7, 44, 1, '#1E1E24')) });
    S['vehicle-byd'] = () => SEDAN({ body: '#DCDFE6', dark: '#A8ACB8', light: '#F6F7FA', rim: '#3A3D48', extras: both(front(23), rear(24)) });
    S['vehicle-fortuner'] = () => SUV({ body: '#2C2E36', dark: '#1A1B20', light: '#50535E', rim: '#C4C8D4',
        extras: both(front(21, '#8A8E9C'), rear(21), g => g.rect(70, 33, 13, 2, '#8A8E9C')) });
    S['vehicle-mercedes'] = () => SEDAN({ body: '#C7CAD2', dark: '#9498A4', light: '#E8EAEF', rim: '#9A9EAA', extras: both(front(23, '#3A3D48'), rear(24)) });
    S['vehicle-defender'] = () => BOXY({ body: '#4C5E6A', dark: '#33414B', light: '#6E8494', rim: '#C4C8D4',
        extras: both(front(19, '#1E1E24'), rear(20), g => { g.rect(4, 4, 60, 2, '#1E1E24'); g.rect(70, 34, 13, 3, '#1E1E24'); }) });

    /* ---------------- discovery feature icons ---------------- */
    S['feature-2'] = () => {
        const g = new Grid(36, 36);
        g.rrect(18, 2, 15, 22, 2, '#3B3F4E'); g.rect(22, 24, 7, 6, '#3B3F4E');
        qr(g, 20, 5, 11, '#1B1D26', '#FFFFFF', 5);
        const card = new Grid(36, 36);
        card.poly([[2, 16], [22, 11], [27, 26], [6, 32]], '#8C3CC9');
        card.in('#D2449A', (p, c) => p.poly([[14, 13], [22, 11], [27, 26], [17, 29]], c));
        card.rect(7, 19, 4, 3, '#F2C84B');
        card.line(14, 27, 20, 25, '#FFFFFF');
        g.merge(card.outline());
        return g.outline();
    };
    S['feature-3'] = () => {
        const g = new Grid(36, 36);
        g.ellipse(18, 22, 13, 10, '#F4A6A0');
        g.ellipse(6, 22, 4, 4, '#EE8F8A');
        g.poly([[22, 13], [27, 8], [28, 15]], '#EE8F8A');
        [10, 23].forEach(x => g.rect(x, 29, 4, 5, '#EE8F8A'));
        g.in('#E08480', (p, c) => p.rect(0, 28, 36, 8, c));
        g.in('#FBC8C2', (p, c) => p.rect(12, 13, 10, 2, c));
        g.set(4, 21, '#B85A5A'); g.set(6, 21, '#B85A5A');
        g.set(11, 18, INK);
        g.rect(15, 12, 6, 1, '#B85A5A');
        g.ellipse(18, 7, 4, 4, '#F2C24B'); g.rect(16, 6, 1, 3, '#FFE38A');
        return g.outline();
    };
    S['feature-4'] = () => {
        const g = new Grid(36, 36);
        g.rect(7, 5, 15, 11, '#3E7BD6'); g.rect(8, 7, 4, 3, '#F2C84B');
        g.rect(11, 8, 15, 10, '#F4EEDC'); g.rect(11, 13, 15, 2, '#6CB86A');
        g.rrect(3, 13, 30, 19, 4, '#B86B3A');
        g.in('#93522A', (p, c) => p.rect(0, 28, 36, 8, c));
        g.in('#D08A55', (p, c) => p.rect(4, 14, 28, 2, c));
        g.rrect(22, 19, 11, 7, 2, '#93522A'); g.rect(26, 21, 2, 2, '#F2C84B');
        return g.outline();
    };
    S['feature-5'] = () => {
        const g = new Grid(36, 36);
        g.ellipse(18, 31, 10, 3, '#D9C7A6');
        g.line(18, 2, 18, 30, '#9A9EAA');
        g.poly([[8, 9], [26, 6], [29, 23], [11, 26]], '#F7F2E2');
        g.poly([[10, 12], [27, 11], [27, 25], [10, 27]], '#FFFDF4');
        [14, 17, 20, 23].forEach(y => g.line(13, y, 24, y - 1, '#B8B0A0'));
        g.set(18, 9, '#9A9EAA'); g.set(18, 10, '#9A9EAA');
        return g.outline();
    };
    S['feature-6'] = () => {
        const g = new Grid(36, 36);
        for (let k = 2; k >= 0; k--) g.rrect(8, 6 + k * 3, 25, 13, 1, k ? '#5DA552' : '#86CC72');
        g.rect(17, 6, 7, 13, '#E8F0D0');
        g.ellipse(13, 12, 3, 3, '#5DA552');
        const coins = new Grid(36, 36);
        [[8, 27], [16, 30], [12, 22]].forEach(([x, y]) => { coins.ellipse(x, y, 5, 4.5, '#E9B949'); coins.ellipse(x, y, 3, 2.5, '#F6D46C'); coins.rect(x - 1, y - 1, 2, 2, '#B98420'); });
        g.merge(coins.outline());
        return g.outline();
    };

    /* ---------------- final spread trophy ---------------- */
    S.trophy = () => {
        const g = new Grid(44, 54);
        g.poly([[8, 2], [36, 2], [34, 18], [28, 25], [16, 25], [10, 18]], '#F2B43A');
        g.ellipse(7, 9, 6, 6, '#F2B43A'); g.ellipse(7, 9, 3.4, 3.4, null);
        g.ellipse(37, 9, 6, 6, '#F2B43A'); g.ellipse(37, 9, 3.4, 3.4, null);
        g.rect(19, 25, 6, 9, '#E0A02C');
        g.poly([[14, 34], [30, 34], [32, 39], [12, 39]], '#F2B43A');
        g.rect(9, 39, 26, 13, '#6B3E1E');
        g.rect(14, 43, 16, 4, '#D9A441');
        g.in('#FFE08A', (p, c) => { p.rect(12, 3, 3, 18, c); p.rect(15, 3, 2, 3, c); });
        g.in('#C98A20', (p, c) => { p.rect(29, 2, 8, 24, c); p.rect(12, 37, 22, 2, c); });
        return g.outline();
    };

    /* ---------------- placement ----------------
       origin: where the grid's top-left sits on the original canvas, cell: px per cell.
       Grids are sized to the original artwork's visible bounds. */
    const PLACE = {
        smartphone: [198, 230, 6],
        bubble1: [0, 0, 4], bubble2: [0, 0, 4], bubble3: [0, 0, 4], bubble4: [0, 0, 4],
        'l-hand': [0, 166, 6], 'r-hand': [228, 166, 6], handshake: [0, 186, 6],
        heart: [8, 12, 4],
        calendar: [2, 2, 5], 'calendar-tick': [1, 0, 4],
        chai: [1, 0, 5], steam: [1, 1, 5],
        'product-iphone': [202, 202, 6], 'product-samsung': [202, 202, 6],
        'product-ps5': [146, 184, 6], 'product-speaker': [76, 212, 6], 'product-watch': [174, 204, 6],
        'vehicle-aprilia': [94, 194, 6], 'vehicle-enfield': [92, 194, 6],
        'vehicle-tiago': [52, 206, 6], 'vehicle-thar': [52, 206, 6], 'vehicle-compass': [52, 206, 6],
        'vehicle-byd': [52, 206, 6], 'vehicle-fortuner': [52, 206, 6], 'vehicle-mercedes': [52, 206, 6], 'vehicle-defender': [52, 206, 6],
        'feature-2': [0, 0, 4], 'feature-3': [0, 0, 4], 'feature-4': [0, 0, 4], 'feature-5': [0, 0, 4], 'feature-6': [0, 0, 4]
    };

    function draw(grid, ctx, ox, oy, cell) {
        for (let y = 0; y < grid.h; y++) for (let x = 0; x < grid.w; x++) {
            const v = grid.get(x, y);
            if (!v) continue;
            ctx.fillStyle = v;
            ctx.fillRect(ox + x * cell, oy + y * cell, cell, cell);
        }
    }

    window.PixelSprites = {
        names: Object.keys(PLACE),
        /* Renders sprite `name` onto a canvas of the original's size. */
        render(name, width, height) {
            const [ox, oy, cell] = PLACE[name];
            const c = document.createElement('canvas'); c.width = width; c.height = height;
            draw(S[name](), c.getContext('2d'), ox, oy, cell);
            return c;
        },
        /* Draws sprite `name` (or 'trophy') onto ctx with its top-left at x, y. */
        stamp(name, ctx, x, y, cell) { draw(S[name](), ctx, x, y, cell); },
        size(name) { const g = S[name](); return [g.w, g.h]; }
    };
})();

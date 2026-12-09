/* Pixel-fi art pipeline. Runs once at build time (see run.mjs), never in the app.
   Produces assets/themes/pixel/px/<name>.png plus manifest.json, which theme.js
   reads to swap each original asset for its pixel version and to colour each
   card's page from the top edge of its art.

   Kinds of input:
   - scene:  the six card backgrounds are pixel-build/gen/scene-N.png (AI-generated in the
             cash note's soft style, resampled to a 208x200 grid by gen/clean.py) scaled
             x3 to the original size; the flat colour of their top rows colours the page;
   - drawn:  every card object except the cash note is a pixel sprite placed over the
             original's bounds at the original size. The art is pixel-build/gen/<name>.png
             (AI-generated sheets cleaned to a true pixel grid by gen/clean.py); the
             hand-built sprite in sprites.js only supplies the position and size, and is
             the fallback when no gen image exists;
   - share:  share images = the card's pixel scene + the same sprites;
   - obj(n): flat art (the cash note) is simply posterised in n-px blocks;
   - bands:  the final spread's stepped pale-lilac paper.
   Brand marks with lettering (feature-1, autopay-icons) are left original. */
(function () {
    const PIXEL_PALETTE = [
        '#1B0F4A', '#2A1680', '#4A2BD6', '#6B44F2', '#A98BFF', '#DCD0FF', '#F3EEFF', '#FFFFFF',
        '#C24FE0', '#FF7AD0', '#FFC2EA', '#FFE3F1', '#CDF34B', '#8FC21B', '#E9FBB0',
        '#7FE6FF', '#BDEFFF', '#3A8DF0', '#FFE45C', '#FFF3C4'
    ].map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)));
    const obj = block => ({ block, dither: false });

    const PIXEL_ART = {};
    [1, 2, 3, 4, 5, 6].forEach(n => {
        PIXEL_ART[`assets/illustration${n}.png`] = { scene: `pixel-build/gen/scene-${n}.png` };
    });
    // Cash note: flat art, posterised in 6 px blocks (the look the user signed off).
    PIXEL_ART['assets/currency-note.png'] = obj(6);
    // Every other card object is a hand-built pixel sprite (sprites.js).
    window.PixelSprites.names.forEach(name => { PIXEL_ART[`assets/${name}.png`] = { drawn: name }; });
    // Share images: the card's pixel scene with the same sprites on top.
    [1, 2, 3, 4, 5, 6].forEach(n => { PIXEL_ART[`assets/share-illustration${n}.png`] = { share: n }; });
    PIXEL_ART['assets/share-illustration-final.png'] = { share: 'final' };
    PIXEL_ART['assets/outro-top.png'] = { bands: ['#F8F4FF', '#ECE2FF'], corners: 'top', glint: 4 };
    PIXEL_ART['assets/outro-bottom.png'] = { bands: ['#ECE2FF', '#DDCDFF'], corners: 'bottom', glint: 4 };

    const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    function nearest(r, g, b) {
        let best = PIXEL_PALETTE[0], bestD = Infinity;
        for (const c of PIXEL_PALETTE) {
            const rm = (r + c[0]) / 2, dr = r - c[0], dg = g - c[1], db = b - c[2];
            const d = (2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db;
            if (d < bestD) { bestD = d; best = c; }
        }
        return best;
    }
    const mix = (a, b, f) => '#' + [1, 3, 5].map(i => {
        const x = parseInt(a.slice(i, i + 2), 16), y = parseInt(b.slice(i, i + 2), 16);
        return Math.round(x + (y - x) * f).toString(16).padStart(2, '0');
    }).join('');
    const load = src => new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error(`Could not load ${src}`));
        img.src = `../${src}`;
    });
    const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

    /* Generated art. Each sprite is fitted into the box its hand-built sprite occupied. */
    const GEN_NAMES = [...window.PixelSprites.names, 'trophy'];
    const GEN = {};
    const loadGen = () => Promise.all(GEN_NAMES.map(async name => {
        try { GEN[name] = await load(`pixel-build/gen/${name}.png`); } catch { /* fall back to the hand-built sprite */ }
    }));
    // How a sprite sits in its box: [horizontal, vertical] from 0 (left/top) to 1 (right/bottom).
    // Arms keep their fist where it was and are drawn slightly larger.
    // The calendar is squarer than the original: it sits high enough that the centre of its
    // page is where the original's was, because the tick is laid over that point.
    const ANCHOR = { 'l-hand': [1, .5], 'r-hand': [0, .5], handshake: [.5, .5], steam: [.5, 1], calendar: [.5, .3] };
    const GROW = { 'l-hand': 1.1, 'r-hand': 1.1, 'product-iphone': 1.12, 'product-samsung': 1.12, 'product-watch': 1.1 };
    function alphaBox(canvas) {
        const { width: w, height: h } = canvas;
        const d = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
        let x0 = w, y0 = h, x1 = -1, y1 = -1;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
            if (d[(y * w + x) * 4 + 3] < 8) continue;
            if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        }
        return [x0, y0, x1 - x0 + 1, y1 - y0 + 1];
    }
    function fitArt(cx, name, [bx, by, bw, bh]) {
        const img = GEN[name];
        const byWidth = bw / img.naturalWidth, byHeight = bh / img.naturalHeight;
        const scale = Math.min(byWidth, byHeight) * (GROW[name] || 1);
        const w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale);
        const [ax, ay] = ANCHOR[name] || [.5, 1];
        cx.imageSmoothingEnabled = false;
        cx.drawImage(img, Math.round(bx + (bw - w) * ax), Math.round(by + (bh - h) * ay), w, h);
    }
    const Art = {
        render(name, W, H) {
            const old = window.PixelSprites.render(name, W, H);
            if (!GEN[name]) return old;
            const c = canvasOf(W, H);
            fitArt(c.getContext('2d'), name, alphaBox(old));
            return c;
        },
        stamp(name, cx, x, y, cell) {
            if (!GEN[name]) return window.PixelSprites.stamp(name, cx, x, y, cell);
            const [w, h] = window.PixelSprites.size(name);
            fitArt(cx, name, [x, y, w * cell, h * cell]);
        }
    };

    /* Most common colour across the top rows: the page above the fold uses it. */
    function topColor(ctx, w, h) {
        const rows = Math.min(h, 24);
        const d = ctx.getImageData(0, 0, w, rows).data, counts = new Map();
        for (let i = 0; i < d.length; i += 4) {
            if (d[i + 3] < 200) continue;
            const key = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
            counts.set(key, (counts.get(key) || 0) + 1);
        }
        const top = [...counts].sort((a, b) => b[1] - a[1])[0];
        return top ? `#${top[0].toString(16).padStart(6, '0').toUpperCase()}` : null;
    }

    function bandedPage(width, height, [from, to], corners, glint = 1) {
        const c = canvasOf(width, height), cx = c.getContext('2d');
        const bands = 10, bh = Math.ceil(height / bands);
        for (let i = 0; i < bands; i++) {
            cx.fillStyle = mix(from, to, i / (bands - 1));
            cx.fillRect(0, i * bh, width, bh);
        }
        const u = Math.round(width / 13), rowsU = Math.floor(height / u);
        const cells = corners === 'top'
            ? [[0, 0, .16], [1, 0, .1], [0, 1, .1], [12, 0, .16], [11, 0, .1], [12, 1, .1], [12, 3, .07]]
            : [[0, rowsU - 1, .1], [0, rowsU - 3, .07], [1, rowsU - 1, .07], [12, rowsU - 1, .1], [12, rowsU - 2, .07]];
        cells.forEach(([x, y, a]) => { cx.fillStyle = `rgba(255,255,255,${Math.min(1, a * glint)})`; cx.fillRect(x * u, y * u, u, u); });
        return { canvas: c, top: null };
    }

    function pixelated(img, { block, dither }) {
        const W = img.naturalWidth, H = img.naturalHeight;
        const w = Math.max(1, Math.round(W / block)), h = Math.max(1, Math.round(H / block));
        const small = canvasOf(w, h), sc = small.getContext('2d', { willReadFrequently: true });
        sc.imageSmoothingQuality = 'high';
        sc.drawImage(img, 0, 0, w, h);
        const data = sc.getImageData(0, 0, w, h), d = data.data;
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const i = (y * w + x) * 4;
                if (d[i + 3] < 128) { d[i + 3] = 0; continue; }
                d[i + 3] = 255;
                if (dither) {
                    const t = (BAYER[(y % 4) * 4 + (x % 4)] / 16 - 0.5) * 10;
                    const c = nearest(d[i] + t, d[i + 1] + t, d[i + 2] + t);
                    d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2];
                } else {
                    for (let k = 0; k < 3; k++) d[i + k] = Math.min(255, Math.round(d[i + k] / 36.43) * 36.43);
                }
            }
        }
        sc.putImageData(data, 0, 0);
        const big = canvasOf(W, H), bc = big.getContext('2d', { willReadFrequently: true });
        bc.imageSmoothingEnabled = false;
        bc.drawImage(small, 0, 0, W, H);
        return { canvas: big, top: dither ? topColor(bc, W, H) : null };
    }

    /* Share images (624x600): pixel scene + sprites in the share layout. */
    async function share(n, W, H) {
        const c = canvasOf(W, H), cx = c.getContext('2d', { willReadFrequently: true });
        cx.imageSmoothingEnabled = false;
        const P = Art;
        if (n === 'final') {
            const bands = ['#FFF1BE', '#FFE7A2', '#FFDD88', '#FCD16E', '#F7C55A', '#F2B94C'];
            const bh = Math.ceil(H / bands.length);
            bands.forEach((col, i) => { cx.fillStyle = col; cx.fillRect(0, i * bh, W, bh); });
            const confetti = [[60, 90, '#FF7AD0'], [140, 200, '#7FE6FF'], [500, 120, '#A98BFF'], [540, 300, '#FF7AD0'],
                [90, 380, '#A98BFF'], [470, 450, '#7FE6FF'], [210, 70, '#CDF34B'], [420, 60, '#FF7AD0'], [40, 520, '#CDF34B'], [560, 520, '#A98BFF']];
            confetti.forEach(([x, y, col], i) => { cx.fillStyle = col; cx.fillRect(x, y, 12, i % 2 ? 12 : 24); });
            cx.fillStyle = 'rgba(255,255,255,0.55)';
            [[300, 110], [470, 210], [130, 300]].forEach(([x, y]) => { cx.fillRect(x - 6, y - 18, 12, 36); cx.fillRect(x - 18, y - 6, 36, 12); });
            P.stamp('trophy', cx, 180, 150, 6);
            return { canvas: c, top: topColor(cx, W, H) };
        }
        cx.drawImage(await load(`pixel-build/gen/scene-${n}.png`), 0, 0, W, H);
        const frame = name => cx.drawImage(P.render(name, W, H), 0, 0);

        if (n === 1) cx.drawImage(pixelated(await load('assets/currency-note.png'), obj(6)).canvas, 0, 0);
        if (n === 2) {
            frame('smartphone');
            [['bubble1', 38, 225], ['bubble2', 425, 450], ['bubble3', 475, 168], ['bubble4', 113, 400]]
                .forEach(([name, x, y]) => P.stamp(name, cx, x, y, 2));
        }
        if (n === 3) { P.stamp('calendar', cx, 180, 232, 5); P.stamp('calendar-tick', cx, 250, 330, 4); }
        // The glass stands on the table top of the scene, not on its front edge.
        if (n === 4) {
            // The six dominoes that topple in the app (experience.js STREAK), at rest:
            // [x of the bottom-right corner, lean in degrees], last one drawn first. The
            // last lies flat on the floor.
            const k = W / 208;
            const rest = [[31, 34.77], [59, 34.77], [87, 34.83], [115, 37.02], [143, 50.6], [171, 90]];
            for (let i = rest.length - 1; i >= 0; i--) {
                const img = await load(`assets/themes/pixel/streak/domino-${i + 1}.png`);
                cx.save();
                cx.translate(rest[i][0] * k, 156 * k);
                cx.rotate(rest[i][1] * Math.PI / 180);
                cx.drawImage(img, -24 * k, -50 * k, 25 * k, 50 * k);
                cx.restore();
            }
            cx.fillStyle = '#FFFDF4';
            [[48, 92, 2], [92, 84, 3], [136, 92, 2], [188, 114, 3]].forEach(([x, y, arm]) => {
                cx.fillRect((x - arm / 2) * k, (y - arm * 1.5) * k, arm * k, arm * 3 * k);
                cx.fillRect((x - arm * 1.5) * k, (y - arm / 2) * k, arm * 3 * k, arm * k);
            });
        }
        if (n === 5) { P.stamp('steam', cx, 262, 80, 3); P.stamp('chai', cx, 166, 222, 5); }
        if (n === 6) {
            // Knuckles just touching, as in the original share art.
            cx.drawImage(P.render('l-hand', W, H), -64, -4);
            cx.drawImage(P.render('r-hand', W, H), 64, -4);
            P.stamp('heart', cx, 264, 72, 4);
        }
        return { canvas: c, top: topColor(cx, W, H) };
    }

    async function build(src, opts) {
        const original = await load(src);
        if (opts.bands) return bandedPage(original.naturalWidth, original.naturalHeight, opts.bands, opts.corners, opts.glint);
        if (opts.scene) {
            const scene = await load(opts.scene);
            const c = canvasOf(original.naturalWidth, original.naturalHeight);
            const cx = c.getContext('2d', { willReadFrequently: true });
            cx.imageSmoothingEnabled = false;
            cx.drawImage(scene, 0, 0, c.width, c.height);
            return { canvas: c, top: topColor(cx, c.width, c.height) };
        }
        if (opts.drawn) return { canvas: Art.render(opts.drawn, original.naturalWidth, original.naturalHeight), top: null };
        if (opts.share) return share(opts.share, original.naturalWidth, original.naturalHeight);
        return pixelated(original, opts);
    }

    /* Entry point used by run.mjs: every output as a PNG data URL plus the manifest. */
    window.buildPixelAssets = async () => {
        const files = {}, manifest = {};
        await loadGen();
        for (const [src, opts] of Object.entries(PIXEL_ART)) {
            const { canvas, top } = await build(src, opts);
            const name = src.replace(/^assets\//, '');
            files[name] = canvas.toDataURL('image/png');
            manifest[src] = top ? { file: `assets/themes/pixel/px/${name}`, top } : { file: `assets/themes/pixel/px/${name}` };
        }
        return { files, manifest };
    };
})();

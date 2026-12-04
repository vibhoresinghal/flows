/* Pixel-fi art pipeline. Runs once at build time (see run.mjs), never in the app.
   Produces assets/themes/pixel/px/<name>.png plus manifest.json, which theme.js
   reads to swap each original asset for its pixel version and to colour each
   card's page from the top edge of its art.

   Kinds of input:
   - scene:  the six card backgrounds are hand-drawn pixel scenes (SVGs made by
             build-pixel-art.py) rasterised at the original size;
   - sprite: photoreal objects and the share art become clean pixel art in their
             own colours: a small clustered palette, stray pixels removed and (for
             cut-out objects) a darker edge. See sprite() below;
   - obj(n): flat art (the cash note) is simply posterised in n-px blocks;
   - bands:  the final spread's stepped violet-to-pink sky.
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
        PIXEL_ART[`assets/illustration${n}.png`] = { scene: `assets/themes/pixel/scenes/scene${n}.svg` };
    });
    ['share-illustration1', 'share-illustration2', 'share-illustration3', 'share-illustration4',
        'share-illustration5', 'share-illustration6', 'share-illustration-final']
        // Full-bleed share art: same sprite treatment in its own colours, no outline.
        .forEach(name => { PIXEL_ART[`assets/${name}.png`] = { sprite: true, block: 6, colors: 16, outline: false, top: true }; });
    // Objects: the cash note is flat art and pixelates cleanly as it is. Everything
    // else is a photoreal render, so it becomes a sprite: a limited palette, stray
    // pixels cleaned up and a darker outline, like hand-made pixel art.
    PIXEL_ART['assets/currency-note.png'] = obj(6);
    const SPRITES = [
        ['smartphone', 6], ['handshake', 6], ['l-hand', 6], ['r-hand', 6],
        ['bubble1', 4], ['bubble2', 4], ['bubble3', 4], ['bubble4', 4], ['heart', 4],
        ['calendar', 5], ['calendar-tick', 4], ['chai', 5],
        ['product-iphone', 6], ['product-ps5', 6], ['product-samsung', 6], ['product-speaker', 6], ['product-watch', 6],
        ['vehicle-aprilia', 6], ['vehicle-byd', 6], ['vehicle-compass', 6], ['vehicle-defender', 6], ['vehicle-enfield', 6],
        ['vehicle-fortuner', 6], ['vehicle-mercedes', 6], ['vehicle-thar', 6], ['vehicle-tiago', 6],
        ['feature-2', 4], ['feature-3', 4], ['feature-4', 4], ['feature-5', 4], ['feature-6', 4]
    ];
    SPRITES.forEach(([name, block]) => { PIXEL_ART[`assets/${name}.png`] = { sprite: true, block, colors: 12 }; });
    // Wispy, translucent art keeps a few levels of transparency and no outline.
    ['bubble1', 'bubble2', 'bubble3', 'bubble4'].forEach(name => Object.assign(PIXEL_ART[`assets/${name}.png`], { soft: true }));
    // Vehicles are busy photos: a tighter palette keeps their panels flat.
    SPRITES.filter(([name]) => name.startsWith('vehicle-')).forEach(([name]) => { PIXEL_ART[`assets/${name}.png`].colors = 9; });
    // Products: finer pixels keep camera rings, logos and watch digits.
    SPRITES.filter(([name]) => name.startsWith('product-')).forEach(([name]) => { PIXEL_ART[`assets/${name}.png`].block = 4; });
    PIXEL_ART['assets/chai.png'].colors = 9;
    // The QR code needs pixels smaller than its modules and a near two-tone palette.
    Object.assign(PIXEL_ART['assets/smartphone.png'], { block: 3, colors: 6 });
    // feature-1 (Zapp Account) and autopay-icons (Netflix, Prime Video, ...) are brand
    // marks with lettering: they keep their original artwork.
    PIXEL_ART['assets/steam.png'] = { sprite: true, block: 5, colors: 3, soft: true, outline: false };
    PIXEL_ART['assets/outro-top.png'] = { bands: ['#2C2470', '#3A2F86'], corners: 'top' };
    PIXEL_ART['assets/outro-bottom.png'] = { bands: ['#3A2F86', '#4E3794'], corners: 'bottom' };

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

    function bandedPage(width, height, [from, to], corners) {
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
        cells.forEach(([x, y, a]) => { cx.fillStyle = `rgba(255,255,255,${a})`; cx.fillRect(x * u, y * u, u, u); });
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

    /* ---------- Sprites: photoreal object -> clean pixel art ----------
       1. Average each block-sized cell (alpha-weighted) and decide which cells are
          solid (soft art keeps a few transparency levels instead).
       2. Cluster the cell colours into a small palette (median cut, refined with
          k-means in OKLab so shades split where the eye sees them), with a little
          extra chroma so colours read as flat pixel-art fills, not a dimmed photo.
       3. Clean up: drop one-cell spurs, fill one-cell notches and recolour lone
          pixels to their neighbours, which removes the speckle of a straight resize.
       4. Edge cells take a darker shade of their own colour ("selective outline"). */
    const INK = [27, 15, 74];
    const lin = v => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    const gam = v => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
    function toLab([r, g, b]) {
        r = lin(r); g = lin(g); b = lin(b);
        const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
        const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
        const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
        return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
            1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
            0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
    }
    function fromLab([L, A, B]) {
        const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
        const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
        const s = (L - 0.0894841775 * A - 1.2914855480 * B) ** 3;
        return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
            -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
            -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s]
            .map(v => Math.max(0, Math.min(255, Math.round(gam(Math.max(0, Math.min(1, v)))))));
    }
    const dist2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

    function palette(labs, k) {
        // Median cut: split the box with the widest channel at its median.
        let boxes = [labs.slice()];
        while (boxes.length < k) {
            let bi = -1, bc = 0, bw = 0;
            boxes.forEach((box, i) => {
                if (box.length < 2) return;
                for (let c = 0; c < 3; c++) {
                    let lo = Infinity, hi = -Infinity;
                    for (const p of box) { lo = Math.min(lo, p[c]); hi = Math.max(hi, p[c]); }
                    if (hi - lo > bw) { bw = hi - lo; bi = i; bc = c; }
                }
            });
            if (bi < 0 || bw < 0.02) break;
            const box = boxes[bi].sort((a, b) => a[bc] - b[bc]), mid = box.length >> 1;
            boxes.splice(bi, 1, box.slice(0, mid), box.slice(mid));
        }
        const mean = box => [0, 1, 2].map(c => box.reduce((t, p) => t + p[c], 0) / box.length);
        let centres = boxes.map(mean);
        for (let it = 0; it < 8; it++) {
            const sums = centres.map(() => [0, 0, 0, 0]);
            for (const p of labs) {
                let best = 0, bd = Infinity;
                centres.forEach((c, i) => { const d = dist2(p, c); if (d < bd) { bd = d; best = i; } });
                const s = sums[best]; s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++;
            }
            centres = sums.map((s, i) => (s[3] ? [s[0] / s[3], s[1] / s[3], s[2] / s[3]] : centres[i]));
        }
        return centres;
    }

    function sprite(img, { block, colors = 12, soft = false, outline = true, top = false }) {
        const W = img.naturalWidth, H = img.naturalHeight;
        const src = canvasOf(W, H).getContext('2d', { willReadFrequently: true });
        src.drawImage(img, 0, 0);
        const px = src.getImageData(0, 0, W, H).data;
        const w = Math.ceil(W / block), h = Math.ceil(H / block), n = w * h;
        const rgb = new Array(n), alpha = new Float32Array(n);
        for (let cy = 0; cy < h; cy++) {
            for (let cx = 0; cx < w; cx++) {
                let r = 0, g = 0, b = 0, a = 0, count = 0;
                for (let y = cy * block; y < Math.min(H, (cy + 1) * block); y++) {
                    for (let x = cx * block; x < Math.min(W, (cx + 1) * block); x++) {
                        const i = (y * W + x) * 4, pa = px[i + 3];
                        r += px[i] * pa; g += px[i + 1] * pa; b += px[i + 2] * pa; a += pa; count++;
                    }
                }
                const at = cy * w + cx, cover = a / (255 * count);
                alpha[at] = soft
                    ? (cover < 0.04 ? 0 : Math.max(0.15, Math.round(cover * 5) / 5))
                    : (cover < 0.5 ? 0 : 1);
                rgb[at] = a ? [r / a, g / a, b / a] : [0, 0, 0];
            }
        }
        const solid = i => alpha[i] > 0;
        const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? -1 : y * w + x);
        const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        const N8 = [...N4, [1, 1], [1, -1], [-1, 1], [-1, -1]];

        // Shape cleanup (solid art only): spurs off, notches filled.
        if (!soft) {
            for (let pass = 0; pass < 2; pass++) {
                const next = Float32Array.from(alpha);
                for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
                    const i = at(x, y);
                    const around = N4.map(([dx, dy]) => at(x + dx, y + dy)).filter(j => j >= 0 && solid(j));
                    if (solid(i) && around.length <= 1) next[i] = 0;
                    if (!solid(i) && around.length >= 3) {
                        next[i] = 1;
                        rgb[i] = [0, 1, 2].map(c => around.reduce((t, j) => t + rgb[j][c], 0) / around.length);
                    }
                }
                alpha.set(next);
            }
        }

        const cells = [];
        for (let i = 0; i < n; i++) if (solid(i)) cells.push(i);
        if (!cells.length) return { canvas: canvasOf(W, H), top: null };
        const labs = cells.map(i => toLab(rgb[i]));
        const centres = palette(labs, colors);
        const index = new Int16Array(n).fill(-1);
        cells.forEach((i, k) => {
            let best = 0, bd = Infinity;
            centres.forEach((c, j) => { const d = dist2(labs[k], c); if (d < bd) { bd = d; best = j; } });
            index[i] = best;
        });

        // Lone pixels take the most common colour around them.
        const lone = Int16Array.from(index);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
            const i = at(x, y);
            if (index[i] < 0) continue;
            const counts = new Map();
            let same = 0;
            for (const [dx, dy] of N8) {
                const j = at(x + dx, y + dy);
                if (j < 0 || index[j] < 0) continue;
                if (index[j] === index[i]) same++;
                counts.set(index[j], (counts.get(index[j]) || 0) + 1);
            }
            if (!counts.size) continue;
            const [mode] = [...counts].sort((a, b) => b[1] - a[1])[0];
            if (!same) lone[i] = mode;
        }
        index.set(lone);

        // A touch more chroma: flat fills read better than a dimmed photo.
        const fills = centres.map(([L, A, B]) => fromLab([L, A * 1.15, B * 1.15]));
        const edges = fills.map(c => c.map((v, k) => Math.round(v + (INK[k] - v) * 0.55)));

        const out = canvasOf(W, H), oc = out.getContext('2d');
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
            const i = at(x, y);
            if (index[i] < 0 || !alpha[i]) continue;
            const edge = outline && !soft && N4.some(([dx, dy]) => { const j = at(x + dx, y + dy); return j < 0 || !alpha[j]; });
            const c = edge ? edges[index[i]] : fills[index[i]];
            oc.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${alpha[i]})`;
            oc.fillRect(x * block, y * block, block, block);
        }
        return { canvas: out, top: top ? topColor(oc, W, H) : null };
    }

    async function build(src, opts) {
        const original = await load(src);
        if (opts.bands) return bandedPage(original.naturalWidth, original.naturalHeight, opts.bands, opts.corners);
        if (opts.scene) {
            const scene = await load(opts.scene);
            const c = canvasOf(original.naturalWidth, original.naturalHeight);
            const cx = c.getContext('2d', { willReadFrequently: true });
            cx.imageSmoothingEnabled = false;
            cx.drawImage(scene, 0, 0, c.width, c.height);
            return { canvas: c, top: topColor(cx, c.width, c.height) };
        }
        if (opts.sprite) return sprite(original, opts);
        return pixelated(original, opts);
    }

    /* Entry point used by run.mjs: every output as a PNG data URL plus the manifest. */
    window.buildPixelAssets = async () => {
        const files = {}, manifest = {};
        for (const [src, opts] of Object.entries(PIXEL_ART)) {
            const { canvas, top } = await build(src, opts);
            const name = src.replace(/^assets\//, '');
            files[name] = canvas.toDataURL('image/png');
            manifest[src] = top ? { file: `assets/themes/pixel/px/${name}`, top } : { file: `assets/themes/pixel/px/${name}` };
        }
        return { files, manifest };
    };
})();

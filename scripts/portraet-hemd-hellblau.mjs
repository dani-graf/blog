// Über-mich-Porträt (weinrotes Hemd): Daniel freistellen und deckend auf Hellblau #A9D6F5 setzen, gerade, ganzes Foto.
// Gleiches Verfahren wie scripts/portraet-hellblau.mjs (Startseite): Vision-Maske → Randzone → Alphawerte nach
// Levin u. a. → alte Wand schätzen → Foto − (1−a)·Wand + (1−a)·Hellblau in linearem Licht; wo a = 1, bleibt das Foto.
// Unterschiede zum Startseiten-Skript: Wand ist hier senkrecht gestreift (Lamellen), darum wird die Wand hinter
// dem Haar spaltenweise von oben fortgesetzt statt als glatte Fläche; keine Fingernägel, keine Brillenglas-Zone
// (die Gläser zeigen das Gesicht, nicht die Wand).
// Aufruf (macOS, alles lokal):
//   swift scripts/portraet-maske.swift src/assets/ueber-mich/daniel-graf-hemd.jpg /tmp/maske.png
//   node scripts/portraet-hemd-hellblau.mjs /tmp/maske.png [alpha-pruefbild.png]
// Ergebnis: src/assets/ueber-mich/daniel-graf-hemd-hellblau.png (2:3, deckend, gleicher Ausschnitt wie das Foto)
import sharp from 'sharp';

const QUELLE = 'src/assets/ueber-mich/daniel-graf-hemd.jpg';
const ZIEL = 'src/assets/ueber-mich/daniel-graf-hemd-hellblau.png';
const BLAU = [0xa9, 0xd6, 0xf5];
const EPS = 1e-6;

const [maskePfad, alphaPfad] = process.argv.slice(2);
const { data: rgb, info } = await sharp(QUELLE).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const W = info.width, H = info.height, N = W * H;
const maske = await sharp(maskePfad).extractChannel(0).raw().toBuffer();
if (maske.length !== N) throw new Error('Maske und Foto sind nicht gleich gross');
// Vision lässt am Bildrand wenige Reihen leer: Randreihen der Maske von innen fortsetzen (unten 8, seitlich 6 px).
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
	const sy = Math.min(y, H - 9), sx = Math.min(Math.max(x, 6), W - 7);
	if (sy !== y || sx !== x) maske[y * W + x] = maske[sy * W + sx];
}

const lin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const srgb = (v) => 255 * (v <= 0.0031308 ? 12.92 * Math.max(v, 0) : 1.055 * Math.min(v, 1) ** (1 / 2.4) - 0.055);
const LUT = Float64Array.from({ length: 256 }, (_, i) => lin(i));
const I = Float64Array.from(rgb, (v) => LUT[v]);
const ZIELFARBE = BLAU.map(lin);

// Abstand zur Maskenkante (Chamfer 3-4, in Pixeln)
function abstand(innen) {
	const d = new Float32Array(N);
	for (let i = 0; i < N; i++) d[i] = innen(i) ? 0 : 1e6;
	const z = (i, j, k) => { if (d[j] + k < d[i]) d[i] = d[j] + k; };
	for (let y = 1; y < H; y++) for (let x = 1; x < W - 1; x++) {
		const i = y * W + x;
		z(i, i - 1, 1); z(i, i - W, 1); z(i, i - W - 1, 1.4); z(i, i - W + 1, 1.4);
	}
	for (let y = H - 2; y >= 0; y--) for (let x = W - 2; x > 0; x--) {
		const i = y * W + x;
		z(i, i + 1, 1); z(i, i + W, 1); z(i, i + W + 1, 1.4); z(i, i + W - 1, 1.4);
	}
	return d;
}
// Randzone [aussen, innen] in Pixeln je nach Stelle im Foto
function zone(x, y) {
	if (x > 290 && x < 400 && y > 1740 && y < 1920) return [1, 1]; // schmale Wandlücke zwischen linkem Arm und Körper
	if (y < 600) return [64, 16]; // Haar (graue Strähnen vor grauer Wand: innen schmal, sonst werden sie zu Lücken)
	if (y < 740) return [26, 9]; // Haar hinter Ohr und Schläfe
	return [5, 5]; // Körper
}
const dAussen = abstand((i) => maske[i] >= 128);
const dInnen = abstand((i) => maske[i] < 128);
const tri = new Uint8Array(N); // 0 Wand, 1 Figur, 2 unsicher
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
	const i = y * W + x, [a, b] = zone(x, y);
	tri[i] = dAussen[i] > a ? 0 : dInnen[i] > b ? 1 : 2;
}

// Vorlage für die Alphawerte: am Haar Farbanteil weichzeichnen, Helligkeit scharf lassen.
// Das JPEG speichert Farbe nur in groben Blöcken, deren Kanten sonst als Stufen im Haar erscheinen.
const VORLAGE = I.slice();
{
	const R = 8, Y1 = 560, hell = (i) => 0.2126 * I[3 * i] + 0.7152 * I[3 * i + 1] + 0.0722 * I[3 * i + 2];
	const gew = Array.from({ length: 2 * R + 1 }, (_, k) => Math.exp(-((k - R) ** 2) / 32));
	const summe = gew.reduce((a, b) => a + b);
	let d = new Float64Array(N * 3);
	for (let i = 0; i < (Y1 + 2 * R) * W; i++) for (let c = 0; c < 3; c++) d[3 * i + c] = I[3 * i + c] - hell(i);
	for (const schritt of [1, W]) {
		const e = new Float64Array(N * 3);
		for (let y = R; y < Y1 + R; y++) for (let x = R; x < W - R; x++) for (let c = 0; c < 3; c++) {
			const i = y * W + x;
			let v = 0;
			for (let k = -R; k <= R; k++) v += gew[k + R] * d[3 * (i + k * schritt) + c];
			e[3 * i + c] = v / summe;
		}
		d = e;
	}
	for (let y = 2 * R; y < 540; y++) for (let x = R; x < W - R; x++) {
		const i = y * W + x;
		for (let c = 0; c < 3; c++) VORLAGE[3 * i + c] = hell(i) + d[3 * i + c];
	}
}

// Alphawerte: nur unsichere Pixel sind Unbekannte, Lösung mit konjugierten Gradienten
function matting() {
	const fenster = [], nr = new Int32Array(N).fill(-1), unb = [];
	for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
		const i = y * W + x;
		if (tri[i] === 2) { nr[i] = unb.length; unb.push(i); }
	}
	const OFF = [-W - 1, -W, -W + 1, -1, 0, 1, W - 1, W, W + 1];
	for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
		const i = y * W + x;
		if (OFF.some((o) => nr[i + o] >= 0)) fenster.push(i);
	}
	const F = fenster.length, mu = new Float64Array(F * 3), inv = new Float64Array(F * 6);
	const diag = new Float64Array(unb.length);
	fenster.forEach((k, f) => {
		let r = 0, g = 0, b = 0, rr = 0, rg = 0, rb = 0, gg = 0, gb = 0, bb = 0;
		for (const o of OFF) {
			const j = 3 * (k + o), R = VORLAGE[j], G = VORLAGE[j + 1], B = VORLAGE[j + 2];
			r += R; g += G; b += B; rr += R * R; rg += R * G; rb += R * B; gg += G * G; gb += G * B; bb += B * B;
		}
		r /= 9; g /= 9; b /= 9;
		const e = EPS / 9;
		rr = rr / 9 - r * r + e; gg = gg / 9 - g * g + e; bb = bb / 9 - b * b + e;
		rg = rg / 9 - r * g; rb = rb / 9 - r * b; gb = gb / 9 - g * b;
		const c0 = gg * bb - gb * gb, c1 = rb * gb - rg * bb, c2 = rg * gb - rb * gg;
		const det = rr * c0 + rg * c1 + rb * c2;
		inv.set([c0 / det, c1 / det, c2 / det, (rr * bb - rb * rb) / det, (rg * rb - rr * gb) / det, (rr * gg - rg * rg) / det], f * 6);
		mu.set([r, g, b], f * 3);
		for (const o of OFF) {
			const u = nr[k + o];
			if (u < 0) continue;
			const j = 3 * (k + o), x = VORLAGE[j] - r, y = VORLAGE[j + 1] - g, z = VORLAGE[j + 2] - b, m = f * 6;
			diag[u] += 1 - (1 + inv[m] * x * x + inv[m + 3] * y * y + inv[m + 5] * z * z + 2 * (inv[m + 1] * x * y + inv[m + 2] * x * z + inv[m + 4] * y * z)) / 9;
		}
	});
	const voll = new Float64Array(N);
	const L = (p, aus) => {
		aus.fill(0);
		for (let f = 0; f < F; f++) {
			const k = fenster[f], r = mu[3 * f], g = mu[3 * f + 1], b = mu[3 * f + 2], m = 6 * f;
			let s = 0, cr = 0, cg = 0, cb = 0;
			for (let t = 0; t < 9; t++) {
				const i = k + OFF[t], v = p[i];
				if (v === 0) continue;
				s += v; cr += v * (VORLAGE[3 * i] - r); cg += v * (VORLAGE[3 * i + 1] - g); cb += v * (VORLAGE[3 * i + 2] - b);
			}
			s /= 9; cr /= 9; cg /= 9; cb /= 9;
			const ar = inv[m] * cr + inv[m + 1] * cg + inv[m + 2] * cb;
			const ag = inv[m + 1] * cr + inv[m + 3] * cg + inv[m + 4] * cb;
			const ab = inv[m + 2] * cr + inv[m + 4] * cg + inv[m + 5] * cb;
			for (let t = 0; t < 9; t++) {
				const i = k + OFF[t], u = nr[i];
				if (u >= 0) aus[u] += p[i] - s - ar * (VORLAGE[3 * i] - r) - ag * (VORLAGE[3 * i + 1] - g) - ab * (VORLAGE[3 * i + 2] - b);
			}
		}
	};
	const n = unb.length, x = new Float64Array(n), r = new Float64Array(n), z = new Float64Array(n), q = new Float64Array(n), p = new Float64Array(n);
	for (let i = 0; i < N; i++) voll[i] = tri[i] === 1 ? 1 : tri[i] === 2 ? maske[i] / 255 : 0;
	unb.forEach((i, u) => (x[u] = voll[i]));
	L(voll, r);
	for (let u = 0; u < n; u++) r[u] = -r[u];
	voll.fill(0);
	let rz = 0;
	for (let u = 0; u < n; u++) { z[u] = r[u] / diag[u]; p[u] = z[u]; rz += r[u] * z[u]; }
	const start = rz;
	let it = 0;
	for (; it < 3000 && rz > start * 1e-9; it++) {
		for (let u = 0; u < n; u++) voll[unb[u]] = p[u];
		L(voll, q);
		let pq = 0;
		for (let u = 0; u < n; u++) pq += p[u] * q[u];
		const a = rz / pq;
		let neu = 0;
		for (let u = 0; u < n; u++) { x[u] += a * p[u]; r[u] -= a * q[u]; z[u] = r[u] / diag[u]; neu += r[u] * z[u]; }
		const b = neu / rz;
		rz = neu;
		for (let u = 0; u < n; u++) p[u] = z[u] + b * p[u];
	}
	console.log(`${n} unsichere Pixel, ${it} Durchgänge, Rest ${(rz / start).toExponential(1)}`);
	const alpha = Float64Array.from(tri, (t) => (t === 1 ? 1 : 0));
	unb.forEach((i, u) => (alpha[i] = Math.min(1, Math.max(0, x[u]))));
	return alpha;
}

// Wand unter der Figur: bekannte Wandpixel über eine Bildpyramide nach innen füllen
function wandFuellen(bekannt) {
	let w = W, h = H, farbe = new Float64Array(N * 3), gew = new Float64Array(N);
	for (let i = 0; i < N; i++) if (bekannt(i)) { gew[i] = 1; for (let c = 0; c < 3; c++) farbe[3 * i + c] = I[3 * i + c]; }
	const stufen = [{ w, h, farbe, gew }];
	while (w > 2 && h > 2) {
		const s = stufen.at(-1), nw = Math.ceil(w / 2), nh = Math.ceil(h / 2), nf = new Float64Array(nw * nh * 3), ng = new Float64Array(nw * nh);
		for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
			const i = y * w + x, j = (y >> 1) * nw + (x >> 1), g = s.gew[i];
			ng[j] += g; for (let c = 0; c < 3; c++) nf[3 * j + c] += g * s.farbe[3 * i + c];
		}
		for (let j = 0; j < ng.length; j++) if (ng[j] > 0) { for (let c = 0; c < 3; c++) nf[3 * j + c] /= ng[j]; ng[j] = Math.min(1, ng[j]); }
		w = nw; h = nh; stufen.push({ w, h, farbe: nf, gew: ng });
	}
	for (let s = stufen.length - 2; s >= 0; s--) {
		const f = stufen[s], g = stufen[s + 1];
		for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) {
			const i = y * f.w + x;
			if (f.gew[i] >= 1) continue;
			const gx = Math.min(g.w - 1, Math.max(0, x / 2 - 0.25)), gy = Math.min(g.h - 1, Math.max(0, y / 2 - 0.25));
			const x0 = Math.floor(gx), y0 = Math.floor(gy), x1 = Math.min(g.w - 1, x0 + 1), y1 = Math.min(g.h - 1, y0 + 1), fx = gx - x0, fy = gy - y0;
			for (let c = 0; c < 3; c++) {
				const v = (1 - fy) * ((1 - fx) * g.farbe[3 * (y0 * g.w + x0) + c] + fx * g.farbe[3 * (y0 * g.w + x1) + c]) + fy * ((1 - fx) * g.farbe[3 * (y1 * g.w + x0) + c] + fx * g.farbe[3 * (y1 * g.w + x1) + c]);
				f.farbe[3 * i + c] = f.gew[i] * f.farbe[3 * i + c] + (1 - f.gew[i]) * v;
			}
		}
	}
	return stufen[0].farbe;
}

const roh = matting();
const wand = wandFuellen((i) => tri[i] === 0 || (tri[i] === 2 && roh[i] < 0.02));

// Hinter dem Haar läuft die Wand in senkrechten Streifen: Farbe je Spalte von oberhalb des Kopfes übernehmen
// (Mittel über Y_REF) und nur den langsamen Helligkeitsverlauf nach unten aus den Wandspalten neben dem Kopf
// (REF_L, REF_R) addieren. Am Rand der Zone weich zur Füllung überblenden.
const KOPF = { x0: 380, x1: 980, y0: 0, y1: 780 };
const Y_REF = [150, 230], REF_L = [340, 400], REF_R = [990, 1050];
{
	const mittel = (x0, x1, y0, y1) => {
		const m = [0, 0, 0]; let n = 0;
		for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = y * W + x; if (tri[i] !== 0) continue; n++; for (let c = 0; c < 3; c++) m[c] += I[3 * i + c]; }
		return m.map((v) => v / Math.max(1, n));
	};
	// Helligkeitsverlauf nach unten: Verhältnis zur Höhe Y_REF, gemessen in Wandspalten links und rechts direkt neben dem Kopf,
	// über die Kopfbreite linear überblendet (jeder Streifen hat sein eigenes Licht).
	const verlauf = (x0, x1) => {
		const r0 = mittel(x0, x1, Y_REF[0], Y_REF[1]);
		const v = Array.from({ length: KOPF.y1 + 1 }, (_, y) => { const m = mittel(x0, x1, Math.max(0, y - 6), y + 7); return [0, 1, 2].map((c) => m[c] / r0[c]); });
		return v.map((_, y) => { const a = [0, 0, 0]; let n = 0; for (let k = -20; k <= 20; k++) { const t = v[Math.min(KOPF.y1, Math.max(0, y + k))]; n++; for (let c = 0; c < 3; c++) a[c] += t[c]; } return a.map((q) => q / n); });
	};
	const gL = verlauf(REF_L[0], REF_L[1]), gR = verlauf(REF_R[0], REF_R[1]);
	const dg = (x, y) => { const t = (x - KOPF.x0) / (KOPF.x1 - KOPF.x0); return [0, 1, 2].map((c) => (1 - t) * gL[y][c] + t * gR[y][c]); };
	const top = new Float64Array((KOPF.x1 - KOPF.x0) * 3);
	for (let x = KOPF.x0; x < KOPF.x1; x++) {
		const m = [0, 0, 0]; let n = 0;
		for (let y = Y_REF[0]; y < Y_REF[1]; y++) for (let xx = x - 2; xx <= x + 2; xx++) { const i = y * W + xx; if (tri[i] !== 0) continue; n++; for (let c = 0; c < 3; c++) m[c] += I[3 * i + c]; }
		for (let c = 0; c < 3; c++) top[3 * (x - KOPF.x0) + c] = m[c] / Math.max(1, n);
	}
	let q = 0, z = 0;
	for (let y = 0; y < KOPF.y1; y++) for (let x = KOPF.x0; x < KOPF.x1; x++) {
		const g = dg(x, y), i = y * W + x, rand = Math.min(1, (x - KOPF.x0) / 25, (KOPF.x1 - 1 - x) / 25, (KOPF.y1 - y) / 40);
		for (let c = 0; c < 3; c++) {
			const v = top[3 * (x - KOPF.x0) + c] * g[c];
			if (tri[i] === 0) { q += (v - I[3 * i + c]) ** 2; z++; }
			wand[3 * i + c] = rand * v + (1 - rand) * wand[3 * i + c];
		}
	}
	console.log(`Wandspalten hinter Kopf: mittlere Abweichung ${Math.sqrt(q / z).toFixed(4)} (linear, 0..1)`);
}

// Grauschleier ausserhalb des Haars (schwache Alphawerte aus JPEG-Blöcken) auf 0 ziehen.
// Einzelne Haare bleiben trotzdem: sie stecken im Unterschied Foto − Wand, der immer übernommen wird.
const SCHLEIER = 0.18;
const alpha = roh.map((a, i) => {
	if (tri[i] !== 2 || i >= 780 * W) return a;
	const s = SCHLEIER * Math.min(1, Math.max(0, (dAussen[i] - 1) / 5));
	const a1 = Math.max(0, (a - s) / (1 - s));
	// Weit ausserhalb der Maske sind mittlere Alphawerte meist Wirbel aus Flughaar vor grauer Wand, kein Haar:
	// dort die Werte spreizen (Schwelle 0.3–0.8), sonst entsteht ein grauer Fleck statt Haar.
	const k = dAussen[i] > 0.5 ? Math.min(1, Math.max(0.7, (dAussen[i] - 4) / 16)) : 0.7, t = Math.min(1, Math.max(0, (a1 - 0.3) / 0.5));
	return (1 - k) * a1 + k * t * t * (3 - 2 * t);
});

// Schmale Wandlücke zwischen linkem Arm und Körper (ca. 8 × 75 px): Vision und Matting erfassen sie nicht,
// Umriss von Hand (Koordinaten im Foto), wird flach hellblau.
const LUECKE = '349.5,1802 348,1818 346,1834 343,1852 339,1866 335.5,1879 331.5,1875 332.5,1860 335.5,1848 338,1832 340,1820 343,1810';
const luecke = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="100%" height="100%"/><polygon points="${LUECKE}" fill="#fff" stroke="#fff" stroke-width="1" stroke-linejoin="round"/></svg>`))
	.blur(0.5).extractChannel(0).raw().toBuffer();

// Zusammenrechnen
const aus = Buffer.alloc(N * 3);
for (let i = 0; i < N; i++) {
	const a = alpha[i];
	// Anteil des Fotos: am Haar bis zum Rand der Zone weich auslaufend, sonst nur wo a > 0
	const y = (i / W) | 0, x = i % W;
	const t = Math.min(1, Math.max(0, (a - 0.02) / 0.08));
	const haar = tri[i] === 2 && y < 600 ? Math.min(1, (zone(x, y)[0] - dAussen[i]) / 12, (600 - y) / 30) : 0;
	const da = Math.max(t * t * (3 - 2 * t), haar, 0);
	for (let c = 0; c < 3; c++) {
		const v = I[3 * i + c] - (1 - a) * wand[3 * i + c] + (1 - a) * ZIELFARBE[c];
		aus[3 * i + c] = a >= 1 ? rgb[3 * i + c] : Math.round(srgb(da * v + (1 - da) * ZIELFARBE[c]));
	}
}
for (let i = 0; i < N; i++) if (luecke[i]) { const g = luecke[i] / 255; for (let c = 0; c < 3; c++) aus[3 * i + c] = Math.round((1 - g) * aus[3 * i + c] + g * BLAU[c]); }

// Aufräumen: (1) kaum sichtbarer Schleier um das Haar → reines Hellblau, einzelne Haare (grössere Abweichung) bleiben.
// (2) Rest der grauen Wand neben dem rechten Ärmel, wo er den Bildrand berührt → Hellblau (das Hemd ist rot, die Wand blaugrau).
for (let i = 0; i < N; i++) {
	const x = i % W, y = (i / W) | 0, p = 3 * i;
	let k = 0;
	if (y < 780) {
		const ab = Math.max(...BLAU.map((v, c) => Math.abs(aus[p + c] - v)));
		k = Math.min(1, Math.max(0, (20 - ab) / 10));
	} else if (x >= W - 14 && y > 1560 && y < 1800) k = Math.min(1, Math.max(0, (aus[p + 2] - aus[p] - 12) / 6));
	if (k > 0) for (let c = 0; c < 3; c++) aus[p + c] = Math.round((1 - k) * aus[p + c] + k * BLAU[c]);
}
if (alphaPfad) await sharp(Buffer.from(alpha.map((a) => a * 255)), { raw: { width: W, height: H, channels: 1 } }).png().toFile(alphaPfad);

await sharp(aus, { raw: { width: W, height: H, channels: 3 } }).png({ compressionLevel: 9 }).toFile(ZIEL);
console.log(`${ZIEL}: ${W}×${H}`);

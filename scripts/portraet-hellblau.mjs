// Startseiten-Porträt: Daniel freistellen und deckend auf Hellblau #A9D6F5 setzen.
// Aufruf (macOS, alles lokal):
//   swift scripts/portraet-maske.swift src/assets/ueber-mich/daniel-graf.jpg /tmp/maske.png
//   node scripts/portraet-hellblau.mjs /tmp/maske.png [alpha-pruefbild.png]
// Ergebnis: src/assets/ueber-mich/daniel-graf-hellblau.png (4:5, deckend, gerade; daraus entsteht die Sharing-Karte)
//         + src/assets/ueber-mich/daniel-graf-hellblau-schraeg.png (4:5, deckend, 7° im Uhrzeigersinn gedreht,
//           Schulter schliesst rechts an den Bildrand an; Porträt der Startseite)
//
// Ablauf: Vision-Maske → unsichere Randzone (breit am Haar, schmal am Körper) → Alphawerte
// nach Levin u. a. («closed-form matting») → alte Wand unter dem Rand schätzen →
// Pixel = Foto − (1−a)·Wand + (1−a)·Hellblau, gerechnet in linearem Licht.
// Wo a = 1 ist, bleibt das Foto unverändert (keine Retusche).
import sharp from 'sharp';

const QUELLE = 'src/assets/ueber-mich/daniel-graf.jpg';
const ZIEL = 'src/assets/ueber-mich/daniel-graf-hellblau.png';
const ZIEL_SCHRAEG = 'src/assets/ueber-mich/daniel-graf-hellblau-schraeg.png';
// Schräge Fassung: Winkel (Uhrzeigersinn), Breite des Ausschnitts in Foto-px, Luft über dem Haar, Anschnitt rechts (Foto-px)
const SCHRAEG = { g: 7, w: 1416, luft: 118, cut: 16 };
const BLAU = [0xa9, 0xd6, 0xf5];
// Ausschnitt im Foto (4:5): Luft über dem Haar, beide Arme ganz, unten durch das T-Shirt geschnitten
const AUS = { left: -9, top: 78, width: 1416, height: 1770 };
const EPS = 1e-6;

const [maskePfad, alphaPfad] = process.argv.slice(2);
const { data: rgb, info } = await sharp(QUELLE).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const W = info.width, H = info.height, N = W * H;
const maske = await sharp(maskePfad).extractChannel(0).raw().toBuffer();
if (maske.length !== N) throw new Error('Maske und Foto sind nicht gleich gross');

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
	if (x < 640 && y > 520) return [4, 4]; // Brille und Wange links: Gestell hat fast die Wandfarbe
	if (y < 530) return [x > 860 ? 40 : 72, x > 860 && y > 330 ? 9 : 18]; // Haar (rechts innen schmal: graue Strähnen sind keine Lücken)
	if (y < 700) return [26, 9]; // Haar hinter dem Ohr
	if (x < 330 && y > 1330 && y < 1530) return [2, 2]; // Fingernägel: fast so hell wie die Türe dahinter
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
	for (let y = 2 * R; y < 530; y++) for (let x = R; x < W - R; x++) {
		const i = y * W + x;
		if (x < 640 && y > 520) continue;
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

// Hinter dem Haar ist die Wand eine ruhige graue Fläche: dort statt der Füllung eine glatte Fläche
// (Polynom 3. Grades, kleinste Quadrate) verwenden, damit JPEG-Blöcke und feine Haare sie nicht verfärben.
const GRAU = { x0: 415, x1: 1070, y0: 60, y1: 700 };
{
	const basis = (x, y) => {
		const u = (x - 740) / 330, v = (y - 380) / 320;
		return [1, u, v, u * u, u * v, v * v, u * u * u, u * u * v, u * v * v, v * v * v];
	};
	const n = 10, A = Array.from({ length: n }, () => new Float64Array(n + 3));
	for (let y = GRAU.y0; y < GRAU.y1; y += 2) for (let x = GRAU.x0; x < GRAU.x1; x += 2) {
		const i = y * W + x;
		if (tri[i] !== 0) continue;
		const b = basis(x, y);
		for (let r = 0; r < n; r++) {
			for (let c = 0; c < n; c++) A[r][c] += b[r] * b[c];
			for (let c = 0; c < 3; c++) A[r][n + c] += b[r] * I[3 * i + c];
		}
	}
	for (let k = 0; k < n; k++) { // Gauss-Jordan
		let m = k;
		for (let r = k + 1; r < n; r++) if (Math.abs(A[r][k]) > Math.abs(A[m][k])) m = r;
		[A[k], A[m]] = [A[m], A[k]];
		for (let r = 0; r < n; r++) if (r !== k) {
			const f = A[r][k] / A[k][k];
			for (let c = k; c < n + 3; c++) A[r][c] -= f * A[k][c];
		}
	}
	let q = 0, z = 0;
	for (let y = GRAU.y0; y < GRAU.y1; y++) for (let x = GRAU.x0; x < GRAU.x1; x++) {
		const i = y * W + x, b = basis(x, y);
		const rand = Math.min(1, Math.min(x - GRAU.x0, GRAU.x1 - 1 - x, y - GRAU.y0, GRAU.y1 - 1 - y) / 20); // weicher Übergang zur Füllung
		for (let c = 0; c < 3; c++) {
			let v = 0;
			for (let k = 0; k < n; k++) v += (b[k] * A[k][n + c]) / A[k][k];
			if (tri[i] === 0) { q += (v - I[3 * i + c]) ** 2; z++; }
			wand[3 * i + c] = rand * v + (1 - rand) * wand[3 * i + c];
		}
	}
	console.log(`Wandfläche: mittlere Abweichung ${Math.sqrt(q / z).toFixed(4)} (linear, 0..1)`);
}

// Grauschleier ausserhalb des Haars (schwache Alphawerte aus JPEG-Blöcken) auf 0 ziehen.
// Einzelne Haare bleiben trotzdem: sie stecken im Unterschied Foto − Wand, der immer übernommen wird.
const SCHLEIER = 0.18;
const alpha = roh.map((a, i) => {
	if (tri[i] !== 2 || i >= 720 * W) return a;
	const s = SCHLEIER * Math.min(1, Math.max(0, (dAussen[i] - 1) / 5));
	return Math.max(0, (a - s) / (1 - s));
});

// Zwei Fingerkuppen sind fast so hell wie die Türe dahinter: Umriss von Hand (Koordinaten im Foto)
const FINGER = ['223,1350 215.7,1352 209.5,1356.4 206.8,1362 207.4,1368.6 209.5,1374.3 234,1366 231,1351', '203,1393.8 194.3,1395 187,1399.3 182.3,1405.7 181.5,1411.4 183.6,1417 187,1422.9 210,1415.7 211,1398.6'];
const finger = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="100%" height="100%"/>${FINGER.map((f) => `<polygon points="${f}" fill="#fff" stroke="#fff" stroke-width=".8" stroke-linejoin="round"/>`).join('')}</svg>`))
	.blur(0.5).extractChannel(0).raw().toBuffer();
for (let i = 0; i < N; i++) if (finger[i]) alpha[i] = Math.max(alpha[i], finger[i] / 255);

// Wand, die durch das linke Brillenglas zu sehen ist (von Hand umfahren, Koordinaten im Foto).
// Wird hellblau, leicht abgetönt wie durch Glas; Helligkeitsunterschiede bleiben schwach sichtbar.
const GLAS = '531.5,566.5 551,565.5 551.5,572 550,585 548,600 546.5,612 541,605.5 536,596 532.5,585 531,575';
const glas = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="100%" height="100%"/><polygon points="${GLAS}" fill="#fff"/></svg>`))
	.blur(0.7).extractChannel(0).raw().toBuffer();

// Zusammenrechnen
const aus = Buffer.alloc(N * 3);
for (let i = 0; i < N; i++) {
	const a = alpha[i];
	// Anteil des Fotos: am Haar bis zum Rand der Zone weich auslaufend, sonst nur wo a > 0
	const y = (i / W) | 0, x = i % W;
	const t = Math.min(1, Math.max(0, (a - 0.02) / 0.08));
	const haar = tri[i] === 2 && y < 530 ? Math.min(1, (x - 432) / 25, (zone(x, y)[0] - dAussen[i]) / 12, ((x < 640 ? 520 : 530) - y) / 30) : 0;
	const da = Math.max(t * t * (3 - 2 * t), haar, 0);
	for (let c = 0; c < 3; c++) {
		const v = I[3 * i + c] - (1 - a) * wand[3 * i + c] + (1 - a) * ZIELFARBE[c];
		aus[3 * i + c] = a >= 1 ? rgb[3 * i + c] : Math.round(srgb(da * v + (1 - da) * ZIELFARBE[c]));
	}
	if (glas[i]) {
		const g = glas[i] / 255, hell = (I[3 * i] + I[3 * i + 1] + I[3 * i + 2]) / 3;
		const ton = 0.93 * Math.min(1.04, (hell / 0.55) ** 0.3);
		for (let c = 0; c < 3; c++) aus[3 * i + c] = Math.round(srgb((1 - g) * I[3 * i + c] + g * ton * ZIELFARBE[c]));
	}
}
if (alphaPfad) await sharp(Buffer.from(alpha.map((a) => a * 255)), { raw: { width: W, height: H, channels: 1 } }).png().toFile(alphaPfad);

const rechts = AUS.left + AUS.width - W;
const gross = await sharp(aus, { raw: { width: W, height: H, channels: 3 } })
	.extend({ left: -AUS.left, right: Math.max(0, rechts), background: { r: BLAU[0], g: BLAU[1], b: BLAU[2] } }).png().toBuffer();
await sharp(gross).extract({ left: 0, top: AUS.top, width: AUS.width, height: AUS.height }).png({ compressionLevel: 9 }).toFile(ZIEL);
console.log(`${ZIEL}: ${AUS.width}×${AUS.height}`);

// Schräge Fassung: das ganze Bild (Foto-Format) samt Alphakanal um SCHRAEG.g drehen, dann so ausschneiden,
// dass die rechte Schulter 'cut' px über den Rand hinausreicht (kein Spalt). Doppelte Auflösung beim Drehen.
{
	const v = SCHRAEG, F = 2, BG = { r: BLAU[0], g: BLAU[1], b: BLAU[2] };
	const al = Buffer.from(alpha.map((a) => a * 255)); // wie die Alpha-Prüfdatei: auf 8 Bit gekürzt
	const gross = await sharp(aus, { raw: { width: W, height: H, channels: 3 } }).resize(W * F, H * F, { kernel: 'lanczos3' }).png({ compressionLevel: 1 }).toBuffer();
	const t = (v.g * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t);
	let mx = -1e9, T = 1e9;
	for (let y = 0; y < H; y++) {
		let l = -1, r = -1;
		for (let x = 0; x < W; x++) if (al[y * W + x] > 127) { if (l < 0) l = x; r = x + 1; }
		if (l < 0) continue;
		mx = Math.max(mx, c * r - s * y);
		T = Math.min(T, s * l + c * y, s * r + c * y);
	}
	const hoehe = v.w * 1.25, x0 = mx - v.cut - v.w, y0 = T - v.luft; // Ausschnitt im gedrehten Koordinatensystem
	const bw = Math.round(v.w * F), bh = Math.round(hoehe * F);
	const { data, info } = await sharp(gross).affine([[c, -s], [s, c]], { background: BG, interpolator: 'bicubic' }).png({ compressionLevel: 1 }).toBuffer({ resolveWithObject: true });
	const left = Math.round(x0 * F + s * H * F), top = Math.round(y0 * F);
	const e = { left: Math.max(0, -left), top: Math.max(0, -top), right: Math.max(0, left + bw - info.width), bottom: Math.max(0, top + bh - info.height) };
	const ex = await sharp(data).extend({ ...e, background: BG }).png({ compressionLevel: 1 }).toBuffer();
	await sharp(ex).extract({ left: left + e.left, top: top + e.top, width: bw, height: bh }).removeAlpha()
		.resize(AUS.width, AUS.height, { kernel: 'lanczos3' }).png({ compressionLevel: 9 }).toFile(ZIEL_SCHRAEG);
	console.log(`${ZIEL_SCHRAEG}: ${AUS.width}×${AUS.height}, ${v.g}°`);
}

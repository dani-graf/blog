// Erzeugt die Sharing-Bilder (og:image), reproduzierbar und nur mit lokalen Werkzeugen:
//   1. src/assets/og-standard.jpg            Standardkarte (Design A6, Iris-Spec 02.11.2026)
//   2. src/assets/ueber-mich/daniel-graf-hemd-quer.jpg   Querausschnitt für /about/ (aus daniel-graf-hemd-gebuegelt.png)
//
// Aufruf (macOS): node scripts/og-standard.mjs
// Braucht: Google Chrome (Pfad per CHROME überschreibbar), sharp (Projekt-Abhängigkeit),
// für 2. die Gesichtserkennung scripts/gesichter.swift (Apple Vision).
// Schrift: Archivo (SIL OFL 1.1, Fontsource), variabel; Chrome setzt die Gewichte 500/700/800
// als Instanzen der variablen Datei scripts/og/archivo-latin-variabel.woff2. Kein Fallback:
// lädt die Schrift nicht, bricht das Skript ab.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import sharp from 'sharp';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const tmp = mkdtempSync(join(tmpdir(), 'og-'));

function chrome(args) {
	return execFileSync(
		CHROME,
		[
			'--headless=new',
			`--user-data-dir=${join(tmp, 'profil')}`,
			'--disable-cookie-encryption', // sonst fragt headless_shell nach dem Schlüsselbund
			'--disable-gpu',
			'--hide-scrollbars',
			'--allow-file-access-from-files',
			'--force-device-scale-factor=1',
			'--force-color-profile=srgb',
			'--window-size=1200,630',
			'--virtual-time-budget=8000',
			...args,
		],
		{ encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 32 * 1024 * 1024 },
	);
}

try {
	// 1. Standardkarte
	// Porträt vor Hellblau, 7° geneigt wie auf der Startseite, aber NICHT am Rand angelehnt: Apps mit quadratischer
	// Vorschau zeigen nur x 285–915, dort müssen beide Brillengläser drin sein. Gedreht wird darum die gerade Fassung
	// (Ärmel ganz). S = Kartenpixel je Bildpixel, links/oben = Ausschnitt im gedrehten Bild.
	const PORTRAET = { quelle: 'src/assets/ueber-mich/daniel-graf-hellblau.png', grad: 7, S: 0.65, links: 474, oben: 159 };
	const portraet = join(tmp, 'portraet.png');
	const gedreht = await sharp(join(ROOT, PORTRAET.quelle)).rotate(PORTRAET.grad, { background: '#a9d6f5' }).png().toBuffer();
	await sharp(gedreht)
		.extract({ left: PORTRAET.links, top: PORTRAET.oben, width: Math.round(600 / PORTRAET.S), height: Math.round(630 / PORTRAET.S) })
		.resize(600, 630)
		.png()
		.toFile(portraet);
	const html = readFileSync(join(ROOT, 'scripts/og/karte.html'), 'utf8')
		.replaceAll('{{FONT}}', pathToFileURL(join(ROOT, 'scripts/og/archivo-latin-variabel.woff2')).href)
		.replaceAll('{{BILD}}', pathToFileURL(portraet).href);
	const seite = join(tmp, 'karte.html');
	writeFileSync(seite, html);

	const dom = chrome(['--dump-dom', pathToFileURL(seite).href]);
	const roh = dom.match(/<pre id="mess"[^>]*>([^<]*)<\/pre>/)?.[1] ?? '';
	const mess = roh ? JSON.parse(roh.replace(/&quot;/g, '"')) : {};
	if (!roh) console.error('Keine Messung im DOM gefunden. DOM-Anfang:', dom.slice(0, 300));
	if (!mess.schriftGeladen) throw new Error('Schrift Archivo nicht geladen – Abbruch (kein Fallback).');
	if (!mess.bildGeladen) throw new Error('Porträt nicht geladen – Abbruch.');
	console.log('Messung:', mess);

	const png = join(tmp, 'karte.png');
	chrome([`--screenshot=${png}`, pathToFileURL(seite).href]);
	const ziel = join(ROOT, 'src/assets/og-standard.jpg');
	await sharp(png).resize(1200, 630).flatten({ background: '#fafaf7' }).jpeg({ quality: 85, mozjpeg: true }).toFile(ziel);
	const kb = Math.round(statSync(ziel).size / 1024);
	if (kb >= 300) throw new Error(`og-standard.jpg ist ${kb} KB (Ziel < 300 KB).`);
	console.log(`og-standard.jpg: 1200×630, ${kb} KB`);

	// 2. Querausschnitt für /about/: volle Breite, Höhe 1200:630, Kopf (Gesicht + Haare) mittig
	const quelle = join(ROOT, 'src/assets/ueber-mich/daniel-graf-hemd.jpg');
	// Gesichtserkennung am Foto, Ausschnitt aus der freigestellten Fassung vor Hellblau (gleiche Pixelgrösse, siehe scripts/portraet-hemd-hellblau.mjs)
	const hellblau = join(ROOT, 'src/assets/ueber-mich/daniel-graf-hemd-gebuegelt.png');
	const { width: w, height: h } = await sharp(quelle).metadata();
	const info = JSON.parse(execFileSync('swift', [join(ROOT, 'scripts/gesichter.swift'), quelle], { encoding: 'utf8' }).trim());
	const hoehe = Math.round((w * 630) / 1200);
	let oben = Math.round((h - hoehe) * 0.3);
	if (info.gesichter?.length) {
		const [, fy, , fh] = info.gesichter[0];
		const kopfOben = (fy - 0.5 * fh) * h;
		const kopfUnten = (fy + fh * 1.1) * h;
		oben = Math.round((kopfOben + kopfUnten) / 2 - hoehe / 2);
	}
	// Luft über dem Haar: oberste Zeile mit deutlich vom Hellblau abweichenden Pixeln (≥ 3 Pixel) suchen, davon LUFT px (Karte) Abstand
	{
		const { data, info } = await sharp(hellblau).removeAlpha().raw().toBuffer({ resolveWithObject: true });
		let haar = 0;
		for (let y = 0; y < info.height && !haar; y++) {
			let n = 0;
			for (let x = 0; x < info.width; x++) {
				const i = (y * info.width + x) * 3;
				if (Math.abs(data[i] - 0xa9) + Math.abs(data[i + 1] - 0xd6) + Math.abs(data[i + 2] - 0xf5) > 90) n++;
			}
			if (n >= 3) haar = y;
		}
		const LUFT = 60, skala = w / 1200;
		oben = Math.round(haar - LUFT * skala);
		console.log(`Haaransatz oben bei y ${haar}, Luft ${LUFT} px (Karte)`);
	}
	oben = Math.max(0, Math.min(h - hoehe, oben));
	const quer = join(ROOT, 'src/assets/ueber-mich/daniel-graf-hemd-quer.jpg');
	await sharp(hellblau).extract({ left: 0, top: oben, width: w, height: hoehe }).resize(1200, 630).jpeg({ quality: 85, mozjpeg: true }).toFile(quer);
	console.log(`daniel-graf-hemd-quer.jpg: Ausschnitt y ${oben}–${oben + hoehe} von ${h}, ${Math.round(statSync(quer).size / 1024)} KB`);
} finally {
	rmSync(tmp, { recursive: true, force: true });
}

// Suchindex für «Themen und Beiträge durchsuchen»: wird beim Build erzeugt und erst bei Bedarf geladen.
// Felder (kurz gehalten): i = Adresse, t = Titel, d = Datum (ISO, nur Tag), g = Themen-Slugs,
// b = Beschreibung, x = gekürzter Klartext, v = kleines Vorschaubild (3:2), f = Bildfokus, k = Kachelfarbe ohne Bild.
import { getImage } from 'astro:assets';
import { deckBreite, getPosts, kachelVariante, type Post, themaSlug, vorschauBild } from '../../lib/posts';

const MAX_TEXT = 6000;

/** Markdown/MDX grob zu Klartext: Importe, Komponenten, Links, Bilder, Auszeichnungen raus. */
function klartext(src: string): string {
	return src
		.replace(/^(import|export)\s.+$/gm, ' ')
		.replace(/```[\s\S]*?```/g, ' ')
		.replace(/<!--[\s\S]*?-->/g, ' ')
		.replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
		.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
		.replace(/<[A-Z][^>]*\/>/g, ' ') // MDX-Bausteine wie <Bild ... />
		.replace(/<[^>]+>/g, ' ')
		.replace(/https?:\/\/\S+/g, ' ')
		.replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+[.)])\s+/gm, '')
		.replace(/[*_`~\\]/g, '')
		.replace(/\s+/g, ' ')
		.trim();
}

/** Kleines Bild für die Trefferliste (96×64, doppelte Auflösung); Zuschnitt per CSS mit dem Fokus des Beitrags. */
async function miniatur(p: Post) {
	const bild = vorschauBild(p);
	if (!bild) return { k: kachelVariante(p.id) };
	const { src } = await getImage({ src: bild.src, width: deckBreite(bild.src, 192, 128), format: 'webp' });
	return { v: src, f: bild.fokus ?? '50% 0%' };
}

export async function GET() {
	const posts = await getPosts();
	const index = await Promise.all(posts.map(async (p) => ({
		i: p.id,
		t: p.data.title,
		d: p.data.pubDate.toISOString().slice(0, 10),
		g: p.data.tags.map(themaSlug),
		b: p.data.description,
		x: klartext(p.body ?? '').slice(0, MAX_TEXT),
		...(await miniatur(p)),
	})));
	return new Response(JSON.stringify(index), {
		headers: { 'Content-Type': 'application/json; charset=utf-8' },
	});
}

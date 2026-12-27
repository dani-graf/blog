// Gemeinsame Hilfen für Beitragslisten und Themenseiten.
// Entwürfe (draft: true) werden hier immer herausgefiltert.
import { type CollectionEntry, getCollection } from 'astro:content';

export type Post = CollectionEntry<'blog'>;

/** Alle veröffentlichten Beiträge, neueste zuerst. */
export async function getPosts(): Promise<Post[]> {
	const posts = await getCollection('blog', ({ data }) => !data.draft);
	return posts.sort((a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf());
}

/** Adresse eines Themas: «Digitale Demokratie» -> «digitale-demokratie». */
export function themaSlug(name: string): string {
	return name
		.trim()
		.toLowerCase()
		.replace(/ä/g, 'ae')
		.replace(/ö/g, 'oe')
		.replace(/ü/g, 'ue')
		.replace(/ß/g, 'ss')
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '');
}

export interface Thema {
	slug: string;
	name: string;
	posts: Post[];
}

/** Themen aus den Schlagwörtern der veröffentlichten Beiträge, häufigste zuerst. */
export async function getThemen(): Promise<Thema[]> {
	const map = new Map<string, Thema>();
	for (const post of await getPosts()) {
		for (const name of post.data.tags) {
			const slug = themaSlug(name);
			if (!slug) continue;
			const thema = map.get(slug) ?? { slug, name, posts: [] };
			thema.posts.push(post);
			map.set(slug, thema);
		}
	}
	return [...map.values()].sort(
		(a, b) => b.posts.length - a.posts.length || a.name.localeCompare(b.name, 'de'),
	);
}

/** Vorschaubild eines Beitrags: erst `vorschau`, dann `heroImage`; sonst nichts (-> Platzhalter-Kachel). */
export function vorschauBild(post: Post): { src: ImageMetadata; alt: string; fokus?: string } | undefined {
	const src = post.data.vorschau ?? post.data.heroImage;
	return src ? { src, alt: post.data.vorschauAlt ?? '', fokus: post.data.vorschauFokus } : undefined;
}

/**
 * Breite, in der ein Vorschaubild unbeschnitten erzeugt werden muss, damit es eine Kachel
 * von `w`×`h` per CSS (object-fit: cover) füllt. Der Ausschnitt kommt dann aus `fokus`.
 */
export function deckBreite(src: ImageMetadata, w: number, h: number): number {
	return Math.min(src.width, Math.ceil(Math.max(w, (h * src.width) / src.height)));
}

/** Stabile Kachelvariante 0-3 je Beitrag (gleiche Adresse, gleiche Farbe). */
export function kachelVariante(id: string): number {
	let h = 0;
	for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
	return h % 4;
}

/** Anriss auf ca. `max` Zeichen kürzen (an der Wortgrenze, mit «…»). */
export function kurz(text: string, max = 140): string {
	const t = text.replace(/\s+/g, ' ').trim();
	if (t.length <= max) return t;
	const schnitt = t.slice(0, max);
	const wort = schnitt.lastIndexOf(' ');
	return `${schnitt.slice(0, wort > max * 0.6 ? wort : max).replace(/[\s,;:.–-]+$/, '')}…`;
}

/**
 * «Mehr zum Thema»: bis zu drei Beiträge (die neusten), nie der aktuelle.
 * Reihenfolge: zuerst Beiträge mit dem Hauptthema (tags[0]), dann mit weiteren
 * gemeinsamen Themen, dann die neusten Beiträge allgemein. `alle` ist neueste-zuerst.
 */
export function verwandtePosts(aktuell: Post, alle: Post[], anzahl = 3): { posts: Post[]; haupt?: string } {
	const tags = aktuell.data.tags;
	const haupt = tags[0];
	const andere = alle.filter((p) => p.id !== aktuell.id);
	const gewaehlt: Post[] = [];
	const nimm = (liste: Post[]) => {
		for (const p of liste) {
			if (gewaehlt.length >= anzahl) break;
			if (!gewaehlt.includes(p)) gewaehlt.push(p);
		}
	};
	if (haupt) nimm(andere.filter((p) => p.data.tags.includes(haupt)));
	const hauptAnzahl = gewaehlt.length;
	nimm(andere.filter((p) => p.data.tags.some((t) => tags.includes(t))));
	nimm(andere);
	return { posts: gewaehlt, haupt: haupt && hauptAnzahl > 0 ? haupt : undefined };
}

/**
 * Rechte Spalte am Desktop: «gleich» = Beiträge mit dem Hauptthema, «weitere» = nach Zahl
 * gemeinsamer Themen (dann neuste). Kein Beitrag steht doppelt. `alle` ist neueste-zuerst.
 * Je bis zu 9: die ersten sind sichtbar, der Rest hinter «Mehr».
 */
export function seitenspalte(aktuell: Post, alle: Post[]): { gleich: Post[]; weitere: Post[] } {
	const tags = aktuell.data.tags;
	const andere = alle.filter((p) => p.id !== aktuell.id);
	const gleich = tags[0] ? andere.filter((p) => p.data.tags.includes(tags[0])).slice(0, 9) : [];
	const gemeinsam = (p: Post) => p.data.tags.filter((t) => tags.includes(t)).length;
	const weitere = andere
		.filter((p) => !gleich.includes(p))
		.sort((a, b) => gemeinsam(b) - gemeinsam(a))
		.slice(0, 9);
	return { gleich, weitere };
}

/**
 * Was passt neben den Text? Kurze Beiträge bekommen weniger Kästen.
 * Gezählt werden Wörter, eingebettete Bausteine und Bilder zählen wie 150 Wörter (LinkedIn, Instagram 300);
 * ein Clip oder Bild ganz am Anfang steht im Kopf und zählt nicht.
 */
export function spaltenUmfang(body: string): { kaesten: 1 | 2 | 3; sichtbar: 2 | 3 } {
	const text = body.replace(/\{\/\*[\s\S]*?\*\/\}/g, ' ').replace(/^import .*$/gm, ' ').trim();
	const ohneKopf = text.replace(/^(<(Video|Bild)\b[^>]*\/>|!\[[^\]]*\]\([^)]*\))/, '');
	const bausteine = (ohneKopf.match(/<(Video|LinkedIn|YouTube|Instagram|Bild|Box)\b|!\[/g) ?? []).length;
	// LinkedIn- und Instagram-Kästen sind etwa doppelt so hoch wie die übrigen.
	const hoch = (ohneKopf.match(/<(LinkedIn|Instagram)\b/g) ?? []).length;
	const laenge = ohneKopf.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length + 150 * (bausteine + hoch);
	if (laenge < 250) return { kaesten: 1, sichtbar: 2 };
	if (laenge < 450) return { kaesten: 2, sichtbar: 2 };
	return { kaesten: 3, sichtbar: 3 };
}

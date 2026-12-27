// Beginnt ein Beitrag mit einem Bild, wandert es in den farbigen Kopf (samt Legende und Quelle).
// Liefert [kopfbild, restlicherText]; kopfbild ist leer, wenn der Text nicht mit einem Bild beginnt.

const START = /^(?:\s|<!--[\s\S]*?-->|<style\b[\s\S]*?<\/style>)*/;
const FIGUR = /^<figure class="bild"[^>]*>[\s\S]*?<\/figure>/;
const VIDEO = /^<figure class="video"[^>]*>[\s\S]*?<\/figure>/;
const MARKDOWN_BILD = /^<p[^>]*>\s*(<img\b[^>]*>)\s*<\/p>/;

/** `stamm` = Dateiname des Vorschaubilds ohne Endung: steht es kurz nach dem Anfang, wandert es ebenfalls nach oben. */
export function teileKopfbild(html, stamm) {
	const vorne = html.match(START)[0];
	const rest = html.slice(vorne.length);
	// Beginnt der Text mit einem Clip, ist der Clip das Visual.
	const clip = rest.match(VIDEO);
	if (clip) return [clip[0], vorne + rest.slice(clip[0].length)];
	const figur = rest.match(FIGUR);
	const md = figur ? null : rest.match(MARKDOWN_BILD);
	const treffer = figur ?? md;
	if (!treffer) {
		for (const m of html.matchAll(/<figure class="bild"[^>]*>[\s\S]*?<\/figure>/g)) {
			if (m.index > 1500) break;
			if (stamm && m[0].includes(`/${stamm}.`)) {
				return [m[0].replace('loading="lazy"', 'loading="eager"'), html.slice(0, m.index) + html.slice(m.index + m[0].length)];
			}
		}
		return ['', html];
	}
	const bild = (figur ? figur[0] : md[1]).replace('loading="lazy"', 'loading="eager"');
	return [bild, vorne + rest.slice(treffer[0].length)];
}

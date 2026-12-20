// Suchindex der Medienberichte für /themen/: gleiche Auswahl wie /medien/ (geprüft), erst bei Bedarf geladen.
// Felder: d = Datum (ISO), z = Datum lang, m = Medium, t = Titel, f = Format (Anzeige), a = Art, l = Link, o = Logo, g = Themen (Slugs).
import { MEDIEN_UNGEPRUEFTE_ZEIGEN } from '../../consts';
import alle from '../../data/medien.json';
import { logoFuer } from '../../lib/medienlogo';
import { themaSlug } from '../../lib/posts';
import { FORMAT, medienDatum } from '../../lib/startseite';

export async function GET() {
	const vorschau = import.meta.env.DEV || process.env.MEDIEN_VORSCHAU === '1';
	const index = alle
		.filter((e) => e.geprueft || vorschau || MEDIEN_UNGEPRUEFTE_ZEIGEN)
		.sort((a, b) => (b.datum ?? '').localeCompare(a.datum ?? ''))
		.map((e) => ({
			d: e.datum ?? '',
			z: medienDatum(e as never),
			m: e.medium,
			t: e.titel,
			f: FORMAT[e.format] ?? e.format,
			a: e.art ?? '',
			l: e.link ?? '',
			o: logoFuer(e.medium) ?? '',
			g: e.themen.map(themaSlug),
		}));
	return new Response(JSON.stringify(index), {
		headers: { 'Content-Type': 'application/json; charset=utf-8' },
	});
}

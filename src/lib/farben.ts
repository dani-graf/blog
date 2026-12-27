// Farben der Blogbeiträge (Übersicht und Beitragskopf). Jedes Paar hält WCAG AA (mind. 4.5:1).
// Beiträge zu einem grossen Projekt (Frontmatter «projekt») tragen dessen Farbe,
// alle anderen eine Farbe nach dem ersten Thema.
import type { Post } from './posts';

export interface Farbe {
	/** Fläche (Farbe oder Verlauf) */
	f: string;
	/** Schrift darauf */
	i: string;
}

const TINTE = '#141414';
const WEISS = '#ffffff';

const PROJEKTE: Record<NonNullable<Post['data']['projekt']>, Farbe> = {
	'e-id': { f: '#c8181f', i: WEISS },
	unterschriften: { f: '#f9a900', i: TINTE },
	'break-the-code': { f: 'linear-gradient(115deg,#ff86b5 0%,#ff9d6e 50%,#ffc445 100%)', i: TINTE },
	buch: { f: '#f6a268', i: TINTE },
	vaterschaftsurlaub: { f: '#c62a22', i: WEISS },
	'corona-hilfe': { f: '#a9d6f5', i: TINTE },
	versicherungsspione: { f: '#f2583e', i: TINTE },
	gripen: { f: '#0a62ad', i: WEISS },
	snowden: { f: '#141414', i: '#fafaf7' },
};

const HELLBLAU: Farbe = { f: '#a9d6f5', i: TINTE }; // Medien
const LAVENDEL: Farbe = { f: '#c9bdf2', i: TINTE }; // Demokratie und Verfassung
const MINT: Farbe = { f: '#93dbc6', i: TINTE }; // Basel
const TANNE: Farbe = { f: '#1f5c4a', i: WEISS }; // ADHS, Inklusion, Bildung
const VIOLETT: Farbe = { f: '#3b2f7f', i: WEISS }; // KI und Netz
const ROSA: Farbe = { f: '#f8b4cc', i: TINTE }; // Kampagnen
const GRUEN: Farbe = { f: '#c4e58a', i: TINTE }; // Klima und Menschenrechte

const THEMEN: Record<string, Farbe> = {
	Medien: HELLBLAU,
	SRG: HELLBLAU,
	'Social Media': HELLBLAU,
	Basel: MINT,
	Bevölkerungsrat: MINT,
	'ADHS & Neurodiversität': TANNE,
	Inklusion: TANNE,
	Bildung: TANNE,
	KI: VIOLETT,
	Netzpolitik: VIOLETT,
	Campaigning: ROSA,
	Fundraising: ROSA,
	Lobbying: ROSA,
	Wahlen: ROSA,
	'Klima & Umwelt': GRUEN,
	Menschenrechte: GRUEN,
	Rechtsextremismus: GRUEN,
};

export function farbe(data: Pick<Post['data'], 'projekt' | 'tags'>): Farbe {
	if (data.projekt) return PROJEKTE[data.projekt];
	return THEMEN[data.tags[0] ?? ''] ?? LAVENDEL;
}

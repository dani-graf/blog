import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const blog = defineCollection({
	// Load Markdown and MDX files in the `src/content/blog/` directory.
	loader: glob({ base: './src/content/blog', pattern: '**/*.{md,mdx}' }),
	// Type-check frontmatter using a schema
	schema: ({ image }) =>
		z.object({
			title: z.string(),
			// Titel der englischen Fassung, steht klein unter dem Haupttitel.
			titelEn: z.string().optional(),
			description: z.string(),
			// Transform string to Date object
			pubDate: z.coerce.date(),
			updatedDate: z.coerce.date().optional(),
			heroImage: z.optional(image()),
			// Vorschaubild für Listen und Social-Media-Vorschau. Fehlt es, gilt heroImage;
			// fehlt auch das, erscheint eine gestaltete Kachel (Listen) bzw. das Standardbild (Teilen).
			vorschau: z.optional(image()),
			// Beschreibt das Vorschaubild für die Social-Media-Vorschau (in Listen ist es dekorativ).
			vorschauAlt: z.string().optional(),
			// Bildausschnitt des Vorschaubilds in Kacheln (CSS object-position, z. B. '50% 22%').
			// Wird von scripts/vorschau-fokus.mjs per Gesichtserkennung gesetzt; von Hand gesetzte Werte bleiben.
			vorschauFokus: z.string().regex(/^\d{1,3}% \d{1,3}%$/).optional(),
			// Schlagwörter; jedes führt zu einer Themenseite unter /suche/.
			tags: z.array(z.string()).default([]),
			// Highlight auf der Startseite: Rang (1 = zuerst). Die drei mit kleinstem Rang erscheinen
			// unter «Ausgewählte Texte». Ohne Feld kein Highlight.
			highlight: z.number().int().positive().optional(),
			// Grosses Projekt, zu dem der Beitrag gehört: bestimmt die Farbe (src/lib/farben.ts).
			// Ohne Feld richtet sich die Farbe nach dem ersten Thema.
			projekt: z
				.enum(['e-id', 'unterschriften', 'break-the-code', 'buch', 'vaterschaftsurlaub', 'corona-hilfe', 'versicherungsspione', 'gripen', 'snowden'])
				.optional(),
			// Grosse Karte in der Blogübersicht: Auftakt, Resultat oder Gesamtüberblick eines grossen Vorhabens.
			gross: z.boolean().default(false),
			// Entwurf: wird nicht gebaut und taucht in keiner Liste, im RSS und in der Sitemap nicht auf.
			draft: z.boolean().default(false),
		}),
});

export const collections = { blog };

// Auswertung der anonymen Suchbegriffe (D1 «blog-suche»): npm-frei, liest per wrangler (remote).
// Aufruf:  node scripts/suchbegriffe.mjs [Tage=30]
import { execFileSync } from 'node:child_process';

const tage = Math.max(1, Math.min(365, parseInt(process.argv[2] ?? '30', 10) || 30));
function abfrage(sql) {
	const out = execFileSync('npx', ['wrangler', 'd1', 'execute', 'blog-suche', '--remote', '--json', '--command', sql], {
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'ignore'],
	});
	return JSON.parse(out)[0].results;
}
const seit = `date('now', '-${tage} days')`;
const tabelle = (zeilen, spalten) => {
	if (!zeilen.length) return '  (nichts)\n';
	const breit = spalten.map(([k, kopf]) => Math.max(kopf.length, ...zeilen.map((z) => String(z[k]).length)));
	const zeile = (f) => '  ' + spalten.map(([k], i) => String(f(k)).padEnd(breit[i])).join('  ');
	return [zeile((k) => spalten.find(([x]) => x === k)[1]), ...zeilen.map((z) => zeile((k) => z[k]))].join('\n') + '\n';
};

const summe = abfrage(`SELECT COALESCE(SUM(anzahl),0) AS suchen, COUNT(DISTINCT begriff) AS begriffe, COUNT(DISTINCT tag) AS tage FROM suche WHERE tag >= ${seit}`)[0];
console.log(`Suchen der letzten ${tage} Tage: ${summe.suchen} (${summe.begriffe} verschiedene Begriffe an ${summe.tage} Tagen)\n`);
console.log('Häufigste Begriffe');
console.log(tabelle(abfrage(`SELECT begriff, SUM(anzahl) AS anzahl, MAX(treffer_beitraege) AS beitraege, MAX(treffer_medien) AS medien FROM suche WHERE tag >= ${seit} GROUP BY begriff ORDER BY anzahl DESC, begriff LIMIT 25`), [['begriff', 'Begriff'], ['anzahl', 'Mal'], ['beitraege', 'Beiträge'], ['medien', 'Medien']]));
console.log('Ohne Treffer (was fehlt?)');
console.log(tabelle(abfrage(`SELECT begriff, SUM(anzahl) AS anzahl FROM suche WHERE tag >= ${seit} GROUP BY begriff HAVING MAX(treffer_beitraege) = 0 AND MAX(treffer_medien) = 0 ORDER BY anzahl DESC, begriff LIMIT 25`), [['begriff', 'Begriff'], ['anzahl', 'Mal']]));

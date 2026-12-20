-- Anonyme Suchbegriff-Zähler für /themen/. Bewusst nur diese Spalten:
-- keine Uhrzeit, keine IP, kein User-Agent, keine Sprache, keine Kennung.
CREATE TABLE IF NOT EXISTS suche (
  tag TEXT NOT NULL,                 -- JJJJ-MM-TT, Zürcher Zeit
  begriff TEXT NOT NULL,             -- Kleinschreibung, Leerräume gekürzt
  treffer_beitraege INTEGER NOT NULL,
  treffer_medien INTEGER NOT NULL,
  anzahl INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (tag, begriff)
) WITHOUT ROWID;

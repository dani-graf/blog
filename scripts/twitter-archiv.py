#!/usr/bin/env python3
"""Twitter/X-Archiv für die Suche auf /suche/ aufbereiten.

Aufruf:  python3 scripts/twitter-archiv.py <Pfad zum Archiv-Ordner …/data>

Liest nur tweets.js, note-tweet.js und tweets_media/ (keine DMs, Likes, gelöschten Tweets).
Übernommen werden eigene Tweets und Antworten, keine Retweets.

Schreibt nach public/twitter/:
  <jahr>.json   Tweets eines Jahres: i = ID, d = Datum (ISO), t = Text (t.co durch echte Adressen ersetzt),
                r = Antwort an (@name), p = Anzahl Bilder, l = 1 wenn ein Link nach aussen drin ist
  index.json    Jahre mit Anzahl, Zeitraum, Konto, Anzahl Bilder
  bilder.json   [ID, Jahr] aller Tweets mit Bild (für die Zufallsbilder)
  m/<id>.webp   Mini-Bild 128×128 (erstes Bild, mittig zugeschnitten)
  b/<id>.webp   grösseres Bild, längste Seite 560 px (erstes Bild)
Bilder, die schon existieren, werden nicht neu gerechnet.
"""
import html
import json
import os
import re
import subprocess
import sys
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

DATA = sys.argv[1]
ZIEL = os.path.join(os.path.dirname(__file__), '..', 'public', 'twitter')
KONTO = 'dani_graf'


def lade(name):
    with open(os.path.join(DATA, name), encoding='utf-8') as f:
        return json.loads(f.read().split('=', 1)[1])


def zeit(s):
    return datetime.strptime(s, '%a %b %d %H:%M:%S %z %Y')


tweets = [o['tweet'] for o in lade('tweets.js')]
notes = [o['noteTweet'] for o in lade('note-tweet.js')]

# Lange Posts: Volltext steht in note-tweet.js, Zuordnung über Zeitstempel (±10 s) und Textanfang.
note_nach_zeit = defaultdict(list)
for n in notes:
    z = datetime.fromisoformat(n['createdAt'].replace('Z', '+00:00'))
    nt = n['core']['text']
    for u in n['core'].get('urls', []):
        nt = nt.replace(u['shortUrl'], u.get('expandedUrl') or u['shortUrl'])
    note_nach_zeit[int(z.timestamp()) // 10].append((z, nt))


def volltext(w, text):
    z = zeit(w['created_at'])
    anfang = re.sub(r'\s+', ' ', re.sub(r'https?://\S+', '', text))[:40].strip()
    for k in (int(z.timestamp()) // 10 - 1, int(z.timestamp()) // 10, int(z.timestamp()) // 10 + 1):
        for nz, nt in note_nach_zeit.get(k, []):
            if abs((nz - z).total_seconds()) <= 10 and re.sub(r'\s+', ' ', nt).startswith(anfang[:30]):
                return nt
    return None


def aufbereiten(w):
    text = w['full_text']
    ent = w.get('entities', {})
    medien = w.get('extended_entities', {}).get('media', []) or ent.get('media', [])
    # Bild-/Video-Kurzlinks entfernen, übrige t.co-Links durch echte Adressen ersetzen
    for m in medien:
        text = text.replace(m['url'], '')
    link = False
    for u in ent.get('urls', []):
        ziel = u.get('expanded_url') or u['url']
        text = text.replace(u['url'], ziel)
        if not re.match(r'https?://(www\.)?(twitter|x)\.com/', ziel):
            link = True
    lang = volltext(w, text) if (len(w['full_text']) >= 270 or w['full_text'].rstrip().endswith('…')) else None
    if lang:
        text = lang
        link = link or bool(re.search(r'https?://(?!(www\.)?(twitter|x)\.com/)', lang))
    text = html.unescape(text).strip()
    fotos = [m for m in medien if m['type'] == 'photo']
    e = {'i': w['id_str'], 'd': zeit(w['created_at']).astimezone(timezone(timedelta(hours=1))).date().isoformat(), 't': text}
    if 'in_reply_to_status_id_str' in w and w.get('in_reply_to_screen_name'):
        e['r'] = w['in_reply_to_screen_name']
    if fotos and not w.get('possibly_sensitive'):
        e['p'] = len(fotos)
    if link:
        e['l'] = 1
    return e, (fotos[0] if fotos and not w.get('possibly_sensitive') else None)


eigene = [w for w in tweets if not w['full_text'].startswith('RT @')]
eigene.sort(key=lambda w: int(w['id_str']), reverse=True)
pro_jahr = defaultdict(list)
bilder = []
auftraege = []
for w in eigene:
    e, foto = aufbereiten(w)
    pro_jahr[e['d'][:4]].append(e)
    if foto:
        datei = os.path.join(DATA, 'tweets_media', w['id_str'] + '-' + foto['media_url_https'].rsplit('/', 1)[1])
        if os.path.exists(datei):
            bilder.append([e['i'], int(e['d'][:4])])
            auftraege.append((datei, e['i']))
        else:
            e.pop('p', None)

os.makedirs(os.path.join(ZIEL, 'm'), exist_ok=True)
os.makedirs(os.path.join(ZIEL, 'b'), exist_ok=True)
for jahr, liste in pro_jahr.items():
    with open(os.path.join(ZIEL, f'{jahr}.json'), 'w', encoding='utf-8') as f:
        json.dump(liste, f, ensure_ascii=False, separators=(',', ':'))
jahre = sorted(pro_jahr)
with open(os.path.join(ZIEL, 'index.json'), 'w', encoding='utf-8') as f:
    json.dump({'konto': KONTO, 'von': jahre[0], 'bis': jahre[-1], 'jahre': {j: len(pro_jahr[j]) for j in jahre},
               'bilder': len(bilder)}, f, ensure_ascii=False, separators=(',', ':'))
with open(os.path.join(ZIEL, 'bilder.json'), 'w', encoding='utf-8') as f:
    json.dump(bilder, f, separators=(',', ':'))


def rechne(a):
    quelle, i = a
    q = quelle + '[0]'  # bei animierten Bildern nur das erste
    m, b = os.path.join(ZIEL, 'm', i + '.webp'), os.path.join(ZIEL, 'b', i + '.webp')
    if not os.path.exists(m):
        subprocess.run(['magick', q, '-auto-orient', '-strip', '-resize', '128x128^', '-gravity', 'center',
                        '-extent', '128x128', '-quality', '62', m], check=True)
    if not os.path.exists(b):
        subprocess.run(['magick', q, '-auto-orient', '-strip', '-resize', '560x560>', '-quality', '58', b], check=True)


with ThreadPoolExecutor(8) as ex:
    list(ex.map(rechne, auftraege))

print(f'{len(eigene)} Tweets in {len(jahre)} Jahren ({jahre[0]}–{jahre[-1]}), {len(bilder)} mit Bild,',
      Counter('Antwort' if 'r' in e else 'eigener Tweet' for l in pro_jahr.values() for e in l),
      sum('l' in e for l in pro_jahr.values() for e in l), 'mit Link')

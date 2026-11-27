# Baustellen-Grundsteine

Statische Web-App als Schnellreferenz für die Baustelle (Kategorien **Elektro** und **Rohrsysteme**). Die Anwendung läuft ohne Build-Step direkt auf GitHub Pages und nutzt relative Pfade.

## Projektstruktur

- `index.html` – Einstiegspunkt und responsive App-Shell (Desktop-Sidebar, mobile Kopfzeile und Bottom-Navigation)
- `css/style.css` – Design-System (Dark-/Light-Theme)
- `js/app.js` – Hash-Routing, Live-Suche, Theme-Umschaltung und DOM-Rendering
- `data/content.json` – Zentrale Fachdaten (Kategorien und Karten)
- `.github/workflows/deploy.yml` – Automatisches Deployment auf GitHub Pages

## Lokale Vorschau

Da die App die Inhalte per `fetch('data/content.json')` lädt, muss sie lokal über einen HTTP-Server statt direkt als `file://`-Datei geöffnet werden:

```bash
python3 -m http.server 8080
```

Anschließend im Browser `http://localhost:8080` aufrufen.

## GitHub Pages aktivieren

1. Repository auf GitHub öffnen.
2. Unter **Settings -> Pages** als **Source** die Option **GitHub Actions** auswählen.
3. Bei jedem Push auf `main` (oder manuell über **Actions -> Deploy to GitHub Pages**) wird die Seite automatisch veröffentlicht.

## Eigene Produktbilder & Baustellenfotos pflegen

- **Zielordner:** Lokale Bilder unter `assets/images/viega/` ablegen (relative Pfade ohne führenden Slash, passend für GitHub Pages).
- **Benennungsschema:**
  - Artikelbilder nach der 6-stelligen Viega-Artikelnummer benennen, z. B. `assets/images/viega/291518.jpg` oder `assets/images/viega/291518.webp`.
  - Systembilder nach der jeweiligen System-ID benennen, z. B. `assets/images/viega/profipress.webp`.
- **JSON-Eintrag:**
  - Bei Artikeln in `data/viega-artikel.json` das Feld `"bild": "assets/images/viega/291518.jpg"` setzen.
  - Bei den 6 Rohrsystemen in `data/content.json` analog `"bild": "assets/images/viega/<system-id>.webp"` hinterlegen.
- **Ladeverhalten & Großansicht:** Thumbnails werden ressourcenschonend mit `loading="lazy"` geladen. Fehlt eine Bilddatei oder schlägt das Laden fehl, wird automatisch ein transparentes Material-Symbol als Fallback angezeigt. Geladene System-Hero- und Artikelbilder lassen sich per Klick in einer Lightbox vergrößern.

## Viega-Artikeldaten (`data/viega-artikel.json`)

- **Quelle:** ausschließlich viega.de (Produktseiten unter `/de/produkte/Katalog/Rohrleitungstechnik/…`); nicht verifizierte Werte bleiben `null`.
- **Optionale Maßfelder** (Default `null`, im Frontend ausgeblendet): `z_mass_mm`, `einstecktiefe_mm`, `laenge_mm`. Erlaubt sind Zahlen und kurze Texte wie `"18 / 22"`, `"Z1: 19, Z2: 11, Z3: 19"` oder `"min. 22"`; angezeigt wird jeweils mit Einheit mm.
- **`dimension`:** erster Wert ist der Hauptdurchmesser (z. B. `22 x 15 x 22 mm`, `15 x 1/2"`); der Dimension-Filter gruppiert nach diesem ersten Wert.
- **Typen:** neue `typ`-Werte werden im Filter automatisch übernommen. Reihenfolge in `TYPE_ORDER` (`js/catalog.js`), Icons in `ARTICLE_ICON_MAP` (`js/media.js`) pflegen.
- **Artikelnummern** sind systemübergreifend eindeutig (6 Ziffern). Gemeinsame Produkte (z. B. Sanpress-Rohr 2203/2205) stehen nur bei einem System.

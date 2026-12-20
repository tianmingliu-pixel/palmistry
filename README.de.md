# ✋ Palmistry · Handlesekunst

<div align="center">

<details>
<summary>🌐 <b>Sprache wählen · Language</b> — 🇩🇪 Deutsch ▾</summary>
<br>

| 🇨🇳 [简体中文](README.md) | 🇺🇸 [English](README.en.md) | 🇰🇷 [한국어](README.ko.md) | 🇩🇪 **Deutsch** |
|:---:|:---:|:---:|:---:|

</details>

**Eine gewöhnliche Webcam wird zur Steuerzentrale.**<br>
Ein **L** öffnet den Browser, **O** springt zu YouTube, **V** startet deine Playlist.<br>
**Eigene Gesten aufnehmen** und mit **beliebigen Funktionen** verknüpfen.

[![Live-Demo](https://img.shields.io/badge/Live--Demo-GitHub%20Pages-2ea44f)](https://tianmingliu-pixel.github.io/palmistry/)
[![tests](https://github.com/tianmingliu-pixel/palmistry/actions/workflows/ci.yml/badge.svg)](https://github.com/tianmingliu-pixel/palmistry/actions/workflows/ci.yml)
![Python](https://img.shields.io/badge/Python-3.10%2B-3776AB)
![MediaPipe](https://img.shields.io/badge/MediaPipe-1.5-0097A7)
![License](https://img.shields.io/badge/license-MIT-blue)

<img src="docs/demo.gif" alt="Palmistry-Demo: links Gesichtsverfolgung, rechts Gestenerkennung" width="860">

CSE612 Computer Vision · Abschlussprojekt (Gesture Hub) · Tianming Liu

</div>

---

## In drei Minuten loslegen

| Du möchtest… | So geht's |
|---|---|
| **Es sehen** | Das GIF oben: links das Gesicht, rechts die Hand, die passende Karte der Anleitung leuchtet auf |
| **Es ausprobieren** (ohne Installation) | **[Live-Demo](https://tianmingliu-pixel.github.io/palmistry/)** öffnen und „Kamera starten“ drücken. Keine Kamera? „Demo-Modus“ |
| **Den Computer steuern** | Repository laden und `启动桌面版.bat` (Windows) doppelklicken oder `python -m palmistry`. L → O → V öffnet wirklich Browser und Playlist |
| **Eine Geste beibringen** | Im Web „Geste aufnehmen“, am Desktop Taste `v`. 2 s halten, benennen, Funktion wählen, sofort aktiv |
| **Eine Funktion hinzufügen** | Eine `.py`-Datei in `plugins/`, siehe [`plugins/hello.py`](plugins/hello.py) |

## Die Gesten-Anleitung

<img src="docs/screenshot.png" alt="Web-Version" width="860">

| Geste | Funktion | Art |
|---|---|---|
| **L** → **O** → **V** | ① Browser öffnen → ② YouTube öffnen → ③ meine Playlist | Kombo, jeweils innerhalb von 4 s |
| ✋ Offene Hand | Pause / weiter | Wiedergabe |
| 🤙 Shaka | Stumm / Ton an | Wiedergabe |
| ✊ Faust | Bestätigen / auswählen | Aktion |
| 👍 Daumen hoch | Merken | Aktion |
| ☝️ Zeigefinger | Luftzeiger (1 s auf einer Schaltfläche verweilen = Klick) | Zeiger |
| 🤘 Rock-Hand | Dunkles / helles Design | Oberfläche |
| ✨ Eigene Gesten | Adresse öffnen, Text anzeigen, merken, Wiedergabe … am Desktop auch Programme, Tastenkürzel, Plugins | Eigen |

V hat nur innerhalb der Kombo eine Bedeutung; allein löst es nichts aus.

## Funktionsweise

```mermaid
flowchart LR
    CAM[Kamerabild] --> FACE[Gesichtsnetz 478 Pkt.]
    CAM --> HAND[Hand 21 Pkt.]
    FACE --> POSE[Kopfhaltung<br/>Nicken / Gieren / Rollen<br/>+ Kalman-Glättung]
    HAND --> FEAT[Fingerstreckung<br/>Gelenkwinkel + Abstandsverhältnisse]
    FEAT --> RULE[9 eingebaute Gesten, Wert 0–1]
    HAND --> NORM[Normalisierte 68-D-Merkmale]
    NORM --> KNN[Eigene Gesten<br/>nächster Nachbar]
    RULE --> STAB[Stabilisator<br/>0,2 s halten]
    KNN --> STAB
    STAB --> SEQ[Kombo-Automat<br/>L → O → V]
    SEQ --> ACT[Aktion]
```

- **Fingerstreckung:**
  - Beim Daumen zählen der Abstand der Spitze zum Handgelenk und wie gerade die beiden Gelenke sind.
  - Bei den übrigen Fingern zählt das Verhältnis der Abstände Spitze–Handgelenk und Mittelgelenk–Handgelenk.
  - Jeder Finger erhält einen Wert von 0–1. Das geometrische Mittel über die geforderten Finger ergibt die Konfidenz der Geste.
- **Zusatzprüfungen für L und O:** Bei L muss der Daumen mehr als etwa 45° vom Zeigefinger abstehen. Bei O müssen sich Daumen- und Zeigefingerspitze berühren, während die Finger rund bleiben. So wird O nie mit einer Faust verwechselt.
- **Keine Fehlauslösung:** Eine Geste muss etwa 0,2 s gehalten werden und löst nur einmal aus. Zwischenformen beim Wechsel lösen nichts aus; ein automatischer Test prüft genau das.
- **Eigene Gesten:**
  - Jedes Bild wird normalisiert: das Handgelenk wird zum Ursprung, die Handgröße zu 1, die Handachse zeigt nach oben, und linke Hände werden gespiegelt.
  - Dazu kommen die fünf Streckungswerte; zusammen sind das 68 Zahlen.
  - Pro Geste werden etwa 16 Proben gespeichert, und die Erkennung sucht die nächstgelegene.

### Geste aufnehmen → Funktion verknüpfen

```mermaid
sequenceDiagram
    participant Du
    participant R as Rekorder
    participant L as Gestenbibliothek
    Du->>R: „Geste aufnehmen“ oder v
    R->>R: 3 s Countdown, 2 s Aufnahme (ca. 60 Bilder, nur Koordinaten)
    R-->>Du: Warnung, wenn sie einer vorhandenen Geste zu ähnlich ist
    Du->>L: Benennen, Funktion wählen, speichern
    L-->>Du: Sofort aktiv
```

Gestenpakete haben im Web und am Desktop dasselbe Format und lassen sich austauschen.

## Geräte und Kameras

Die Web-Version passt sich dem Gerät des Besuchers an:
- **Kamerawahl:** eingebaute, USB-, mehrere und virtuelle Kameras (OBS …) über das 📷-Menü oben rechts; die Auswahl wird gespeichert.
- **Handy und Tablet:** Front- und Rückkamera wählbar; die Rückkamera wird nicht gespiegelt; eigenes Handy-Layout.
- **Ältere Kameras:** zuerst HD, dann automatisch niedrigere Auflösungen.
- **An- und Abstecken:** Kameras dürfen während der Nutzung an- und abgesteckt werden.
- **App-interne Browser (WeChat usw.):** Die Seite empfiehlt Chrome, Edge oder Safari und bietet „Link kopieren“ an.
- **Ohne Kamera:** Demo-Modus.

Startet die Kamera nicht, öffnet sich die **🛠 Kamera-Hilfe**:
- Sie prüft Browser, HTTPS, Berechtigung und Kameraanzahl.
- Sie zeigt die Schritte für das eigene System und den Browser; unter Windows und macOS öffnen Schaltflächen direkt die Kameraeinstellungen.
- Sie startet automatisch neu, sobald sich etwas ändert.

Startet die Kamera nicht, nennt die Seite den Grund (keine Kamera, Zugriff verweigert, belegt, Modell-Download fehlgeschlagen) und zeigt die Lösung.

## Zwei Ausgaben

| | 🌐 Web `web/` | 💻 Desktop `palmistry/` |
|---|---|---|
| Start | Link öffnen | `启动桌面版.bat` oder `python -m palmistry` |
| Gesicht | Netz mit 478 Punkten, Kopfhaltung + Kalman | Ebenso, dazu solvePnP und **KLT-Optical-Flow**, der Gesichtspunkte über fehlende Erkennungen trägt |
| Aktionen | Simulierter Browser und Player, Design, Luftzeiger; eine Adresse zu öffnen braucht einen Klick von dir | Echter Browser (z. B. ZERO), Medientasten, Tastenkürzel, Programme, Plugins |
| Aufnahme | Schaltfläche | Taste `v`, Name im Terminal |
| Extras | 4 Sprachen automatisch, Demo-Modus, Einführung | Labormodi `1`–`7`: Punktnummern, Streckung, Rangliste, Kopfachsen, Optical Flow, Ereignisprotokoll |

## Desktop-Version

```bash
git clone https://github.com/tianmingliu-pixel/palmistry.git
cd palmistry
pip install -r requirements.txt
python -m palmistry            # q beenden · v aufnehmen · 1–7 Labormodi · r Konfiguration neu laden
```

In `config.json` lässt sich einstellen:
- Browserpfad `browser.path` (z. B. der ZERO-Browser)
- die Adressen für O und V `urls`
- welche Geste welche Funktion auslöst `bindings`
- erlaubte Programme `apps` (nur hier eingetragene Programme starten)
- echte Maussteuerung `pointer.control_mouse` (standardmäßig aus)

### Ein Plugin schreiben

```python
# plugins/hello.py
def register(api):
    @api.action("say_hello")
    def say_hello(ctx):
        api.notify(f"Hello from the '{ctx.gesture}' gesture!")
```

Dann in `config.json`: `"bindings": { "rock": "say_hello" }`. Die Projektstruktur steht in der [englischen Fassung](README.en.md#project-layout).

## Entwicklung und Deployment

```bash
pip install -r requirements-dev.txt && python -m pytest -q     # Desktop-Tests (83)
node --test tests/web/*.test.mjs                               # Web-Tests (7)
```

Jeder Push startet die Tests auf GitHub Actions und veröffentlicht die Web-Version neu. Unter Windows genügt nach Änderungen ein Doppelklick auf `一键部署.bat`. Es testet zuerst und committet und pusht nur, wenn alles grün ist.

## Datenschutz und Sicherheit

- Kamerabilder werden im Browser oder auf deinem Rechner verarbeitet und nie hochgeladen.
- Aufnahmen speichern nur Gelenkkoordinaten, keine Bilder.
- Nur `http://`- und `https://`-Adressen lassen sich öffnen; importierte Gestenpakete werden einzeln geprüft.
- `events.jsonl` und `gestures.json` werden standardmäßig nicht committet.

## Roadmap

- [ ] Bildschirm per Blick / herausgestreckter Zunge aufwecken
- [ ] Beidhändige Gesten
- [ ] Dynamische Gesten (Winken, Kreis)
- [ ] Windows-Installer

## Lizenz

[MIT](LICENSE) © 2026 Tianming Liu

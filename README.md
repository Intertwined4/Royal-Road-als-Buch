# Royal Road als Buch

Ein Userscript, das Kapitel auf [royalroad.com](https://www.royalroad.com), [Scribble Hub](https://www.scribblehub.com) und Kapitel-Posts auf [Patreon](https://www.patreon.com) wie ein Buch darstellt: umblättern statt scrollen, Doppelseite auf breiten Bildschirmen, Serifenschrift, Sepia/Hell/Dunkel, nahtloser Wechsel ins nächste Kapitel und Weiterlesen auf einem anderen Gerät über Royal Roads „Continue Reading“.

## Installation

Einmal pro Gerät diesen Link öffnen, die Erweiterung zeigt dann einen Installationsdialog:

**https://raw.githubusercontent.com/Intertwined4/Royal-Road-als-Buch/main/royalroad-buchmodus.user.js**

| Gerät | Erweiterung |
|---|---|
| Android (Firefox) | Violentmonkey |
| iPad / iPhone (Safari) | Userscripts |
| PC (Chrome, Firefox, Edge) | Tampermonkey oder Violentmonkey |

Updates kommen danach automatisch: Die Erweiterungen prüfen diese Adresse regelmäßig auf eine neue `@version`.

## Bedienung

- Auf einer Kapitelseite unten rechts auf **📖 Buchmodus** tippen (am PC: Taste **B**).
- Blättern: rechts/links tippen, wischen oder ← →. Mitte antippen blendet die Leisten ein und aus.
- Tablet/Handy: kurz nach unten scrollen, dann füllt das Buch den Bildschirm. Kräftig nach unten ziehen führt zurück zum Rand oben.
- Kommst du nach dem Lesen auf einem anderen Gerät zurück, springt der Buchmodus zum dort zuletzt gelesenen Kapitel (mit „Zurück“-Knopf).

## Scribble Hub

- Auf jeder Kapitelseite erscheint unten mittig **📖 Buchmodus**; Vor/Zurück und Blättern über das Kapitelende ohne Neuladen.
- Autorennotizen stehen dezent abgesetzt vor bzw. nach dem Kapitel.
- Lesestand im Browser des Geräts; auf der Seite der Geschichte bringt dich **📖 Weiterlesen: …** zum nächsten Kapitel.

## Patreon

- Auf einem Kapitel-Post, den du lesen darfst, erscheint unten rechts **📖 Buchmodus**.
- Die Kapitelreihenfolge kommt aus der Sammlung, in die der Autor die Kapitel einsortiert hat; gibt es keine, aus allen Posts mit gleichem Titelanfang (z. B. „Spark – Chapter …“), sortiert nach Datum.
- **☰ Inhalt** (Taste **I**) zeigt alle Kapitel; gelesene sind abgehakt, das aktuelle ist markiert.
- Auf anderen Patreon-Seiten bringt dich **📖 Weiterlesen: …** zum zuletzt gelesenen bzw. nächsten Kapitel.
- Der Lesestand auf Patreon wird im Browser des jeweiligen Geräts gespeichert (Patreon selbst merkt sich keinen Lesestand).

## Textanpassung (Pronomen)

- Über **✎** in der Fußzeile lässt sich pro Geschichte einstellen, dass „they“ für eine bestimmte Figur als „he“ bzw. „she“ angezeigt wird – inklusive them/their/themself und passendem Verb (they stay → he stays, they are → he is).
- Standardmäßig nur in Absätzen, in denen der Name vorkommt, und den 6 Absätzen danach. Entscheidend ist, was zuletzt vor dem Pronomen genannt wurde: der Name (oder ein schon umgestelltes Pronomen) → umstellen; eine Mehrzahl wie „Guardians“, „her long red locks“ oder „those“ → Original. Alternativ „überall“.
- **Original** (Taste **O**) zeigt jederzeit den unveränderten Text. Die Anpassung gilt nur für die eigene Ansicht.
- Voreinstellung für *Spark*: Sani.

# Ronde 2889 · uitbraak na een beweging naar de andere kant

### 2889 — Doorbraak na overschrijding van de andere grens
MT5 M5 61 starts per jaar, opzet en scripts in 03-Onderzoek/lab2889 op GitHub. AlleenB volgt in fase 2 het slot buiten het eerste uur na overschrijding van de andere grens. High 16/48, 33/50, 25/61, 50/58 tegen 16/48, 33/50, 17/61, 50/58. Bij herstel van alleen 21 oktober 2025 verdwijnt de gehele verbetering in dat jaar. Niet-overlappend beide 8/14 volledig, één gat. Op vergelijkbare pogingen high +8, normaal +8, vertraagd +11, extra +6, oude bron high -3. 2023 netto herstarts -478 USD. Geen vervanging, geen demo. Volgende stap: evalueer fase 2 op vaste losse handelsdagen met eigen beginsaldo en vergelijk gevoeligheid voor een vertraagde uitstap los van het instapsignaal. Lokale werkruimte bijna vol.

De noemers tellen alleen volledige pogingen. Van 244 geplande starts zijn er bij beide regels op MT5 met high 27 onvolledig. De 90-dagenblokken starten op 1 januari en vervolgens elke 90 dagen binnen hetzelfde jaar. De handelsdagen zijn apart onderzocht met een enkele eerste order per signaaldag, elke keer met 10.000 USD. Dit is een controle voor fase 1. De invloedstest voor fase 2 herstelt per proef de referentieregel op één kalenderdag. De twee prijsbronnen overlappen en de regels zijn op historische data verkend. Geen onafhankelijke bevestiging.

## Reproduceren

Gebruik dezelfde [prijsbestanden, tijdzone en software als 2887](../lab2887/README.md). Zet M5 op het pad van de originele MT5-export en werk in lab2889.

```bash
sha256sum -c vooraf.sha tweede.sha
python3 test.py "$M5"
python3 vervolg.py "$M5"
```

resultaat.csv en tweede.csv bevatten per regel bron, jaar, kosten, vertraging in minuten, variant, fase 1, beide fases, onvolledig, maximaal gepland risico in procenten, grensbreuken, netto bij opeenvolgende herstarts, uitslagen van de 61 starts, uitslagen van vaste blokken, aantal losse orders, gaten in de losse orders, aantal winstorders, opgeteld resultaat van de losse orders. Een vraagteken betekent onvolledig. Leeg netto betekent een onderbreking in de herstarts.

orders.csv bevat variant, datum, richting en resultaat per losse order op MT5 bij high. invloed.csv bevat variant, herstelde datum en de 61 uitkomsten na herstel. Voor AlleenB geeft 21 oktober 2025 nog maar 17 successen. Er is geen selectie per datum in de handelsregel.

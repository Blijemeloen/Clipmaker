# Ronde 2892 · Hoe laat moet een positie uiterlijk dicht?

### 2892 — Vaste, voorwaardelijke en verlengde sessies
Zie 03-Onderzoek/lab2892 op GitHub. Zeven vaste verkortingen in beide fasen leveren bij high 1 tot 100 minder successen op gepaarde starts. Alleen verliesposities sluiten om 16 UTC geen verschil. Verlenging tot 20 UTC 16/47, 33/50, 20/61, 47/55. Op 213 gemeenschappelijke starts 116 tegen 114. Normaal -3, extra kosten +4, vertraging gelijk, tweede bron high -3. 2025 +3, 2026 gepaard -1 en twee eerdere successen nu onvolledig. Vaste blokken 8/14 zoals basis. 886 gedeelde losse eerste orders -250 USD verschil. Herstarts 2025 +930, overige jaren onvolledig. Geen vervanging of demo. Volgende stap: evalueer gevoeligheid van fase 1 voor openingsprijzen rond 01 UTC met robuuste openingsband op basis van mediane prijzen van gesloten M5-bars en toets op volledig gepaarde starts.

De oorspronkelijke eindtijd is 16.55 UTC. De cijfers 210 tot en met 1200 geven de uiterste sluitingstijd in minuten vanaf middernacht UTC. De varianten wijzigen alleen het sluiten van lopende posities. De gebruikelijke stop en het winstdoel blijven van kracht. De 21 varianten zijn op dezelfde historische gegevens onderzocht. De MT5-export en de tweede bron overlappen. Dit is geen onafhankelijke bevestiging.

## Waarom 116 successen niet automatisch dezelfde uitkomst zijn

Van de 244 starts zijn er voor VierLos 217 compleet en voor de sluiting om 20.00 uur 213. Op de 213 gezamenlijke starts wint de langere sessie drie keer in 2025 en verliest één keer in 2026. Twee successen van VierLos in 2026 zijn door ontbrekende gegevens niet meer beoordeelbaar. Er is geen bewijs dat langer handelen het probleem in 2023 oplost. De vaste 90-dagenblokken geven evenmin een verbetering.

## Reproduceren

Gebruik dezelfde [prijsbestanden, aannames en software als 2887](../lab2887/README.md). Zet M5 op het pad van de originele MT5-export en werk in lab2892.

```bash
sha256sum -c vooraf.sha vervolg.sha langer.sha
python3 test.py "$M5"
python3 controle.py
python3 vervolg.py "$M5"
python3 lang.py "$M5"
```

resultaat.csv, tweede.csv en derde.csv bevatten per regel bron, jaar, kosten, extra instapvertraging in minuten, variant, fase 1, beide fases, onvolledig, maximaal gepland risico in procenten, grensbreuken, netto bij opeenvolgende herstarts, uitslagen van de 61 starts, uitslagen van vaste blokken, aantal losse orders, gaten in de losse orders, aantal winstorders, opgeteld resultaat van de losse orders. Een vraagteken betekent onvolledig. Leeg netto betekent een onderbreking in de herstarts.

orders.csv, orders2.csv en orders3.csv bevatten variant, datum, richting en resultaat per losse order met een vers saldo van 10000 op MT5 bij high. De controle toont de jaarscores, uitkomst van niet-overlappende blokken, verschillen op gepaarde starts voor MT5 high, normaal, vertraagd, extra en de andere bron high. Daarna volgen het aantal gezamenlijke losse orders, gewijzigde uitkomsten, resultaatverschil en dat verschil zonder de beste dag. dagen.csv bevat bij de verlengde sessies per regel en dag de uitkomsten met en zonder verlenging op die dag als dit de uitkomsten wijzigt.

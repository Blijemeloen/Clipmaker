# Ronde 2890 · eerder winst beschermen in fase 2

### 2890 — Winst beschermen bij achterstand in fase 2
Zie 03-Onderzoek/lab2890 op GitHub. Achter activeert alleen bij saldo onder 10000 na twee M5-sloten met netto winst vanaf de helft van de afstand naar 10500 (minimaal 1R). Bescherm de helft van die drempel. MT5 high 16/48, 33/50, 26/61, 50/58. Op complete paren +9, normaal +9, vertraagde instap +2, extra kosten +7, oude bron high -1. Vijf minuten latere extra stopwijziging geeft identieke startuitslagen. Zonder ingreep op 14 oktober 2025 nog 20/61. Vaste blokken 8/14 zoals basis. Losse fase 2 orders met saldo 9750 op 976 gedeelde dagen +302,49 USD verschil, bij 9900 -881,66. Herstarts 2023 -478, 2025 +1499 USD, 2024 en 2026 onvolledig. Geen demo. Volgende stap: onderzoek fase 1 bij lage volatiliteit met tijdgebonden verval van een niet-bevestigde positie. Schijf vrijwel vol, gebruik tijdelijk geheugen.

Alle scores zijn berekend op complete starts. Van de 244 geplande starts waren er bij Achter en VierLos 27 onvolledig op MT5 bij hogere kosten. De starts overlappen. Het rooster tot en met 18 december geeft in 2026 voor Achter 47/56 zoals VierLos. De oude bron en de nieuwe export bestrijken grotendeels dezelfde periode. Alle gegevens zijn eerder gebruikt.

## Uitvoeren

Gebruik dezelfde [prijsbestanden, aannames en software als 2887](../lab2887/README.md). Zet M5 op het pad van de originele MT5-export en werk in lab2890.

```bash
sha256sum -c vooraf.sha vervolg.sha
python3 test.py "$M5"
python3 controle.py
python3 vervolg.py "$M5"
```

resultaat.csv en tweede.csv bevatten per regel bron, jaar, kosten, extra instapvertraging in minuten, variant, fase 1, beide fases, onvolledig, maximaal gepland risico in procenten, grensbreuken, netto bij opeenvolgende herstarts, uitslagen van de 61 starts, uitslagen van vaste blokken, aantal losse orders, gaten in de losse orders, aantal winstorders, opgeteld resultaat van de losse orders. Een vraagteken betekent onvolledig. Leeg netto betekent een onderbreking in de herstarts.

orders.csv bevat variant, datum, richting en resultaat per losse fase 2-order met een vers saldo van 10000 op MT5 bij high. Achter kan daar niet ingrijpen. los.csv bevat variant, beginsaldo, datum en resultaat van de vervolgproef na drie veronderstelde handelsdagen. De opgetelde verschillen zijn vergelijkingen van losse orders en geen doorlopend rendement. effect.csv bevat uitgeschakelde dag, normale uitslag van Achter, uitslag zonder extra stopaanpassing op die datum en VierLos. AchterLaat vertraagt uitsluitend de extra stopaanpassing met één bar. Het model kan uitvoering op tickniveau niet bevestigen.

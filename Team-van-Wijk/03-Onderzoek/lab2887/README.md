# VierLos op de M5-export van XAUUSD+

[Originele MT5-export](https://github.com/Blijemeloen/teamvanWijk/blob/d19a2a8e4e9e14dcefd9b0cbfd178cfe27fa71f9/Team-van-Wijk/marktdata-mt5/XAUUSD%2B_M5_202301030100_202612182355.csv) met 281.338 vijfminutenbars. De eerste bar is van 3 januari 2023, de laatste van 18 december 2026 in servertijd. De omzetting naar UTC volgt de in ronde 2886 afgeleide tijdzone New York plus zeven uur. De broker heeft die aanname niet bevestigd.

## Reproduceren
Gebruik Python 3.12 en Node 24 vanuit lab2887. Zorg voor de oorspronkelijke referentiereeks in ../lab2717/data.csv. test.py controleert beide SHA-256-waarden. De bestaande simulatie van lab2884 blijft intact. De test beperkt de selectie tot VierLos en registreert de datum van een order bij een ontbrekende koers.

```bash
sha256sum -c code.sha
python3 -B test.py '/pad/naar/XAUUSD+_M5_202301030100_202612182355.csv'
python3 -B verslag.py
```

## Hoe lees je de resultaten?
resultaat.csv geeft per jaar 61 starts. Fase 1 en beide tellen alleen volledig beoordeelbare pogingen. De looptijd is maximaal 90 kalenderdagen voor beide fasen samen, met minimaal vier handelsdagen per fase en maximaal 0,80% gepland risico per trade. Periodes overlappen. Dit is een simulatie op candles. Spread, commissie en slippage volgen de eerdere vaste aannames. Het is geen ticktest of demobevestiging.

- mt gebruikt exact de oude startdatums en de nieuwe koersen. Alleen voor de aanloop vóór 2023 is de oude reeks gebruikt.
- oud is de controle op de oude M5-reeks met hetzelfde startrooster tot en met 6 december 2026.
- puur gebruikt alleen de nieuwe reeks. In 2023 beginnen de starts op 15 april vanwege de aanloop.
- eind neemt de koersen tot en met 18 december 2026 mee en verschuift het startrooster van 2026. Tel deze starts niet op bij mt.

High rekent met 0,30 spread, 0,03 slippage per zijde en 0,75 USD per order. Bij high zonder extra vertraging zijn 27 starts op mt onvolledig door onderbrekingen tijdens orders op 8 september 2023, 10 september 2024, 6 januari en 29 september 2026. Andere gaten kunnen ook de signalen beïnvloeden. Op dezelfde 217 volledige starts halen 116 nieuwe en 130 oude pogingen beide fasen. In 2025 is de terugval het grootst. De kolom netto betreft opeenvolgende herstarts inclusief de laatste verkorte poging. Een leeg bedrag betekent dat de berekening onvolledig was.

starts.csv bevat zonder kop achtereenvolgens bron, jaar, kosten, vertraging in minuten, start, einde fase 1, einde fase 2, onvolledig, grensbreuk, hoogste geplande risicopercentage, signalen per jaar, netto herstarts en datum van de order met datagat. Lokaal genereert de test deze tabel als starts.csv.gz.

# VierLos op MT5-kwartierprijzen · ronde 2886

[Bron op GitHub](https://github.com/Blijemeloen/teamvanWijk/tree/68d519850961b61c896f0775546ea771260f3bfd/Team-van-Wijk/marktdata-mt5) op branch claude/sleepy-ritchie-6cax1d. Gebruik de drie XAUUSD__ bestanden onder de lokale namen M15.csv, M30.csv en H1.csv. Laat de oorspronkelijke bytes intact. Node 24, Python 3.12 en de oorspronkelijke lab2717/data.csv uit de onderzoeksomgeving zijn nodig.

```bash
sha256sum -c code.sha
python3 check.py /pad/naar/csv
python3 mt.py /pad/naar/csv
python3 verslag.py
```

De omzetting van servertijd naar UTC gebruikt New York plus zeven uur, afgeleid uit de openingstijden en mediane absolute prijsverschillen met de oude reeks (0,05–0,06 USD bij de best passende verschuiving in januari, april, juli en oktober). De broker heeft die tijdzone niet bevestigd. Van 93.792 M15-bars konden 46.885 volledige M30-groepen en 23.429 volledige H1-groepen worden gecontroleerd. Alle OHLC-waarden kwamen overeen. 22 en 39 groepen waren onvolledig.

## Interpretatie

Aanpassing van lab2884 aan M15 zonder kunstmatige M5-prijzen. Tijdvensters van één uur gebruiken vier bars. De laatste uitbraakcontrole ligt op 01.45 in plaats van 01.55 UTC, de dagafsluiting op 16.45 in plaats van 16.55. Het kloksignaal gaat tien minuten naar voren op de tijdlijn, dus van minuut 20 naar minuut 30. Eén bar wachten duurt 15 minuten. Bij gelijktijdige aanraking heeft de stop voorrang. Kosten volgens plan.json en lab2884, geen tickreconstructie of variabele spreads uit de export. High rekent met 0,30 spread, 0,03 slip per zijde en 0,75 USD per order. Maximaal 0,80% gepland risico. Geen optimalisatie op deze export.

- mt gebruikt uitsluitend MT5 tijdens de test, met oude koersen van september–december 2022 voor de aanloop. Dezelfde 61 startdatums per jaar als in ronde 2884, in 2026 tot en met 6 december.
- oud aggregeert de eerdere M5-bron tot M15. Op de 213 in beide bronnen complete starts bij high slaagt MT5 71 keer en oud 72 keer.
- puur gebruikt alleen MT5 en verdeelt de starts in 2023 vanaf 15 april vanwege de aanloop.
- eind gebruikt de aanloop van mt en schuift het 2026-rooster door tot en met 18 december. Deze starts verschillen en mogen niet bij mt worden opgeteld.

Zie resultaat.csv. Fase 1 en beide tellen alleen complete simulaties. Bij high zonder extra vertraging zijn er op mt 15 onvolledige starts in 2023 en 12 in 2024. De getroffen orders vallen op 8 september 2023 en 10 september 2024. Andere gaten kunnen ook de signalen beïnvloeden. Netto geldt voor opeenvolgende herstarts inclusief de laatste verkorte poging. Leeg betekent onvolledig. De 90-dagenvensters overlappen. Dit is geen onafhankelijke bevestiging van de oorspronkelijke M5-strategie.

starts.csv.gz bevat zonder kop achtereenvolgens bron, jaar, kosten, vertraging, start, einde fase 1, einde fase 2, onvolledig, grensbreuk, hoogste geplande risicopercentage, signalen per jaar, netto herstarts en datum van de order met datagat. Het bestand is puntkomma-gescheiden.

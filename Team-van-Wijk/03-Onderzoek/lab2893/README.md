# Ronde 2893 · invloed van korte prijspieken op fase 1

### 2893 — Openingsgrenzen in fase 1
Zie 03-Onderzoek/lab2893 op GitHub. Veertien alternatieven met oorspronkelijke fase 2. Mediaan over drie M5-bars -9 gepaarde successen bij high. Onderkant begrenst de afstand van de laagste tot de op één na laagste prijs op een halve mediane M5-breedte van het eerste UTC-uur. MT5 high 16/48, 35/50, 17/61, 49/57. Twee extra op 216 gepaarde starts verdwijnen volledig bij terugzetten van alleen 26 juni 2024. Extra onvolledige start in 2026. Normaal +2, extra kosten +1, vijf minuten vertraagd +4, andere bron high -1. Vaste blokken 8/14 zoals basis. Netto herstarts 2023 -478, 2025 +1196 USD, overige onvolledig. Geen vervanging of demo. Volgende stap: evalueer een andere tijdsindeling met een vaste handelsstart gekoppeld aan lokale beurstijd in plaats van alleen UTC. Test zomertijdwissels en gebruik uitsluitend informatie van gesloten candles.

De noemers zijn volledige simulaties van de 61 geplande starts per jaar. De gehandhaafde fase 2-signalen worden per kalenderdag gecombineerd met het nieuwe fase 1-plan. Wanneer de nieuwe berekening een signaal toevoegt of laat wegvallen, blijft de andere fase op die dag het eigen schema volgen. De regels veranderen alleen de openingsgrenzen in de signaalberekening, waarna het bestaande model ook de afgeleide indicatoren opnieuw berekent.

## Reproduceren

Gebruik dezelfde [prijsbestanden, aannames en software als 2887](../lab2887/README.md). Zet M5 op het pad van de originele MT5-export en werk in lab2893.

```bash
sha256sum -c vooraf.sha vervolg.sha
python3 test.py "$M5"
python3 controle.py
python3 vervolg.py "$M5"
python3 paren.py
python3 herstel.py "$M5"
```

[Paren](paren.csv) toont per jaar de veranderingen op gezamenlijk volledige starts. Losse orders hebben steeds een nieuw saldo van 10000 USD. De kolom met alle losse orders neemt nul voor ontbrekende orders in de vergelijking. Gebruik voor conclusies ook de gedeelde dagen. Dit is geen doorlopend rendement.

resultaat.csv en tweede.csv bevatten per regel bron, jaar, kosten, extra instapvertraging in minuten, variant, fase 1, beide fases, onvolledig, maximaal gepland risico in procenten, grensbreuken, netto bij opeenvolgende herstarts, uitslagen van de 61 starts, uitslagen van vaste blokken, aantal losse orders, gaten in de losse orders, aantal winstorders, opgeteld resultaat van de losse orders. Een vraagteken betekent onvolledig. Leeg netto betekent een onderbreking in de herstarts.

orders.csv en orders2.csv bevatten variant, datum, richting en resultaat per losse order op MT5 bij high. dagen.csv bevat bij Onderkant per dag de uitkomsten met en zonder de nieuwe regel op die dag als dit de uitkomsten wijzigt. De eerste controle telde de risico's van de herstelproeven bij de hoogste waarde van de hoofdtest. Na scheiding van de metingen is herstel.csv exact gelijk aan de bijbehorende regels van tweede.csv.

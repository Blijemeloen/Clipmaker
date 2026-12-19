# Ronde 2891 · voortijdig uitstappen in fase 1

### 2891 — Vervroegd sluiten in fase 1
Zie 03-Onderzoek/lab2891 op GitHub. Zeven tijdregels en zeven regels op basis van koersbeweging. Na een uur bij laag bereik en verlies zonder eerder 0,5R op het M5-slot uitgestapt geeft 11 minder complete gepaarde successen bij high. Bij een bewegingsdrempel van 1,25 stopafstand geeft Groot 27/61 in 2023 maar alle 11 extra successen komen uit eerder onvolledige starts, op de 48 volledige paren exact gelijk. In 2024 vier minder. Terug: high 16/48, 35/50, 19/61, 47/57. Netto +2 gepaard, normaal +6, vertraagd -1, extra kosten +3, andere prijsbron high -2. Op 887 gemeenschappelijke losse orders -972 USD verschil. Vaste blokken 7/14 tegen 8/14. Zwakste jaar 2023 met -481 USD herstarts. Geen vervanging, geen demo. Volgende stap: evalueer gevoeligheid voor handelsuren met gaten. Test een vooraf vastgelegde, verkorte sessie zonder gebruik van de kennis welke dagen ontbreken.

## Uitkomsten beoordelen

Per jaar zijn 61 starts gepland. De noemer is het aantal volledige simulaties. Vergelijk alleen dezelfde startdatums die voor beide varianten compleet zijn. Bij Groot in 2023 bleven 16 winnaars en 32 missers gelijk. Van de 13 starts zonder volledige referentie haalden er 11 het doel. De cijfers alleen geven geen uitsluitsel over de invloed van de ontbrekende koersen. Terug is gekozen na vergelijking van meerdere regels op eerder gebruikte gegevens.

## Reproduceren

Gebruik dezelfde [prijsbestanden, aannames en software als 2887](../lab2887/README.md). Zet M5 op het pad van de originele MT5-export en werk in lab2891.

```bash
sha256sum -c vooraf.sha vervolg.sha
python3 test.py "$M5"
python3 controle.py
python3 vervolg.py "$M5"
```

resultaat.csv en tweede.csv bevatten per regel bron, jaar, kosten, extra instapvertraging in minuten, variant, fase 1, beide fases, onvolledig, maximaal gepland risico in procenten, grensbreuken, netto bij opeenvolgende herstarts, uitslagen van de 61 starts, uitslagen van vaste blokken, aantal losse orders, gaten in de losse orders, aantal winstorders, opgeteld resultaat van de losse orders. Een vraagteken betekent onvolledig. Leeg netto betekent een onderbreking in de herstarts.

orders.csv en orders2.csv bevatten variant, datum, richting en resultaat per losse order met een vers saldo van 10000 op MT5 bij high. controle.py en vervolg.py tonen de jaarscores, uitkomst van niet-overlappende blokken, verschillen op gepaarde starts voor MT5 high, normaal, vertraagd, extra en de andere bron high. Daarna volgen het aantal gezamenlijke losse orders, gewijzigde uitkomsten, resultaatverschil en dat verschil zonder de beste dag. De oorspronkelijke VierLos-uitkomsten worden getoetst aan 2887.

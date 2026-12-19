# Wat veranderde er in 2025?

VierLos op MT5 behaalt 17/61 in 2025. De oude plannen voor fase 1 op dezelfde MT5-prijzen leveren 29/61 op. Alleen de plannen voor fase 2 wisselen levert 17/61 op. Hierbij omvat een plan ook de vooraf berekende indicatoren, de stopafstand via typical en het tijdstip. De uitvoeringskosten zijn vast. Het wisselen van bron is uitsluitend diagnostisch.

Op 15 september is de uitbraak op beide bronnen neerwaarts. De oude reeks draait naar koop omdat de drukste halfuren in de recentste tien dagen volgens de oude reeks veel eerder vallen. Eén afwijkend piekhalfuur in de voorgaande groep verandert de vergelijking van de middelste tijden. De nieuwe variant Onder gebruikt de vijfde in plaats van het gemiddelde van de vijfde en zesde gesorteerde tijd. In heel 2025 verandert dan één richting. Die ene dag verklaart alle twaalf extra successen. De starts overlappen.

| MT5 bij hogere kosten | 2023 | 2024 | 2025 | 2026 |
|---|---:|---:|---:|---:|
| VierLos | 16/48 | 33/50 | 17/61 | 50/58 |
| Onder | 13/48 | 34/50 | 29/61 | 44/54 |
| Boven | 16/48 | 33/50 | 23/61 | 49/58 |

Noemers zijn volledige pogingen van 61 geplande starts. Onder geeft acht extra successen op gezamenlijk volledige starts over alle jaren maar drie minder op de oude bron. Het saldo van opeenvolgende herstarts in 2023 daalt van -478 naar -1138 USD. De zes bevestigingsvarianten uit de eerste proef verliezen elk minstens vijf successen op vergelijkbare MT5-starts. Geen wijziging in de EA. Geen onafhankelijke bevestiging.

## Reproduceren

Zelfde omgeving, [M5-bestand en aannames als 2887](../lab2887/README.md). Start in deze map met het pad naar de M5-export in M5. De oude referentiereeks is eveneens vereist.

```bash
sha256sum -c vooraf.sha piek.sha
python3 test.py "$M5"
python3 diagnose.py "$M5"
python3 piek.py "$M5"
python3 invloed.py "$M5"
python3 controle.py
```

resultaat.csv, piek.csv en invloed.csv bevatten zonder kop bron, jaar, kosten, extra vertraging in minuten, variant, fase 1, beide fasen, onvolledig, maximaal gepland risico in procenten, grensbreuken, netto herstarts (leeg bij gaten) en uitkomsten per start (1, 0 of ?). De laatste twee worden lokaal gzip-gecomprimeerd. In invloed.csv betekent de datum achter een regel dat op die dag het standaardplan wordt hersteld. dagen.csv wisselt één plan naar de oude bron per proef. Minuten vanaf 00.00 UTC. controle.py toont na de jaarcijfers het verschil in successen op volledige paren voor MT5 high, normal, extra, high met vijf minuten vertraging en de oude reeks high.

# Ronde 2893 · openingsgrenzen in fase 1

De twee extra geslaagde starts in 2024 bij de variant Onderkant hangen af van 26 juni. De vaste blokken verbeteren niet. De EA blijft ongewijzigd.

[Methode en resultaten](03-Onderzoek/lab2893/) · [Gepaarde vergelijking](03-Onderzoek/lab2893/paren.csv)

# Ronde 2892 · sluitingstijden

Geen van de 21 varianten geeft een consistente verbetering. Bij sluiting om 20.00 UTC komen er twee successen bij op vergelijkbare starts met hogere kosten, maar bij normale kosten vallen er drie weg. De EA blijft ongewijzigd.

[Methode en resultaten](03-Onderzoek/lab2892/) · [Langere sessies](03-Onderzoek/lab2892/derde.csv)

# Ronde 2891 · eerder uitstappen in fase 1

De 14 nieuwe regels geven geen consistente verbetering. De schijnbare vooruitgang in 2023 bij variant Groot komt uitsluitend uit starts met ontbrekende referentieresultaten. De EA blijft ongewijzigd.

[Methode en resultaten](03-Onderzoek/lab2891/) · [Bewegingstest](03-Onderzoek/lab2891/tweede.csv)

# Ronde 2890 · winst beschermen bij achterstand

In 2025 haalt Achter 26 in plaats van 17 starts. Zonder de aanpassing op één dag blijven 20 successen over. De vaste blokken verbeteren niet. In 2023 blijven de opeenvolgende herstarts verliesgevend. Geen wijziging in de EA.

[Methode en resultaten](03-Onderzoek/lab2890/) · [Invloed per datum](03-Onderzoek/lab2890/effect.csv)

# Ronde 2889 · controle van de openingsuitbraak

De fase 2-variant AlleenB verbetert 2025 van 17 naar 25 van 61. De volledige winst hangt af van 21 oktober. In vaste perioden zonder overlap blijft de score 8 van 14 complete blokken. VierLos blijft de vergelijkingsbasis.

[Methode en resultaten](03-Onderzoek/lab2889/) · [Invloed per datum](03-Onderzoek/lab2889/invloed.csv)

# Ronde 2888 · gevoeligheid voor één handelsdag

De stijging van 17 naar 29 geslaagde starts in 2025 bij variant Onder komt volledig door 15 september. In 2023 en 2026 daalt het aantal successen. VierLos blijft de vergelijkingsbasis. De volgende controle beoordeelt unieke handelsdagen en niet-overlappende periodes.

[Resultaten en testcode](03-Onderzoek/lab2888/) · [Effect per dag](03-Onderzoek/lab2888/dagen.csv)

# Ronde 2887 · VierLos op MT5 M5

De nieuwe vijfminutenexport geeft 116 geslaagde starts op 217 volledig beoordeelbare pogingen, tegen 130 op de oude reeks voor dezelfde starts. Er zijn 27 onvolledige pogingen. Onderzoek vooral het verschil in 2025. De EA blijft ongewijzigd.

[Methode en bronbestand](03-Onderzoek/lab2887/) · [Resultaten](03-Onderzoek/lab2887/resultaat.csv) · [Per start](03-Onderzoek/lab2887/starts.csv)

# Ronde 2886 · MT5-kwartierexport

De aangeleverde goudprijzen bevatten M15, M30 en H1. De aangepaste M15-versie van VierLos haalt bij hogere kosten beide fasen bij 71 van 217 beoordeelbare starts. Bij 27 andere starts ontbreken koersen tijdens een order. Voor een exacte hertest van de M5-strategie is de vijfminutenexport nodig.

[Onderzoek en methode](03-Onderzoek/lab2886/) · [Resultaten](03-Onderzoek/lab2886/resultaat.csv) · [Per start](03-Onderzoek/lab2886/starts.csv)

# Team van Wijk · fase 2 in onderzoek

## Rondes 2883 en 2884

VierLos maakt de positie kleiner als het doel van fase 2 dichtbij is. Het is een proef. De EA blijft ongewijzigd.

| Jaar | Fase 1 gehaald | Beide met MeeBLos | Beide met VierLos | Doel |
|---|---:|---:|---:|---:|
| 2023 | 32 | 25 | 25 | 55 |
| 2024 | 46 | 44 | 44 | 55 |
| 2025 | 38 | 33 | 33 | 55 |
| 2026 | 55 | 51 | 52 | 55 |

Per jaar 61 starts bij hogere kosten, samen maximaal 90 kalenderdagen. Gepland risico maximaal 0,80%. Van 171 starts die fase 1 halen komen er 154 door fase 2. Het enige extra succes zit in 2026. Bij vijf minuten extra vertraging halen beide varianten 125 van 244 starts. Dezelfde historische prijzen en overlappende periodes beperken de bewijskracht. Geen demobevestiging.

[Logboek en instructies](03-Onderzoek/Team-van-Wijk-onderzoek.md) · [Instap en winstdoel](03-Onderzoek/lab2883/) · [Risico bij doel](03-Onderzoek/lab2884/) · [Resultaten](03-Onderzoek/lab2884/resultaat.csv)

## Analyse van de 17 mislukte tweede fases

Bij 12 starts kwamen minstens zes verliezen op rij voor. Bij 9 starts bleef op enig moment te weinig ruimte voor het minimumvolume. Deze groepen overlappen. Bij 2 starts bleven na de eerste fase minder dan vier kalenderdagen over. [Details per start](03-Onderzoek/lab2884/uitval.csv) zijn opnieuw te berekenen vanuit lab2884 met `python3 uitval.py`.

Ronde 2885 test tijdelijk minder risico na een verliesreeks. [Onderzoeksopzet](03-Onderzoek/lab2885/ontwerp.txt)

## Uitkomst ronde 2885

Na twee, drie of vier verliezen de inzet halveren leverde 130, 148 of 147 successen op. Eén signaal overslaan na drie verliezen gaf 145. VierLos blijft de vergelijkingsbasis met 154 van 244. [Alle uitkomsten](03-Onderzoek/lab2885/resultaat.csv)

Volgende proef is winst beschermen tijdens een sterke order in fase 2. Het doel van 55 per jaar vereist ook verbetering van fase 1.
# Team van Wijk

| Map | Inhoud |
| --- | --- |
| 01-Computer | V27.33 met logboek, lokale website, Windows-brug en TeamVanWijk.mq5 2.20 |
| 02-Telefoon | Telefoonmap uit V27.3, Windows-monitor en Android 0.4 als APK |
| 02-Telefoon/archief | Oudere broncode voor Android 0.3 en Expo 0.2. Hiermee bouw je geen identieke 0.4 APK. |
| 03-Onderzoek | Onderzoekslogboek, geselecteerde resultaten en reproduceerbare simulatie van ronde 2882 |

## Starten

Lees de handleidingen in beide mappen. Begin met een demoaccount en schakel automatisch handelen uit. De telefoonhandleiding hoort bij een eerdere EA-versie. Gebruik voor V27.33 de EA in 01-Computer. De combinatie is hier niet op Windows of bij een broker getest.

Bewaar sleutels, rekeninggegevens, lokale instellingen en prijsbestanden privé. Deel geen logbestanden met persoonlijke gegevens.

## Onderzoek

Het huidige onderzoek richt zich op 2023 en later. Het logboek bevat ook eerdere onderzoeken. MeeBLos is alleen een simulatie en is niet automatisch ingeschakeld in de EA. De starts overlappen en de doelstelling is nog niet gehaald.

De lokale marktgegevens zijn niet opgenomen. Controleer de SHA-256-waarden in lab2840/prijzen.sha. Plaats de bijbehorende bestanden in 03-Onderzoek/lab2717/data.csv en 03-Onderzoek/lab2727/ticks.csv. Voer met Node.js 22+ en Python 3 in Bash vanuit de projectmap uit.

```bash
cd 03-Onderzoek/lab2882
sha256sum -c vooraf.sha ../lab2840/prijzen.sha
set -o pipefail
node run.cjs | python3 audit.py
python3 check.py
```

De test herschrijft de resultaten van ronde 2882. Hij plaatst geen orders.

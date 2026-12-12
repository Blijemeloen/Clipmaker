# ClipMaker pipeline (Windows)

Je geeft een YouTube-link. Het script downloadt de video, zoekt de beste momenten
en maakt daar verticale clips (9:16) van 30–60 seconden met ondertitels van.
De clips komen in `pipeline\output\<videotitel>\`.

Deze map staat los van de website: aan de bestanden in de hoofdmap verandert niets.

## Eenmalig installeren

1. Installeer **Python 3.11 of 3.12** en **ffmpeg**. Dat kan in PowerShell of de opdrachtprompt:
   ```
   winget install Python.Python.3.12
   winget install Gyan.FFmpeg
   ```
   Sluit het venster daarna en open een nieuw venster.
2. Dubbelklik op **`setup.bat`** in deze map. Het script maakt een virtuele omgeving (`.venv`)
   en installeert yt-dlp, faster-whisper, numpy en OpenCV.

## Starten

- **Makkelijkst:** dubbelklik op **`maak-clips.bat`**, plak de YouTube-link en druk op Enter.
- **Met opties**, vanuit een opdrachtprompt in deze map (zet de link tussen aanhalingstekens):
  ```
  maak-clips.bat "https://www.youtube.com/watch?v=XXXX" -n 8 --taal nl --modus blur
  ```

De eerste keer downloadt Whisper het spraakmodel (ongeveer 500 MB voor `small`).
Bij een volgende run met dezelfde video worden de download en de transcriptie
uit `pipeline\work\` hergebruikt.

| Optie | Betekenis | Standaard |
|---|---|---|
| `-n`, `--aantal` | aantal clips | 5 |
| `--min` / `--max` | cliplengte in seconden | 30 / 60 |
| `--taal` | taal van de video, bijvoorbeeld `nl` of `en` | automatisch |
| `--model` | Whisper-model: `tiny`, `base`, `small`, `medium`, `large-v3` | `small` |
| `--modus` | `crop`: inzoomen op het gezicht. `blur`: het hele beeld met een wazige achtergrond | `crop` |
| `--hoofdletters` | ondertitels in HOOFDLETTERS | uit |
| `--uitvoer` | map voor de clips | `pipeline\output` |

## Hoe het werkt

1. **Download** met yt-dlp (maximaal 1080p, mp4).
2. **Transcriptie** met faster-whisper, inclusief de tijd van elk woord.
3. **Beste momenten:** het script geeft elk stuk van 30–60 seconden een score. Het kijkt naar
   YouTube's grafiek "meest teruggekeken" (als die er is), het geluidsvolume, hoeveel er
   gesproken wordt en of het fragment met een sterke hook begint. Clips beginnen en eindigen
   op het einde van een zin.
4. **Knippen** met ffmpeg naar 1080×1920. Daarbij worden korte ondertitels van 1 tot 3 woorden in het beeld gebrand.

In de map met clips staat ook `clips.json`, met per clip de tijden, de score en de tekst.

## Problemen

- **"ffmpeg niet gevonden":** installeer ffmpeg met `winget install Gyan.FFmpeg` en open een nieuw venster.
- **Het gaat traag:** gebruik `--model base` of `--model tiny`. Op een computer zonder NVIDIA-videokaart
  duurt de transcriptie ongeveer even lang als de video zelf, of langer.
- **De download mislukt:** werk yt-dlp bij met `.venv\Scripts\python -m pip install -U yt-dlp`.

Gebruik dit alleen voor video's waarvan je de rechten hebt, zoals je eigen video's.

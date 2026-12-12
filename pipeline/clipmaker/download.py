"""Stap 1: YouTube-video downloaden met yt-dlp.

De video wordt als ``<workdir>/<id>.mp4`` opgeslagen (max. 1080p, video+audio
samengevoegd tot mp4), met daarnaast een klein ``<id>.info.json`` bestand met
titel, duur en de 'meest teruggekeken'-heatmap. Bestaan beide bestanden al,
dan wordt de download overgeslagen (cache).
"""

from __future__ import annotations

import json
import os
import re
import shutil
import unicodedata
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from clipmaker.models import HeatPoint, VideoInfo

FORMAT = "bv*[height<=1080][ext=mp4]+ba[ext=m4a]/bv*[height<=1080]+ba/b[height<=1080]/b"

_VIDEO_ID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")
_WATCH_HOSTS = {"youtube.com", "www.youtube.com", "m.youtube.com"}
_SHORT_HOSTS = {"youtu.be", "www.youtu.be"}

_FORBIDDEN_CHARS_RE = re.compile(r'[<>:"/\\|?*\x00-\x1f\x7f]')
_WINDOWS_RESERVED = (
    {"CON", "PRN", "AUX", "NUL"}
    | {f"COM{i}" for i in range(1, 10)}
    | {f"LPT{i}" for i in range(1, 10)}
)

_INVALID_URL_MSG = (
    "Ongeldige YouTube-link: {url!r}. Gebruik een link zoals "
    "https://www.youtube.com/watch?v=..., https://youtu.be/... of "
    "https://www.youtube.com/shorts/..."
)
_FFMPEG_MISSING_MSG = (
    "ffmpeg is niet gevonden op het PATH. Dit is nodig om video en audio samen "
    "te voegen. Installeer het met: winget install Gyan.FFmpeg  (open daarna "
    "een nieuw terminalvenster)."
)


def extract_video_id(url: str) -> str | None:
    """Haal het 11-tekens video-ID uit een YouTube-link.

    Ondersteund: ``youtube.com/watch?v=ID``, ``m.youtube.com/watch?v=ID``,
    ``youtube.com/shorts/ID`` en ``youtu.be/ID`` (alleen http/https).
    Geeft ``None`` terug als de link niet herkend wordt.
    """
    if not isinstance(url, str):
        return None
    url = url.strip()
    if not url:
        return None
    try:
        parsed = urlparse(url)
    except ValueError:
        return None
    if parsed.scheme.lower() not in ("http", "https"):
        return None
    host = (parsed.hostname or "").lower()
    parts = [p for p in parsed.path.split("/") if p]

    candidate: str | None = None
    if host in _WATCH_HOSTS:
        if parts == ["watch"]:
            values = parse_qs(parsed.query).get("v")
            candidate = values[0] if values else None
        elif len(parts) >= 2 and parts[0] == "shorts":
            candidate = parts[1]
    elif host in _SHORT_HOSTS:
        if len(parts) >= 1:
            candidate = parts[0]

    if candidate and _VIDEO_ID_RE.match(candidate):
        return candidate
    return None


def validate_url(url: str) -> str:
    """Controleer de link en geef het video-ID terug; anders ``ValueError``."""
    video_id = extract_video_id(url)
    if video_id is None:
        raise ValueError(_INVALID_URL_MSG.format(url=url))
    return video_id


def safe_filename(title: str, max_len: int = 60) -> str:
    """Maak van een videotitel een veilige Windows-bestandsnaam (zonder extensie).

    Verwijdert verboden tekens (``<>:"/\\|?*``), stuurtekens en punten/spaties
    aan het eind, vermijdt gereserveerde namen (CON, NUL, COM1, ...) en kort in
    tot ``max_len`` tekens. Valt terug op ``"video"`` als er niets overblijft.
    """
    if not isinstance(title, str):
        title = "" if title is None else str(title)
    name = unicodedata.normalize("NFC", title)
    # Stuurtekens (Cc, bv. tab/newline) worden een spatie; onzichtbare
    # opmaaktekens (Cf, bv. zero-width space) verdwijnen.
    name = "".join(
        " " if unicodedata.category(ch) == "Cc" else ch
        for ch in name
        if unicodedata.category(ch) != "Cf"
    )
    name = _FORBIDDEN_CHARS_RE.sub(" ", name)
    name = re.sub(r"\s+", " ", name).strip()
    if max_len > 0:
        name = name[:max_len]
    name = name.rstrip(" .").lstrip(" ")
    if not name:
        return "video"
    stem = name.split(".", 1)[0].strip().upper()
    if stem in _WINDOWS_RESERVED:
        name = f"_{name}"
        if max_len > 0 and len(name) > max_len:
            name = name[:max_len].rstrip(" .")
    return name or "video"


def parse_heatmap(raw: object) -> list[HeatPoint]:
    """Zet yt-dlp's ``heatmap``-veld om naar een lijst ``HeatPoint``.

    Verwacht een lijst dicts met ``start_time``/``end_time``/``value``
    (of ``start``/``end``/``value`` uit onze eigen cache). Ongeldige punten
    worden overgeslagen; ontbreekt het veld, dan komt er een lege lijst uit.
    """
    if not isinstance(raw, list):
        return []
    points: list[HeatPoint] = []
    for item in raw:
        if not isinstance(item, dict):
            continue
        start = item.get("start_time", item.get("start"))
        end = item.get("end_time", item.get("end"))
        value = item.get("value")
        try:
            start_f, end_f, value_f = float(start), float(end), float(value)
        except (TypeError, ValueError):
            continue
        if end_f < start_f:
            continue
        points.append(HeatPoint(start=start_f, end=end_f, value=value_f))
    points.sort(key=lambda p: p.start)
    return points


def _info_path(workdir: Path, video_id: str) -> Path:
    return workdir / f"{video_id}.info.json"


def _video_path(workdir: Path, video_id: str) -> Path:
    return workdir / f"{video_id}.mp4"


def _load_cached(workdir: Path, video_id: str) -> VideoInfo | None:
    """Lees een eerdere download uit de cache, of ``None`` als die er niet (goed) is."""
    video = _video_path(workdir, video_id)
    info_file = _info_path(workdir, video_id)
    if not (video.is_file() and info_file.is_file()):
        return None
    try:
        data = json.loads(info_file.read_text(encoding="utf-8"))
        if not isinstance(data, dict):
            return None
        return VideoInfo(
            video_id=str(data.get("id") or video_id),
            title=str(data.get("title") or ""),
            duration=float(data.get("duration") or 0.0),
            path=video,
            heatmap=parse_heatmap(data.get("heatmap")),
        )
    except (OSError, ValueError, TypeError):
        return None


def _write_info(workdir: Path, info: VideoInfo) -> None:
    data = {
        "id": info.video_id,
        "title": info.title,
        "duration": info.duration,
        "heatmap": [
            {"start": p.start, "end": p.end, "value": p.value} for p in info.heatmap
        ],
    }
    target = _info_path(workdir, info.video_id)
    tmp = target.with_name(target.name + ".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(tmp, target)


def build_ydl_options(video_id: str, workdir: Path) -> dict:
    """Opties voor ``yt_dlp.YoutubeDL`` (los gehouden zodat het testbaar is)."""
    return {
        "format": FORMAT,
        "merge_output_format": "mp4",
        "noplaylist": True,
        "paths": {"home": str(workdir)},
        "outtmpl": f"{video_id}.%(ext)s",
        # Zorgt dat ook een losse (niet-mp4) fallback-stream als mp4 eindigt.
        "postprocessors": [{"key": "FFmpegVideoRemuxer", "preferedformat": "mp4"}],
        "overwrites": True,
        "retries": 5,
        "fragment_retries": 5,
    }


def download(url: str, workdir: Path) -> VideoInfo:
    """Download de YouTube-video naar ``workdir`` en geef de ``VideoInfo`` terug.

    Gooit ``ValueError`` bij een ongeldige link en ``RuntimeError`` als ffmpeg
    ontbreekt of de download mislukt.
    """
    video_id = validate_url(url)
    workdir = Path(workdir)
    workdir.mkdir(parents=True, exist_ok=True)

    cached = _load_cached(workdir, video_id)
    if cached is not None:
        print(f"Video al gedownload, cache gebruikt: {cached.path}")
        return cached

    if shutil.which("ffmpeg") is None:
        raise RuntimeError(_FFMPEG_MISSING_MSG)

    try:
        import yt_dlp  # noqa: PLC0415 - bewust lazy, tests hebben geen netwerk
    except ImportError as exc:
        raise RuntimeError(
            "yt-dlp is niet geinstalleerd. Installeer het met: "
            "python -m pip install -r requirements.txt"
        ) from exc

    print(f"Video downloaden: {video_id} ...")
    try:
        with yt_dlp.YoutubeDL(build_ydl_options(video_id, workdir)) as ydl:
            raw = ydl.extract_info(url, download=True)
    except Exception as exc:  # yt-dlp gooit diverse fouttypes
        raise RuntimeError(f"Downloaden van de video is mislukt: {exc}") from exc

    if not isinstance(raw, dict):
        raise RuntimeError("yt-dlp gaf geen video-informatie terug.")

    video = _video_path(workdir, video_id)
    if not video.is_file():
        raise RuntimeError(
            f"Download leek te lukken, maar {video.name} is niet gevonden in {workdir}."
        )

    info = VideoInfo(
        video_id=video_id,
        title=str(raw.get("title") or ""),
        duration=float(raw.get("duration") or 0.0),
        path=video,
        heatmap=parse_heatmap(raw.get("heatmap")),
    )
    _write_info(workdir, info)
    print(f"Klaar: {info.title or video_id} ({info.duration:.0f} s)")
    return info

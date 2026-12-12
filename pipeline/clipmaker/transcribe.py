"""Stap 2: video transcriberen met faster-whisper (inclusief woord-tijden).

Het resultaat wordt als JSON gecachet; bestaat het cachebestand al, dan wordt
het model niet geladen en komt het transcript direct uit de cache.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any, Iterable

from clipmaker.models import Segment, Word, segments_from_json, segments_to_json


def _convert(raw_segments: Iterable[Any]) -> list[Segment]:
    """Zet faster-whisper-segmenten om naar ``Segment``/``Word``.

    Werkt met elk object dat ``.start``, ``.end``, ``.text`` en ``.words``
    heeft (woorden met ``.start``, ``.end``, ``.word``). Tekst wordt gestript;
    lege segmenten en lege woorden worden overgeslagen.
    """
    out: list[Segment] = []
    for raw in raw_segments:
        text = (getattr(raw, "text", "") or "").strip()
        if not text:
            continue
        words: list[Word] = []
        for w in getattr(raw, "words", None) or []:
            word_text = (getattr(w, "word", "") or "").strip()
            if not word_text:
                continue
            words.append(
                Word(start=round(float(w.start), 3), end=round(float(w.end), 3), text=word_text)
            )
        out.append(
            Segment(
                start=round(float(raw.start), 3),
                end=round(float(raw.end), 3),
                text=text,
                words=words,
            )
        )
    return out


def _load_cache(cache_path: Path) -> list[Segment] | None:
    try:
        data = json.loads(cache_path.read_text(encoding="utf-8"))
        return segments_from_json(data)
    except (OSError, ValueError, KeyError, TypeError) as exc:
        print(f"Waarschuwing: transcript-cache onleesbaar ({exc}); opnieuw transcriberen.")
        return None


def _write_cache(cache_path: Path, segments: list[Segment]) -> None:
    cache_path.parent.mkdir(parents=True, exist_ok=True)
    tmp = cache_path.with_name(cache_path.name + ".tmp")
    tmp.write_text(
        json.dumps(segments_to_json(segments), ensure_ascii=False, indent=1),
        encoding="utf-8",
    )
    os.replace(tmp, cache_path)


def _load_model(model_size: str, device: str):
    from faster_whisper import WhisperModel  # noqa: PLC0415 - lazy import

    return WhisperModel(model_size, device=device, compute_type="int8")


def _collect(segment_iter: Iterable[Any], duration: float) -> list[Any]:
    """Loop door de (lazy) segmenten en toon de voortgang in procenten."""
    collected: list[Any] = []
    last_pct = -1
    for seg in segment_iter:
        collected.append(seg)
        if duration > 0:
            pct = min(100, int(float(seg.end) / duration * 100))
            if pct != last_pct:
                print(f"\rTranscriberen... {pct:3d}%", end="", flush=True)
                last_pct = pct
    print("\rTranscriberen... 100%", flush=True)
    return collected


def _run(model: Any, video_path: Path, language: str | None) -> list[Any]:
    segment_iter, info = model.transcribe(
        str(video_path),
        language=language,
        word_timestamps=True,
        vad_filter=True,
    )
    duration = float(getattr(info, "duration", 0.0) or 0.0)
    detected = getattr(info, "language", None)
    if detected and not language:
        print(f"Gedetecteerde taal: {detected}")
    return _collect(segment_iter, duration)


def transcribe(
    video_path: Path,
    cache_path: Path,
    model_size: str = "small",
    language: str | None = None,
) -> list[Segment]:
    """Transcribeer ``video_path`` naar segmenten met woord-tijden.

    Gebruikt ``cache_path`` als cache (JSON, utf-8). Probeert eerst
    ``device="auto"`` (GPU indien beschikbaar) en valt bij een fout terug op
    de CPU. ``language`` is bijv. ``"nl"`` of ``None`` voor automatische detectie.
    """
    video_path = Path(video_path)
    cache_path = Path(cache_path)

    if cache_path.is_file():
        cached = _load_cache(cache_path)
        if cached is not None:
            print(f"Transcript uit cache: {cache_path}")
            return cached

    if not video_path.is_file():
        raise FileNotFoundError(f"Videobestand niet gevonden: {video_path}")

    try:
        import faster_whisper  # noqa: F401, PLC0415 - alleen beschikbaarheid checken
    except ImportError as exc:
        raise RuntimeError(
            "faster-whisper is niet geinstalleerd. Installeer het met: "
            "python -m pip install -r requirements.txt"
        ) from exc

    print(f"Whisper-model '{model_size}' laden...")
    try:
        model = _load_model(model_size, "auto")
        raw = _run(model, video_path, language)
    except Exception as exc:  # bv. ontbrekende CUDA/cuDNN-DLL's op Windows
        print(f"\nGPU/auto lukte niet ({exc}); opnieuw proberen op de CPU...")
        model = _load_model(model_size, "cpu")
        raw = _run(model, video_path, language)

    segments = _convert(raw)
    _write_cache(cache_path, segments)
    print(f"Transcript klaar: {len(segments)} segmenten -> {cache_path}")
    return segments

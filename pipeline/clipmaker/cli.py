"""Opdrachtregel: YouTube-link -> verticale clips met ondertitels.

Gebruik:
    python -m clipmaker "https://www.youtube.com/watch?v=..." [opties]
Zonder link vraagt het script er zelf om.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from clipmaker import download, highlights, render, subtitles, transcribe
from clipmaker.models import Moment

BASE_DIR = Path(__file__).resolve().parent.parent  # de map pipeline/


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="clipmaker",
        description="Maak verticale clips (9:16) met ondertitels van een YouTube-video.",
    )
    p.add_argument("url", nargs="?", help="YouTube-link (laat leeg om erom gevraagd te worden)")
    p.add_argument("-n", "--aantal", type=int, default=5, help="aantal clips (standaard 5)")
    p.add_argument("--min", dest="min_len", type=float, default=30.0, help="minimale cliplengte in s (30)")
    p.add_argument("--max", dest="max_len", type=float, default=60.0, help="maximale cliplengte in s (60)")
    p.add_argument(
        "--model",
        default="small",
        help="Whisper-model: tiny, base, small, medium, large-v3 (groter = beter maar trager)",
    )
    p.add_argument("--taal", default=None, help="taalcode zoals nl of en (standaard: automatisch)")
    p.add_argument(
        "--modus",
        choices=["crop", "blur"],
        default="crop",
        help="crop = inzoomen op het gezicht, blur = hele beeld met wazige achtergrond",
    )
    p.add_argument("--hoofdletters", action="store_true", help="ondertitels in HOOFDLETTERS")
    p.add_argument("--uitvoer", type=Path, default=BASE_DIR / "output", help="map voor de clips")
    p.add_argument("--werkmap", type=Path, default=BASE_DIR / "work", help="map voor downloads/cache")
    return p


def validate_args(args: argparse.Namespace) -> None:
    if not 1 <= args.aantal <= 50:
        raise ValueError("--aantal moet tussen 1 en 50 liggen.")
    if not 5 <= args.min_len <= args.max_len <= 180:
        raise ValueError("Zorg dat 5 <= --min <= --max <= 180 seconden.")


def _fmt(t: float) -> str:
    m, s = divmod(int(t), 60)
    h, m = divmod(m, 60)
    return f"{h}:{m:02d}:{s:02d}" if h else f"{m}:{s:02d}"


def run(args: argparse.Namespace) -> int:
    validate_args(args)
    url = (args.url or input("Plak de YouTube-link en druk op Enter: ")).strip().strip('"')

    render.find_ffmpeg()  # stopt meteen met een duidelijke melding als ffmpeg ontbreekt

    print("\n[1/4] Video downloaden...")
    workroot = args.werkmap.resolve()
    workroot.mkdir(parents=True, exist_ok=True)
    info = download.download(url, workroot)
    workdir = workroot / info.video_id
    workdir.mkdir(parents=True, exist_ok=True)
    print(f"      {info.title} ({_fmt(info.duration)})")

    print(f"\n[2/4] Spraak herkennen met Whisper ({args.model})... dit kan even duren.")
    cache = workdir / f"transcript_{args.model}_{args.taal or 'auto'}.json"
    segments = transcribe.transcribe(info.path, cache, model_size=args.model, language=args.taal)
    print(f"      {len(segments)} zinnen gevonden.")

    print("\n[3/4] Beste momenten zoeken...")
    energy = highlights.audio_energy(info.path)
    moments: list[Moment] = highlights.find_moments(
        segments,
        info.duration,
        heatmap=info.heatmap,
        energy=energy,
        count=args.aantal,
        min_len=args.min_len,
        max_len=args.max_len,
    )
    if not moments:
        print("Geen geschikte momenten gevonden (is de video korter dan de minimale cliplengte?).")
        return 1
    for i, m in enumerate(moments, 1):
        print(f"      #{i}  {_fmt(m.start)}-{_fmt(m.end)}  score {m.score:.2f}  {m.reason}")

    outdir = (args.uitvoer / download.safe_filename(info.title)).resolve()
    outdir.mkdir(parents=True, exist_ok=True)
    print(f"\n[4/4] Clips maken in: {outdir}")

    results = []
    for i, m in enumerate(moments, 1):
        name = f"clip_{i:02d}"
        words = subtitles.words_in_range(segments, m.start, m.end)
        captions = subtitles.build_captions(words, m.start)
        if args.hoofdletters:
            captions = [(a, b, t.upper()) for a, b, t in captions]
        ass_path = workdir / f"{name}.ass"
        subtitles.write_ass(captions, ass_path)

        center = None
        if args.modus == "crop":
            center = render.face_center_x(info.path, m.start, m.end)
        label = download.safe_filename(m.title, max_len=40) if m.title else ""
        out_path = outdir / (f"{name} - {label}.mp4" if label else f"{name}.mp4")
        print(f"      {name}: {_fmt(m.start)}-{_fmt(m.end)} ({m.duration:.0f}s) ...", flush=True)
        render.render_clip(
            info.path,
            m.start,
            m.end,
            ass_path if captions else None,
            out_path,
            mode=args.modus,
            center_x=center,
        )
        results.append({"bestand": out_path.name, **m.to_dict(), "tekst": " ".join(w.text for w in words)})

    meta = {"bron": url, "titel": info.title, "video_id": info.video_id, "clips": results}
    (outdir / "clips.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\nKlaar! {len(results)} clips staan in:\n  {outdir}")
    return 0


def main(argv: list[str] | None = None) -> int:
    # Windows-console kan niet alle tekens (emoji in titels) tonen: vervang i.p.v. crashen.
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(errors="replace")
        except (AttributeError, ValueError):
            pass
    args = build_parser().parse_args(argv)
    try:
        return run(args)
    except KeyboardInterrupt:
        print("\nAfgebroken.")
        return 130
    except (ValueError, RuntimeError, OSError) as exc:
        print(f"\nFout: {exc}", file=sys.stderr)
        return 1
    except Exception as exc:  # bv. yt-dlp DownloadError: toon een leesbare melding
        print(f"\nOnverwachte fout ({type(exc).__name__}): {exc}", file=sys.stderr)
        return 1

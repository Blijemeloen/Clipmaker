"""Ondertitels: woorden selecteren, korte TikTok-achtige captions bouwen en als ASS wegschrijven.

Alle tijden in de invoer zijn seconden t.o.v. het begin van de bronvideo; de captions
die ``build_captions`` teruggeeft zijn relatief t.o.v. het begin van de clip (>= 0).
"""

from __future__ import annotations

from pathlib import Path

from .models import Segment, Word

Caption = tuple[float, float, str]

# Tekens waarna een caption-chunk altijd wordt afgesloten.
_BREAK_PUNCT = ".,!?;:…"
# Minimale duur van een caption (s) zodat niets "wegflitst".
_MIN_DURATION = 0.05

DEFAULT_STYLE: dict[str, object] = {
    "Name": "Default",
    "Fontname": "Arial",
    "Fontsize": 80,
    "PrimaryColour": "&H00FFFFFF",  # wit
    "SecondaryColour": "&H000000FF",
    "OutlineColour": "&H00000000",  # zwart
    "BackColour": "&H80000000",  # halfdoorzichtige schaduw
    "Bold": -1,
    "Italic": 0,
    "Underline": 0,
    "StrikeOut": 0,
    "ScaleX": 100,
    "ScaleY": 100,
    "Spacing": 0,
    "Angle": 0,
    "BorderStyle": 1,
    "Outline": 6,
    "Shadow": 2,
    "Alignment": 2,  # onder-midden
    "MarginL": 60,
    "MarginR": 60,
    "MarginV": 350,  # onderste derde, boven de TikTok-interface
    "Encoding": 1,
}

_STYLE_FIELDS = list(DEFAULT_STYLE.keys())
POP_EFFECT = r"{\fscx80\fscy80\t(0,80,\fscx100\fscy100)}"


def words_in_range(segments: list[Segment], start: float, end: float) -> list[Word]:
    """Geef alle woorden die (deels) binnen [start, end] vallen, gesorteerd op tijd.

    Segmenten zonder woord-tijdstempels worden opgesplitst in pseudo-woorden die
    gelijkmatig over de duur van het segment verdeeld worden.
    """
    if end < start:
        raise ValueError(f"Ongeldig bereik: einde ({end}) ligt voor begin ({start}).")
    out: list[Word] = []
    for seg in segments:
        if seg.end < start or seg.start > end:
            continue
        words = seg.words if seg.words else _pseudo_words(seg)
        for w in words:
            text = (w.text or "").strip()
            if not text:
                continue
            if _overlaps(w.start, w.end, start, end):
                out.append(Word(start=float(w.start), end=float(w.end), text=text))
    out.sort(key=lambda w: (w.start, w.end))
    return out


def _overlaps(w_start: float, w_end: float, start: float, end: float) -> bool:
    if w_end < w_start:
        w_end = w_start
    if w_end == w_start:  # woord zonder duur: telt als het binnen het bereik ligt
        return start <= w_start <= end
    return w_end > start and w_start < end


def _pseudo_words(seg: Segment) -> list[Word]:
    tokens = (seg.text or "").split()
    if not tokens:
        return []
    duration = max(0.0, seg.end - seg.start)
    step = duration / len(tokens)
    return [
        Word(start=seg.start + i * step, end=seg.start + (i + 1) * step, text=tok)
        for i, tok in enumerate(tokens)
    ]


def build_captions(
    words: list[Word],
    clip_start: float,
    max_words: int = 3,
    max_chars: int = 18,
    max_gap: float = 0.6,
    hold: float = 0.8,
    clip_end: float | None = None,
) -> list[Caption]:
    """Groepeer woorden in korte caption-chunks ``(start, eind, tekst)``.

    - tijden zijn relatief t.o.v. ``clip_start`` en nooit negatief;
    - een chunk wordt afgesloten na leestekens, bij een stilte > ``max_gap``,
      of als ``max_words`` / ``max_chars`` overschreden zou worden;
    - een chunk blijft staan tot de volgende begint, maar maximaal ``hold``
      seconden na het laatste woord;
    - chunks overlappen nooit; met ``clip_end`` wordt alles afgekapt op de cliplengte.
    """
    if max_words < 1 or max_chars < 1:
        raise ValueError("max_words en max_chars moeten minimaal 1 zijn.")
    limit = None if clip_end is None else max(0.0, clip_end - clip_start)

    rel: list[Word] = []
    for w in sorted(words, key=lambda w: (w.start, w.end)):
        text = " ".join((w.text or "").split())
        if not text:
            continue
        rel_end = w.end - clip_start
        if rel_end < 0 or (rel_end == 0 and w.end > w.start):
            continue  # woord eindigt voor het begin van de clip
        s = max(0.0, w.start - clip_start)
        e = max(s, rel_end)
        if limit is not None and s >= limit:
            continue
        rel.append(Word(start=s, end=e, text=text))

    chunks: list[list[Word]] = []
    current: list[Word] = []
    for w in rel:
        if current:
            joined = " ".join(x.text for x in current + [w])
            gap = w.start - current[-1].end
            if len(current) >= max_words or len(joined) > max_chars or gap > max_gap:
                chunks.append(current)
                current = []
        current.append(w)
        if w.text.rstrip("\"')»”’")[-1:] in tuple(_BREAK_PUNCT):
            chunks.append(current)
            current = []
    if current:
        chunks.append(current)

    captions: list[Caption] = []
    for i, chunk in enumerate(chunks):
        start = chunk[0].start
        last_end = max(x.end for x in chunk)
        end = last_end + hold
        if i + 1 < len(chunks):
            end = min(end, chunks[i + 1][0].start)
        captions.append((start, end, " ".join(x.text for x in chunk)))

    return _fix_timing(captions, limit)


def _fix_timing(captions: list[Caption], limit: float | None) -> list[Caption]:
    """Zorg voor oplopende, niet-overlappende tijden met een minimale duur."""
    out: list[Caption] = []
    prev_end = 0.0
    for start, end, text in captions:
        start = max(start, prev_end)
        end = max(end, start + _MIN_DURATION)
        if limit is not None:
            if start >= limit:
                break
            end = min(end, limit)
        out.append((round(start, 3), round(end, 3), text))
        prev_end = end
    return out


def escape_ass_text(text: str) -> str:
    r"""Maak tekst veilig voor een ASS Dialogue-regel (libass).

    ``{``/``}`` worden ``\{``/``\}``; een losse backslash krijgt een onzichtbare
    word-joiner erachter zodat ``\N``, ``\n`` of ``\h`` geen opmaakcode worden;
    regeleinden worden spaties.
    """
    text = text.replace("\r\n", " ").replace("\r", " ").replace("\n", " ")
    text = text.replace("\\", "\\⁠")
    text = text.replace("{", "\\{").replace("}", "\\}")
    return text


def format_ass_time(seconds: float) -> str:
    """Formatteer seconden als ASS-tijd ``H:MM:SS.cc``."""
    cs = int(round(max(0.0, seconds) * 100))
    h, rem = divmod(cs, 360000)
    m, rem = divmod(rem, 6000)
    s, cs = divmod(rem, 100)
    return f"{h}:{m:02d}:{s:02d}.{cs:02d}"


def build_ass(
    captions: list[Caption],
    width: int = 1080,
    height: int = 1920,
    style: dict | None = None,
    uppercase: bool = False,
    pop: bool = True,
) -> str:
    """Bouw de volledige ASS-inhoud als string (zie ``write_ass``)."""
    merged = dict(DEFAULT_STYLE)
    if style:
        unknown = set(style) - set(_STYLE_FIELDS)
        if unknown:
            raise ValueError(f"Onbekende ASS-stijlvelden: {', '.join(sorted(unknown))}")
        merged.update(style)
    style_line = ",".join(str(merged[k]) for k in _STYLE_FIELDS)
    name = merged["Name"]

    lines = [
        "[Script Info]",
        "; Gemaakt door ClipMaker",
        "ScriptType: v4.00+",
        f"PlayResX: {int(width)}",
        f"PlayResY: {int(height)}",
        "WrapStyle: 0",
        "ScaledBorderAndShadow: yes",
        "YCbCr Matrix: TV.709",
        "",
        "[V4+ Styles]",
        "Format: " + ", ".join(_STYLE_FIELDS),
        f"Style: {style_line}",
        "",
        "[Events]",
        "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ]
    prefix = POP_EFFECT if pop else ""
    for start, end, text in captions:
        if uppercase:
            text = text.upper()
        body = escape_ass_text(text)
        lines.append(
            f"Dialogue: 0,{format_ass_time(start)},{format_ass_time(end)},{name},,0,0,0,,"
            f"{prefix}{body}"
        )
    return "\n".join(lines) + "\n"


def write_ass(
    captions: list[Caption],
    path: Path,
    width: int = 1080,
    height: int = 1920,
    style: dict | None = None,
    uppercase: bool = False,
    pop: bool = True,
) -> Path:
    """Schrijf captions naar een ASS-bestand (UTF-8 zonder BOM, ``\\n``-regeleinden).

    ``style`` overschrijft velden uit ``DEFAULT_STYLE`` (bijv. ``{"Fontsize": 90}``).
    ``uppercase`` zet alle tekst in hoofdletters; ``pop`` voegt een klein
    inzoom-effect per chunk toe.
    """
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    content = build_ass(captions, width, height, style, uppercase, pop)
    with open(path, "w", encoding="utf-8", newline="\n") as fh:
        fh.write(content)
    return path

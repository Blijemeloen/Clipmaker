"""Highlight-detectie: vind de beste momenten (30-60 s) in een lange video.

Werkwijze:
1. Kandidaten beginnen en eindigen op zinsgrenzen (segmenten). Een segment dat
   langer is dan ``max_len`` wordt eerst op woordgrenzen opgeknipt.
   Zonder (genoeg) spraak vallen we terug op vaste vensters.
2. Per kandidaat berekenen we kenmerken (heatmap, geluidsenergie, spreektempo,
   hook in de eerste seconden, nette afsluiting, lange stiltes). Alle
   venstergemiddelden gaan via prefixsommen, dus ook 3 uur video is snel.
3. Elk kenmerk wordt over alle kandidaten genormaliseerd (min-max) en gewogen.
   Ontbreekt een signaal (geen heatmap/energie/spraak) of is het overal gelijk,
   dan valt het weg en worden de overige gewichten hernormaliseerd.
4. Gretige selectie van de hoogste scores zonder overlap (minimaal ``MIN_GAP``
   seconden ertussen).

Korte video's (korter dan ``min_len``) leveren precies één moment op dat de
hele video beslaat.
"""

from __future__ import annotations

import math
import os
import re
import subprocess
import tempfile
from pathlib import Path

import numpy as np

from clipmaker.models import HeatPoint, Moment, Segment, Word

# --- Gewichten van de score (positieve kenmerken worden hernormaliseerd) ---
W_HEATMAP = 0.40      # YouTube "meest teruggekeken": sterkste signaal
W_ENERGY = 0.12       # gemiddelde luidheid
W_DYNAMICS = 0.08     # variatie + pieken in het geluid
W_DENSITY = 0.15      # woorden per seconde
W_HOOK = 0.20         # hook-signalen in de eerste HOOK_WINDOW seconden
W_CLEAN_END = 0.05    # eindigt op een afgesloten zin (. ! ?)
W_SILENCE_PENALTY = 0.10  # milde straf: aandeel lange stiltes in het venster

# --- Overige instellingen ---
HOOK_WINDOW = 5.0     # seconden aan het begin waarin we naar een hook kijken
PAD_BEFORE = 0.3      # max. marge voor het eerste woord
PAD_AFTER = 0.5       # max. marge na het laatste woord
MIN_GAP = 2.0         # minimale afstand tussen twee gekozen clips
LONG_GAP = 1.5        # stilte langer dan dit telt als "lange stilte"
MAX_CANDIDATES_PER_START = 24  # begrenst het aantal eindpunten per startsegment
SAMPLE_RATE = 16000
MIN_DB_RANGE = 20.0   # minimale dynamiek (dB) bij het schalen van de luidheid
TITLE_WORDS = 6

HOOK_KEYWORDS = frozenset({
    # Nederlands
    "geheim", "nooit", "waarom", "niemand", "altijd", "gek", "krankzinnig",
    "ongelooflijk", "schokkend", "eerlijk", "waarheid", "fout", "gevaarlijk",
    "belangrijk", "stop", "kijk", "beste", "slechtste", "miljoen", "duizend",
    "honderd", "probleem", "verboden", "ontslagen", "gelogen",
    # Engels
    "secret", "never", "why", "crazy", "nobody", "always", "insane", "truth",
    "wrong", "dangerous", "important", "look", "best", "worst", "million",
    "thousand", "hundred", "problem", "shocking", "banned", "fired", "lied",
})

FEATURE_LABELS = {
    "heat": "veel teruggekeken",
    "energy": "veel energie in het geluid",
    "dynamics": "sterke pieken in het geluid",
    "density": "hoog spreektempo",
    "hook": "sterke hook",
    "clean_end": "eindigt netjes",
}
FEATURE_WEIGHTS = {
    "heat": W_HEATMAP, "energy": W_ENERGY, "dynamics": W_DYNAMICS,
    "density": W_DENSITY, "hook": W_HOOK, "clean_end": W_CLEAN_END,
}

_TOKEN_STRIP = re.compile(r"^[^\w]+|[^\w]+$", re.UNICODE)
_TITLE_CLEAN = re.compile(r"[^\w\s'\-]", re.UNICODE)
_SENTENCE_END = (".", "!", "?", "…")


# ---------------------------------------------------------------------------
# Audio-energie
# ---------------------------------------------------------------------------

def audio_energy(video_path: Path) -> list[float]:
    """Bereken de luidheid per seconde (RMS in dB, robuust geschaald naar 0..1).

    Draait ffmpeg (zonder shell) en leest mono 16 kHz PCM in blokken, zodat ook
    video's van uren weinig geheugen kosten. Geeft ``[]`` terug bij een fout.
    """
    cmd = ["ffmpeg", "-v", "error", "-i", str(video_path), "-vn", "-ac", "1",
           "-ar", str(SAMPLE_RATE), "-f", "s16le", "-"]
    bytes_per_sec = SAMPLE_RATE * 2
    chunk = bytes_per_sec * 60
    rms: list[float] = []
    flags = getattr(subprocess, "CREATE_NO_WINDOW", 0) if os.name == "nt" else 0
    try:
        with tempfile.TemporaryFile() as err:
            proc = subprocess.Popen(cmd, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                                    stderr=err, creationflags=flags)
            buf = b""
            assert proc.stdout is not None
            while True:
                data = proc.stdout.read(chunk)
                if not data:
                    break
                buf += data
                whole = len(buf) // bytes_per_sec * bytes_per_sec
                if whole:
                    rms.extend(_rms_per_second(buf[:whole]))
                    buf = buf[whole:]
            proc.stdout.close()
            code = proc.wait()
            if len(buf) >= bytes_per_sec // 4:  # laatste deel-seconde (>= 0,25 s)
                rms.extend(_rms_per_second(buf[: len(buf) // 2 * 2], partial=True))
            err.seek(0)
            err_text = err.read().decode("utf-8", "replace").strip()
    except (OSError, ValueError) as exc:
        print(f"Waarschuwing: kon geluidsenergie niet bepalen (ffmpeg niet gevonden of "
              f"niet te starten): {exc}")
        return []
    if code != 0 or not rms:
        detail = err_text.splitlines()[-1] if err_text else f"exitcode {code}"
        print(f"Waarschuwing: kon geluidsenergie niet bepalen voor '{video_path}': {detail}")
        return []
    return _normalize_loudness(np.asarray(rms, dtype=np.float64))


def _rms_per_second(raw: bytes, partial: bool = False) -> list[float]:
    """RMS per seconde (of één waarde voor een restblok) van s16le-PCM."""
    x = np.frombuffer(raw, dtype="<i2").astype(np.float32) / 32768.0
    if partial:
        return [float(np.sqrt(np.mean(x * x)))] if x.size else []
    frames = x.reshape(-1, SAMPLE_RATE)
    return np.sqrt(np.mean(frames * frames, axis=1)).astype(float).tolist()


def _normalize_loudness(rms: np.ndarray) -> list[float]:
    """Zet RMS om naar dB en schaal tussen het 5e en 95e percentiel naar 0..1.

    Het bereik is minstens ``MIN_DB_RANGE`` dB, zodat bijna-constant geluid
    niet kunstmatig wordt opgerekt; stilte (onder -80 dB) wordt altijd 0.
    """
    if float(np.max(rms)) < 1e-4:
        return [0.0] * len(rms)
    db = 20.0 * np.log10(np.maximum(rms, 1e-4))  # vloer op -80 dB
    hi = float(np.percentile(db, 95))
    lo = min(float(np.percentile(db, 5)), hi - MIN_DB_RANGE)
    return np.clip((db - lo) / (hi - lo), 0.0, 1.0).astype(float).tolist()


# ---------------------------------------------------------------------------
# Hulpstructuren
# ---------------------------------------------------------------------------

class _StepFunction:
    """Stuksgewijs constante functie op intervallen; integralen via prefixsommen."""

    def __init__(self, starts, ends, values):
        s = np.asarray(starts, dtype=np.float64)
        e = np.asarray(ends, dtype=np.float64)
        v = np.asarray(values, dtype=np.float64)
        order = np.argsort(s, kind="stable")
        s, e, v = s[order], e[order], v[order]
        if s.size > 1:  # overlappende intervallen afknippen
            e = np.minimum(e, np.append(s[1:], np.inf))
        self.s = s
        self.len = np.maximum(e - s, 0.0)
        self.v = v
        self.cum = np.concatenate([[0.0], np.cumsum(self.len * v)])

    def integral(self, t: np.ndarray) -> np.ndarray:
        t = np.asarray(t, dtype=np.float64)
        if self.s.size == 0:
            return np.zeros_like(t)
        k = np.searchsorted(self.s, t, side="right") - 1
        kc = np.clip(k, 0, None)
        part = np.clip(t - self.s[kc], 0.0, self.len[kc]) * self.v[kc]
        return np.where(k >= 0, self.cum[kc] + part, 0.0)

    def mean(self, a: np.ndarray, b: np.ndarray) -> np.ndarray:
        return (self.integral(b) - self.integral(a)) / np.maximum(b - a, 1e-9)


def _hook_value(token: str) -> float:
    """Hook-waarde van één woord: vraag/uitroep, sterk woord of getal."""
    score = 0.0
    if "?" in token:
        score += 1.0
    if "!" in token:
        score += 1.0
    core = _TOKEN_STRIP.sub("", token.lower())
    if core in HOOK_KEYWORDS:
        score += 1.0
    if any(ch.isdigit() for ch in core):
        score += 0.5
    return score


def _synthesize_words(start: float, end: float, text: str) -> list[Word]:
    """Verdeel de tekst gelijkmatig over het segment als woordtijden ontbreken."""
    tokens = text.split()
    if not tokens:
        return []
    step = (end - start) / len(tokens)
    return [Word(start + i * step, start + (i + 1) * step, tok) for i, tok in enumerate(tokens)]


def _chop_by_time(start: float, end: float, text: str, max_len: float) -> list[Segment]:
    """Knip een (woordloos) stuk in gelijke tijdsdelen van hoogstens max_len."""
    n = max(1, math.ceil((end - start) / max_len - 1e-9))
    step = (end - start) / n
    return [Segment(start + i * step, start + (i + 1) * step, text if i == 0 else "")
            for i in range(n)]


def _split_long(seg: Segment, max_len: float) -> list[Segment]:
    """Knip een te lang segment op woordgrenzen, bij voorkeur na leestekens."""
    if not seg.words:
        return _chop_by_time(seg.start, seg.end, seg.text, max_len)
    target = min(max_len / 4.0, 15.0)
    pieces: list[list[Word]] = []
    cur: list[Word] = []
    for w in seg.words:
        if cur and w.end - cur[0].start > target:
            pieces.append(cur)
            cur = []
        cur.append(w)
        if cur[-1].end - cur[0].start >= target / 2 and w.text.rstrip().endswith(
                _SENTENCE_END + (",", ";", ":")):
            pieces.append(cur)
            cur = []
    if cur:
        pieces.append(cur)
    out: list[Segment] = []
    for p in pieces:
        text = " ".join(w.text.strip() for w in p)
        if p[-1].end - p[0].start > max_len:  # extreem lang "woord"
            out.extend(_chop_by_time(p[0].start, p[-1].end, text, max_len))
        else:
            out.append(Segment(p[0].start, p[-1].end, text, list(p)))
    return out


def _prepare_units(segments: list[Segment], duration: float, max_len: float) -> list[Segment]:
    """Valideer, sorteer en begrens segmenten; vul woorden aan en knip te lange stukken."""
    units: list[Segment] = []
    for seg in sorted(segments, key=lambda s: s.start):
        try:
            start, end = max(0.0, float(seg.start)), min(float(seg.end), duration)
        except (TypeError, ValueError):
            continue
        if not (math.isfinite(start) and math.isfinite(end)) or end <= start:
            continue
        words = [Word(max(start, float(w.start)), min(end, float(w.end)), str(w.text))
                 for w in (seg.words or []) if str(w.text).strip()
                 and math.isfinite(float(w.start)) and math.isfinite(float(w.end))
                 and float(w.end) > start and float(w.start) < end]
        words = [w for w in sorted(words, key=lambda w: w.start) if w.end >= w.start]
        text = (seg.text or "").strip()
        if not words:
            words = _synthesize_words(start, end, text)
        unit = Segment(start, end, text, words)
        units.extend(_split_long(unit, max_len) if end - start > max_len else [unit])
    return units


def _normalize(x: np.ndarray) -> np.ndarray | None:
    """Min-max normalisatie; ``None`` als het kenmerk overal (vrijwel) gelijk is."""
    lo, hi = float(np.min(x)), float(np.max(x))
    if not math.isfinite(lo) or not math.isfinite(hi) or hi - lo < 1e-12:
        return None
    return (x - lo) / (hi - lo)


def _fmt_time(t: float) -> str:
    t = int(t)
    h, m, s = t // 3600, (t % 3600) // 60, t % 60
    return f"{h}:{m:02d}:{s:02d}" if h else f"{m}:{s:02d}"


# ---------------------------------------------------------------------------
# Kandidaten
# ---------------------------------------------------------------------------

def _segment_candidates(units: list[Segment], duration: float, min_len: float,
                        max_len: float):
    """Alle (start-segment, eind-segment)-paren met lengte binnen [min_len, max_len]."""
    if not units:
        return None
    us = np.array([u.start for u in units])
    ue = np.maximum.accumulate(np.array([u.end for u in units]))
    lo = np.maximum(np.searchsorted(ue, us + min_len - 1e-9, side="left"), np.arange(len(us)))
    hi = np.searchsorted(ue, us + max_len + 1e-9, side="right") - 1
    counts = hi - lo + 1
    valid = counts > 0
    if not valid.any():
        return None
    idx = np.nonzero(valid)[0]
    lo, counts = lo[idx], counts[idx]
    step = np.maximum(1, np.ceil(counts / MAX_CANDIDATES_PER_START)).astype(np.int64)
    n_take = np.ceil(counts / step).astype(np.int64)
    i_idx = np.repeat(idx, n_take)
    offs = np.arange(n_take.sum()) - np.repeat(np.cumsum(n_take) - n_take, n_take)
    j_idx = np.repeat(lo, n_take) + offs * np.repeat(step, n_take)

    raw_a, raw_b = us[i_idx], ue[j_idx]
    prev_end = np.where(i_idx > 0, ue[np.maximum(i_idx - 1, 0)], 0.0)
    next_start = np.append(us[1:], duration)[j_idx]
    pad_a = np.clip(raw_a - prev_end, 0.0, PAD_BEFORE)
    pad_b = np.clip(next_start - raw_b, 0.0, PAD_AFTER)
    a = np.maximum(0.0, raw_a - pad_a)
    b = np.minimum(duration, raw_b + pad_b)
    b = np.where(b - a > max_len, np.maximum(raw_b, a + max_len), b)
    a = np.where(b - a > max_len, b - max_len, a)
    clean = np.array([u.text.rstrip(" \"'”’)").endswith(_SENTENCE_END) for u in units],
                     dtype=np.float64)[j_idx]
    return a, b, clean


def _window_candidates(duration: float, min_len: float, max_len: float):
    """Vaste vensters (terugval zonder bruikbare spraak)."""
    length = min(max(min_len, (min_len + max_len) / 2.0), max_len, duration)
    step = max(1.0, duration / 20000.0)
    starts = np.arange(0.0, max(duration - length, 0.0) + 1e-9, step)
    if starts.size == 0 or starts[-1] < duration - length - 1e-9:
        starts = np.append(starts, max(duration - length, 0.0))
    return starts, starts + length, None


# ---------------------------------------------------------------------------
# Hoofdfunctie
# ---------------------------------------------------------------------------

def find_moments(segments: list[Segment], duration: float,
                 heatmap: list[HeatPoint] | None = None,
                 energy: list[float] | None = None, count: int = 5,
                 min_len: float = 30.0, max_len: float = 60.0) -> list[Moment]:
    """Vind de ``count`` beste niet-overlappende momenten, gesorteerd op score.

    Elke clip duurt tussen ``min_len`` en ``max_len`` seconden en begint/eindigt
    op een zinsgrens. Is de video korter dan ``min_len``, dan komt er één moment
    terug dat de hele video beslaat.
    """
    if not (min_len > 0 and max_len >= min_len and math.isfinite(max_len)):
        raise ValueError("Ongeldige cliplengte: vereist 0 < min_len <= max_len.")
    if count <= 0:
        return []
    duration = float(duration) if duration and math.isfinite(float(duration)) else 0.0
    if duration <= 0:
        ends = [s.end for s in segments or []] + [h.end for h in heatmap or []]
        duration = max(ends + [float(len(energy or []))])
    if duration <= 0:
        return []

    units = _prepare_units(list(segments or []), duration, max_len)
    words = [w for u in units for w in u.words]
    w_start = np.array([w.start for w in words], dtype=np.float64)
    order = np.argsort(w_start, kind="stable")
    w_start = w_start[order]
    words = [words[k] for k in order]

    if duration < min_len:
        title = _make_title(words, w_start, 0.0, duration) or "Hele video"
        return [Moment(0.0, duration, 1.0, "video korter dan minimale cliplengte", title)]

    cand = _segment_candidates(units, duration, min_len, max_len)
    if cand is None:
        cand = _window_candidates(duration, min_len, max_len)
    a, b, clean = cand

    feats = _compute_features(a, b, clean, units, w_start, words, duration, heatmap, energy)
    norm = {k: n for k, v in feats.items() if (n := _normalize(v)) is not None}
    penalty = norm.pop("silence", None)
    total_w = sum(FEATURE_WEIGHTS[k] for k in norm)
    score = np.zeros_like(a)
    for k, n in norm.items():
        score += FEATURE_WEIGHTS[k] / total_w * n
    if penalty is not None:
        score -= W_SILENCE_PENALTY * penalty

    moments: list[Moment] = []
    avail = np.ones(a.shape, dtype=bool)
    for _ in range(count):
        if not avail.any():
            break
        k = int(np.argmax(np.where(avail, score, -np.inf)))
        avail &= (b <= a[k] - MIN_GAP) | (a >= b[k] + MIN_GAP)
        title = _make_title(words, w_start, a[k], b[k]) or f"Fragment op {_fmt_time(a[k])}"
        moments.append(Moment(float(a[k]), float(b[k]), round(float(score[k]), 4),
                              _make_reason(norm, k, total_w), title))
    return moments


def _compute_features(a, b, clean, units, w_start, words, duration, heatmap, energy):
    """Ruwe kenmerken per kandidaat (nog niet genormaliseerd)."""
    feats: dict[str, np.ndarray] = {}
    length = np.maximum(b - a, 1e-9)
    if heatmap:
        hp = [h for h in heatmap if h.end > h.start]
        if hp:
            fn = _StepFunction([h.start for h in hp], [h.end for h in hp],
                               [float(h.value) for h in hp])
            feats["heat"] = fn.mean(a, b)
    if energy:
        e = np.nan_to_num(np.asarray(energy, dtype=np.float64)[: int(math.ceil(duration)) + 1])
        sec = np.arange(e.size, dtype=np.float64)
        mean = _StepFunction(sec, sec + 1, e).mean(a, b)
        sq = _StepFunction(sec, sec + 1, e * e).mean(a, b)
        peaks_ind = (e >= np.percentile(e, 90)) & (e > 0)
        peaks = _StepFunction(sec, sec + 1, peaks_ind.astype(np.float64)).mean(a, b)
        feats["energy"] = mean
        feats["dynamics"] = np.sqrt(np.maximum(sq - mean * mean, 0.0)) + 0.5 * peaks
    if words:
        n_words = np.searchsorted(w_start, b, "left") - np.searchsorted(w_start, a, "left")
        feats["density"] = n_words / length
        hook_cum = np.concatenate([[0.0], np.cumsum([_hook_value(w.text) for w in words])])
        hook_end = np.minimum(a + HOOK_WINDOW, b)
        feats["hook"] = (hook_cum[np.searchsorted(w_start, hook_end, "left")]
                         - hook_cum[np.searchsorted(w_start, a, "left")])
        if clean is not None:
            feats["clean_end"] = clean
    if units:
        feats["silence"] = _long_gaps(units, duration).mean(a, b)
    return feats


def _long_gaps(units: list[Segment], duration: float) -> _StepFunction:
    """Stapfunctie die 1 is in stiltes langer dan LONG_GAP (ook begin/einde)."""
    us = np.array([u.start for u in units])
    ue = np.maximum.accumulate(np.array([u.end for u in units]))
    g_start = np.concatenate([[0.0], ue])
    g_end = np.concatenate([us, [duration]])
    keep = g_end - g_start > LONG_GAP
    return _StepFunction(g_start[keep], g_end[keep], np.ones(int(keep.sum())))


def _make_reason(norm: dict[str, np.ndarray], k: int, total_w: float) -> str:
    """Korte Nederlandse uitleg van de sterkste bijdragende kenmerken."""
    contrib = sorted(((FEATURE_WEIGHTS[f] / total_w * n[k], f) for f, n in norm.items()
                      if f in FEATURE_LABELS and n[k] >= 0.5), reverse=True)
    labels = [FEATURE_LABELS[f] for _, f in contrib[:2]]
    return ", ".join(labels) if labels else "beste beschikbare fragment"


def _make_title(words: list[Word], w_start: np.ndarray, a: float, b: float) -> str:
    """Eerste ~6 woorden van de cliptekst, opgeschoond."""
    i = int(np.searchsorted(w_start, a - 1e-6, "left"))
    tokens: list[str] = []
    while i < len(words) and words[i].start < b and len(tokens) < TITLE_WORDS:
        tok = _TITLE_CLEAN.sub("", words[i].text).strip(" -'")
        if tok:
            tokens.append(tok)
        i += 1
    title = " ".join(tokens)
    return title[:1].upper() + title[1:]

"""Gedeelde datatypes tussen de pipeline-stappen.

Dit is het contract tussen download -> transcribe -> highlights -> subtitles/render.
Alle tijden zijn in seconden (float) t.o.v. het begin van de bronvideo.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from pathlib import Path


@dataclass
class Word:
    start: float
    end: float
    text: str


@dataclass
class Segment:
    start: float
    end: float
    text: str
    words: list[Word] = field(default_factory=list)


@dataclass
class HeatPoint:
    """Eén punt uit YouTube's 'meest teruggekeken'-grafiek (value 0..1)."""

    start: float
    end: float
    value: float


@dataclass
class VideoInfo:
    video_id: str
    title: str
    duration: float
    path: Path
    heatmap: list[HeatPoint] = field(default_factory=list)


@dataclass
class Moment:
    start: float
    end: float
    score: float
    reason: str = ""
    title: str = ""

    @property
    def duration(self) -> float:
        return self.end - self.start

    def to_dict(self) -> dict:
        d = asdict(self)
        d["duration"] = round(self.duration, 2)
        return d


def segments_to_json(segments: list[Segment]) -> list[dict]:
    return [asdict(s) for s in segments]


def segments_from_json(data: list[dict]) -> list[Segment]:
    out = []
    for s in data:
        words = [Word(**w) for w in s.get("words", [])]
        out.append(Segment(start=s["start"], end=s["end"], text=s["text"], words=words))
    return out

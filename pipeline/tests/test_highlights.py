"""Tests voor highlight-detectie (synthetische data, geen netwerk)."""

from __future__ import annotations

import random
import shutil
import subprocess
import time
from pathlib import Path

import pytest

from clipmaker.highlights import MIN_GAP, PAD_AFTER, PAD_BEFORE, audio_energy, find_moments
from clipmaker.models import HeatPoint, Moment, Segment, Word

EPS = 1e-6
FILLER = "dit is gewoon een rustige zin zonder bijzonderheden".split()


def make_segment(start: float, length: float, tokens: list[str] | None = None,
                 with_words: bool = True) -> Segment:
    tokens = tokens or FILLER
    step = length / len(tokens)
    words = [Word(start + i * step, start + (i + 0.9) * step, t) for i, t in enumerate(tokens)]
    text = " ".join(tokens) + "."
    return Segment(start, start + length, text, words if with_words else [])


def make_segments(n: int, seg_len: float = 4.0, gap: float = 0.4, seed: int | None = None,
                  start: float = 0.0) -> list[Segment]:
    rng = random.Random(seed)
    segs, t = [], start
    for _ in range(n):
        length = rng.uniform(1.0, 12.0) if seed is not None else seg_len
        segs.append(make_segment(t, length))
        t += length + (rng.uniform(0.0, 3.0) if seed is not None else gap)
    return segs


def flat_heatmap(duration: float, points: int = 100, base: float = 0.1,
                 peak: tuple[float, float] | None = None) -> list[HeatPoint]:
    step = duration / points
    out = []
    for i in range(points):
        s, e = i * step, (i + 1) * step
        val = 1.0 if peak and s < peak[1] and e > peak[0] else base
        out.append(HeatPoint(s, e, val))
    return out


def assert_valid(moments: list[Moment], duration: float, min_len: float = 30.0,
                 max_len: float = 60.0) -> None:
    for m in moments:
        assert min_len - EPS <= m.duration <= max_len + EPS, m
        assert -EPS <= m.start and m.end <= duration + EPS, m
        assert isinstance(m.reason, str) and m.reason
        assert isinstance(m.title, str) and m.title
    ordered = sorted(moments, key=lambda m: m.start)
    for x, y in zip(ordered, ordered[1:]):
        assert y.start >= x.end + MIN_GAP - EPS, (x, y)
    scores = [m.score for m in moments]
    assert scores == sorted(scores, reverse=True)


def assert_on_boundaries(moments: list[Moment], segments: list[Segment]) -> None:
    starts = [s.start for s in segments]
    ends = [s.end for s in segments]
    for m in moments:
        assert any(s - PAD_BEFORE - EPS <= m.start <= s + EPS for s in starts), m
        assert any(e - EPS <= m.end <= e + PAD_AFTER + EPS for e in ends), m


def overlap(m: Moment, a: float, b: float) -> float:
    return max(0.0, min(m.end, b) - max(m.start, a))


# --- find_moments ----------------------------------------------------------

@pytest.mark.parametrize("seed", [1, 2, 3, 4, 5])
def test_constraints_random_data(seed):
    segs = make_segments(200, seed=seed)
    duration = segs[-1].end + 5
    rng = random.Random(seed)
    heat = [HeatPoint(i * 10, (i + 1) * 10, rng.random()) for i in range(int(duration // 10))]
    energy = [rng.random() for _ in range(int(duration))]
    moments = find_moments(segs, duration, heat, energy, count=8)
    assert len(moments) == 8
    assert_valid(moments, duration)
    assert_on_boundaries(moments, segs)


def test_heatmap_peak_preferred():
    segs = make_segments(150)  # 150 * 4.4 s = 660 s
    duration = segs[-1].end
    heat = flat_heatmap(duration, peak=(300.0, 345.0))
    moments = find_moments(segs, duration, heat, count=3)
    assert_valid(moments, duration)
    assert overlap(moments[0], 300.0, 345.0) >= 25.0
    assert "teruggekeken" in moments[0].reason


def test_energy_peak_preferred_without_heatmap():
    segs = make_segments(150)
    duration = segs[-1].end
    energy = [0.9 if 400 <= t < 450 else 0.2 for t in range(int(duration) + 1)]
    moments = find_moments(segs, duration, energy=energy, count=3)
    assert_valid(moments, duration)
    assert overlap(moments[0], 400.0, 450.0) >= 25.0


def test_hook_preferred_when_other_signals_equal():
    segs = make_segments(100)
    hook_idx = 50
    hook = make_segment(segs[hook_idx].start, 4.0,
                        "waarom weet niemand dit geheim? nooit gezien!".split())
    segs[hook_idx] = hook
    moments = find_moments(segs, segs[-1].end, count=1)
    assert abs(moments[0].start - hook.start) <= PAD_BEFORE + EPS
    assert "hook" in moments[0].reason
    assert moments[0].title == "Waarom weet niemand dit geheim nooit"


def test_works_without_heatmap_and_energy():
    segs = make_segments(100, seed=7)
    duration = segs[-1].end
    moments = find_moments(segs, duration, None, None, count=5)
    assert len(moments) == 5
    assert_valid(moments, duration)
    assert_on_boundaries(moments, segs)


def test_empty_segments_uses_heatmap_windows():
    duration = 900.0
    heat = flat_heatmap(duration, peak=(600.0, 650.0))
    moments = find_moments([], duration, heat, count=4)
    assert len(moments) == 4
    assert_valid(moments, duration)
    assert overlap(moments[0], 600.0, 650.0) >= 30.0
    assert moments[0].title.startswith("Fragment op")


def test_empty_segments_without_any_signal():
    moments = find_moments([], 300.0, count=3)
    assert len(moments) == 3
    assert_valid(moments, 300.0)


def test_single_very_long_segment_cut_on_words():
    tokens = [f"woord{i}" + ("." if i % 12 == 11 else "") for i in range(600)]
    seg = make_segment(0.0, 300.0, tokens)
    moments = find_moments([seg], 300.0, count=4)
    assert len(moments) == 4
    assert_valid(moments, 300.0)
    w_starts = [w.start for w in seg.words]
    w_ends = [w.end for w in seg.words]
    for m in moments:
        assert any(s - PAD_BEFORE - EPS <= m.start <= s + EPS for s in w_starts)
        assert any(e - EPS <= m.end <= e + PAD_AFTER + EPS for e in w_ends)


def test_single_long_segment_without_word_timestamps():
    seg = make_segment(10.0, 200.0, ("bla " * 400).split(), with_words=False)
    moments = find_moments([seg], 220.0, count=3)
    assert moments
    assert_valid(moments, 220.0)


def test_count_larger_than_possible():
    segs = make_segments(23)  # ~101 s video
    duration = segs[-1].end
    moments = find_moments(segs, duration, count=50)
    assert 1 <= len(moments) <= int(duration // (30.0 + MIN_GAP)) + 1
    assert_valid(moments, duration)


def test_short_video_returns_whole_video():
    """Keuze: een video korter dan min_len levert één moment van de hele video."""
    segs = make_segments(4)
    moments = find_moments(segs, 18.0, count=5)
    assert len(moments) == 1
    assert moments[0].start == 0.0 and moments[0].end == 18.0
    assert moments[0].title


def test_speech_too_short_falls_back_to_windows():
    segs = make_segments(3, start=100.0)  # 13 s spraak in 400 s video
    moments = find_moments(segs, 400.0, count=2)
    assert len(moments) == 2
    assert_valid(moments, 400.0)


def test_invalid_arguments():
    with pytest.raises(ValueError):
        find_moments([], 100.0, min_len=60.0, max_len=30.0)
    with pytest.raises(ValueError):
        find_moments([], 100.0, min_len=0.0)
    assert find_moments(make_segments(50), 220.0, count=0) == []


def test_unsorted_and_invalid_segments_are_tolerated():
    segs = make_segments(80, seed=11)
    duration = segs[-1].end
    noisy = list(reversed(segs)) + [Segment(5.0, 5.0, "leeg"), Segment(9e9, 9e9 + 1, "na einde")]
    moments = find_moments(noisy, duration, count=4)
    assert_valid(moments, duration)
    assert_on_boundaries(moments, segs)


def test_custom_lengths():
    segs = make_segments(200, seed=3)
    duration = segs[-1].end
    moments = find_moments(segs, duration, count=6, min_len=15.0, max_len=25.0)
    assert_valid(moments, duration, 15.0, 25.0)


def test_performance_three_hours():
    segs = make_segments(5000, seed=42)
    duration = segs[-1].end + 1  # ~ 8 uur aan synthetische spraak
    rng = random.Random(0)
    heat = [HeatPoint(i * duration / 100, (i + 1) * duration / 100, rng.random())
            for i in range(100)]
    energy = [rng.random() for _ in range(int(duration))]
    t0 = time.perf_counter()
    moments = find_moments(segs, duration, heat, energy, count=10)
    elapsed = time.perf_counter() - t0
    assert len(moments) == 10
    assert_valid(moments, duration)
    assert elapsed < 3.0, f"te traag: {elapsed:.2f} s"


# --- audio_energy -----------------------------------------------------------

needs_ffmpeg = pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="ffmpeg niet op PATH")


def _ffmpeg(*args: str) -> None:
    subprocess.run(["ffmpeg", "-v", "error", "-y", *args], check=True,
                   stdin=subprocess.DEVNULL, timeout=60)


@needs_ffmpeg
def test_audio_energy_tone(tmp_path: Path):
    tone = tmp_path / "tone.wav"
    _ffmpeg("-f", "lavfi", "-i", "sine=frequency=440:duration=3", str(tone))
    energy = audio_energy(tone)
    assert len(energy) == 3
    assert all(0.0 <= e <= 1.0 for e in energy)
    assert min(energy) > 0.5  # constante toon: overal luid


@needs_ffmpeg
def test_audio_energy_silence_then_tone(tmp_path: Path):
    path = tmp_path / "mix.wav"
    _ffmpeg("-f", "lavfi", "-i", "aevalsrc='if(lt(t,2),0,sin(440*2*PI*t))':d=4:s=16000",
            str(path))
    energy = audio_energy(path)
    assert len(energy) == 4
    assert energy[0] == pytest.approx(0.0) and energy[3] == pytest.approx(1.0)


@needs_ffmpeg
def test_audio_energy_missing_file(tmp_path: Path, capsys):
    assert audio_energy(tmp_path / "bestaat-niet.mp4") == []
    assert "Waarschuwing" in capsys.readouterr().out


def test_audio_energy_without_ffmpeg(monkeypatch, capsys, tmp_path: Path):
    def boom(*_a, **_k):
        raise FileNotFoundError("ffmpeg")

    monkeypatch.setattr(subprocess, "Popen", boom)
    assert audio_energy(tmp_path / "x.mp4") == []
    assert "Waarschuwing" in capsys.readouterr().out

"""Tests voor clipmaker.subtitles."""

from __future__ import annotations

import pytest

from clipmaker.models import Segment, Word
from clipmaker.subtitles import (
    build_ass,
    build_captions,
    escape_ass_text,
    format_ass_time,
    words_in_range,
    write_ass,
)


def _words(spec: list[tuple[float, float, str]]) -> list[Word]:
    return [Word(start=s, end=e, text=t) for s, e, t in spec]


def _assert_valid(caps, max_words=3, max_chars=18):
    prev_end = 0.0
    for start, end, text in caps:
        assert start >= 0
        assert end > start
        assert start >= prev_end - 1e-9, "captions mogen niet overlappen"
        assert len(text.split()) <= max_words
        assert len(text) <= max_chars or len(text.split()) == 1
        prev_end = end


# ---------------------------------------------------------------- words_in_range

def test_words_in_range_selects_overlapping_words():
    seg = Segment(0, 4, "a b c d", words=_words([(0, 1, "a"), (1, 2, "b"), (2, 3, "c"), (3, 4, "d")]))
    got = words_in_range([seg], 1.5, 3.0)
    assert [w.text for w in got] == ["b", "c"]


def test_words_in_range_skips_segments_outside_range_and_sorts():
    s1 = Segment(10, 12, "later", words=_words([(10, 12, "later")]))
    s2 = Segment(0, 2, "vroeg nu", words=_words([(0, 1, "vroeg"), (1, 2, "nu")]))
    s3 = Segment(50, 52, "ver weg", words=_words([(50, 52, "ver")]))
    got = words_in_range([s1, s2, s3], 0.5, 11)
    assert [w.text for w in got] == ["vroeg", "nu", "later"]


def test_words_in_range_spreads_segment_without_word_timestamps():
    seg = Segment(10.0, 14.0, "een twee drie vier")
    got = words_in_range([seg], 0, 100)
    assert [w.text for w in got] == ["een", "twee", "drie", "vier"]
    assert got[0].start == pytest.approx(10.0)
    assert got[1].start == pytest.approx(11.0)
    assert got[-1].end == pytest.approx(14.0)
    part = words_in_range([seg], 11.5, 12.5)
    assert [w.text for w in part] == ["twee", "drie"]


def test_words_in_range_ignores_empty_text_and_rejects_bad_range():
    seg = Segment(0, 2, "  ", words=_words([(0, 1, " "), (1, 2, "ok")]))
    assert [w.text for w in words_in_range([seg], 0, 2)] == ["ok"]
    assert words_in_range([Segment(0, 1, "")], 0, 1) == []
    with pytest.raises(ValueError):
        words_in_range([seg], 5, 1)


# ---------------------------------------------------------------- build_captions

def test_captions_relative_to_clip_start_and_respect_max_words():
    words = _words([(100 + i * 0.3, 100 + i * 0.3 + 0.25, f"w{i}") for i in range(7)])
    caps = build_captions(words, clip_start=100.0)
    _assert_valid(caps)
    assert caps[0][0] == pytest.approx(0.0)
    assert [c[2] for c in caps] == ["w0 w1 w2", "w3 w4 w5", "w6"]


def test_captions_respect_max_chars():
    words = _words([(0, 0.2, "ontzettend"), (0.2, 0.4, "lange"), (0.4, 0.6, "woorden"), (0.6, 0.8, "hier")])
    caps = build_captions(words, clip_start=0.0, max_words=5, max_chars=18)
    _assert_valid(caps, max_words=5)
    assert [c[2] for c in caps] == ["ontzettend lange", "woorden hier"]


def test_single_word_longer_than_max_chars_stays_whole():
    caps = build_captions(_words([(0, 1, "arbeidsongeschiktheidsverzekering")]), 0.0)
    assert caps == [(0.0, 1.8, "arbeidsongeschiktheidsverzekering")]


def test_captions_break_on_punctuation():
    words = _words([(0, 0.2, "Hallo,"), (0.2, 0.4, "hoe"), (0.4, 0.6, "gaat"), (0.6, 0.8, "het?"), (0.8, 1.0, "Goed")])
    caps = build_captions(words, 0.0)
    assert [c[2] for c in caps] == ["Hallo,", "hoe gaat het?", "Goed"]


def test_captions_break_on_gap():
    words = _words([(0, 0.2, "een"), (0.2, 0.4, "twee"), (2.0, 2.2, "drie")])
    caps = build_captions(words, 0.0, max_gap=0.6)
    assert [c[2] for c in caps] == ["een twee", "drie"]


def test_caption_lasts_until_next_or_hold_cap():
    words = _words([(0, 0.2, "een"), (0.2, 0.4, "twee"), (0.9, 1.1, "drie."), (5.0, 5.3, "vier")])
    caps = build_captions(words, 0.0, max_words=2)
    assert caps[0] == (0.0, 0.9, "een twee")  # loopt door tot volgende chunk
    assert caps[1] == (0.9, pytest.approx(1.9), "drie.")  # max 0.8 s na laatste woord
    assert caps[2] == (5.0, pytest.approx(6.1), "vier")
    _assert_valid(caps)


def test_captions_never_overlap_with_overlapping_words():
    words = _words([(0, 1.0, "a"), (0.5, 1.5, "b"), (0.5, 0.6, "c"), (0.5, 0.7, "d"), (0.5, 0.8, "e")])
    caps = build_captions(words, 0.0, max_words=1)
    _assert_valid(caps, max_words=1)
    assert [c[2] for c in caps] == ["a", "c", "d", "e", "b"]  # gesorteerd op (start, eind)


def test_captions_clamp_words_before_clip_start_and_clip_end():
    words = _words([(9.0, 9.5, "weg"), (9.8, 10.3, "half"), (10.4, 10.6, "erin"), (12.5, 12.8, "na")])
    caps = build_captions(words, clip_start=10.0, clip_end=12.0)
    assert caps[0][0] == 0.0
    assert "weg" not in " ".join(c[2] for c in caps)
    assert "na" not in " ".join(c[2] for c in caps)
    assert all(end <= 2.0 for _, end, _ in caps)


def test_captions_empty_and_invalid_args():
    assert build_captions([], 0.0) == []
    with pytest.raises(ValueError):
        build_captions(_words([(0, 1, "a")]), 0.0, max_words=0)


# ---------------------------------------------------------------- ASS

def test_escape_ass_text_specials():
    assert escape_ass_text("a{b}c") == r"a\{b\}c"
    assert escape_ass_text("regel\nnieuw\r\nx") == "regel nieuw x"
    escaped = escape_ass_text(r"pad\Nfoo")
    assert r"\N" not in escaped
    assert escaped.replace("⁠", "") == r"pad\Nfoo"


def test_format_ass_time():
    assert format_ass_time(0) == "0:00:00.00"
    assert format_ass_time(61.234) == "0:01:01.23"
    assert format_ass_time(3725.5) == "1:02:05.50"
    assert format_ass_time(-1) == "0:00:00.00"


def test_build_ass_header_and_style():
    content = build_ass([(0.0, 1.0, "hoi")])
    assert content.startswith("[Script Info]")
    assert "PlayResX: 1080" in content and "PlayResY: 1920" in content
    style = next(line for line in content.splitlines() if line.startswith("Style:"))
    fields = style[len("Style: "):].split(",")
    assert fields[1] == "Arial" and fields[2] == "80"
    assert fields[7] == "-1"  # bold
    assert fields[16] == "6"  # outline
    assert fields[18] == "2"  # alignment onder-midden
    assert fields[21] == "350"  # MarginV
    assert "Format: Layer, Start, End, Style" in content


def test_build_ass_dialogue_uppercase_pop_and_escape():
    content = build_ass([(0.5, 1.25, "zeg {hoi}")], uppercase=True)
    line = next(line for line in content.splitlines() if line.startswith("Dialogue:"))
    assert line.startswith("Dialogue: 0,0:00:00.50,0:00:01.25,Default,,0,0,0,,")
    assert r"\fscx80\fscy80\t(0,80,\fscx100\fscy100)" in line
    assert line.endswith(r"ZEG \{HOI\}")
    plain = build_ass([(0, 1, "x")], pop=False)
    assert plain.splitlines()[-1].endswith(",,x")


def test_build_ass_style_override_and_validation():
    content = build_ass([], style={"Fontsize": 96, "MarginV": 400}, width=720, height=1280)
    assert ",96," in content and ",400," in content and "PlayResX: 720" in content
    with pytest.raises(ValueError):
        build_ass([], style={"Bestaat": 1})


def test_write_ass_utf8_without_bom(tmp_path):
    path = write_ass([(0, 1, "café ü")], tmp_path / "sub map" / "clip_01.ass")
    raw = path.read_bytes()
    assert not raw.startswith(b"\xef\xbb\xbf")
    assert b"\r\n" not in raw
    assert "café ü" in raw.decode("utf-8")

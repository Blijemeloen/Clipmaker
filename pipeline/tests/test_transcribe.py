"""Tests voor clipmaker.transcribe (zonder faster-whisper en zonder modellen)."""

from __future__ import annotations

import json
import sys
import types
from types import SimpleNamespace as NS

import pytest

from clipmaker import transcribe as tr
from clipmaker.models import Segment, Word, segments_to_json


def _w(start, end, word):
    return NS(start=start, end=end, word=word)


def _seg(start, end, text, words=None):
    return NS(start=start, end=end, text=text, words=words)


# --- _convert ----------------------------------------------------------------


def test_convert_basic_and_strips_text():
    raw = [
        _seg(0.0, 1.5, "  Hallo wereld ", [_w(0.0, 0.6, " Hallo"), _w(0.7, 1.5, " wereld")]),
        _seg(1.5, 3.0, " Tweede zin.", [_w(1.5, 3.0, " Tweede zin.")]),
    ]
    out = tr._convert(raw)
    assert out == [
        Segment(0.0, 1.5, "Hallo wereld", [Word(0.0, 0.6, "Hallo"), Word(0.7, 1.5, "wereld")]),
        Segment(1.5, 3.0, "Tweede zin.", [Word(1.5, 3.0, "Tweede zin.")]),
    ]


def test_convert_without_words_and_empty_items():
    raw = [
        _seg(0, 1, "geen woorden", None),
        _seg(1, 2, "   ", [_w(1, 2, "x")]),  # lege tekst -> overgeslagen
        _seg(2, 3, "lege woorden", [_w(2, 2.5, "  "), _w(2.5, 3, "ok")]),
    ]
    out = tr._convert(raw)
    assert [s.text for s in out] == ["geen woorden", "lege woorden"]
    assert out[0].words == []
    assert out[1].words == [Word(2.5, 3.0, "ok")]
    assert all(isinstance(s.start, float) for s in out)


def test_convert_rounds_and_accepts_generator():
    raw = (_seg(0.123456, 1.987654, "x", [_w(0.123456, 1.987654, "x")]) for _ in range(2))
    out = tr._convert(raw)
    assert len(out) == 2
    assert out[0].start == 0.123 and out[0].end == 1.988
    assert out[0].words[0].start == 0.123


def test_convert_empty():
    assert tr._convert([]) == []


# --- transcribe: cache -------------------------------------------------------


def test_transcribe_cache_hit_does_not_need_model(tmp_path, monkeypatch):
    segments = [Segment(0.0, 1.0, "Één ding", [Word(0.0, 1.0, "Één")])]
    cache = tmp_path / "transcript.json"
    cache.write_text(json.dumps(segments_to_json(segments), ensure_ascii=False), encoding="utf-8")
    monkeypatch.setitem(sys.modules, "faster_whisper", None)  # import zou falen

    out = tr.transcribe(tmp_path / "bestaat_niet.mp4", cache)
    assert out == segments


def test_transcribe_missing_video_raises(tmp_path):
    with pytest.raises(FileNotFoundError, match="niet gevonden"):
        tr.transcribe(tmp_path / "weg.mp4", tmp_path / "t.json")


class _FakeModel:
    instances: list = []
    fail_devices: set = set()

    def __init__(self, model_size, device="auto", compute_type="default"):
        self.model_size = model_size
        self.device = device
        self.compute_type = compute_type
        self.calls = []
        _FakeModel.instances.append(self)

    def transcribe(self, path, **kwargs):
        self.calls.append((path, kwargs))
        if self.device in _FakeModel.fail_devices:
            raise RuntimeError("cudnn_ops_infer64_8.dll niet gevonden")
        segs = [
            _seg(0.0, 2.0, " Hoi allemaal", [_w(0.0, 0.8, " Hoi"), _w(0.9, 2.0, " allemaal")]),
            _seg(2.0, 4.0, " Tot ziens", [_w(2.0, 3.0, " Tot"), _w(3.0, 4.0, " ziens")]),
        ]
        return iter(segs), NS(duration=4.0, language="nl")


@pytest.fixture
def fake_whisper(monkeypatch):
    _FakeModel.instances = []
    _FakeModel.fail_devices = set()
    module = types.ModuleType("faster_whisper")
    module.WhisperModel = _FakeModel
    monkeypatch.setitem(sys.modules, "faster_whisper", module)
    return _FakeModel


def test_transcribe_writes_cache_and_round_trips(tmp_path, fake_whisper, capsys):
    video = tmp_path / "v.mp4"
    video.write_bytes(b"fake")
    cache = tmp_path / "sub" / "transcript.json"

    out = tr.transcribe(video, cache, model_size="tiny", language="nl")

    assert [s.text for s in out] == ["Hoi allemaal", "Tot ziens"]
    assert out[0].words[0] == Word(0.0, 0.8, "Hoi")
    model = fake_whisper.instances[0]
    assert model.model_size == "tiny"
    assert model.device == "auto"
    assert model.compute_type == "int8"
    path, kwargs = model.calls[0]
    assert path == str(video)
    assert kwargs == {"language": "nl", "word_timestamps": True, "vad_filter": True}
    assert "100%" in capsys.readouterr().out

    text = cache.read_text(encoding="utf-8")
    assert json.loads(text) == segments_to_json(out)
    assert not cache.with_name(cache.name + ".tmp").exists()

    # Tweede keer komt alles uit de cache.
    fake_whisper.instances.clear()
    again = tr.transcribe(video, cache)
    assert again == out
    assert fake_whisper.instances == []


def test_transcribe_cache_is_utf8_not_ascii_escaped(tmp_path, fake_whisper, monkeypatch):
    video = tmp_path / "v.mp4"
    video.write_bytes(b"fake")

    def fake_transcribe(self, path, **kwargs):
        return iter([_seg(0, 1, " Één café", [_w(0, 1, " café")])]), NS(duration=1.0)

    monkeypatch.setattr(_FakeModel, "transcribe", fake_transcribe)
    cache = tmp_path / "t.json"
    tr.transcribe(video, cache)
    raw = cache.read_text(encoding="utf-8")
    assert "Één café" in raw
    assert "\\u" not in raw


def test_transcribe_falls_back_to_cpu(tmp_path, fake_whisper):
    fake_whisper.fail_devices = {"auto"}
    video = tmp_path / "v.mp4"
    video.write_bytes(b"fake")

    out = tr.transcribe(video, tmp_path / "t.json")

    assert [m.device for m in fake_whisper.instances] == ["auto", "cpu"]
    assert len(out) == 2


def test_transcribe_cpu_failure_propagates(tmp_path, fake_whisper):
    fake_whisper.fail_devices = {"auto", "cpu"}
    video = tmp_path / "v.mp4"
    video.write_bytes(b"fake")
    cache = tmp_path / "t.json"
    with pytest.raises(RuntimeError):
        tr.transcribe(video, cache)
    assert not cache.exists()


def test_transcribe_corrupt_cache_retranscribes(tmp_path, fake_whisper):
    video = tmp_path / "v.mp4"
    video.write_bytes(b"fake")
    cache = tmp_path / "t.json"
    cache.write_text("[{kapot", encoding="utf-8")

    out = tr.transcribe(video, cache)
    assert len(out) == 2
    assert json.loads(cache.read_text(encoding="utf-8")) == segments_to_json(out)


def test_transcribe_without_faster_whisper_gives_hint(tmp_path, monkeypatch):
    video = tmp_path / "v.mp4"
    video.write_bytes(b"fake")
    monkeypatch.setitem(sys.modules, "faster_whisper", None)
    with pytest.raises(RuntimeError, match="pip install"):
        tr.transcribe(video, tmp_path / "t.json")

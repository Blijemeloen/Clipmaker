"""Tests voor clipmaker.download (zonder netwerk en zonder yt-dlp)."""

from __future__ import annotations

import json
import sys
import types
from pathlib import Path

import pytest

from clipmaker import download as dl
from clipmaker.models import HeatPoint

VID = "dQw4w9WgXcQ"


# --- extract_video_id / validate_url ---------------------------------------


@pytest.mark.parametrize(
    "url",
    [
        f"https://www.youtube.com/watch?v={VID}",
        f"http://youtube.com/watch?v={VID}",
        f"https://m.youtube.com/watch?v={VID}&t=42s",
        f"https://www.youtube.com/watch?feature=share&v={VID}",
        f"https://youtu.be/{VID}",
        f"https://youtu.be/{VID}?si=abc123",
        f"https://www.youtube.com/shorts/{VID}",
        f"https://youtube.com/shorts/{VID}?feature=share",
        f"  https://www.youtube.com/watch?v={VID}  ",
        f"HTTPS://WWW.YOUTUBE.COM/watch?v={VID}",
    ],
)
def test_extract_video_id_valid(url):
    assert dl.extract_video_id(url) == VID
    assert dl.validate_url(url) == VID


@pytest.mark.parametrize(
    "url",
    [
        "",
        "   ",
        None,
        "geen url",
        f"ftp://www.youtube.com/watch?v={VID}",
        f"javascript:alert('{VID}')",
        f"www.youtube.com/watch?v={VID}",  # geen schema
        f"https://www.youtube.com.evil.com/watch?v={VID}",
        f"https://evil.com/watch?v={VID}",
        f"https://vimeo.com/{VID}",
        "https://www.youtube.com/watch?v=kort",
        "https://www.youtube.com/watch",
        "https://www.youtube.com/playlist?list=PL123",
        "https://www.youtube.com/@kanaal",
        "https://youtu.be/",
        f"https://youtu.be/{VID}extra",
        f"https://www.youtube.com/shorts/{VID}!!",
    ],
)
def test_extract_video_id_invalid(url):
    assert dl.extract_video_id(url) is None
    with pytest.raises(ValueError, match="Ongeldige YouTube-link"):
        dl.validate_url(url)


def test_download_rejects_invalid_url(tmp_path):
    with pytest.raises(ValueError, match="Ongeldige YouTube-link"):
        dl.download("https://example.com/video", tmp_path)


# --- safe_filename -----------------------------------------------------------


def test_safe_filename_strips_forbidden_chars():
    out = dl.safe_filename('a<b>c:d"e/f\\g|h?i*j')
    for ch in '<>:"/\\|?*':
        assert ch not in out
    assert out == "a b c d e f g h i j"


def test_safe_filename_control_chars_and_trailing():
    assert dl.safe_filename("hallo\x00\x07\twereld\n...  ") == "hallo wereld"
    assert dl.safe_filename("titel. . .") == "titel"


@pytest.mark.parametrize("title", ["", "   ", "...", "???", "<>:|", None, "\x01\x02"])
def test_safe_filename_fallback(title):
    assert dl.safe_filename(title) == "video"


@pytest.mark.parametrize("title", ["CON", "con", "NUL", "Nul.txt", "COM1", "lpt9", "PRN", "AUX "])
def test_safe_filename_reserved_names(title):
    out = dl.safe_filename(title)
    assert out.split(".", 1)[0].strip().upper() not in dl._WINDOWS_RESERVED
    assert out.startswith("_")


@pytest.mark.parametrize("title", ["COM10", "CONSOLE", "Concert", "NULL"])
def test_safe_filename_not_reserved(title):
    assert dl.safe_filename(title) == title


def test_safe_filename_max_len():
    out = dl.safe_filename("x" * 200)
    assert len(out) == 60
    out = dl.safe_filename("abc " * 50, max_len=10)
    assert len(out) <= 10
    assert not out.endswith((" ", "."))


def test_safe_filename_keeps_unicode():
    assert dl.safe_filename("Één café — 100% écht!") == "Één café — 100% écht!"


# --- parse_heatmap ----------------------------------------------------------


def test_parse_heatmap_ytdlp_format():
    raw = [
        {"start_time": 10.0, "end_time": 20.0, "value": 0.5},
        {"start_time": 0.0, "end_time": 10.0, "value": 1.0},
    ]
    assert dl.parse_heatmap(raw) == [
        HeatPoint(start=0.0, end=10.0, value=1.0),
        HeatPoint(start=10.0, end=20.0, value=0.5),
    ]


def test_parse_heatmap_cache_format_and_garbage():
    raw = [
        {"start": 1, "end": 2, "value": "0.25"},
        {"start_time": "x", "end_time": 2, "value": 1},
        {"start_time": 5, "end_time": 4, "value": 1},
        {"start_time": 1, "end_time": 2},
        "geen dict",
        None,
    ]
    assert dl.parse_heatmap(raw) == [HeatPoint(start=1.0, end=2.0, value=0.25)]


@pytest.mark.parametrize("raw", [None, [], {}, "x", 3])
def test_parse_heatmap_missing(raw):
    assert dl.parse_heatmap(raw) == []


# --- download: cache en fake yt-dlp ------------------------------------------


def _write_cache(workdir: Path, heatmap=None):
    (workdir / f"{VID}.mp4").write_bytes(b"fake")
    (workdir / f"{VID}.info.json").write_text(
        json.dumps(
            {
                "id": VID,
                "title": "Mijn video",
                "duration": 123.4,
                "heatmap": heatmap or [{"start": 0, "end": 5, "value": 0.8}],
            }
        ),
        encoding="utf-8",
    )


def test_download_cache_hit_skips_ytdlp_and_ffmpeg(tmp_path, monkeypatch):
    _write_cache(tmp_path)
    monkeypatch.setattr(dl.shutil, "which", lambda name: None)  # ffmpeg niet nodig
    monkeypatch.setitem(sys.modules, "yt_dlp", None)  # import zou falen

    info = dl.download(f"https://youtu.be/{VID}", tmp_path)

    assert info.video_id == VID
    assert info.title == "Mijn video"
    assert info.duration == pytest.approx(123.4)
    assert info.path == tmp_path / f"{VID}.mp4"
    assert info.heatmap == [HeatPoint(start=0.0, end=5.0, value=0.8)]


def test_download_cache_miss_when_only_mp4(tmp_path, monkeypatch):
    (tmp_path / f"{VID}.mp4").write_bytes(b"fake")
    monkeypatch.setattr(dl.shutil, "which", lambda name: None)
    with pytest.raises(RuntimeError, match="winget install Gyan.FFmpeg"):
        dl.download(f"https://youtu.be/{VID}", tmp_path)


def test_download_corrupt_info_json_is_cache_miss(tmp_path, monkeypatch):
    (tmp_path / f"{VID}.mp4").write_bytes(b"fake")
    (tmp_path / f"{VID}.info.json").write_text("{kapot", encoding="utf-8")
    monkeypatch.setattr(dl.shutil, "which", lambda name: None)
    with pytest.raises(RuntimeError, match="ffmpeg"):
        dl.download(f"https://youtu.be/{VID}", tmp_path)


def test_download_requires_ffmpeg(tmp_path, monkeypatch):
    monkeypatch.setattr(dl.shutil, "which", lambda name: None)
    with pytest.raises(RuntimeError, match="winget install Gyan.FFmpeg"):
        dl.download(f"https://www.youtube.com/watch?v={VID}", tmp_path)


def _install_fake_ytdlp(monkeypatch, result, calls, create_file=True, error=None):
    class FakeYDL:
        def __init__(self, opts):
            calls["opts"] = opts

        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False

        def extract_info(self, url, download=True):
            calls["url"] = url
            calls["download"] = download
            if error is not None:
                raise error
            if create_file:
                home = Path(calls["opts"]["paths"]["home"])
                (home / f"{VID}.mp4").write_bytes(b"video")
            return result

    module = types.ModuleType("yt_dlp")
    module.YoutubeDL = FakeYDL
    monkeypatch.setitem(sys.modules, "yt_dlp", module)
    monkeypatch.setattr(dl.shutil, "which", lambda name: "/usr/bin/ffmpeg")


def test_download_with_fake_ytdlp_writes_info_and_then_caches(tmp_path, monkeypatch):
    calls: dict = {}
    result = {
        "id": VID,
        "title": "Titel met é",
        "duration": 61,
        "heatmap": [{"start_time": 0.0, "end_time": 30.5, "value": 0.3}],
    }
    _install_fake_ytdlp(monkeypatch, result, calls)
    workdir = tmp_path / "werk" / "map"
    url = f"https://www.youtube.com/shorts/{VID}"

    info = dl.download(url, workdir)

    assert calls["url"] == url
    opts = calls["opts"]
    assert opts["noplaylist"] is True
    assert opts["merge_output_format"] == "mp4"
    assert opts["format"] == dl.FORMAT
    assert "height<=1080" in opts["format"]
    assert opts["outtmpl"] == f"{VID}.%(ext)s"
    assert Path(opts["paths"]["home"]) == workdir
    assert info.path == workdir / f"{VID}.mp4"
    assert info.title == "Titel met é"
    assert info.duration == 61.0
    assert info.heatmap == [HeatPoint(start=0.0, end=30.5, value=0.3)]

    saved = json.loads((workdir / f"{VID}.info.json").read_text(encoding="utf-8"))
    assert saved["id"] == VID
    assert saved["title"] == "Titel met é"
    assert saved["heatmap"] == [{"start": 0.0, "end": 30.5, "value": 0.3}]

    # Tweede keer: cache, yt-dlp wordt niet meer aangeroepen.
    monkeypatch.setitem(sys.modules, "yt_dlp", None)
    again = dl.download(url, workdir)
    assert again == info


def test_download_missing_heatmap_gives_empty_list(tmp_path, monkeypatch):
    calls: dict = {}
    _install_fake_ytdlp(monkeypatch, {"id": VID, "title": "x", "duration": None}, calls)
    info = dl.download(f"https://youtu.be/{VID}", tmp_path)
    assert info.heatmap == []
    assert info.duration == 0.0


def test_download_ytdlp_error_is_wrapped(tmp_path, monkeypatch):
    calls: dict = {}
    _install_fake_ytdlp(monkeypatch, None, calls, error=Exception("Video unavailable"))
    with pytest.raises(RuntimeError, match="Video unavailable"):
        dl.download(f"https://youtu.be/{VID}", tmp_path)
    assert not (tmp_path / f"{VID}.info.json").exists()


def test_download_missing_output_file(tmp_path, monkeypatch):
    calls: dict = {}
    _install_fake_ytdlp(monkeypatch, {"id": VID, "title": "x"}, calls, create_file=False)
    with pytest.raises(RuntimeError, match="niet gevonden"):
        dl.download(f"https://youtu.be/{VID}", tmp_path)
    assert not (tmp_path / f"{VID}.info.json").exists()

"""Tests voor clipmaker.render (filtergraaf puur, plus integratie met echte ffmpeg)."""

from __future__ import annotations

import re
import shutil
import subprocess

import pytest

from clipmaker import render
from clipmaker.render import (
    _escape_filter_arg,
    _parse_ffmpeg_size,
    build_filter,
    crop_box,
    face_center_x,
    find_ffmpeg,
    probe_size,
    render_clip,
)
from clipmaker.subtitles import write_ass

HAS_FFMPEG = shutil.which("ffmpeg") is not None
needs_ffmpeg = pytest.mark.skipif(not HAS_FFMPEG, reason="ffmpeg niet geïnstalleerd")


# ---------------------------------------------------------------- build_filter (puur)

def _crop_args(vf: str) -> tuple[int, int, int, int]:
    m = re.search(r"crop=(\d+):(\d+):(\d+):(\d+)", vf)
    assert m, vf
    return tuple(int(g) for g in m.groups())  # type: ignore[return-value]


def test_build_filter_crop_centered_landscape():
    vf = build_filter(1920, 1080, "crop", None, "clip_01.ass", 1080, 1920)
    cw, ch, x, y = _crop_args(vf)
    assert (cw, ch, y) == (608, 1080, 0)
    assert x == (1920 - 608) // 2
    assert "scale=1080:1920" in vf
    assert "fps=30" in vf
    assert vf.split(",")[-2] == "ass=clip_01.ass"
    assert ":\\" not in vf and "C:" not in vf


def test_build_filter_crop_clamps_center():
    _, _, x_left, _ = _crop_args(build_filter(1920, 1080, "crop", 0.0, None))
    _, _, x_right, _ = _crop_args(build_filter(1920, 1080, "crop", 1.0, None))
    _, _, x_over, _ = _crop_args(build_filter(1920, 1080, "crop", 7.5, None))
    _, _, x_mid, _ = _crop_args(build_filter(1920, 1080, "crop", 0.25, None))
    assert x_left == 0
    assert x_right == 1920 - 608
    assert x_over == x_right
    assert x_mid == round(0.25 * 1920 - 304)


def test_crop_box_even_and_inside_frame():
    for w, h in [(1280, 720), (1920, 1080), (3840, 2160), (1001, 563)]:
        for c in (0.0, 0.3, 0.5, 0.9, 1.0):
            cw, ch, x = crop_box(w, h, c, 1080, 1920)
            assert cw % 2 == 0 and ch == h
            assert 0 <= x and x + cw <= w


def test_build_filter_blur_landscape():
    vf = build_filter(1280, 720, "blur", None, "clip_02.ass", 1080, 1920)
    assert "split=2[bg][fg]" in vf
    assert "boxblur" in vf
    assert "[fg]scale=1080:608" in vf
    assert "overlay=(W-w)/2:(H-h)/2" in vf
    assert "scale=1080:1920" in vf
    assert "ass=clip_02.ass" in vf


def test_build_filter_vertical_source_crop_pads():
    vf = build_filter(720, 1600, "crop", 0.2, None, 1080, 1920)
    assert "crop=" not in vf
    assert "scale=864:1920" in vf
    assert "pad=1080:1920" in vf


def test_build_filter_vertical_source_blur_background():
    vf = build_filter(720, 1600, "blur", None, None)
    assert "boxblur" in vf and "[fg]scale=864:1920" in vf


def test_build_filter_exact_9_16_just_scales():
    for mode in ("crop", "blur"):
        vf = build_filter(720, 1280, mode, None, None)
        assert vf.startswith("fps=30,scale=1080:1920")
        assert "crop" not in vf and "pad" not in vf and "split" not in vf


def test_build_filter_rejects_bad_input():
    with pytest.raises(ValueError):
        build_filter(1920, 1080, "zoom", None, None)
    with pytest.raises(ValueError):
        build_filter(0, 1080, "crop", None, None)
    with pytest.raises(ValueError):
        build_filter(1920, 1080, "crop", None, r"C:\Users\Jan de Vries\clip.ass")


def test_escape_filter_arg_windows_path():
    assert _escape_filter_arg("C:/Windows/Fonts") == r"C\\:/Windows/Fonts"
    vf = build_filter(1920, 1080, "crop", None, "a.ass", fonts_dir="C:/Windows/Fonts")
    assert r"ass=a.ass:fontsdir=C\\:/Windows/Fonts" in vf


def test_parse_ffmpeg_size_fallback():
    stderr = "  Stream #0:0(und): Video: h264 (High), yuv420p(tv), 1280x720 [SAR 1:1 DAR 16:9], 30 fps"
    assert _parse_ffmpeg_size(stderr) == (1280, 720)
    rotated = stderr + "\n      displaymatrix: rotation of -90.00 degrees"
    assert _parse_ffmpeg_size(rotated) == (720, 1280)
    with pytest.raises(RuntimeError):
        _parse_ffmpeg_size("geen video hier")


def test_find_ffmpeg_missing_gives_dutch_hint(monkeypatch):
    monkeypatch.setattr(render.shutil, "which", lambda name: None)
    with pytest.raises(RuntimeError, match="winget install Gyan.FFmpeg"):
        find_ffmpeg()


def test_render_clip_validates_times(tmp_path):
    if not HAS_FFMPEG:
        pytest.skip("ffmpeg niet geïnstalleerd")
    src = tmp_path / "x.mp4"
    src.write_bytes(b"")
    with pytest.raises(ValueError):
        render_clip(src, 5, 2, None, tmp_path / "out.mp4")


# ---------------------------------------------------------------- integratie

@pytest.fixture(scope="module")
def source_video(tmp_path_factory):
    if not HAS_FFMPEG:
        pytest.skip("ffmpeg niet geïnstalleerd")
    d = tmp_path_factory.mktemp("bron map")
    path = d / "bron video.mp4"
    cmd = [
        shutil.which("ffmpeg"), "-hide_banner", "-loglevel", "error", "-y",
        "-f", "lavfi", "-i", "testsrc=size=1280x720:rate=30:duration=6",
        "-f", "lavfi", "-i", "sine=frequency=440:duration=6",
        "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-shortest", str(path),
    ]
    subprocess.run(cmd, check=True)
    return path


@pytest.fixture()
def ass_in_spaced_dir(tmp_path):
    # Bootst "C:\Users\Jan de Vries\..." na: map met spaties.
    d = tmp_path / "Jan de Vries" / "clips map"
    caps = [(0.0, 1.0, "HALLO {wereld}"), (1.0, 2.5, "dit is een test")]
    return write_ass(caps, d / "clip_01.ass", uppercase=True)


@needs_ffmpeg
def test_probe_size_source(source_video):
    assert probe_size(source_video) == (1280, 720)


@needs_ffmpeg
@pytest.mark.parametrize("mode", ["crop", "blur"])
def test_render_clip_modes(source_video, ass_in_spaced_dir, mode):
    out = ass_in_spaced_dir.parent / f"uit {mode}.mp4"
    result = render_clip(source_video, 1.5, 4.5, ass_in_spaced_dir, out, mode=mode, center_x=0.3)
    assert result == out.resolve()
    assert out.exists() and out.stat().st_size > 0
    assert probe_size(out) == (1080, 1920)
    dur = _duration(out)
    assert dur == pytest.approx(3.0, abs=0.15)


@needs_ffmpeg
def test_render_clip_without_subtitles_and_odd_ass_name(source_video, tmp_path):
    out = render_clip(source_video, 0, 1, None, tmp_path / "geen subs.mp4")
    assert probe_size(out) == (1080, 1920)
    odd = write_ass([(0, 1, "x")], tmp_path / "rare map" / "clip, [1] 'x'.ass")
    out2 = render_clip(source_video, 0, 1, odd, tmp_path / "rare.mp4", mode="blur")
    assert probe_size(out2) == (1080, 1920)
    assert sorted(p.name for p in odd.parent.iterdir()) == [odd.name]  # tijdelijke kopie opgeruimd


@needs_ffmpeg
def test_render_clip_fonts_dir_with_colon_and_space(source_video, tmp_path):
    fonts = tmp_path / "fonts: map"
    fonts.mkdir()
    ass = write_ass([(0, 1, "x")], tmp_path / "clip_03.ass")
    out = render_clip(source_video, 0, 1, ass, tmp_path / "f.mp4", fonts_dir=fonts)
    assert probe_size(out) == (1080, 1920)


@needs_ffmpeg
def test_render_clip_error_contains_ffmpeg_output(tmp_path):
    bad = tmp_path / "kapot.mp4"
    bad.write_bytes(b"dit is geen video")
    with pytest.raises(RuntimeError):
        render_clip(bad, 0, 1, None, tmp_path / "o.mp4")


@needs_ffmpeg
def test_face_center_x_no_faces(source_video):
    pytest.importorskip("cv2")
    assert face_center_x(source_video, 0.0, 5.0, samples=4) is None


def test_face_center_x_without_cv2(monkeypatch, tmp_path):
    import builtins

    real_import = builtins.__import__

    def fake_import(name, *args, **kwargs):
        if name == "cv2":
            raise ImportError("geen cv2")
        return real_import(name, *args, **kwargs)

    monkeypatch.setattr(builtins, "__import__", fake_import)
    assert face_center_x(tmp_path / "x.mp4", 0, 1) is None


def _duration(path) -> float:
    ffprobe = render.find_ffprobe()
    res = subprocess.run(
        [ffprobe, "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
        capture_output=True, text=True, check=True,
    )
    return float(res.stdout.strip())

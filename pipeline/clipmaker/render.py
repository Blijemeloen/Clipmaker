"""Renderen: een fragment uit de bronvideo knippen, naar 9:16 omzetten en ondertitels inbranden.

Windows-aandachtspunt: ffmpeg-filterargumenten struikelen over Windows-paden
(``C:`` bevat een dubbele punt, backslashes zijn escape-tekens). Daarom draait ffmpeg
met ``cwd`` = de map van het ASS-bestand en verwijst het ``ass=``-filter alleen naar de
kale bestandsnaam. In- en uitvoer krijgen absolute paden als losse argumenten
(geen ``shell=True``), dus spaties in paden zijn geen probleem.
"""

from __future__ import annotations

import json
import re
import shutil
import subprocess
import uuid
from pathlib import Path

FPS = 30
_SAFE_NAME = re.compile(r"^[A-Za-z0-9._-]+$")
_FFMPEG_HINT = (
    "ffmpeg niet gevonden. Installeer het met 'winget install Gyan.FFmpeg' "
    "(daarna een nieuw terminalvenster openen) of zet ffmpeg.exe in je PATH."
)


def find_ffmpeg() -> str:
    """Geef het pad naar ffmpeg, of een RuntimeError met installatie-hint."""
    exe = shutil.which("ffmpeg")
    if not exe:
        raise RuntimeError(_FFMPEG_HINT)
    return exe


def find_ffprobe() -> str | None:
    """Geef het pad naar ffprobe (naast ffmpeg of in PATH), of None."""
    exe = shutil.which("ffprobe")
    if exe:
        return exe
    ffmpeg = shutil.which("ffmpeg")
    if ffmpeg:
        p = Path(ffmpeg)
        candidate = p.with_name("ffprobe" + p.suffix)
        if candidate.exists():
            return str(candidate)
    return None


def _run(cmd: list[str], cwd: Path | None = None) -> subprocess.CompletedProcess:
    return subprocess.run(
        cmd,
        cwd=str(cwd) if cwd else None,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=False,
    )


def _apply_rotation(w: int, h: int, rotation: float | int | None) -> tuple[int, int]:
    if rotation is not None and int(round(float(rotation))) % 180 != 0:
        return h, w
    return w, h


def probe_size(video: Path) -> tuple[int, int]:
    """Geef (breedte, hoogte) van de eerste videostream zoals ffmpeg die toont.

    Houdt rekening met rotatie-metadata (telefoonvideo's). Gebruikt ffprobe en valt
    terug op het parsen van ``ffmpeg -i``-uitvoer als ffprobe ontbreekt.
    """
    video = Path(video).resolve()
    if not video.exists():
        raise FileNotFoundError(f"Video niet gevonden: {video}")
    ffprobe = find_ffprobe()
    if ffprobe:
        res = _run([
            ffprobe, "-v", "error", "-select_streams", "v:0",
            "-show_entries", "stream=width,height:stream_tags=rotate:stream_side_data=rotation",
            "-of", "json", str(video),
        ])
        if res.returncode == 0:
            try:
                stream = json.loads(res.stdout)["streams"][0]
                rotation = stream.get("tags", {}).get("rotate")
                for sd in stream.get("side_data_list", []) or []:
                    if "rotation" in sd:
                        rotation = sd["rotation"]
                return _apply_rotation(int(stream["width"]), int(stream["height"]), rotation)
            except (KeyError, IndexError, ValueError, TypeError):
                pass
    res = _run([find_ffmpeg(), "-hide_banner", "-i", str(video)])
    return _parse_ffmpeg_size(res.stderr)


def _parse_ffmpeg_size(stderr: str) -> tuple[int, int]:
    for line in stderr.splitlines():
        if "Video:" in line:
            m = re.search(r"\b(\d{2,5})x(\d{2,5})\b", line)
            if m:
                w, h = int(m.group(1)), int(m.group(2))
                rot = re.search(r"rotation of (-?[\d.]+)", stderr)
                return _apply_rotation(w, h, rot.group(1) if rot else None)
    raise RuntimeError("Kon de videoresolutie niet bepalen met ffprobe/ffmpeg.")


def face_center_x(video: Path, start: float, end: float, samples: int = 8) -> float | None:
    """Schat de horizontale positie van gezichten (0..1 van de breedte) in [start, end].

    Neemt ``samples`` frames, detecteert gezichten met OpenCV's Haar-cascade en geeft
    de gewogen mediaan (gewicht = oppervlakte van het gezicht). Geeft None als OpenCV
    niet beschikbaar is, de video niet te openen is of er geen gezichten gevonden worden.
    """
    try:
        import cv2  # type: ignore
    except ImportError:
        return None
    try:
        cascade_path = cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
        cascade = cv2.CascadeClassifier(cascade_path)
    except Exception:
        return None
    if cascade.empty():
        return None

    cap = cv2.VideoCapture(str(Path(video)))
    if not cap.isOpened():
        return None
    found: list[tuple[float, float]] = []  # (centrum_x als fractie, gewicht)
    try:
        span = max(0.0, end - start)
        n = max(1, int(samples))
        for i in range(n):
            t = start + span * (i + 0.5) / n
            cap.set(cv2.CAP_PROP_POS_MSEC, t * 1000.0)
            ok, frame = cap.read()
            if not ok or frame is None:
                continue
            h, w = frame.shape[:2]
            if w == 0 or h == 0:
                continue
            scale = 640.0 / w if w > 640 else 1.0
            if scale != 1.0:
                frame = cv2.resize(frame, (int(w * scale), int(h * scale)))
            gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
            gray = cv2.equalizeHist(gray)
            fw = gray.shape[1]
            min_side = max(24, gray.shape[0] // 12)
            faces = cascade.detectMultiScale(
                gray, scaleFactor=1.1, minNeighbors=5, minSize=(min_side, min_side)
            )
            for (x, y, fw_face, fh_face) in faces:
                found.append(((x + fw_face / 2.0) / fw, float(fw_face * fh_face)))
    finally:
        cap.release()
    if not found:
        return None
    return min(1.0, max(0.0, _weighted_median(found)))


def _weighted_median(values: list[tuple[float, float]]) -> float:
    values = sorted(values)
    total = sum(w for _, w in values)
    acc = 0.0
    for v, w in values:
        acc += w
        if acc >= total / 2.0:
            return v
    return values[-1][0]


def _even(x: float) -> int:
    return max(2, int(round(x / 2.0)) * 2)


def _escape_filter_arg(value: str) -> str:
    """Escape een waarde voor een filteroptie binnen een -vf graaf (twee niveaus)."""
    lvl1 = re.sub(r"([\\':])", r"\\\1", value)
    return re.sub(r"([\\'\[\],;])", r"\\\1", lvl1)


def crop_box(src_w: int, src_h: int, center_x: float | None, width: int, height: int) -> tuple[int, int, int]:
    """Bereken (crop_breedte, crop_hoogte, x) voor een 9:16-uitsnede op volle hoogte."""
    cw = min(src_w, _even(src_h * width / height))
    cx = 0.5 if center_x is None else min(1.0, max(0.0, float(center_x)))
    x = int(round(cx * src_w - cw / 2.0))
    x = min(max(0, x), src_w - cw)
    return cw, src_h, x


def build_filter(
    src_w: int,
    src_h: int,
    mode: str,
    center_x: float | None,
    ass_name: str | None,
    width: int = 1080,
    height: int = 1920,
    fonts_dir: Path | str | None = None,
) -> str:
    """Bouw de ffmpeg ``-vf``-filtergraaf (puur, zonder ffmpeg aan te roepen).

    - ``crop``: 9:16-uitsnede op volle hoogte rond ``center_x`` (0..1, standaard 0.5),
      geklemd binnen het beeld, geschaald naar ``width`` x ``height``.
    - ``blur``: video passend in de breedte over een geblurde, ingezoomde kopie.
    - Bron al verticaal/smaller dan 9:16: in ``crop`` schalen + zwarte balken,
      in ``blur`` schalen over geblurde achtergrond.
    ``ass_name`` moet een kale bestandsnaam zijn (ffmpeg draait in die map).
    """
    if mode not in ("crop", "blur"):
        raise ValueError(f"Onbekende modus '{mode}': kies 'crop' of 'blur'.")
    if src_w <= 0 or src_h <= 0:
        raise ValueError(f"Ongeldige bronresolutie {src_w}x{src_h}.")
    if ass_name is not None and not _SAFE_NAME.match(ass_name):
        raise ValueError(
            f"ASS-bestandsnaam '{ass_name}' moet een kale naam zijn (letters, cijfers, . _ -)."
        )
    W, H = int(width), int(height)
    target = W / H
    src_aspect = src_w / src_h
    tail = ",setsar=1"
    if ass_name:
        tail += f",ass={ass_name}"
        if fonts_dir:
            tail += f":fontsdir={_escape_filter_arg(Path(fonts_dir).as_posix())}"
    tail += ",format=yuv420p"

    narrower = src_aspect <= target * 1.01
    if abs(src_aspect - target) <= target * 0.01:
        return f"fps={FPS},scale={W}:{H}:flags=lanczos{tail}"

    if mode == "crop" and not narrower:
        cw, ch, x = crop_box(src_w, src_h, center_x, W, H)
        return f"fps={FPS},crop={cw}:{ch}:{x}:0,scale={W}:{H}:flags=lanczos{tail}"

    # Voorgrond: passend binnen W x H.
    if src_aspect > target:
        fg_w, fg_h = W, _even(W / src_aspect)
    else:
        fg_w, fg_h = _even(H * src_aspect), H
    fg_w, fg_h = min(fg_w, W), min(fg_h, H)

    if mode == "crop":  # smaller dan 9:16: schalen + zwarte balken
        return (
            f"fps={FPS},scale={fg_w}:{fg_h}:flags=lanczos,"
            f"pad={W}:{H}:(ow-iw)/2:(oh-ih)/2:color=black{tail}"
        )

    # Achtergrond: klein schalen zodat het beeld gevuld is, blurren, weer opschalen.
    sw, sh = W // 4, H // 4
    if src_aspect > sw / sh:
        bg_w, bg_h = _even(sh * src_aspect), _even(sh)
    else:
        bg_w, bg_h = _even(sw), _even(sw / src_aspect)
    bg_w, bg_h = max(bg_w, _even(sw)), max(bg_h, _even(sh))
    return (
        f"fps={FPS},split=2[bg][fg];"
        f"[bg]scale={bg_w}:{bg_h},crop={_even(sw)}:{_even(sh)},boxblur=10:2,"
        f"scale={W}:{H},eq=brightness=-0.06[bgb];"
        f"[fg]scale={fg_w}:{fg_h}:flags=lanczos[fgs];"
        f"[bgb][fgs]overlay=(W-w)/2:(H-h)/2{tail}"
    )


def render_clip(
    video: Path,
    start: float,
    end: float,
    ass_path: Path | None,
    out_path: Path,
    mode: str = "crop",
    center_x: float | None = None,
    width: int = 1080,
    height: int = 1920,
    fonts_dir: Path | None = None,
) -> Path:
    """Render [start, end] van ``video`` als verticale clip (H.264/AAC, 30 fps).

    Ondertitels uit ``ass_path`` worden ingebrand. Gooit RuntimeError met de laatste
    regels van ffmpeg's foutuitvoer als het renderen mislukt.
    """
    ffmpeg = find_ffmpeg()
    video = Path(video).resolve()
    out_path = Path(out_path).resolve()
    if not video.exists():
        raise FileNotFoundError(f"Video niet gevonden: {video}")
    duration = float(end) - float(start)
    if duration <= 0:
        raise ValueError(f"Ongeldige clip: einde ({end}) moet na begin ({start}) liggen.")
    out_path.parent.mkdir(parents=True, exist_ok=True)

    cwd: Path | None = None
    ass_name: str | None = None
    temp_ass: Path | None = None
    if ass_path is not None:
        ass_path = Path(ass_path).resolve()
        if not ass_path.exists():
            raise FileNotFoundError(f"Ondertitelbestand niet gevonden: {ass_path}")
        cwd = ass_path.parent
        ass_name = ass_path.name
        if not _SAFE_NAME.match(ass_name):
            # Lastige tekens in de naam: tijdelijk kopiëren naar een veilige naam.
            temp_ass = cwd / f"_clipmaker_{uuid.uuid4().hex[:8]}.ass"
            shutil.copyfile(ass_path, temp_ass)
            ass_name = temp_ass.name

    src_w, src_h = probe_size(video)
    vf = build_filter(src_w, src_h, mode, center_x, ass_name, width, height, fonts_dir)
    cmd = [
        ffmpeg, "-hide_banner", "-nostdin", "-loglevel", "error", "-y",
        "-ss", f"{max(0.0, float(start)):.3f}", "-i", str(video),
        "-t", f"{duration:.3f}",
        "-map", "0:v:0", "-map", "0:a:0?",
        "-vf", vf,
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
        "-r", str(FPS),
        "-c:a", "aac", "-b:a", "160k",
        "-movflags", "+faststart",
        str(out_path),
    ]
    try:
        res = _run(cmd, cwd=cwd)
    finally:
        if temp_ass is not None:
            temp_ass.unlink(missing_ok=True)
    if res.returncode != 0 or not out_path.exists():
        tail = "\n".join(res.stderr.strip().splitlines()[-15:])
        raise RuntimeError(f"ffmpeg kon de clip niet renderen (code {res.returncode}):\n{tail}")
    return out_path

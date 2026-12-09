import json
import math
import os
import subprocess
from pathlib import Path


def probe(path: Path) -> dict:
    result = subprocess.run(
        ["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(path)],
        check=True, capture_output=True, text=True,
    )
    return json.loads(result.stdout)


def build_video_filter(source_duration: float, target_duration: float, crossfade: float = 2.0):
    if source_duration <= crossfade + 1:
        raise ValueError("Video latar terlalu pendek untuk transisi crossfade.")

    if source_duration >= target_duration:
        graph = (
            f"[1:v]trim=duration={target_duration:.3f},setpts=PTS-STARTPTS,"
            "fps=30,scale=1920:1080:force_original_aspect_ratio=decrease,"
            "pad=1920:1080:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p[vout]"
        )
        return graph, "[vout]"

    step = source_duration - crossfade
    count = max(2, math.ceil((target_duration - source_duration) / step) + 1)
    split_outputs = "".join(f"[v{i}]" for i in range(count))
    parts = [f"[1:v]split={count}{split_outputs}"]

    for i in range(count):
        parts.append(
            f"[v{i}]trim=duration={source_duration:.3f},setpts=PTS-STARTPTS,"
            "fps=30,scale=1920:1080:force_original_aspect_ratio=decrease,"
            "pad=1920:1080:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p,"
            f"settb=AVTB[v{i}p]"
        )

    current = "[v0p]"
    for i in range(1, count):
        next_label = f"[xf{i}]"
        offset = i * step
        parts.append(
            f"{current}[v{i}p]xfade=transition=fade:duration={crossfade:.3f}:"
            f"offset={offset:.3f}{next_label}"
        )
        current = next_label

    parts.append(f"{current}trim=duration={target_duration:.3f},setpts=PTS-STARTPTS[vout]")
    return ";".join(parts), "[vout]"


def render(audio_path: Path, background_path: Path, output_path: Path, target_hours: int, progress_callback):
    target_seconds = int(target_hours) * 3600
    audio_info = probe(audio_path)
    background_info = probe(background_path)

    audio_stream = next((s for s in audio_info.get("streams", []) if s.get("codec_type") == "audio"), None)
    if not audio_stream:
        raise ValueError("File instrumental tidak memiliki track audio.")
    audio_duration = float(audio_stream.get("duration") or audio_info["format"]["duration"])
    if audio_duration <= 0:
        raise ValueError("Durasi file instrumental tidak valid.")

    video_stream = next((s for s in background_info.get("streams", []) if s.get("codec_type") == "video"), None)
    if not video_stream:
        raise ValueError("File latar tidak memiliki track video.")

    source_duration = float(video_stream.get("duration") or background_info["format"]["duration"])
    graph, video_label = build_video_filter(source_duration, target_seconds)

    output_path.parent.mkdir(parents=True, exist_ok=True)
    log_path = output_path.with_suffix(".ffmpeg.log")
    filter_script_path = output_path.with_suffix(".filter.txt")
    filter_script_path.write_text(graph, encoding="utf-8")

    command = [
        "ffmpeg", "-hide_banner", "-y",
        "-stream_loop", "-1", "-i", str(audio_path),
        "-i", str(background_path),
        "-filter_complex_script", str(filter_script_path),
        "-map", video_label, "-map", "0:a:0",
        "-t", str(target_seconds),
        "-c:v", "libx264", "-preset", os.getenv("FFMPEG_PRESET", "veryfast"),
        "-crf", os.getenv("FFMPEG_CRF", "23"), "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
        "-movflags", "+faststart",
        "-progress", "pipe:1", "-nostats",
        str(output_path),
    ]

    with log_path.open("w+", encoding="utf-8") as log_file:
        process = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=log_file, text=True, bufsize=1)
        last_percent = -1
        try:
            assert process.stdout is not None
            for line in process.stdout:
                line = line.strip()
                if line.startswith("out_time_ms="):
                    try:
                        elapsed = int(line.split("=", 1)[1]) / 1_000_000
                        percent = min(99, int(elapsed / target_seconds * 100))
                        if percent != last_percent:
                            progress_callback(percent)
                            last_percent = percent
                    except ValueError:
                        pass
            code = process.wait()
            if code != 0:
                log_file.flush()
                log_file.seek(0)
                details = log_file.read()[-4000:]
                raise RuntimeError(f"FFmpeg gagal (exit {code}): {details}")
            progress_callback(100)
        finally:
            if process.poll() is None:
                process.kill()
                process.wait()
            filter_script_path.unlink(missing_ok=True)

    final_info = probe(output_path)
    final_duration = float(final_info["format"]["duration"])
    if abs(final_duration - target_seconds) > 1.0:
        raise RuntimeError(
            f"Durasi hasil tidak sesuai: {final_duration:.2f} detik, target {target_seconds} detik."
        )
    return final_duration, audio_duration, source_duration

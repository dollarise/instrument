"""Create a vertical YouTube Short from an existing video.

This is a standalone utility. It does not yet create a Supabase production
record or upload the Short to YouTube.
"""
import argparse
import subprocess
from pathlib import Path


def create_short(source: Path, output: Path, start: float, duration: float) -> None:
    if not source.is_file():
        raise FileNotFoundError(f"Video sumber tidak ditemukan: {source}")
    if start < 0:
        raise ValueError("Waktu mulai tidak boleh negatif.")
    if duration <= 0 or duration > 60:
        raise ValueError("Durasi Shorts harus lebih dari 0 dan maksimal 60 detik.")

    output.parent.mkdir(parents=True, exist_ok=True)
    command = [
        "ffmpeg", "-hide_banner", "-y",
        "-ss", str(start),
        "-i", str(source),
        "-t", str(duration),
        "-map", "0:v:0",
        "-map", "0:a:0?",
        "-vf",
        "scale=1080:1920:force_original_aspect_ratio=increase,"
        "crop=1080:1920,setsar=1,fps=30,format=yuv420p",
        "-c:v", "libx264",
        "-preset", "veryfast",
        "-crf", "23",
        "-c:a", "aac",
        "-b:a", "192k",
        "-movflags", "+faststart",
        str(output),
    ]
    subprocess.run(command, check=True)


def main() -> None:
    parser = argparse.ArgumentParser(description="Potong video menjadi YouTube Short vertikal.")
    parser.add_argument("--input", required=True, type=Path, help="File MP4 sumber")
    parser.add_argument("--output", required=True, type=Path, help="File MP4 hasil")
    parser.add_argument("--start", type=float, default=0, help="Mulai pada detik ke-")
    parser.add_argument("--duration", type=float, default=30, help="Durasi 1-60 detik")
    args = parser.parse_args()
    create_short(args.input, args.output, args.start, args.duration)
    print(f"Short berhasil dibuat: {args.output}")


if __name__ == "__main__":
    main()

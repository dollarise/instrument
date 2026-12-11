import os
import signal
import socket
import tempfile
import threading
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import quote

import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

from render import render

SUPABASE_URL = os.environ["SUPABASE_URL"].rstrip("/")
SERVICE_KEY = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
WORKER_ID = os.getenv("WORKER_ID", socket.gethostname())
GOOGLE_CLIENT_ID = os.getenv("GOOGLE_OAUTH_CLIENT_ID", "")
GOOGLE_CLIENT_SECRET = os.getenv("GOOGLE_OAUTH_CLIENT_SECRET", "")
GOOGLE_REFRESH_TOKEN = os.getenv("GOOGLE_OAUTH_REFRESH_TOKEN", "")
DRIVE_UPLOAD_CHUNK = 8 * 1024 * 1024
POLL_SECONDS = int(os.getenv("POLL_SECONDS", "15"))
OUTPUT_DIR = Path(os.getenv("WORKER_TMP_DIR", "/tmp/instrument-worker"))
HEADERS = {"apikey": SERVICE_KEY, "Authorization": f"Bearer {SERVICE_KEY}"}
_SESSION_LOCAL = threading.local()
_SHUTDOWN_REQUESTED = False


class WorkerShutdown(Exception):
    pass


def handle_shutdown(signum, frame):
    global _SHUTDOWN_REQUESTED
    _SHUTDOWN_REQUESTED = True
    print(f"Received shutdown signal {signum}; stopping active work safely", flush=True)
    raise WorkerShutdown(f"Worker shutdown requested by signal {signum}")


def check_shutdown():
    if _SHUTDOWN_REQUESTED:
        raise WorkerShutdown("Worker shutdown requested; stopping current production")


def get_session():
    session = getattr(_SESSION_LOCAL, "session", None)
    if session is None:
        retry = Retry(
            total=8, connect=8, read=5, status=5,
            backoff_factor=1.0,
            status_forcelist=(429, 500, 502, 503, 504),
            allowed_methods=frozenset(("GET", "PATCH", "PUT")),
            respect_retry_after_header=True,
        )
        adapter = HTTPAdapter(max_retries=retry, pool_connections=4, pool_maxsize=4)
        session = requests.Session()
        session.headers.update(HEADERS)
        session.mount("https://", adapter)
        session.mount("http://", adapter)
        _SESSION_LOCAL.session = session
    return session


def utc_now():
    return datetime.now(timezone.utc)


def iso_after(seconds):
    return (utc_now() + timedelta(seconds=seconds)).isoformat()


def rest(path):
    return f"{SUPABASE_URL}/rest/v1/{path}"


def storage_url(bucket, path):
    return f"{SUPABASE_URL}/storage/v1/object/{bucket}/{quote(path, safe='/')}"


def claim_job():
    response = get_session().post(
        rest("rpc/claim_next_instrument_production"),
        json={"p_worker_id": WORKER_ID},
        timeout=30,
    )
    response.raise_for_status()
    jobs = response.json()
    return jobs[0] if jobs else None


def update_job(job_id, payload):
    response = get_session().patch(
        rest(f"productions?id=eq.{job_id}&worker_id=eq.{quote(WORKER_ID)}&status=eq.processing"),
        json=payload,
        headers={"Prefer": "return=representation"},
        timeout=30,
    )
    response.raise_for_status()
    if not response.json():
        raise RuntimeError(f"Production {job_id} update matched no active row for worker {WORKER_ID}.")


def heartbeat_loop(job_id, stop_event):
    while not stop_event.wait(30):
        try:
            update_job(job_id, {
                "lease_expires_at": iso_after(1800),
                "updated_at": utc_now().isoformat(),
            })
        except Exception as exc:
            print(f"Heartbeat warning for {job_id}: {exc}", flush=True)


def download_source(bucket, path, destination):
    response = get_session().get(storage_url(bucket, path), stream=True, timeout=(30, 300))
    response.raise_for_status()
    with destination.open("wb") as target:
        for chunk in response.iter_content(chunk_size=8 * 1024 * 1024):
            if chunk:
                target.write(chunk)


def google_access_token():
    if not all((GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN)):
        raise RuntimeError("Google Drive belum dikonfigurasi: periksa tiga secret OAuth di GitHub.")
    response = get_session().post(
        "https://oauth2.googleapis.com/token",
        data={
            "client_id": GOOGLE_CLIENT_ID,
            "client_secret": GOOGLE_CLIENT_SECRET,
            "refresh_token": GOOGLE_REFRESH_TOKEN,
            "grant_type": "refresh_token",
        },
        timeout=30,
    )
    response.raise_for_status()
    token = response.json().get("access_token")
    if not token:
        raise RuntimeError("Google OAuth tidak mengembalikan access token.")
    return token


def upload_result_to_drive(local_file, production_title, production_id, progress_callback=None):
    token = google_access_token()
    file_name = f"{production_title[:120]} - {production_id[:8]}.mp4"
    size = local_file.stat().st_size
    metadata = {"name": file_name, "mimeType": "video/mp4"}
    response = requests.post(
        "https://www.googleapis.com/upload/drive/v3/files",
        params={"uploadType": "resumable", "fields": "id,name,mimeType,webViewLink"},
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json; charset=UTF-8",
            "X-Upload-Content-Type": "video/mp4",
            "X-Upload-Content-Length": str(size),
        },
        json=metadata,
        timeout=60,
    )
    if not response.ok:
        # Preserve Google's structured error so permission, scope, quota, and
        # policy failures can be distinguished without exposing OAuth secrets.
        detail = (response.text or "")[:2000]
        raise RuntimeError(
            f"Google Drive session creation failed (HTTP {response.status_code}): {detail}"
        )
    upload_url = response.headers.get("Location")
    if not upload_url:
        raise RuntimeError("Google Drive tidak memberikan URL upload resumable.")

    uploaded = 0
    if progress_callback:
        progress_callback(0)
    with local_file.open("rb") as source:
        while uploaded < size:
            chunk = source.read(DRIVE_UPLOAD_CHUNK)
            if not chunk:
                break
            end = uploaded + len(chunk) - 1
            part = get_session().put(
                upload_url,
                data=chunk,
                headers={
                    "Content-Length": str(len(chunk)),
                    "Content-Range": f"bytes {uploaded}-{end}/{size}",
                },
                timeout=(60, 600),
            )
            if part.status_code in (200, 201):
                result = part.json()
                if progress_callback:
                    progress_callback(100)
                return {
                    "id": result["id"],
                    "name": result.get("name", file_name),
                    "mimeType": result.get("mimeType", "video/mp4"),
                    "webViewLink": result.get("webViewLink", ""),
                }
            if part.status_code == 308:
                range_header = part.headers.get("Range", "")
                if range_header.startswith("bytes=0-"):
                    uploaded = int(range_header.split("-", 1)[1]) + 1
                else:
                    uploaded = end + 1
                source.seek(uploaded)
                if progress_callback:
                    progress_callback(min(100, int(uploaded * 100 / size)))
                continue
            part.raise_for_status()
    raise RuntimeError("Upload Google Drive berhenti sebelum file selesai dikirim.")


def process_job(job):
    check_shutdown()
    job_id = job["id"]
    user_id = job["user_id"]
    hours = int(job["target_duration_hours"])
    if hours < 1 or hours > 6:
        raise ValueError("Durasi produksi harus 1 sampai 6 jam.")
    if not job.get("background_video_path"):
        raise ValueError("File video latar belum lengkap.")
    metadata = job.get("metadata") or {}
    if not isinstance(metadata, dict):
        metadata = {}
    test_duration_minutes = None
    if isinstance(metadata, dict) and metadata.get("test_duration_minutes") is not None:
        test_duration_minutes = int(metadata["test_duration_minutes"])
        if test_duration_minutes < 1 or test_duration_minutes > 60:
            raise ValueError("Mode tes hanya mengizinkan durasi 1 sampai 60 menit.")
    track_items = metadata.get("audio_tracks") if isinstance(metadata, dict) else None
    valid_items = [item for item in (track_items or []) if isinstance(item, dict) and item.get("path")]
    track_paths = [item["path"] for item in valid_items]
    track_weights = [float(item.get("duration_weight") or 1) for item in valid_items]
    if not track_paths and job.get("audio_path"):
        track_paths = [job["audio_path"]]
        track_weights = [1.0]
    if len(track_paths) != 1:
        raise ValueError(
            f"Produksi Stillora Ambient harus memakai tepat satu file musik Suno; "
            f"terdeteksi {len(track_paths)} trek."
        )
    rain_source = metadata.get("rain_path") if isinstance(metadata, dict) else None
    if rain_source:
        raise ValueError(
            "Audio hujan terpisah tidak diizinkan. Suara hujan harus sudah menyatu di dalam satu file musik Suno."
        )
    for source_path in track_paths + [job["background_video_path"]]:
        if not isinstance(source_path, str) or not source_path.startswith(f"{user_id}/"):
            raise ValueError("Path sumber tidak sesuai dengan pemilik produksi.")

    stop_heartbeat = threading.Event()
    heartbeat = threading.Thread(target=heartbeat_loop, args=(job_id, stop_heartbeat), daemon=True)
    heartbeat.start()
    try:
        OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(prefix=f"instrument-{job_id}-", dir=OUTPUT_DIR) as temp:
            temp_dir = Path(temp)
            progress_metadata = dict(metadata)

            def set_progress(stage, percent, detail):
                check_shutdown()
                progress_metadata["progress"] = {
                    "stage": stage,
                    "detail": detail,
                    "updated_at": utc_now().isoformat(),
                }
                try:
                    update_job(job_id, {
                        "render_progress": max(0, min(100, int(percent))),
                        "metadata": progress_metadata,
                        "updated_at": utc_now().isoformat(),
                    })
                except WorkerShutdown:
                    raise
                except Exception as exc:
                    print(f"Progress update warning for {job_id} at {percent}%: {exc}", flush=True)

            set_progress("preparing", 0, "Menyiapkan bahan produksi di server.")
            audio_paths = []
            source_total = len(track_paths) + (1 if rain_source else 0) + 1
            source_done = 0

            for index, source_path in enumerate(track_paths):
                check_shutdown()
                local_audio = temp_dir / f"music-{index:02d}"
                set_progress("downloading", 1 + int(source_done / source_total * 9), f"Mengunduh bagian musik {index + 1} dari {len(track_paths)}.")
                print(f"Downloading music source {index + 1}/{len(track_paths)}", flush=True)
                download_source("instrument-audio", source_path, local_audio)
                check_shutdown()
                source_done += 1
                set_progress("downloading", 1 + int(source_done / source_total * 9), f"Bagian musik {index + 1} dari {len(track_paths)} selesai diunduh.")
                print(f"Music source {index + 1}/{len(track_paths)} downloaded", flush=True)
                audio_paths.append(local_audio)

            rain_audio = None
            if rain_source:
                rain_audio = temp_dir / "rain-atmosphere"
                set_progress("downloading", 1 + int(source_done / source_total * 9), "Mengunduh lapisan suara hujan.")
                download_source("instrument-audio", rain_source, rain_audio)
                check_shutdown()
                source_done += 1
                set_progress("downloading", 1 + int(source_done / source_total * 9), "Lapisan suara hujan selesai diunduh.")

            background = temp_dir / "source-background"
            output = temp_dir / "final.mp4"
            check_shutdown()
            set_progress("downloading", 1 + int(source_done / source_total * 9), "Mengunduh video latar.")
            print("Downloading background video source", flush=True)
            download_source("instrument-background", job["background_video_path"], background)
            check_shutdown()
            source_done += 1
            set_progress("preparing_render", 10, "Semua bahan siap. Menyiapkan loop dan timeline video.")
            print("Background video source downloaded", flush=True)

            def progress(percent):
                overall = 10 + int(max(0, min(100, percent)) * 0.8)
                set_progress("rendering", overall, f"Render video FFmpeg berjalan ({percent}%).")

            print("Starting FFmpeg render", flush=True)
            duration, audio_duration, background_duration = render(
                audio_paths, background, output, hours, progress, rain_path=rain_audio,
                track_weights=track_weights,
                target_duration_seconds=(test_duration_minutes * 60) if test_duration_minutes else None,
            )
            check_shutdown()
            print(f"FFmpeg render completed: {duration:.2f} seconds", flush=True)
            print("Starting Google Drive upload", flush=True)

            def drive_progress(percent):
                overall = 90 + int(max(0, min(100, percent)) * 0.09)
                set_progress("uploading_drive", overall, f"Mengunggah hasil ke Google Drive ({percent}%).")

            drive_file = upload_result_to_drive(output, job.get("title") or "Instrument Video", job_id, drive_progress)
            check_shutdown()
            print(f"Google Drive upload completed: {drive_file['id']}", flush=True)
            update_job(job_id, {
                "status": "rendered",
                "rendered_video_path": None,
                "drive_file_id": drive_file["id"],
                "drive_file_name": drive_file["name"],
                "drive_mime_type": drive_file["mimeType"],
                "drive_web_view_link": drive_file.get("webViewLink") or None,
                "output_duration_seconds": duration,
                "audio_duration_seconds": audio_duration,
                "background_duration_seconds": background_duration,
                "render_progress": 100,
                "metadata": {**progress_metadata, "progress": {"stage": "completed", "detail": "Video selesai dirender dan tersimpan di Google Drive.", "updated_at": utc_now().isoformat()}},
                "render_completed_at": utc_now().isoformat(),
                "lease_expires_at": None,
                "updated_at": utc_now().isoformat(),
            })
    finally:
        stop_heartbeat.set()
        heartbeat.join(timeout=3)


def main():
    signal.signal(signal.SIGTERM, handle_shutdown)
    signal.signal(signal.SIGINT, handle_shutdown)
    print(f"Instrument render worker online: {WORKER_ID}", flush=True)
    while not _SHUTDOWN_REQUESTED:
        try:
            job = claim_job()
            if not job:
                time.sleep(POLL_SECONDS)
                continue
            print(f"Claimed production {job['id']}", flush=True)
            try:
                process_job(job)
                print(f"Rendered production {job['id']}", flush=True)
            except Exception as exc:
                print(f"Production {job['id']} failed: {exc}", flush=True)
                attempts = int(job.get("attempt_count") or 1)
                # A failed job is terminal: diagnose before any manual re-queue.
                status = "failed"
                try:
                    raw_failed_metadata = job.get("metadata")
                    failed_metadata = dict(raw_failed_metadata) if isinstance(raw_failed_metadata, dict) else {}
                    failed_metadata["progress"] = {"stage": "failed", "detail": str(exc)[:500], "updated_at": utc_now().isoformat()}
                    update_job(job["id"], {
                    "status": status,
                    "metadata": failed_metadata,
                    "error_message": str(exc)[:2000],
                    "lease_expires_at": None,
                    "worker_id": None,
                    "updated_at": utc_now().isoformat(),
                    })
                except Exception as update_exc:
                    print("Could not persist failure state: " + str(update_exc), flush=True)
                if _SHUTDOWN_REQUESTED:
                    print("Worker shutdown completed after marking active production failed", flush=True)
                    break
        except Exception as exc:
            if _SHUTDOWN_REQUESTED:
                print(f"Worker stopping: {exc}", flush=True)
                break
            print(f"Worker loop error: {exc}", flush=True)
            time.sleep(POLL_SECONDS)
    print("Instrument render worker stopped", flush=True)


if __name__ == "__main__":
    main()

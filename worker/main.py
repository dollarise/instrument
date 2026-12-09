import os
import socket
import tempfile
import threading
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import quote

import requests

from render import render

SUPABASE_URL = os.environ["SUPABASE_URL"].rstrip("/")
SERVICE_KEY = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
WORKER_ID = os.getenv("WORKER_ID", socket.gethostname())
POLL_SECONDS = int(os.getenv("POLL_SECONDS", "15"))
OUTPUT_DIR = Path(os.getenv("WORKER_TMP_DIR", "/tmp/instrument-worker"))
HEADERS = {"apikey": SERVICE_KEY, "Authorization": f"Bearer {SERVICE_KEY}"}
SESSION = requests.Session()
SESSION.headers.update(HEADERS)


def utc_now():
    return datetime.now(timezone.utc)


def iso_after(seconds):
    return (utc_now() + timedelta(seconds=seconds)).isoformat()


def rest(path):
    return f"{SUPABASE_URL}/rest/v1/{path}"


def storage_url(bucket, path):
    return f"{SUPABASE_URL}/storage/v1/object/{bucket}/{quote(path, safe='/')}"


def claim_job():
    response = SESSION.post(
        rest("rpc/claim_next_instrument_production"),
        json={"p_worker_id": WORKER_ID},
        timeout=30,
    )
    response.raise_for_status()
    jobs = response.json()
    return jobs[0] if jobs else None


def update_job(job_id, payload):
    response = SESSION.patch(
        rest(f"productions?id=eq.{job_id}&worker_id=eq.{quote(WORKER_ID)}&status=eq.processing"),
        json=payload,
        headers={"Prefer": "return=minimal"},
        timeout=30,
    )
    response.raise_for_status()


def heartbeat_loop(job_id, stop_event):
    while not stop_event.wait(60):
        try:
            update_job(job_id, {
                "lease_expires_at": iso_after(600),
                "updated_at": utc_now().isoformat(),
            })
        except Exception as exc:
            print(f"Heartbeat warning for {job_id}: {exc}", flush=True)


def download_source(bucket, path, destination):
    response = SESSION.get(storage_url(bucket, path), stream=True, timeout=(30, 300))
    response.raise_for_status()
    with destination.open("wb") as target:
        for chunk in response.iter_content(chunk_size=8 * 1024 * 1024):
            if chunk:
                target.write(chunk)


def upload_result(path, local_file):
    headers = dict(HEADERS)
    headers["Content-Type"] = "video/mp4"
    headers["x-upsert"] = "true"
    with local_file.open("rb") as source:
        response = SESSION.post(
            storage_url("instrument-rendered", path),
            data=source,
            headers=headers,
            timeout=(60, 3600),
        )
    response.raise_for_status()


def process_job(job):
    job_id = job["id"]
    user_id = job["user_id"]
    hours = int(job["target_duration_hours"])
    if hours < 1 or hours > 6:
        raise ValueError("Durasi produksi harus 1 sampai 6 jam.")
    if not job.get("audio_path") or not job.get("background_video_path"):
        raise ValueError("File audio atau video latar belum lengkap.")

    stop_heartbeat = threading.Event()
    heartbeat = threading.Thread(target=heartbeat_loop, args=(job_id, stop_heartbeat), daemon=True)
    heartbeat.start()
    try:
        OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(prefix=f"instrument-{job_id}-", dir=OUTPUT_DIR) as temp:
            temp_dir = Path(temp)
            audio = temp_dir / "source-audio"
            background = temp_dir / "source-background"
            output = temp_dir / "final.mp4"

            download_source("instrument-audio", job["audio_path"], audio)
            download_source("instrument-background", job["background_video_path"], background)

            def progress(percent):
                update_job(job_id, {
                    "render_progress": percent,
                    "updated_at": utc_now().isoformat(),
                })

            duration, audio_duration, background_duration = render(audio, background, output, hours, progress)
            output_path = f"{user_id}/{job_id}/final.mp4"
            upload_result(output_path, output)
            update_job(job_id, {
                "status": "rendered",
                "rendered_video_path": output_path,
                "output_duration_seconds": duration,
                "audio_duration_seconds": audio_duration,
                "background_duration_seconds": background_duration,
                "render_progress": 100,
                "render_completed_at": utc_now().isoformat(),
                "lease_expires_at": None,
                "updated_at": utc_now().isoformat(),
            })
    finally:
        stop_heartbeat.set()
        heartbeat.join(timeout=3)


def main():
    print(f"Instrument render worker online: {WORKER_ID}", flush=True)
    while True:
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
                status = "failed" if attempts >= 3 else "queued"
                update_job(job["id"], {
                    "status": status,
                    "error_message": str(exc)[:2000],
                    "lease_expires_at": None,
                    "worker_id": None,
                    "updated_at": utc_now().isoformat(),
                })
        except Exception as exc:
            print(f"Worker loop error: {exc}", flush=True)
            time.sleep(POLL_SECONDS)


if __name__ == "__main__":
    main()

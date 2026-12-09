"""GitHub Actions one-job worker adapter.

The existing Supabase/FFmpeg implementation lives in worker/main.py and
worker/render.py. This adapter reuses it without maintaining a permanent
polling process on a hosted runner.
"""
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LEGACY_WORKER_DIR = ROOT / "worker"
if str(LEGACY_WORKER_DIR) not in sys.path:
    sys.path.insert(0, str(LEGACY_WORKER_DIR))

from main import claim_job, process_job, update_job, utc_now  # noqa: E402


def run_once() -> bool:
    """Claim and process at most one production. Return False when queue is empty."""
    job = claim_job()
    if not job:
        print("Tidak ada pekerjaan render dalam antrean.", flush=True)
        return False

    job_id = job["id"]
    print(f"Memproses produksi {job_id}.", flush=True)
    try:
        process_job(job)
        print(f"Render produksi {job_id} selesai.", flush=True)
    except Exception as exc:
        print(f"Render produksi {job_id} gagal: {exc}", flush=True)
        attempts = int(job.get("attempt_count") or 1)
        status = "failed" if attempts >= 3 else "queued"
        update_job(job_id, {
            "status": status,
            "error_message": str(exc)[:2000],
            "lease_expires_at": None,
            "worker_id": None,
            "updated_at": utc_now().isoformat(),
        })
        raise
    return True

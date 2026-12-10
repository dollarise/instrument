"""Entry point used by .github/workflows/render.yml.

Reuse the canonical worker implementation in worker/main.py. Release a
claimed job when GitHub sends SIGTERM/SIGINT so it is not stranded as
"processing" after a hosted runner is stopped.
"""
import signal
import sys
from pathlib import Path

# Running this file directly puts render-worker/ (not the repository root's
# worker/ directory) on sys.path. Add worker/ so "main" resolves to
# worker/main.py, avoiding the render-worker/worker.py adapter self-import.
REPOSITORY_ROOT = Path(__file__).resolve().parents[1]
WORKER_MODULE_DIR = REPOSITORY_ROOT / "worker"
sys.path.insert(0, str(WORKER_MODULE_DIR))

from main import claim_job, process_job, update_job, utc_now


_active_job_id = None


def _handle_shutdown(signum, _frame):
    global _active_job_id
    if _active_job_id:
        try:
            update_job(_active_job_id, {
                "status": "queued",
                "worker_id": None,
                "lease_expires_at": None,
                "render_progress": 0,
                "error_message": (
                    f"Worker dihentikan GitHub Actions (signal {signum}); "
                    "pekerjaan dikembalikan ke antrean."
                ),
                "updated_at": utc_now().isoformat(),
            })
            print(
                f"Shutdown signal {signum}: production {_active_job_id} "
                "returned to queue.",
                flush=True,
            )
        except Exception as exc:
            print(
                f"Could not release production {_active_job_id} on shutdown: {exc}",
                flush=True,
            )
    raise SystemExit(128 + signum)


def run_once() -> bool:
    """Claim and process at most one production. Return False when queue is empty."""
    global _active_job_id
    signal.signal(signal.SIGTERM, _handle_shutdown)
    signal.signal(signal.SIGINT, _handle_shutdown)

    job = claim_job()
    if not job:
        print("Tidak ada pekerjaan render dalam antrean.", flush=True)
        return False

    job_id = job["id"]
    _active_job_id = job_id
    print(f"Memproses produksi {job_id}.", flush=True)
    try:
        process_job(job)
        print(f"Render produksi {job_id} selesai.", flush=True)
    except SystemExit:
        raise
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
    finally:
        _active_job_id = None
    return True


if __name__ == "__main__":
    run_once()

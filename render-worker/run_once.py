"""Entry point used by .github/workflows/render.yml."""
from worker import run_once


if __name__ == "__main__":
    run_once()

"""Console entry point for the PDF renderer service."""

import uvicorn


def main() -> None:
    uvicorn.run("app.main:app", host="0.0.0.0", port=8004)

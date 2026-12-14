"""Console entry point for the document intelligence HTTP service."""

import uvicorn


def main() -> None:
    """Run the FastAPI application on the service's default port."""
    uvicorn.run("app.main:app", host="0.0.0.0", port=8002)

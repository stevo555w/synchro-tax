"""Authenticated render and bounded tabular-export routes."""

import re

from app.core.security import verify_signature
from app.schemas.models import (
    DeclarationRenderIn,
    InvoiceRenderIn,
    ReceiptRenderIn,
    TabularExportIn,
)
from app.services.core_service import (
    render_declaration,
    render_invoice,
    render_receipt,
    render_table,
    sha256_hex,
)
from fastapi import APIRouter, Depends, Response

router = APIRouter(
    prefix="/v1",
    dependencies=[Depends(verify_signature)],
    tags=["render"],
)


def _file_response(data: bytes, media_type: str, filename: str) -> Response:
    safe_filename = re.sub(r"[^A-Za-z0-9._-]", "_", filename)[:100] or "export.bin"
    response = Response(content=data, media_type=media_type)
    response.headers["Content-Disposition"] = f'attachment; filename="{safe_filename}"'
    response.headers["X-SHA256"] = sha256_hex(data)
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response


@router.post("/render/invoice", response_class=Response)
def v1_render_invoice(payload: InvoiceRenderIn) -> Response:
    filename = f"invoice-{payload.id.hex}.pdf"
    return _file_response(render_invoice(payload), "application/pdf", filename)


@router.post("/render/receipt", response_class=Response)
def v1_render_receipt(payload: ReceiptRenderIn) -> Response:
    filename = f"receipt-{payload.id.hex}.pdf"
    return _file_response(render_receipt(payload), "application/pdf", filename)


@router.post("/render/declaration", response_class=Response)
def v1_render_declaration(payload: DeclarationRenderIn) -> Response:
    filename = f"declaration-{payload.declaration_case.reference}.pdf"
    return _file_response(render_declaration(payload), "application/pdf", filename)


@router.post("/export/table", response_class=Response)
def v1_export_table(payload: TabularExportIn) -> Response:
    data, media_type, extension = render_table(payload)
    filename = f"{payload.file_name}.{extension}"
    return _file_response(data, media_type, filename)

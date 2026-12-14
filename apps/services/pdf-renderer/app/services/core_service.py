"""Data-driven exports using fixed, versioned layouts and no caller templates."""

import csv
import hashlib
import math
import re
from decimal import Decimal
from functools import lru_cache
from io import BytesIO, StringIO
from pathlib import Path
from typing import Literal, cast
from xml.sax.saxutils import escape

import arabic_reshaper
from app.core.config import settings
from app.schemas.models import (
    CalculationSummary,
    CellValue,
    DeclarationRenderIn,
    InvoiceLineIn,
    InvoiceRenderIn,
    ObligationSummary,
    PartyInfo,
    ReceiptRenderIn,
    TabularExportIn,
)
from bidi.algorithm import get_display
from fastapi import HTTPException, status
from openpyxl import Workbook
from openpyxl.cell import WriteOnlyCell
from openpyxl.cell.cell import Cell
from openpyxl.worksheet.worksheet import Worksheet
from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT, TA_RIGHT
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfgen.canvas import Canvas
from reportlab.platypus import (
    BaseDocTemplate,
    Flowable,
    LongTable,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

BUILTIN_TEMPLATE_VERSION = "1.0.0"
MAX_OUTPUT_BYTES = 8 * 1024 * 1024
MAX_EXPORT_PDF_ROWS = 2500
CSV_MIME_TYPE = "text/csv; charset=utf-8"
XLSX_MIME_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

type Labels = dict[str, str]
_TEXT: dict[str, Labels] = {
    "fr": {
        "invoice": "Facture",
        "quote": "Devis",
        "credit_note": "Avoir",
        "draft": "BROUILLON — NON ÉMIS",
        "issued": "ÉMIS",
        "cancelled": "ANNULÉ",
        "issuer": "Émis par",
        "customer": "Facturé à",
        "reference": "Référence",
        "issue_date": "Date d’émission",
        "due_date": "Date d’échéance",
        "description": "Description",
        "quantity": "Quantité",
        "unit_price": "Prix unitaire",
        "tax": "Taxe",
        "discount": "Remise",
        "line_net": "Net de ligne",
        "line_tax": "Taxe de ligne",
        "subtotal": "Sous-total",
        "tax_total": "Total des taxes",
        "total": "Total à payer",
        "notes": "Notes",
        "receipt": "Reçu de paiement",
        "receipt_number": "Numéro du reçu",
        "payment_reference": "Référence de paiement",
        "provider_reference": "Référence prestataire",
        "payment_method": "Mode de paiement",
        "amount_paid": "Montant payé",
        "issued_at": "Date d’émission",
        "sandbox": "PAIEMENT DE TEST",
        "template": "Modèle interne",
        "declaration": "Synthèse de déclaration",
        "kind": "Type de déclaration",
        "original": "Originale",
        "amending": "Rectificative",
        "amends_reference": "Déclaration rectifiée",
        "amendment_reason": "Motif de rectification",
        "tax_authority": "Administration fiscale",
        "fiscal_year": "Exercice fiscal",
        "period": "Période",
        "due_date_short": "Échéance",
        "obligation": "Obligation",
        "status": "Statut",
        "calculation": "Calcul fiscal",
        "tax_amount": "Montant calculé",
        "calculation_period": "Période du calcul",
        "calculated_at": "Calculé le",
        "official": "Calcul officiel",
        "demonstration": "Démonstration",
        "review_required": "Révision requise",
        "submitted_at": "Date de transmission",
        "external_reference": "Référence externe",
        "confirmed_at": "Date de confirmation",
        "confirmation_source": "Source de confirmation",
        "integration": "Intégration",
        "manual_proof": "Justificatif manuel",
        "export": "Export",
        "footer": "Document généré depuis les données fournies.",
    },
    "en": {
        "invoice": "Invoice",
        "quote": "Quote",
        "credit_note": "Credit note",
        "draft": "DRAFT — NOT ISSUED",
        "issued": "ISSUED",
        "cancelled": "CANCELLED",
        "issuer": "Issued by",
        "customer": "Bill to",
        "reference": "Reference",
        "issue_date": "Issue date",
        "due_date": "Due date",
        "description": "Description",
        "quantity": "Quantity",
        "unit_price": "Unit price",
        "tax": "Tax",
        "discount": "Discount",
        "line_net": "Line net",
        "line_tax": "Line tax",
        "subtotal": "Subtotal",
        "tax_total": "Total tax",
        "total": "Amount due",
        "notes": "Notes",
        "receipt": "Payment receipt",
        "receipt_number": "Receipt number",
        "payment_reference": "Payment reference",
        "provider_reference": "Provider reference",
        "payment_method": "Payment method",
        "amount_paid": "Amount paid",
        "issued_at": "Issued at",
        "sandbox": "TEST PAYMENT",
        "template": "Built-in template",
        "declaration": "Declaration summary",
        "kind": "Declaration type",
        "original": "Original",
        "amending": "Amending",
        "amends_reference": "Amended declaration",
        "amendment_reason": "Amendment reason",
        "tax_authority": "Tax authority",
        "fiscal_year": "Fiscal year",
        "period": "Period",
        "due_date_short": "Due date",
        "obligation": "Obligation",
        "status": "Status",
        "calculation": "Tax calculation",
        "tax_amount": "Calculated amount",
        "calculation_period": "Calculation period",
        "calculated_at": "Calculated at",
        "official": "Official calculation",
        "demonstration": "Demonstration",
        "review_required": "Review required",
        "submitted_at": "Submitted at",
        "external_reference": "External reference",
        "confirmed_at": "Confirmation date",
        "confirmation_source": "Confirmation source",
        "integration": "Integration",
        "manual_proof": "Manual proof",
        "export": "Export",
        "footer": "Generated from the supplied data.",
    },
    "es": {
        "invoice": "Factura",
        "quote": "Presupuesto",
        "credit_note": "Nota de crédito",
        "draft": "BORRADOR — NO EMITIDA",
        "issued": "EMITIDA",
        "cancelled": "ANULADA",
        "issuer": "Emitido por",
        "customer": "Facturar a",
        "reference": "Referencia",
        "issue_date": "Fecha de emisión",
        "due_date": "Fecha de vencimiento",
        "description": "Descripción",
        "quantity": "Cantidad",
        "unit_price": "Precio unitario",
        "tax": "Impuesto",
        "discount": "Descuento",
        "line_net": "Neto de línea",
        "line_tax": "Impuesto de línea",
        "subtotal": "Subtotal",
        "tax_total": "Total de impuestos",
        "total": "Total a pagar",
        "notes": "Notas",
        "receipt": "Recibo de pago",
        "receipt_number": "Número de recibo",
        "payment_reference": "Referencia de pago",
        "provider_reference": "Referencia del proveedor",
        "payment_method": "Método de pago",
        "amount_paid": "Importe pagado",
        "issued_at": "Fecha de emisión",
        "sandbox": "PAGO DE PRUEBA",
        "template": "Plantilla integrada",
        "declaration": "Resumen de declaración",
        "kind": "Tipo de declaración",
        "original": "Original",
        "amending": "Rectificativa",
        "amends_reference": "Declaración rectificada",
        "amendment_reason": "Motivo de rectificación",
        "tax_authority": "Autoridad fiscal",
        "fiscal_year": "Año fiscal",
        "period": "Período",
        "due_date_short": "Vencimiento",
        "obligation": "Obligación",
        "status": "Estado",
        "calculation": "Cálculo fiscal",
        "tax_amount": "Importe calculado",
        "calculation_period": "Período del cálculo",
        "calculated_at": "Calculado el",
        "official": "Cálculo oficial",
        "demonstration": "Demostración",
        "review_required": "Revisión requerida",
        "submitted_at": "Fecha de presentación",
        "external_reference": "Referencia externa",
        "confirmed_at": "Fecha de confirmación",
        "confirmation_source": "Origen de confirmación",
        "integration": "Integración",
        "manual_proof": "Justificante manual",
        "export": "Exportación",
        "footer": "Documento generado a partir de los datos proporcionados.",
    },
    "pt": {
        "invoice": "Fatura",
        "quote": "Orçamento",
        "credit_note": "Nota de crédito",
        "draft": "RASCUNHO — NÃO EMITIDA",
        "issued": "EMITIDA",
        "cancelled": "CANCELADA",
        "issuer": "Emitido por",
        "customer": "Faturar para",
        "reference": "Referência",
        "issue_date": "Data de emissão",
        "due_date": "Data de vencimento",
        "description": "Descrição",
        "quantity": "Quantidade",
        "unit_price": "Preço unitário",
        "tax": "Imposto",
        "discount": "Desconto",
        "line_net": "Líquido da linha",
        "line_tax": "Imposto da linha",
        "subtotal": "Subtotal",
        "tax_total": "Total de impostos",
        "total": "Total a pagar",
        "notes": "Observações",
        "receipt": "Recibo de pagamento",
        "receipt_number": "Número do recibo",
        "payment_reference": "Referência de pagamento",
        "provider_reference": "Referência do prestador",
        "payment_method": "Método de pagamento",
        "amount_paid": "Valor pago",
        "issued_at": "Data de emissão",
        "sandbox": "PAGAMENTO DE TESTE",
        "template": "Modelo integrado",
        "declaration": "Resumo da declaração",
        "kind": "Tipo de declaração",
        "original": "Original",
        "amending": "Retificativa",
        "amends_reference": "Declaração retificada",
        "amendment_reason": "Motivo da retificação",
        "tax_authority": "Autoridade fiscal",
        "fiscal_year": "Ano fiscal",
        "period": "Período",
        "due_date_short": "Vencimento",
        "obligation": "Obrigação",
        "status": "Estado",
        "calculation": "Cálculo fiscal",
        "tax_amount": "Valor calculado",
        "calculation_period": "Período do cálculo",
        "calculated_at": "Calculado em",
        "official": "Cálculo oficial",
        "demonstration": "Demonstração",
        "review_required": "Revisão necessária",
        "submitted_at": "Data de envio",
        "external_reference": "Referência externa",
        "confirmed_at": "Data de confirmação",
        "confirmation_source": "Origem da confirmação",
        "integration": "Integração",
        "manual_proof": "Comprovativo manual",
        "export": "Exportação",
        "footer": "Documento gerado a partir dos dados fornecidos.",
    },
    "ar": {
        "invoice": "فاتورة",
        "quote": "عرض سعر",
        "credit_note": "إشعار دائن",
        "draft": "مسودة — غير صادرة",
        "issued": "صادرة",
        "cancelled": "ملغاة",
        "issuer": "صادر عن",
        "customer": "فاتورة إلى",
        "reference": "المرجع",
        "issue_date": "تاريخ الإصدار",
        "due_date": "تاريخ الاستحقاق",
        "description": "الوصف",
        "quantity": "الكمية",
        "unit_price": "سعر الوحدة",
        "tax": "الضريبة",
        "discount": "الخصم",
        "line_net": "صافي البند",
        "line_tax": "ضريبة البند",
        "subtotal": "المجموع الفرعي",
        "tax_total": "إجمالي الضريبة",
        "total": "الإجمالي المستحق",
        "notes": "ملاحظات",
        "receipt": "إيصال الدفع",
        "receipt_number": "رقم الإيصال",
        "payment_reference": "مرجع الدفع",
        "provider_reference": "مرجع مزود الخدمة",
        "payment_method": "طريقة الدفع",
        "amount_paid": "المبلغ المدفوع",
        "issued_at": "تاريخ الإصدار",
        "sandbox": "دفعة تجريبية",
        "template": "قالب مدمج",
        "declaration": "ملخص الإقرار",
        "kind": "نوع الإقرار",
        "original": "أصلي",
        "amending": "تعديلي",
        "amends_reference": "الإقرار المعدل",
        "amendment_reason": "سبب التعديل",
        "tax_authority": "السلطة الضريبية",
        "fiscal_year": "السنة المالية",
        "period": "الفترة",
        "due_date_short": "تاريخ الاستحقاق",
        "obligation": "الالتزام",
        "status": "الحالة",
        "calculation": "الحساب الضريبي",
        "tax_amount": "المبلغ المحسوب",
        "calculation_period": "فترة الحساب",
        "calculated_at": "تاريخ الحساب",
        "official": "حساب رسمي",
        "demonstration": "تجريبي",
        "review_required": "المراجعة مطلوبة",
        "submitted_at": "تاريخ التقديم",
        "external_reference": "مرجع خارجي",
        "confirmed_at": "تاريخ التأكيد",
        "confirmation_source": "مصدر التأكيد",
        "integration": "تكامل",
        "manual_proof": "إثبات يدوي",
        "export": "تصدير",
        "footer": "تم إنشاء المستند من البيانات المقدمة.",
    },
}
_CONFIRMATION_SOURCES: dict[str, dict[str, str]] = {
    locale: {
        "integration": text["integration"],
        "manual_proof": text["manual_proof"],
    }
    for locale, text in _TEXT.items()
}
_PAYMENT_METHODS: dict[str, dict[str, str]] = {
    "fr": {
        "cash": "Espèces",
        "bank_transfer": "Virement bancaire",
        "mobile_money": "Mobile money",
        "other": "Autre",
    },
    "en": {
        "cash": "Cash",
        "bank_transfer": "Bank transfer",
        "mobile_money": "Mobile money",
        "other": "Other",
    },
    "es": {
        "cash": "Efectivo",
        "bank_transfer": "Transferencia bancaria",
        "mobile_money": "Dinero móvil",
        "other": "Otro",
    },
    "pt": {
        "cash": "Dinheiro",
        "bank_transfer": "Transferência bancária",
        "mobile_money": "Dinheiro móvel",
        "other": "Outro",
    },
    "ar": {
        "cash": "نقداً",
        "bank_transfer": "تحويل مصرفي",
        "mobile_money": "أموال الهاتف المحمول",
        "other": "أخرى",
    },
}

_ARABIC_FONT_CANDIDATES = (
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "/usr/share/fonts/truetype/noto/NotoNaskhArabic-Regular.ttf",
    "/usr/share/fonts/truetype/noto/NotoSansArabic-Regular.ttf",
)
_ARABIC_BOLD_CANDIDATES = (
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/truetype/noto/NotoNaskhArabic-Bold.ttf",
    "/usr/share/fonts/truetype/noto/NotoSansArabic-Bold.ttf",
)
_FORMULA_PREFIX = re.compile(r"^[\s\x00-\x20]*[=+\-@]")


def labels(locale: str) -> Labels:
    return _TEXT[locale]


def _shape(value: str, locale: str) -> str:
    if locale != "ar" or not any("\u0600" <= char <= "\u06ff" for char in value):
        return value
    return get_display(arabic_reshaper.reshape(value))


@lru_cache(maxsize=1)
def _registered_arabic_font() -> tuple[str | None, str | None]:
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFError, TTFont

    regular_candidates = (
        (settings.arabic_font_path,) if settings.arabic_font_path else ()
    ) + _ARABIC_FONT_CANDIDATES
    regular = next((path for path in regular_candidates if Path(path).is_file()), None)
    if regular is None:
        return None, None

    bold = next(
        (path for path in _ARABIC_BOLD_CANDIDATES if Path(path).is_file()),
        regular,
    )
    try:
        pdfmetrics.registerFont(TTFont("RendererArabic", regular))
        pdfmetrics.registerFont(TTFont("RendererArabic-Bold", bold))
        pdfmetrics.registerFontFamily(
            "RendererArabic",
            normal="RendererArabic",
            bold="RendererArabic-Bold",
            italic="RendererArabic",
            boldItalic="RendererArabic-Bold",
        )
    except (OSError, ValueError, TTFError):
        return None, None
    return "RendererArabic", "RendererArabic-Bold"


def _font_pair(locale: str) -> tuple[str, str]:
    if locale == "ar":
        regular, bold = _registered_arabic_font()
        if regular is not None and bold is not None:
            return regular, bold
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Arabic PDF rendering is unavailable because no usable Arabic "
                "font is installed or configured."
            ),
        )
    return "Helvetica", "Helvetica-Bold"


def _safe_paragraph(value: object, locale: str, style: ParagraphStyle) -> Paragraph:
    text = escape(str(value)).replace("\n", "<br/>")
    return Paragraph(_shape(text, locale), style)


def _styles(locale: str) -> dict[str, ParagraphStyle]:
    regular_font, bold_font = _font_pair(locale)
    alignment = cast(Literal[0, 2], TA_RIGHT if locale == "ar" else TA_LEFT)
    base = getSampleStyleSheet()
    return {
        "title": ParagraphStyle(
            "DocTitle",
            parent=base["Title"],
            fontName=bold_font,
            fontSize=20,
            leading=25,
            textColor=colors.HexColor("#123B5D"),
            alignment=alignment,
            spaceAfter=5,
        ),
        "heading": ParagraphStyle(
            "DocHeading",
            parent=base["Heading2"],
            fontName=bold_font,
            fontSize=10,
            leading=13,
            textColor=colors.HexColor("#123B5D"),
            alignment=alignment,
            spaceBefore=8,
            spaceAfter=4,
        ),
        "body": ParagraphStyle(
            "DocBody",
            parent=base["BodyText"],
            fontName=regular_font,
            fontSize=8.5,
            leading=12,
            alignment=alignment,
            splitLongWords=True,
        ),
        "small": ParagraphStyle(
            "DocSmall",
            parent=base["BodyText"],
            fontName=regular_font,
            fontSize=7.5,
            leading=10,
            textColor=colors.HexColor("#475569"),
            alignment=alignment,
        ),
        "header": ParagraphStyle(
            "TableHeader",
            parent=base["BodyText"],
            fontName=bold_font,
            fontSize=7.5,
            leading=10,
            textColor=colors.white,
            alignment=TA_RIGHT if locale == "ar" else TA_LEFT,
        ),
    }


def _footer(locale: str, canvas: Canvas, document: BaseDocTemplate) -> None:
    canvas.saveState()
    regular_font, _ = _font_pair(locale)
    canvas.setFont(regular_font, 7)
    canvas.setFillColor(colors.HexColor("#64748B"))
    canvas.drawString(
        document.leftMargin, 12 * mm, _shape(labels(locale)["footer"], locale)
    )
    canvas.drawRightString(
        document.leftMargin + document.width,
        12 * mm,
        f"{BUILTIN_TEMPLATE_VERSION} · {document.page}",
    )
    canvas.restoreState()


def _pdf(
    story: list[Flowable], locale: str, title: str, *, wide: bool = False
) -> bytes:
    buffer = BytesIO()
    page_size = landscape(A4) if wide else A4
    document = SimpleDocTemplate(
        buffer,
        pagesize=page_size,
        leftMargin=15 * mm,
        rightMargin=15 * mm,
        topMargin=15 * mm,
        bottomMargin=22 * mm,
        title=title,
        author="GUC PDF Renderer",
        pageCompression=1,
    )
    document.build(
        story,
        onFirstPage=lambda canvas, doc: _footer(locale, canvas, doc),
        onLaterPages=lambda canvas, doc: _footer(locale, canvas, doc),
    )
    return _check_output_size(buffer.getvalue())


def _check_output_size(data: bytes) -> bytes:
    if len(data) > MAX_OUTPUT_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="The generated document exceeds the output size limit.",
        )
    return data


def _money(amount: object, currency: str, minimum_decimals: int = 2) -> str:
    decimal_amount = Decimal(str(amount))
    exponent = decimal_amount.as_tuple().exponent
    decimal_places = max(
        minimum_decimals, -exponent if isinstance(exponent, int) else 0
    )
    return f"{decimal_amount:,.{decimal_places}f} {currency}"


def _party_rows(
    party: PartyInfo, locale: str, body_style: ParagraphStyle
) -> list[Paragraph]:
    details = [
        party.address,
        party.city,
        party.phone,
        party.email,
        f"NIU: {party.niu}" if party.niu else None,
    ]
    return [
        _safe_paragraph(party.name, locale, body_style),
        *[_safe_paragraph(detail, locale, body_style) for detail in details if detail],
    ]


def _label_value(
    label: str, value: object, locale: str, styles: dict[str, ParagraphStyle]
) -> Table:
    row = [
        _safe_paragraph(label, locale, styles["small"]),
        _safe_paragraph(value, locale, styles["body"]),
    ]
    widths = [44 * mm, 110 * mm]
    if locale == "ar":
        row.reverse()
        widths.reverse()
    table = Table(
        [row],
        colWidths=widths,
    )
    table.setStyle(
        TableStyle(
            [
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 0),
                ("RIGHTPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
            ]
        )
    )
    return table


def _invoice_story(payload: InvoiceRenderIn) -> list[Flowable]:
    locale = payload.locale
    text = labels(locale)
    styles = _styles(locale)
    doc_label = text[payload.doc_type]
    reference = payload.number or f"{text['reference']}: {payload.id}"
    heading = Table(
        [
            [
                _safe_paragraph(payload.issuer.name, locale, styles["heading"]),
                _safe_paragraph(doc_label, locale, styles["title"]),
            ],
            [
                _safe_paragraph(
                    text["template"] + f" {BUILTIN_TEMPLATE_VERSION}",
                    locale,
                    styles["small"],
                ),
                _safe_paragraph(reference, locale, styles["body"]),
            ],
            [
                _safe_paragraph(text[payload.status], locale, styles["small"]),
                _safe_paragraph(
                    f"{text['issue_date']}: {payload.issue_date.isoformat()}",
                    locale,
                    styles["small"],
                ),
            ],
        ],
        colWidths=[85 * mm, 85 * mm],
    )
    heading.setStyle(
        TableStyle(
            [
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LINEBELOW", (0, -1), (-1, -1), 1, colors.HexColor("#0F766E")),
                ("BOTTOMPADDING", (0, -1), (-1, -1), 8),
            ]
        )
    )
    story: list[Flowable] = [heading, Spacer(1, 8 * mm)]
    party_headers = [
        _safe_paragraph(text["issuer"], locale, styles["heading"]),
        _safe_paragraph(text["customer"], locale, styles["heading"]),
    ]
    parties = [
        _party_rows(payload.issuer, locale, styles["body"]),
        _party_rows(payload.party, locale, styles["body"]),
    ]
    if locale == "ar":
        party_headers.reverse()
        parties.reverse()
    party_table = Table(
        [
            party_headers,
            parties,
        ],
        colWidths=[85 * mm, 85 * mm],
    )
    party_table.setStyle(
        TableStyle(
            [
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#F1F5F9")),
                ("BOX", (0, 0), (-1, -1), 0.4, colors.HexColor("#CBD5E1")),
                ("INNERGRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#CBD5E1")),
                ("LEFTPADDING", (0, 0), (-1, -1), 7),
                ("RIGHTPADDING", (0, 0), (-1, -1), 7),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    story.extend([party_table, Spacer(1, 5 * mm)])
    if payload.due_date is not None:
        story.append(
            _label_value(text["due_date"], payload.due_date.isoformat(), locale, styles)
        )

    headers = [
        text["description"],
        text["quantity"],
        text["unit_price"],
        text["discount"],
        text["tax"],
        text["line_net"],
        text["line_tax"],
    ]
    if locale == "ar":
        headers.reverse()
    line_data: list[list[Paragraph]] = [
        [_safe_paragraph(value, locale, styles["header"]) for value in headers]
    ]
    for line in sorted(payload.lines, key=lambda invoice_line: invoice_line.position):
        cells = _line_cells(line, payload.currency, locale, styles)
        if locale == "ar":
            cells.reverse()
        line_data.append(cells)
    line_widths = [
        48 * mm,
        14 * mm,
        23 * mm,
        20 * mm,
        15 * mm,
        28 * mm,
        28 * mm,
    ]
    if locale == "ar":
        line_widths.reverse()
    lines = LongTable(
        line_data,
        colWidths=line_widths,
        repeatRows=1,
        hAlign="LEFT",
    )
    lines.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#123B5D")),
                ("GRID", (0, 0), (-1, -1), 0.35, colors.HexColor("#D7E0E8")),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("ALIGN", (1, 1), (-1, -1), "RIGHT"),
                ("LEFTPADDING", (0, 0), (-1, -1), 5),
                ("RIGHTPADDING", (0, 0), (-1, -1), 5),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    story.extend([Spacer(1, 4 * mm), lines, Spacer(1, 5 * mm)])
    totals = [
        [
            _safe_paragraph(text["subtotal"], locale, styles["body"]),
            _safe_paragraph(
                _money(payload.subtotal, payload.currency), locale, styles["body"]
            ),
        ],
        [
            _safe_paragraph(text["tax_total"], locale, styles["body"]),
            _safe_paragraph(
                _money(payload.tax_total, payload.currency), locale, styles["body"]
            ),
        ],
        [
            _safe_paragraph(text["total"], locale, styles["body"]),
            _safe_paragraph(
                _money(payload.total, payload.currency), locale, styles["body"]
            ),
        ],
    ]
    if locale == "ar":
        for total_row in totals:
            total_row.reverse()
    total_widths = [47 * mm, 43 * mm]
    if locale == "ar":
        total_widths.reverse()
    total_table = Table(totals, colWidths=total_widths, hAlign="RIGHT")
    total_table.setStyle(
        TableStyle(
            [
                ("ALIGN", (1, 0), (1, -1), "RIGHT"),
                ("FONTNAME", (0, 0), (-1, -1), _font_pair(locale)[0]),
                ("FONTNAME", (0, -1), (-1, -1), _font_pair(locale)[1]),
                ("LINEABOVE", (0, -1), (-1, -1), 0.8, colors.HexColor("#123B5D")),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    story.append(total_table)
    if payload.notes:
        story.extend(
            [
                Spacer(1, 5 * mm),
                _safe_paragraph(text["notes"], locale, styles["heading"]),
                _safe_paragraph(payload.notes, locale, styles["body"]),
            ]
        )
    return story


def _line_cells(
    line: InvoiceLineIn,
    currency: str,
    locale: str,
    styles: dict[str, ParagraphStyle],
) -> list[Paragraph]:
    return [
        _safe_paragraph(line.description, locale, styles["body"]),
        _safe_paragraph(line.quantity, locale, styles["body"]),
        _safe_paragraph(
            _money(line.unit_price, currency, minimum_decimals=4),
            locale,
            styles["body"],
        ),
        _safe_paragraph(_money(line.discount_amount, currency), locale, styles["body"]),
        _safe_paragraph(f"{line.tax_rate_percent}%", locale, styles["body"]),
        _safe_paragraph(_money(line.line_net, currency), locale, styles["body"]),
        _safe_paragraph(_money(line.line_tax, currency), locale, styles["body"]),
    ]


def render_invoice(payload: InvoiceRenderIn) -> bytes:
    return _pdf(_invoice_story(payload), payload.locale, "GUC invoice")


def _receipt_story(payload: ReceiptRenderIn) -> list[Flowable]:
    locale = payload.locale
    text = labels(locale)
    styles = _styles(locale)
    story: list[Flowable] = [
        _safe_paragraph(text["receipt"], locale, styles["title"]),
        _safe_paragraph(payload.issuer.name, locale, styles["heading"]),
        Spacer(1, 4 * mm),
        _label_value(text["receipt_number"], payload.receipt_number, locale, styles),
        _label_value(
            text["payment_reference"], payload.payment_attempt_id, locale, styles
        ),
        _label_value(
            text["provider_reference"],
            payload.provider_receipt_reference or "—",
            locale,
            styles,
        ),
        _label_value(
            text["amount_paid"],
            _money(payload.amount, payload.currency),
            locale,
            styles,
        ),
        _label_value(text["issued_at"], payload.issued_at.isoformat(), locale, styles),
    ]
    if payload.payment_method is not None:
        story.append(
            _label_value(
                text["payment_method"],
                _PAYMENT_METHODS[locale][payload.payment_method],
                locale,
                styles,
            )
        )
    if payload.is_sandbox:
        story.extend(
            [
                Spacer(1, 4 * mm),
                _safe_paragraph(text["sandbox"], locale, styles["heading"]),
            ]
        )
    story.extend(
        [
            Spacer(1, 5 * mm),
            *[
                _safe_paragraph(row, locale, styles["body"])
                for row in _party_rows(payload.issuer, locale, styles["body"])[1:]
            ],
        ]
    )
    return story


def render_receipt(payload: ReceiptRenderIn) -> bytes:
    return _pdf(_receipt_story(payload), payload.locale, "GUC payment receipt")


def _calculation_rows(
    calculation: CalculationSummary | None,
    locale: str,
    styles: dict[str, ParagraphStyle],
) -> list[Flowable]:
    if calculation is None:
        return []
    text = labels(locale)
    return [
        _label_value(
            text["calculation_period"],
            f"{calculation.period_start.isoformat()} – {calculation.period_end.isoformat()}",
            locale,
            styles,
        ),
        _label_value(
            text["calculated_at"],
            calculation.calculated_at.isoformat(),
            locale,
            styles,
        ),
        _label_value(
            text["tax_amount"],
            _money(calculation.result_amount, calculation.currency),
            locale,
            styles,
        ),
        _label_value(
            text["official"], "✓" if calculation.is_official else "—", locale, styles
        ),
        _label_value(
            text["demonstration"],
            "✓" if calculation.is_demonstration else "—",
            locale,
            styles,
        ),
    ]


def _declaration_story(payload: DeclarationRenderIn) -> list[Flowable]:
    locale = payload.locale
    text = labels(locale)
    styles = _styles(locale)
    case = payload.declaration_case
    obligation: ObligationSummary = payload.obligation
    story: list[Flowable] = [
        _safe_paragraph(text["declaration"], locale, styles["title"]),
        _safe_paragraph(case.reference, locale, styles["heading"]),
        _label_value(text["kind"], text[case.kind], locale, styles),
        _label_value(text["status"], case.status, locale, styles),
        _label_value(
            text["period"],
            f"{obligation.period_start.isoformat()} – {obligation.period_end.isoformat()}",
            locale,
            styles,
        ),
        _label_value(
            text["due_date_short"], obligation.due_date.isoformat(), locale, styles
        ),
        _label_value(
            text["obligation"],
            obligation.label or obligation.status,
            locale,
            styles,
        ),
    ]
    if case.amends_declaration_id is not None:
        story.append(
            _label_value(
                text["amends_reference"],
                case.amends_declaration_id,
                locale,
                styles,
            )
        )
    if case.amendment_reason:
        story.append(
            _label_value(
                text["amendment_reason"], case.amendment_reason, locale, styles
            )
        )
    if case.tax_authority_id is not None:
        story.append(
            _label_value(text["tax_authority"], case.tax_authority_id, locale, styles)
        )
    if case.fiscal_year_id is not None:
        story.append(
            _label_value(text["fiscal_year"], case.fiscal_year_id, locale, styles)
        )
    if case.review_required:
        story.append(_label_value(text["review_required"], "✓", locale, styles))
    if case.submitted_at is not None:
        story.append(
            _label_value(
                text["submitted_at"], case.submitted_at.isoformat(), locale, styles
            )
        )
    if case.external_reference:
        story.append(
            _label_value(
                text["external_reference"], case.external_reference, locale, styles
            )
        )
    if case.external_confirmed_at is not None:
        story.append(
            _label_value(
                text["confirmed_at"],
                case.external_confirmed_at.isoformat(),
                locale,
                styles,
            )
        )
    if case.confirmation_source is not None:
        story.append(
            _label_value(
                text["confirmation_source"],
                _CONFIRMATION_SOURCES[locale][case.confirmation_source],
                locale,
                styles,
            )
        )
    story.extend(_calculation_rows(payload.calculation, locale, styles))
    if case.is_sandbox:
        story.extend(
            [
                Spacer(1, 4 * mm),
                _safe_paragraph(text["sandbox"], locale, styles["heading"]),
            ]
        )
    return story


def render_declaration(payload: DeclarationRenderIn) -> bytes:
    return _pdf(_declaration_story(payload), payload.locale, "GUC declaration summary")


def _safe_spreadsheet_value(value: str) -> str:
    return "'" + value if _FORMULA_PREFIX.match(value) else value


def _excel_cell(worksheet: Worksheet, value: CellValue) -> Cell:
    if isinstance(value, str):
        safe_value = _safe_spreadsheet_value(value)
        cell = WriteOnlyCell(worksheet, value=safe_value)
        cell.data_type = "s"
        return cell
    if isinstance(value, float) and not math.isfinite(value):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Export values must be finite.",
        )
    return WriteOnlyCell(worksheet, value=value)


def render_xlsx(payload: TabularExportIn) -> bytes:
    workbook = Workbook(write_only=True)
    worksheet = workbook.create_sheet(title="Export")
    worksheet.append([_excel_cell(worksheet, value) for value in payload.columns])
    for row in payload.rows:
        worksheet.append([_excel_cell(worksheet, value) for value in row])
    buffer = BytesIO()
    workbook.save(buffer)
    return _check_output_size(buffer.getvalue())


def render_csv(payload: TabularExportIn) -> bytes:
    buffer = StringIO(newline="")
    writer = csv.writer(buffer, lineterminator="\r\n")
    writer.writerow([_safe_spreadsheet_value(value) for value in payload.columns])
    for row in payload.rows:
        writer.writerow(
            [
                _safe_spreadsheet_value(value) if isinstance(value, str) else value
                for value in row
            ]
        )
    return _check_output_size(buffer.getvalue().encode("utf-8"))


def _generic_pdf_story(payload: TabularExportIn) -> list[Flowable]:
    if len(payload.rows) > MAX_EXPORT_PDF_ROWS:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"PDF exports are limited to {MAX_EXPORT_PDF_ROWS} data rows.",
        )
    styles = _styles(payload.locale)
    title = _safe_paragraph(payload.title, payload.locale, styles["title"])
    data: list[list[Paragraph]] = [
        [
            _safe_paragraph(column, payload.locale, styles["header"])
            for column in (
                reversed(payload.columns) if payload.locale == "ar" else payload.columns
            )
        ]
    ]
    for row in payload.rows:
        data.append(
            [
                _safe_paragraph(
                    "" if cell is None else cell, payload.locale, styles["small"]
                )
                for cell in (reversed(row) if payload.locale == "ar" else row)
            ]
        )
    width = landscape(A4)[0] - 30 * mm
    col_widths = [width / len(payload.columns)] * len(payload.columns)
    table = LongTable(data, colWidths=col_widths, repeatRows=1)
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#123B5D")),
                ("GRID", (0, 0), (-1, -1), 0.3, colors.HexColor("#CBD5E1")),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 3),
                ("RIGHTPADDING", (0, 0), (-1, -1), 3),
                ("TOPPADDING", (0, 0), (-1, -1), 3),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
            ]
        )
    )
    return [title, Spacer(1, 4 * mm), table]


def render_table_pdf(payload: TabularExportIn) -> bytes:
    return _pdf(
        _generic_pdf_story(payload),
        payload.locale,
        "GUC tabular export",
        wide=True,
    )


def render_table(payload: TabularExportIn) -> tuple[bytes, str, str]:
    if payload.export_format == "csv":
        return render_csv(payload), CSV_MIME_TYPE, "csv"
    if payload.export_format == "xlsx":
        return render_xlsx(payload), XLSX_MIME_TYPE, "xlsx"
    return render_table_pdf(payload), "application/pdf", "pdf"


def sha256_hex(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()

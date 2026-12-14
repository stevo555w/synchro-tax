"""Configuration du service d'intelligence documentaire.

Les secrets ne sont jamais journalisés. Les intégrations non configurées
restent indisponibles explicitement; elles ne produisent aucun résultat simulé.
"""

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Configuration runtime chargée depuis l'environnement ou `.env`."""

    service_hmac_secret: str = ""
    redis_url: str = ""
    supabase_url: str = ""
    supabase_service_role_key: str = ""
    documents_storage_bucket: str = "guc-documents"
    clamav_host: str = ""
    clamav_port: int = 3310
    clamav_timeout_seconds: float = 20
    api_callback_url: str = ""
    tsa_url: str = ""
    tsa_ca_file: str = ""
    tsa_authority: str = ""
    tsa_timeout_seconds: float = 6
    ocr_language: str = "fra+eng"
    ocr_max_pdf_pages: int = 3
    ocr_timeout_seconds: float = 8
    ocr_total_timeout_seconds: float = 8.5
    max_document_bytes: int = 10 * 1024 * 1024
    statement_max_rows: int = 5000
    statement_max_pdf_pages: int = 50
    statement_max_xlsx_uncompressed_bytes: int = 80 * 1024 * 1024
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )


settings = Settings()

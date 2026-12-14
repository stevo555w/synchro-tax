"""
Rôle : Configuration pydantic-settings.

À implémenter :
  - class Settings(BaseSettings)
  - settings = Settings()

À respecter :
  - Lire depuis .env local du service ou variables d'env.
"""

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    service_hmac_secret: str = Field(min_length=32)
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    @field_validator("service_hmac_secret")
    @classmethod
    def require_non_placeholder_secret(cls, value: str) -> str:
        if value.isspace():
            raise ValueError("SERVICE_HMAC_SECRET must not be blank")
        return value


settings = Settings()

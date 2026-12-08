from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    DATABASE_URL: str
    JWT_SECRET: str = Field(min_length=32)
    JWT_ALGORITHM: str = "HS256"
    # Base URLs of the routers, e.g. http://cart:8000/api/v1/cart
    CART_SERVICE_URL: str
    INVENTORY_SERVICE_URL: str
    PRODUCT_SERVICE_URL: str
    INTERNAL_API_KEY: str = Field(min_length=16)
    HTTP_TIMEOUT_SECONDS: float = 5.0
    CORS_ORIGINS: str = "*"
    SQL_ECHO: bool = False

    @property
    def cors_origins(self) -> list[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]


settings = Settings()

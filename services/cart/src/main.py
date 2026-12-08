import logging
from contextlib import asynccontextmanager
from typing import Any

import httpx
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import settings
from .database import SessionLocal
from .messaging import EventConsumer
from .routes import router
from .service import CartService

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

API_VERSION = "v1"


async def on_product_deleted(payload: dict[str, Any]) -> None:
    async with SessionLocal() as session:
        await CartService(session).on_product_deleted(payload)


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.http = httpx.AsyncClient(timeout=settings.HTTP_TIMEOUT_SECONDS)
    consumer = EventConsumer(
        settings.RABBIT_URL,
        "cart_product_queue",
        {("product_events", "product.deleted"): on_product_deleted},
    )
    await consumer.start()
    try:
        yield
    finally:
        await consumer.close()
        await app.state.http.aclose()


app = FastAPI(title="Cart Service", version=API_VERSION, lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router, prefix=f"/api/{API_VERSION}/cart", tags=["cart"])


@app.get("/health", tags=["health"])
async def health():
    return {"status": "ok"}

import logging
from collections.abc import Awaitable, Callable
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import settings
from .database import SessionLocal
from .messaging import EventConsumer
from .routes import router
from .service import FeedService

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

API_VERSION = "v1"


def handle(method: str) -> Callable[[dict[str, Any]], Awaitable[None]]:
    async def handler(payload: dict[str, Any]) -> None:
        async with SessionLocal() as session:
            await getattr(FeedService(session), method)(payload)

    return handler


@asynccontextmanager
async def lifespan(app: FastAPI):
    consumer = EventConsumer(
        settings.RABBIT_URL,
        "feed_product_queue",
        {
            ("product_events", "product.created"): handle("on_product_upserted"),
            ("product_events", "product.updated"): handle("on_product_upserted"),
            ("product_events", "product.deleted"): handle("on_product_deleted"),
            ("inventory_events", "inventory.updated"): handle("on_stock_updated"),
        },
    )
    await consumer.start()
    try:
        yield
    finally:
        await consumer.close()


app = FastAPI(title="Feed Service", version=API_VERSION, lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router, prefix=f"/api/{API_VERSION}/feed", tags=["feed"])


@app.get("/health", tags=["health"])
async def health():
    return {"status": "ok"}

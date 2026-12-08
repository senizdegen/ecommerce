import logging
from collections.abc import Awaitable, Callable
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import settings
from .database import SessionLocal
from .messaging import EventConsumer, EventPublisher
from .routes import internal, router
from .service import InventoryService

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

API_VERSION = "v1"


@asynccontextmanager
async def lifespan(app: FastAPI):
    events = EventPublisher(settings.RABBIT_URL, "inventory_events")
    await events.connect()
    app.state.events = events

    def handle(method: str) -> Callable[[dict[str, Any]], Awaitable[None]]:
        async def handler(payload: dict[str, Any]) -> None:
            async with SessionLocal() as session:
                await getattr(InventoryService(session, events), method)(payload)

        return handler

    consumer = EventConsumer(
        settings.RABBIT_URL,
        "inventory_product_created_queue",
        {
            ("product_events", "product.created"): handle("on_product_created"),
            ("product_events", "product.deleted"): handle("on_product_deleted"),
        },
    )
    await consumer.start()
    try:
        yield
    finally:
        await consumer.close()
        await events.close()


app = FastAPI(title="Inventory Service", version=API_VERSION, lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)

prefix = f"/api/{API_VERSION}/inventory"
app.include_router(internal, prefix=f"{prefix}/internal", tags=["internal"])
app.include_router(router, prefix=prefix, tags=["inventory"])


@app.get("/health", tags=["health"])
async def health():
    return {"status": "ok"}

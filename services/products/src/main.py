import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import settings
from .messaging import EventPublisher
from .routes import router
from .storage import ensure_bucket

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

API_VERSION = "v1"


@asynccontextmanager
async def lifespan(app: FastAPI):
    events = EventPublisher(settings.RABBIT_URL, "product_events")
    await events.connect()
    app.state.events = events
    await ensure_bucket()
    try:
        yield
    finally:
        await events.close()


app = FastAPI(title="Products Service", version=API_VERSION, lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router, prefix=f"/api/{API_VERSION}/products", tags=["products"])


@app.get("/health", tags=["health"])
async def health():
    return {"status": "ok"}

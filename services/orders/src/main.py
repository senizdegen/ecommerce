import logging
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import settings
from .routes import admin_router, router

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

API_VERSION = "v1"


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.http = httpx.AsyncClient(timeout=settings.HTTP_TIMEOUT_SECONDS)
    try:
        yield
    finally:
        await app.state.http.aclose()


app = FastAPI(title="Orders Service", version=API_VERSION, lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)

prefix = f"/api/{API_VERSION}/orders"
app.include_router(admin_router, prefix=prefix, tags=["orders (admin)"])
app.include_router(router, prefix=prefix, tags=["orders"])


@app.get("/health", tags=["health"])
async def health():
    return {"status": "ok"}

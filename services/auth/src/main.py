import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import settings
from .database import SessionLocal
from .messaging import EventPublisher
from .routes import router
from .schemas import SignupRequest
from .service import AuthService

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logger = logging.getLogger(__name__)

API_VERSION = "v1"


async def ensure_bootstrap_admin(events: EventPublisher) -> None:
    if not (settings.ADMIN_EMAIL and settings.ADMIN_PASSWORD):
        return
    try:
        await _create_bootstrap_admin(events)
    except Exception:
        # A bad bootstrap config must not take the auth service down.
        logger.exception("Could not create bootstrap admin %s", settings.ADMIN_EMAIL)


async def _create_bootstrap_admin(events: EventPublisher) -> None:
    async with SessionLocal() as session:
        service = AuthService(session, events)
        user = await service.get_by_email(settings.ADMIN_EMAIL)
        if user is None:
            await service.register(
                SignupRequest(
                    first_name="Admin",
                    last_name="User",
                    email=settings.ADMIN_EMAIL,
                    password=settings.ADMIN_PASSWORD,
                ),
                is_admin=True,
            )
            logger.info("Created bootstrap admin %s", settings.ADMIN_EMAIL)
        elif not user.is_admin:
            logger.warning("Bootstrap admin %s exists but is not an admin", settings.ADMIN_EMAIL)


@asynccontextmanager
async def lifespan(app: FastAPI):
    events = EventPublisher(settings.RABBIT_URL, "user_events")
    await events.connect()
    app.state.events = events
    await ensure_bootstrap_admin(events)
    try:
        yield
    finally:
        await events.close()


app = FastAPI(title="Auth Service", version=API_VERSION, lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router, prefix=f"/api/{API_VERSION}/auth", tags=["auth"])


@app.get("/health", tags=["health"])
async def health():
    return {"status": "ok"}

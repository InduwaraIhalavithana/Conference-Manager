"""ConferenceHub v3 API entry point: wires settings, logging, error tracking, databases and the HTTP layer."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import sentry_sdk
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from strawberry.fastapi import GraphQLRouter

from app.api.graphql.context import get_context
from app.api.graphql.schema import build_schema
from app.api.middleware import RequestContextMiddleware
from app.api.rest.routes import router as rest_router
from app.core.logging import configure_logging, get_logger
from app.core.settings import get_settings
from app.db import mongo, queue, redis
from app.services import email, live, uploads
from app.services.admin_seed import ensure_admin

settings = get_settings()
configure_logging(settings)
log = get_logger("app")

if settings.sentry_dsn:
    # Error tracking only: no request bodies, cookies or personal data are sent.
    sentry_sdk.init(
        dsn=settings.sentry_dsn, environment=settings.environment, send_default_pii=False, traces_sample_rate=0.0
    )

# Emails go to the ARQ worker; with EMAIL_DELIVERY=log they are only written to the log (no worker needed).
email.use_sender(email.QueueEmailSender() if settings.email_delivery == "queue" else email.LogEmailSender())


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    await mongo.connect(settings.mongo_url, settings.mongo_db)
    await redis.connect(settings.redis_url, settings.redis_prefix)
    await queue.connect(settings.redis_url, settings.redis_prefix)
    await live.start()
    await ensure_admin(settings)
    log.info("api started", environment=settings.environment, mongo_db=settings.mongo_db)
    yield
    await live.stop()
    await queue.disconnect()
    await redis.disconnect()
    await mongo.disconnect()


app = FastAPI(
    title="ConferenceHub API",
    version="3.0.0a1",
    lifespan=lifespan,
    docs_url=None if settings.is_production else "/docs",
    redoc_url=None,
    openapi_url=None if settings.is_production else "/openapi.json",
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "X-CSRF-Token", "X-Request-ID"],
)
app.add_middleware(RequestContextMiddleware)
app.include_router(rest_router)
# Only re-encoded .webp files ever land here (see app/services/uploads.py).
app.mount("/uploads", StaticFiles(directory=str(uploads.ensure_dirs()), check_dir=False), name="uploads")
app.include_router(
    GraphQLRouter(
        build_schema(settings.is_production),
        context_getter=get_context,
        graphql_ide=None if settings.is_production else "graphiql",
    ),
    prefix="/graphql",
)

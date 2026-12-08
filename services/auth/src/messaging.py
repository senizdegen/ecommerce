"""RabbitMQ helpers: a topic-exchange publisher and a queue consumer."""

import json
import logging
from collections.abc import Awaitable, Callable
from typing import Any

import aio_pika
from aio_pika.abc import (
    AbstractIncomingMessage,
    AbstractRobustChannel,
    AbstractRobustConnection,
    AbstractExchange,
)

logger = logging.getLogger(__name__)

Handler = Callable[[dict[str, Any]], Awaitable[None]]


class EventPublisher:
    def __init__(self, url: str, exchange_name: str) -> None:
        self._url = url
        self._exchange_name = exchange_name
        self._connection: AbstractRobustConnection | None = None
        self._channel: AbstractRobustChannel | None = None
        self._exchange: AbstractExchange | None = None

    async def connect(self) -> None:
        self._connection = await aio_pika.connect_robust(self._url)
        self._channel = await self._connection.channel(publisher_confirms=True)
        self._exchange = await self._channel.declare_exchange(
            self._exchange_name, aio_pika.ExchangeType.TOPIC, durable=True
        )

    async def close(self) -> None:
        if self._connection is not None:
            await self._connection.close()

    async def publish(self, routing_key: str, payload: dict[str, Any]) -> None:
        if self._exchange is None:
            raise RuntimeError("Event publisher is not connected")
        message = aio_pika.Message(
            body=json.dumps(payload, default=str).encode(),
            content_type="application/json",
            delivery_mode=aio_pika.DeliveryMode.PERSISTENT,
        )
        await self._exchange.publish(message, routing_key=routing_key)


class EventConsumer:
    """Consumes one durable queue bound to (exchange, routing_key) pairs.

    A handler that raises is logged and the message is rejected without requeue,
    so a poison message can never block the queue.
    """

    def __init__(
        self,
        url: str,
        queue_name: str,
        handlers: dict[tuple[str, str], Handler],
    ) -> None:
        self._url = url
        self._queue_name = queue_name
        self._handlers = handlers
        self._connection: AbstractRobustConnection | None = None

    async def start(self) -> None:
        self._connection = await aio_pika.connect_robust(self._url)
        channel = await self._connection.channel()
        await channel.set_qos(prefetch_count=10)
        queue = await channel.declare_queue(self._queue_name, durable=True)
        for exchange_name, routing_key in self._handlers:
            exchange = await channel.declare_exchange(
                exchange_name, aio_pika.ExchangeType.TOPIC, durable=True
            )
            await queue.bind(exchange, routing_key=routing_key)
        await queue.consume(self._on_message)

    async def close(self) -> None:
        if self._connection is not None:
            await self._connection.close()

    async def _on_message(self, message: AbstractIncomingMessage) -> None:
        async with message.process(requeue=False):
            handler = self._handlers.get((message.exchange, message.routing_key or ""))
            if handler is None:
                logger.warning("No handler for %s/%s", message.exchange, message.routing_key)
                return
            try:
                payload = json.loads(message.body.decode())
                await handler(payload)
            except Exception:
                logger.exception(
                    "Failed to handle %s/%s: %r",
                    message.exchange,
                    message.routing_key,
                    message.body[:500],
                )
                raise

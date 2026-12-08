"""HTTP clients for the services orders depends on. Failures become clean HTTP errors."""

import logging
import uuid
from typing import Any

import httpx
from fastapi import HTTPException, status

logger = logging.getLogger(__name__)


def unavailable(service: str) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail=f"{service} service is unavailable, please try again",
    )


class CartClient:
    def __init__(self, http: httpx.AsyncClient, base_url: str) -> None:
        self._http = http
        self._base_url = base_url.rstrip("/")

    async def get_items(self, access_token: str) -> list[dict[str, Any]]:
        try:
            response = await self._http.get(
                f"{self._base_url}/me", headers={"Authorization": f"Bearer {access_token}"}
            )
        except httpx.HTTPError:
            raise unavailable("Cart")
        if response.status_code == status.HTTP_401_UNAUTHORIZED:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token has expired")
        if response.status_code != status.HTTP_200_OK:
            raise unavailable("Cart")
        return response.json()["items"]

    async def clear(self, access_token: str) -> None:
        response = await self._http.delete(
            f"{self._base_url}/me", headers={"Authorization": f"Bearer {access_token}"}
        )
        response.raise_for_status()


class ProductClient:
    def __init__(self, http: httpx.AsyncClient, base_url: str) -> None:
        self._http = http
        self._base_url = base_url.rstrip("/")

    async def get(self, product_uid: uuid.UUID) -> dict[str, Any] | None:
        """Returns the product, or None if it no longer exists."""
        try:
            response = await self._http.get(f"{self._base_url}/{product_uid}")
        except httpx.HTTPError:
            raise unavailable("Product")
        if response.status_code == status.HTTP_404_NOT_FOUND:
            return None
        if response.status_code != status.HTTP_200_OK:
            raise unavailable("Product")
        return response.json()


class InventoryError(Exception):
    def __init__(self, status_code: int, message: str, product_uids: list[str]) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.message = message
        self.product_uids = product_uids


class InventoryClient:
    def __init__(self, http: httpx.AsyncClient, base_url: str, api_key: str) -> None:
        self._http = http
        self._base_url = base_url.rstrip("/")
        self._headers = {"X-Internal-Token": api_key}

    async def _call(self, operation: str, items: list[tuple[uuid.UUID, int]]) -> None:
        body = {"items": [{"product_uid": str(uid), "quantity": qty} for uid, qty in items]}
        try:
            response = await self._http.post(
                f"{self._base_url}/internal/{operation}", json=body, headers=self._headers
            )
        except httpx.HTTPError:
            raise unavailable("Inventory")
        if response.status_code == status.HTTP_204_NO_CONTENT:
            return
        if response.status_code in (status.HTTP_404_NOT_FOUND, status.HTTP_409_CONFLICT):
            detail = response.json().get("detail", {})
            if isinstance(detail, dict):
                raise InventoryError(
                    response.status_code,
                    detail.get("message", "Stock operation failed"),
                    detail.get("product_uids", []),
                )
        logger.error("Inventory %s failed: %s %s", operation, response.status_code, response.text[:300])
        raise unavailable("Inventory")

    async def reserve(self, items: list[tuple[uuid.UUID, int]]) -> None:
        await self._call("reserve", items)

    async def release(self, items: list[tuple[uuid.UUID, int]]) -> None:
        await self._call("release", items)

    async def confirm(self, items: list[tuple[uuid.UUID, int]]) -> None:
        await self._call("confirm", items)

    async def restock(self, items: list[tuple[uuid.UUID, int]]) -> None:
        await self._call("restock", items)

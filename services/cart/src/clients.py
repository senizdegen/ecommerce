import uuid

import httpx
from fastapi import HTTPException, status


class InventoryClient:
    def __init__(self, http: httpx.AsyncClient, base_url: str) -> None:
        self._http = http
        self._base_url = base_url.rstrip("/")

    async def available_quantity(self, product_uid: uuid.UUID) -> int:
        try:
            response = await self._http.get(f"{self._base_url}/{product_uid}")
        except httpx.HTTPError:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Inventory service is unavailable",
            )
        if response.status_code == status.HTTP_404_NOT_FOUND:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="This product is no longer available",
            )
        if response.status_code != status.HTTP_200_OK:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Inventory service is unavailable",
            )
        return int(response.json()["available_quantity"])

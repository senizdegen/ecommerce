from datetime import datetime, timezone
from typing import Annotated

from pydantic import AfterValidator


def utcnow() -> datetime:
    """Naive UTC timestamp, matching the TIMESTAMP WITHOUT TIME ZONE columns."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _as_utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value


# Use in response schemas so clients receive an explicit "+00:00" offset
# instead of an ambiguous local-looking timestamp.
UTCDateTime = Annotated[datetime, AfterValidator(_as_utc)]

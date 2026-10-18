from abc import ABC, abstractmethod
from pydantic import BaseModel
from typing import Optional
from datetime import datetime

class SourceDocument(BaseModel):
    source_id: str          # connector:unique_id
    connector: str          # "web", "arxiv", "wikimedia"
    title: str
    url: str
    content: str            # normalized plain text
    snippet: str            # short excerpt for display
    published_at: Optional[datetime] = None
    retrieved_at: datetime
    content_hash: str       # sha256 of content
    metadata: dict = {}

class BaseConnector(ABC):
    name: str = "base"

    @abstractmethod
    async def search(self, query: str, max_results: int = 10) -> list[SourceDocument]:
        """Search connected source and return normalized documents."""
        pass

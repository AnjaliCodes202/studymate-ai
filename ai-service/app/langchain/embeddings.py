import logging
import math
import os
from typing import Any, List, Optional

import psutil
import requests
from langchain_core.embeddings import Embeddings

from app.config.llm_settings import llm_settings

# Prevent PyTorch/OpenMP from allocating excessive thread stacks that exceed Windows pagefile commit limit (OS error 1455)
os.environ.setdefault("OMP_NUM_THREADS", "1")
os.environ.setdefault("MKL_NUM_THREADS", "1")

logger = logging.getLogger(__name__)

_embeddings = None


class HttpCloudEmbeddings(Embeddings):
    """Lightweight HTTP embeddings client for OpenAI/Jina-compatible endpoints (zero local ML RAM)."""

    def __init__(
        self,
        api_url: str,
        api_key: Optional[str],
        model: str,
        dimensions: Optional[int] = None,
        batch_size: int = 32,
        timeout: int = 60,
    ) -> None:
        self.api_url = api_url
        self.api_key = api_key
        self.model = model
        self.dimensions = dimensions
        self.batch_size = batch_size
        self.timeout = timeout

    def _embed_batch(self, texts: List[str]) -> List[List[float]]:
        if not self.api_key:
            raise RuntimeError(
                "EMBEDDING_API_KEY is required when EMBEDDING_PROVIDER=api."
            )
        headers = {
            "Content-Type": "application/json",
            "Authorization": f"Bearer {self.api_key}",
        }
        payload: dict[str, Any] = {"model": self.model, "input": texts}
        if self.dimensions:
            payload["dimensions"] = self.dimensions

        response = requests.post(
            self.api_url, json=payload, headers=headers, timeout=self.timeout
        )
        response.raise_for_status()
        data = response.json().get("data", [])
        data.sort(key=lambda item: item.get("index", 0))
        vectors: List[List[float]] = []
        for item in data:
            vec = item["embedding"]
            if self.dimensions:
                norm = math.sqrt(sum(x * x for x in vec))
                if norm > 0:
                    vec = [x / norm for x in vec]
            vectors.append(vec)
        return vectors

    def embed_documents(self, texts: List[str]) -> List[List[float]]:
        if not texts:
            return []
        all_vectors: List[List[float]] = []
        for i in range(0, len(texts), self.batch_size):
            all_vectors.extend(self._embed_batch(texts[i : i + self.batch_size]))
        return all_vectors

    def embed_query(self, text: str) -> List[float]:
        vectors = self._embed_batch([text])
        return vectors[0] if vectors else []


def get_embeddings() -> Any:
    """
    Returns a lazy-loaded singleton embeddings instance (either local
    HuggingFaceEmbeddings or lightweight HTTP cloud embeddings).
    """
    global _embeddings
    if _embeddings is None:
        provider = (llm_settings.EMBEDDING_PROVIDER or "local").strip().lower()
        if provider == "api":
            logger.info(
                "Initializing HttpCloudEmbeddings (%s via %s)...",
                llm_settings.EMBEDDING_MODEL_NAME,
                llm_settings.EMBEDDING_API_URL,
            )
            _embeddings = HttpCloudEmbeddings(
                api_url=llm_settings.EMBEDDING_API_URL,
                api_key=llm_settings.EMBEDDING_API_KEY,
                model=llm_settings.EMBEDDING_MODEL_NAME,
                dimensions=llm_settings.EMBEDDING_DIMENSIONS,
            )
            return _embeddings

        from langchain_huggingface import HuggingFaceEmbeddings

        ram_before = psutil.virtual_memory().available / (1024 * 1024)
        logger.info(f"Available RAM before loading Embeddings: {ram_before:.2f} MB")

        logger.info("Initializing HuggingFaceEmbeddings (BAAI/bge-base-en-v1.5)...")
        _embeddings = HuggingFaceEmbeddings(model_name="BAAI/bge-base-en-v1.5")

        ram_after = psutil.virtual_memory().available / (1024 * 1024)
        logger.info(f"Available RAM after loading Embeddings: {ram_after:.2f} MB")
        logger.info("Embeddings loaded successfully.")
    return _embeddings

import logging
import threading
from typing import Optional

from qdrant_client import QdrantClient
from qdrant_client.http import models
from langchain_qdrant import QdrantVectorStore

from app.config.llm_settings import llm_settings
from app.langchain.embeddings import get_embeddings

logger = logging.getLogger(__name__)

_client_lock = threading.Lock()
_vectorstore_lock = threading.Lock()

_qdrant_client: Optional[QdrantClient] = None
_vectorstore: Optional[QdrantVectorStore] = None


def get_qdrant_client() -> QdrantClient:
    """
    Returns a shared, thread-safe singleton instance of QdrantClient.
    Verifies that Qdrant is reachable and logs connection status.
    """
    global _qdrant_client
    if _qdrant_client is None:
        with _client_lock:
            if _qdrant_client is None:
                logger.info("Connecting to Qdrant...")
                url_or_location = llm_settings.QDRANT_URL
                if url_or_location == ":memory:" or not url_or_location.startswith(
                    "http"
                ):
                    client = QdrantClient(
                        location=url_or_location,
                        api_key=llm_settings.QDRANT_API_KEY,
                        check_compatibility=False,
                    )
                else:
                    client = QdrantClient(
                        url=url_or_location,
                        api_key=llm_settings.QDRANT_API_KEY,
                        check_compatibility=False,
                    )
                # Verify Qdrant is reachable by querying collections list
                client.get_collections()
                logger.info("Connected.")
                _qdrant_client = client
    return _qdrant_client


def get_vectorstore() -> QdrantVectorStore:
    """
    Returns a shared, thread-safe singleton instance of LangChain's QdrantVectorStore.
    Verifies Qdrant reachability, checks if the target collection exists, creates it
    if missing (with configured vector size and distance), and initializes the vector store.
    """
    global _vectorstore
    if _vectorstore is None:
        with _vectorstore_lock:
            if _vectorstore is None:
                client = get_qdrant_client()
                collection_name = llm_settings.QDRANT_COLLECTION

                logger.info("Checking collection...")
                if client.collection_exists(collection_name=collection_name):
                    logger.info("Collection exists.")
                else:
                    distance_map = {
                        "cosine": models.Distance.COSINE,
                        "dot": models.Distance.DOT,
                        "euclidean": models.Distance.EUCLID,
                        "euclid": models.Distance.EUCLID,
                    }
                    dist_key = str(llm_settings.QDRANT_DISTANCE).lower()
                    distance_metric = distance_map.get(
                        dist_key, models.Distance.COSINE
                    )

                    client.create_collection(
                        collection_name=collection_name,
                        vectors_config=models.VectorParams(
                            size=int(llm_settings.QDRANT_VECTOR_SIZE),
                            distance=distance_metric,
                        ),
                    )
                    logger.info("Collection created successfully.")

                embeddings = get_embeddings()
                _vectorstore = QdrantVectorStore(
                    client=client,
                    collection_name=collection_name,
                    embedding=embeddings,
                )
                logger.info("VectorStore initialized.")
    return _vectorstore

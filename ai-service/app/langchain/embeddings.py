import logging
import os
import psutil

# Prevent PyTorch/OpenMP from allocating excessive thread stacks that exceed Windows pagefile commit limit (OS error 1455)
os.environ.setdefault("OMP_NUM_THREADS", "1")
os.environ.setdefault("MKL_NUM_THREADS", "1")

from typing import Any

logger = logging.getLogger(__name__)

_embeddings = None

def get_embeddings() -> Any:
    """
    Returns a lazy-loaded singleton instance of HuggingFaceEmbeddings
    configured for BAAI/bge-base-en-v1.5 (768-dimensional vectors).
    """
    global _embeddings
    if _embeddings is None:
        from langchain_huggingface import HuggingFaceEmbeddings

        ram_before = psutil.virtual_memory().available / (1024 * 1024)
        logger.info(f"Available RAM before loading Embeddings: {ram_before:.2f} MB")
        
        logger.info("Initializing HuggingFaceEmbeddings (BAAI/bge-base-en-v1.5)...")
        _embeddings = HuggingFaceEmbeddings(model_name="BAAI/bge-base-en-v1.5")
        
        ram_after = psutil.virtual_memory().available / (1024 * 1024)
        logger.info(f"Available RAM after loading Embeddings: {ram_after:.2f} MB")
        logger.info("Embeddings loaded successfully.")
    return _embeddings

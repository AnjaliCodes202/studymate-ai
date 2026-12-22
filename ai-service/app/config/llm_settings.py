import os
from typing import Optional
from pydantic_settings import BaseSettings

class LLMSettings(BaseSettings):
    QWEN_API_KEY: str = os.getenv("QWEN_API_KEY", "ollama") # default for local ollama
    QWEN_BASE_URL: str = os.getenv("QWEN_BASE_URL", "http://localhost:11434/v1")
    QWEN_MODEL_NAME: str = os.getenv("QWEN_MODEL_NAME", "qwen2.5:3b") # Development lightweight model
    QWEN_TEMPERATURE: float = 0.1 # Low temp for factual RAG
    MAX_CONTEXT_TOKENS: int = 30000 # Save 2k for output out of 32k window
    MAX_OUTPUT_TOKENS: int = 4096

    # Gateway Service Authentication (SEC-2)
    # The gateway serves uploaded documents behind authentication. This service
    # has no session, so it presents a shared token instead. Must match
    # AI_SERVICE_TOKEN in the backend environment or every document fetch is
    # refused with 401.
    GATEWAY_SERVICE_TOKEN: Optional[str] = os.getenv("GATEWAY_SERVICE_TOKEN", None)

    # The gateway's public origin, and the ONLY origin this service will fetch a
    # video from (ARCH-3).
    #
    # Video used to arrive as an absolute filesystem path that this service
    # opened directly, which meant the two services had to share a host. It now
    # arrives as a URL. That makes origin validation load-bearing rather than
    # cosmetic: without it, a URL reaching this service would turn it into an
    # arbitrary fetcher, and the `youtube` video type already stores a URL the
    # student supplied.
    #
    # Must match GATEWAY_PUBLIC_URL in the backend environment. The default is
    # the same literal both sides default to.
    GATEWAY_BASE_URL: str = os.getenv("GATEWAY_BASE_URL", "http://localhost:5000")

    # Ceiling on a streamed video download, enforced while the bytes arrive
    # rather than from a Content-Length the sender controls. Matches the
    # gateway's own upload limit, so a file it accepted cannot be refused here;
    # if the two ever drift, this side fails closed.
    MAX_VIDEO_DOWNLOAD_BYTES: int = 2 * 1024 * 1024 * 1024  # 2GB

    # Vector DB Provider ("qdrant" default for local/Docker, "upstash" for zero-card cloud)
    VECTOR_PROVIDER: str = os.getenv("VECTOR_PROVIDER", "qdrant")
    UPSTASH_VECTOR_REST_URL: Optional[str] = os.getenv("UPSTASH_VECTOR_REST_URL", None)
    UPSTASH_VECTOR_REST_TOKEN: Optional[str] = os.getenv("UPSTASH_VECTOR_REST_TOKEN", None)

    # Qdrant Vector DB Settings
    QDRANT_URL: str = os.getenv("QDRANT_URL", "http://localhost:6333")
    QDRANT_API_KEY: Optional[str] = os.getenv("QDRANT_API_KEY", None)
    QDRANT_COLLECTION: str = os.getenv("QDRANT_COLLECTION", "studymate_knowledge_base_v2")
    QDRANT_VECTOR_SIZE: int = 768
    QDRANT_DISTANCE: str = "Cosine"

    # Retrieval MMR Settings
    RETRIEVAL_TOP_K: int = 5
    RETRIEVAL_FETCH_K: int = 20
    RETRIEVAL_LAMBDA_MULT: float = 0.5

    # Embeddings & Transcription Providers ("local" for host/Docker ML stacks, "api" for lightweight cloud APIs)
    EMBEDDING_PROVIDER: str = os.getenv("EMBEDDING_PROVIDER", "local")
    EMBEDDING_API_URL: str = os.getenv("EMBEDDING_API_URL", "https://api.jina.ai/v1/embeddings")
    EMBEDDING_API_KEY: Optional[str] = os.getenv("EMBEDDING_API_KEY", None)
    EMBEDDING_MODEL_NAME: str = os.getenv("EMBEDDING_MODEL_NAME", "jina-embeddings-v2-base-en")
    EMBEDDING_DIMENSIONS: Optional[int] = (
        int(os.getenv("EMBEDDING_DIMENSIONS")) if os.getenv("EMBEDDING_DIMENSIONS") else None
    )

    TRANSCRIPTION_PROVIDER: str = os.getenv("TRANSCRIPTION_PROVIDER", "local")
    WHISPER_API_KEY: Optional[str] = os.getenv("WHISPER_API_KEY", None)
    WHISPER_BASE_URL: str = os.getenv("WHISPER_BASE_URL", "https://api.groq.com/openai/v1")
    WHISPER_MODEL_NAME: str = os.getenv("WHISPER_MODEL_NAME", "whisper-large-v3-turbo")

    # Reranker Settings (Phase 4)
    ENABLE_RERANKING: bool = os.getenv("ENABLE_RERANKING", "true").lower() in ("1", "true", "yes")
    RERANKER_MODEL: str = "cross-encoder/ms-marco-MiniLM-L-6-v2"
    RERANK_TOP_N: int = 5
    MAX_DOCUMENTS_TO_RERANK: int = 15
    RERANKER_DEVICE: str = "cpu"
    RERANKER_BATCH_SIZE: int = 32

    # Transcript Chunking Settings (Phase 8B)
    # Video transcripts are grouped by time window rather than split by separators,
    # because speech has no paragraph structure to split on.
    TRANSCRIPT_CHUNK_SIZE: int = 1800      # characters, roughly 300-350 spoken words
    TRANSCRIPT_CHUNK_OVERLAP: int = 200    # characters, matches the PDF splitter
    TRANSCRIPT_MIN_CHUNK_SIZE: int = 400   # a trailing chunk smaller than this is merged back

    # Document & Slide Chunking Settings
    DOCUMENT_CHUNK_SIZE: int = 1000
    DOCUMENT_CHUNK_OVERLAP: int = 200
    SLIDE_CHUNK_SIZE: int = 1000
    SLIDE_CHUNK_OVERLAP: int = 200

    # Summary Generation Chunking Settings
    SUMMARY_CHUNK_SIZE: int = 4000
    SUMMARY_CHUNK_OVERLAP: int = 200

    # Prompt Layer Settings (Phase 5)
    DEFAULT_SYSTEM_PROMPT_HEADER: str = (
        "You are StudyMate AI, an expert university teaching assistant and academic tutor. "
        "Your goal is to help students master complex course materials with clarity, rigor, "
        "pedagogical excellence, and academic integrity."
    )
    MAX_CONTEXT_DOCUMENTS: int = 5
    ENABLE_CITATIONS: bool = True
    DEFAULT_RESPONSE_STYLE: str = "academic_concise"
    TEMPERATURE_CHAT: float = 0.3
    TEMPERATURE_GENERATION: float = 0.1
    PROMPT_ACTIVE_VERSIONS: dict = {
        "chat.lecture": "v1.0.0",
        "chat.assignment": "v1.0.0",
        # v2.0.0 emits structured JSON (v1.0.0 emitted Markdown and is retained
        # in the registry for backward compatibility / explicit version pinning).
        "summary.lecture": "v2.0.0",
        "summary.map": "v1.0.0",
        "flashcards.generation": "v1.0.0",
        "quiz.generation": "v1.0.0",
        "assignment.extraction": "v1.0.0",
    }

    class Config:
        env_file = ".env"
        extra = "ignore"

llm_settings = LLMSettings()

if "groq.com" in (llm_settings.QWEN_BASE_URL or "").lower():
    # Groq free-tier enforces a strict ~7,000 input-tokens-per-minute (ITPM) limit.
    # Clamp generous local defaults so live requests stay under 413 payload limits.
    if llm_settings.MAX_CONTEXT_TOKENS > 3200:
        llm_settings.MAX_CONTEXT_TOKENS = 3200
    if llm_settings.MAX_OUTPUT_TOKENS > 1536:
        llm_settings.MAX_OUTPUT_TOKENS = 1536


# The FastAPI AI service image (technical debt DEP-5).
#
# Debian slim rather than Alpine: the retrieval stack pulls in torch through
# sentence-transformers, faster-whisper and docling, and those publish manylinux
# wheels only. On Alpine pip would fall back to building from source.
FROM python:3.11-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    # Model artifacts are downloaded on first use and cached here. The path is a
    # named volume in compose, so a restart does not re-download the embedding
    # model and the cross-encoder.
    HF_HOME=/models

WORKDIR /app

# FFmpeg is a real runtime dependency, not a convenience: DEP-3 resolves it
# before use and video transcription fails without it. It is installed here
# rather than left to the host because that is the whole point of the image.
RUN apt-get update \
    && apt-get install --no-install-recommends -y ffmpeg curl libgl1 libglib2.0-0 libgomp1 \
    && rm -rf /var/lib/apt/lists/*

# Dependencies first so a source change does not reinstall torch. The lock file
# is what DEP-2 produced and is what makes this reproducible.
COPY requirements.txt requirements-lock.txt ./

# CPU-only torch, installed FIRST so the resolve below finds it already
# satisfied (technical debt DEP-11).
#
# Nothing in requirements.txt names torch -- it arrives transitively through
# `sentence-transformers`, which requires `torch>=1.11.0`. Resolved from PyPI
# that means the CUDA build: 18 NVIDIA packages plus triton, measured at
# **3443MB**, in a container with no GPU. `torch.cuda.is_available()` was
# already False, `RERANKER_DEVICE` is "cpu", compose reserves no GPU, and no
# file under app/ mentions CUDA at all. None of it was ever executable.
#
# The versions are the SAME ones PyPI resolved to -- 2.13.0 and 0.28.0 -- so
# only the compiled variant differs, and they are pinned so the build stays
# deterministic. torchvision is included because `transformers` pulls it and it
# would otherwise drag the CUDA torch back in behind it.
#
# This must be its own RUN. Chained with `&&`, the PyTorch index leaked into the
# second install and pip looked for pydantic on a host that only serves torch.
RUN pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cpu \
        torch==2.13.0 torchvision==0.28.0

RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app

RUN mkdir -p /models && useradd --create-home --uid 1000 aiservice \
    && chown -R aiservice:aiservice /models /app
USER aiservice

EXPOSE 8000

# `app.main:app`, not `main:app`. The module path in main.py's own __main__
# block was wrong and had never been exercised, because nothing started the
# service that way until this image did.
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]

"""Lightweight Upstash Vector REST backend (zero credit card, 0 ML dependencies)."""

import math
import uuid
from types import SimpleNamespace
from typing import Any, Dict, Iterable, List, Optional, Tuple

import requests
from langchain_core.documents import Document
from langchain_core.embeddings import Embeddings
from langchain_core.vectorstores import VectorStore


def _escape_sql(value: Any) -> str:
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, (int, float)):
        return str(value)
    text = str(value).replace("'", "''")
    return f"'{text}'"


def qdrant_filter_to_sql(filter_obj: Any) -> Optional[str]:
    """Translates Qdrant models.Filter into Upstash Vector SQL metadata filter syntax."""
    if filter_obj is None:
        return None
    if isinstance(filter_obj, str):
        return filter_obj or None

    # FieldCondition(key="metadata.user_id", match=MatchValue(value="..."))
    key = getattr(filter_obj, "key", None)
    match = getattr(filter_obj, "match", None)
    if key is not None and match is not None:
        clean_key = key[len("metadata.") :] if key.startswith("metadata.") else key
        val = getattr(match, "value", None)
        if val is not None:
            return f"{clean_key} = {_escape_sql(val)}"
        any_vals = getattr(match, "any", None)
        if any_vals:
            joined = ", ".join(_escape_sql(v) for v in any_vals)
            return f"{clean_key} IN ({joined})"
        return None

    must = getattr(filter_obj, "must", None) or []
    should = getattr(filter_obj, "should", None) or []
    must_not = getattr(filter_obj, "must_not", None) or []

    parts: List[str] = []
    if must:
        sub = [s for s in (qdrant_filter_to_sql(c) for c in must) if s]
        if sub:
            parts.append(" AND ".join(f"({s})" if " OR " in s else s for s in sub))
    if should:
        sub = [s for s in (qdrant_filter_to_sql(c) for c in should) if s]
        if sub:
            parts.append("(" + " OR ".join(sub) + ")")
    if must_not:
        sub = [s for s in (qdrant_filter_to_sql(c) for c in must_not) if s]
        if sub:
            parts.append(" AND ".join(f"NOT ({s})" for s in sub))

    return " AND ".join(parts) if parts else None


def _cosine_similarity(a: List[float], b: List[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0.0 or nb == 0.0:
        return 0.0
    return dot / (na * nb)


def _mmr_select(
    query_vec: List[float],
    candidates: List[Tuple[Document, List[float], float]],
    k: int,
    lambda_mult: float,
) -> List[Document]:
    if not candidates:
        return []
    if len(candidates) <= k:
        return [doc for doc, _, _ in candidates]

    selected_indices: List[int] = []
    remaining = list(range(len(candidates)))

    while remaining and len(selected_indices) < k:
        best_idx = remaining[0]
        best_score = float("-inf")
        for idx in remaining:
            _, vec, sim_to_query = candidates[idx]
            if not selected_indices or not vec:
                max_sim_selected = 0.0
            else:
                max_sim_selected = max(
                    _cosine_similarity(vec, candidates[s_idx][1])
                    for s_idx in selected_indices
                )
            score = lambda_mult * sim_to_query - (1.0 - lambda_mult) * max_sim_selected
            if score > best_score:
                best_score = score
                best_idx = idx
        selected_indices.append(best_idx)
        remaining.remove(best_idx)

    return [candidates[i][0] for i in selected_indices]


class UpstashVectorClient:
    """QdrantClient-compatible subset backed by Upstash Vector REST API."""

    def __init__(self, rest_url: str, rest_token: str, collection_name: str, timeout: int = 30) -> None:
        self.base_url = rest_url.rstrip("/")
        self.token = rest_token
        self.collection_name = collection_name
        self.timeout = timeout

    def _request(self, method: str, path: str, json_body: Any = None, timeout: Optional[int] = None) -> Any:
        headers = {
            "Authorization": f"Bearer {self.token}",
            "Content-Type": "application/json",
        }
        resp = requests.request(
            method,
            f"{self.base_url}{path}",
            headers=headers,
            json=json_body,
            timeout=timeout or self.timeout,
        )
        resp.raise_for_status()
        return resp.json()

    def info(self, timeout: Optional[int] = None) -> Dict[str, Any]:
        return self._request("GET", "/info", timeout=timeout).get("result") or {}

    def get_collections(self) -> SimpleNamespace:
        self.info()
        return SimpleNamespace(collections=[SimpleNamespace(name=self.collection_name)])

    def collection_exists(self, collection_name: str) -> bool:
        return True

    def create_collection(self, **kwargs: Any) -> bool:
        return True

    def count(self, collection_name: str, count_filter: Any = None, exact: bool = False) -> SimpleNamespace:
        sql_filter = qdrant_filter_to_sql(count_filter)
        if not sql_filter:
            info = self.info()
            return SimpleNamespace(count=int(info.get("vectorCount", 0)))

        dim = int(info_dim) if (info_dim := self.info().get("dimension")) else 768
        payload: Dict[str, Any] = {
            "vector": [0.0] * dim,
            "topK": 1,
            "includeMetadata": False,
            "includeVectors": False,
            "filter": sql_filter,
        }
        res = self._request("POST", "/query", json_body=payload).get("result") or []
        return SimpleNamespace(count=len(res))

    def retrieve(
        self,
        collection_name: str,
        ids: List[str],
        with_payload: bool = False,
        with_vectors: bool = False,
    ) -> List[SimpleNamespace]:
        if not ids:
            return []
        found: List[SimpleNamespace] = []
        for i in range(0, len(ids), 100):
            batch_ids = [str(x) for x in ids[i : i + 100]]
            res = self._request(
                "POST",
                "/fetch",
                json_body={"ids": batch_ids, "includeMetadata": with_payload, "includeVectors": with_vectors},
            ).get("result") or []
            for item in res:
                if item and item.get("id") is not None:
                    found.append(SimpleNamespace(id=item["id"]))
        return found

    def delete(self, collection_name: str, points_selector: Any) -> Any:
        points = getattr(points_selector, "points", None)
        if points is not None:
            ids = [str(p) for p in points]
            if not ids:
                return None
            return self._request("DELETE", "/delete", json_body={"ids": ids})

        filter_obj = getattr(points_selector, "filter", points_selector)
        sql_filter = qdrant_filter_to_sql(filter_obj)
        if sql_filter:
            return self._request("DELETE", "/delete", json_body={"filter": sql_filter})
        return None


class UpstashLangChainVectorStore(VectorStore):
    """LangChain VectorStore wrapper over UpstashVectorClient."""

    def __init__(self, client: UpstashVectorClient, embedding: Embeddings) -> None:
        self._client = client
        self._embedding = embedding

    @property
    def embeddings(self) -> Embeddings:
        return self._embedding

    def add_texts(
        self,
        texts: Iterable[str],
        metadatas: Optional[List[dict]] = None,
        ids: Optional[List[str]] = None,
        **kwargs: Any,
    ) -> List[str]:
        text_list = list(texts)
        if not text_list:
            return []
        vectors = self._embedding.embed_documents(text_list)
        assigned_ids = [str(i) for i in ids] if ids else [str(uuid.uuid4()) for _ in text_list]
        metas = metadatas or [{} for _ in text_list]

        items = []
        for idx, (doc_id, vec, text, meta) in enumerate(zip(assigned_ids, vectors, text_list, metas)):
            merged_meta = dict(meta or {})
            merged_meta["page_content"] = text
            items.append({"id": doc_id, "vector": vec, "metadata": merged_meta})

        for i in range(0, len(items), 50):
            self._client._request("POST", "/upsert", json_body=items[i : i + 50])
        return assigned_ids

    @classmethod
    def from_texts(
        cls,
        texts: List[str],
        embedding: Embeddings,
        metadatas: Optional[List[dict]] = None,
        **kwargs: Any,
    ) -> "UpstashLangChainVectorStore":
        raise NotImplementedError("Use get_vectorstore() to construct UpstashLangChainVectorStore.")

    def _query(
        self,
        query: str,
        top_k: int,
        filter_obj: Any = None,
        include_vectors: bool = False,
    ) -> List[Tuple[Document, List[float], float]]:
        q_vec = self._embedding.embed_query(query)
        payload: Dict[str, Any] = {
            "vector": q_vec,
            "topK": top_k,
            "includeMetadata": True,
            "includeVectors": include_vectors,
        }
        sql_filter = qdrant_filter_to_sql(filter_obj)
        if sql_filter:
            payload["filter"] = sql_filter

        raw = self._client._request("POST", "/query", json_body=payload).get("result") or []
        results: List[Tuple[Document, List[float], float]] = []
        for row in raw:
            meta = dict(row.get("metadata") or {})
            text = str(meta.pop("page_content", ""))
            vec = row.get("vector") or []
            score = float(row.get("score") or 0.0)
            results.append((Document(page_content=text, metadata=meta), vec, score))
        return results

    def similarity_search(
        self,
        query: str,
        k: int = 4,
        filter: Any = None,
        **kwargs: Any,
    ) -> List[Document]:
        rows = self._query(query, top_k=k, filter_obj=filter, include_vectors=False)
        return [doc for doc, _, _ in rows]

    def max_marginal_relevance_search(
        self,
        query: str,
        k: int = 4,
        fetch_k: int = 20,
        lambda_mult: float = 0.5,
        filter: Any = None,
        **kwargs: Any,
    ) -> List[Document]:
        q_vec = self._embedding.embed_query(query)
        payload: Dict[str, Any] = {
            "vector": q_vec,
            "topK": fetch_k,
            "includeMetadata": True,
            "includeVectors": True,
        }
        sql_filter = qdrant_filter_to_sql(filter)
        if sql_filter:
            payload["filter"] = sql_filter

        raw = self._client._request("POST", "/query", json_body=payload).get("result") or []
        candidates: List[Tuple[Document, List[float], float]] = []
        for row in raw:
            meta = dict(row.get("metadata") or {})
            text = str(meta.pop("page_content", ""))
            vec = row.get("vector") or []
            score = float(row.get("score") or 0.0)
            candidates.append((Document(page_content=text, metadata=meta), vec, score))

        return _mmr_select(q_vec, candidates, k=k, lambda_mult=lambda_mult)

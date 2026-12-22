"""
StudyMate AI Prompt Management Layer (Phase 5)

Single source of truth for every AI prompt used across the StudyMate platform.
Implements:
- Immutable PromptSpec Registry with semantic versioning
- Stable public factory API (get_prompt, get_chat_prompt, etc.)
- Typed PromptContext for clean variable encapsulation
- Dedicated format_context() module with citation formatting & truncation
- Comprehensive startup validation (validate_all_prompts)
"""

import logging
from typing import Any, Dict, List, Optional, Sequence, Set
from pydantic import BaseModel, Field

from langchain_core.documents import Document
from langchain_core.prompts import (
    ChatPromptTemplate,
    HumanMessagePromptTemplate,
    MessagesPlaceholder,
    SystemMessagePromptTemplate,
)

from app.config.llm_settings import llm_settings

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# 1. Canonical Prompt Identifiers (Single Source of Truth)
# ---------------------------------------------------------------------------

CHAT_PROMPT = "chat.lecture"
SUMMARY_PROMPT = "summary.lecture"
SUMMARY_MAP_PROMPT = "summary.map"
FLASHCARD_PROMPT = "flashcards.generation"
QUIZ_PROMPT = "quiz.generation"
ASSIGNMENT_PROMPT = "assignment.extraction"
ASSIGNMENT_CHAT_PROMPT = "chat.assignment"


# ---------------------------------------------------------------------------
# 2. PromptContext & PromptSpec Data Models
# ---------------------------------------------------------------------------

class PromptContext(BaseModel):
    """
    Lightweight context wrapper for prompt execution.
    Encapsulates question, context, history, and metadata to maintain
    a clean, extensible API for downstream chains without signature clutter.
    """
    question: str
    context: Optional[str] = ""
    history: Optional[List[Any]] = None
    metadata: Optional[Dict[str, Any]] = None
    extra: Optional[Dict[str, Any]] = None

    class Config:
        arbitrary_types_allowed = True

    def to_dict(self) -> Dict[str, Any]:
        """Unpacks the context into a dictionary suitable for ChatPromptTemplate.invoke / format."""
        res: Dict[str, Any] = {
            "question": self.question,
            "context": self.context or "",
        }
        if self.history is not None:
            res["history"] = self.history
        if self.metadata is not None:
            res["metadata"] = self.metadata
        if self.extra:
            res.update(self.extra)
        return res


class PromptSpec(BaseModel):
    """
    Immutable specification representing a single versioned prompt definition.
    Decouples prompt metadata from template compilation and registry storage.
    """
    id: str
    version: str
    category: str
    expected_output: str  # e.g., 'markdown', 'json', 'bullet_list', 'numbered'
    supports_history: bool
    supports_context: bool
    supports_metadata: bool
    supports_citations: bool
    required_variables: Set[str]
    optional_variables: Set[str]
    system_template_ref: str
    human_template_ref: str

    class Config:
        arbitrary_types_allowed = True
        frozen = True  # Immutable after creation


# ---------------------------------------------------------------------------
# 3. Separate Template Definitions (Hallucination Prevention & Tone)
# ---------------------------------------------------------------------------

def _get_universal_system_header() -> str:
    """Returns the universal academic identity and hallucination prevention rules."""
    return (
        f"{llm_settings.DEFAULT_SYSTEM_PROMPT_HEADER}\n\n"
        "### Academic Integrity & Hallucination Prevention:\n"
        "1. GROUNDING: Rely strictly on the provided lecture materials in the context below to answer the inquiry.\n"
        "2. ZERO FABRICATION: Do NOT invent, assume, or extrapolate facts, quotes, or mathematical formulas.\n"
        "3. UNKNOWN INFORMATION: If the provided context does not contain sufficient information to answer, state clearly:\n"
        "   'The provided lecture materials do not contain enough information to answer this question.'\n"
        "4. CONFLICT HANDLING: If retrieved documents contradict each other, highlight the discrepancy to the student.\n"
        f"5. RESPONSE STYLE: Ensure your tone is {llm_settings.DEFAULT_RESPONSE_STYLE}."
    )


_CHAT_SYSTEM_PROMPT_BODY = (
    "### Conversational Tutoring Guidelines:\n"
    "1. Be helpful, pedagogical, and encouraging.\n"
    "2. When answering from the provided context, cite the lecture source or timestamp where applicable.\n"
    "3. Format explanations clearly using Markdown headings, bullet points, and human-readable math notation (e.g., σ(z), ∂J/∂w, ×, ≈, 1 / (1 + e^(-z))) rather than raw LaTeX delimiters."
)

_CHAT_HUMAN_PROMPT = (
    "Question:\n{question}\n\n"
    "Retrieved Course Context:\n{context}"
)

_ASSIGNMENT_CHAT_SYSTEM_PROMPT_BODY = (
    f"{llm_settings.DEFAULT_SYSTEM_PROMPT_HEADER}\n\n"
    "### Assignment Problem Solving Guidelines:\n"
    "1. CRITICAL RULE: Your ONLY job is to SOLVE and ANSWER the exact assignment questions listed under 'Assignment Questions to Solve'. NEVER summarize the Reference Course Materials as a standalone overview.\n"
    "2. Work through EACH requested question in order using headings like '### Q1', '### Q2', etc. Do NOT repeat the question statement or write long 'To determine...' introductions—go straight to concise numbered steps and end with '**Final Answer:** ...'.\n"
    "3. Write ALL math in clean, human-readable notation (e.g. σ(z) = 1 / (1 + e^(-z)), ∂J/∂w, ×, ·, ≈, ≥, [[a, b], [c, d]]). NEVER emit raw LaTeX delimiters or commands like \\(, \\), \\[, \\], \\frac, \\begin, or \\boxed.\n"
    "4. For neural networks with bias node 0 = 1: column 0 of W_1 already multiplies bias 1 (x_aug = [1, x_1, x_2, x_3]), hidden output applies σ() elementwise (a = σ(W_1 · x_aug)), and h_aug = [1, a_1, a_2] multiplies W_2. CRITICAL: when [Verified Reference Arithmetic] or [Verified Option Truth-Table Check] is provided, copy and explain its exact numbers verbatim—never alter, flip signs on, or contradict those verified results.\n"
    "5. Note factual activation properties accurately: Sigmoid maps to (0, 1) (not symmetric around 0); tanh maps to (-1, 1) (symmetric around 0); ReLU is max(0, x); Softmax normalizes logits into probabilities summing to 1.\n"
    "6. For MCQs: do NOT re-explain general theory or rewrite the piecewise definition—immediately list options a, b, c, d as 4 short bullets showing why each passes/fails, then state '**Final Answer: Option <letter>**'.\n"
    "7. Use the Supporting Reference Course Materials strictly as supporting formulas/concepts, ignore unrelated topics, and stop immediately once the question is answered.\n"
    f"8. RESPONSE STYLE: Ensure your tone is {llm_settings.DEFAULT_RESPONSE_STYLE}."
)

_ASSIGNMENT_CHAT_HUMAN_PROMPT = (
    "Assignment to Solve:\n{question}\n\n"
    "Supporting Reference Course Materials (use ONLY to help answer the assignment questions above; do NOT summarize this section on its own):\n{context}"
)

_SUMMARY_SYSTEM_PROMPT_BODY = (
    "### Lecture Summary Instructions:\n"
    "1. Provide a clear, comprehensive academic summary of the provided lecture material.\n"
    "2. Organize your summary into structured Markdown sections:\n"
    "   - ## Executive Overview\n"
    "   - ## Core Concepts & Definitions\n"
    "   - ## Key Takeaways"
)

_SUMMARY_HUMAN_PROMPT = (
    "Please summarize the following lecture topic:\n{question}\n\n"
    "Lecture Context:\n{context}"
)

# --- summary.lecture v2.0.0 (structured JSON contract) -----------------------
# v1.0.0 emitted Markdown, which is presentation rather than data and could not
# be consumed by SafeJsonOutputParser in summary_service.py. v2.0.0 emits data;
# the frontend renders it. v1.0.0 is retained in the registry for compatibility.
_SUMMARY_V2_SYSTEM_PROMPT_BODY = (
    "### Lecture Summary Instructions:\n"
    "1. Produce a rigorous academic summary of the provided lecture material.\n"
    "2. Output STRICTLY valid JSON — a single object, no prose before or after it.\n"
    "3. The object must contain exactly these keys:\n"
    "   - 'overview': string. A 3-5 sentence executive overview of the lecture.\n"
    "   - 'keyConcepts': array of objects, each with:\n"
    "       'category' (string, e.g. 'Algorithm', 'Theory', 'Model'),\n"
    "       'title' (string, the concept name),\n"
    "       'description' (string, 2-3 sentence explanation from the context).\n"
    "   - 'terminologies': array of objects, each with:\n"
    "       'term' (string, the technical term),\n"
    "       'definition' (string, its definition from the context).\n"
    "   - 'examTopics': array of objects, each with:\n"
    "       'topic' (string, the exam-critical topic),\n"
    "       'importance' (string, why it matters for exams),\n"
    "       'historicalAppearance' (string, e.g. 'Frequently tested' or 'Appeared in 2022 midterm').\n"
    "4. Never invent content that is absent from the provided context. If the context is "
    "insufficient for a key, return an empty string or an empty array for it.\n"
    "5. Do not wrap the JSON in markdown code fences.\n"
)

_SUMMARY_V2_HUMAN_PROMPT = (
    "Produce the structured JSON summary for:\n{question}\n\n"
    "Lecture Context:\n{context}\n\n"
    "Output JSON ONLY. You MUST match this exact format:\n"
    "{{\n"
    "  \"overview\": \"...\",\n"
    "  \"keyConcepts\": [{{\"category\": \"...\", \"title\": \"...\", \"description\": \"...\"}}],\n"
    "  \"terminologies\": [{{\"term\": \"...\", \"definition\": \"...\"}}],\n"
    "  \"examTopics\": [{{\"topic\": \"...\", \"importance\": \"...\", \"historicalAppearance\": \"...\"}}]\n"
    "}}"
)

# --- summary.map v1.0.0 (map step of the map-reduce summary pipeline) --------
_SUMMARY_MAP_SYSTEM_PROMPT_BODY = (
    "### Partial Lecture Condensation Instructions:\n"
    "1. You are processing ONE SEGMENT of a longer lecture provided in the prompt.\n"
    "2. Extract the salient academic content of this segment only: core concepts, "
    "formal definitions, formulas, and conclusions.\n"
    "3. Output concise Markdown bullet points. Do not add an introduction, a "
    "conclusion, or commentary about the segment being partial.\n"
    "4. Preserve technical precision and terminology verbatim. Never infer content "
    "beyond this segment; a later reduction step will combine segments."
)

_SUMMARY_MAP_HUMAN_PROMPT = (
    "Condense this lecture segment for:\n{question}\n\n"
    "Segment Content:\n{context}"
)

_FLASHCARD_SYSTEM_PROMPT_BODY = (
    "### Flashcard Generation Instructions:\n"
    "1. Create high-yield academic flashcards from the provided course context.\n"
    "2. Output strictly valid JSON matching an array of objects with keys: 'front', 'back', and 'category' (e.g., 'Terminology', 'Key Concept', 'Mechanism').\n"
    "3. Do not include markdown code fences or explanatory text outside the JSON array."
)

_FLASHCARD_HUMAN_PROMPT = (
    "Generate study flashcards for:\n{question}\n\n"
    "Course Context:\n{context}"
)

_QUIZ_SYSTEM_PROMPT_BODY = (
    "### Quiz Generation Instructions:\n"
    "1. Generate multiple-choice quiz questions based strictly on the provided course context.\n"
    "2. Output strictly valid JSON matching an array of objects with keys:\n"
    "   - 'question' (string)\n"
    "   - 'options' (array of 4 strings)\n"
    "   - 'correctOptionIndex' (integer 0-3)\n"
    "   - 'explanation' (string citing the lecture context)\n"
    "   - 'difficulty' (string: 'easy', 'medium', or 'hard')\n"
    "3. Do not include markdown code fences or explanatory text outside the JSON array."
)

_QUIZ_HUMAN_PROMPT = (
    "Generate a quiz for:\n{question}\n\n"
    "Course Context:\n{context}"
)


_ASSIGNMENT_SYSTEM_PROMPT_BODY = (
    "### Assignment Task Extraction Instructions:\n"
    "1. Analyze the provided assignment context and extract actionable assignment questions, deliverables, and requirements.\n"
    "2. Output strictly valid JSON representing an array of task items with keys: 'title', 'description', 'deliverable_type', and 'difficulty'."
)

_ASSIGNMENT_HUMAN_PROMPT = (
    "Extract assignment requirements for:\n{question}\n\n"
    "Assignment Context:\n{context}"
)


def _get_template_string_by_ref(ref_name: str) -> str:
    """Retrieves the template string from internal template definitions."""
    if ref_name == "_CHAT_SYSTEM_PROMPT":
        return _get_universal_system_header() + "\n\n" + _CHAT_SYSTEM_PROMPT_BODY
    elif ref_name == "_CHAT_HUMAN_PROMPT":
        return _CHAT_HUMAN_PROMPT
    elif ref_name == "_ASSIGNMENT_CHAT_SYSTEM_PROMPT":
        return _ASSIGNMENT_CHAT_SYSTEM_PROMPT_BODY
    elif ref_name == "_ASSIGNMENT_CHAT_HUMAN_PROMPT":
        return _ASSIGNMENT_CHAT_HUMAN_PROMPT
    elif ref_name == "_SUMMARY_SYSTEM_PROMPT":
        return _get_universal_system_header() + "\n\n" + _SUMMARY_SYSTEM_PROMPT_BODY
    elif ref_name == "_SUMMARY_HUMAN_PROMPT":
        return _SUMMARY_HUMAN_PROMPT
    elif ref_name == "_SUMMARY_V2_SYSTEM_PROMPT":
        return _get_universal_system_header() + "\n\n" + _SUMMARY_V2_SYSTEM_PROMPT_BODY
    elif ref_name == "_SUMMARY_V2_HUMAN_PROMPT":
        return _SUMMARY_V2_HUMAN_PROMPT
    elif ref_name == "_SUMMARY_MAP_SYSTEM_PROMPT":
        return _get_universal_system_header() + "\n\n" + _SUMMARY_MAP_SYSTEM_PROMPT_BODY
    elif ref_name == "_SUMMARY_MAP_HUMAN_PROMPT":
        return _SUMMARY_MAP_HUMAN_PROMPT
    elif ref_name == "_FLASHCARD_SYSTEM_PROMPT":
        return _get_universal_system_header() + "\n\n" + _FLASHCARD_SYSTEM_PROMPT_BODY
    elif ref_name == "_FLASHCARD_HUMAN_PROMPT":
        return _FLASHCARD_HUMAN_PROMPT
    elif ref_name == "_QUIZ_SYSTEM_PROMPT":
        return _get_universal_system_header() + "\n\n" + _QUIZ_SYSTEM_PROMPT_BODY
    elif ref_name == "_QUIZ_HUMAN_PROMPT":
        return _QUIZ_HUMAN_PROMPT

    elif ref_name == "_ASSIGNMENT_SYSTEM_PROMPT":
        return _get_universal_system_header() + "\n\n" + _ASSIGNMENT_SYSTEM_PROMPT_BODY
    elif ref_name == "_ASSIGNMENT_HUMAN_PROMPT":
        return _ASSIGNMENT_HUMAN_PROMPT
    else:
        raise ValueError(f"Unknown template reference: {ref_name}")


# ---------------------------------------------------------------------------
# 4. Prompt Registry & Compiler
# ---------------------------------------------------------------------------

_PROMPT_REGISTRY: Dict[str, Dict[str, PromptSpec]] = {}


def _register_default_prompts() -> None:
    """Registers all standard StudyMate prompt specifications into the immutable registry."""
    global _PROMPT_REGISTRY
    _PROMPT_REGISTRY.clear()

    specs = [
        PromptSpec(
            id=CHAT_PROMPT,
            version="v1.0.0",
            category="chat",
            expected_output="markdown",
            supports_history=True,
            supports_context=True,
            supports_metadata=True,
            supports_citations=True,
            required_variables={"question", "context"},
            optional_variables={"history", "metadata"},
            system_template_ref="_CHAT_SYSTEM_PROMPT",
            human_template_ref="_CHAT_HUMAN_PROMPT",
        ),
        PromptSpec(
            id=ASSIGNMENT_CHAT_PROMPT,
            version="v1.0.0",
            category="chat",
            expected_output="markdown",
            supports_history=True,
            supports_context=True,
            supports_metadata=True,
            supports_citations=True,
            required_variables={"question", "context"},
            optional_variables={"history", "metadata"},
            system_template_ref="_ASSIGNMENT_CHAT_SYSTEM_PROMPT",
            human_template_ref="_ASSIGNMENT_CHAT_HUMAN_PROMPT",
        ),
        PromptSpec(
            id=SUMMARY_PROMPT,
            version="v1.0.0",
            category="summary",
            expected_output="bullet_list",
            supports_history=False,
            supports_context=True,
            supports_metadata=True,
            supports_citations=True,
            required_variables={"question", "context"},
            optional_variables={"metadata"},
            system_template_ref="_SUMMARY_SYSTEM_PROMPT",
            human_template_ref="_SUMMARY_HUMAN_PROMPT",
        ),
        PromptSpec(
            id=SUMMARY_PROMPT,
            version="v2.0.0",
            category="summary",
            expected_output="json",
            supports_history=False,
            supports_context=True,
            supports_metadata=False,
            supports_citations=False,
            required_variables={"question", "context"},
            optional_variables=set(),
            system_template_ref="_SUMMARY_V2_SYSTEM_PROMPT",
            human_template_ref="_SUMMARY_V2_HUMAN_PROMPT",
        ),
        PromptSpec(
            id=SUMMARY_MAP_PROMPT,
            version="v1.0.0",
            category="summary",
            expected_output="markdown",
            supports_history=False,
            supports_context=True,
            supports_metadata=False,
            supports_citations=False,
            required_variables={"question", "context"},
            optional_variables=set(),
            system_template_ref="_SUMMARY_MAP_SYSTEM_PROMPT",
            human_template_ref="_SUMMARY_MAP_HUMAN_PROMPT",
        ),
        PromptSpec(
            id=FLASHCARD_PROMPT,
            version="v1.0.0",
            category="flashcards",
            expected_output="json",
            supports_history=False,
            supports_context=True,
            supports_metadata=False,
            supports_citations=False,
            required_variables={"question", "context"},
            optional_variables=set(),
            system_template_ref="_FLASHCARD_SYSTEM_PROMPT",
            human_template_ref="_FLASHCARD_HUMAN_PROMPT",
        ),
        PromptSpec(
            id=QUIZ_PROMPT,
            version="v1.0.0",
            category="quiz",
            expected_output="json",
            supports_history=False,
            supports_context=True,
            supports_metadata=False,
            supports_citations=False,
            required_variables={"question", "context"},
            optional_variables=set(),
            system_template_ref="_QUIZ_SYSTEM_PROMPT",
            human_template_ref="_QUIZ_HUMAN_PROMPT",
        ),

        PromptSpec(
            id=ASSIGNMENT_PROMPT,
            version="v1.0.0",
            category="assignment",
            expected_output="json",
            supports_history=False,
            supports_context=True,
            supports_metadata=False,
            supports_citations=False,
            required_variables={"question", "context"},
            optional_variables=set(),
            system_template_ref="_ASSIGNMENT_SYSTEM_PROMPT",
            human_template_ref="_ASSIGNMENT_HUMAN_PROMPT",
        ),
    ]

    for s in specs:
        if s.id not in _PROMPT_REGISTRY:
            _PROMPT_REGISTRY[s.id] = {}
        if s.version in _PROMPT_REGISTRY[s.id]:
            raise ValueError(f"Duplicate version '{s.version}' for prompt ID '{s.id}'.")
        _PROMPT_REGISTRY[s.id][s.version] = s


def _compile_template(spec: PromptSpec) -> ChatPromptTemplate:
    """Compiles a PromptSpec into a LangChain ChatPromptTemplate."""
    sys_text = _get_template_string_by_ref(spec.system_template_ref)
    hum_text = _get_template_string_by_ref(spec.human_template_ref)

    messages: List[Any] = [
        SystemMessagePromptTemplate.from_template(sys_text),
    ]
    if spec.supports_history:
        messages.append(MessagesPlaceholder(variable_name="history", optional=True))
    messages.append(HumanMessagePromptTemplate.from_template(hum_text))

    return ChatPromptTemplate.from_messages(messages)


# ---------------------------------------------------------------------------
# 5. Context Formatting Module
# ---------------------------------------------------------------------------

def format_context(
    docs: Sequence[Document],
    max_docs: Optional[int] = None,
    max_tokens: Optional[int] = None,
    enable_citations: Optional[bool] = None,
) -> str:
    """
    Dedicated context formatting helper for StudyMate RAG prompts.
    Formats retrieved Documents into citation-friendly, structured context blocks
    with metadata headers, separators, and token/document truncation safeguards.
    """
    if not docs:
        return "No retrieved course context available."

    limit_docs = max_docs if max_docs is not None else int(llm_settings.MAX_CONTEXT_DOCUMENTS)
    limit_tokens = max_tokens if max_tokens is not None else int(llm_settings.MAX_CONTEXT_TOKENS)
    use_citations = enable_citations if enable_citations is not None else bool(llm_settings.ENABLE_CITATIONS)

    formatted_blocks = []
    current_length = 0
    # Approx 4 characters per token safeguard
    max_chars = limit_tokens * 4

    for idx, doc in enumerate(docs[:limit_docs], 1):
        meta = doc.metadata or {}
        source_type = meta.get("source_type", "document")
        lecture_id = meta.get("lecture_id", "unknown_lecture")
        subject_id = meta.get("subject_id", "general")

        header_parts = [f"Source {idx}: [{source_type.upper()}]", f"Lecture: {lecture_id}"]
        if subject_id != "general":
            header_parts.append(f"Subject: {subject_id}")

        if use_citations:
            start_ts = meta.get("start_timestamp")
            end_ts = meta.get("end_timestamp")
            if start_ts is not None and end_ts is not None:
                header_parts.append(f"Timestamp: {start_ts}s-{end_ts}s")
            elif "slide_number" in meta:
                header_parts.append(f"Slide: {meta['slide_number']}")

        header_line = " | ".join(header_parts)
        block = f"--- [Document {idx}] ---\n{header_line}\nContent:\n{doc.page_content.strip()}"

        if current_length + len(block) > max_chars and formatted_blocks:
            logger.warning("Context truncated at document %d due to max_tokens (%d) limit.", idx, limit_tokens)
            break

        formatted_blocks.append(block)
        current_length += len(block)

    return "\n\n".join(formatted_blocks)


# ---------------------------------------------------------------------------
# 6. Validation Utilities & Verification API
# ---------------------------------------------------------------------------

def validate_all_prompts() -> bool:
    """
    Startup and verification utility that checks all registered prompt specifications.
    Validates:
    - Registry initialization
    - Duplicate detection
    - Required variables match compiled template variables
    - Unused/missing variable detection
    - Active version resolution exists in registry

    Returns True if all checks pass, raises ValueError on validation failure.
    """
    if not _PROMPT_REGISTRY:
        _register_default_prompts()

    all_specs_count = 0
    for prompt_id, version_map in _PROMPT_REGISTRY.items():
        active_ver = llm_settings.PROMPT_ACTIVE_VERSIONS.get(prompt_id)
        if not active_ver or active_ver not in version_map:
            raise ValueError(
                f"Active version '{active_ver}' for prompt ID '{prompt_id}' not found in registry."
            )

        for version, spec in version_map.items():
            all_specs_count += 1
            # Compile template
            template = _compile_template(spec)
            compiled_vars = set(template.input_variables)

            # Check missing variables
            missing = spec.required_variables - compiled_vars
            if missing:
                raise ValueError(
                    f"Prompt '{spec.id}' ({spec.version}) declares missing required variables: {missing}"
                )

            # Check undeclared variables
            undeclared = compiled_vars - (spec.required_variables | spec.optional_variables)
            if undeclared:
                raise ValueError(
                    f"Prompt '{spec.id}' ({spec.version}) template has undeclared variables: {undeclared}"
                )

    logger.info(
        "Successfully validated %d prompt specifications across %d prompt IDs.",
        all_specs_count,
        len(_PROMPT_REGISTRY),
    )
    return True


# ---------------------------------------------------------------------------
# 7. Stable Public Factory APIs
# ---------------------------------------------------------------------------

def get_prompt_spec(prompt_id: str, version: Optional[str] = None) -> PromptSpec:
    """
    Retrieves the immutable PromptSpec for a given prompt_id and version.
    If version is None, resolves the active default version from LLMSettings.
    """
    if not _PROMPT_REGISTRY:
        _register_default_prompts()

    if prompt_id not in _PROMPT_REGISTRY:
        raise KeyError(f"Prompt ID '{prompt_id}' not found in prompt registry.")

    target_version = version or llm_settings.PROMPT_ACTIVE_VERSIONS.get(prompt_id, "v1.0.0")
    if target_version not in _PROMPT_REGISTRY[prompt_id]:
        raise KeyError(
            f"Version '{target_version}' for prompt ID '{prompt_id}' not found in registry."
        )

    return _PROMPT_REGISTRY[prompt_id][target_version]


def get_prompt(prompt_id: str, version: Optional[str] = None) -> ChatPromptTemplate:
    """
    Canonical public factory method to obtain a compiled ChatPromptTemplate
    for the requested prompt_id and version.
    """
    spec = get_prompt_spec(prompt_id=prompt_id, version=version)
    return _compile_template(spec)


def get_chat_prompt() -> ChatPromptTemplate:
    """Returns the canonical conversational tutoring prompt template."""
    return get_prompt(CHAT_PROMPT)


def get_summary_prompt() -> ChatPromptTemplate:
    """Returns the canonical lecture summary prompt template."""
    return get_prompt(SUMMARY_PROMPT)


def get_flashcard_prompt() -> ChatPromptTemplate:
    """Returns the canonical flashcards generation prompt template (JSON output)."""
    return get_prompt(FLASHCARD_PROMPT)


def get_quiz_prompt() -> ChatPromptTemplate:
    """Returns the canonical quiz generation prompt template (JSON output)."""
    return get_prompt(QUIZ_PROMPT)


def get_assignment_prompt() -> ChatPromptTemplate:
    """Returns the canonical assignment extraction prompt template (JSON output)."""
    return get_prompt(ASSIGNMENT_PROMPT)

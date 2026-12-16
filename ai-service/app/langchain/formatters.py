import re
from typing import List, Optional, Tuple

_SYMBOL_REPLACEMENTS: Tuple[Tuple[str, str], ...] = (
    (r"\\implies(?![A-Za-z])", "=>"),
    (r"\\iff(?![A-Za-z])", "<=>"),
    (r"\\rightarrow(?![A-Za-z])", "->"),
    (r"\\leftarrow(?![A-Za-z])", "<-"),
    (r"\\to(?![A-Za-z])", "->"),
    (r"\\partial(?![A-Za-z])", "∂"),
    (r"\\nabla(?![A-Za-z])", "∇"),
    (r"\\sigma(?![A-Za-z])", "σ"),
    (r"\\Sigma(?![A-Za-z])", "∑"),
    (r"\\sum(?![A-Za-z])", "∑"),
    (r"\\prod(?![A-Za-z])", "∏"),
    (r"\\delta(?![A-Za-z])", "δ"),
    (r"\\Delta(?![A-Za-z])", "Δ"),
    (r"\\eta(?![A-Za-z])", "η"),
    (r"\\theta(?![A-Za-z])", "θ"),
    (r"\\alpha(?![A-Za-z])", "α"),
    (r"\\beta(?![A-Za-z])", "β"),
    (r"\\gamma(?![A-Za-z])", "γ"),
    (r"\\lambda(?![A-Za-z])", "λ"),
    (r"\\mu(?![A-Za-z])", "μ"),
    (r"\\epsilon(?![A-Za-z])", "ε"),
    (r"\\infty(?![A-Za-z])", "∞"),
    (r"\\cdot(?![A-Za-z])", "·"),
    (r"\\times(?![A-Za-z])", "×"),
    (r"\\div(?![A-Za-z])", "÷"),
    (r"\\pm(?![A-Za-z])", "±"),
    (r"\\approx(?![A-Za-z])", "≈"),
    (r"\\equiv(?![A-Za-z])", "≡"),
    (r"\\neq(?![A-Za-z])", "≠"),
    (r"\\geq(?![A-Za-z])", "≥"),
    (r"\\ge(?![A-Za-z])", "≥"),
    (r"\\leq(?![A-Za-z])", "≤"),
    (r"\\le(?![A-Za-z])", "≤"),
    (r"\\tanh(?![A-Za-z])", "tanh"),
    (r"\\max(?![A-Za-z])", "max"),
    (r"\\min(?![A-Za-z])", "min"),
    (r"\\exp(?![A-Za-z])", "exp"),
    (r"\\log(?![A-Za-z])", "log"),
    (r"\\ln(?![A-Za-z])", "ln"),
    (r"\\cdots(?![A-Za-z])", "..."),
    (r"\\ldots(?![A-Za-z])", "..."),
    (r"\\vdots(?![A-Za-z])", "..."),
    (r"\\dots(?![A-Za-z])", "..."),
    (r"\\qquad(?![A-Za-z])", "  "),
    (r"\\quad(?![A-Za-z])", " "),
    (r"\\,", " "),
    (r"\\;", " "),
    (r"\\:", " "),
    (r"\\left\s*([(\[{|.])", r"\1"),
    (r"\\right\s*([)\]}|.])", r"\1"),
    (r"\\([{}%&_$])", r"\1"),
)

_LATEX_HINT_RE = re.compile(
    r"\\(?:frac|dfrac|begin|end|sigma|tanh|partial|cdot|times|approx|boxed|text|mathbf|hat|sum|delta|eta|theta|geq|leq|neq|implies|to|right|left)\b"
)


def _extract_brace_group(text: str, open_idx: int) -> Optional[Tuple[str, int]]:
    """Extracts the content inside balanced `{...}` starting at `open_idx`."""
    if open_idx >= len(text) or text[open_idx] != "{":
        return None
    depth = 0
    for idx in range(open_idx, len(text)):
        ch = text[idx]
        if ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0:
                return text[open_idx + 1 : idx], idx + 1
    return None


def _unwrap_outer_wrappers(text: str, open_ch: str, close_ch: str, *, require_spaces: bool, block: bool) -> str:
    """
    Safely unwraps Markdown-stripped math wrappers like `( f(x) = ... )` or `[ W_1 = ... ]`
    without stripping algebraic grouping like `2(p_hat - p)` or `(1 - sigma(y))`.
    """
    out: List[str] = []
    pos = 0
    n = len(text)
    while pos < n:
        idx = text.find(open_ch, pos)
        if idx == -1:
            out.append(text[pos:])
            break
        # Never treat `( ... )` directly attached to a function/number/operator on the left as an outer math wrapper.
        prev_ch = text[idx - 1] if idx > 0 else ""
        if open_ch == "(" and prev_ch and (prev_ch.isalnum() or prev_ch in "_}"):
            out.append(text[pos : idx + 1])
            pos = idx + 1
            continue

        depth = 0
        end_idx = -1
        for cur in range(idx, n):
            ch = text[cur]
            if ch == open_ch:
                depth += 1
            elif ch == close_ch:
                depth -= 1
                if depth == 0:
                    end_idx = cur
                    break
        if end_idx == -1:
            out.append(text[pos:])
            break

        inner = text[idx + 1 : end_idx]
        has_spaces = inner.startswith(" ") and inner.endswith(" ")
        has_latex = bool(_LATEX_HINT_RE.search(inner))
        is_equation_wrapper = has_latex and (not require_spaces or (has_spaces and "=" in inner) or inner.strip().startswith("\\"))
        if is_equation_wrapper:
            out.append(text[pos:idx])
            stripped = inner.strip()
            out.append(f"\n{stripped}\n" if block else stripped)
            pos = end_idx + 1
        else:
            out.append(text[pos : idx + 1])
            pos = idx + 1
    return "".join(out)


def _replace_macro_with_arg(text: str, macro: str, transform) -> str:
    """Replaces all occurrences of `\\macro{arg}` (supports nested braces)."""
    pattern = re.compile(rf"\\{macro}\s*\{{")
    out: List[str] = []
    pos = 0
    while True:
        match = pattern.search(text, pos)
        if not match:
            out.append(text[pos:])
            break
        out.append(text[pos : match.start()])
        brace_idx = match.end() - 1
        extracted = _extract_brace_group(text, brace_idx)
        if not extracted:
            out.append(text[match.start() :])
            break
        inner, end_idx = extracted
        out.append(transform(inner))
        pos = end_idx
    return "".join(out)


def _replace_fracs(text: str) -> str:
    """Converts nested `\\frac{num}{den}` expressions into readable `(num) / (den)`."""
    pattern = re.compile(r"\\(?:d?frac)\s*\{")
    changed = True
    current = text
    while changed:
        changed = False
        out: List[str] = []
        pos = 0
        while True:
            match = pattern.search(current, pos)
            if not match:
                out.append(current[pos:])
                break
            num_pair = _extract_brace_group(current, match.end() - 1)
            if not num_pair:
                out.append(current[pos:])
                break
            num, after_num = num_pair
            den_start = after_num
            while den_start < len(current) and current[den_start].isspace():
                den_start += 1
            den_pair = _extract_brace_group(current, den_start)
            if not den_pair:
                out.append(current[pos : after_num])
                pos = after_num
                continue
            den, after_den = den_pair
            num_clean = num.strip()
            den_clean = den.strip()
            num_wrap = f"({num_clean})" if re.search(r"[+\-*=\s]", num_clean) else num_clean
            den_wrap = f"({den_clean})" if re.search(r"[+\-*=\s]", den_clean) else den_clean
            out.append(current[pos : match.start()])
            out.append(f"{num_wrap} / {den_wrap}")
            pos = after_den
            changed = True
        current = "".join(out)
    return current


def _replace_matrices(text: str) -> str:
    """Converts `\\begin{bmatrix}...\\end{bmatrix}` (and pmatrix/matrix) into readable rows."""
    matrix_re = re.compile(
        r"\\begin\{(?:b|p|v|V)?matrix\}(.*?)\\end\{(?:b|p|v|V)?matrix\}",
        re.DOTALL,
    )

    def _fmt_matrix(match: re.Match) -> str:
        body = match.group(1).strip()
        raw_rows = [r.strip() for r in re.split(r"\\\\", body) if r.strip()]
        formatted_rows: List[str] = []
        for row in raw_rows:
            cols = [re.sub(r"\s+", " ", c.strip()) for c in row.split("&") if c.strip()]
            formatted_rows.append("[" + ", ".join(cols) + "]")
        if len(formatted_rows) == 1:
            return formatted_rows[0]
        return "[" + ", ".join(formatted_rows) + "]"

    return matrix_re.sub(_fmt_matrix, text)


def _replace_cases(text: str) -> str:
    """Converts `\\begin{cases}...\\end{cases}` into readable inline cases."""
    cases_re = re.compile(r"\\begin\{cases\}(.*?)\\end\{cases\}", re.DOTALL)

    def _fmt_cases(match: re.Match) -> str:
        raw_rows = [r.strip() for r in re.split(r"\\\\", match.group(1)) if r.strip()]
        formatted: List[str] = []
        for row in raw_rows:
            clean_row = re.sub(r"\s*&\s*", " ", row)
            clean_row = re.sub(r"\s+", " ", clean_row).strip()
            formatted.append(clean_row)
        return "; ".join(formatted)

    return cases_re.sub(_fmt_cases, text)


def _format_segment(segment: str) -> str:
    """Formats a non-code Markdown segment into human-readable math & text."""
    text = segment

    # 1. Unwrap display and inline LaTeX delimiters (`\[...\]`, `\(...\)`, `$$...$$`, `$...$`)
    # plus outer Markdown-stripped wrappers like `( f(x) = ... )` and `[ W_1 = ... ]` BEFORE matrix/frac expansion.
    text = re.sub(r"\\\[\s*(.*?)\s*\\\]", r"\n\1\n", text, flags=re.DOTALL)
    text = re.sub(r"\\\(\s*(.*?)\s*\\\)", r"\1", text, flags=re.DOTALL)
    text = re.sub(r"\$\$\s*(.*?)\s*\$\$", r"\n\1\n", text, flags=re.DOTALL)

    def _unwrap_inline_dollar(match: re.Match) -> str:
        inner = match.group(1).strip()
        if not inner or (inner[0].isdigit() and not re.search(r"[\\=^_+\-*/]", inner)):
            return match.group(0)
        return inner

    text = re.sub(r"(?<!\\)(?<!\$)\$(?!\s)([^$\n]+?)(?<!\s)(?<!\\)\$(?!\$)", _unwrap_inline_dollar, text)
    text = _unwrap_outer_wrappers(text, "[", "]", require_spaces=True, block=True)
    text = _unwrap_outer_wrappers(text, "(", ")", require_spaces=True, block=False)

    # 2. Convert matrices, cases, and fractions.
    text = _replace_matrices(text)
    text = _replace_cases(text)
    text = _replace_fracs(text)

    # 3. Expand inline formatting macros (`\boxed`, `\text`, `\mathbf`, `\hat`, `\sqrt`).
    text = _replace_macro_with_arg(text, "boxed", lambda s: f"**{s.strip()}**")
    for macro in ("text", "textrm", "textbf", "mathbf", "boldsymbol", "mathrm", "mathit"):
        text = _replace_macro_with_arg(text, macro, lambda s: s.strip())
    text = _replace_macro_with_arg(text, "hat", lambda s: f"{s.strip()}_hat")
    text = _replace_macro_with_arg(text, "bar", lambda s: f"{s.strip()}_bar")
    text = _replace_macro_with_arg(text, "vec", lambda s: s.strip())
    text = _replace_macro_with_arg(text, "sqrt", lambda s: f"sqrt({s.strip()})")

    # 4. Convert LaTeX operator/symbol tokens to readable Unicode/ASCII.
    for pat, repl in _SYMBOL_REPLACEMENTS:
        text = re.sub(pat, repl, text)

    # 5. Simplify superscripts and subscripts (`e^{-z}` -> `e^(-z)`, `W_2^{(new)}` -> `W_2^(new)`).
    def _fmt_sup(match: re.Match) -> str:
        inner = match.group(1)
        if len(inner) == 1 or (inner.startswith("(") and inner.endswith(")")):
            return f"^{inner}"
        return f"^({inner})"

    text = re.sub(r"\^\{([^{}]+)\}", _fmt_sup, text)
    text = re.sub(r"_\{([^{}]+)\}", r"_\1", text)
    # Clean any unmatched opening LaTeX delimiters left at stream boundaries.
    text = text.replace("\\(", "").replace("\\)", "").replace("\\[", "").replace("\\]", "")

    # Normalize noisy spacing created when unwrapping block formulas.
    text = re.sub(r"[ \t]+\n", "\n", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text


def format_human_readable_math(text: str) -> str:
    """
    RAG pipeline post-processor that converts raw LaTeX delimiters and commands
    into clean, human-readable Markdown + Unicode math while preserving fenced
    code blocks verbatim.
    """
    if not text or not isinstance(text, str):
        return text

    parts = re.split(r"(```[\s\S]*?```)", text)
    for idx in range(0, len(parts), 2):
        parts[idx] = _format_segment(parts[idx])
    return "".join(parts)


class StreamingReadableFormatter:
    """
    Incremental formatter for SSE chat streams. Buffers only across incomplete
    LaTeX macros/delimiters (e.g. `\\frac{...}{...}`, `\\begin{bmatrix}...`,
    `\\(...\\)`, `\\[...\\]`) and emits human-readable text without holding back
    normal prose.
    """

    def __init__(self, max_buffer_chars: int = 800) -> None:
        self._buf = ""
        self._max_buffer_chars = max_buffer_chars

    @staticmethod
    def _has_incomplete_latex(text: str) -> bool:
        if text.endswith("\\"):
            return True
        if "\\begin{" in text and text.count("\\begin{") > text.count("\\end{"):
            return True
        if text.count("\\[") > text.count("\\]"):
            return True
        if text.count("\\(") > text.count("\\)"):
            return True
        if text.count("$$") % 2 == 1:
            return True
        last_line = text.rsplit("\n", 1)[-1]
        if "\\" in last_line and (
            last_line.count("(") > last_line.count(")")
            or last_line.count("[") > last_line.count("]")
        ):
            return True
        tail = text[-120:]
        if re.search(r"\\(?:d?frac|boxed|text|mathbf|boldsymbol|mathrm|hat|bar|sqrt|begin|end)[A-Za-z]*$", tail):
            return True
        if re.search(r"\\(?:d?frac|boxed|text|mathbf|boldsymbol|mathrm|hat|bar|sqrt)\s*\{", tail):
            open_braces = tail.count("{") - tail.count("}")
            if open_braces > 0:
                return True
            if re.search(r"\\(?:d?frac)\s*\{[^{}]*\}\s*$", tail):
                return True
        return False

    def push(self, chunk: str) -> str:
        if not chunk:
            return ""
        self._buf += chunk

        if self._has_incomplete_latex(self._buf) and len(self._buf) < self._max_buffer_chars:
            return ""

        if "\n" in self._buf:
            split_idx = self._buf.rfind("\n") + 1
        elif len(self._buf) >= self._max_buffer_chars:
            split_idx = len(self._buf)
        elif re.search(r"[\s.,;:!?)]$", self._buf):
            split_idx = len(self._buf)
        else:
            return ""

        ready = self._buf[:split_idx]
        self._buf = self._buf[split_idx:]
        return format_human_readable_math(ready)

    def flush(self) -> str:
        if not self._buf:
            return ""
        remaining = self._buf
        self._buf = ""
        return format_human_readable_math(remaining)

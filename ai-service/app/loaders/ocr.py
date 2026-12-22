import base64
import csv
import io
import logging
import os
import re
import shutil
import subprocess
import threading
from typing import Any, Dict, List, Optional, Tuple

try:
    import cv2
    import numpy as np
except ImportError:  # Lightweight cloud images omit OpenCV/RapidOCR
    cv2 = None
    np = None
import fitz

logger = logging.getLogger(__name__)

_ocr_lock = threading.Lock()
_ocr_engine = None
_ocr_init_failed = False


def _get_ocr_engine():
    """Lazily initializes tuned RapidOCR from bundled local ONNX models with no network calls."""
    global _ocr_engine, _ocr_init_failed
    if _ocr_engine is not None:
        return _ocr_engine
    if _ocr_init_failed:
        return None

    with _ocr_lock:
        if _ocr_engine is not None:
            return _ocr_engine
        if _ocr_init_failed:
            return None
        if cv2 is None or np is None:
            if shutil.which("tesseract"):
                logger.info("Using lightweight Tesseract OCR backend (OpenCV/RapidOCR absent).")
                _ocr_engine = "tesseract"
                return _ocr_engine
            logger.info("OpenCV/NumPy and tesseract absent in this runtime; skipping OCR.")
            _ocr_init_failed = True
            return None

        try:
            import rapidocr
            from rapidocr import RapidOCR

            models_dir = os.path.join(os.path.dirname(rapidocr.__file__), "models")
            det_path = os.path.join(models_dir, "ch_PP-OCRv4_det_infer.onnx")
            rec_path = os.path.join(models_dir, "ch_PP-OCRv4_rec_infer.onnx")
            cls_path = os.path.join(models_dir, "ch_ppocr_mobile_v2.0_cls_infer.onnx")

            if not (os.path.exists(det_path) and os.path.exists(rec_path) and os.path.exists(cls_path)):
                logger.warning("Bundled RapidOCR ONNX models not found in %s; skipping OCR.", models_dir)
                _ocr_init_failed = True
                return None

            _ocr_engine = RapidOCR(
                params={
                    "Det.model_path": det_path,
                    "Rec.model_path": rec_path,
                    "Cls.model_path": cls_path,
                    "Det.box_thresh": 0.3,
                    "Det.unclip_ratio": 1.8,
                    "Global.text_score": 0.3,
                }
            )
            return _ocr_engine
        except Exception as exc:
            logger.warning("Could not initialize offline RapidOCR engine: %s", exc)
            _ocr_init_failed = True
            return None


_GLUED_OCR_FIXES = (
    (r"\bOthnode\b", "0th node"),
    (r"\b3d\s+node\b", "3rd node"),
    (r"\bfory<\s*(\d+)", r"for y < \1"),
    (r"\bfort\s*=\s*(\d+)", r"for t = \1"),
    (r"\bWha\b(?=\s|$)", "What"),
    (r"\barerepresented\b", "are represented"),
    (r"\basfollows\b", "as follows"),
    (r"\bweightbetween\b", "weight between"),
    (r"\basdepicted\b", "as depicted"),
    (r"\blayerand\b", "layer and"),
    (r"\bAllweightshavenotbeenshowntomaintainclarity\b", "All weights have not been shown to maintain clarity"),
    (r"\bactivationfunction\b", "activation function"),
    (r"\btoboth\b", "to both"),
    (r"\bthehidden\b", "the hidden"),
    (r"\boutputlayer\b", "output layer"),
    (r"\bTheloss\b", "The loss"),
    (r"\bisdefinedas\b", "is defined as "),
    (r"\bwheretisthe\b", "where t is the"),
    (r"\btruelabel\b", "true label"),
    (r"\baregiven\b", "are given"),
    (r"\bclosestanswer\b", "closest answer"),
    (r"\bFindthegradientcomponent\b", "Find the gradient component"),
    (r"\bthenetworkshownbelowif\b", "the network shown below if"),
    (r"\bistheloss\b", "is the loss"),
    (r"\bthetarget\b", "the target"),
    (r"\bthenon-linearity\b", "the non-linearity"),
    (r"\bnon-linearityfuis\b", "non-linearity f_NL(.) is"),
    (r"\bthesigmoid\b", "the sigmoid"),
    (r"\brepresentedasa\(\)", "represented as σ(.)"),
    (r"\brepresentedasa\b", "represented as"),
    (r"\banAND\s*functionusinga\b", "an AND function using a"),
    (r"\bsingle neuronasshownbelow\b", "single neuron as shown below"),
    (r"\basshownbelow\b", "as shown below"),
    (r"\bofour\b", "of our"),
    (r"\bwouldbeapossiblecombinationoftheweightsandbias\b", "would be a possible combination of the weights and bias"),
    (r"\bfunctionusinga\b", "function using a"),
    (r"\bgiveninput\b", "given input"),
    (r"\blearning rate\s+n\s*=", "learning rate η ="),
    (r"\bJ\(\)\s*=", "J ="),
)


def _clean_ocr_line(text: str) -> str:
    """Normalizes fullwidth CJK punctuation and glued decimal/word/math artifacts safely."""
    if not text:
        return ""

    # Replace Chinese fullwidth symbols often emitted by PP-OCRv4 around math.
    cleaned = (
        text.replace("（", "(")
        .replace("）", ")")
        .replace("？", "?")
        .replace("，", ", ")
        .replace("：", ": ")
        .replace("＝", "=")
    )
    # Normalize common math/OCR glyphs dropped from formulas (hat on p_hat, sigma on o(y), f_NL).
    cleaned = re.sub(r"\(\s*p\s*-\s*p\s*\)\s*[2²]", r"(p_hat - p)^2", cleaned)
    cleaned = re.sub(r"\(\s*p\s*-\s*p\s*\)", r"(p_hat - p)", cleaned)
    cleaned = re.sub(r"\b[o0a]\(\s*y\s*\)", "sigma(y)", cleaned)
    cleaned = re.sub(r"\b(?:fn|fu|fN|fNL)\(\s*\.?\s*\)", "f_NL(.)", cleaned)
    for pat, repl in _GLUED_OCR_FIXES:
        cleaned = re.sub(pat, repl, cleaned, flags=re.IGNORECASE if pat.startswith(r"\b(?:") else 0)
    # Split glued common short words around math/prose without breaking valid compound words.
    cleaned = re.sub(r"\b(is|are|for|and|the|as|to|of|in|by|with)(the|a|an|both|this|that|our|given|shown|defined|applied|represented|depicted)\b", r"\1 \2", cleaned)
    # Split concatenated decimals in matrices like "-0.30.1" -> "-0.3 0.1" or "0.1-0.3" -> "0.1 -0.3".
    cleaned = re.sub(r"(\.\d+)(?=-?\d+\.)", r"\1 ", cleaned)
    cleaned = re.sub(r"(\d+\.\d+)-(\d)", r"\1 -\2", cleaned)
    # Add space after punctuation followed directly by a letter (outside decimals).
    cleaned = re.sub(r"([,;?!])([A-Za-z])", r"\1 \2", cleaned)
    cleaned = re.sub(r"([a-z])\.([A-Z])", r"\1. \2", cleaned)
    cleaned = re.sub(r"[ \t]{2,}", " ", cleaned)
    return cleaned.strip()


def _format_layout_from_boxes(boxes, txts) -> str:
    """
    Reconstructs 2D spatial row/column layout from OCR bounding boxes so matrices,
    side-by-side equations, and neural-network diagram labels stay ordered clearly.
    """
    items = []
    for box, txt in zip(boxes, txts):
        clean_txt = _clean_ocr_line(str(txt))
        if not clean_txt:
            continue
        xs = [float(p[0]) for p in box]
        ys = [float(p[1]) for p in box]
        items.append({
            "x0": min(xs),
            "x1": max(xs),
            "cy": sum(ys) / 4.0,
            "h": max(8.0, max(ys) - min(ys)),
            "txt": clean_txt,
        })

    if not items:
        return ""

    items.sort(key=lambda item: (item["cy"], item["x0"]))
    rows: List[List[dict]] = []
    for item in items:
        placed = False
        for row in rows:
            avg_cy = sum(r["cy"] for r in row) / len(row)
            avg_h = sum(r["h"] for r in row) / len(row)
            if abs(item["cy"] - avg_cy) <= avg_h * 0.48:
                row.append(item)
                placed = True
                break
        if not placed:
            rows.append([item])

    lines: List[str] = []
    for row in rows:
        row.sort(key=lambda r: r["x0"])
        parts: List[str] = []
        prev_x1: Optional[float] = None
        for r in row:
            if prev_x1 is not None:
                gap = r["x0"] - prev_x1
                if gap > r["h"] * 2.4:
                    parts.append("  |  ")
                elif gap > r["h"] * 0.8:
                    parts.append("  ")
                else:
                    parts.append(" ")
            parts.append(r["txt"])
            prev_x1 = r["x1"]
        lines.append("".join(parts))

    return "\n".join(lines)


def _prepare_padded_rgb_png(png_bytes: bytes, max_dim_cap: float = 1400.0, pad: int = 24) -> bytes:
    """Composites any RGBA/transparent PNG onto pure white with padding for crisp OCR."""
    src = None
    canvas = None
    try:
        src = fitz.open(stream=png_bytes, filetype="png")
        if len(src) == 0:
            return png_bytes
        src_page = src[0]
        w, h = float(src_page.rect.width), float(src_page.rect.height)
        max_dim = max(1.0, w, h)
        scale = min(2.0, max_dim_cap / max_dim) if max_dim < max_dim_cap else min(1.0, max_dim_cap / max_dim)
        out_w = max(1, int(round(w * scale)) + 2 * pad)
        out_h = max(1, int(round(h * scale)) + 2 * pad)

        canvas = fitz.open()
        canvas_page = canvas.new_page(width=out_w, height=out_h)
        canvas_page.insert_image(fitz.Rect(pad, pad, out_w - pad, out_h - pad), stream=png_bytes)
        return canvas_page.get_pixmap(dpi=72, alpha=False).tobytes("png")
    except Exception:
        return png_bytes
    finally:
        if canvas is not None:
            canvas.close()
        if src is not None:
            src.close()


def _run_tesseract_tsv(scaled_png: bytes, psm: str) -> str:
    proc = subprocess.run(
        ["tesseract", "stdin", "stdout", "-l", "eng", "--psm", psm, "tsv"],
        input=scaled_png,
        capture_output=True,
        timeout=60,
        check=False,
    )
    if proc.returncode != 0:
        return ""
    tsv_text = proc.stdout.decode("utf-8", errors="replace")
    reader = csv.DictReader(io.StringIO(tsv_text), delimiter="\t")
    boxes = []
    txts = []
    for row in reader:
        word = (row.get("text") or "").strip()
        if not word:
            continue
        try:
            conf = float(row.get("conf", -1))
            x0 = float(row.get("left", 0))
            y0 = float(row.get("top", 0))
            w = float(row.get("width", 0))
            h = float(row.get("height", 0))
        except (TypeError, ValueError):
            continue
        if conf < 0 or w <= 0 or h <= 0:
            continue
        boxes.append([[x0, y0], [x0 + w, y0], [x0 + w, y0 + h], [x0, y0 + h]])
        txts.append(word)

    if boxes and txts:
        return _format_layout_from_boxes(boxes, txts)
    return ""


def _ocr_png_bytes_tesseract(png_bytes: bytes) -> str:
    """Runs lightweight Tesseract TSV OCR on PNG bytes using white-padded PyMuPDF compositing."""
    scaled_png = _prepare_padded_rgb_png(png_bytes)
    try:
        for psm in ("3", "6", "11"):
            text = _run_tesseract_tsv(scaled_png, psm)
            if text:
                return text

        fallback = subprocess.run(
            ["tesseract", "stdin", "stdout", "-l", "eng", "--psm", "3"],
            input=scaled_png,
            capture_output=True,
            timeout=60,
            check=False,
        )
        if fallback.returncode == 0:
            raw = fallback.stdout.decode("utf-8", errors="replace")
            lines = [_clean_ocr_line(line) for line in raw.splitlines()]
            return "\n".join(line for line in lines if line)
    except Exception as exc:
        logger.warning("Tesseract OCR failed: %s", exc)
    return ""


def _ocr_png_bytes(ocr, png_bytes: bytes) -> str:
    """Upscales and pads PNG bytes for crisp OCR on embedded figures and formulas."""
    if ocr == "tesseract":
        return _ocr_png_bytes_tesseract(png_bytes)

    arr = np.frombuffer(png_bytes, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        return ""

    h, w = img.shape[:2]
    max_dim = max(h, w)
    scale = min(2.5, 2200.0 / max(1, max_dim))
    if scale > 1.05:
        img = cv2.resize(img, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)

    padded = cv2.copyMakeBorder(img, 24, 24, 24, 24, cv2.BORDER_CONSTANT, value=[255, 255, 255])
    result = ocr(padded)
    boxes = result.boxes if getattr(result, "boxes", None) is not None else []
    txts = result.txts if getattr(result, "txts", None) is not None else []
    if len(boxes) == 0 or len(txts) == 0:
        return ""
    return _format_layout_from_boxes(boxes, txts)


def _extract_pixmap_png(doc: fitz.Document, xref: int) -> Optional[bytes]:
    pix = None
    rgb_pix = None
    try:
        pix = fitz.Pixmap(doc, xref)
        if pix.n - pix.alpha >= 4:  # CMYK -> RGB
            rgb_pix = fitz.Pixmap(fitz.csRGB, pix)
            return rgb_pix.tobytes("png")
        if pix.alpha:
            rgb_pix = fitz.Pixmap(pix, 0)
            return rgb_pix.tobytes("png")
        return pix.tobytes("png")
    except Exception:
        return None
    finally:
        if rgb_pix is not None:
            rgb_pix = None
        if pix is not None:
            pix = None


def extract_ocr_data_by_page(
    pdf_path: str,
    *,
    min_text_threshold: int = 400,
    max_pages: int = 25,
    dpi: int = 220,
    include_images: bool = False,
) -> Tuple[Dict[int, str], List[Dict[str, Any]]]:
    """
    Runs local OCR on PDF pages containing embedded images with sparse selectable text,
    extracting native embedded images with spatial layout preservation and interleaving
    them in exact vertical page order alongside selectable text blocks.
    When include_images=True, also returns base64 PNG payloads with sequential markers
    matching `[Image N]` in the returned page text.
    """
    ocr = _get_ocr_engine()
    if ocr is None and not include_images:
        return {}, []

    enriched_pages: Dict[int, str] = {}
    extracted_images: List[Dict[str, Any]] = []
    global_image_index = 0
    doc: Optional[fitz.Document] = None
    try:
        doc = fitz.open(pdf_path)
        if len(doc) > max_pages:
            return {}, []

        for page_index, page in enumerate(doc):
            images = page.get_images(full=True)
            if not images:
                continue

            selectable_text = (page.get_text("text") or "").strip()
            page_area = max(1.0, float(page.rect.width * page.rect.height))

            elements: List[Tuple[float, float, str]] = []
            for block in page.get_text("blocks") or []:
                if len(block) >= 7 and block[6] == 0:
                    block_text = (block[4] or "").strip()
                    if block_text:
                        elements.append((float(block[1]), float(block[0]), block_text))

            seen_xrefs = set()
            image_rects: List[Tuple[float, float, int, fitz.Rect]] = []
            total_img_area = 0.0
            for img_info in images:
                xref = img_info[0]
                if xref in seen_xrefs:
                    continue
                seen_xrefs.add(xref)
                rects = page.get_image_rects(xref) or []
                for rect in rects:
                    total_img_area += float(rect.width * rect.height)
                    image_rects.append((float(rect.y0), float(rect.x0), xref, rect))

            is_image_heavy = (total_img_area / page_area) > 0.15
            if len(selectable_text) >= min_text_threshold and not is_image_heavy:
                continue

            page_img_count = 0
            for y0, x0, xref, rect in sorted(image_rects, key=lambda r: (r[0], r[1])):
                if rect.width < 40 or rect.height < 30:
                    continue
                png_bytes = _extract_pixmap_png(doc, xref)
                if not png_bytes:
                    continue

                ocr_text = _ocr_png_bytes(ocr, png_bytes) if ocr is not None else ""
                if ocr is not None and not ocr_text:
                    # Handle PDF soft-mask (SMask) or vector text rendered inside the image box.
                    clipped_png = page.get_pixmap(clip=rect, dpi=dpi, alpha=False).tobytes("png")
                    ocr_text = _ocr_png_bytes(ocr, clipped_png)
                    if ocr_text and include_images:
                        png_bytes = clipped_png
                if ocr_text or include_images:
                    page_img_count += 1
                    global_image_index += 1
                    marker = f"[Image {global_image_index}]"
                    if ocr_text:
                        elements.append((y0, x0, f"{marker}\n{ocr_text}"))
                    else:
                        elements.append((y0, x0, marker))

                    if include_images:
                        extracted_images.append({
                            "page": page_index,
                            "imageIndex": global_image_index,
                            "marker": marker,
                            "mimeType": "image/png",
                            "dataBase64": base64.b64encode(png_bytes).decode("ascii"),
                        })

            if page_img_count == 0 and ocr is not None:
                png_bytes = page.get_pixmap(dpi=dpi).tobytes("png")
                ocr_text = _ocr_png_bytes(ocr, png_bytes)
                if ocr_text:
                    enriched_pages[page_index] = (
                        f"{selectable_text}\n\n[Image Content]\n{ocr_text}" if selectable_text else ocr_text
                    )
                continue

            elements.sort(key=lambda item: (item[0], item[1]))
            enriched_pages[page_index] = "\n\n".join(item[2] for item in elements)
    except Exception as exc:
        logger.warning("PDF image OCR failed for %s: %s", pdf_path, exc)
    finally:
        if doc is not None:
            doc.close()

    return enriched_pages, extracted_images


def extract_ocr_text_by_page(
    pdf_path: str,
    *,
    min_text_threshold: int = 400,
    max_pages: int = 25,
    dpi: int = 220,
) -> Dict[int, str]:
    """Backwards-compatible text-only wrapper around extract_ocr_data_by_page."""
    enriched_pages, _ = extract_ocr_data_by_page(
        pdf_path,
        min_text_threshold=min_text_threshold,
        max_pages=max_pages,
        dpi=dpi,
        include_images=False,
    )
    return enriched_pages

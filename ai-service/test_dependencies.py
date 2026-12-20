"""
Verification suite for AI service dependency declarations (technical debt DEP-2).

WHAT IT VALIDATES
  That every third-party package the runtime code imports is declared in
  requirements.txt, pinned, and present in the lock file at the same version.

  Before DEP-2, requirements.txt declared 11 packages while app/ imported 20.
  A clean install produced an environment that could not import the service:
  faster-whisper, langchain-community, langchain-huggingface, langchain-openai
  and langchain-qdrant were named nowhere, and pydantic-settings, psutil and
  requests were satisfied only by accident, as transitive dependencies of other
  packages. Four more were pinned to versions the service does not run on --
  langchain, qdrant-client, pydantic and openai were all declared behind the
  versions actually in use.

  The lock file was additionally UTF-16 encoded. That is a readability and
  tooling problem rather than the cause of the failure -- pip parses UTF-16
  through its BOM detection -- but it defeats grep, diff and code review, so
  the encoding is asserted here too.

HOW IT IS ASSERTED
  Behaviourally, against the real source. Imports are read out of the abstract
  syntax tree of every file under app/, not matched as text, so an import added
  without a matching declaration fails this suite. An unrecognised package maps
  to itself rather than being skipped, so a new dependency cannot pass by being
  absent from the translation table.

  Deleting any one line from requirements.txt that backs a direct import fails
  this suite. That is the regression it exists to catch.

WHAT IT DELIBERATELY DOES NOT CHECK
  That every declared package is imported. Five are required without appearing
  in any import statement: PyMuPDF backs langchain-community's PyMuPDFLoader,
  tiktoken and sentence-transformers are loaded by the langchain integrations,
  and docling and redis are declared but not currently reached by app/. Failing
  on those would make the suite wrong about correct declarations.

WHICH PUBLIC APIS IT PROTECTS
  ai-service/requirements.txt       -> the canonical direct-dependency set
  ai-service/requirements-lock.txt  -> the resolved graph, UTF-8
  the ability to install this service from a clean checkout

WHEN TO RUN IT
  After adding or removing any import in app/, and after regenerating the lock.
  Uses only the standard library, so it runs on a machine where the declared
  dependencies are NOT installed -- which is exactly the machine DEP-2 describes.

  Run from the ai-service directory:  python test_dependencies.py
  Exits 0 when everything passes, 1 otherwise.
"""

import ast
import os
import sys

FAILS = []


def check(name, cond, extra=""):
    print(("  PASS  " if cond else "  FAIL  ") + name + ("" if cond or not extra else "  [%s]" % extra))
    if not cond:
        FAILS.append(name)


HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.join(HERE, "app")
REQUIREMENTS = os.path.join(HERE, "requirements.txt")
LOCK = os.path.join(HERE, "requirements-lock.txt")

# Import name -> distribution name, for the cases where they differ. Anything
# not listed maps to itself, so an unknown package is reported rather than
# skipped.
DISTRIBUTION_OF = {
    "cv2": "opencv-python",
    "docx": "python-docx",
    "dotenv": "python-dotenv",
    "faster_whisper": "faster-whisper",
    "langchain_community": "langchain-community",
    "langchain_core": "langchain-core",
    "langchain_huggingface": "langchain-huggingface",
    "langchain_openai": "langchain-openai",
    "langchain_qdrant": "langchain-qdrant",
    "langchain_text_splitters": "langchain-text-splitters",
    "pptx": "python-pptx",
    "pydantic_settings": "pydantic-settings",
    "qdrant_client": "qdrant-client",
    "sentence_transformers": "sentence-transformers",
    "fitz": "PyMuPDF",
}

FIRST_PARTY = {"app"}


def normalize(name):
    """PEP 503 name normalization, so PyMuPDF and pymupdf compare equal."""
    out = []
    previous_separator = False
    for character in name.strip().lower():
        if character in "-_.":
            if not previous_separator:
                out.append("-")
            previous_separator = True
        else:
            out.append(character)
            previous_separator = False
    return "".join(out)


def python_files(root):
    found = []
    for directory, _, filenames in os.walk(root):
        if "__pycache__" in directory:
            continue
        for filename in filenames:
            if filename.endswith(".py"):
                found.append(os.path.join(directory, filename))
    return sorted(found)


def imported_roots(path):
    """Top-level module names imported absolutely by one file."""
    with open(path, "r", encoding="utf-8") as handle:
        tree = ast.parse(handle.read(), filename=path)

    roots = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                roots.add(alias.name.split(".")[0])
        elif isinstance(node, ast.ImportFrom):
            # level > 0 is a relative import, which is first-party by definition.
            if node.level == 0 and node.module:
                roots.add(node.module.split(".")[0])
    return roots


def parse_requirements(path):
    """Declared name -> pinned version. Comments and blank lines ignored."""
    declared = {}
    with open(path, "r", encoding="utf-8") as handle:
        for line in handle:
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            if "==" in line:
                name, version = line.split("==", 1)
                declared[normalize(name)] = version.strip()
            else:
                declared[normalize(line)] = None
    return declared


def decodes_as_utf8(path):
    try:
        with open(path, "rb") as handle:
            raw = handle.read()
        # A UTF-16 BOM decodes as UTF-8 only by accident; reject it explicitly.
        if raw.startswith(b"\xff\xfe") or raw.startswith(b"\xfe\xff"):
            return False, "UTF-16 byte order mark"
        raw.decode("utf-8")
        return True, ""
    except UnicodeDecodeError as error:
        return False, str(error)


print("\nDEP-2 - AI service dependency declarations\n")

# ---------------------------------------------------------------------------
print("1. The source corpus is real")

sources = python_files(APP)
check("app/ contains Python files to inspect", len(sources) > 0, "%d files" % len(sources))
# A scanner that scans nothing reports no problems. Guard against it explicitly.
check("enough files were parsed to be meaningful", len(sources) >= 20, "%d files" % len(sources))

third_party = {}
for path in sources:
    for root in imported_roots(path):
        if root in FIRST_PARTY or root in sys.stdlib_module_names:
            continue
        third_party.setdefault(root, []).append(os.path.relpath(path, HERE))

check("third-party imports were found", len(third_party) > 0, "%d modules" % len(third_party))

# ---------------------------------------------------------------------------
print("\n2. requirements.txt is readable and pinned")

ok, reason = decodes_as_utf8(REQUIREMENTS)
check("requirements.txt decodes as UTF-8", ok, reason)

declared = parse_requirements(REQUIREMENTS)
check("requirements.txt declares packages", len(declared) > 0, "%d declared" % len(declared))

unpinned = sorted(name for name, version in declared.items() if version is None)
check("every declared package is pinned", not unpinned, ", ".join(unpinned))

# ---------------------------------------------------------------------------
print("\n3. Every imported package is declared")

required = {}
for module, files in sorted(third_party.items()):
    required[normalize(DISTRIBUTION_OF.get(module, module))] = (module, files)

for distribution, (module, files) in sorted(required.items()):
    check(
        "%s is declared (imported by %s)" % (distribution, files[0]),
        distribution in declared,
        "import %s has no line in requirements.txt" % module,
    )

# ---------------------------------------------------------------------------
print("\n4. The lock file is usable and agrees with requirements.txt")

check("requirements-lock.txt exists", os.path.exists(LOCK))

if os.path.exists(LOCK):
    ok, reason = decodes_as_utf8(LOCK)
    check("requirements-lock.txt decodes as UTF-8", ok, reason)

    if ok:
        locked = parse_requirements(LOCK)
        check("the lock file resolves more packages than are declared directly",
              len(locked) > len(declared), "%d locked vs %d declared" % (len(locked), len(declared)))

        missing_from_lock = sorted(name for name in declared if name not in locked)
        check("every declared package appears in the lock", not missing_from_lock,
              ", ".join(missing_from_lock))

        disagreements = sorted(
            "%s (requirements %s, lock %s)" % (name, declared[name], locked[name])
            for name in declared
            if name in locked and declared[name] is not None and locked[name] != declared[name]
        )
        check("the lock pins the same versions as requirements.txt", not disagreements,
              "; ".join(disagreements))

# ---------------------------------------------------------------------------
print("")
if FAILS:
    print("FAILED - %d assertion(s):" % len(FAILS))
    for failure in FAILS:
        print("  - %s" % failure)
    sys.exit(1)
print("All assertions passed.")
sys.exit(0)

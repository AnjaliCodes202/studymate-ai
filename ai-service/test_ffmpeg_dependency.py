"""
Verification suite for the FFmpeg runtime prerequisite (technical debt DEP-3).

WHAT IT VALIDATES
  That the AI service resolves FFmpeg before using it, executes the executable it
  resolved, and reports a legible error when it is absent.

  Before DEP-3, video_service.extract_audio ran the bare command name "ffmpeg"
  with no preflight check. On a machine without it the first video upload failed
  with a bare FileNotFoundError from the operating system, surfaced to the client
  as HTTP 500 carrying a stringified exception -- a correctly installed machine
  with every Python dependency present, failing with no indication of the cause.
  FFmpeg is declared in no manifest because pip cannot install it.

HOW IT IS ASSERTED
  Behaviourally, by controlling PATH -- never by reading the source. Both states
  are simulated, so this suite behaves identically on a machine that has FFmpeg
  installed and one that does not. It must never require the real executable:
  that would make it skip on exactly the machine DEP-3 describes.

  The absent case is discriminated BY EXCEPTION TYPE. Deleting the guard does not
  make the call succeed -- it makes it raise FileNotFoundError from subprocess
  instead of RuntimeError. Asserting the type is what makes this suite fail when
  the guard is removed, which is the regression it exists to catch.

  The present case is proved BY SIDE EFFECT. A fake executable named ffmpeg is
  placed in a temporary directory that is the only entry on PATH, and it writes a
  sentinel file when run. Asserting the sentinel exists proves extract_audio ran
  the path it resolved. Had the resolved value been discarded and the literal
  "ffmpeg" executed instead, the fake would not have been found.

WHAT IT DELIBERATELY DOES NOT CHECK
  That FFmpeg is installed on this machine. That is an operator prerequisite, not
  a property of the code, and asserting it would fail on the machine this suite
  is most useful on.

WHICH PUBLIC APIS IT PROTECTS
  app.services.video_service.ffmpeg_path    -> resolution, or None when absent
  app.services.video_service.extract_audio  -> fails explicitly, before subprocess
  the ability to diagnose a missing FFmpeg from the error alone

WHEN TO RUN IT
  After changing anything in the video transcription path, and after changing how
  external tools are located.

  Run from the ai-service directory:  python test_ffmpeg_dependency.py
  Exits 0 when everything passes, 1 otherwise.
"""

import os
import stat
import subprocess
import sys
import tempfile

from app.services.video_service import extract_audio, ffmpeg_path

FAILS = []


def check(name, cond, extra=""):
    print(("  PASS  " if cond else "  FAIL  ") + name + ("" if cond or not extra else "  [%s]" % extra))
    if not cond:
        FAILS.append(name)


IS_WINDOWS = os.name == "nt"


def write_fake_ffmpeg(directory, sentinel_path):
    """A stand-in executable named ffmpeg that records that it was run.

    Named so that shutil.which finds it: on Windows that means an extension
    listed in PATHEXT, elsewhere it means the executable bit.
    """
    if IS_WINDOWS:
        path = os.path.join(directory, "ffmpeg.bat")
        body = '@echo off\r\necho sentinel> "%s"\r\n' % sentinel_path
    else:
        path = os.path.join(directory, "ffmpeg")
        body = '#!/bin/sh\necho sentinel > "%s"\n' % sentinel_path

    with open(path, "w", encoding="utf-8", newline="") as handle:
        handle.write(body)

    if not IS_WINDOWS:
        os.chmod(path, os.stat(path).st_mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)
    return path


print("\nDEP-3 - FFmpeg runtime prerequisite\n")

# ---------------------------------------------------------------------------
print("1. FFmpeg absent: resolution fails and the failure is legible")

original_path = os.environ.get("PATH", "")
original_cwd = os.getcwd()

with tempfile.TemporaryDirectory() as empty_dir:
    output_audio = os.path.join(empty_dir, "audio.wav")
    missing_video = os.path.join(empty_dir, "no-such-video.mp4")
    try:
        os.environ["PATH"] = empty_dir
        # shutil.which consults the current directory first on Windows, so the
        # working directory has to be empty too or a stray ffmpeg beside the
        # source would be found and this case would silently not be testing
        # absence at all.
        os.chdir(empty_dir)

        check("the working directory holds no ffmpeg to find",
              not any(name.lower().startswith("ffmpeg") for name in os.listdir(empty_dir)))

        check("ffmpeg_path() reports absence as None", ffmpeg_path() is None,
              "resolved to %r" % (ffmpeg_path(),))

        raised = None
        try:
            extract_audio(missing_video, output_audio)
        except BaseException as error:  # noqa: BLE001 - the type is the assertion
            raised = error

        check("extract_audio refuses to run", raised is not None)
        # RuntimeError, specifically. Removing the guard yields FileNotFoundError
        # from subprocess, which is the failure this distinction detects.
        check("the failure is a RuntimeError, not a raw OS error",
              isinstance(raised, RuntimeError),
              "got %s" % type(raised).__name__)
        check("the failure is not the bare FileNotFoundError DEP-3 described",
              not isinstance(raised, FileNotFoundError),
              "got %s" % type(raised).__name__)
        check("the failure is not a subprocess error, so nothing was executed",
              not isinstance(raised, subprocess.SubprocessError),
              "got %s" % type(raised).__name__)

        message = str(raised) if raised is not None else ""
        check("the message names FFmpeg", "ffmpeg" in message.lower(), message[:80])
        check("the message says it is required for video transcription",
              "transcription" in message.lower(), message[:80])
        check("the message says pip cannot install it", "pip" in message.lower(), message[:80])
        check("the message says other features are unaffected",
              "unaffected" in message.lower(), message[:80])

        check("no audio file was produced", not os.path.exists(output_audio))
    finally:
        os.chdir(original_cwd)
        os.environ["PATH"] = original_path

# ---------------------------------------------------------------------------
print("\n2. FFmpeg present: the resolved executable is the one that runs")

with tempfile.TemporaryDirectory() as fake_dir:
    sentinel = os.path.join(fake_dir, "ffmpeg-was-run.txt")
    fake = write_fake_ffmpeg(fake_dir, sentinel)
    output_audio = os.path.join(fake_dir, "audio.wav")
    source_video = os.path.join(fake_dir, "video.mp4")
    with open(source_video, "wb") as handle:
        handle.write(b"not a real video; the fake executable never reads it")

    try:
        os.environ["PATH"] = fake_dir
        os.chdir(fake_dir)

        # Anti-vacuity: if the stand-in were never created, or the sentinel
        # already existed, section 2 would pass without proving anything.
        check("the fake executable exists to be found", os.path.isfile(fake))
        check("the sentinel does not exist before the call", not os.path.exists(sentinel))

        resolved = ffmpeg_path()
        check("ffmpeg_path() finds the executable on PATH", resolved is not None)
        check("it resolved OUR stand-in rather than a system install",
              resolved is not None and os.path.dirname(os.path.abspath(resolved)) == os.path.abspath(fake_dir),
              "resolved to %r" % (resolved,))

        ran = None
        try:
            extract_audio(source_video, output_audio)
        except BaseException as error:  # noqa: BLE001
            ran = error

        check("extract_audio completed against the stand-in", ran is None,
              "raised %s: %s" % (type(ran).__name__, ran) if ran else "")
        # The load-bearing assertion. The stand-in is reachable only through the
        # resolved path, so its side effect proves the resolution was used.
        check("the stand-in was executed, so the resolved path was used",
              os.path.exists(sentinel))
    finally:
        os.chdir(original_cwd)
        os.environ["PATH"] = original_path

# ---------------------------------------------------------------------------
print("\n3. The resolver answers the environment, not a constant")

with tempfile.TemporaryDirectory() as scratch:
    sentinel = os.path.join(scratch, "unused.txt")
    write_fake_ffmpeg(scratch, sentinel)
    try:
        os.chdir(scratch)

        os.environ["PATH"] = scratch
        with_ffmpeg = ffmpeg_path()

        os.environ["PATH"] = ""
        without_ffmpeg = ffmpeg_path()

        check("the same call gives different answers in different environments",
              with_ffmpeg is not None and without_ffmpeg is None,
              "with=%r without=%r" % (with_ffmpeg, without_ffmpeg))
    finally:
        os.chdir(original_cwd)
        os.environ["PATH"] = original_path

check("PATH was restored after the simulations", os.environ.get("PATH", "") == original_path)

# ---------------------------------------------------------------------------
print("")
if FAILS:
    print("FAILED - %d assertion(s):" % len(FAILS))
    for failure in FAILS:
        print("  - %s" % failure)
    sys.exit(1)
print("All assertions passed.")
sys.exit(0)

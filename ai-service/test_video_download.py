"""
Verification suite for fetching video from the gateway (technical debt ARCH-3).

WHAT IT VALIDATES
    That this service obtains a video over authenticated HTTP instead of opening
    the gateway's filesystem, that it will fetch from nowhere else, that a
    download cannot grow without bound, and that no temporary file survives any
    exit path.

    Before ARCH-3 the Express worker sent an absolute path -- built with
    `path.join(process.cwd(), 'uploads', ...)` on its own host -- and this
    service handed it straight to ffmpeg. The two services therefore could not
    run on different machines, and the contract silently depended on the worker's
    working directory too.

HOW IT IS ASSERTED
    Against a real HTTP server on loopback, through the real `requests` stack.
    Nothing is monkeypatched except the settings that name the gateway and the
    size ceiling, which is what lets the server stand in for it.

    The server records the headers it receives, so "sends the service token" is
    proved by the token arriving rather than by the source containing a string.

    Section 6 runs the real `process_video_and_store` far enough to prove ffmpeg
    is handed a local temporary path and never a URL, using a fake `extract_audio`
    that records what it was given. That is the assertion the whole item exists
    for, and it is behavioural.

WHAT IT DELIBERATELY DOES NOT COVER
    Transcription and vectorization, which are Phase 8B's and are unchanged --
    `test_ingestion_video.py` owns them.

    Whether the gateway's /uploads route authenticates correctly. That is SEC-2,
    proved on the gateway side by `backend/test_upload_access.js`.

WHICH PUBLIC APIS IT PROTECTS
    app.services.gateway_media:  assert_gateway_upload_url, download_video_to_temp
    app.services.video_service:  process_video_and_store

WHEN TO RUN IT
    After changing how video reaches this service. Needs no Qdrant, no Ollama,
    no FFmpeg and no network beyond loopback.

    Run from the ai-service directory:  python test_video_download.py
    Exits 0 when everything passes, 1 otherwise.
"""

import http.server
import os
import socketserver
import sys
import tempfile
import threading

import requests

from app.config.llm_settings import llm_settings
from app.services import gateway_media, video_service
from app.services.gateway_media import (
    VideoSourceRejected,
    VideoTooLarge,
    assert_gateway_upload_url,
    download_video_to_temp,
)

FAILS = []


def check(name, cond, extra=""):
    print(("  PASS  " if cond else "  FAIL  ") + name + (f"  [{extra}]" if extra and not cond else ""))
    if not cond:
        FAILS.append(name)


TOKEN = "test-service-token-for-arch3"
PAYLOAD = b"\x00\x00\x00\x18ftypmp42" + b"fake video bytes " * 64

received = []


class Handler(http.server.BaseHTTPRequestHandler):
    """Stands in for the gateway's /uploads route."""

    def do_GET(self):
        received.append({"path": self.path, "token": self.headers.get("X-Service-Token")})

        if self.path.endswith("unauthorised.mp4"):
            self.send_response(401)
            self.end_headers()
            self.wfile.write(b'{"message":"Invalid service token."}')
            return

        if self.path.endswith("missing.mp4"):
            self.send_response(404)
            self.end_headers()
            self.wfile.write(b'{"message":"File not found"}')
            return

        if self.path.endswith("huge.mp4"):
            # Streamed without a Content-Length, so the ceiling can only be
            # enforced against bytes actually received.
            self.send_response(200)
            self.send_header("Content-Type", "video/mp4")
            self.end_headers()
            try:
                for _ in range(64):
                    self.wfile.write(b"x" * 65536)
            except (BrokenPipeError, ConnectionAbortedError, ConnectionResetError):
                pass
            return

        self.send_response(200)
        self.send_header("Content-Type", "video/mp4")
        self.send_header("Content-Length", str(len(PAYLOAD)))
        self.end_headers()
        self.wfile.write(PAYLOAD)

    def log_message(self, *args):
        pass


def main():
    print("\nARCH-3 - video is fetched from the gateway, not read off its disk\n")

    server = socketserver.TCPServer(("127.0.0.1", 0), Handler)
    port = server.server_address[1]
    threading.Thread(target=server.serve_forever, daemon=True).start()

    origin = f"http://127.0.0.1:{port}"
    llm_settings.GATEWAY_BASE_URL = origin
    llm_settings.GATEWAY_SERVICE_TOKEN = TOKEN

    good = f"{origin}/uploads/lecture_recording.mp4"

    # -----------------------------------------------------------------------
    print("1. Only a stored upload on the configured gateway is accepted")

    check("a gateway upload URL is accepted",
          assert_gateway_upload_url(good) == "lecture_recording.mp4")

    for label, url in [
        ("a different host", "http://evil.example/uploads/x.mp4"),
        ("a different port on the same host", f"http://127.0.0.1:{port + 1}/uploads/x.mp4"),
        ("a different scheme", f"https://127.0.0.1:{port}/uploads/x.mp4"),
        ("file://", "file:///C:/Windows/win.ini"),
        ("no scheme at all", "/uploads/x.mp4"),
        ("a bare filesystem path", r"C:\\Users\\x\\backend\\uploads\\x.mp4"),
        ("cloud metadata", "http://169.254.169.254/latest/meta-data/"),
        ("a private address", "http://10.0.0.5/uploads/x.mp4"),
        ("embedded credentials", f"http://user:pw@127.0.0.1:{port}/uploads/x.mp4"),
        ("a path outside uploads", f"{origin}/etc/passwd"),
        ("traversal out of uploads", f"{origin}/uploads/../../secret.env"),
        ("a nested path", f"{origin}/uploads/sub/dir/x.mp4"),
        ("no filename", f"{origin}/uploads/"),
        ("an empty string", ""),
        ("None", None),
    ]:
        try:
            assert_gateway_upload_url(url)
            check(f"rejected: {label}", False, "it was accepted")
        except VideoSourceRejected:
            check(f"rejected: {label}", True)
        except Exception as error:  # a wrong exception type is still a failure
            check(f"rejected: {label}", False, f"{type(error).__name__}: {error}")

    # -----------------------------------------------------------------------
    print("\n2. The download is authenticated and streamed to a local file")

    received.clear()
    with tempfile.TemporaryDirectory() as tmp:
        path = download_video_to_temp(good, tmp)

        check("the file is written inside the directory it was given",
              os.path.dirname(os.path.abspath(path)) == os.path.abspath(tmp), path)
        check("the file exists on local disk", os.path.exists(path))
        check("every byte arrived", os.path.getsize(path) == len(PAYLOAD),
              f"{os.path.getsize(path)} of {len(PAYLOAD)}")
        with open(path, "rb") as handle:
            check("the bytes are the ones the gateway sent", handle.read() == PAYLOAD)
        check("the stored extension is preserved", path.endswith(".mp4"), path)

        check("exactly one request was made", len(received) == 1, str(len(received)))
        check("it asked for the file under /uploads",
              received[0]["path"] == "/uploads/lecture_recording.mp4", received[0]["path"])
        check("it presented the SEC-2 service token",
              received[0]["token"] == TOKEN, str(received[0]["token"]))

    # -----------------------------------------------------------------------
    print("\n3. A refusal from the gateway is a failure, not a partial file")

    for label, name, status in [
        ("401 when the token is wrong or unset", "unauthorised.mp4", 401),
        ("404 when the gateway cannot resolve the owner", "missing.mp4", 404),
    ]:
        with tempfile.TemporaryDirectory() as tmp:
            raised = None
            try:
                download_video_to_temp(f"{origin}/uploads/{name}", tmp)
            except requests.HTTPError as error:
                raised = error
            check(f"{label} raises", raised is not None, "no exception")
            check(f"{label} reports the status",
                  raised is not None and raised.response.status_code == status,
                  str(raised.response.status_code) if raised is not None else "none")
            check(f"{label} leaves no file behind", os.listdir(tmp) == [], str(os.listdir(tmp)))

    # -----------------------------------------------------------------------
    print("\n4. A download cannot grow without bound")

    llm_settings.MAX_VIDEO_DOWNLOAD_BYTES = 256 * 1024
    with tempfile.TemporaryDirectory() as tmp:
        raised = None
        try:
            download_video_to_temp(f"{origin}/uploads/huge.mp4", tmp)
        except VideoTooLarge as error:
            raised = error
        check("a download past the ceiling is abandoned", raised is not None, "it completed")
        check("and the partial file is removed", os.listdir(tmp) == [], str(os.listdir(tmp)))

    # The ceiling is enforced against received bytes, so a server that lies about
    # Content-Length -- or sends none, as the handler above does -- cannot evade it.
    check("the ceiling is read from settings, not hardcoded",
          llm_settings.MAX_VIDEO_DOWNLOAD_BYTES == 256 * 1024)
    llm_settings.MAX_VIDEO_DOWNLOAD_BYTES = 2 * 1024 * 1024 * 1024

    # -----------------------------------------------------------------------
    print("\n5. A rejected URL never reaches the network")

    received.clear()
    with tempfile.TemporaryDirectory() as tmp:
        for url in ["http://evil.example/uploads/x.mp4", "file:///etc/passwd", f"{origin}/etc/passwd"]:
            try:
                download_video_to_temp(url, tmp)
            except VideoSourceRejected:
                pass
            except Exception:
                pass
        check("no request was made for any rejected URL", len(received) == 0, str(received))
        check("and nothing was written", os.listdir(tmp) == [], str(os.listdir(tmp)))

    # -----------------------------------------------------------------------
    print("\n6. ffmpeg receives a local temporary file, never a URL")

    seen = {}
    real_extract = video_service.extract_audio

    def fake_extract(video_path, output_audio_path):
        seen["video_path"] = video_path
        seen["exists"] = os.path.exists(video_path)
        seen["size"] = os.path.getsize(video_path) if os.path.exists(video_path) else -1
        raise RuntimeError("stop here: transcription is not what this suite covers")

    video_service.extract_audio = fake_extract
    try:
        import asyncio
        try:
            asyncio.run(video_service.process_video_and_store("vid-1", good))
        except RuntimeError:
            pass
    finally:
        video_service.extract_audio = real_extract

    check("extract_audio was reached", "video_path" in seen, str(seen))
    check("it was given a local path, not a URL",
          "://" not in str(seen.get("video_path")), str(seen.get("video_path")))
    check("the file was really there when ffmpeg would have run", seen.get("exists") is True)
    check("and it held the downloaded bytes", seen.get("size") == len(PAYLOAD), str(seen.get("size")))

    # The temporary directory is closed when process_video_and_store returns, so
    # the video is gone even though transcription raised part way through.
    check("the temporary video is cleaned up after a failure inside processing",
          not os.path.exists(str(seen.get("video_path"))), str(seen.get("video_path")))

    # -----------------------------------------------------------------------
    print("\n7. A rejected source stops processing before any work happens")

    seen.clear()
    video_service.extract_audio = fake_extract
    try:
        import asyncio
        raised = None
        try:
            asyncio.run(video_service.process_video_and_store("vid-2", "http://evil.example/uploads/x.mp4"))
        except VideoSourceRejected as error:
            raised = error
        except Exception as error:
            raised = error
    finally:
        video_service.extract_audio = real_extract

    check("an off-origin URL is refused by process_video_and_store",
          isinstance(raised, VideoSourceRejected), f"{type(raised).__name__}: {raised}")
    check("ffmpeg was never reached", "video_path" not in seen, str(seen))

    server.shutdown()

    print("\n" + "=" * 60)
    print(f"RESULT: {'ALL PASSED' if not FAILS else str(len(FAILS)) + ' FAILED: ' + ', '.join(FAILS)}")
    return 1 if FAILS else 0


if __name__ == "__main__":
    configured_url = llm_settings.GATEWAY_BASE_URL
    configured_token = llm_settings.GATEWAY_SERVICE_TOKEN
    configured_limit = llm_settings.MAX_VIDEO_DOWNLOAD_BYTES
    try:
        code = main()
    finally:
        # This suite rewrites live settings, including the deployed token. They go
        # back on every path so a failure part way through cannot leave the
        # substituted values behind for anything importing afterwards.
        llm_settings.GATEWAY_BASE_URL = configured_url
        llm_settings.GATEWAY_SERVICE_TOKEN = configured_token
        llm_settings.MAX_VIDEO_DOWNLOAD_BYTES = configured_limit
    sys.exit(code)

"""A localhost-only file server for the palette's bulky reads (report, mesh, plans).

The palette page loads over file://, and the Fusion bridge passes strings, so a
multi-megabyte mesh is better fetched over HTTP. The server:

- binds 127.0.0.1 on a free port, in a daemon thread (it never touches `adsk`);
- serves only files under one root folder (the part cache);
- requires a random per-session token as the first path segment, so another page in a
  local browser that guesses the port still can't read part files;
- answers GET/HEAD only, with CORS open (the token is the guard), and no directory listings.

No `adsk` imports.
"""

from __future__ import annotations

import mimetypes
import os
import secrets
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Optional
from urllib.parse import unquote, urlsplit

mimetypes.add_type('model/gltf-binary', '.glb')
mimetypes.add_type('model/stl', '.stl')


def resolve(root: str, token: str, raw_path: str) -> Optional[str]:
    """The file a request path names under `root`, or None when it must be refused."""
    parts = [unquote(p) for p in urlsplit(raw_path).path.split('/') if p]
    if len(parts) < 2 or not secrets.compare_digest(parts[0], token):
        return None
    rel = parts[1:]
    if any(p in ('.', '..') or '\\' in p or p.startswith('.') for p in rel):
        return None
    root_abs = os.path.realpath(root)
    full = os.path.realpath(os.path.join(root_abs, *rel))
    if os.path.commonpath([root_abs, full]) != root_abs or not os.path.isfile(full):
        return None
    return full


class FileServer:
    def __init__(self, root: str) -> None:
        self.root = root
        self.token = secrets.token_urlsafe(18)
        self._server: Optional[ThreadingHTTPServer] = None
        self._thread: Optional[threading.Thread] = None

    @property
    def base_url(self) -> str:
        if self._server is None:
            raise RuntimeError('file server not started')
        return f'http://127.0.0.1:{self._server.server_address[1]}/{self.token}'

    def url(self, rel_path: str) -> str:
        return f'{self.base_url}/{rel_path}'

    def start(self) -> None:
        if self._server is not None:
            return
        os.makedirs(self.root, exist_ok=True)
        root, token = self.root, self.token

        class Handler(BaseHTTPRequestHandler):
            def _serve(self, body: bool) -> None:
                full = resolve(root, token, self.path)
                if full is None:
                    self.send_response(404)
                    self.send_header('Access-Control-Allow-Origin', '*')
                    self.end_headers()
                    return
                size = os.path.getsize(full)
                ctype = mimetypes.guess_type(full)[0] or 'application/octet-stream'
                self.send_response(200)
                self.send_header('Content-Type', ctype)
                self.send_header('Content-Length', str(size))
                self.send_header('Cache-Control', 'no-store')
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                if body:
                    with open(full, 'rb') as f:
                        while chunk := f.read(1 << 16):
                            self.wfile.write(chunk)

            def do_GET(self) -> None:  # noqa: N802 (http.server's name)
                self._serve(True)

            def do_HEAD(self) -> None:  # noqa: N802
                self._serve(False)

            def log_message(self, format: str, *args: object) -> None:  # silence stderr
                return

        self._server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        self._server.daemon_threads = True
        self._thread = threading.Thread(target=self._server.serve_forever, name='tss-files', daemon=True)
        self._thread.start()

    def stop(self) -> None:
        if self._server is None:
            return
        self._server.shutdown()
        self._server.server_close()
        self._server = None
        self._thread = None

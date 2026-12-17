"""Sign in with Toolpath: Portal's OpenID Connect provider, as a public client.

The same flow as the CAD Viewer's (`apps/cad-viewer/src/core/sign-in.ts` in the services
repository; the contract is its `docs/oauth-apps.md`). The add-in has a client id and no secret;
the authorization code is bound to this sign-in by PKCE alone. The browser comes back to a
loopback listener on 127.0.0.1 with a port the OS picks (RFC 8252 §7.3), which Portal accepts for
a registered `http://127.0.0.1/oauth/callback`. The token response carries `toolpath_api_key`,
an Engine API key issued to the person for the team they chose: it is stored where a pasted key
used to be (`settings.py`), so everything that reads the key reads it unchanged.

Signing in again replaces the key: Portal keeps one per person, per team, per app, and the one
this sign-in replaces stops working (on this computer or another).

No `adsk` imports: importable under pytest as-is.
"""

from __future__ import annotations

import base64
import hashlib
import http.server
import json
import secrets
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass
from typing import Callable, Optional

CALLBACK_PATH = '/oauth/callback'
SCOPE = 'openid email profile'
# How long the browser has to come back before the sign-in gives up.
WAIT_S = 300


class SignInError(Exception):
    """A sign-in that ended without a key: refused, cancelled, timed out, or an answer that did
    not add up. The message is the palette's to show."""

    def __init__(self, message: str, cancelled: bool = False) -> None:
        super().__init__(message)
        # The person cancelled (in the browser or the palette): nothing to report.
        self.cancelled = cancelled


@dataclass
class Account:
    """Who signed in, for the palette to show. Never sent anywhere."""
    email: Optional[str]
    name: Optional[str]
    org_id: str
    org_name: Optional[str]

    def to_json(self) -> dict:
        return {'email': self.email, 'name': self.name, 'orgId': self.org_id, 'orgName': self.org_name}

    @staticmethod
    def from_json(raw: object) -> Optional['Account']:
        if not isinstance(raw, dict) or not isinstance(raw.get('orgId'), str):
            return None
        return Account(_text(raw.get('email')), _text(raw.get('name')), raw['orgId'], _text(raw.get('orgName')))


@dataclass
class Pending:
    """A sign-in begun: the URL to open, and what checking its answer needs. Kept in memory only."""
    url: str
    client_id: str
    redirect_uri: str
    issuer: str
    state: str
    nonce: str
    verifier: str


def _text(value: object) -> Optional[str]:
    return value if isinstance(value, str) else None


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b'=').decode('ascii')


def code_challenge(verifier: str) -> str:
    """RFC 7636 S256: base64url(SHA-256(verifier)), unpadded."""
    return _b64url(hashlib.sha256(verifier.encode('ascii')).digest())


def issuer_for(portal_url: str) -> str:
    """The issuer is Portal's origin, exactly as discovery names it."""
    u = urllib.parse.urlsplit(portal_url)
    return f'{u.scheme}://{u.netloc}'


def start(portal_url: str, client_id: str, redirect_uri: str) -> Pending:
    """Begins a sign-in that will come back to `redirect_uri`."""
    if not client_id:
        raise SignInError('Sign-in isn’t set up: config.json has no oauth_client_id.')
    verifier, state, nonce = secrets.token_hex(32), secrets.token_hex(32), secrets.token_hex(32)
    issuer = issuer_for(portal_url)
    query = urllib.parse.urlencode({
        'response_type': 'code',
        'client_id': client_id,
        'redirect_uri': redirect_uri,
        'scope': SCOPE,
        'state': state,
        'nonce': nonce,
        'code_challenge': code_challenge(verifier),
        'code_challenge_method': 'S256',
    })
    return Pending(f'{issuer}/oauth/authorize?{query}', client_id, redirect_uri, issuer, state, nonce, verifier)


def read_callback(pending: Pending, query: str) -> str:
    """What the authorize endpoint sent back, checked: a code for this sign-in, or why there is none."""
    params = {k: v[0] for k, v in urllib.parse.parse_qs(query, keep_blank_values=True).items()}
    # RFC 9207: an answer must name the issuer this sign-in went to.
    if params.get('iss') != pending.issuer or params.get('state') != pending.state:
        raise SignInError('Toolpath’s answer didn’t match this sign-in. Try again.')
    error = params.get('error')
    if error:
        description = params.get('error_description')
        raise SignInError(description or 'Toolpath didn’t sign you in.',
                          cancelled=error == 'access_denied' and description == 'Sign-in was cancelled')
    code = params.get('code')
    if not code:
        raise SignInError('Toolpath didn’t sign you in.')
    return code


def _jwt_payload(token: str) -> dict:
    """A JWT's payload, unverified. Trusted because it came straight from Portal's token endpoint
    over TLS (OIDC Core §3.1.3.7)."""
    parts = token.split('.')
    if len(parts) < 2:
        raise SignInError('Toolpath sent an ID token this add-in can’t read.')
    part = parts[1]
    try:
        payload = json.loads(base64.urlsafe_b64decode(part + '=' * (-len(part) % 4)))
    except ValueError:
        raise SignInError('Toolpath sent an ID token this add-in can’t read.') from None
    if not isinstance(payload, dict):
        raise SignInError('Toolpath sent an ID token this add-in can’t read.')
    return payload


Post = Callable[[str, dict], 'tuple[int, dict]']


def _post_form(url: str, form: dict) -> tuple[int, dict]:
    """POST a form; the status and the JSON body (empty where it wasn't JSON)."""
    req = urllib.request.Request(
        url, data=urllib.parse.urlencode(form).encode(), method='POST',
        headers={'Content-Type': 'application/x-www-form-urlencoded', 'Accept': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            status, raw = r.status, r.read()
    except urllib.error.HTTPError as e:
        status, raw = e.code, e.read()
    except urllib.error.URLError as e:
        raise SignInError(f'Couldn’t reach Toolpath: {e.reason}') from None
    try:
        body = json.loads(raw)
    except ValueError:
        body = {}
    return status, body if isinstance(body, dict) else {}


def finish(pending: Pending, query: str, post: Post = _post_form) -> tuple[str, Account]:
    """Exchanges the callback's code for the person's key; returns it and who they are."""
    code = read_callback(pending, query)
    status, body = post(f'{pending.issuer}/oauth/token', {
        'grant_type': 'authorization_code',
        'client_id': pending.client_id,
        'code': code,
        'redirect_uri': pending.redirect_uri,
        'code_verifier': pending.verifier,
    })
    if not 200 <= status < 300:
        raise SignInError(_text(body.get('error_description')) or 'Toolpath didn’t sign you in. Try again.')
    api_key, id_token = _text(body.get('toolpath_api_key')), _text(body.get('id_token'))
    if not api_key or not id_token:
        raise SignInError('Toolpath didn’t send an API key. Try again.')
    claims = _jwt_payload(id_token)
    if (claims.get('iss') != pending.issuer or claims.get('aud') != pending.client_id
            or claims.get('nonce') != pending.nonce):
        raise SignInError('Toolpath’s answer didn’t match this sign-in. Try again.')
    org_id = _text(claims.get('org_id')) or _text(body.get('toolpath_org_id'))
    if not org_id:
        raise SignInError('Toolpath didn’t say which team you signed in for.')
    return api_key, Account(_text(claims.get('email')), _text(claims.get('name')), org_id,
                            _text(claims.get('org_name')))


class Loopback:
    """The redirect URI's listener: 127.0.0.1 on a port the OS picks, answering one callback.

    `wait(answer)` blocks until the browser comes back to `CALLBACK_PATH`, has `answer` turn its
    query string into an account (the code exchanged), shows the browser how that went
    (`sign_in_page`), and returns `answer`'s result or raises its error. `cancel()` (from any
    thread) ends the wait with a cancelled SignInError.
    """

    def __init__(self) -> None:
        self._done = False
        self._outcome: Optional[tuple[str, Account]] = None
        self._error: Optional[BaseException] = None
        self._answer: Optional[Callable[[str], tuple[str, Account]]] = None
        self._cancelled = threading.Event()
        loopback = self

        class Handler(http.server.BaseHTTPRequestHandler):
            def do_GET(self) -> None:  # noqa: N802 — http.server's name
                url = urllib.parse.urlsplit(self.path)
                if url.path != CALLBACK_PATH or loopback._done or loopback._answer is None:
                    self.send_error(404)
                    return
                loopback._done = True
                self._reply(loopback._settle(url.query))

            def _reply(self, page: str) -> None:
                body = page.encode('utf-8')
                self.send_response(200)
                self.send_header('Content-Type', 'text/html; charset=utf-8')
                self.send_header('Content-Length', str(len(body)))
                self.send_header('Cache-Control', 'no-store')
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, format: str, *args: object) -> None:  # noqa: A002 — quiet
                pass

        self._server = http.server.HTTPServer(('127.0.0.1', 0), Handler)
        self._server.timeout = 0.25

    def _settle(self, query: str) -> str:
        """Run the answer on the callback's query, keep how it went, and the page saying so."""
        from . import sign_in_page
        try:
            self._outcome = self._answer(query)
            return sign_in_page.render(account=self._outcome[1])
        except Exception as e:  # noqa: BLE001 — every failure goes back to the palette as well
            self._error = e
            if isinstance(e, SignInError) and e.cancelled:
                return sign_in_page.render(cancelled=True)
            return sign_in_page.render(error=str(e) if isinstance(e, SignInError) else
                                       'Something went wrong finishing the sign-in. Try again in Fusion.')

    @property
    def redirect_uri(self) -> str:
        return f'http://127.0.0.1:{self._server.server_address[1]}{CALLBACK_PATH}'

    def cancel(self) -> None:
        self._cancelled.set()

    def close(self) -> None:
        self._server.server_close()

    def wait(self, answer: Callable[[str], tuple[str, Account]], timeout_s: float = WAIT_S) -> tuple[str, Account]:
        self._answer = answer
        deadline = time.monotonic() + timeout_s
        while not self._done:
            if self._cancelled.is_set():
                raise SignInError('Sign-in was cancelled.', cancelled=True)
            if time.monotonic() > deadline:
                raise SignInError('The browser didn’t come back from Toolpath’s sign-in in time. Try again.')
            self._server.handle_request()
        if self._error is not None:
            raise self._error
        assert self._outcome is not None
        return self._outcome


def sign_in(portal_url: str, client_id: str, open_browser: Callable[[str], object],
            loopback: Loopback, post: Post = _post_form, timeout_s: float = WAIT_S) -> tuple[str, Account]:
    """The whole sign-in, blocking (run it on a worker thread): opens the browser at Portal,
    waits for it to come back to `loopback`, and exchanges the code for the person's key before
    the browser is answered, so its page says how the sign-in ended. Closes `loopback` however it
    ends."""
    try:
        pending = start(portal_url, client_id, loopback.redirect_uri)
        open_browser(pending.url)
        return loopback.wait(lambda query: finish(pending, query, post), timeout_s)
    finally:
        loopback.close()


# What a job refused for its key says: Portal's contract is that a 401 from the Engine means
# signed out (docs/oauth-apps.md, "Public clients").
SIGNED_OUT = ('Your Toolpath sign-in has ended: you signed in on another computer, left the team, '
              'or an admin revoked Toolpath for Fusion. Sign in again.')


class SignedOut(Exception):
    """A job's Engine refused its key (401): the key has been forgotten."""

    def __init__(self) -> None:
        super().__init__(SIGNED_OUT)


def unauthorized(e: BaseException) -> bool:
    """Whether `e`, or an error it was raised from or while handling, is the Engine's 401."""
    seen: set[int] = set()
    at: Optional[BaseException] = e
    while at is not None and id(at) not in seen:
        if getattr(at, 'status', None) == 401:
            return True
        seen.add(id(at))
        at = at.__cause__ or at.__context__
    return False

"""Sign in with Toolpath (sign_in.py): the PKCE request, the callback's checks, the token exchange,
and the loopback listener the browser comes back to."""

from __future__ import annotations

import base64
import json
import threading
import urllib.parse
import urllib.request

import pytest

from toolpathplanner_lib import sign_in, sign_in_page

PORTAL = 'https://portal.staging.toolpath.com'
CLIENT = 'tpc_fusion'
REDIRECT = 'http://127.0.0.1:53124/oauth/callback'


def _jwt(claims: dict) -> str:
    part = base64.urlsafe_b64encode(json.dumps(claims).encode()).rstrip(b'=').decode()
    return f'eyJhbGciOiJSUzI1NiJ9.{part}.sig'


def _pending() -> sign_in.Pending:
    return sign_in.start(PORTAL, CLIENT, REDIRECT)


def _callback(p: sign_in.Pending, **params: str) -> str:
    return urllib.parse.urlencode({'iss': p.issuer, 'state': p.state, **params})


def _token_post(p: sign_in.Pending, status: int = 200, **overrides):
    """A token endpoint that records what it was sent and answers a good exchange."""
    sent: list = []
    claims = {'iss': p.issuer, 'aud': CLIENT, 'nonce': p.nonce, 'org_id': 'org-1',
              'org_name': 'Acme', 'email': 'a@example.com', 'name': 'Ada'}
    claims.update(overrides.pop('claims', {}))
    body = {'id_token': _jwt(claims), 'toolpath_api_key': 'tp_person', 'toolpath_org_id': 'org-1'}
    body.update(overrides)

    def post(url: str, form: dict):
        sent.append((url, form))
        return status, body
    return post, sent


class TestStart:
    def test_pkce_challenge_is_rfc7636_s256(self):
        # RFC 7636 Appendix B.
        assert sign_in.code_challenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk') == \
            'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM'

    def test_authorize_url_asks_for_a_code_with_pkce(self):
        p = _pending()
        url = urllib.parse.urlsplit(p.url)
        q = dict(urllib.parse.parse_qsl(url.query))
        assert f'{url.scheme}://{url.netloc}{url.path}' == f'{PORTAL}/oauth/authorize'
        assert q['response_type'] == 'code'
        assert q['client_id'] == CLIENT
        assert q['redirect_uri'] == REDIRECT
        assert q['scope'] == 'openid email profile'
        assert q['code_challenge_method'] == 'S256'
        assert q['code_challenge'] == sign_in.code_challenge(p.verifier)
        assert (q['state'], q['nonce']) == (p.state, p.nonce)
        assert 'code_verifier' not in q

    def test_each_sign_in_has_its_own_secrets(self):
        a, b = _pending(), _pending()
        assert len({a.verifier, a.state, a.nonce, b.verifier, b.state, b.nonce}) == 6

    def test_issuer_is_the_portal_origin(self):
        assert sign_in.issuer_for('https://portal.toolpath.com/some/path') == 'https://portal.toolpath.com'

    def test_no_client_id_cannot_sign_in(self):
        with pytest.raises(sign_in.SignInError, match='isn’t set up'):
            sign_in.start(PORTAL, '', REDIRECT)


class TestCallback:
    def test_returns_the_code(self):
        p = _pending()
        assert sign_in.read_callback(p, _callback(p, code='abc')) == 'abc'

    def test_refuses_another_sign_ins_state(self):
        p = _pending()
        with pytest.raises(sign_in.SignInError, match='didn’t match'):
            sign_in.read_callback(p, urllib.parse.urlencode({'iss': p.issuer, 'state': 'x', 'code': 'abc'}))

    def test_refuses_another_issuer(self):
        p = _pending()
        with pytest.raises(sign_in.SignInError, match='didn’t match'):
            sign_in.read_callback(p, urllib.parse.urlencode({'iss': 'https://evil.example', 'state': p.state, 'code': 'abc'}))

    def test_cancel_in_the_browser_is_cancelled(self):
        p = _pending()
        with pytest.raises(sign_in.SignInError) as e:
            sign_in.read_callback(p, _callback(p, error='access_denied', error_description='Sign-in was cancelled'))
        assert e.value.cancelled is True

    def test_a_team_not_authorized_says_why(self):
        p = _pending()
        why = 'An admin of Acme needs to authorize Toolpath for Fusion'
        with pytest.raises(sign_in.SignInError, match=why) as e:
            sign_in.read_callback(p, _callback(p, error='access_denied', error_description=why))
        assert e.value.cancelled is False


class TestFinish:
    def test_exchanges_the_code_with_the_verifier_and_no_secret(self):
        p = _pending()
        post, sent = _token_post(p)
        key, account = sign_in.finish(p, _callback(p, code='abc'), post)
        assert key == 'tp_person'
        assert account == sign_in.Account('a@example.com', 'Ada', 'org-1', 'Acme')
        url, form = sent[0]
        assert url == f'{PORTAL}/oauth/token'
        assert form == {'grant_type': 'authorization_code', 'client_id': CLIENT, 'code': 'abc',
                        'redirect_uri': REDIRECT, 'code_verifier': p.verifier}

    def test_refuses_an_id_token_for_another_sign_in(self):
        p = _pending()
        post, _ = _token_post(p, claims={'nonce': 'other'})
        with pytest.raises(sign_in.SignInError, match='didn’t match'):
            sign_in.finish(p, _callback(p, code='abc'), post)

    def test_refuses_an_id_token_for_another_client(self):
        p = _pending()
        post, _ = _token_post(p, claims={'aud': 'tpc_other'})
        with pytest.raises(sign_in.SignInError, match='didn’t match'):
            sign_in.finish(p, _callback(p, code='abc'), post)

    def test_no_key_is_a_failed_sign_in(self):
        p = _pending()
        post, _ = _token_post(p, toolpath_api_key=None)
        with pytest.raises(sign_in.SignInError, match='API key'):
            sign_in.finish(p, _callback(p, code='abc'), post)

    def test_token_endpoint_error_shows_its_description(self):
        p = _pending()
        post, _ = _token_post(p, status=400, error='invalid_grant', error_description='Code expired')
        with pytest.raises(sign_in.SignInError, match='Code expired'):
            sign_in.finish(p, _callback(p, code='abc'), post)

    def test_org_falls_back_to_the_token_response(self):
        p = _pending()
        post, _ = _token_post(p, claims={'org_id': None})
        _, account = sign_in.finish(p, _callback(p, code='abc'), post)
        assert account.org_id == 'org-1'


class TestLoopback:
    def test_whole_sign_in_through_the_listener(self):
        loopback = sign_in.Loopback()
        opened: list = []
        pages: list = []
        browsers: list = []

        def browser(url: str) -> None:
            # Portal, as the browser would reach it, sends the browser back with a code.
            opened.append(url)
            q = dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(url).query))
            back = q['redirect_uri'] + '?' + urllib.parse.urlencode(
                {'code': 'abc', 'state': q['state'], 'iss': PORTAL})

            def go() -> None:
                with urllib.request.urlopen(back, timeout=5) as r:
                    pages.append(r.read().decode())
            browsers.append(threading.Thread(target=go, daemon=True))
            browsers[0].start()

        def post(url: str, form: dict):
            q = dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(opened[0]).query))
            return 200, {'id_token': _jwt({'iss': PORTAL, 'aud': CLIENT, 'nonce': q['nonce'], 'org_id': 'org-1'}),
                         'toolpath_api_key': 'tp_person'}

        redirect = loopback.redirect_uri
        key, account = sign_in.sign_in(PORTAL, CLIENT, browser, loopback, post, timeout_s=5)
        browsers[0].join(5)
        assert key == 'tp_person'
        assert account.org_id == 'org-1'
        assert redirect.startswith('http://127.0.0.1:') and redirect.endswith('/oauth/callback')
        assert 'You’re signed in to Toolpath' in pages[0]

    def test_cancel_ends_the_wait_as_cancelled(self):
        loopback = sign_in.Loopback()
        threading.Timer(0.2, loopback.cancel).start()
        with pytest.raises(sign_in.SignInError) as e:
            sign_in.sign_in(PORTAL, CLIENT, lambda url: None, loopback, timeout_s=5)
        assert e.value.cancelled is True

    def test_gives_up_when_the_browser_never_comes_back(self):
        loopback = sign_in.Loopback()
        with pytest.raises(sign_in.SignInError, match='in time') as e:
            sign_in.sign_in(PORTAL, CLIENT, lambda url: None, loopback, timeout_s=0.3)
        assert e.value.cancelled is False

    def test_other_paths_are_not_the_callback(self):
        loopback = sign_in.Loopback()
        base = loopback.redirect_uri.rsplit('/oauth/', 1)[0]
        status: list = []

        def probe() -> None:
            try:
                urllib.request.urlopen(base + '/favicon.ico', timeout=5)
            except urllib.error.HTTPError as e:
                status.append(e.code)
            loopback.cancel()
        threading.Thread(target=probe, daemon=True).start()
        with pytest.raises(sign_in.SignInError):
            loopback.wait(lambda query: ('tp_x', None), 5)
        loopback.close()
        assert status == [404]


def _browser_back(params: dict, pages: list, threads: list):
    """A browser that Portal sends back to the listener with `params` (plus this sign-in's state
    and issuer); the page it is shown lands in `pages`."""
    def browser(url: str) -> None:
        q = dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(url).query))
        back = q['redirect_uri'] + '?' + urllib.parse.urlencode({'state': q['state'], 'iss': PORTAL, **params})

        def go() -> None:
            with urllib.request.urlopen(back, timeout=5) as r:
                pages.append(r.read().decode())
        threads.append(threading.Thread(target=go, daemon=True))
        threads[0].start()
    return browser


class TestCallbackPage:
    def test_a_refused_exchange_shows_why_in_the_browser_and_fails_the_sign_in(self):
        pages: list = []
        threads: list = []

        def post(url, form):
            return 400, {'error': 'invalid_grant', 'error_description': 'Code expired'}
        with pytest.raises(sign_in.SignInError, match='Code expired'):
            sign_in.sign_in(PORTAL, CLIENT, _browser_back({'code': 'abc'}, pages, threads),
                            sign_in.Loopback(), post, timeout_s=5)
        threads[0].join(5)
        assert 'Sign-in didn’t finish' in pages[0]
        assert 'Code expired' in pages[0]

    def test_cancelled_in_the_browser_says_so_there(self):
        pages: list = []
        threads: list = []
        back = {'error': 'access_denied', 'error_description': 'Sign-in was cancelled'}
        with pytest.raises(sign_in.SignInError) as e:
            sign_in.sign_in(PORTAL, CLIENT, _browser_back(back, pages, threads), sign_in.Loopback(),
                            timeout_s=5)
        threads[0].join(5)
        assert e.value.cancelled is True
        assert 'Sign-in cancelled' in pages[0]


class TestPage:
    def test_names_the_team_and_who_signed_in(self):
        page = sign_in_page.render(account=sign_in.Account('a@example.com', 'Ada', 'org-1', 'Acme'))
        assert '<strong>Acme</strong>' in page
        assert 'Ada · a@example.com' in page

    def test_escapes_what_portal_and_the_person_named(self):
        page = sign_in_page.render(account=sign_in.Account(None, '<b>Ada</b>', 'org-1', 'A&B <Shop>'))
        assert '<b>Ada</b>' not in page and '&lt;b&gt;Ada&lt;/b&gt;' in page
        assert 'A&amp;B &lt;Shop&gt;' in page
        assert '<script' not in sign_in_page.render(error='<script>alert(1)</script>')

    def test_fetches_nothing(self):
        page = sign_in_page.render(error='x')
        assert 'http' not in page.replace('http://www.w3.org', '')

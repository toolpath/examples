"""A key the Engine refuses (401) signs the person out: forgotten, the palette told, the job's error
saying so (entry.py's `_engine_job`; settings.forget_key; sign_in.unauthorized)."""

from __future__ import annotations

import sys

import pytest

from toolpathplanner_tests.mock_adsk import setup_adsk_modules

# Only where no other test module has: installing them again would swap the mocks other modules'
# code reaches lazily, under those modules' tests. This module only needs `entry` importable.
if 'adsk.core' not in sys.modules:
    setup_adsk_modules()

from toolpathplanner_commands.commandPalette import entry  # noqa: E402
from toolpathplanner_lib import settings, sign_in  # noqa: E402
from toolpathplanner_lib.engine.api import ApiError  # noqa: E402
from toolpathplanner_lib.sign_in import Account  # noqa: E402

ACME = Account('a@example.com', 'Ada', 'org-1', 'Acme')


class _Client:
    def __init__(self, api_key: str) -> None:
        self.api_key = api_key


def _refused(progress):
    raise ApiError('POST /parts: 401 Unauthorized', 401)


PROD = settings.engine({})
STAGING = settings.engine({'api_url': 'https://api.staging.toolpath.com'})


@pytest.fixture
def addin(tmp_path, monkeypatch):
    """entry.py with its settings in `tmp_path` and its pushes to the palette recorded."""
    path = str(tmp_path / 'planner.json')
    monkeypatch.setattr(settings, 'default_path', lambda: path)
    monkeypatch.setattr(settings, 'legacy_path', lambda: str(tmp_path / 'none.json'))
    monkeypatch.setattr(settings, 'load_config', lambda: {})
    monkeypatch.setattr(entry, '_forgotten_keys', set())
    monkeypatch.setattr(entry, '_log', lambda msg: None)
    pushed: list = []
    monkeypatch.setattr(entry, '_push_from_any_thread', lambda action, data: pushed.append((action, data)))
    s = settings.signed_in(settings.Settings(), PROD, 'tp_old', ACME)
    settings.save(settings.signed_in(s, STAGING, 'tp_stage', ACME))
    return pushed


class TestEngineJob:
    def test_a_401_forgets_the_key_and_tells_the_palette(self, addin):
        with pytest.raises(sign_in.SignedOut):
            entry._engine_job(_Client('tp_old'), _refused)(lambda *a: None)
        s = settings.load()
        assert s.sign_in_for(PROD) is None
        assert s.sign_in_for(STAGING).api_key == 'tp_stage'
        [(action, data)] = addin
        assert action == 'signed_out'
        assert data['settings']['hasKey'] is False
        assert data['message'] == sign_in.SIGNED_OUT

    def test_a_401_raised_while_handling_another_error_still_signs_out(self, addin):
        def wrapped(progress):
            try:
                _refused(progress)
            except ApiError as e:
                raise RuntimeError('Toolpath gave no mesh for this part') from e
        with pytest.raises(sign_in.SignedOut):
            entry._engine_job(_Client('tp_old'), wrapped)(lambda *a: None)
        assert settings.load().sign_in_for(PROD) is None

    def test_two_jobs_refused_tell_the_palette_once_and_both_say_signed_out(self, addin):
        for _ in range(2):
            with pytest.raises(sign_in.SignedOut):
                entry._engine_job(_Client('tp_old'), _refused)(lambda *a: None)
        assert len(addin) == 1

    def test_a_key_a_new_sign_in_replaced_keeps_the_new_one(self, addin):
        settings.save(settings.signed_in(settings.load(), PROD, 'tp_new', ACME))
        with pytest.raises(ApiError):
            entry._engine_job(_Client('tp_old'), _refused)(lambda *a: None)
        assert settings.load().sign_in_for(PROD).api_key == 'tp_new'
        assert addin == []

    def test_other_refusals_leave_the_key(self, addin):
        def forbidden(progress):
            raise ApiError('POST /plans: 403 Forbidden', 403)
        with pytest.raises(ApiError):
            entry._engine_job(_Client('tp_old'), forbidden)(lambda *a: None)
        assert settings.load().sign_in_for(PROD).api_key == 'tp_old'
        assert addin == []

    def test_a_job_that_succeeds_answers_as_before(self, addin):
        assert entry._engine_job(_Client('tp_old'), lambda progress: {'ok': 1})(lambda *a: None) == {'ok': 1}


class TestForgetKey:
    def test_forgets_only_that_key(self):
        s = settings.signed_in(settings.signed_in(settings.Settings(), PROD, 'a', ACME), STAGING, 'b', ACME)
        out, kept = settings.forget_key(s, 'a')
        assert kept is True
        assert out.sign_in_for(PROD) is None and out.sign_in_for(STAGING).api_key == 'b'

    def test_a_key_no_longer_kept_forgets_nothing(self):
        s = settings.signed_in(settings.Settings(), PROD, 'new', ACME)
        assert settings.forget_key(s, 'old') == (s, False)


class TestUnauthorized:
    def test_only_401_is_unauthorized(self):
        assert sign_in.unauthorized(ApiError('x', 401)) is True
        assert sign_in.unauthorized(ApiError('x', 403)) is False
        assert sign_in.unauthorized(ApiError('x')) is False
        assert sign_in.unauthorized(ValueError('x')) is False

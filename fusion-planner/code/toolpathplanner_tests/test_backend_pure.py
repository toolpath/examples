"""Settings, part cache and the localhost file server: the pure-Python backend pieces."""

from __future__ import annotations

import json
import os
import stat
import urllib.error
import urllib.request

import pytest

from toolpathplanner_lib import file_server, part_cache, settings
from toolpathplanner_lib.sign_in import Account

ACME = Account('a@example.com', 'Ada', 'org-1', 'Acme')


# ── settings ───────────────────────────────────────────────────────

PROD = settings.engine({})
STAGING = settings.engine({'api_url': 'https://api.staging.toolpath.com', 'oauth_client_id': 'tpc_stage'})


class TestEngine:
    def test_defaults_to_production_and_its_client(self):
        assert PROD == settings.Engine('https://api.toolpath.com', 'https://portal.toolpath.com',
                                       'tpc_48b485d3d27bb920')
        assert PROD.name == 'production'

    def test_config_points_it_elsewhere_with_portal_beside_the_api(self):
        assert STAGING == settings.Engine('https://api.staging.toolpath.com',
                                          'https://portal.staging.toolpath.com', 'tpc_stage')
        assert STAGING.name == 'staging'

    def test_portal_url_named_outright_and_trailing_slashes_dropped(self):
        e = settings.engine({'api_url': 'http://localhost:4000/', 'portal_url': 'http://localhost:3000/'})
        assert (e.api_url, e.portal_url) == ('http://localhost:4000', 'http://localhost:3000')
        assert e.name == 'localhost_4000'

    def test_an_api_url_portal_cant_be_found_from_says_so(self):
        with pytest.raises(ValueError, match='portal_url'):
            settings.engine({'api_url': 'http://localhost:4000'})

    def test_empty_client_id_cannot_sign_in(self):
        e = settings.engine({'oauth_client_id': ''})
        assert settings.Settings().public_view(e)['canSignIn'] is False

    def test_reads_config_json(self, monkeypatch):
        monkeypatch.setattr(settings, 'load_config', lambda: {'oauth_client_id': 'tpc_x'})
        assert settings.engine().client_id == 'tpc_x'


class TestSettings:
    def test_no_file_is_signed_out(self, tmp_path):
        s = settings.load(str(tmp_path / 'missing.json'))
        assert s.sign_in_for(PROD) is None
        assert s.public_view(PROD) == {'engineUrl': 'https://api.toolpath.com', 'hasKey': False,
                                       'account': None, 'canSignIn': True}

    def test_round_trip_keeps_a_sign_in_per_engine(self, tmp_path):
        path = str(tmp_path / 'sub' / 's.json')
        s = settings.signed_in(settings.Settings(), PROD, 'tp_prod', ACME)
        s = settings.signed_in(s, STAGING, 'tp_stage', Account(None, None, 'org-2', None))
        settings.save(s, path)
        back = settings.load(path)
        assert back.sign_in_for(PROD) == settings.SignIn('tp_prod', ACME)
        assert back.sign_in_for(STAGING) == settings.SignIn('tp_stage', Account(None, None, 'org-2', None))

    def test_signing_in_again_replaces_the_key(self):
        s = settings.signed_in(settings.Settings(), PROD, 'tp_old', ACME)
        s = settings.signed_in(s, PROD, 'tp_new', ACME)
        assert s.sign_in_for(PROD).api_key == 'tp_new'

    def test_sign_out_forgets_only_that_engine(self):
        s = settings.signed_in(settings.signed_in(settings.Settings(), PROD, 'a', ACME), STAGING, 'b', ACME)
        out = settings.signed_out(s, PROD)
        assert out.sign_in_for(PROD) is None
        assert out.sign_in_for(STAGING).api_key == 'b'

    def test_sign_ins_from_before_config_named_the_engine_still_load(self, tmp_path):
        p = tmp_path / 's.json'
        p.write_text(json.dumps({
            'environment': 'staging',
            'apiKeys': {'staging': 'tp_stage', 'production': 'tp_prod', 'moon': 'x'},
            'accounts': {'production': ACME.to_json()},
        }))
        s = settings.load(str(p))
        assert s.sign_in_for(PROD) == settings.SignIn('tp_prod', ACME)
        assert s.sign_in_for(STAGING) == settings.SignIn('tp_stage', None)
        assert len(s.sign_ins) == 2

    def test_reads_the_pre_rename_file_until_saved_under_the_new_name(self, tmp_path):
        old, new = str(tmp_path / 'old.json'), str(tmp_path / 'new.json')
        settings.save(settings.signed_in(settings.Settings(), PROD, 'tp_old', ACME), old)
        assert settings.load(new, legacy=old).sign_in_for(PROD).api_key == 'tp_old'
        settings.save(settings.signed_in(settings.Settings(), PROD, 'tp_new', ACME), new)
        assert settings.load(new, legacy=old).sign_in_for(PROD).api_key == 'tp_new'

    def test_default_paths_are_renamed(self):
        assert os.path.basename(settings.default_path()) == 'planner.json'
        assert os.path.basename(settings.legacy_path()) == 'shindig-scheduler.json'

    def test_file_is_owner_only(self, tmp_path):
        path = str(tmp_path / 's.json')
        settings.save(settings.signed_in(settings.Settings(), PROD, 'tp_x', ACME), path)
        assert stat.S_IMODE(os.stat(path).st_mode) == 0o600

    def test_public_view_never_contains_the_key(self):
        s = settings.signed_in(settings.Settings(), PROD, 'tp_secret_value', ACME)
        view = s.public_view(PROD)
        assert 'tp_secret_value' not in repr(view)
        assert view['hasKey'] is True
        assert view['account'] == {'email': 'a@example.com', 'name': 'Ada', 'orgId': 'org-1', 'orgName': 'Acme'}

    def test_another_engines_sign_in_is_not_this_ones(self):
        s = settings.signed_in(settings.Settings(), STAGING, 'tp_stage', ACME)
        assert s.public_view(PROD)['hasKey'] is False


# ── part cache ─────────────────────────────────────────────────────

class TestPartCache:
    def test_key_changes_with_geometry_environment_and_document(self):
        fp = {'faces': 12, 'volume': 3.5}
        a = part_cache.part_key(fp, 'staging')
        assert a == part_cache.part_key(dict(fp), 'staging')
        assert a != part_cache.part_key(fp, 'production')
        assert a != part_cache.part_key({'faces': 12, 'volume': 3.6}, 'staging')
        assert len(a) == 16
        assert a != part_cache.part_key(fp, 'staging', 'another-document')

    def test_json_round_trip_in_nested_folder(self, tmp_path):
        c = part_cache.PartCache(str(tmp_path), 'abc123')
        c.write_json({'id': 'p1'}, 'plans', 'p1', 'plan.json')
        assert c.read_json('plans', 'p1', 'plan.json') == {'id': 'p1'}
        assert c.read_json('nothing.json') is None
        assert c.url_path('plans', 'p1', 'plan.json') == 'abc123/plans/p1/plan.json'

    @pytest.mark.parametrize('name', ['..', '../x', 'a/b', '', 'a b'])
    def test_refuses_unsafe_names(self, tmp_path, name):
        c = part_cache.PartCache(str(tmp_path), 'k')
        with pytest.raises(ValueError):
            c.path(name)

    def test_refuses_unsafe_key(self, tmp_path):
        with pytest.raises(ValueError):
            part_cache.PartCache(str(tmp_path), '../etc')


# ── file server ────────────────────────────────────────────────────

class TestResolve:
    def setup_method(self):
        self.token = 'tok'

    def test_serves_a_file_under_the_root(self, tmp_path):
        (tmp_path / 'k').mkdir()
        (tmp_path / 'k' / 'report.json').write_text('{}')
        got = file_server.resolve(str(tmp_path), 'tok', '/tok/k/report.json?x=1')
        assert got == os.path.realpath(tmp_path / 'k' / 'report.json')

    @pytest.mark.parametrize('path', [
        '/wrong/k/report.json',          # bad token
        '/tok',                          # nothing after the token
        '/tok/k',                        # a directory
        '/tok/k/../../secret.txt',       # traversal
        '/tok/k/%2e%2e/%2e%2e/secret.txt',
        '/tok/.hidden',
    ])
    def test_refuses(self, tmp_path, path):
        (tmp_path / 'k').mkdir()
        (tmp_path / 'k' / 'report.json').write_text('{}')
        (tmp_path / '.hidden').write_text('x')
        (tmp_path.parent / 'secret.txt').write_text('s')
        assert file_server.resolve(str(tmp_path), 'tok', path) is None


class TestFileServer:
    def test_serves_with_cors_and_refuses_without_token(self, tmp_path):
        (tmp_path / 'k').mkdir()
        (tmp_path / 'k' / 'mesh.glb').write_bytes(b'glTF\x02\x00')
        srv = file_server.FileServer(str(tmp_path))
        srv.start()
        try:
            with urllib.request.urlopen(srv.url('k/mesh.glb'), timeout=5) as r:
                assert r.read() == b'glTF\x02\x00'
                assert r.headers['Access-Control-Allow-Origin'] == '*'
                assert r.headers['Content-Type'] == 'model/gltf-binary'
            bad = srv.base_url.rsplit('/', 1)[0] + '/nottoken/k/mesh.glb'
            with pytest.raises(urllib.error.HTTPError) as e:
                urllib.request.urlopen(bad, timeout=5)
            assert e.value.code == 404
        finally:
            srv.stop()

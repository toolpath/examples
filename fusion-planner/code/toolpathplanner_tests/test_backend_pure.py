"""Settings, part cache and the localhost file server: the pure-Python backend pieces."""

from __future__ import annotations

import os
import stat
import urllib.error
import urllib.request

import pytest

from toolpathplanner_lib import file_server, part_cache, settings


# ── settings ───────────────────────────────────────────────────────

class TestSettings:
    def test_defaults_to_staging_with_no_key(self, tmp_path):
        s = settings.load(str(tmp_path / 'missing.json'))
        assert s.environment == 'staging'
        assert s.engine_url == 'https://api.staging.toolpath.com'
        assert s.api_key is None

    def test_round_trip_keeps_a_key_per_environment(self, tmp_path):
        path = str(tmp_path / 'sub' / 's.json')
        s = settings.apply_update(settings.Settings(), {'environment': 'staging', 'apiKey': 'tp_stage'})
        s = settings.apply_update(s, {'environment': 'production', 'apiKey': 'tp_prod'})
        settings.save(s, path)
        back = settings.load(path)
        assert back.environment == 'production'
        assert back.api_key == 'tp_prod'
        assert back.api_keys == {'staging': 'tp_stage', 'production': 'tp_prod'}

    def test_reads_the_pre_rename_file_until_saved_under_the_new_name(self, tmp_path):
        old, new = str(tmp_path / 'old.json'), str(tmp_path / 'new.json')
        settings.save(settings.Settings(api_keys={'staging': 'tp_old'}), old)
        assert settings.load(new, legacy=old).api_key == 'tp_old'
        settings.save(settings.Settings(api_keys={'staging': 'tp_new'}), new)
        assert settings.load(new, legacy=old).api_key == 'tp_new'

    def test_default_paths_are_renamed(self):
        assert os.path.basename(settings.default_path()) == 'planner.json'
        assert os.path.basename(settings.legacy_path()) == 'shindig-scheduler.json'

    def test_file_is_owner_only(self, tmp_path):
        path = str(tmp_path / 's.json')
        settings.save(settings.Settings(api_keys={'staging': 'tp_x'}), path)
        assert stat.S_IMODE(os.stat(path).st_mode) == 0o600

    def test_public_view_never_contains_the_key(self):
        s = settings.Settings(api_keys={'staging': 'tp_secret_value'})
        view = s.public_view()
        assert 'tp_secret_value' not in repr(view)
        assert view['hasKey'] == {'staging': True, 'production': False}

    def test_blank_key_keeps_the_stored_one(self):
        s = settings.Settings(api_keys={'staging': 'tp_keep'})
        assert settings.apply_update(s, {'apiKey': '   '}).api_key == 'tp_keep'

    def test_clear_key_removes_only_that_environment(self):
        s = settings.Settings(api_keys={'staging': 'a', 'production': 'b'})
        out = settings.apply_update(s, {'environment': 'staging', 'clearKey': True})
        assert out.api_keys == {'production': 'b'}

    def test_unknown_environment_is_refused(self):
        with pytest.raises(ValueError):
            settings.apply_update(settings.Settings(), {'environment': 'dev'})

    def test_unknown_environment_in_file_falls_back_to_staging(self, tmp_path):
        p = tmp_path / 's.json'
        p.write_text('{"environment": "moon", "apiKeys": {"moon": "x", "staging": "y"}}')
        s = settings.load(str(p))
        assert s.environment == 'staging'
        assert s.api_keys == {'staging': 'y'}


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

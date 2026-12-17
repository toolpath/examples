"""Which page the palette loads (palette_page.py): the built app, else, on a fresh clone with no
app/dist/, the page saying how to build it, with the folder to build in."""

from __future__ import annotations

import os
import urllib.parse

from toolpathplanner_lib import palette_page

ADDIN_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))


def _addin(tmp_path, built: bool, workspace: bool = True):
    repo = tmp_path / 'toolpath examples'
    addin = repo / 'fusion-planner'
    addin.mkdir(parents=True)
    if workspace:
        (repo / 'pnpm-workspace.yaml').write_text('packages: []\n')
    if built:
        (addin / 'app' / 'dist').mkdir(parents=True)
        (addin / 'app' / 'dist' / 'index.html').write_text('<!doctype html>')
    return str(repo), str(addin)


def _query(url: str) -> dict:
    return dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(url).query))


def test_built_loads_the_app_with_fusions_theme(tmp_path):
    _, addin = _addin(tmp_path, built=True)
    url = palette_page.palette_url(addin, 'dark')
    assert url.split('?')[0].endswith('/fusion-planner/app/dist/index.html')
    assert url.startswith('file:///')
    assert _query(url) == {'theme': 'dark'}
    assert palette_page.showing_not_built(url) is False


def test_not_built_says_how_and_where_to_build(tmp_path):
    repo, addin = _addin(tmp_path, built=False)
    url = palette_page.palette_url(addin, 'light')
    assert palette_page.showing_not_built(url) is True
    assert url.split('?')[0].endswith('/commandPalette/resources/not_built.html')
    # The pnpm workspace above the add-in, space and all, for the page's `cd` line.
    assert _query(url) == {'theme': 'light', 'folder': repo}


def test_without_a_workspace_above_it_builds_in_the_addin(tmp_path):
    _, addin = _addin(tmp_path, built=False, workspace=False)
    assert _query(palette_page.palette_url(addin, 'light'))['folder'] == addin


def test_the_not_built_page_ships_with_the_addin():
    page = os.path.join(ADDIN_ROOT, palette_page.NOT_BUILT)
    text = open(page, encoding='utf-8').read()
    assert 'pnpm install --frozen-lockfile' in text
    assert 'pnpm --filter @toolpath/example-fusion-planner build' in text
    assert "adsk.fusionSendData('close_palette'" in text
    # Follows Fusion's theme changes, pushed as the app gets them (entry.py's theme watch).
    assert 'window.fusionJavaScriptHandler' in text and "action === 'theme'" in text

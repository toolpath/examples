"""scripts/package.py: what goes in the ready-to-install zip."""

import importlib.util
import os
import subprocess
import zipfile

import pytest

_REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
_spec = importlib.util.spec_from_file_location(
    'planner_package_script', os.path.join(_REPO, 'scripts', 'package.py'))
package = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(package)


def _touch(root, rel, text='x'):
    path = os.path.join(root, *rel.split('/'))
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        f.write(text)


def _built_export(root):
    """An exported, built tree as package.py sees it before zipping."""
    _touch(root, 'ToolpathPlanner.py')
    _touch(root, 'ToolpathPlanner.manifest', '{"version": "1.2.3"}')
    _touch(root, 'config.json', '{}')
    _touch(root, 'README.md')
    _touch(root, 'INSTALL.txt', 'Install: see README.md')
    _touch(root, 'LICENSE')
    _touch(root, 'THIRD_PARTY_NOTICES.txt')
    _touch(root, '.githooks/pre-push')
    _touch(root, 'code/toolpathplanner_lib/settings.py')
    _touch(root, 'code/toolpathplanner_tests/test_x.py')
    _touch(root, 'app/src/main.tsx')
    _touch(root, 'app/package.json')
    _touch(root, 'app/dist/index.html')
    # Left by the build, never shipped:
    _touch(root, 'app/node_modules/react/index.js')
    _touch(root, 'app/tsconfig.tsbuildinfo')
    _touch(root, 'code/toolpathplanner_lib/__pycache__/settings.cpython-314.pyc')
    _touch(root, 'code/.pytest_cache/v/cache/nodeids')
    _touch(root, '.DS_Store')


def test_files_to_package_keeps_source_tests_and_build_but_not_build_leftovers(tmp_path):
    root = str(tmp_path)
    _built_export(root)
    assert package.files_to_package(root) == [
        '.githooks/pre-push',
        'INSTALL.txt',
        'LICENSE',
        'README.md',
        'THIRD_PARTY_NOTICES.txt',
        'ToolpathPlanner.manifest',
        'ToolpathPlanner.py',
        'app/dist/index.html',
        'app/package.json',
        'app/src/main.tsx',
        'code/toolpathplanner_lib/settings.py',
        'code/toolpathplanner_tests/test_x.py',
        'config.json',
    ]


def test_zip_has_one_folder_named_like_the_manifest(tmp_path):
    # PY-4: Fusion needs folder, .py and .manifest to share one name.
    root = str(tmp_path / 'export')
    _built_export(root)
    out = str(tmp_path / 'out' / 'addin.zip')
    count = package.write_zip(out, root)
    with zipfile.ZipFile(out) as z:
        names = z.namelist()
    assert count == len(names) == 13
    assert {n.split('/')[0] for n in names} == {'ToolpathPlanner'}
    assert 'ToolpathPlanner/README.md' in names


def test_install_notes_are_the_committed_ones_once(tmp_path):
    # The zip used to add a second, built-in INSTALL.txt that had gone out of date.
    root = str(tmp_path / 'export')
    _built_export(root)
    out = str(tmp_path / 'out' / 'addin.zip')
    package.write_zip(out, root)
    with zipfile.ZipFile(out) as z:
        assert z.namelist().count('ToolpathPlanner/INSTALL.txt') == 1
        assert z.read('ToolpathPlanner/INSTALL.txt').decode() == 'Install: see README.md'


def test_version_comes_from_the_manifest(tmp_path):
    root = str(tmp_path)
    _built_export(root)
    assert package.addin_version(root) == '1.2.3'


@pytest.mark.parametrize('missing', ['app/dist/index.html', 'README.md', 'INSTALL.txt', 'LICENSE',
                                     'THIRD_PARTY_NOTICES.txt'])
def test_check_ready_refuses_without_the_palette_readme_install_notes_or_licences(tmp_path,
                                                                                  missing):
    root = str(tmp_path)
    _built_export(root)
    os.remove(os.path.join(root, *missing.split('/')))
    with pytest.raises(SystemExit) as e:
        package.check_ready(root)
    assert str(e.value) == f'Cannot package, missing: {missing}'


def test_in_a_larger_repo_finds_its_folder_and_minds_only_its_own_changes(tmp_path):
    # The add-in lives in a subfolder of the examples repo: changes elsewhere aren't its own.
    repo = tmp_path / 'repo'
    (repo / 'addin').mkdir(parents=True)
    git = ['git', '-C', str(repo), '-c', 'user.name=t', '-c', 'user.email=t@example.com']
    subprocess.run(git[:3] + ['init', '-q'], check=True)
    _touch(str(repo), 'addin/kept.py', 'committed')
    _touch(str(repo), 'other.py', 'committed')
    subprocess.run(git + ['add', '.'], check=True)
    subprocess.run(git + ['commit', '-q', '-m', 'one'], check=True)
    addin = str(repo / 'addin')
    assert package.addin_prefix(addin) == 'addin/'
    _touch(str(repo), 'other.py', 'edited elsewhere in the repo')
    assert package.has_uncommitted_changes(addin) is False
    _touch(str(repo), 'addin/kept.py', 'edited')
    assert package.has_uncommitted_changes(addin) is True


def test_export_is_the_committed_tree_without_git_or_local_files(tmp_path):
    # Uncommitted and ignored files (node_modules, .venv, .git) must never reach the zip.
    repo = tmp_path / 'repo'
    repo.mkdir()
    git = ['git', '-C', str(repo), '-c', 'user.name=t', '-c', 'user.email=t@example.com']
    subprocess.run(git[:3] + ['init', '-q'], check=True)
    _touch(str(repo), '.gitignore', 'node_modules/\n')
    _touch(str(repo), 'kept.py', 'committed')
    subprocess.run(git + ['add', '.'], check=True)
    subprocess.run(git + ['commit', '-q', '-m', 'one'], check=True)
    _touch(str(repo), 'kept.py', 'edited after the commit')
    _touch(str(repo), 'untracked.py')
    _touch(str(repo), 'node_modules/x.js')
    dest = tmp_path / 'export'
    dest.mkdir()
    commit = package.export_head(str(dest), str(repo))
    assert sorted(os.listdir(dest)) == ['.gitignore', 'kept.py']
    assert (dest / 'kept.py').read_text() == 'committed'
    assert len(commit) >= 7
    assert package.has_uncommitted_changes(str(repo)) is True


def test_export_from_the_addin_folder_is_the_whole_repo(tmp_path):
    # main() exports from the add-in's folder, then builds it where it sits in the repo, so pnpm
    # finds the workspace and its lockfile at the top. git archive run in a subfolder writes only
    # that subfolder, which left the add-in one folder up from where main() looked for it.
    repo = tmp_path / 'repo'
    (repo / 'addin').mkdir(parents=True)
    git = ['git', '-C', str(repo), '-c', 'user.name=t', '-c', 'user.email=t@example.com']
    subprocess.run(git[:3] + ['init', '-q'], check=True)
    _touch(str(repo), 'addin/app/package.json', 'committed')
    _touch(str(repo), 'pnpm-lock.yaml', 'committed')
    subprocess.run(git + ['add', '.'], check=True)
    subprocess.run(git + ['commit', '-q', '-m', 'one'], check=True)
    addin = str(repo / 'addin')
    dest = tmp_path / 'export'
    dest.mkdir()
    package.export_head(str(dest), addin)
    root = dest / package.addin_prefix(addin)
    assert (root / 'app' / 'package.json').read_text() == 'committed'
    assert (dest / 'pnpm-lock.yaml').read_text() == 'committed'


def _pnpm_package(root, name, versions, license_id, files=None, **about):
    """One entry of `pnpm licenses list --json`, installed under root with its licence files."""
    paths = []
    for version in versions:
        path = os.path.join(root, 'node_modules', '.pnpm', f'{name}@{version}')
        os.makedirs(path)
        for file_name, text in (files or {}).items():
            _touch(path, file_name, text)
        _touch(path, 'package.json', '{}')
        paths.append(path)
    return {'name': name, 'versions': versions, 'paths': paths, 'license': license_id, **about}


def test_notices_carry_each_package_s_licence_text_once_and_no_install_paths(tmp_path):
    # The bundled packages' licences ask that their notices ship with the zip; the install paths
    # pnpm reports name the machine that built it, so they must not.
    root = str(tmp_path)
    three = _pnpm_package(root, 'three', ['0.185.1'], 'MIT', {'LICENSE': 'Copyright three.js'},
                          homepage='https://threejs.org/')
    viewer = _pnpm_package(root, '@toolpath/viewer', ['3.2.0', '3.18.0'], 'MIT',
                           {'LICENSE.md': 'Copyright Toolpath'}, author='Toolpath')
    draco = _pnpm_package(root, 'draco3d', ['1.5.7'], 'Apache-2.0',
                          {'README.md': 'not a licence', 'LICENSES/third.txt': 'in a folder'})
    notices = package.third_party_notices({'MIT': [three, viewer], 'Apache-2.0': [draco]})
    assert notices.index('@toolpath/viewer 3.2.0, 3.18.0') < notices.index('draco3d 1.5.7') \
        < notices.index('three 0.185.1')
    assert 'MIT · https://threejs.org/\n\nCopyright three.js' in notices
    assert notices.count('Copyright Toolpath') == 1
    assert 'MIT · Toolpath\n\nCopyright Toolpath' in notices
    assert 'draco3d 1.5.7\nApache-2.0\n' in notices
    assert 'not a licence' not in notices
    assert 'in a folder' not in notices
    assert root not in notices

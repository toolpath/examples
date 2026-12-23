"""Build a ready-to-install zip of the add-in, with its full source.

    python3 scripts/package.py

Exports the last commit (HEAD) of the examples repo into a temporary folder, runs pnpm install
--frozen-lockfile (the workspace's lockfile) + build there, and writes
release/ToolpathPlanner-<version>.zip. Uncommitted changes are never in it.

The zip holds one folder, ToolpathPlanner/: this add-in's folder as committed (source, tests,
README.md, INSTALL.txt) plus the built palette in app/dist, the repo's LICENSE and
THIRD_PARTY_NOTICES.txt (the licences of the packages the palette is built from). It installs
without Node (Fusion → Scripts and Add-Ins → Add-Ins → + → that folder) and anyone can work on
it from there.

CI runs this on main and publishes the zip as a GitHub release (.github/workflows/ci.yml).
"""

from __future__ import annotations

import io
import json
import os
import shutil
import subprocess
import sys
import tarfile
import tempfile
import zipfile

ADDIN_NAME = 'ToolpathPlanner'
REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))

NOTICES = 'THIRD_PARTY_NOTICES.txt'

# Files the zip must carry: what Fusion loads, the built palette, the README and the install
# notes (the committed INSTALL.txt, so they change with the add-in), and the licences: the
# palette bundles open-source packages whose licences ask that their notices ship with it.
REQUIRED = (f'{ADDIN_NAME}.py', f'{ADDIN_NAME}.manifest', 'config.json',
            'app/dist/index.html', 'README.md', 'INSTALL.txt', 'LICENSE', NOTICES)

# A package's own licence files, by the start of their names (LICENSE.md, LICENCE-MIT, NOTICE).
_LICENSE_FILE_PREFIXES = ('LICENSE', 'LICENCE', 'COPYING', 'NOTICE')

# Made by the build in the export, never shipped.
_SKIP_DIRS = {'node_modules', '__pycache__', '.pytest_cache'}
_SKIP_FILES = {'.DS_Store'}
_SKIP_SUFFIXES = ('.pyc', '.pyo', '.tsbuildinfo')


def addin_version(root: str) -> str:
    with open(os.path.join(root, f'{ADDIN_NAME}.manifest'), encoding='utf-8') as f:
        return json.load(f)['version']


def addin_prefix(repo: str = REPO_ROOT) -> str:
    """Where the add-in sits in its git repo, e.g. 'fusion-planner/'; '' at the repo's root."""
    return subprocess.run(['git', '-C', repo, 'rev-parse', '--show-prefix'],
                          check=True, capture_output=True, text=True).stdout.strip()


def export_head(dest: str, repo: str = REPO_ROOT) -> str:
    """Write the whole repo's committed tree (HEAD) into dest, also when repo is a folder inside
    it. Returns HEAD's short hash."""
    # Run in a subfolder, git archive writes that subfolder alone: run it at the repo's top.
    top = subprocess.run(['git', '-C', repo, 'rev-parse', '--show-toplevel'],
                         check=True, capture_output=True, text=True).stdout.strip()
    tar = subprocess.run(['git', '-C', top, 'archive', '--format=tar', 'HEAD'],
                         check=True, capture_output=True).stdout
    with tarfile.open(fileobj=io.BytesIO(tar)) as t:
        t.extractall(dest, filter='data')
    return subprocess.run(['git', '-C', repo, 'rev-parse', '--short', 'HEAD'],
                          check=True, capture_output=True, text=True).stdout.strip()


def has_uncommitted_changes(repo: str = REPO_ROOT) -> bool:
    # This add-in's folder only: the rest of the repo is not in the zip.
    out = subprocess.run(['git', '-C', repo, 'status', '--porcelain', '--', '.'],
                         check=True, capture_output=True, text=True).stdout
    return bool(out.strip())


def _pnpm() -> str:
    pnpm = shutil.which('pnpm')
    if not pnpm:
        raise SystemExit("pnpm not found: install it (see the repo's .tool-versions)")
    return pnpm


def build_app(root: str) -> None:
    app = os.path.join(root, 'app')
    subprocess.run([_pnpm(), 'install', '--frozen-lockfile'], cwd=app, check=True)
    subprocess.run([_pnpm(), 'run', 'build'], cwd=app, check=True)


def third_party_notices(licenses: dict[str, list[dict]]) -> str:
    """THIRD_PARTY_NOTICES.txt from `pnpm licenses list --prod --json` (licence → packages, each
    with name, versions, license, author, homepage and the paths it is installed at): every
    package the palette is built from, its licence, and the text of its own licence files. The
    install paths are read, never written: they name the machine that built the zip."""
    packages = sorted((p for group in licenses.values() for p in group),
                      key=lambda p: p['name'])
    parts = [('Third-party software in the Toolpath Planner palette (app/dist)\n\n'
              'The palette is built from these packages. Each is listed with its licence and the\n'
              'licence files it ships with.\n')]
    for p in packages:
        about = ' · '.join(s for s in (p['license'], p.get('author'), p.get('homepage')) if s)
        texts: list[str] = []
        for path in p['paths']:
            for name in sorted(os.listdir(path)):
                file = os.path.join(path, name)
                # Files only: some packages keep a LICENSES/ folder.
                if name.upper().startswith(_LICENSE_FILE_PREFIXES) and os.path.isfile(file):
                    with open(file, encoding='utf-8', errors='replace') as f:
                        text = f.read().strip()
                    if text and text not in texts:
                        texts.append(text)
        parts.append('\n'.join(['=' * 80, f"{p['name']} {', '.join(p['versions'])}", about,
                                *(f'\n{t}' for t in texts)]) + '\n')
    return '\n'.join(parts)


def add_licenses(root: str, repo_top: str) -> None:
    """Put the repo's LICENSE and the palette's third-party notices in the built add-in."""
    shutil.copyfile(os.path.join(repo_top, 'LICENSE'), os.path.join(root, 'LICENSE'))
    listed = subprocess.run([_pnpm(), 'licenses', 'list', '--prod', '--json'],
                            cwd=os.path.join(root, 'app'), check=True, capture_output=True,
                            text=True).stdout
    with open(os.path.join(root, NOTICES), 'w', encoding='utf-8') as f:
        f.write(third_party_notices(json.loads(listed)))


def files_to_package(root: str) -> list[str]:
    """Root-relative paths (forward slashes) of every file that goes in the zip, sorted."""
    paths = []
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = sorted(d for d in dirnames if d not in _SKIP_DIRS)
        for name in filenames:
            if name in _SKIP_FILES or name.endswith(_SKIP_SUFFIXES):
                continue
            paths.append(os.path.relpath(os.path.join(dirpath, name), root))
    return sorted(p.replace(os.sep, '/') for p in paths)


def check_ready(root: str) -> None:
    missing = [p for p in REQUIRED if not os.path.isfile(os.path.join(root, p))]
    if missing:
        raise SystemExit('Cannot package, missing: ' + ', '.join(missing))


def write_zip(out_path: str, root: str) -> int:
    """Write the zip; every entry sits under ADDIN_NAME/. Returns the file count."""
    files = files_to_package(root)
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with zipfile.ZipFile(out_path, 'w', zipfile.ZIP_DEFLATED) as z:
        for rel in files:
            z.write(os.path.join(root, rel), f'{ADDIN_NAME}/{rel}')
    return len(files)


def main() -> int:
    if has_uncommitted_changes():
        print('Note: uncommitted changes are not in the zip (it is made from HEAD).')
    with tempfile.TemporaryDirectory() as tmp:
        commit = export_head(tmp)
        # Built where it sits in the repo, so pnpm finds the workspace and its lockfile.
        root = os.path.join(tmp, addin_prefix())
        build_app(root)
        add_licenses(root, tmp)
        check_ready(root)
        out = os.path.join(REPO_ROOT, 'release', f'{ADDIN_NAME}-{addin_version(root)}.zip')
        count = write_zip(out, root)
    print(f'{out}  ({count} files, {os.path.getsize(out) / 1e6:.1f} MB, commit {commit})')
    return 0


if __name__ == '__main__':
    sys.exit(main())

"""Build a ready-to-install zip of the add-in, with its full source.

    python3 scripts/package.py

Exports the last commit (HEAD) of the examples repo into a temporary folder, runs pnpm install
--frozen-lockfile (the workspace's lockfile) + build there, and writes
release/ToolpathPlanner-<version>.zip. Uncommitted changes are never in it.

The zip holds one folder, ToolpathPlanner/: this add-in's folder as committed (source, tests,
README.md) plus the built palette in app/dist. It installs without Node (Fusion
→ Scripts and Add-Ins → Add-Ins → + → that folder) and anyone can work on it from there.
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

# Files the zip must carry: what Fusion loads, the built palette, and the README.
REQUIRED = (f'{ADDIN_NAME}.py', f'{ADDIN_NAME}.manifest', 'config.json',
            'app/dist/index.html', 'README.md')

# Made by the build in the export, never shipped.
_SKIP_DIRS = {'node_modules', '__pycache__', '.pytest_cache'}
_SKIP_FILES = {'.DS_Store'}
_SKIP_SUFFIXES = ('.pyc', '.pyo', '.tsbuildinfo')

INSTALL_TEXT = """Toolpath Planner — Autodesk Fusion add-in

What it is and how it works: README.md in this folder.

Install
1. Unzip. Keep the folder named ToolpathPlanner.
   Move it somewhere it can stay, as Fusion runs it from there.
2. In Fusion: Utilities > Scripts and Add-Ins (Shift+S) > Add-Ins tab > the + button.
   Pick the ToolpathPlanner folder.
3. Select it in the list and click Run. It starts by itself every time Fusion opens.

Use
- Open the Manufacture workspace. The Toolpath logo is in Milling > Setup.
- The first time, it asks for your Toolpath API key. Staging is the default.
  The key is saved in your home folder (.toolpath/planner.json), not in the add-in.

Update
- Stop the add-in in Scripts and Add-Ins, replace the folder with the new one, then Run.

Work on it
- The full source is here. See "Check it" in README.md.
"""


def addin_version(root: str) -> str:
    with open(os.path.join(root, f'{ADDIN_NAME}.manifest'), encoding='utf-8') as f:
        return json.load(f)['version']


def addin_prefix(repo: str = REPO_ROOT) -> str:
    """Where the add-in sits in its git repo, e.g. 'fusion-planner/'; '' at the repo's root."""
    return subprocess.run(['git', '-C', repo, 'rev-parse', '--show-prefix'],
                          check=True, capture_output=True, text=True).stdout.strip()


def export_head(dest: str, repo: str = REPO_ROOT) -> str:
    """Write the whole repo's committed tree (HEAD) into dest. Returns HEAD's short hash."""
    tar = subprocess.run(['git', '-C', repo, 'archive', '--format=tar', 'HEAD'],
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


def build_app(root: str) -> None:
    pnpm = shutil.which('pnpm')
    if not pnpm:
        raise SystemExit("pnpm not found: install it (see the repo's .tool-versions)")
    app = os.path.join(root, 'app')
    subprocess.run([pnpm, 'install', '--frozen-lockfile'], cwd=app, check=True)
    subprocess.run([pnpm, 'run', 'build'], cwd=app, check=True)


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
        z.writestr(f'{ADDIN_NAME}/INSTALL.txt', INSTALL_TEXT)
    return len(files) + 1


def main() -> int:
    if has_uncommitted_changes():
        print('Note: uncommitted changes are not in the zip (it is made from HEAD).')
    with tempfile.TemporaryDirectory() as tmp:
        commit = export_head(tmp)
        # Built where it sits in the repo, so pnpm finds the workspace and its lockfile.
        root = os.path.join(tmp, addin_prefix())
        build_app(root)
        check_ready(root)
        out = os.path.join(REPO_ROOT, 'release', f'{ADDIN_NAME}-{addin_version(root)}.zip')
        count = write_zip(out, root)
    print(f'{out}  ({count} files, {os.path.getsize(out) / 1e6:.1f} MB, commit {commit})')
    return 0


if __name__ == '__main__':
    sys.exit(main())

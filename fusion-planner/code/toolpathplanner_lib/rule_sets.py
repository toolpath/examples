"""The user's rule sets, kept on this computer, and rule-set files moved through Fusion's dialogs.

The palette owns what a rule is (`@toolpath/rules`): here the sets are only kept, as the palette
sent them, in one JSON file beside the part caches; and a rule-set file's text is read or written
where the user chose. Missing, the file reads as None: the palette then starts the user on
Toolpath's standard set.
"""

from __future__ import annotations

import json
import os
import tempfile
from typing import Any

FILE_NAME = 'rule-sets.json'
# Larger than any rule-set file a person writes (a set holds at most 200 rules): refused unread.
MAX_FILE_BYTES = 2 * 1024 * 1024


def path_in(folder: str) -> str:
    return os.path.join(folder, FILE_NAME)


def read_sets(folder: str) -> list | None:
    """The sets as last kept, or None where none were kept yet (or the file can't be read)."""
    try:
        with open(path_in(folder), encoding='utf-8') as f:
            kept = json.load(f)
    except (OSError, ValueError):
        return None
    sets = kept.get('sets') if isinstance(kept, dict) else None
    return sets if isinstance(sets, list) else None


def write_sets(folder: str, sets: list) -> None:
    """Keep the sets, whole: written beside the file and moved over it, so a crash leaves the old."""
    if not isinstance(sets, list):
        raise ValueError('Rule sets must be a list.')
    os.makedirs(folder, exist_ok=True)
    fd, temp = tempfile.mkstemp(dir=folder, prefix='.rule-sets-', suffix='.json')
    try:
        with os.fdopen(fd, 'w', encoding='utf-8') as f:
            json.dump({'version': 1, 'sets': sets}, f, indent=1)
        os.replace(temp, path_in(folder))
    except BaseException:
        if os.path.exists(temp):
            os.remove(temp)
        raise


def read_file_text(path: str) -> dict:
    """A rule-set file the user chose: its name and text, for the palette to read."""
    if os.path.getsize(path) > MAX_FILE_BYTES:
        raise ValueError('That file is too large to be a rule set.')
    with open(path, encoding='utf-8') as f:
        return {'name': os.path.basename(path), 'text': f.read()}


def write_file_text(path: str, text: str) -> dict:
    with open(path, 'w', encoding='utf-8') as f:
        f.write(text)
    return {'name': os.path.basename(path)}


def _dialog(title: str) -> Any:
    import adsk.core
    dialog = adsk.core.Application.get().userInterface.createFileDialog()
    dialog.title = title
    dialog.filter = 'Rule sets (*.json);;All files (*.*)'
    dialog.isMultiSelectEnabled = False
    return dialog


def open_rule_file() -> dict | None:
    """Ask for a rule-set file (main thread, from the custom event): its name and text, or None
    where the user cancelled."""
    import adsk.core
    dialog = _dialog('Import rules')
    if dialog.showOpen() != adsk.core.DialogResults.DialogOK:
        return None
    return read_file_text(dialog.filename)


def save_rule_file(file_name: str, text: str) -> dict | None:
    """Ask where to save a rule-set file and write it there (main thread): its name, or None where
    the user cancelled."""
    import adsk.core
    dialog = _dialog('Export rules')
    dialog.initialFilename = file_name
    if dialog.showSave() != adsk.core.DialogResults.DialogOK:
        return None
    return write_file_text(dialog.filename, text)

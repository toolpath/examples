"""The user's rule sets kept on this computer, and rule-set files through Fusion's dialogs: kept sets
read back as written, nothing kept reads as None (the palette then starts on Toolpath's standard
set), and a cancelled dialog is no file rather than a failure."""

from __future__ import annotations

import json
import os
from types import SimpleNamespace
from unittest.mock import Mock

import pytest

from toolpathplanner_tests.mock_adsk import setup_adsk_modules

adsk, core, adsk_fusion = setup_adsk_modules()

from toolpathplanner_lib import rule_sets  # noqa: E402

SETS = [{'id': 'standard', 'name': 'Standard checks', 'rules': [{'id': 'std-1', 'metric': 'ld'}]}]


def test_sets_read_back_as_they_were_kept(tmp_path):
    folder = str(tmp_path / 'rules')
    rule_sets.write_sets(folder, SETS)
    assert rule_sets.read_sets(folder) == SETS


def test_no_sets_kept_reads_as_none(tmp_path):
    assert rule_sets.read_sets(str(tmp_path)) is None


def test_an_unreadable_file_reads_as_none(tmp_path):
    (tmp_path / rule_sets.FILE_NAME).write_text('{not json')
    assert rule_sets.read_sets(str(tmp_path)) is None


def test_every_set_deleted_stays_deleted(tmp_path):
    # An empty list is the user's, not "none kept": the standard set doesn't come back.
    rule_sets.write_sets(str(tmp_path), [])
    assert rule_sets.read_sets(str(tmp_path)) == []


def test_a_failed_write_leaves_the_sets_kept_before(tmp_path, monkeypatch):
    folder = str(tmp_path)
    rule_sets.write_sets(folder, SETS)

    def broken(*_args, **_kwargs):
        raise OSError('disk full')
    monkeypatch.setattr(rule_sets.json, 'dump', broken)
    with pytest.raises(OSError):
        rule_sets.write_sets(folder, [])
    assert rule_sets.read_sets(folder) == SETS
    assert [name for name in os.listdir(folder) if name.startswith('.rule-sets-')] == []


def test_sets_must_be_a_list(tmp_path):
    with pytest.raises(ValueError):
        rule_sets.write_sets(str(tmp_path), {'sets': SETS})


def test_a_file_too_large_to_be_a_rule_set_is_refused_unread(tmp_path, monkeypatch):
    path = tmp_path / 'huge.json'
    path.write_text('{}')
    monkeypatch.setattr(rule_sets, 'MAX_FILE_BYTES', 1)
    with pytest.raises(ValueError):
        rule_sets.read_file_text(str(path))


def dialog(result, filename: str) -> SimpleNamespace:
    d = SimpleNamespace(filename=filename, showOpen=Mock(return_value=result), showSave=Mock(return_value=result))
    core.Application.get.return_value.userInterface.createFileDialog = Mock(return_value=d)
    return d


def test_the_file_chosen_comes_back_with_its_name_and_text(tmp_path):
    path = tmp_path / 'shop.json'
    path.write_text(json.dumps({'kind': 'rules'}))
    dialog(core.DialogResults.DialogOK, str(path))
    assert rule_sets.open_rule_file() == {'name': 'shop.json', 'text': '{"kind": "rules"}'}


def test_a_cancelled_open_is_no_file(tmp_path):
    dialog(core.DialogResults.DialogCancel, str(tmp_path / 'never.json'))
    assert rule_sets.open_rule_file() is None


def test_export_writes_where_the_user_chose(tmp_path):
    path = tmp_path / 'out.json'
    d = dialog(core.DialogResults.DialogOK, str(path))
    assert rule_sets.save_rule_file('Standard checks.json', '{"rules": []}') == {'name': 'out.json'}
    assert path.read_text() == '{"rules": []}'
    assert d.initialFilename == 'Standard checks.json'


def test_a_cancelled_save_writes_nothing(tmp_path):
    path = tmp_path / 'out.json'
    dialog(core.DialogResults.DialogCancel, str(path))
    assert rule_sets.save_rule_file('x.json', 'text') is None
    assert not path.exists()

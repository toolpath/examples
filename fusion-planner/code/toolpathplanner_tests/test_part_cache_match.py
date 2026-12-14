"""An unchanged body opened again finds its cache folder though Fusion measures it a hair
differently each read (the Blade's area came back as ...6941 then ...6938, and a new folder with no
plans or draft was made for it). The same body in another document is another part: Bladev4,
saved as a copy of Bladev2, opened on Bladev2's plans and draft (2026-12-08)."""

from __future__ import annotations

import os
import time

from toolpathplanner_lib.part_cache import PartCache, matching_key, part_key
from toolpathplanner_lib.tp_import.source import change

BLADE = {
    'faces': 225, 'area': 152.8226646636941, 'volume': 44.005310646878115,
    'center': [0.008956254283514124, -1.3018445454363, 0.5], 'box': [0, 0, 0, 10, 4, 1], 'vertices': 'abc',
}
REREAD = {**BLADE, 'area': 152.8226646636938, 'volume': 44.00531064687808, 'center': [0.008956254283514131, -1.3018445454363, 0.5]}
MOVED = {**BLADE, 'center': [4.511208317280911, -2.780715344592662, 0.5], 'box': [4.5, 0, 0, 14.5, 4, 1]}


def same(recorded, current):
    return change(recorded, current) is None


BLADEV2 = 'b65502da-bladev2'
BLADEV4 = '1eff422e-bladev4'


def keep(root, fingerprint, env='staging', analyzed_at=None, document=BLADEV2, legacy=False):
    cache = PartCache(root, part_key(fingerprint, env) if legacy else part_key(fingerprint, env, document))
    cache.ensure()
    cache.write_json(
        {'document': {'id': document, 'name': 'Blade'}, 'body': {'name': 'Body1', 'fingerprint': fingerprint}},
        PartCache.SOURCE,
    )
    cache.write_json({}, PartCache.REPORT)
    if analyzed_at is not None:
        os.utime(cache.path(PartCache.REPORT), (analyzed_at, analyzed_at))
    return cache.key


def test_the_body_read_again_finds_its_folder_though_its_measures_differ_in_the_last_digits(tmp_path):
    kept = keep(str(tmp_path), BLADE)
    assert part_key(REREAD, 'staging', BLADEV2) != kept
    assert matching_key(str(tmp_path), REREAD, 'staging', same, BLADEV2) == kept


def test_where_several_folders_match_the_first_analyzed_holding_the_plans_wins(tmp_path):
    now = time.time()
    first = keep(str(tmp_path), BLADE, analyzed_at=now - 3600)
    keep(str(tmp_path), REREAD, analyzed_at=now)
    assert matching_key(str(tmp_path), REREAD, 'staging', same, BLADEV2) == first


def test_a_moved_body_or_another_environment_or_none_kept_matches_nothing(tmp_path):
    keep(str(tmp_path), BLADE)
    assert matching_key(str(tmp_path), MOVED, 'staging', same, BLADEV2) is None
    assert matching_key(str(tmp_path), BLADE, 'production', same, BLADEV2) is None
    assert matching_key(str(tmp_path / 'none'), BLADE, 'staging', same, BLADEV2) is None


def test_the_same_body_in_another_document_is_a_new_part(tmp_path):
    keep(str(tmp_path), BLADE, document=BLADEV2)
    assert matching_key(str(tmp_path), BLADE, 'staging', same, BLADEV4) is None
    assert part_key(BLADE, 'staging', BLADEV4) != part_key(BLADE, 'staging', BLADEV2)


def test_a_folder_named_before_documents_were_in_the_name_is_found_only_from_its_own_document(tmp_path):
    kept = keep(str(tmp_path), BLADE, document=BLADEV2, legacy=True)
    assert matching_key(str(tmp_path), REREAD, 'staging', same, BLADEV2) == kept
    assert matching_key(str(tmp_path), REREAD, 'staging', same, BLADEV4) is None


def test_plans_go_by_when_they_were_made_not_by_later_writes_into_their_folders(tmp_path):
    cache = PartCache(str(tmp_path), 'k1')
    now = time.time()
    for plan_id, made in (('older', now - 600), ('newer', now - 60)):
        cache.write_json({}, 'plans', plan_id, 'request.json')
        os.utime(cache.path('plans', plan_id, 'request.json'), (made, made))
        cache.write_json({}, 'plans', plan_id, 'plan.json')
    # Toolpaths calculated for the older plan later write into its folder.
    cache.write_json({'toolpaths': True}, 'plans', 'older', 'plan.json')
    os.utime(os.path.join(cache.dir, 'plans', 'older'), (now, now))
    cache.write_json({}, 'plans', 'unread', 'request.json')
    assert cache.plan_ids() == ['older', 'newer']

"""Engine orchestration over a fake client, and the job runner's events."""

from __future__ import annotations

import os
import threading
from typing import Optional

import pytest

from toolpathplanner_lib import engine_jobs, jobs
from toolpathplanner_lib.engine.api import ApiError, JobFailed
from toolpathplanner_lib.part_cache import PartCache


class FakeClient:
    def __init__(self, fail_plan: bool = False, fail_sheets: bool = False) -> None:
        self.calls: list = []
        self.fail_plan = fail_plan
        self.fail_sheets = fail_sheets
        # The tilt the part is read for: set by an analysis that names one, kept by those after.
        self.tilt: Optional[float] = None

    def upload_part(self, path):
        self.calls.append(('upload_part', path.endswith('part.step')))
        return 'part-1'

    def analyze(self, part_id, feature_details=True, idempotency_key=None, directions=None, max_tilt_deg=None):
        self.calls.append(('analyze', part_id, directions))
        if max_tilt_deg is not None:
            self.calls.append(('tilt', max_tilt_deg))
            self.tilt = max_tilt_deg or None
        return {'jobId': 'job-a'}

    def wait_for_job(self, job_id, on_update=lambda j: None):
        self.calls.append(('wait', job_id))
        on_update({'status': 'running', 'progress': 50})
        if self.fail_plan and job_id == 'job-p':
            raise RuntimeError('refused_plan_spec: setup 1: feature 2 reads as no feature')
        return {'id': job_id, 'status': 'succeeded'}

    def part(self, part_id, job_id=None):
        self.calls.append(('part', part_id, job_id))
        return {'partId': part_id, 'preparationId': 'prep-1', 'regions': [], 'maxTiltDeg': self.tilt,
                'features': [{'featureId': f'f{i}', 'featureTag': f'T{i}'} for i in range(60)],
                'meshGlbUrl': 'https://x/mesh.glb', 'meshStlUrl': 'https://x/mesh.stl'}

    def features(self, part_id, ids):
        self.calls.append(('features', part_id, len(ids)))
        if self.fail_sheets:
            raise RuntimeError('429 too many requests')
        return {'datasheets': [{'featureTag': 'T' + i[1:], 'datasheet': {'diameter': 6} if i == 'f0' else None}
                               for i in ids], 'notFound': []}

    def create_plan(self, part_id, request, idempotency_key=None):
        self.calls.append(('create_plan', part_id))
        return {'jobId': 'job-p', 'planId': 'plan-1'}

    def calculate_toolpaths(self, part_id, request, idempotency_key=None):
        self.calls.append(('plan_with_toolpaths', part_id))
        return {'jobId': 'job-p', 'planId': 'plan-1'}

    def plan(self, plan_id):
        return {'planId': plan_id, 'level': 'planned', 'setups': [{'idx': 0}]}

    def calculate_plan_toolpaths(self, plan_id, idempotency_key=None):
        self.calls.append(('toolpaths', plan_id))
        return {'jobId': 'job-t', 'planId': plan_id}

    def toolpaths(self, plan_id):
        return {'planId': plan_id, 'camExports': [{'url': 'https://x/cam.zip', 'setups': [0]}],
                'initialStockUrl': 'https://x/stock',
                'setups': [{'idx': 0, 'actions': [
                    {'idx': 0, 'machiningTime': 12.5, 'toolpathUrl': 'https://x/tp-0-0', 'stockAfterUrl': 'https://x/s'},
                    {'idx': 1, 'machiningTime': 0, 'empty': True, 'toolpathUrl': None},
                ]}]}

    def upload_tool_library(self, path):
        self.calls.append(('upload_library', open(path).read()))
        return f'lib-{len([c for c in self.calls if c[0] == "upload_library"])}'


def planned_calls(client):
    """The client's calls but the datasheet reads, in order, and how many of those there were."""
    names = [c[0] for c in client.calls]
    return [n for n in names if n != 'features'], names.count('features')


def fake_download(url, path):
    with open(path, 'wb') as f:
        f.write(url.encode())


@pytest.fixture
def cache(tmp_path):
    c = PartCache(str(tmp_path), 'k1')
    c.ensure()
    with open(c.path(PartCache.STEP), 'w') as f:
        f.write('ISO-10303-21;')
    return c


class TestPreparePart:
    def test_first_time_uploads_analyzes_and_keeps_report_and_meshes(self, cache):
        client = FakeClient()
        seen = []
        out = engine_jobs.prepare_part(client, cache, fake_download, lambda m, p: seen.append((m, p)))
        assert out == {'partId': 'part-1', 'preparationId': 'prep-1', 'cached': False}
        assert [c[0] for c in client.calls] == ['upload_part', 'analyze', 'wait', 'part']
        assert cache.read_json(PartCache.REPORT)['preparationId'] == 'prep-1'
        assert open(cache.path(cache.mesh())).read() == 'https://x/mesh.glb'
        assert cache.read_json(PartCache.ENGINE) == {'partId': 'part-1', 'jobId': 'job-a', 'preparationId': 'prep-1'}
        assert ('Analyzing', 0.5) in seen  # Engine percent → fraction

    def test_second_time_uses_the_cache_without_calling_the_engine(self, cache):
        engine_jobs.prepare_part(FakeClient(), cache, fake_download)
        # Its datasheets read by its own plan, after the analysis.
        engine_jobs.with_sheets(FakeClient(), cache)
        client = FakeClient()
        out = engine_jobs.prepare_part(client, cache, fake_download)
        assert out['cached'] is True
        assert client.calls == []

    def test_datasheets_are_kept_by_tag_in_batches_of_fifty(self, cache):
        engine_jobs.prepare_part(FakeClient(), cache, fake_download)
        client = FakeClient()
        engine_jobs.with_sheets(client, cache)
        assert [c[2] for c in client.calls if c[0] == 'features'] == [50, 10]
        sheets = cache.read_json(PartCache.SHEETS)
        assert sheets['T0'] == {'diameter': 6}
        assert sheets['T59'] is None
        assert len(sheets) == 60

    def test_the_analysis_leaves_datasheets_to_the_plan_after_it(self, cache):
        # Next's wait is Analyzing part, Finding machining directions, Recognizing features (Paul).
        engine_jobs.prepare_part(FakeClient(), cache, fake_download)
        assert not cache.has(PartCache.SHEETS)
        seen = []
        engine_jobs.with_sheets(FakeClient(), cache, lambda m, p: seen.append(m))
        assert seen == ['Reading feature details']
        assert cache.has(PartCache.SHEETS)
        client = FakeClient()
        engine_jobs.with_sheets(client, cache)
        assert client.calls == []  # read once

    def test_a_part_cached_before_datasheets_gets_them_once(self, cache):
        # Its own plan may be kept, and not asked for again: the cached part reads them itself.
        engine_jobs.prepare_part(FakeClient(), cache, fake_download)
        engine_jobs.with_sheets(FakeClient(), cache)
        os.remove(cache.path(PartCache.SHEETS))
        client = FakeClient()
        engine_jobs.prepare_part(client, cache, fake_download)
        assert [c[0] for c in client.calls] == ['features', 'features']
        assert cache.has(PartCache.SHEETS)
        client.calls.clear()
        engine_jobs.prepare_part(client, cache, fake_download)
        assert client.calls == []

    def test_refused_datasheets_leave_the_part_plannable(self, cache):
        seen = []
        engine_jobs.prepare_part(FakeClient(), cache, fake_download)
        engine_jobs.with_sheets(FakeClient(fail_sheets=True), cache, lambda m, p: seen.append(m))
        assert not cache.has(PartCache.SHEETS)
        assert any(m.startswith('Feature details not read') for m in seen)

    def test_a_new_analysis_reads_its_own_datasheets(self, cache):
        engine_jobs.prepare_part(FakeClient(), cache, fake_download)
        cache.write_json({'OLD': None}, PartCache.SHEETS)
        engine_jobs.add_directions(FakeClient(), cache, [{'x': 1, 'y': 0, 'z': 0}], fake_download)
        assert 'OLD' not in cache.read_json(PartCache.SHEETS)

    def test_an_upload_already_made_is_not_repeated(self, cache):
        cache.write_json({'partId': 'part-9'}, PartCache.ENGINE)
        client = FakeClient()
        engine_jobs.prepare_part(client, cache, fake_download)
        assert client.calls[0] == ('analyze', 'part-9', None)

    def test_add_directions_reanalyzes_with_them(self, cache):
        engine_jobs.prepare_part(FakeClient(), cache, fake_download)
        client = FakeClient()
        d = [{'x': 0, 'y': 0.7071, 'z': 0.7071}]
        engine_jobs.add_directions(client, cache, d, fake_download)
        assert client.calls[0] == ('analyze', 'part-1', d)

    def test_a_part_analyzed_into_another_preparation_keeps_its_mesh_under_a_path_of_its_own(self, cache):
        # The palette's viewer keeps a mesh by its path: one numbered for the old regions must not be
        # drawn for the new ones.
        engine_jobs.prepare_part(FakeClient(), cache, fake_download)
        before = cache.mesh()

        class Reprepared(FakeClient):
            def part(self, part_id, job_id=None):
                return {**super().part(part_id, job_id), 'preparationId': 'prep-2'}
        engine_jobs.add_directions(Reprepared(), cache, [{'x': 1, 'y': 0, 'z': 0}], fake_download)
        assert cache.mesh() != before
        assert cache.has(cache.mesh()) and not cache.has(before)

    def test_add_directions_asks_only_for_those_the_part_has_not_been_analyzed_from(self, cache):
        # Billed: one the cached report lists already, analyzed by an ask the palette lost track of
        # (its job ended while Plan was closed), is not analyzed again.
        engine_jobs.prepare_part(FakeClient(), cache, fake_download)
        side, up = {'x': 1, 'y': 0, 'z': 0}, {'x': 0, 'y': 0, 'z': 1}
        new = {'x': 0, 'y': 0.7071067811865476, 'z': 0.7071067811865476}

        def listed(*directions):
            report = cache.read_json(PartCache.REPORT)
            cache.write_json({**report, 'candidateDirections': list(directions)}, PartCache.REPORT)
        listed(up, side)
        client = FakeClient()
        engine_jobs.add_directions(client, cache, [side, new], fake_download)
        assert client.calls[0] == ('analyze', 'part-1', [new])
        listed(up, side, new)
        client = FakeClient()
        out = engine_jobs.add_directions(client, cache, [side], fake_download)
        assert client.calls == []
        assert out == {'partId': 'part-1', 'preparationId': 'prep-1'}

    def test_add_tilt_analyzes_the_part_at_the_tilt_and_keeps_its_report(self, cache):
        engine_jobs.prepare_part(FakeClient(), cache, fake_download)
        client = FakeClient()
        out = engine_jobs.add_tilt(client, cache, 90, fake_download)
        assert client.calls[:2] == [('analyze', 'part-1', None), ('tilt', 90)]
        assert out == {'partId': 'part-1', 'preparationId': 'prep-1', 'maxTiltDeg': 90, 'covered': False}
        assert cache.read_json(PartCache.REPORT)['maxTiltDeg'] == 90
        # Its features' datasheets are read again: the tilt directions' features are new.
        assert cache.has(PartCache.SHEETS)

    def test_add_tilt_asks_nothing_of_a_report_read_for_that_tilt_or_more(self, cache):
        engine_jobs.prepare_part(FakeClient(), cache, fake_download)
        engine_jobs.add_tilt(FakeClient(), cache, 90, fake_download)
        client = FakeClient()
        for tilt in (90, 45):
            out = engine_jobs.add_tilt(client, cache, tilt, fake_download)
            assert out['covered'] is True and out['maxTiltDeg'] == 90
        assert client.calls == []

    def test_a_parts_further_analyses_run_one_at_a_time(self, cache):
        # A direction asked for while the tilt is analyzed waits for it: the analysis after reads
        # the tilt kept on the part, so the report written last holds both.
        engine_jobs.prepare_part(FakeClient(), cache, fake_download)
        in_tilt, release = threading.Event(), threading.Event()
        order: list = []

        class Slow(FakeClient):
            def wait_for_job(self, job_id, on_update=lambda j: None):
                if self.tilt is not None and not release.is_set():
                    in_tilt.set()
                    release.wait(5)
                order.append('tilt done' if self.tilt is not None else 'directions done')
                return super().wait_for_job(job_id, on_update)

            def analyze(self, part_id, **kwargs):
                order.append('tilt' if kwargs.get('max_tilt_deg') else 'directions')
                return super().analyze(part_id, **kwargs)

        tilting = threading.Thread(target=engine_jobs.add_tilt, args=(Slow(), cache, 90, fake_download))
        tilting.start()
        assert in_tilt.wait(5)
        directing = threading.Thread(
            target=engine_jobs.add_directions, args=(Slow(), cache, [{'x': 1, 'y': 0, 'z': 0}], fake_download))
        directing.start()
        directing.join(0.2)
        assert order == ['tilt']
        release.set()
        tilting.join(5)
        directing.join(5)
        assert order == ['tilt', 'tilt done', 'directions', 'directions done']

    def test_add_tilt_before_analysis_is_refused(self, cache):
        cache.ensure()
        with pytest.raises(RuntimeError, match='not been sent'):
            engine_jobs.add_tilt(FakeClient(), cache, 90, fake_download)

    def test_tilt_covers_only_a_report_read_for_that_tilt_or_more(self):
        assert engine_jobs.tilt_covers({'maxTiltDeg': 90}, 90)
        assert engine_jobs.tilt_covers({'maxTiltDeg': 90}, 30)
        assert not engine_jobs.tilt_covers({'maxTiltDeg': 30}, 90)
        assert not engine_jobs.tilt_covers({'maxTiltDeg': None}, 90)
        assert not engine_jobs.tilt_covers({}, 90)


class TestPlanAndToolpaths:
    def test_plan_keeps_request_and_plan(self, cache):
        engine_jobs.prepare_part(FakeClient(), cache, fake_download)
        out = engine_jobs.make_plan(FakeClient(), cache, {'material': 'Aluminum'})
        assert out == {'planId': 'plan-1'}
        assert cache.read_json('plans', 'plan-1', 'request.json') == {'material': 'Aluminum'}
        assert cache.read_json('plans', 'plan-1', 'plan.json')['setups'] == [{'idx': 0}]

    def test_plan_keeps_the_palettes_meta_even_when_refused(self, cache):
        engine_jobs.prepare_part(FakeClient(), cache, fake_download)
        with pytest.raises(RuntimeError):
            engine_jobs.make_plan(FakeClient(fail_plan=True), cache, {}, meta={'draftVersion': 3})
        assert cache.read_json('plans', 'plan-1', 'meta.json') == {'draftVersion': 3}

    def test_refused_plan_raises_the_engines_words(self, cache):
        engine_jobs.prepare_part(FakeClient(), cache, fake_download)
        with pytest.raises(RuntimeError, match='reads as no feature'):
            engine_jobs.make_plan(FakeClient(fail_plan=True), cache, {})

    def test_plan_before_analysis_is_refused(self, cache):
        with pytest.raises(RuntimeError, match='not been analyzed'):
            engine_jobs.make_plan(FakeClient(), cache, {})

    def test_toolpaths_download_the_cam_export(self, cache):
        engine_jobs.prepare_part(FakeClient(), cache, fake_download)
        engine_jobs.make_toolpaths(FakeClient(), cache, 'plan-1', fake_download)
        assert open(cache.path('plans', 'plan-1', 'cam-export.zip')).read() == 'https://x/cam.zip'


class TestCamExportUrl:
    # Engine API 1.53 replaced `camExportUrl` with `camExports`, one per planning job.
    def test_reads_the_one_export_of_a_plan_of_one_planning_job(self):
        url = engine_jobs.cam_export_url({'camExports': [{'url': 'https://x/a.zip', 'setups': [0, 1]}]})
        assert url == 'https://x/a.zip'

    def test_reads_camExportUrl_from_an_api_before_1_53(self):
        assert engine_jobs.cam_export_url({'camExportUrl': 'https://x/old.zip'}) == 'https://x/old.zip'

    @pytest.mark.parametrize('toolpaths', [{'camExports': []}, {}, {'camExportUrl': None}])
    def test_refuses_a_plan_with_no_export(self, toolpaths):
        with pytest.raises(RuntimeError, match='no CAM export'):
            engine_jobs.cam_export_url(toolpaths)

    def test_refuses_a_plan_of_several_planning_jobs_it_cant_load_as_one(self):
        exports = [{'url': 'https://x/a.zip', 'setups': [0]}, {'url': 'https://x/b.zip', 'setups': [1]}]
        with pytest.raises(RuntimeError, match='made in 2 planning jobs'):
            engine_jobs.cam_export_url({'camExports': exports})


class StaleClient(FakeClient):
    """An Engine whose kernel release is later than the one the part was analyzed by."""

    error = 'stale_regions: the plan spec\'s regions are those of preparation a'

    def wait_for_job(self, job_id, on_update=lambda j: None):
        if job_id in ('job-p', 'job-t'):
            raise JobFailed({'jobUuid': job_id, 'status': 'failed', 'error': self.error})
        return super().wait_for_job(job_id, on_update)


class TestStaleAnalysis:
    @pytest.mark.parametrize('download', [None, fake_download])
    def test_a_stale_plan_says_what_to_do_and_the_next_open_analyzes_again(self, cache, download):
        engine_jobs.prepare_part(FakeClient(), cache, fake_download)
        with pytest.raises(RuntimeError, match='press Next'):
            engine_jobs.make_plan(StaleClient(), cache, {}, download=download)
        client = FakeClient()
        out = engine_jobs.prepare_part(client, cache, fake_download)
        assert out['cached'] is False
        assert [c[0] for c in client.calls] == ['analyze', 'wait', 'part']  # the part sent already
        # Once: the new analysis is kept.
        assert engine_jobs.prepare_part(FakeClient(), cache, fake_download)['cached'] is True

    def test_toolpaths_of_a_stale_plan_too(self, cache):
        engine_jobs.prepare_part(FakeClient(), cache, fake_download)
        with pytest.raises(RuntimeError, match='press Next'):
            engine_jobs.make_toolpaths(StaleClient(), cache, 'plan-1', fake_download)
        assert not engine_jobs.report_ready(cache)

    def test_its_plans_are_set_aside_not_deleted(self, cache):
        engine_jobs.prepare_part(FakeClient(), cache, fake_download)
        engine_jobs.make_plan(FakeClient(), cache, {'material': 'Aluminum'})
        with pytest.raises(RuntimeError):
            engine_jobs.make_plan(StaleClient(), cache, {})
        assert cache.plan_ids() == ['plan-1']  # still there for the palette that is open
        engine_jobs.prepare_part(FakeClient(), cache, fake_download)
        assert cache.plan_ids() == []
        aside = [n for n in os.listdir(cache.dir) if n.startswith('plans-stale-')]
        assert len(aside) == 1 and os.path.exists(os.path.join(cache.dir, aside[0], 'plan-1', 'plan.json'))

    def test_another_failure_keeps_the_analysis_and_the_engines_words(self, cache):
        engine_jobs.prepare_part(FakeClient(), cache, fake_download)
        client = StaleClient()
        client.error = 'refused_plan_spec: setup 0'
        with pytest.raises(JobFailed, match='refused_plan_spec'):
            engine_jobs.make_plan(client, cache, {})
        assert engine_jobs.report_ready(cache)


class TestReached:
    """What Settings' Plan and Review tabs go by (`reached`)."""

    def _plan(self, cache, plan_id, meta, made):
        for name, value in (('request.json', {}), ('plan.json', {}), ('meta.json', meta)):
            cache.write_json(value, 'plans', plan_id, name)
        os.utime(cache.path('plans', plan_id, 'request.json'), (made, made))

    def test_a_part_never_opened_or_never_analyzed_got_nowhere(self, cache):
        assert engine_jobs.reached(None) == {'analyzed': False, 'planVersion': None}
        assert engine_jobs.reached(cache) == {'analyzed': False, 'planVersion': None}

    def test_the_latest_plan_of_the_users_counts_not_toolpaths_own(self, cache):
        engine_jobs.prepare_part(FakeClient(), cache, fake_download)
        self._plan(cache, 'b-older', {'draftVersion': 2}, made=1000)
        self._plan(cache, 'a-newer', {'draftVersion': 5}, made=2000)
        self._plan(cache, 'c-auto', {'auto': True}, made=3000)
        assert engine_jobs.reached(cache) == {'analyzed': True, 'planVersion': 5}

    def test_a_stale_analysis_is_not_analyzed(self, cache):
        engine_jobs.prepare_part(FakeClient(), cache, fake_download)
        with pytest.raises(RuntimeError):
            engine_jobs.make_plan(StaleClient(), cache, {})
        assert engine_jobs.reached(cache)['analyzed'] is False


class TestJobRunner:
    def _run(self, fn, kind='plan'):
        events, done = [], threading.Event()

        def post(e):
            events.append(e)
            if e['state'] != 'running':
                done.set()
        runner = jobs.JobRunner(post)
        job = runner.start(kind, 'k1', fn)
        assert done.wait(5)
        return job, events, runner

    def test_success_posts_running_progress_then_done(self):
        def fn(progress):
            progress('Planning', 0.25)
            return {'planId': 'p'}
        job, events, runner = self._run(fn)
        assert [e['state'] for e in events] == ['running', 'running', 'done']
        assert events[1]['message'] == 'Planning' and events[1]['progress'] == 0.25
        assert events[-1]['result'] == {'planId': 'p'} and events[-1]['job'] == job
        assert runner.running() == []

    def test_a_running_event_carries_what_the_job_has_to_show_before_it_ends(self):
        def fn(progress):
            progress('Calculating toolpaths', None, {'files': {'plans': ['p']}})
            return {}
        _, events, _ = self._run(fn)
        assert events[1]['state'] == 'running' and events[1]['result'] == {'files': {'plans': ['p']}}
        assert events[0]['result'] is None

    def test_failure_posts_the_error_text(self):
        def fn(progress):
            raise RuntimeError('401 Unauthorized: bad key')
        _, events, runner = self._run(fn)
        assert events[-1]['state'] == 'failed'
        assert events[-1]['error'] == '401 Unauthorized: bad key'
        assert runner.running() == []

    def test_a_second_start_while_running_returns_the_same_job(self):
        gate = threading.Event()
        runner = jobs.JobRunner(lambda e: None)
        a = runner.start('prepare', 'k', lambda p: gate.wait(5))
        b = runner.start('prepare', 'k', lambda p: None)
        c = runner.start('prepare', 'other', lambda p: None)
        gate.set()
        assert a == b and a != c

    def test_a_job_that_queues_is_its_own_while_another_of_its_kind_runs(self):
        # Two asks for directions are two jobs, each heard by its own id: the second runs after the
        # first (`engine_jobs._one_analysis`), not folded into it with its directions dropped.
        gate = threading.Event()
        runner = jobs.JobRunner(lambda e: None)
        a = runner.start('directions', 'k', lambda p: gate.wait(5), queue=True)
        b = runner.start('directions', 'k', lambda p: None, queue=True)
        gate.set()
        assert a != b


class TestGenerate:
    def _library(self, tmp_path, name, text):
        path = tmp_path / f'{name}.json'
        path.write_text(text)
        return {'path': str(path), 'name': name}

    def test_a_library_is_uploaded_once_per_content(self, tmp_path):
        store = str(tmp_path / 'libraries' / 'staging.json')
        files = {'cloud://Alu': self._library(tmp_path, 'Alu', '{"data": [1]}')}
        client = FakeClient()
        first = engine_jobs.send_libraries(client, files, store)
        again = engine_jobs.send_libraries(client, files, store)
        assert first == again == {'cloud://Alu': {'toolLibraryId': 'lib-1', 'name': 'Alu'}}
        assert [c[0] for c in client.calls] == ['upload_library']

    def test_a_changed_library_is_uploaded_again(self, tmp_path):
        store = str(tmp_path / 'store.json')
        client = FakeClient()
        engine_jobs.send_libraries(client, {'u': self._library(tmp_path, 'A', '{"v": 1}')}, store)
        out = engine_jobs.send_libraries(client, {'u': self._library(tmp_path, 'A', '{"v": 2}')}, store)
        assert out['u']['toolLibraryId'] == 'lib-2'

    def test_the_crib_keeps_its_order_with_libraries_named_by_toolpaths_id(self):
        request = {'material': 'Aluminum', 'toolCrib': [
            {'kind': 'fusion', 'url': 'cloud://B', 'name': 'B'},
            {'kind': 'implicit', 'id': 'toolpath-default'},
            {'kind': 'fusion', 'url': 'cloud://A', 'name': 'A'},
        ]}
        sent = {'cloud://A': {'toolLibraryId': 'id-a', 'name': 'A'}, 'cloud://B': {'toolLibraryId': 'id-b', 'name': 'B'}}
        out = engine_jobs.with_libraries(request, sent)
        assert out['toolCrib'] == [
            {'kind': 'fusion', 'name': 'B', 'toolLibraryId': 'id-b'},
            {'kind': 'implicit', 'id': 'toolpath-default'},
            {'kind': 'fusion', 'name': 'A', 'toolLibraryId': 'id-a'},
        ]
        assert out['material'] == 'Aluminum'

    def test_a_library_not_sent_refuses_rather_than_planning_without_it(self):
        with pytest.raises(ValueError, match='Alu'):
            engine_jobs.with_libraries({'toolCrib': [{'kind': 'fusion', 'url': 'u', 'name': 'Alu'}]}, {})

    def test_generate_plans_calculates_and_loads_in_order(self, cache, tmp_path):
        engine_jobs.prepare_part(FakeClient(), cache, fake_download)
        client = FakeClient()
        loaded = []
        out = engine_jobs.generate(
            client, cache, {'toolCrib': [{'kind': 'fusion', 'url': 'u', 'name': 'Alu'}]},
            {'u': self._library(tmp_path, 'Alu', '{}')}, str(tmp_path / 's.json'), fake_download,
            lambda plan_id: loaded.append(plan_id) or {'setups': 2}, meta={'draftVersion': 3},
        )
        assert out == {'planId': 'plan-1', 'loaded': {'setups': 2}}
        # Planned with its toolpaths in one request, as quoting plans: not planned, then calculated.
        # The plan reads the feature details the analysis left to it.
        # The datasheets are read beside the plan: two batches, in any order with it.
        assert planned_calls(client) == (['upload_library', 'plan_with_toolpaths', 'wait'], 2)
        assert loaded == ['plan-1']
        assert cache.read_json('plans', 'plan-1', 'request.json')['toolCrib'][0]['toolLibraryId'] == 'lib-1'
        assert cache.read_json('plans', 'plan-1', 'meta.json') == {'draftVersion': 3}
        assert cache.has('plans', 'plan-1', 'cam-export.zip')

    def test_a_refused_plan_loads_nothing(self, cache, tmp_path):
        engine_jobs.prepare_part(FakeClient(), cache, fake_download)
        loaded = []
        with pytest.raises(RuntimeError):
            engine_jobs.generate(FakeClient(fail_plan=True), cache, {'toolCrib': []}, {}, str(tmp_path / 's.json'),
                                 fake_download, loaded.append)
        assert loaded == []


class TestConfirmPlan:
    """Confirm plan plans the part with its toolpaths in one request (quoting's route): the Engine
    plans differently for toolpaths than a plan whose toolpaths are calculated after."""

    def test_plans_with_toolpaths_in_one_request_and_keeps_what_review_shows(self, cache, tmp_path):
        engine_jobs.prepare_part(FakeClient(), cache, fake_download)
        client = FakeClient()
        out = engine_jobs.plan_with_libraries(client, cache, {'toolCrib': []}, {}, str(tmp_path / 's.json'),
                                              meta={'draftVersion': 4}, download=fake_download)
        assert out == {'planId': 'plan-1'}
        # The plan reads the feature details the analysis left to it.
        # The datasheets are read beside the plan: two batches, in any order with it.
        assert planned_calls(client) == (['plan_with_toolpaths', 'wait'], 2)
        assert cache.read_json('plans', 'plan-1', 'meta.json') == {'draftVersion': 4}
        assert cache.read_json('plans', 'plan-1', 'request.json') == {'toolCrib': []}
        assert cache.read_json('plans', 'plan-1', 'plan.json')['planId'] == 'plan-1'
        assert cache.read_json('plans', 'plan-1', 'toolpaths.json')['setups'][0]['actions'][0]['file'] == '0-0.json'
        assert cache.has('plans', 'plan-1', 'cam-export.zip')

    def test_a_refused_plan_keeps_no_toolpaths(self, cache, tmp_path):
        engine_jobs.prepare_part(FakeClient(), cache, fake_download)
        with pytest.raises(RuntimeError, match='refused_plan_spec'):
            engine_jobs.plan_with_libraries(FakeClient(fail_plan=True), cache, {'toolCrib': []}, {},
                                            str(tmp_path / 's.json'), download=fake_download)
        assert not cache.has('plans', 'plan-1', 'toolpaths.json')


class SlowPlanClient(FakeClient):
    """The Engine as Confirm plan meets it: the plan is not found until made (`made`), the job ends
    once `release` is set."""

    def __init__(self, misses: Optional[int] = 2, status: int = 404) -> None:
        super().__init__()
        # Asks answered `status` before the plan is there; None: not there until the job ends.
        self.misses = misses
        self.ended = False
        self.status = status
        self.asked = 0
        self.release = threading.Event()

    def plan(self, plan_id):
        self.asked += 1
        if (self.misses is None and not self.ended) or (self.misses is not None and self.asked <= self.misses):
            raise ApiError('Plan not found', self.status)
        return super().plan(plan_id)

    def wait_for_job(self, job_id, on_update=lambda j: None):
        assert self.release.wait(5)
        job = super().wait_for_job(job_id, on_update)
        self.ended = True
        return job


class TestReviewOpensOnThePlan:
    """Confirm plan's plan is kept and said as soon as the Engine has made it, its toolpaths to come."""

    @pytest.fixture(autouse=True)
    def quick(self, monkeypatch):
        monkeypatch.setattr(engine_jobs, 'PLAN_POLL_S', 0.01)

    def test_on_plan_hears_of_the_plan_kept_before_the_job_ends(self, cache):
        engine_jobs.prepare_part(FakeClient(), cache, fake_download)
        client = SlowPlanClient()
        heard = []

        said = []

        def on_plan(plan_id):
            heard.append((plan_id, cache.has('plans', plan_id, 'plan.json'), client.release.is_set(), list(said)))
            client.release.set()
        engine_jobs.make_plan(client, cache, {}, lambda m, f: said.append(m), download=fake_download, on_plan=on_plan)
        # Kept before it was said, while the job ran, and said by on_plan alone, not by progress too.
        assert heard == [('plan-1', True, False, ['Planning'])]
        # Two misses, then kept: not asked for again once the toolpaths are in.
        assert client.asked == 3
        # The job's own updates after it carry the new stage's name.
        assert said[1] == 'Calculating toolpaths'
        assert said[-1] == 'Downloading toolpaths'

    def test_without_on_plan_the_stage_is_said_as_progress(self, cache):
        engine_jobs.prepare_part(FakeClient(), cache, fake_download)
        client = SlowPlanClient(misses=0)
        said = []

        def progress(message, fraction):
            said.append(message)
            if message == 'Calculating toolpaths':
                client.release.set()
        engine_jobs.make_plan(client, cache, {}, progress, download=fake_download)
        assert said.index('Planning') < said.index('Calculating toolpaths') < said.index('Downloading toolpaths')
        # The job's own updates after it carry the new stage's name.
        assert said[said.index('Calculating toolpaths') + 1] == 'Calculating toolpaths'

    def test_a_plan_made_only_as_its_job_ends_is_not_said_early(self, cache):
        engine_jobs.prepare_part(FakeClient(), cache, fake_download)
        client = SlowPlanClient(misses=None)
        heard = []
        threading.Timer(0.1, client.release.set).start()
        engine_jobs.make_plan(client, cache, {}, download=fake_download, on_plan=heard.append)
        assert heard == []
        assert cache.has('plans', 'plan-1', 'plan.json')

    def test_a_plan_not_yet_at_a_made_level_is_asked_for_again(self, cache):
        engine_jobs.prepare_part(FakeClient(), cache, fake_download)
        client = SlowPlanClient(misses=0)
        levels = iter(['queued', None])
        plain = client.plan

        def plan(plan_id):
            got = plain(plan_id)
            return {**got, 'level': next(levels, 'planned')}
        client.plan = plan
        heard = []

        def on_plan(plan_id):
            heard.append(client.asked)
            client.release.set()
        engine_jobs.make_plan(client, cache, {}, download=fake_download, on_plan=on_plan)
        assert heard == [3]

    def test_a_refused_key_stops_the_asking_and_the_job_goes_on(self, cache):
        engine_jobs.prepare_part(FakeClient(), cache, fake_download)
        client = SlowPlanClient(misses=1, status=401)
        heard = []
        timer = threading.Timer(0.2, client.release.set)
        timer.start()
        out = engine_jobs.make_plan(client, cache, {}, download=fake_download, on_plan=heard.append)
        assert out == {'planId': 'plan-1'} and heard == []
        # Asked once by the poller (refused), once by fetch_toolpaths.
        assert client.asked == 2

    def test_a_plan_without_toolpaths_asks_for_nothing_early(self, cache):
        engine_jobs.prepare_part(FakeClient(), cache, fake_download)
        client = SlowPlanClient(misses=0)
        client.release.set()
        said = []
        engine_jobs.make_plan(client, cache, {}, lambda m, f: said.append(m))
        assert client.asked == 1 and 'Calculating toolpaths' not in said


class TestSheetsBesideThePlan:
    def test_only_toolpaths_own_plan_says_it_reads_them(self, cache, tmp_path):
        engine_jobs.prepare_part(FakeClient(), cache, fake_download)
        said = []
        engine_jobs.plan_with_libraries(FakeClient(), cache, {'toolCrib': []}, {}, str(tmp_path / 's.json'),
                                        lambda m, f: said.append(m))
        assert said[-1] == 'Reading feature details'
        os.remove(cache.path(PartCache.SHEETS))
        said.clear()
        engine_jobs.plan_with_libraries(FakeClient(), cache, {'toolCrib': []}, {}, str(tmp_path / 's.json'),
                                        lambda m, f: said.append(m), download=fake_download)
        assert 'Reading feature details' not in said
        assert cache.has(PartCache.SHEETS)


class TestSheetsAfterAFailedPlan:
    def test_a_failed_plan_still_reads_the_datasheets(self, cache, tmp_path):
        engine_jobs.prepare_part(FakeClient(), cache, fake_download)
        client = FakeClient(fail_plan=True)
        with pytest.raises(RuntimeError):
            engine_jobs.plan_with_libraries(client, cache, {'toolCrib': []}, {}, str(tmp_path / 's.json'))
        assert cache.has(PartCache.SHEETS)


class TestPlanThenToolpaths:
    """Next plans the part without toolpaths (for Auto plan); Generate CAM calculates them later."""

    def test_the_plan_sends_the_crib_libraries_and_calculates_no_toolpaths(self, cache, tmp_path):
        engine_jobs.prepare_part(FakeClient(), cache, fake_download)
        lib = tmp_path / 'Alu.json'
        lib.write_text('{}')
        client = FakeClient()
        out = engine_jobs.plan_with_libraries(
            client, cache, {'toolCrib': [{'kind': 'fusion', 'url': 'u', 'name': 'Alu'}]},
            {'u': {'path': str(lib), 'name': 'Alu'}}, str(tmp_path / 's.json'), meta={'draftVersion': 1},
        )
        assert out == {'planId': 'plan-1'}
        # The plan reads the feature details the analysis left to it.
        # The datasheets are read beside the plan: two batches, in any order with it.
        assert planned_calls(client) == (['upload_library', 'create_plan', 'wait'], 2)
        assert not cache.has('plans', 'plan-1', 'cam-export.zip')

    def test_generate_on_a_plan_already_made_calculates_and_loads_without_planning_again(self, cache, tmp_path):
        engine_jobs.prepare_part(FakeClient(), cache, fake_download)
        client = FakeClient()
        loaded = []
        out = engine_jobs.generate(
            client, cache, None, {}, str(tmp_path / 's.json'), fake_download,
            lambda plan_id: loaded.append(plan_id) or {'setups': 1}, plan_id='plan-7',
        )
        assert out == {'planId': 'plan-7', 'loaded': {'setups': 1}}
        assert [c[0] for c in client.calls] == ['toolpaths', 'wait']
        assert loaded == ['plan-7']


class TestToolpathsForReview:
    """Confirm plan calculates the toolpaths Review draws; Load in Fusion then reuses them."""

    def test_keeps_each_actions_path_and_its_times_without_the_expiring_links(self, cache):
        engine_jobs.make_toolpaths(FakeClient(), cache, 'plan-7', fake_download)
        kept = cache.read_json('plans', 'plan-7', 'toolpaths.json')
        assert kept == {'planId': 'plan-7', 'setups': [{'idx': 0, 'actions': [
            {'idx': 0, 'machiningTime': 12.5, 'file': '0-0.json'},
            {'idx': 1, 'machiningTime': 0, 'empty': True, 'file': None},
        ]}]}
        with open(cache.path('plans', 'plan-7', 'toolpaths', '0-0.json')) as f:
            assert f.read() == 'https://x/tp-0-0'

    def test_loading_a_plan_whose_toolpaths_are_kept_calculates_nothing_again(self, cache, tmp_path):
        client = FakeClient()
        engine_jobs.make_toolpaths(client, cache, 'plan-7', fake_download)
        client.calls.clear()
        loaded = []
        engine_jobs.generate(client, cache, None, {}, str(tmp_path / 's.json'), fake_download,
                             lambda plan_id: loaded.append(plan_id) or {}, plan_id='plan-7')
        assert client.calls == []
        assert loaded == ['plan-7']

    def test_a_plan_loaded_before_toolpaths_were_kept_reads_them_without_calculating_again(self, cache):
        os.makedirs(cache.path('plans', 'plan-7'), exist_ok=True)
        with open(cache.path('plans', 'plan-7', 'cam-export.zip'), 'w') as f:
            f.write('kept')
        client = FakeClient()
        engine_jobs.make_toolpaths(client, cache, 'plan-7', fake_download)
        assert [c[0] for c in client.calls] == []
        assert cache.read_json('plans', 'plan-7', 'toolpaths.json')['setups'][0]['actions'][0]['file'] == '0-0.json'
        with open(cache.path('plans', 'plan-7', 'cam-export.zip')) as f:
            assert f.read() == 'kept'


class TestDownloadsTogether:
    """A plan's toolpaths come down several at once: one at a time, their round trips took the time."""

    def test_toolpaths_and_the_cam_export_download_at_the_same_time(self, cache):
        import threading
        import time
        at_once, running, lock = [], [0], threading.Lock()

        def slow_download(url, path):
            with lock:
                running[0] += 1
                at_once.append(running[0])
            time.sleep(0.05)
            fake_download(url, path)
            with lock:
                running[0] -= 1

        engine_jobs.make_toolpaths(FakeClient(), cache, 'plan-7', slow_download)
        assert max(at_once) == 2  # the one toolpath with a path, and the CAM export
        assert cache.has('plans', 'plan-7', 'cam-export.zip')
        assert cache.read_json('plans', 'plan-7', 'toolpaths.json')['setups'][0]['actions'][0]['file'] == '0-0.json'

    def test_a_failed_download_fails_the_job(self, cache):
        def broken(url, path):
            if 'tp-0-0' in url:
                raise OSError('download 0-0.json stopped at 3 of 9 bytes')
            fake_download(url, path)
        with pytest.raises(OSError, match='stopped'):
            engine_jobs.make_toolpaths(FakeClient(), cache, 'plan-7', broken)
        assert not cache.has('plans', 'plan-7', 'toolpaths.json')

    def test_results_keep_their_order(self):
        import time
        work = [lambda n=n: (time.sleep(0.01 * (5 - n)), n)[1] for n in range(5)]
        assert engine_jobs._all_at_once(work) == [0, 1, 2, 3, 4]


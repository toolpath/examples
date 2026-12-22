"""The Engine work one body needs, as plain functions over a client and a part cache.

Each runs on a worker thread (`jobs.JobRunner`) and blocks while the Engine works. None touch
`adsk`: STEP export happens on the main thread before, and CAM is built on the main thread after.

`client` is `engine.api.Client` in the add-in and a fake in tests; only these methods are used:
upload_part, analyze, part, features, wait_for_job, create_plan, plan, calculate_plan_toolpaths,
toolpaths, upload_tool_library. `download(url, path)` is `engine.api.download`.
"""

from __future__ import annotations

import hashlib
import json
import os
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Callable, Optional

from .engine.api import ApiError, JobFailed
from .part_cache import PartCache
from .tp_import import plan

Json = Any
Progress = Callable[[str, Optional[float]], None]
Download = Callable[[str, str], None]


def _no_progress(message: str, fraction: Optional[float]) -> None:
    return None


# Files fetched at once: a plan's toolpaths are dozens of small files, and one at a time their
# round trips, not their size, took the time (47 files, 10 s on Bladev2).
PARALLEL_DOWNLOADS = 8


def _all_at_once(work: list[Callable[[], Any]], on_done: Callable[[int], None] = lambda n: None) -> list:
    """Run each of `work` on a few threads, answering their results in order; the first to raise
    raises (after the rest finish). `on_done(n)` as each finishes, n of them done."""
    if len(work) <= 1:
        out = [each() for each in work]
        on_done(len(out))
        return out
    with ThreadPoolExecutor(max_workers=min(PARALLEL_DOWNLOADS, len(work))) as pool:
        futures = [pool.submit(each) for each in work]
        done = 0
        results = []
        for future in futures:
            results.append(future.result())
            done += 1
            on_done(done)
        return results


def _waiter(progress: Progress, label: str) -> Callable[[Json], None]:
    def on_update(job: Json) -> None:
        p = job.get('progress')
        fraction = p / 100.0 if isinstance(p, (int, float)) and p > 1 else p
        progress(label, fraction if isinstance(fraction, (int, float)) else None)
    return on_update


# In `engine.json`: the Engine refused a plan of this analysis as an older kernel release's.
STALE = 'stale'
STALE_WORDS = ('Toolpath was updated since this part was analyzed. '
               'Go back to Settings and press Next to analyze it again.')


def report_ready(cache: PartCache) -> bool:
    if not (cache.has(PartCache.REPORT) and cache.has(cache.mesh()) and cache.has(PartCache.ENGINE)):
        return False
    return not (cache.read_json(PartCache.ENGINE) or {}).get(STALE)


def reached(cache: Optional[PartCache]) -> Json:
    """How far the part got before, for Settings' Plan and Review tabs: `{analyzed, planVersion}`,
    whether its analysis is kept and current, and the draft version the latest plan of the user's is
    of (None for none). Toolpath's own plans, for Auto plan (`meta.auto`), aren't the user's."""
    if cache is None:
        return {'analyzed': False, 'planVersion': None}
    metas = [cache.read_json('plans', plan_id, 'meta.json') or {} for plan_id in cache.plan_ids()]
    theirs = [meta for meta in metas if meta.get('auto') is not True]
    return {'analyzed': report_ready(cache), 'planVersion': theirs[-1].get('draftVersion') if theirs else None}


def _wait(client: Any, cache: PartCache, job_id: str, on_update: Callable[[Json], None]) -> Json:
    """Wait for a planning job. Each kernel release numbers a part's regions its own way, and the
    Engine refuses a plan of another's (`stale_regions:`): the kept analysis is then marked, for the
    next `prepare_part` to make again. Not here: the palette's draft names the old regions."""
    try:
        return client.wait_for_job(job_id, on_update)
    except JobFailed as e:
        if not str(e.job.get('error') or '').startswith('stale_regions:'):
            raise
        cache.write_json({**(cache.read_json(PartCache.ENGINE) or {}), STALE: True}, PartCache.ENGINE)
        raise RuntimeError(STALE_WORDS) from e


def _set_plans_aside(cache: PartCache) -> None:
    """Move the part's plans out of `plans`, to a folder beside it: they name regions an older
    analysis numbered, and Toolpath's own plan is found again by its settings alone."""
    plans = cache.path('plans')
    if os.path.isdir(plans):
        os.rename(plans, cache.path(f'plans-stale-{uuid.uuid4().hex[:8]}'))


def _read_analysis(client: Any, cache: PartCache, part_id: str, job_id: Optional[str], download: Download) -> Json:
    """Keep the part's report and its GLB mesh; the report's mesh links are presigned and expire,
    so the palette reads the cached copy instead."""
    report = client.part(part_id, job_id)
    url = report.get('meshGlbUrl')
    if not url:
        raise RuntimeError('Toolpath gave no mesh for this part')
    mesh = PartCache.mesh_named(report.get('preparationId'))
    meshes = [lambda: download(url, cache.path(mesh))]
    if report.get('meshStlUrl'):
        # The vibe-kit's region helpers (overlay, face lookup) read the STL.
        meshes.append(lambda: download(report['meshStlUrl'], cache.path('mesh.stl')))
    _all_at_once(meshes)
    cache.write_json(report, PartCache.REPORT)
    if cache.has(PartCache.SHEETS):
        # Another analysis's: its features, and their tags, may not be this one's.
        os.remove(cache.path(PartCache.SHEETS))
    engine = cache.read_json(PartCache.ENGINE) or {}
    engine.update({'partId': part_id, 'jobId': job_id, 'preparationId': report.get('preparationId')})
    engine.pop(STALE, None)
    cache.write_json(engine, PartCache.ENGINE)
    # Another preparation's mesh, its regions numbered otherwise, is read no more.
    for name in os.listdir(cache.dir):
        if name != mesh and (name == PartCache.MESH or (name.startswith('mesh-') and name.endswith('.glb'))):
            os.remove(cache.path(name))
    return report


# The Engine answers at most this many feature ids in one datasheet request.
DATASHEET_BATCH = 50


def read_sheets(client: Any, cache: PartCache) -> Json:
    """Keep each feature's datasheet (`sheets.json`, by feature tag; null where Toolpath has none):
    the report leaves them out to stay small, and the palette's hole sizes, depths and threads are
    read from them."""
    report = cache.read_json(PartCache.REPORT) or {}
    engine = cache.read_json(PartCache.ENGINE) or {}
    ids = [f['featureId'] for f in report.get('features', []) if f.get('featureId')]
    sheets: dict = {}
    batches = [ids[start:start + DATASHEET_BATCH] for start in range(0, len(ids), DATASHEET_BATCH)]
    answers = _all_at_once([lambda batch=batch: client.features(engine['partId'], batch) for batch in batches])
    for answer in answers:
        for entry in answer.get('datasheets') or []:
            tag = entry.get('featureTag')
            if isinstance(tag, str):
                sheets[tag] = entry.get('datasheet')
    cache.write_json(sheets, PartCache.SHEETS)
    return sheets


def with_sheets(client: Any, cache: PartCache, progress: Progress = _no_progress) -> None:
    """The datasheets too, where they aren't kept yet; a part is still planned without them. Read
    after Toolpath's own plan (the `autoplan` job), not with a fresh analysis: the palette's wait on
    the way to Plan is Analyzing part, Finding machining directions, Recognizing features, in that
    order (Paul, 2026-12-08). Every plan reads them where they are still missing, failed or not, and
    so does a part opened from the cache, whose own plan may be kept and not asked for again."""
    if cache.has(PartCache.SHEETS):
        return
    progress('Reading feature details', None)
    try:
        read_sheets(client, cache)
    except Exception as e:  # noqa: BLE001 - a refusal leaves the part plannable, only less named
        progress(f'Feature details not read: {e}', None)


def prepare_part(client: Any, cache: PartCache, download: Download, progress: Progress = _no_progress) -> Json:
    """Upload the cached STEP (once) and analyze it, unless the cache already has the analysis.

    Returns `{partId, preparationId, cached}`.
    """
    cache.ensure()
    if report_ready(cache):
        engine = cache.read_json(PartCache.ENGINE)
        with_sheets(client, cache, progress)
        return {'partId': engine['partId'], 'preparationId': engine.get('preparationId'), 'cached': True}
    engine = cache.read_json(PartCache.ENGINE) or {}
    if engine.get(STALE):
        _set_plans_aside(cache)
    part_id = engine.get('partId')
    if not part_id:
        progress('Uploading', None)
        part_id = client.upload_part(cache.path(PartCache.STEP))
        cache.write_json({'partId': part_id}, PartCache.ENGINE)
    progress('Analyzing', None)
    queued = client.analyze(part_id, feature_details=True, idempotency_key=str(uuid.uuid4()))
    job = client.wait_for_job(queued['jobId'], _waiter(progress, 'Analyzing'))
    progress('Reading the analysis', None)
    report = _read_analysis(client, cache, part_id, job.get('id') or queued['jobId'], download)
    return {'partId': part_id, 'preparationId': report.get('preparationId'), 'cached': False}


# A part's further analyses (`add_directions`, `add_tilt`), one at a time, by part key: each is kept
# on the Engine's part, and the analysis after reads it too, so the report written last holds both.
# Two at once could each miss the other's, and the one ending last would leave its report without
# it.
_analyses_lock = threading.Lock()
_analyses: dict[str, threading.Lock] = {}


def _one_analysis(cache: PartCache) -> threading.Lock:
    """The lock a part's further analyses take turns on."""
    with _analyses_lock:
        return _analyses.setdefault(cache.key, threading.Lock())


def _engine_part(cache: PartCache) -> str:
    """The part's id at the Engine, once it has been sent there."""
    engine = cache.read_json(PartCache.ENGINE)
    if not engine or not engine.get('partId'):
        raise RuntimeError('This part has not been sent to Toolpath yet')
    return engine['partId']


def _analyze_again(
    client: Any, cache: PartCache, part_id: str, stage: str, download: Download, progress: Progress, **asked: Any,
) -> Json:
    """Analyze the sent part again with what is `asked` of it (`directions`, `max_tilt_deg`), shown
    as `stage`, then read its report and datasheets. Answers the report."""
    progress(stage, None)
    queued = client.analyze(part_id, feature_details=True, idempotency_key=str(uuid.uuid4()), **asked)
    job = client.wait_for_job(queued['jobId'], _waiter(progress, stage))
    report = _read_analysis(client, cache, part_id, job.get('id') or queued['jobId'], download)
    with_sheets(client, cache, progress)
    return report


def add_directions(
    client: Any, cache: PartCache, directions: list, download: Download, progress: Progress = _no_progress,
) -> Json:
    """Analyze the part from more directions (unit `{x,y,z}`): a setup or frame's that Toolpath has
    not analyzed. Billed, and kept on the part for good. The preparation, and so region numbers,
    may change: the palette must re-read. Run after any other analysis of the part's in progress;
    one the cached report lists analyzed already (an earlier ask's) is not asked for again, and
    with none left nothing is analyzed."""
    with _one_analysis(cache):
        part_id = _engine_part(cache)
        report = cache.read_json(PartCache.REPORT) or {}
        listed = [_axis_of(each) for each in report.get('candidateDirections') or []]
        new = [d for d in directions if not any(plan.same_axis(_axis_of(d), each) for each in listed)]
        if new:
            report = _analyze_again(client, cache, part_id, DIRECTING, download, progress, directions=new)
        return {'partId': part_id, 'preparationId': report.get('preparationId')}


def _axis_of(direction: Json) -> list:
    """A direction `{x, y, z}` as the importer's axes are, `[x, y, z]`."""
    return [direction['x'], direction['y'], direction['z']]


# The directions analysis's stage, as the palette shows it.
DIRECTING = 'Analyzing the new direction'


def tilt_covers(report: Json, max_tilt_deg: float) -> bool:
    """Whether a report was read for a machine tilting `max_tilt_deg` or more (its `maxTiltDeg`):
    one read for a larger tilt lists every tilt direction a smaller one needs (quoting's
    `tiltCovers`)."""
    tilt = (report or {}).get('maxTiltDeg')
    return isinstance(tilt, (int, float)) and tilt > 0 and tilt >= max_tilt_deg


def add_tilt(
    client: Any, cache: PartCache, max_tilt_deg: float, download: Download, progress: Progress = _no_progress,
) -> Json:
    """Analyze the part for a machine tilting `max_tilt_deg`: its report then lists the directions
    such a machine tilts to from the part's own (`tiltDirections`) and their features, which a 3+2
    setup's frames can face and state. Billed, as any analysis, and kept on the part: every later
    analysis reads them too. A report read for that tilt or more already answers with no analysis
    (`covered`). Tilt directions are not added directions, and the regions are numbered as before
    (the `preparationId` is the same), so the palette's draft stands; it reads the report again.

    Returns `{partId, preparationId, maxTiltDeg, covered}`, `maxTiltDeg` the tilt the report is now
    read for. Run after any other analysis of the part's in progress."""
    with _one_analysis(cache):
        part_id = _engine_part(cache)
        report = cache.read_json(PartCache.REPORT) or {}
        covered = tilt_covers(report, max_tilt_deg)
        if not covered:
            report = _analyze_again(client, cache, part_id, TILTING, download, progress, max_tilt_deg=max_tilt_deg)
        return {'partId': part_id, 'preparationId': report.get('preparationId'),
                'maxTiltDeg': report.get('maxTiltDeg'), 'covered': covered}


# The tilt analysis's stage, as the palette shows it.
TILTING = 'Analyzing the part at its tilt'


# Confirm plan's stages: its plan, then its toolpaths. The Engine serves the plan as soon as it is
# made, a few seconds into a job its toolpaths take the rest of (3.7 s of 40.6 on feature rich part,
# 2026-12-08), and that plan is the job's final one: only its `level` moves on, `planned` to
# `toolpathed`. So Review opens on it while the toolpaths are calculated.
PLANNING = 'Planning'
CALCULATING = 'Calculating toolpaths'
# How often the plan is asked for while its job runs, until it is read.
PLAN_POLL_S = 1.0
# A plan's `level` once it is made: an earlier one, or none, is asked for again.
MADE_LEVELS = ('planned', 'toolpathed')


def _keep_plan_once_made(client: Any, cache: PartCache, plan_id: str, stop: threading.Event,
                         on_read: Callable[[], None]) -> None:
    """Ask for the plan until the Engine has made it (it answers 404 till then; a plan of another
    `level` than `MADE_LEVELS` is taken for not made yet either), keep it as
    `plan.json` and `on_read()`; or give up once `stop` is set, the job over (`fetch_toolpaths`
    then keeps it). A refused key ends the asking: the job's own wait says why."""
    while not stop.is_set():
        try:
            plan = client.plan(plan_id)
            if plan.get('level') in MADE_LEVELS:
                cache.write_json(plan, 'plans', plan_id, 'plan.json')
                on_read()
                return
        except ApiError as e:
            if e.status is not None and e.status not in (404, 409, 429) and e.status < 500:
                return
        except OSError:
            pass  # a dropped connection: asked again
        stop.wait(PLAN_POLL_S)


def make_plan(
    client: Any, cache: PartCache, request: Json, progress: Progress = _no_progress, meta: Optional[Json] = None,
    download: Optional[Download] = None, on_plan: Optional[Callable[[str], None]] = None,
) -> Json:
    """Plan the part from `request` (built by the palette): without toolpaths, or, given `download`,
    with them, in one request as quoting does (`POST /v1/parts/{id}/toolpaths`). A plan Review shows
    and Fusion loads is made so: one whose toolpaths were calculated after (`POST /v1/plans/{id}/
    toolpaths`) once planned differently on Bladev2 (49 operations and nothing left against 40 and
    four features left). Plan only, the same request made the same plan on 2026-12-08 (feature rich
    part, Bladev2): Toolpath's own plan, for Auto plan, is made so.

    With toolpaths, the plan is kept as soon as the Engine has made it, and the stage moves from
    `PLANNING` to `CALCULATING`: said by `on_plan(plan_id)` where given (the add-in sends the part's
    files with it, for Review to open on), else by `progress`. The asking stops before this answers,
    so nothing is said of the plan after its job ends.

    The request and the plan are kept under `plans/<planId>/`, with the palette's `meta` (the draft
    version the plan is of) written as soon as the plan has an id; with toolpaths, what Review
    shows of them and the CAM export too (`fetch_toolpaths`). A job the Engine fails (a refused plan
    spec, say) raises with the Engine's message, for the palette to show.
    """
    engine = cache.read_json(PartCache.ENGINE)
    if not engine or not engine.get('partId'):
        raise RuntimeError('This part has not been analyzed yet')
    stage = PLANNING
    progress(PLANNING, None)
    send = client.calculate_toolpaths if download else client.create_plan
    queued = send(engine['partId'], request, idempotency_key=str(uuid.uuid4()))
    plan_id = queued['planId']
    cache.write_json(request, 'plans', plan_id, 'request.json')
    if meta is not None:
        cache.write_json(meta, 'plans', plan_id, 'meta.json')

    # The job's updates (its thread) and the plan made (the asking thread) each say a stage: one at
    # a time, so the stage never goes back to Planning after Calculating toolpaths was said.
    saying = threading.Lock()

    def on_update(job: Json) -> None:
        with saying:
            _waiter(progress, stage)(job)

    if not download:
        _wait(client, cache, queued['jobId'], on_update)
        cache.write_json(client.plan(plan_id), 'plans', plan_id, 'plan.json')
        return {'planId': plan_id}

    kept = False

    def planned() -> None:
        nonlocal stage, kept
        with saying:
            stage, kept = CALCULATING, True
            if on_plan is not None:
                on_plan(plan_id)
            else:
                progress(CALCULATING, None)

    stop = threading.Event()
    asking = threading.Thread(target=_keep_plan_once_made, args=(client, cache, plan_id, stop, planned),
                              name='tss-plan-made', daemon=True)
    asking.start()
    try:
        _wait(client, cache, queued['jobId'], on_update)
    finally:
        stop.set()
        asking.join()
    fetch_toolpaths(client, cache, plan_id, download, progress, plan_kept=kept)
    return {'planId': plan_id}


def make_toolpaths(
    client: Any, cache: PartCache, plan_id: str, download: Download, progress: Progress = _no_progress,
) -> Json:
    """Calculate a plan's toolpaths and keep its CAM export for loading into Fusion, and what
    Review shows of them (`keep_toolpaths`)."""
    calculated = cache.has('plans', plan_id, 'cam-export.zip')
    if not calculated:
        # A plan whose CAM export is kept was calculated already (an earlier load): its toolpaths
        # are read again, not paid for again.
        progress(CALCULATING, None)
        queued = client.calculate_plan_toolpaths(plan_id, idempotency_key=str(uuid.uuid4()))
        _wait(client, cache, queued['jobId'], _waiter(progress, CALCULATING))
    return fetch_toolpaths(client, cache, plan_id, download, progress)


def cam_export_url(toolpaths: Json) -> str:
    """The link to a plan's CAM export. Engine API 1.53 serves `camExports`, one per planning job;
    the add-in states no per-setup settings, so its plans are one job with one export. Before 1.53,
    `camExportUrl`."""
    exports = toolpaths.get('camExports')
    if exports is None:
        url = toolpaths.get('camExportUrl')
        if not url:
            raise RuntimeError('Toolpath gave no CAM export for this plan')
        return url
    if not exports:
        raise RuntimeError('Toolpath gave no CAM export for this plan')
    if len(exports) > 1:
        raise RuntimeError(
            f'This plan was made in {len(exports)} planning jobs, each with its own CAM export: '
            'the add-in loads plans made in one'
        )
    return exports[0]['url']


def fetch_toolpaths(
    client: Any, cache: PartCache, plan_id: str, download: Download, progress: Progress = _no_progress,
    plan_kept: bool = False,
) -> Json:
    """Keep a calculated plan, what Review shows of its toolpaths (`keep_toolpaths`) and its CAM
    export, where that isn't kept already. `plan_kept`: the plan is kept already, as made while its
    toolpaths were calculated (`make_plan`), and only its `level` has moved on since, which nothing
    reads: not asked for again."""
    calculated = cache.has('plans', plan_id, 'cam-export.zip')
    if not plan_kept:
        cache.write_json(client.plan(plan_id), 'plans', plan_id, 'plan.json')
    toolpaths = client.toolpaths(plan_id)
    url = cam_export_url(toolpaths)
    # The CAM export comes down beside the toolpaths, not after them.
    export = None if calculated else (lambda: download(url, cache.path('plans', plan_id, 'cam-export.zip')))
    keep_toolpaths(cache, plan_id, toolpaths, download, progress, also=export)
    return {'planId': plan_id}


def toolpath_file(setup_idx: int, action_idx: int) -> str:
    """The name each action's toolpath is kept under, in the plan's `toolpaths` folder."""
    return f'{setup_idx}-{action_idx}.json'


def keep_toolpaths(cache: PartCache, plan_id: str, toolpaths: Json, download: Download,
                   progress: Progress = _no_progress, also: Optional[Callable[[], None]] = None) -> None:
    """Keep what Review shows of a plan's toolpaths, as quoting's View program shows them: each
    action's path (points and their move kinds, in part coordinates) downloaded now, since its link
    expires, and the actions' times and lengths in `toolpaths.json`, each action naming its path's
    file (`file`, null where it has none) in place of the link. The files come down a few at a
    time (`PARALLEL_DOWNLOADS`), with `also` (the CAM export) among them."""
    folder = cache.path('plans', plan_id, 'toolpaths')
    os.makedirs(folder, exist_ok=True)
    work: list[Callable[[], Any]] = [also] if also else []
    kept = []
    for setup in toolpaths.get('setups') or []:
        rows = []
        for action in setup.get('actions') or []:
            row = {k: v for k, v in action.items() if not k.endswith('Url')}
            row['file'] = None
            if action.get('toolpathUrl'):
                name = toolpath_file(setup['idx'], action['idx'])
                work.append(lambda url=action['toolpathUrl'], path=os.path.join(folder, name): download(url, path))
                row['file'] = name
            rows.append(row)
        kept.append({'idx': setup['idx'], 'actions': rows})
    progress('Downloading toolpaths', 0)
    _all_at_once(work, lambda n: progress('Downloading toolpaths', n / max(1, len(work))))
    # No links: they expire. `camExports` holds the CAM export's (Engine API 1.53).
    summary = {k: v for k, v in toolpaths.items() if not k.endswith('Url') and k not in ('setups', 'camExports')}
    cache.write_json({**summary, 'setups': kept}, 'plans', plan_id, 'toolpaths.json')


def upload_tool_library(client: Any, path: str) -> str:
    return client.upload_tool_library(path)


def send_libraries(client: Any, files: dict, store: str) -> dict:
    """Toolpath's id for each Fusion tool library in `files` (`{url: {path, name}}`, the JSON
    Fusion wrote for it): uploaded once per content, the ids kept in `store` (a JSON file of
    `{sha256: toolLibraryId}`) so an unchanged library is not sent again. `{url: {toolLibraryId,
    name}}`."""
    known: dict = {}
    if os.path.exists(store):
        with open(store, 'r', encoding='utf-8') as f:
            known = json.load(f)
    sent = {}
    for url, file in files.items():
        with open(file['path'], 'rb') as f:
            digest = hashlib.sha256(f.read()).hexdigest()
        if digest not in known:
            known[digest] = client.upload_tool_library(file['path'])
        sent[url] = {'toolLibraryId': known[digest], 'name': file['name']}
    os.makedirs(os.path.dirname(store), exist_ok=True)
    with open(store, 'w', encoding='utf-8') as f:
        json.dump(known, f)
    return sent


def with_libraries(request: Json, sent: dict) -> Json:
    """`request` with each Fusion library its crib names by URL (`{kind: 'fusion', url, name}`)
    named by Toolpath's id for it instead, in the crib's order."""
    crib = []
    for entry in request.get('toolCrib') or []:
        if isinstance(entry, dict) and entry.get('kind') == 'fusion' and 'url' in entry:
            library = sent.get(entry['url'])
            if library is None:
                raise ValueError(f"The tool library {entry.get('name') or entry['url']} wasn't sent to Toolpath")
            crib.append({'kind': 'fusion', 'name': library['name'], 'toolLibraryId': library['toolLibraryId']})
        else:
            crib.append(entry)
    return {**request, 'toolCrib': crib}


def plan_with_libraries(
    client: Any,
    cache: PartCache,
    request: Json,
    libraries: dict,
    store: str,
    progress: Progress = _no_progress,
    meta: Optional[Json] = None,
    download: Optional[Download] = None,
    on_plan: Optional[Callable[[str], None]] = None,
) -> Json:
    """Send the crib's Fusion libraries (`send_libraries`) and plan the part with them: without
    toolpaths, what Directions' Auto plan and Auto folders are made from; given `download`, with
    them in one request (`make_plan`, which tells `on_plan` once the plan is made), what Confirm
    plan makes."""
    if libraries:
        progress('Sending tool libraries', None)
    # The datasheets need only the analysis: read beside the plan where missing, plan failed or not.
    # Only Toolpath's own plan (plan only) says so, its last stage on the way to Plan (Recognizing
    # features); Confirm plan's stages are its plan and toolpaths.
    failed: list = []

    def read() -> None:
        try:
            read_sheets(client, cache)
        except Exception as e:  # noqa: BLE001 - a refusal leaves the part plannable, only less named
            failed.append(e)
    sheets = None if cache.has(PartCache.SHEETS) else threading.Thread(target=read, name='tss-sheets', daemon=True)
    if sheets is not None:
        sheets.start()
    try:
        sent = send_libraries(client, libraries, store) if libraries else {}
        return make_plan(client, cache, with_libraries(request, sent), progress, meta, download, on_plan)
    finally:
        if sheets is not None:
            if download is None:
                progress('Reading feature details', None)
            sheets.join()
            if failed and download is None:
                progress(f'Feature details not read: {failed[0]}', None)


def generate(
    client: Any,
    cache: PartCache,
    request: Optional[Json],
    libraries: dict,
    store: str,
    download: Download,
    load: Callable[[str], Json],
    progress: Progress = _no_progress,
    meta: Optional[Json] = None,
    plan_id: Optional[str] = None,
) -> Json:
    """Generate CAM: calculate the plan's toolpaths and `load(plan_id)` them into the document. The
    plan is `plan_id`, made already of the draft as it stands; else the part is planned first from
    `request` (`plan_with_libraries`), with its toolpaths, as quoting plans. Answers the plan's id and what the load answered."""
    if plan_id is None:
        if request is None:
            raise ValueError('Nothing to plan: no plan and no request')
        plan_id = plan_with_libraries(client, cache, request, libraries, store, progress, meta, download)['planId']
    # Confirm plan calculated them already: the same toolpaths are loaded, not paid for again.
    if not cache.has('plans', plan_id, 'cam-export.zip'):
        make_toolpaths(client, cache, plan_id, download, progress)
    progress('Loading into Fusion', None)
    return {'planId': plan_id, 'loaded': load(plan_id)}

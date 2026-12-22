"""Palette command: opens the React palette and routes React ↔ Python events.

Three kinds of work:
- **Requests** (`_handlers`): answered at once from the HTML event (state, settings, bodies).
- **Main-thread tasks**: Fusion work that takes a while (STEP export, building CAM). The request
  queues it and returns; `MAIN_TASK_EVENT` runs it right after, so the palette isn't held.
- **Engine jobs** (`JobRunner`): Engine calls on worker threads. Their events come back through
  `PUSH_EVENT` (the thread-safe custom event) to the main thread, then to the palette as `job`.

Main-thread tasks report as jobs too, so the palette has one stream of progress to follow.
"""

from __future__ import annotations

import adsk.core
import json
import os
import threading
import time
import traceback
import uuid
import webbrowser
from typing import Any, Callable

from toolpathplanner_lib.fusion360utils import event_utils as futil
from toolpathplanner_lib.fusion360utils import general_utils as gutil
from toolpathplanner_lib import engine_jobs, part_cache, settings as settings_mod, sign_in
from toolpathplanner_lib.engine import api as engine_api
from toolpathplanner_lib.file_server import FileServer
from toolpathplanner_lib.jobs import JobRunner, describe_error
from toolpathplanner_lib import fusion_theme, main_thread, timings
from toolpathplanner_lib.part_cache import PartCache

from ..ids import (
    CMD_ID, CMD_NAME, CMD_DESC, PLACE_AFTER_ID,
    PALETTE_ID, PALETTE_NAME, PALETTE_WIDTH, PALETTE_HEIGHT, PALETTE_MIN_WIDTH, PALETTE_MIN_HEIGHT,
    PALETTE_NARROW_WIDTH,
    PALETTE_LEFT, PALETTE_TOP,
    PUSH_EVENT_ID, MAIN_TASK_EVENT_ID,
)

# The Toolpath logo. Fusion keeps a button's images for the session by folder: a new image goes in a
# new folder, or Fusion goes on showing the old one until it restarts.
_icons_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'resources', 'toolpath_logo')
_local_handlers: list = []
# Fusion's documentActivated handler, removed again on stop.
_document_handler = None
_custom_events: list = []
_cache_root = part_cache.default_root()
_files = FileServer(_cache_root)
_main_tasks: dict[str, Callable[[], None]] = {}
# Workers waiting on a main-thread task: each released with an error when the add-in stops.
_waiters = main_thread.Waiters()
# Fusion's light or dark, as the palette was last told it; the watch that tells it again on a change.
_last_dark: bool | None = None
_theme_stop = threading.Event()
# The sign-in waiting for the browser to come back, if one is: cancelled by the palette, a new
# sign-in, or the add-in stopping.
_sign_in_wait: sign_in.Loopback | None = None
# Settings are read, changed and saved from worker threads too (a sign-in, a key the Engine refused).
_settings_lock = threading.Lock()
# Keys the Engine refused and the add-in forgot, this session: a job refused one after that still
# says the sign-in ended. Held in memory only, never written.
_forgotten_keys: set[str] = set()


def _log(msg: str) -> None:
    """Fusion's console, and addin.log beside the part cache: the console can't be read afterwards,
    and a failed job's traceback is what explains it."""
    gutil.log(msg, force_console=True)
    try:
        timings.file_writer(os.path.join(os.path.dirname(_cache_root), 'addin.log'))(
            f"{time.strftime('%Y-%m-%d %H:%M:%S')} {msg}")
    except OSError:
        pass


def _post_from_any_thread(event: dict) -> None:
    adsk.core.Application.get().fireCustomEvent(PUSH_EVENT_ID, json.dumps(event))


def _push_from_any_thread(action: str, data: dict) -> None:
    """Send the palette `action` from a worker thread, through the main thread as a job's events go."""
    _post_from_any_thread({'pushAction': action, 'data': data})


# How long each stage takes, for finding what is slow: timings.log beside the part cache.
_timing = timings.file_writer(os.path.join(os.path.dirname(_cache_root), 'timings.log'))
_runner = JobRunner(_post_from_any_thread, _log, _timing)
# A palette request this slow, or slower, is noted in timings.log.
REQUEST_LOGGED_S = 0.1


# --- lifecycle --------------------------------------------------------------

def start(panel: adsk.core.ToolbarPanel) -> None:
    app = adsk.core.Application.get()
    ui = app.userInterface
    existing = ui.commandDefinitions.itemById(CMD_ID)
    if existing:
        existing.deleteMe()
    cmd_def = ui.commandDefinitions.addButtonDefinition(CMD_ID, CMD_NAME, CMD_DESC, _icons_dir)
    futil.add_handler(cmd_def.commandCreated, _on_command_created)
    stale = panel.controls.itemById(CMD_ID)
    if stale:
        stale.deleteMe()
    # Beside Fusion's New Setup, shown on the panel rather than only in its dropdown.
    control = panel.controls.addCommand(cmd_def, PLACE_AFTER_ID, False)
    control.isPromoted = True
    control.isPromotedByDefault = True

    for event_id, handler in ((PUSH_EVENT_ID, _on_push_event), (MAIN_TASK_EVENT_ID, _on_main_task)):
        try:
            app.unregisterCustomEvent(event_id)
        except:
            pass
        event = app.registerCustomEvent(event_id)
        futil.add_handler(event, handler)
        _custom_events.append(event_id)
    # The palette follows the document in front: Settings reads that document's bodies and setups.
    global _document_handler
    _document_handler = futil.add_handler(app.documentActivated, _on_document_activated)
    _files.start()
    _start_theme_watch()


def stop() -> None:
    # First: the theme watch posts to the main-thread event unregistered below.
    _theme_stop.set()
    app = adsk.core.Application.get()
    ui = app.userInterface
    global _document_handler
    if _document_handler is not None:
        try:
            app.documentActivated.remove(_document_handler)
        except:
            pass
        _document_handler = None
    cmd_def = ui.commandDefinitions.itemById(CMD_ID)
    if cmd_def:
        cmd_def.deleteMe()
    palette = ui.palettes.itemById(PALETTE_ID)
    if palette:
        palette.deleteMe()
    for event_id in _custom_events:
        try:
            app.unregisterCustomEvent(event_id)
        except:
            pass
    _custom_events.clear()
    _files.stop()
    if _sign_in_wait is not None:
        _sign_in_wait.cancel()
    # A worker waiting on the main thread would wait forever: the event that runs its task is gone.
    _waiters.release_all()
    _main_tasks.clear()


def _on_command_created(args: adsk.core.CommandCreatedEventArgs) -> None:
    ui = adsk.core.Application.get().userInterface
    palette = ui.palettes.itemById(PALETTE_ID)
    if palette is None:
        palette = ui.palettes.add(
            PALETTE_ID, PALETTE_NAME, _get_palette_url(),
            True,   # isVisible
            False,  # showCloseButton — the page has its own × (`close_palette`)
            True,   # isResizable
            # Created at its smallest: on macOS the size it is made at is as small as it can be
            # dragged (setMinimumSize answers False there), so it is grown below instead.
            PALETTE_MIN_WIDTH, PALETTE_MIN_HEIGHT,
            True,   # useNewWebBrowser — REQUIRED for the window.adsk bridge
        )
        # The bridge first: nothing after it may leave the page talking to no one.
        futil.add_handler(palette.incomingFromHTML, _on_html_event, local_handlers=_local_handlers)
        futil.add_handler(palette.closed, _on_palette_closed, local_handlers=_local_handlers)
        palette.dockingState = adsk.core.PaletteDockingStates.PaletteDockStateFloating
        try:
            # (setMaximumSize(0, 0) raises, despite the docs.)
            # Opens on Settings: narrow, beside the Fusion canvas (`palette_width` widens it for Plan).
            _resize(palette, PALETTE_NARROW_WIDTH, PALETTE_HEIGHT)
            # Clear of the screen's corner, where the macOS menu bar hides its title bar.
            palette.setPosition(PALETTE_LEFT, PALETTE_TOP)
        except Exception as e:  # sizing is cosmetic: never fail opening over it
            gutil.log(f'palette sizing: {e}')
        _restore_if_squashed(palette)
    else:
        # Built since it was opened on the page saying how: the app now, without restarting.
        from toolpathplanner_lib import palette_page
        if palette_page.showing_not_built(palette.htmlFileURL):
            url = _get_palette_url()
            if not palette_page.showing_not_built(url):
                palette.htmlFileURL = url
        palette.isVisible = True
        _restore_if_squashed(palette)
        # The button pressed again: setups and bodies may have changed in Fusion meanwhile, saved or
        # not. The page reads them again (`useFusionAgain`).
        try:
            _send('shown', {})
        except Exception:  # noqa: BLE001 — showing the palette must never fail over it
            _log(f'shown push error:\n{traceback.format_exc()}')
    args.command.isAutoExecute = True


def _restore_if_squashed(palette: adsk.core.Palette) -> None:
    """Float a palette left too small to use (docked to a sliver, say) at its own size, so the
    toolbar button always brings it back where it can be seen."""
    from toolpathplanner_lib.palette_size import squashed
    try:
        if squashed(palette.width, palette.height, PALETTE_MIN_WIDTH, PALETTE_MIN_HEIGHT):
            palette.dockingState = adsk.core.PaletteDockingStates.PaletteDockStateFloating
            _resize(palette, PALETTE_WIDTH, PALETTE_HEIGHT)
            palette.setPosition(PALETTE_LEFT, PALETTE_TOP)
    except Exception as e:  # sizing is cosmetic: never fail opening over it
        gutil.log(f'palette sizing: {e}')


def _get_palette_url() -> str:
    """The built palette, or until it is built (a fresh clone), the page saying how
    (`palette_page`). Fusion's theme from the first paint: no light page turning dark."""
    from toolpathplanner_lib import palette_page
    addin_root = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..'))
    return palette_page.palette_url(addin_root, 'dark' if _fusion_dark() else 'light')


# --- Fusion's theme -----------------------------------------------------------

def _fusion_dark() -> bool:
    """Whether Fusion is dark now (main thread), kept as what the palette was told."""
    global _last_dark
    try:
        _last_dark = fusion_theme.read_dark()
    except Exception:
        _log(f'theme read failed:\n{traceback.format_exc()}')
        _last_dark = False
    return _last_dark


def _start_theme_watch() -> None:
    """Ask Fusion's theme again every few seconds — it raises no event — and tell the palette when
    it changed. The asking is on the main thread, where Fusion's preferences are read."""
    _theme_stop.clear()

    def check() -> None:
        before = _last_dark
        palette = adsk.core.Application.get().userInterface.palettes.itemById(PALETTE_ID)
        if palette is None or not palette.isVisible:
            return
        dark = _fusion_dark()
        if dark != before:
            _send('theme', {'dark': dark})

    def watch() -> None:
        while not _theme_stop.wait(fusion_theme.THEME_CHECK_S):
            _later(check)

    threading.Thread(target=watch, name='toolpath-theme-watch', daemon=True).start()


def _on_palette_closed(args: adsk.core.UserInterfaceGeneralEventArgs) -> None:
    # The palette is hidden, not deleted; its handlers stay so reopening keeps the session.
    pass


# --- routing ----------------------------------------------------------------

def _on_html_event(args: adsk.core.HTMLEventArgs) -> None:
    try:
        action = args.action
        if action == 'response':
            args.returnData = '{}'
            return
        data = json.loads(args.data or '{}')
        handler = _handlers.get(action)
        if handler is None:
            args.returnData = json.dumps({'error': f'Unknown action: {action}'})
            return
        began = time.time()
        try:
            args.returnData = json.dumps(handler(data))
        except ValueError as e:  # a refusal meant for the person
            args.returnData = json.dumps({'error': str(e)})
        finally:
            # Each request holds Fusion's main thread, and the palette's other requests wait
            # behind it: any that takes long enough to feel goes into timings.log.
            took = time.time() - began
            if took >= REQUEST_LOGGED_S and action != 'log':
                _timing(timings.line('request', action, took))
    except:
        _log(f'_on_html_event error:\n{traceback.format_exc()}')
        args.returnData = json.dumps({'error': 'Internal error: see the Text Commands window'})


def _send(action: str, payload: Any) -> None:
    palette = adsk.core.Application.get().userInterface.palettes.itemById(PALETTE_ID)
    if palette:
        palette.sendInfoToHTML(action, json.dumps(payload))


def _on_document_activated(args: adsk.core.DocumentEventArgs) -> None:
    """Another document came to the front: the palette reads it again (its bodies and setups)."""
    try:
        _send('document', {'name': args.document.name if args.document else None})
    except:
        _log(f'document push error:\n{traceback.format_exc()}')


def _on_push_event(args: adsk.core.CustomEventArgs) -> None:
    try:
        event = json.loads(args.additionalInfo)
        # A push other than a job's event (`_push_from_any_thread`).
        if 'pushAction' in event:
            _send(event['pushAction'], event['data'])
        else:
            _send('job', event)
    except:
        _log(f'push error:\n{traceback.format_exc()}')


def _on_main_task(args: adsk.core.CustomEventArgs) -> None:
    task = _main_tasks.pop(args.additionalInfo, None)
    if task:
        task()


def _main_task(kind: str, key: str, fn: Callable[[], Any], then: Callable[[Any], None] | None = None) -> str:
    """Run `fn` on the main thread right after this request returns, reporting as a job. `then`
    gets its result (to start an Engine job, say) instead of a `done` event."""
    job = uuid.uuid4().hex[:12]
    base = {'job': job, 'kind': kind, 'key': key, 'message': None, 'progress': None, 'result': None, 'error': None}

    def run() -> None:
        began = time.monotonic()
        try:
            result = fn()
            _timing(timings.line(kind, 'on the main thread', time.monotonic() - began))
        except Exception as e:
            if not isinstance(e, ValueError):
                _log(f'{kind} failed:\n{traceback.format_exc()}')
            _send('job', {**base, 'state': 'failed', 'error': describe_error(e)})
            return
        if then:
            then(result)
        else:
            _send('job', {**base, 'state': 'done', 'result': result})

    _main_tasks[job] = run
    _send('job', {**base, 'state': 'running'})
    adsk.core.Application.get().fireCustomEvent(MAIN_TASK_EVENT_ID, job)
    return job


def _resize(palette: adsk.core.Palette, width: int, height: int) -> None:
    """Size the palette and leave it free to be made smaller again, by the add-in or a drag.

    On macOS setSize also raises the palette's minimum to the size set (seen 2026-12-08: grown to
    1000 for Plan, a setSize back to 400 for Settings raised "width cannot be less than minimum
    width"). So the minimum is put back before and after. setSize answers False on macOS even when
    it takes effect; docked, the width may hold."""
    palette.setMinimumSize(PALETTE_MIN_WIDTH, PALETTE_MIN_HEIGHT)
    palette.setSize(width, height)
    palette.setMinimumSize(PALETTE_MIN_WIDTH, PALETTE_MIN_HEIGHT)


def _later(fn: Callable[[], None]) -> None:
    """Run `fn` on the main thread just after this request returns, with no job events."""
    key = uuid.uuid4().hex[:12]

    def run() -> None:
        try:
            fn()
        except Exception:
            _log(f'main-thread task failed:\n{traceback.format_exc()}')

    _main_tasks[key] = run
    adsk.core.Application.get().fireCustomEvent(MAIN_TASK_EVENT_ID, key)


# --- helpers ----------------------------------------------------------------

def _settings() -> settings_mod.Settings:
    return settings_mod.load()


def _engine() -> settings_mod.Engine:
    """The Engine config.json names (read each time: a tester may point it elsewhere)."""
    return settings_mod.engine()


def _public_settings(s: settings_mod.Settings | None = None) -> dict:
    return (s or _settings()).public_view(_engine())


def _client() -> engine_api.Client:
    engine = _engine()
    signed = _settings().sign_in_for(engine)
    if not signed:
        raise ValueError('Sign in to Toolpath in Connection first')
    return engine_api.Client(signed.api_key, engine.api_url)


def _engine_job(client: engine_api.Client, job: Callable[[Any], Any]) -> Callable[[Any], Any]:
    """`job`, which calls the Engine with `client`: where the Engine refuses its key (401: the
    person signed in on another computer, left the team, or an admin revoked the app), the key is
    forgotten, the palette told (`signed_out`, back to Connection) and the job fails saying so."""
    def run(progress):
        try:
            return job(progress)
        except Exception as e:
            # A key a newer sign-in already replaced: that one is still good, the error stands.
            if not sign_in.unauthorized(e) or not _signed_out(client.api_key):
                raise
            raise sign_in.SignedOut() from None
    return run


def _signed_out(api_key: str) -> bool:
    """Forget `api_key`, which the Engine refused, and tell the palette; whether it was still kept.
    Another job refused it first: it was forgotten, and its palette told, then."""
    with _settings_lock:
        s, kept = settings_mod.forget_key(_settings(), api_key)
        if not kept:
            return api_key in _forgotten_keys
        settings_mod.save(s)
        _forgotten_keys.add(api_key)
    _log('Toolpath refused the API key: signed out')
    _push_from_any_thread('signed_out', {'settings': _public_settings(s), 'message': sign_in.SIGNED_OUT})
    return True


def _cache(key: str) -> PartCache:
    return PartCache(_cache_root, key)


def _part_files(cache: PartCache) -> dict:
    """URLs the palette reads a part's cached files from."""
    def url(*names: str) -> str | None:
        return _files.url(cache.url_path(*names)) if cache.has(*names) else None
    source = cache.read_json(PartCache.SOURCE) or {}
    return {
        'key': cache.key,
        'name': (source.get('body') or {}).get('name'),
        'token': (source.get('body') or {}).get('token'),
        'document': (source.get('document') or {}).get('name'),
        'engine': cache.read_json(PartCache.ENGINE),
        'report': url(PartCache.REPORT),
        'mesh': url(PartCache.MESH),
        'sheets': url(PartCache.SHEETS),
        'draft': cache.read_json(PartCache.DRAFT),
        'plans': _plans_of(cache),
    }


def _plans_of(cache: PartCache) -> list:
    out = []
    for plan_id in cache.plan_ids():
        out.append({
            'planId': plan_id,
            'plan': _files.url(cache.url_path('plans', plan_id, 'plan.json')),
            'request': _files.url(cache.url_path('plans', plan_id, 'request.json')),
            'cam': cache.has('plans', plan_id, 'cam-export.zip'),
            # What Review draws of its toolpaths, once calculated: the actions' times and each one's
            # path file, named in it, under `toolpathFiles`.
            'toolpaths': (_files.url(cache.url_path('plans', plan_id, 'toolpaths.json'))
                          if cache.has('plans', plan_id, 'toolpaths.json') else None),
            'toolpathFiles': _files.url(cache.url_path('plans', plan_id, 'toolpaths')) + '/',
            'meta': cache.read_json('plans', plan_id, 'meta.json'),
        })
    return out


# --- request handlers -------------------------------------------------------

def _handle_get_state(data: dict) -> dict:
    from toolpathplanner_lib import fusion_part
    return {
        'settings': _public_settings(),
        # Only the body Settings starts on: listing every body was slow in large assemblies.
        'bodies': fusion_part.preselected_body(),
        'selectedBody': fusion_part.selected_body_token(),
        'jobs': _runner.running(),
        'dark': _fusion_dark(),
    }


def _handle_sign_out(data: dict) -> dict:
    """Forget the Engine's key and who signed in."""
    with _settings_lock:
        s = settings_mod.signed_out(_settings(), _engine())
        settings_mod.save(s)
    return {'settings': _public_settings(s)}


def _handle_sign_in(data: dict) -> dict:
    """Sign in with Toolpath (sign_in.py) to the Engine config.json names: a `sign_in` job that
    opens the browser at its Portal and waits for it on a worker thread. Its result is the
    settings with the new key, or `{'cancelled': True}`."""
    global _sign_in_wait
    engine = _engine()
    if _sign_in_wait is not None:
        _sign_in_wait.cancel()
    wait = _sign_in_wait = sign_in.Loopback()

    def job(progress):
        global _sign_in_wait
        try:
            progress('Waiting for Toolpath’s sign-in in your browser…', None)
            api_key, account = sign_in.sign_in(engine.portal_url, engine.client_id, webbrowser.open, wait)
        except sign_in.SignInError as e:
            if e.cancelled:
                return {'cancelled': True}
            raise
        finally:
            if _sign_in_wait is wait:
                _sign_in_wait = None
        with _settings_lock:
            s = settings_mod.signed_in(_settings(), engine, api_key, account)
            settings_mod.save(s)
        _log(f'signed in to Toolpath ({engine.api_url}) for organization {account.org_id}')
        return {'settings': _public_settings(s)}

    # Each sign-in its own job: one started while another waits replaces it.
    return {'job': _runner.start('sign_in', uuid.uuid4().hex[:12], job)}


def _handle_cancel_sign_in(data: dict) -> dict:
    """Stop waiting for the browser: the sign-in's job ends `{'cancelled': True}`."""
    if _sign_in_wait is not None:
        _sign_in_wait.cancel()
    return {'ok': True}


# The width the palette had on Plan or Review, which it goes back to when it leaves Settings again.
_wide_width: int | None = None


def _handle_palette_width(data: dict) -> dict:
    """Narrow on Settings, wide on Plan and Review: resized just after this request returns."""
    mode = data.get('mode')
    if mode not in ('narrow', 'wide'):
        raise ValueError(f'No palette width {mode!r}')

    where = data.get('screen')

    def resize() -> None:
        global _wide_width
        from toolpathplanner_lib.palette_size import placed_left, screen_in_palette_units, width_for
        palette = adsk.core.Application.get().userInterface.palettes.itemById(PALETTE_ID)
        if palette is None:
            return
        width, _wide_width = width_for(mode, palette.width, _wide_width, PALETTE_NARROW_WIDTH, PALETTE_WIDTH)
        if width is None:
            return
        floating = palette.dockingState == adsk.core.PaletteDockingStates.PaletteDockStateFloating
        screen = screen_in_palette_units(palette.left, palette.width, where) if floating else None
        if screen is None:
            _resize(palette, width, palette.height)
            return
        # The side nearer the screen's edge stays, and it stays on the screen; moved first when it
        # moves left, so it is never past the screen's edge between the two.
        left = placed_left(palette.left, palette.width, width, *screen)
        top = palette.top
        if left < palette.left:
            palette.setPosition(left, top)
            _resize(palette, width, palette.height)
        else:
            _resize(palette, width, palette.height)
            if left != palette.left:
                palette.setPosition(left, top)

    _later(resize)
    return {'ok': True}


def _handle_close_palette(data: dict) -> dict:
    """The page's × : hide the palette, as Fusion's own close button did (kept, so reopening it
    keeps the session). Hidden just after this request returns, not while the page waits on it."""
    def hide() -> None:
        palette = adsk.core.Application.get().userInterface.palettes.itemById(PALETTE_ID)
        if palette is not None:
            palette.isVisible = False

    _later(hide)
    return {'ok': True}


def _handle_navigation(data: dict) -> dict:
    from toolpathplanner_lib import navigation
    return {'navigation': navigation.read_navigation()}


def _handle_list_bodies(data: dict) -> dict:
    from toolpathplanner_lib import fusion_part
    return {'bodies': fusion_part.list_bodies(), 'selectedBody': fusion_part.selected_body_token()}


def _handle_open_part(data: dict) -> dict:
    """Export the body (main thread), then upload + analyze it (worker) unless cached."""
    from toolpathplanner_lib import fusion_part
    token = data['token']
    env = _engine().name
    client = _client()  # refuse before exporting when there's no key

    def export() -> PartCache:
        return fusion_part.export_body(token, _cache_root, env)

    def then(cache: PartCache) -> None:
        def job(progress):
            engine_jobs.prepare_part(client, cache, engine_api.download, progress)
            return _part_files(cache)
        _runner.start('prepare', cache.key, _engine_job(client, job))

    return {'job': _main_task('export', token, export, then)}


def _handle_pick_body(data: dict) -> dict:
    """Have the user click a body in the Fusion view (main thread, from the custom event): the job's
    result is its row, or None for Esc. `purpose` says which pick it answers (`part`, `stock`)."""
    from toolpathplanner_lib import fusion_part
    purpose = data.get('purpose') or 'part'
    prompt = 'Select the stock body' if purpose == 'stock' else 'Select the part body'
    return {'job': _main_task('pick', purpose, lambda: fusion_part.pick_body(prompt))}


def _handle_cancel_pick(data: dict) -> dict:
    """End the body pick Fusion is waiting on, as Esc would (its job then answers no pick)."""
    from toolpathplanner_lib import fusion_part
    return {'cancelled': fusion_part.cancel_pick()}


def _handle_part_files(data: dict) -> dict:
    return _part_files(_cache(data['key']))


def _handle_save_draft(data: dict) -> dict:
    cache = _cache(data['key'])
    cache.write_json(data['draft'], PartCache.DRAFT)
    return {'ok': True}


def _libraries_folder() -> str:
    return os.path.join(os.path.dirname(_cache_root), 'libraries')


def _write_libraries(libraries: list) -> dict:
    """Write the crib's Fusion libraries out as Fusion's JSON (main thread), for upload:
    `{url: {path, name}}`. Only here are a library's tools read."""
    from toolpathplanner_lib import fusion_context
    folder = os.path.join(_libraries_folder(), 'files')
    return {lib['url']: {'path': fusion_context.write_library(lib['url'], folder), 'name': lib['name']} for lib in libraries}


def _handle_plan(data: dict) -> dict:
    """Plan the part, the crib's Fusion libraries sent with it: write them out (main thread), then
    send and plan (worker). With `toolpaths` (Confirm plan), the part is planned with its toolpaths
    in one request, as quoting plans it, for Review to draw and Load in Fusion to load: the part's
    files are sent as soon as the plan is made, for Review to open on while they are calculated. With `auto`
    (Toolpath's own plan, which Auto plan and Auto folders read) the job is an `autoplan`, not a
    `plan`: one of each runs at a time, so it never stands in for the user's Confirm plan."""
    cache, client = _cache(data['key']), _client()
    kind = 'autoplan' if data.get('auto') else 'plan'
    store = os.path.join(_libraries_folder(), f'{_engine().name}.json')

    def then(files: dict) -> None:
        def job(progress):
            download = engine_api.download if data.get('toolpaths') else None
            # Review opens on the plan as soon as it is made, its toolpaths still being calculated.
            on_plan = (lambda plan_id: progress(engine_jobs.CALCULATING, None, {'files': _part_files(cache)})) \
                if download else None
            out = engine_jobs.plan_with_libraries(
                client, cache, data['request'], files, store, progress, data.get('meta'), download, on_plan)
            return {**out, 'files': _part_files(cache)}
        _runner.start(kind, cache.key, _engine_job(client, job))

    return {'job': _main_task(kind, cache.key, lambda: _write_libraries(data.get('libraries') or []), then)}


def _handle_add_directions(data: dict) -> dict:
    """Analyze the part from the directions of setups and frames made facing ones Toolpath has not
    analyzed (`engine_jobs.add_directions`): billed, so the palette asks only as an edit makes one.
    The done event carries the part's files."""
    cache, client = _cache(data['key']), _client()

    def job(progress):
        out = engine_jobs.add_directions(client, cache, data['directions'], engine_api.download, progress)
        return {**out, 'files': _part_files(cache)}
    # Each ask its own job, run after any other analysis of the part's: never one already running,
    # which would drop these directions.
    return {'job': _runner.start('directions', cache.key, _engine_job(client, job), queue=True)}


def _handle_add_tilt(data: dict) -> dict:
    """Analyze the part at a 3+2 setup's tilt (`engine_jobs.add_tilt`): billed, so the palette asks
    only as an edit needs it. The done event carries the part's files and whether the report was
    read for the tilt already (`covered`)."""
    cache, client = _cache(data['key']), _client()

    def job(progress):
        out = engine_jobs.add_tilt(client, cache, float(data['maxTiltDeg']), engine_api.download, progress)
        return {**out, 'files': _part_files(cache)}
    return {'job': _runner.start('tilt', cache.key, _engine_job(client, job))}


def _on_main_and_wait(fn: Callable[[], Any]) -> Any:
    """From a worker thread: run `fn` on the main thread (the Fusion API is main-thread only) and
    wait for it, answering what it answered or raising what it raised (`main_thread`)."""
    def post(task: str, run: Callable[[], None]) -> None:
        _main_tasks[task] = run
        adsk.core.Application.get().fireCustomEvent(MAIN_TASK_EVENT_ID, task)
    return main_thread.run_on_main(post, fn, _waiters)


def _handle_fusion_context(data: dict) -> dict:
    """What Settings shows but the tool libraries: the body's material and setups, the machines,
    and every setup in the document, the other parts' too, which stay listed once a part is open."""
    from toolpathplanner_lib import fusion_context, fusion_part
    return {
        **fusion_context.part_context(_cache(data['key'])),
        'documentSetups': fusion_context.document_setups(fusion_part._design()),
    }


def _handle_body_context(data: dict) -> dict:
    """A body chosen in Settings, before it is analyzed: its Fusion material, the setups holding it,
    and the draft kept for it where it was opened before."""
    from toolpathplanner_lib import fusion_context, fusion_part
    body = fusion_part.body_by_token(data['token'])
    cache = fusion_part.kept_cache(body, _cache_root, _engine().name)
    return {
        **fusion_context.body_context(body),
        # Opened before: the draft kept for it, so Settings starts from what it said.
        'draft': cache.read_json(PartCache.DRAFT) if cache else None,
        'reached': engine_jobs.reached(cache),
    }


def _handle_document_setups(data: dict) -> dict:
    """The user's own milling setups in the open design and the bodies each machines, for Settings
    to tick before any body is chosen."""
    from toolpathplanner_lib import fusion_context, fusion_part
    return {'setups': fusion_context.document_setups(fusion_part._design())}


def _handle_tool_libraries(data: dict) -> dict:
    """Each tool-library location's top level, for Settings."""
    from toolpathplanner_lib import fusion_context
    return {'locations': fusion_context.tool_libraries()}


def _handle_library_index(data: dict) -> dict:
    """Every tool library in one location, names only, for Settings' library list. Local from its
    files; with `refresh`, listed through Fusion (minutes, on the main thread) and kept. Else Hub
    and Cloud are read from Fusion's copy on disk, a `library_index` job (`cached_library_index`)."""
    from toolpathplanner_lib import fusion_context
    place, refresh = data['place'], bool(data.get('refresh'))
    if place == 'Local' or refresh:
        return fusion_context.kept_library_index(place, _libraries_folder(), refresh)
    # The few names only Fusion knows, on the main thread (a second the first time for Cloud).
    ids = fusion_context.library_cache_ids(place)

    def read(progress) -> dict:
        index = fusion_context.cached_library_index(place, ids, _libraries_folder())
        if index.get('cacheProblem'):
            _log(f"{place} libraries asked of Fusion: its copy can't be read ({index['cacheProblem']})")
        return index
    return {'job': _runner.start('library_index', place, read)}


def _rules_folder() -> str:
    return os.path.join(os.path.dirname(_cache_root), 'rules')


def _handle_rule_sets(data: dict) -> dict:
    """The user's rule sets as last kept; `sets` is None where none were kept yet."""
    from toolpathplanner_lib import rule_sets
    return {'sets': rule_sets.read_sets(_rules_folder())}


def _handle_save_rule_sets(data: dict) -> dict:
    from toolpathplanner_lib import rule_sets
    rule_sets.write_sets(_rules_folder(), data['sets'])
    return {'ok': True}


def _handle_import_rule_file(data: dict) -> dict:
    """Fusion's open dialog for a rule-set file (main thread, from the custom event, API-5): the
    job's result is its name and text, or None where the user cancelled."""
    from toolpathplanner_lib import rule_sets
    return {'job': _main_task('rule_file', 'import', rule_sets.open_rule_file)}


def _handle_export_rule_file(data: dict) -> dict:
    """Fusion's save dialog for a rule-set file, then the file written (main thread): the job's
    result is its name, or None where the user cancelled."""
    from toolpathplanner_lib import rule_sets
    name, text = data['fileName'], data['text']
    return {'job': _main_task('rule_file', 'export', lambda: rule_sets.save_rule_file(name, text))}


def _handle_library_folder(data: dict) -> dict:
    """A tool-library folder opened in Settings: its libraries and folders."""
    from toolpathplanner_lib import fusion_context
    return fusion_context.library_folder(data['url'])


def _handle_generate(data: dict) -> dict:
    """Generate CAM: calculate toolpaths (worker) and load them into the document (main thread
    again). On `planId`, a plan already made of the draft as it stands; else plan first, writing the
    crib's Fusion libraries out (main thread) and sending them."""
    from toolpathplanner_lib import fusion_part
    cache, client = _cache(data['key']), _client()
    store = os.path.join(_libraries_folder(), f'{_engine().name}.json')
    use_setups = bool(data.get('useSetups'))
    layout = data.get('layout')
    plan_id = data.get('planId')
    # Operations Review left unticked: calculated with the rest, not loaded.
    leave_out = data.get('leaveOut') or None
    # The user's setups Settings left unticked: nothing goes into them.
    left_out_setups = data.get('leftOutSetups') or []

    def write() -> dict:
        return {} if plan_id else _write_libraries(data.get('libraries') or [])

    def then(files: dict) -> None:
        def job(progress):
            out = engine_jobs.generate(
                client, cache, data.get('request'), files, store, engine_api.download,
                lambda planned: _on_main_and_wait(lambda: _timed_load(
                    lambda stages: fusion_part.load_cam(
                        cache, planned, use_setups, layout, leave_out, left_out_setups, stages))),
                progress, data.get('meta'), plan_id,
            )
            return {**out, 'files': _part_files(cache)}
        _runner.start('generate', cache.key, _engine_job(client, job))

    return {'job': _main_task('generate', cache.key, write, then)}


def _timed_load(load: Callable[[Callable[[str], None]], Any]) -> Any:
    """`load(stages)`, its stages timed into timings.log as `load` (Load in Fusion's own stage is
    one line there, and Fusion's import is most of it)."""
    clock = timings.StageClock('load', _timing)
    try:
        out = load(clock.progress)
    except BaseException:
        clock.end('failed')
        raise
    clock.end()
    return out


def _handle_load_cam(data: dict) -> dict:
    from toolpathplanner_lib import fusion_part
    cache, plan_id = _cache(data['key']), data['planId']
    return {'job': _main_task('load', cache.key, lambda: fusion_part.load_cam(cache, plan_id))}


def _handle_log(data: dict) -> dict:
    """The palette's own diagnostics (errors, WebGL support), kept in palette.log beside the part
    cache: the Fusion MCP screenshots the canvas, not palettes, so this is how a session sees them."""
    if data.get('level') == 'timing':
        # The palette's own stages (reading the part, building its views), with the add-in's.
        _timing(timings.line('palette', str(data.get('message', ''))[:200], float(data.get('seconds') or 0)))
        return {'ok': True}
    line = f"{data.get('level', 'info')}: {data.get('message', '')}"
    os.makedirs(os.path.dirname(_cache_root), exist_ok=True)
    with open(os.path.join(os.path.dirname(_cache_root), 'palette.log'), 'a', encoding='utf-8') as f:
        f.write(line[:4000] + '\n')
    return {'ok': True}


def request_click(label: str) -> None:
    """Dev aid, called from an MCP script: have the palette click the button labelled `label`."""
    _send('dev_click', {'label': label})


def request_snapshot() -> str:
    """Dev aid, called from an MCP script: ask the palette for its 3D view and a text outline. They
    land in palette-snapshot.png / .txt beside palette.log (see app/src/backend/snapshot.tsx)."""
    _send('snapshot', {})
    return os.path.dirname(_cache_root)


def _handle_snapshot_result(data: dict) -> dict:
    import base64
    folder = os.path.dirname(_cache_root)
    png = data.get('png')
    if png:
        with open(os.path.join(folder, 'palette-snapshot.png'), 'wb') as f:
            f.write(base64.b64decode(png))
    with open(os.path.join(folder, 'palette-snapshot.txt'), 'w', encoding='utf-8') as f:
        f.write(f"size {data.get('size')}; 3d view {'captured' if png else 'not shown'}\n\n{data.get('text', '')}")
    return {'ok': True}


_handlers: dict[str, Callable[[dict], Any]] = {
    'log': _handle_log,
    'snapshot_result': _handle_snapshot_result,
    'get_state': _handle_get_state,
    'sign_out': _handle_sign_out,
    'sign_in': _handle_sign_in,
    'cancel_sign_in': _handle_cancel_sign_in,
    'list_bodies': _handle_list_bodies,
    'navigation': _handle_navigation,
    'palette_width': _handle_palette_width,
    'close_palette': _handle_close_palette,
    'fusion_context': _handle_fusion_context,
    'body_context': _handle_body_context,
    'document_setups': _handle_document_setups,
    'generate': _handle_generate,
    'library_folder': _handle_library_folder,
    'rule_sets': _handle_rule_sets,
    'save_rule_sets': _handle_save_rule_sets,
    'import_rule_file': _handle_import_rule_file,
    'export_rule_file': _handle_export_rule_file,
    'library_index': _handle_library_index,
    'tool_libraries': _handle_tool_libraries,
    'open_part': _handle_open_part,
    'pick_body': _handle_pick_body,
    'cancel_pick': _handle_cancel_pick,
    'part_files': _handle_part_files,
    'save_draft': _handle_save_draft,
    'plan': _handle_plan,
    'add_directions': _handle_add_directions,
    'add_tilt': _handle_add_tilt,
    'load_cam': _handle_load_cam,
}

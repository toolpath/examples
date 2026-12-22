"""Background jobs and the events they post back to the palette.

A job is a function run on a daemon thread. It reports through `post(event)`, which in Fusion
is `app.fireCustomEvent` (the one Fusion call that is safe off the main thread); the custom
event's handler, on the main thread, forwards the event to the palette. Tests pass a list's
`append`.

Event shape (also `app/src/backend/types.ts`):
    {"job": id, "kind": "prepare" | "plan" | ..., "key": part key,
     "state": "running" | "done" | "failed",
     "message": str | None, "progress": 0..1 | None, "result": {...} | None, "error": str | None}

A running event's `result` is what the job has to show before it ends, where it has some (Confirm
plan's files once its plan is made, its toolpaths still to come); else None.

One job per (kind, key) at a time: starting a second while one runs returns the running one's id;
one started to `queue` is its own job always, which waits its turn as its function does.

No `adsk` imports.
"""

from __future__ import annotations

import threading
import traceback
import uuid
from typing import Any, Callable, Optional

from .timings import StageClock, Write

Json = Any
Post = Callable[[Json], None]


def describe_error(e: BaseException) -> str:
    """What the palette shows for a failed job: the Engine's own words where it gave some."""
    text = str(e).strip()
    return text or e.__class__.__name__


class JobRunner:
    def __init__(self, post: Post, log: Callable[[str], None] = lambda s: None,
                 timing: Write = lambda s: None) -> None:
        self._post = post
        self._log = log
        # Each job's stages, timed from its progress messages (`timings.StageClock`).
        self._timing = timing
        self._lock = threading.Lock()
        self._running: dict[tuple[str, str], str] = {}

    def running(self) -> list[dict]:
        with self._lock:
            # A queued job's slot is its key and id (`start`): its key is the part's.
            return [{'job': j, 'kind': k, 'key': slot.split('#')[0]} for (k, slot), j in self._running.items()]

    def start(self, kind: str, key: str, fn: Callable[[Callable[[str, Optional[float]], None]], Json],
              queue: bool = False) -> str:
        """Run `fn(progress)` on a thread; its return value is the done event's `result`.
        `progress(message, fraction, result=None)`: `result`, where given, rides on that event.
        Where `queue`, never the running job of its kind and key: a job of its own."""
        with self._lock:
            existing = self._running.get((kind, key))
            if existing and not queue:
                return existing
            job_id = uuid.uuid4().hex[:12]
            slot = (kind, f'{key}#{job_id}') if existing else (kind, key)
            self._running[slot] = job_id

        def event(state: str, **fields: Any) -> Json:
            base = {'job': job_id, 'kind': kind, 'key': key, 'state': state,
                    'message': None, 'progress': None, 'result': None, 'error': None}
            base.update(fields)
            return base

        clock = StageClock(kind, self._timing)

        def progress(message: str, fraction: Optional[float], result: Json = None) -> None:
            clock.progress(message)
            self._post(event('running', message=message, progress=fraction, result=result))

        def body() -> None:
            try:
                result = fn(progress)
            except BaseException as e:  # noqa: BLE001 — every failure must reach the palette
                clock.end('failed')
                self._log(f'{kind} job failed:\n{traceback.format_exc()}')
                with self._lock:
                    self._running.pop(slot, None)
                self._post(event('failed', error=describe_error(e)))
                return
            clock.end()
            with self._lock:
                self._running.pop(slot, None)
            self._post(event('done', result=result))

        self._post(event('running'))
        threading.Thread(target=body, name=f'tss-{kind}', daemon=True).start()
        return job_id

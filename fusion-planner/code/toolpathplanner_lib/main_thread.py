"""Running work on Fusion's main thread from a worker and waiting for it, apart from Fusion: the
add-in posts the task (a custom event in `entry.py`), and a worker still waiting when the add-in
stops is released with an error rather than left waiting forever on an event nobody fires."""

from __future__ import annotations

import threading
import uuid
from typing import Any, Callable

STOPPED = 'The add-in was restarted while this ran: press the button again'


class Waiters:
    """The workers waiting on a main-thread task, each releasable when the add-in stops."""

    def __init__(self) -> None:
        self._cancels: dict[str, Callable[[], None]] = {}
        self._lock = threading.Lock()

    def add(self, task: str, cancel: Callable[[], None]) -> None:
        with self._lock:
            self._cancels[task] = cancel

    def remove(self, task: str) -> None:
        with self._lock:
            self._cancels.pop(task, None)

    def release_all(self) -> None:
        """Release every waiting worker with `STOPPED`."""
        with self._lock:
            cancels, self._cancels = list(self._cancels.values()), {}
        for cancel in cancels:
            cancel()


def run_on_main(post: Callable[[str, Callable[[], None]], None], fn: Callable[[], Any], waiters: Waiters) -> Any:
    """From a worker: have `post` run `fn` on the main thread, wait for it, and answer what it
    answered or raise what it raised; raise `STOPPED` if the add-in stops first."""
    done = threading.Event()
    out: dict = {}

    def run() -> None:
        if done.is_set():
            return
        try:
            out['value'] = fn()
        except Exception as e:  # noqa: BLE001 - handed back to the waiting thread
            out['error'] = e
        finally:
            done.set()

    def cancel() -> None:
        out.setdefault('error', RuntimeError(STOPPED))
        done.set()

    task = uuid.uuid4().hex[:12]
    waiters.add(task, cancel)
    try:
        post(task, run)
        done.wait()
    finally:
        waiters.remove(task)
    if 'error' in out:
        raise out['error']
    return out.get('value')

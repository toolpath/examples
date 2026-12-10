"""How long each stage of the add-in's work takes, kept in `timings.log` beside the part cache so
a slow run can be read afterwards: one line per stage, `HH:MM:SS kind stage 12.3s`.

`StageClock` turns a job's progress messages into stages: a stage runs from its message until the
next different one, and the job's end closes the last. No `adsk` imports.
"""

from __future__ import annotations

import os
import threading
import time
from typing import Callable, Optional

Write = Callable[[str], None]

_lock = threading.Lock()


def file_writer(path: str) -> Write:
    """Append each line to `path`, whole, from any thread."""
    def write(line: str) -> None:
        with _lock:
            os.makedirs(os.path.dirname(path), exist_ok=True)
            with open(path, 'a', encoding='utf-8') as f:
                f.write(line + '\n')
    return write


def line(kind: str, stage: str, seconds: float, now: Optional[float] = None) -> str:
    stamp = time.strftime('%H:%M:%S', time.localtime(time.time() if now is None else now))
    return f'{stamp} {kind} {stage} {seconds:.1f}s'


class StageClock:
    """Times one job's stages from its progress messages."""

    def __init__(self, kind: str, write: Write, clock: Callable[[], float] = time.monotonic) -> None:
        self._kind = kind
        self._write = write
        self._clock = clock
        self._began = clock()
        self._stage: Optional[str] = None
        self._since = self._began

    def progress(self, message: Optional[str]) -> None:
        """A progress message: a new one ends the stage before it."""
        if not message or message == self._stage:
            return
        self._close()
        self._stage = message
        self._since = self._clock()

    def end(self, outcome: str = 'done') -> None:
        """The job ended: close its last stage and say how long it took in all."""
        self._close()
        self._stage = None
        self._write(line(self._kind, f'TOTAL ({outcome})', self._clock() - self._began))

    def _close(self) -> None:
        if self._stage is not None:
            self._write(line(self._kind, self._stage, self._clock() - self._since))

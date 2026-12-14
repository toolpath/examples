"""A worker waiting on Fusion's main thread gets the answer, the error, or — when the add-in stops
before the task runs — an error saying so, never a wait that lasts forever."""

from __future__ import annotations

import threading

import pytest

from toolpathplanner_lib.main_thread import STOPPED, Waiters, run_on_main


def test_the_main_threads_answer_comes_back():
    assert run_on_main(lambda task, run: run(), lambda: 42, Waiters()) == 42


def test_the_main_threads_error_is_raised_in_the_worker():
    def fails():
        raise ValueError('no body')

    with pytest.raises(ValueError, match='no body'):
        run_on_main(lambda task, run: run(), fails, Waiters())


def test_stopping_the_add_in_releases_a_worker_whose_task_never_runs():
    waiters = Waiters()
    posted = threading.Event()
    result: dict = {}

    def worker():
        try:
            run_on_main(lambda task, run: posted.set(), lambda: 'loaded', waiters)
        except RuntimeError as e:
            result['error'] = str(e)

    thread = threading.Thread(target=worker)
    thread.start()
    assert posted.wait(2)
    waiters.release_all()
    thread.join(2)
    assert not thread.is_alive()
    assert result == {'error': STOPPED}


def test_a_task_run_after_its_worker_was_released_does_nothing():
    waiters = Waiters()
    tasks: list = []
    ran: list = []

    def worker():
        with pytest.raises(RuntimeError):
            run_on_main(lambda task, run: tasks.append(run), lambda: ran.append('loaded'), waiters)

    thread = threading.Thread(target=worker)
    thread.start()
    while not tasks:
        pass
    waiters.release_all()
    thread.join(2)
    tasks[0]()
    assert ran == []

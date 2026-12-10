from toolpathplanner_lib.jobs import JobRunner
from toolpathplanner_lib.timings import StageClock


class Clock:
    def __init__(self):
        self.now = 0.0

    def __call__(self):
        return self.now


def stages(lines):
    return [line.split(' ', 1)[1] for line in lines]


class TestStageClock:
    def test_each_stage_runs_until_the_next_message_and_the_end_says_the_total(self):
        lines, clock = [], Clock()
        timer = StageClock('plan', lines.append, clock)
        timer.progress('Planning')
        clock.now = 24.0
        timer.progress('Downloading toolpaths')
        clock.now = 25.5
        timer.end()
        assert stages(lines) == ['plan Planning 24.0s', 'plan Downloading toolpaths 1.5s', 'plan TOTAL (done) 25.5s']

    def test_a_repeated_message_with_new_progress_is_one_stage(self):
        lines, clock = [], Clock()
        timer = StageClock('plan', lines.append, clock)
        timer.progress('Downloading toolpaths')
        clock.now = 1.0
        timer.progress('Downloading toolpaths')
        clock.now = 2.0
        timer.end('failed')
        assert stages(lines) == ['plan Downloading toolpaths 2.0s', 'plan TOTAL (failed) 2.0s']


class TestJobsAreTimed:
    def test_a_job_writes_its_stages(self):
        import threading
        lines, done = [], threading.Event()

        def post(event):
            if event['state'] != 'running':
                done.set()
        runner = JobRunner(post, timing=lines.append)

        def job(progress):
            progress('Analyzing', 0.5)
            return {}
        runner.start('prepare', 'k', job)
        assert done.wait(5)
        assert [line.split(' ')[1:3] for line in lines] == [['prepare', 'Analyzing'], ['prepare', 'TOTAL']]

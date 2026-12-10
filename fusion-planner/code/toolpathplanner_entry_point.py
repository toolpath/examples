from toolpathplanner_lib.fusion360utils import event_utils as futil
from toolpathplanner_lib.fusion360utils import general_utils as gutil
from toolpathplanner_commands import start as commands_start, stop as commands_stop


def run(context):
    gutil.log('ToolpathPlanner starting...', force_console=True)
    commands_start()


def stop(context):
    futil.clear_handlers()
    commands_stop()
    gutil.log('ToolpathPlanner stopped.', force_console=True)

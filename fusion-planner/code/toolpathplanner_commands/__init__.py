"""Command registry and toolbar tab/panel lifecycle.

`start()` finds Fusion's Milling › Setup panel and starts each command in it.
`stop()` takes the add-in's controls out again (and an older build's own tab).

The `testRunner` command is included unconditionally; it self-gates on
`config.json: enable_tests` inside its own `start()`, registering the
"Run Tests" button only when tests are enabled. That keeps the registry
list flat (no per-command branching here) while still respecting the
production / test split.
"""

import adsk.core

from .commandPalette import entry as commandPalette
from .testRunner import entry as testRunner
from .ids import WORKSPACE_ID, TAB_ID, PANEL_ID, OLD_TAB_ID

commands = [commandPalette, testRunner]


def start():
    app = adsk.core.Application.get()
    ui = app.userInterface

    workspace = ui.workspaces.itemById(WORKSPACE_ID)
    if workspace is None:
        # Target workspace isn't loaded yet. This happens for workspaces that
        # only register once a matching document type is opened (Drawings,
        # Electronics). Log and bail instead of crashing — user can restart
        # the add-in once the relevant workspace is active.
        return

    # Fusion's own Milling › Setup panel: the add-in adds its button there and owns nothing else.
    tab = workspace.toolbarTabs.itemById(TAB_ID)
    panel = tab.toolbarPanels.itemById(PANEL_ID) if tab else None
    if panel is None:
        return

    for command in commands:
        command.start(panel)


def stop():
    for command in commands:
        try:
            command.stop()
        except:
            pass

    try:
        app = adsk.core.Application.get()
        workspace = app.userInterface.workspaces.itemById(WORKSPACE_ID)
        if workspace is None:
            return
        # The panel is Fusion's: only the add-in's controls come out of it, never the panel.
        tab = workspace.toolbarTabs.itemById(TAB_ID)
        panel = tab.toolbarPanels.itemById(PANEL_ID) if tab else None
        if panel:
            for command in commands:
                control = panel.controls.itemById(getattr(command, 'CMD_ID', ''))
                if control:
                    control.deleteMe()
        # The add-in's own tab from before, where an older build left it.
        old = workspace.toolbarTabs.itemById(OLD_TAB_ID)
        if old:
            for i in reversed(range(old.toolbarPanels.count)):
                old.toolbarPanels.item(i).deleteMe()
            old.deleteMe()
    except:
        pass

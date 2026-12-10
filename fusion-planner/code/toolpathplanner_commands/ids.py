"""Single source of truth for every globally-unique UI identifier.

Every toolbar tab, panel, command definition, palette, and custom event ID
in this add-in is defined here once and imported everywhere else. Keeping
them in one place prevents two files from disagreeing about the same ID
(which silently breaks `start()`/`stop()` symmetry).
"""

ADDIN_NAME = 'ToolpathPlanner'
COMPANY_NAME = 'Toolpath'

# Workspace where the toolbar tab is registered. See ARCHITECTURE.md in the
# bootstrap for the workspace-ID table. Do not change without rerunning
# scaffold or explicitly reassigning all tab/panel placements.
WORKSPACE_ID = 'CAMEnvironment'

# Where the button goes: the Milling tab's Setup panel, beside Fusion's own New Setup, rather than
# a tab of the add-in's own (Paul, 2026-12-08). Fusion's ids, read from the running UI.
TAB_ID = 'MillingTab'
PANEL_ID = 'CAMJobPanel'
# Placed after New Setup in that panel.
PLACE_AFTER_ID = 'CreateSetupCmd'
# The add-in's own tab of older builds, taken away if a stop finds it.
OLD_TAB_ID = f'{COMPANY_NAME}_{ADDIN_NAME}_tab'

# Palette command.
CMD_ID = f'{COMPANY_NAME}_{ADDIN_NAME}_commandPalette'
# The button's label under the Toolpath logo, and the palette's title (Paul, 2026-12-08).
CMD_NAME = 'Toolpath Planner'
CMD_DESC = 'Plan parts with Toolpath in Fusion: folders, features and regions, then load the CAM.'

PALETTE_ID = f'{COMPANY_NAME}_{ADDIN_NAME}_palette'
PALETTE_NAME = 'Toolpath Planner'
# Plan Part needs room: folder tree, 3D view and right column side by side.
PALETTE_WIDTH = 1000
PALETTE_HEIGHT = 720
# Settings is narrow, so the Fusion canvas beside it stays free to pick bodies in; the palette opens
# at this width and widens to Plan's (PALETTE_WIDTH, or as the user last had it) on Next (Paul,
# 2026-12-08).
PALETTE_NARROW_WIDTH = 400
PALETTE_MIN_WIDTH = 380
PALETTE_MIN_HEIGHT = 360
# Where a floating palette opens, clear of the screen's corner (the macOS menu bar).
PALETTE_LEFT = 200
PALETTE_TOP = 120

# Custom events. PUSH carries job events from worker threads to the main thread (fireCustomEvent
# is the one Fusion call safe off it); MAIN_TASK runs slow Fusion work just after a palette request
# returns, so the palette isn't held while a STEP is written or CAM is built.
PUSH_EVENT_ID = f'{COMPANY_NAME}_{ADDIN_NAME}_pushEvent'
MAIN_TASK_EVENT_ID = f'{COMPANY_NAME}_{ADDIN_NAME}_mainTaskEvent'

# Attribute group used when tagging Fusion entities with add-in metadata.
ATTR_GROUP = ADDIN_NAME

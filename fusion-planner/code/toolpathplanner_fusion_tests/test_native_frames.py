"""A 3+2 setup Toolpath planned natively, loaded into Fusion itself as the palette lays it out: one
export setup, its second pass tilted to a tool frame of its own, made one Fusion setup named for the
plan's setup, the tilted pass's operation tool-oriented in a folder named for its frame, the rest in
the setup, in machining order (`fusion_part._lay_out`). In a setup the import makes, and in one of
the user's own. Each test in a document of its own, closed after it, as vibe-kit's
`fusion_tests/test_tool_frames.py` builds its exports.

Lengths are Fusion's cm, but where the export states mm.
"""

import json
import os
import shutil
import tempfile
import unittest
import zipfile

import adsk.cam
import adsk.core
import adsk.fusion

from toolpathplanner_lib import fusion_layout, fusion_part
from toolpathplanner_lib.tp_import import fusion, plan, step

app = adsk.core.Application.get()

# A 40 × 30 × 20 mm block from the origin, faced from 21 mm down to its top at 20.
BLOCK_CM = ([0, 0, 0], [4, 3, 2])
PART_WCS = {"origin": [0.0, 0.0, 0.0], "x_axis": [1.0, 0.0, 0.0], "z_axis": [0.0, 0.0, 1.0]}
# The block's +X side: the frame on its bottom edge there, x along the part's y, y the part's z.
SIDE = {"origin": [40.0, 0.0, 0.0], "x_axis": [0.0, 1.0, 0.0], "z_axis": [1.0, 0.0, 0.0]}
FACE_MILL = {
    "kind": "FlatEndmill",
    "name": "FlatSynth d19.0500 l42.8625",
    "geometry": {
        "diameter": 19.05, "bottom_diameter": 19.05, "flute_length": 42.8625, "flutes": 3,
        "length_below_holder": 42.8625, "shaft": [],
        "holder": [{"bottom_diameter": 25.4, "thickness": 50.8, "top_diameter": 25.4}],
    },
}
# The palette's layout of the plan's one setup (`holds.ts` `fusionLayoutOf`): named for the draft's
# setup, its frame on the +X side a folder; the top, its own direction, stays in the setup.
LAYOUT = {"setups": [{
    "setup": 0, "direction": [0.0, 0.0, 1.0], "name": "Setup 1",
    "folders": [{"name": "Frame 2", "direction": [1.0, 0.0, 0.0]}],
}]}


def new_design(test):
    """A fresh design document, closed unsaved when `test` ends."""
    doc = app.documents.add(adsk.core.DocumentTypes.FusionDesignDocumentType)
    test.addCleanup(doc.close, False)
    return adsk.fusion.Design.cast(doc.products.itemByProductType("DesignProductType"))


def box(component, lower, size):
    """A box body in `component`, from its corner `lower`, as a base feature."""
    center = adsk.core.Point3D.create(*(low + s / 2 for low, s in zip(lower, size)))
    obb = adsk.core.OrientedBoundingBox3D.create(
        center, adsk.core.Vector3D.create(1, 0, 0), adsk.core.Vector3D.create(0, 1, 0), *size
    )
    temp = adsk.fusion.TemporaryBRepManager.get().createBox(obb)
    feature = component.features.baseFeatures.add()
    feature.startEdit()
    try:
        component.bRepBodies.add(temp, feature)
    finally:
        feature.finishEdit()
    return feature.bodies.item(0)


def face_pass(outline, heights):
    """A face pass over `outline` at `heights`, mm in its frame."""
    return {
        "setup": 0, "intent": "FacingRough", "features": ["f"], "tool": "fm", "is_through": False,
        "axial_stock_to_leave": 0.0, "radial_stock_to_leave": 0.0, "tolerance": 0.0254,
        "heights": heights,
        "feeds": {"spindle_rpm": 5000.0, "cutting_feed_rate": 2900.0, "plunge_feed_rate": 2900.0,
                  "retract": {"kind": "Rapid"}},
        "leads": {}, "cut_direction": "Both",
        "tactic": {
            "family": "Face", "layers": 1, "outlines": [outline], "pass_angle_deg": 0.0,
            "pass_extension": 10.0, "side_extension": 0.0, "stepover": 16.0,
        },
    }


def top_pass():
    """The block's top faced from 21 mm, in the part's own WCS."""
    outline = {"is_closed": True, "z": 20.0, "vertexes": [[0, 0, 0], [40, 0, 0], [40, 30, 0], [0, 30, 0]]}
    return face_pass(outline, {"top": 21.0, "bottom": 20.0, "clearance": 26.0, "feed_distance": 0.5})


def side_pass():
    """The block's +X side faced from 1 mm off it, in SIDE's frame."""
    outline = {"is_closed": True, "z": 0.0, "vertexes": [[0, 0, 0], [30, 0, 0], [30, 20, 0], [0, 20, 0]]}
    return face_pass(outline, {"top": 1.0, "bottom": 0.0, "clearance": 6.0, "feed_distance": 0.5})


def export_of(test, body):
    """Toolpath's plan of a 3+2 setup along +Z as a CAM export: its top faced from the setup's own
    direction, then its +X side from a tool frame tilted 90° to it, then its top again; the body
    written as its part."""
    folder = tempfile.mkdtemp(prefix="tp-native-")
    test.addCleanup(shutil.rmtree, folder, True)
    part = os.path.join(folder, "part.step")
    step.export_body(body, part)
    job = {
        "format": 2,
        "units": {"length": "mm", "angle": "deg"},
        "part": {"step": "part.step"},
        "initial_stock": {"bounds": {"min": [0, 0, 0], "max": [41, 30, 21]}},
        "milling": {"is_calculated": False, "rapid_feed_rate": 5000.0,
                    "fixture_clearance": {"axial": 0.254, "radial": 1.27}},
        "tools": {"fm": FACE_MILL},
        "features": {"f": {"direction": [0, 0, 1], "type": "Face"}},
        "setups": [{"process": "Milling", "direction": [0.0, 0.0, 1.0], "wcs": PART_WCS}],
        "tool_frames": [
            {"direction": PART_WCS["z_axis"], "frame": PART_WCS},
            {"direction": SIDE["z_axis"], "frame": SIDE},
        ],
        "actions": [
            dict(top_pass(), tool_frame=0),
            dict(side_pass(), tool_frame=1),
            dict(top_pass(), tool_frame=0),
        ],
    }
    path = os.path.join(folder, "job.tp.artifact")
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("manifest.json", json.dumps({"artifact": "cam_export", "format_version": 2}))
        z.writestr("job.json", json.dumps(job))
        z.write(part, "part.step")
    export = plan.Plan(path)
    test.addCleanup(export.zip.close)
    return export


def cam(design):
    """The design's CAM product, made by showing Manufacture."""
    design.parentDocument.activate()
    app.userInterface.workspaces.itemById("CAMEnvironment").activate()
    return adsk.cam.CAM.cast(design.parentDocument.products.itemByProductType("CAMProductType"))


def browser(parent):
    """What `parent` (a setup or folder) holds, in the browser's order: an operation by its strategy,
    a folder as `(name, what it holds)`."""
    out = []
    children = parent.children
    for i in range(children.count):
        item = children.item(i)
        folder = adsk.cam.CAMFolder.cast(item)
        out.append((folder.name, browser(folder)) if folder else item.strategy)
    return out


def oriented(op):
    """Whether an operation's tool is oriented apart from its setup's WCS."""
    return op.parameters.itemByName("overrideToolView").value.value


class NativeFrames(unittest.TestCase):
    def setUp(self):
        self.design = new_design(self)
        self.body = box(self.design.rootComponent, *BLOCK_CM)
        self.job = export_of(self, self.body)

    def lay_out(self, summary, stated=(), before=None):
        laid, notes = fusion_layout.setups_for(LAYOUT, self.job.job["setups"])
        self.assertEqual(notes, [])
        return fusion_part._lay_out(self.design, self.job.job, summary, laid, list(stated), before or {})

    def test_a_3_plus_2_setup_is_one_setup_named_for_the_plans_its_frame_a_folder(self):
        summary = fusion.populate(self.body, self.job, generate=False, delete_made=True)
        made = self.lay_out(summary)
        setups = cam(self.design).setups
        self.assertEqual(setups.count, 1)
        setup = setups.item(0)
        self.assertEqual(setup.name, "Setup 1")
        self.assertEqual([each.name for each in made], ["Setup 1"])
        self.assertEqual([row["fusion_setup"] for row in summary], ["Setup 1"])
        # The note a job nothing calculated leaves, the top, the side's frame, the top again.
        self.assertEqual(browser(setup), ["manual", "face", ("Frame 2", ["face"]), "face"])
        side = adsk.cam.CAMFolder.cast(setup.children.item(2)).children.item(0)
        self.assertTrue(oriented(side))
        self.assertFalse(oriented(setup.children.item(1)))

    def own_setup(self):
        """The user's own setup "Op1" on the block, as the user makes it."""
        setups = cam(self.design).setups
        setup_input = setups.createInput(adsk.cam.OperationTypes.MillingOperation)
        setup_input.models = [self.body]
        setup_input.name = "Op1"
        return setups.add(setup_input)

    def load_into(self, mine, job, plan_id):
        """A load into the user's `mine` as `fusion_part.load_cam` makes it: what an earlier load put
        there taken out, the import laid out there, and what it made marked as the load's."""
        fusion_part._clear_generated(self.design, [mine])
        before = {mine.operationId: {op.operationId for op in fusion_part._operations(mine)}}
        statement = fusion.setup_statement(mine, self.body)
        stated = [{"planned": statement["direction"], "name": mine.name, "wcs": statement["wcs"], "setup": mine}]
        summary = fusion.populate(self.body, job, generate=False, stated=stated)
        made = self.lay_out(summary, stated=stated, before=before)
        fusion_part._mark_generated([mine], before, plan_id)
        return made

    def test_the_users_own_setup_takes_the_frame_as_a_folder_and_keeps_its_name(self):
        setups = cam(self.design).setups
        mine = self.own_setup()
        statement = fusion.setup_statement(mine, self.body)
        stated = [{"planned": statement["direction"], "name": mine.name, "wcs": statement["wcs"], "setup": mine}]
        summary = fusion.populate(self.body, self.job, generate=False, stated=stated)
        made = self.lay_out(summary, stated=stated, before={mine.operationId: set()})
        self.assertEqual(setups.count, 1)
        self.assertEqual(mine.name, "Op1")
        self.assertEqual(browser(mine), ["manual", "face", ("Frame 2", ["face"]), "face"])
        # The note has nothing to generate: the three faces do.
        self.assertEqual([op.strategy for op in made], ["face", "face", "face"])

    def test_loading_again_into_the_users_setup_leaves_one_frame_folder(self):
        mine = self.own_setup()
        self.load_into(mine, self.job, "p1")
        # A second load of the plan, from an export of its own, as the palette loads it again.
        self.load_into(mine, export_of(self, self.body), "p2")
        self.assertEqual(cam(self.design).setups.count, 1)
        self.assertEqual(mine.folders.count, 1)
        self.assertEqual(browser(mine), ["manual", "face", ("Frame 2", ["face"]), "face"])


if __name__ == "__main__":
    unittest.main()

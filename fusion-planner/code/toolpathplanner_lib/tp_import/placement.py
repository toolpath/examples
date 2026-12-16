"""Where a copy of the part stands, for a document holding its component more than once.

The export's part coordinates are where the planned body stands in the design. A setup of the
user's may machine another copy of that body: another occurrence of its component, moved or
turned. What goes into that setup is drawn in part coordinates and moved to the copy by the
matrix `to_copy` gives; what the setup states, its WCS, is moved back into part coordinates.

A matrix here is Fusion's `Matrix3D` as rows (`rows`): four rows of four, its translation in the
last column, in Fusion's cm. Points and frames are in the export's mm. Occurrences are rigid, so
an inverse is the rotation's transpose. Pure Python, so it is tested without Fusion.
"""

CM_PER_MM = 0.1
IDENTITY = ((1.0, 0.0, 0.0, 0.0), (0.0, 1.0, 0.0, 0.0), (0.0, 0.0, 1.0, 0.0), (0.0, 0.0, 0.0, 1.0))


def rows(cells):
    """A matrix from Fusion's `Matrix3D.asArray()`: 16 numbers, row by row."""
    cells = list(cells)
    return tuple(tuple(float(c) for c in cells[4 * r:4 * r + 4]) for r in range(4))


def cells(m):
    """The 16 numbers `Matrix3D.setWithArray` takes, row by row."""
    return [c for row in m for c in row]


def compose(a, b):
    """`a·b`: `b` first, then `a`."""
    return tuple(tuple(sum(a[r][k] * b[k][c] for k in range(4)) for c in range(4)) for r in range(4))


def invert(m):
    """The inverse of a rigid matrix."""
    rot = [[m[c][r] for c in range(3)] for r in range(3)]
    t = [-sum(rot[r][k] * m[k][3] for k in range(3)) for r in range(3)]
    return tuple(tuple(rot[r]) + (t[r],) for r in range(3)) + (IDENTITY[3],)


def to_copy(part_world, copy_world):
    """The matrix taking where the part stands to where a copy of it does, from each one's
    matrix in the design (its component's coordinates to the design's)."""
    return compose(copy_world, invert(part_world))


def move_point(m, p):
    """The point `p` (mm) moved by `m`."""
    cm = [x * CM_PER_MM for x in p]
    return [(sum(m[r][k] * cm[k] for k in range(3)) + m[r][3]) / CM_PER_MM for r in range(3)]


def move_vector(m, v):
    """The direction `v` turned by `m`."""
    return [sum(m[r][k] * v[k] for k in range(3)) for r in range(3)]


def move_frame(frame, m):
    """A frame `{origin, x_axis, z_axis}` (mm) moved by `m`."""
    return {
        "origin": move_point(m, frame["origin"]),
        "x_axis": move_vector(m, frame["x_axis"]),
        "z_axis": move_vector(m, frame["z_axis"]),
    }

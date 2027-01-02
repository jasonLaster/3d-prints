#!/usr/bin/env python3
"""Convert the original 40 mm-clearance SBR12 jig leg to SBR20.

The source STEP is essentially a 30 mm extrusion with edge chamfers and small
face markings.  This script preserves its foot and bridge geometry, replaces
the two rail apertures, and enlarges only the upper rail bosses.  Dimensions
are millimetres.
"""

from __future__ import annotations

from pathlib import Path

import cadquery as cq
from cadquery import exporters, importers


ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / "LinearRailMount_Fat_40mm.step"
OUTPUT_STEP = ROOT / "LinearRailMount_Fat_40mm_SBR20.step"
OUTPUT_STL = ROOT / "LinearRailMount_Fat_40mm_SBR20.stl"
OUTPUT_FIT_TEST = ROOT / "SBR20_Rail_Fit_Test_8mm.stl"
OUTPUT_FIT_SMALL = ROOT / "SBR20_Rail_Fit_Test_S_Snug_8mm.stl"
OUTPUT_FIT_MEDIUM = ROOT / "SBR20_Rail_Fit_Test_M_Standard_8mm.stl"
OUTPUT_FIT_LARGE = ROOT / "SBR20_Rail_Fit_Test_L_Loose_8mm.stl"
OUTPUT_FIT_SET = ROOT / "SBR20_Rail_Fit_Test_Set_SML_8mm.stl"

# Dimensions recovered from the source model.
THICKNESS = 30.0
SECTION_Z = THICKNESS / 2.0
RAIL_CENTERS_X = (-133.092183555213, 62.4996139862725)
ORIGINAL_RAIL_BASE_BOTTOM_Y = 5.20603820270366

# Nominal SBR20 supported-rail dimensions.  The small additions are print-fit
# clearance; they do not change the rail center spacing or ground clearance.
RAIL_SHAFT_DIAMETER = 20.0
RAIL_SHAFT_CENTER_HEIGHT = 27.0
RAIL_BASE_WIDTH = 45.0
RAIL_BASE_THICKNESS = 5.0
RAIL_SUPPORT_NECK_WIDTH = 19.0
# Each value is clearance per side. The full leg uses MEDIUM_FIT.
SMALL_FIT = (0.20, 0.10)
MEDIUM_FIT = (0.40, 0.20)
LARGE_FIT = (0.60, 0.35)

# The original SBR12 bosses provide about 7 mm of wall around the rail.  A
# 31.5 mm boss radius retains that wall around the 45 mm SBR20 base.
BOSS_RADIUS = 31.5
BOSS_CENTER_Y = 18.2
BOSS_OUTWARD_OFFSET = 0.70
EDGE_CHAMFER = 1.0


def rail_aperture(
    cx: float,
    radial_clearance: float = MEDIUM_FIT[0],
    planar_clearance: float = MEDIUM_FIT[1],
) -> cq.Workplane:
    cut_height = THICKNESS + 2.0
    cut_z = -1.0

    base_width = RAIL_BASE_WIDTH + 2.0 * planar_clearance
    base_height = RAIL_BASE_THICKNESS + 2.0 * planar_clearance
    base_center_y = ORIGINAL_RAIL_BASE_BOTTOM_Y + RAIL_BASE_THICKNESS / 2.0
    base = (
        cq.Workplane("XY")
        .box(base_width, base_height, cut_height, centered=(True, True, False))
        .translate((cx, base_center_y, cut_z))
    )

    shaft_center_y = ORIGINAL_RAIL_BASE_BOTTOM_Y + RAIL_SHAFT_CENTER_HEIGHT
    neck_width = RAIL_SUPPORT_NECK_WIDTH + 2.0 * planar_clearance
    neck_bottom_y = ORIGINAL_RAIL_BASE_BOTTOM_Y + RAIL_BASE_THICKNESS
    neck_height = shaft_center_y - neck_bottom_y
    neck = (
        cq.Workplane("XY")
        .box(neck_width, neck_height, cut_height, centered=(True, True, False))
        .translate((cx, neck_bottom_y + neck_height / 2.0, cut_z))
    )

    shaft = (
        cq.Workplane("XY")
        .center(cx, shaft_center_y)
        .circle(RAIL_SHAFT_DIAMETER / 2.0 + radial_clearance)
        .extrude(cut_height)
        .translate((0, 0, cut_z))
    )
    return base.union(neck).union(shaft)


def build() -> cq.Workplane:
    # Enlarged bosses refill the original SBR12 apertures before the new SBR20
    # profiles are cut.  Starting with the STEP solid preserves its organic
    # bridge, original edge treatments, and small face markings.
    body = importers.importStep(str(SOURCE))

    left_boss_x = RAIL_CENTERS_X[0] - BOSS_OUTWARD_OFFSET
    right_boss_x = RAIL_CENTERS_X[1] + BOSS_OUTWARD_OFFSET
    for boss_x in (left_boss_x, right_boss_x):
        boss = (
            cq.Workplane("XY")
            .center(boss_x, BOSS_CENTER_Y)
            .circle(BOSS_RADIUS)
            .extrude(THICKNESS)
        )
        boss = boss.edges("%Circle").chamfer(EDGE_CHAMFER)
        body = body.union(boss)

    for rail_x in RAIL_CENTERS_X:
        body = body.cut(rail_aperture(rail_x))

    # Lightly break the newly cut aperture edges.  The source's existing edge
    # treatments and the new boss chamfers have already been preserved.
    try:
        aperture_edges = []
        for edge in body.edges().vals():
            bounds = edge.BoundingBox()
            center = edge.Center()
            near_rail = min(abs(center.x - x) for x in RAIL_CENTERS_X) < 25.0
            on_end_face = bounds.zlen < 0.01 and center.y > 3.0
            if near_rail and on_end_face:
                aperture_edges.append(edge)
        body = body.newObject(aperture_edges).chamfer(0.6)
    except Exception as exc:  # pragma: no cover - version-dependent fallback
        print(f"Warning: aperture edge chamfer skipped: {exc}")

    solid = body.val()
    if not solid.isValid():
        raise RuntimeError("Generated SBR20 body is not a valid solid")
    return body


def build_fit_test(
    label: str,
    radial_clearance: float,
    planar_clearance: float,
) -> cq.Workplane:
    """Create a labeled single-rail coupon for checking the extrusion fit."""
    coupon_thickness = 8.0
    boss = (
        cq.Workplane("XY")
        .center(0, BOSS_CENTER_Y)
        .circle(BOSS_RADIUS)
        .extrude(coupon_thickness)
        .edges("%Circle")
        .chamfer(EDGE_CHAMFER)
    )
    label_tab = (
        cq.Workplane("XY")
        .box(48.0, 14.0, coupon_thickness, centered=(True, True, False))
        .translate((0, -14.0, 0))
        .edges("|Z")
        .fillet(2.5)
    )
    coupon = boss.union(label_tab).cut(
        rail_aperture(0, radial_clearance, planar_clearance)
    )
    # Engrave the full fit class into the flat label tab.
    label_tool = (
        cq.Workplane("XY")
        .workplane(offset=coupon_thickness - 0.6)
        .center(0, -14.0)
        .text(label, 4.6, 1.0, combine=False)
    )
    return coupon.cut(label_tool)


def build_fit_test_set(coupons: list[cq.Workplane]) -> cq.Workplane:
    """Place S/M/L as three separate shells in one slicer-ready STL."""
    # Compact triangular layout fits within roughly 153 x 151 mm while leaving
    # clear air between all three labeled tabs.
    offsets = ((-45.0, 25.0), (45.0, 25.0), (0.0, -55.0))
    solids = [
        coupon.val().translate(cq.Vector(dx, dy, 0))
        for coupon, (dx, dy) in zip(coupons, offsets, strict=True)
    ]
    compound = cq.Compound.makeCompound(solids)
    return cq.Workplane("XY").newObject([compound])


def main() -> None:
    body = build()
    fit_small = build_fit_test("S - SNUG", *SMALL_FIT)
    fit_medium = build_fit_test("M - STANDARD", *MEDIUM_FIT)
    fit_large = build_fit_test("L - LOOSE", *LARGE_FIT)
    fit_set = build_fit_test_set([fit_small, fit_medium, fit_large])
    exporters.export(body, str(OUTPUT_STEP))
    exporters.export(
        body,
        str(OUTPUT_STL),
        tolerance=0.06,
        angularTolerance=0.08,
    )
    exporters.export(
        fit_medium,
        str(OUTPUT_FIT_TEST),
        tolerance=0.06,
        angularTolerance=0.08,
    )
    for coupon, output in (
        (fit_small, OUTPUT_FIT_SMALL),
        (fit_medium, OUTPUT_FIT_MEDIUM),
        (fit_large, OUTPUT_FIT_LARGE),
        (fit_set, OUTPUT_FIT_SET),
    ):
        exporters.export(
            coupon,
            str(output),
            tolerance=0.06,
            angularTolerance=0.08,
        )

    # Re-open the STEP so the reported envelope reflects the healed, serialized
    # solid rather than transient OCCT edge tolerances.
    bounds = importers.importStep(str(OUTPUT_STEP)).val().BoundingBox()
    print(f"Wrote {OUTPUT_STEP.name}")
    print(f"Wrote {OUTPUT_STL.name}")
    print(f"Wrote {OUTPUT_FIT_TEST.name}")
    print(f"Wrote {OUTPUT_FIT_SMALL.name}")
    print(f"Wrote {OUTPUT_FIT_MEDIUM.name}")
    print(f"Wrote {OUTPUT_FIT_LARGE.name}")
    print(f"Wrote {OUTPUT_FIT_SET.name}")
    print(
        "Envelope: "
        f"{bounds.xlen:.2f} x {bounds.ylen:.2f} x {bounds.zlen:.2f} mm"
    )
    print(
        "Nominal clearance beneath rail base: "
        f"{ORIGINAL_RAIL_BASE_BOTTOM_Y - bounds.ymin:.2f} mm"
    )


if __name__ == "__main__":
    main()

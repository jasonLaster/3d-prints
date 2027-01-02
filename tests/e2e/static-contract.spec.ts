import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

function readJson(filePath: string) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function readText(filePath: string) {
  return fs.readFileSync(filePath, "utf8");
}

type ModelJson = {
  id: string;
  name: string;
  viewer: string;
  stl: {
    fileName: string;
    sourceName: string;
    units: string;
    url: string;
  };
  export: {
    filePrefix: string;
  };
  geometry: Record<string, unknown>;
  parameters: Array<{
    key: string;
    label: string;
    statusLabel?: string;
    default: number;
    limits: {
      min: number;
      max: number;
      step: number;
    };
  }>;
  audit: {
    toleranceMm: number;
    dimensionTargets: string[];
    invariants: string[];
    checks: Array<{ key: string; label: string }>;
  };
  scripts: Array<{
    name: string;
    path: string;
    command: string;
  }>;
};

test("cataloged models declare STL files, parameters, audits, and scripts", () => {
  const catalog = readJson(path.join(root, "public/models/index.json"));
  // model-registry.spec.ts checks which models are listed.
  expect(catalog.models.length).toBeGreaterThan(0);

  for (const entry of catalog.models) {
    const model = readJson(path.join(root, "public", entry.configUrl.replace(/^\//, "")));
    const stlPath = path.join(root, "public", model.stl.url.replace(/^\//, ""));
    const auditScript = model.scripts.find((script: { name: string }) => script.name === "audit");

    expect(model.id).toBe(entry.id);
    expect(model.name).toBe(entry.name);
    expect(fs.existsSync(stlPath)).toBe(true);
    expect(model.parameters.length).toBeGreaterThanOrEqual(2);
    expect(model.audit.dimensionTargets.length).toBeGreaterThan(0);
    expect(model.audit.invariants.length).toBeGreaterThan(0);
    expect(model.audit.checks.length).toBeGreaterThan(0);
    expect(auditScript?.path).toContain(`models/${entry.id}/audit.mjs`);
    expect(fs.existsSync(path.join(root, auditScript.path))).toBe(true);
  }
});

test("model JSON files satisfy the stricter catalog schema contract", () => {
  const catalog = readJson(path.join(root, "public/models/index.json"));
  const catalogIds = new Set<string>();
  const expectedCheckKeys: Record<string, string[]> = {
    "keyhole-leveling-tabs-v1": [
      "contactShift",
      "series",
      "inward",
      "roundedCrown",
      "bedContact",
      "slotFit",
      "depthFit",
      "headEntry",
      "neckSeat",
      "wallClearance",
      "loadPath",
      "physical",
    ],
    "weighted-paper-towel-holder-v1": [
      "holderHeightTarget",
      "holderDiameterTarget",
      "centerTubeOuterDiameter",
      "sandChamber",
      "estimatedSandMass",
      "flushSandChamberFloor",
      "roundedTop",
      "tubeToHolderClearance",
      "tubeRadialMove",
      "roundedTopHeight",
      "bottomTopLockBands",
      "outerWallRadialMove",
    ],
    "japandi-tray-v1": [
      "trayLengthTarget",
      "trayWidthTarget",
      "trayHeightTarget",
      "trayFloorThickness",
      "trayRibRelief",
      "trayAspectRatio",
      "trayInteriorDepth",
      "trayOriginalReference",
    ],
    "simple-box-v1": [
      "trayLengthTarget",
      "trayWidthTarget",
      "trayHeightTarget",
      "trayFloorThickness",
      "trayAspectRatio",
      "trayInteriorDepth",
      "trayOriginalReference",
      "trayStackingLip",
      "trayDividers",
      "trayStackingFit",
      "trayLidFit",
    ],
    "door-lock-adapter-v1": [
      "adapterTube",
      "adapterCollar",
      "adapterNotch",
      "adapterCutout",
      "adapterWallThickness",
      "adapterCentering",
    ],
    "compact-wall-bracket-v1": [
      "shelfSupport",
      "wallLever",
      "trussSections",
      "screwSeats",
      "shelfScrews",
      "pairFit",
      "printOrientation",
      "loadTest",
    ],
    "concentric-tube-jig-v1": [
      "tubeRange",
      "tubeIncrements",
      "tubeHeight",
      "tubeBore",
      "minimumWall",
    ],
    "drill-bit-holder-v1": [
      "bitSet",
      "largestBit",
      "bitClearance",
      "holeSpacing",
      "edgeMargin",
      "holderEnvelope",
      "printOrientation",
      "holeDepth",
      "roundedCorners",
      "bevels",
      "minimumWalls",
    ],
    "metric-nut-knob-v1": [
      "fastenerFit",
      "handleEnvelope",
      "guardEnvelope",
      "pocketRoof",
      "minimumWalls",
      "printOrientation",
    ],
    "pipe-clamp-bed-v1": [
      "bedEnvelope",
      "pipeFit",
      "supportHeight",
      "workpieceCenter",
      "snapRelease",
      "hookBands",
      "minimumSections",
      "printOrientation",
      "sourceReference",
    ],
    "miter-runner-wedge-v1": [
      "fitEquation",
      "sourceDatum",
      "preservedAngles",
      "wedgeSections",
      "runningClearance",
      "buildPlateFit",
      "printOrientation",
      "sourceReference",
    ],
    "router-mortise-jig-v1": [
      "mortiseTarget",
      "templateOpening",
      "templateWeb",
      "bitReach",
      "stockGrip",
      "stockWall",
      "screwGrip",
      "flushTop",
      "deckWalls",
      "routerSupport",
      "bedFit",
      "printOrientation",
    ],
    "router-tenon-jig-v1": [
      "tenonTarget",
      "shoulder",
      "bitDepths",
      "bitReach",
      "windowReach",
      "stockGrip",
      "jawClear",
      "viseGrip",
      "screwGrip",
      "flushTop",
      "deckWalls",
      "routerSupport",
      "bedFit",
      "printOrientation",
    ],
    "fluted-cable-box-v1": [
      "envelope",
      "interior",
      "flutes",
      "wall",
      "cableSlots",
      "lidFit",
      "lidOverhang",
      "bedFit",
      "printOrientation",
    ],
    "miter-box-v1": [
      "workFit",
      "cutAngles",
      "slotLayout",
      "slotWidth",
      "bladeWander",
      "sawDepth",
      "cutThrough",
      "mounting",
      "boxEnvelope",
      "printFit",
      "printOrientation",
    ],
    "taper-shim-jig-v1": [
      "taperAngle",
      "glueFaceRise",
      "stockTaper",
      "footStop",
      "cornerRelief",
      "minimumWall",
      "jigEnvelope",
      "printFit",
      "printOrientation",
    ],
    "angled-drill-guide-v1": [
      "bitSize",
      "bore",
      "angle",
      "guidance",
      "clampLands",
      "alignment",
      "entryFace",
      "walls",
      "envelope",
      "print",
    ],
    "backgammon-checker-v1": [
      "checkerSize",
      "checkerDish",
      "checkerFloor",
      "checkerFlutes",
      "printOrientation",
    ],
    "sandpaper-box-v1": [
      "discRoom",
      "smoothFloor",
      "slotGrid",
      "dividerFit",
      "sections",
      "lidReady",
      "latch",
      "bedFit",
      "printOrientation",
    ],
    "sandpaper-box-mesh-v1": [
      "discRoom",
      "smoothFloor",
      "slotGrid",
      "windows",
      "dividerFit",
      "sections",
      "lidReady",
      "latch",
      "bedFit",
      "printOrientation",
    ],
    "sandpaper-box-upright-v1": [
      "discRoom",
      "slotGrid",
      "slopes",
      "dividerFit",
      "sections",
      "walls",
      "lidReady",
      "latch",
      "bedFit",
      "printOrientation",
    ],
    "hardware-fit-gauge-v1": [
      "gaugePocket",
      "gaugeGaps",
      "gaugeThrough",
      "gaugeWalls",
      "gaugeBed",
      "printOrientation",
    ],
    "joint-sampler-v1": [
      "samplerOpening",
      "samplerGap",
      "samplerWalls",
      "samplerBed",
      "printOrientation",
    ],
    "router-sled-riser-leg-v1": [
      "spacerStack",
      "boardClearance",
      "heightRange",
      "boltLength",
      "boltTip",
      "railFit",
      "keyJoint",
      "minimumWalls",
      "bedFit",
      "printOrientation",
    ],
    "sawstop-miter-runner-v1": [
      "slotFit",
      "adjustRange",
      "springStrain",
      "tFoot",
      "fastenerSeat",
      "bedFit",
      "printOrientation",
    ],
    "slab-jig-leg-v1": [
      "railSpacing",
      "railClearance",
      "railFit",
      "legEnvelope",
      "bedFit",
      "printOrientation",
    ],
    "sconce-bracket-v1": [
      "hidden",
      "oakScrews",
      "wallSeat",
      "tightening",
      "spacing",
      "printOrientation",
    ],
    "sconce-keyhole-rail-v1": [
      "openingFit",
      "wiggle",
      "capture",
      "hold",
      "lightScrews",
      "bedFit",
      "printOrientation",
    ],
    "sconce-french-cleat-v1": [
      "openingFit",
      "lightScrews",
      "wallScrews",
      "hook",
      "stops",
      "bedFit",
      "printOrientation",
    ],
    "fence-miter-jig-v1": [
      "fenceFit",
      "ridesTable",
      "bladePath",
      "stockReach",
      "boardStop",
      "clampRoom",
      "handle",
      "bedFit",
      "fitGauge",
      "printOrientation",
    ],
    "push-stick-set-v1": [
      "stickThickness",
      "stickProfile",
      "handle",
      "cutouts",
      "edgeRound",
      "heelHook",
      "footJoint",
      "socketWall",
      "caddySlots",
      "caddyEnvelope",
      "bedFit",
      "fitCoupon",
      "printOrientation",
    ],
    "miter-sled-bracket-v1": [
      "bladeSide",
      "fenceAngle",
      "triangle",
      "flange",
      "gussets",
      "fenceHoles",
      "baseHoles",
      "dovetail",
      "railFit",
      "registrationLip",
      "retainers",
      "hardware",
      "bedFit",
      "fitCoupons",
      "printOrientation",
      "bladePath",
    ],
    "bandsaw-sled-v1": [
      "materials",
      "sledEnvelope",
      "fenceTravel",
      "fenceSquareness",
      "bracketLength",
      "bracketStrength",
      "bracketDeflection",
      "boardFasteners",
      "lockFasteners",
      "threadedInserts",
      "slotWeb",
      "bladePath",
      "woodCutList",
      "printSet",
      "previewLegend",
      "printOrientation",
    ],
    "dining-table-v1": [
      "tableEnvelope",
      "tabletopProfile",
      "legGeometry",
      "legEndRoundovers",
      "cornerPlates",
      "channelLayout",
      "printEnvelope",
      "minimumMockFeature",
    ],
    "hover-dining-table-v1": [
      "hoverTableEnvelope",
      "hoverTabletopProfile",
      "hoverChannels",
      "hoverEndBoxes",
      "hoverBoxOpening",
      "hoverCornerCurves",
      "hoverBoxSplay",
      "hoverUpperX",
      "hoverLowerX",
      "hoverBraceEndCuts",
      "hoverHalfLaps",
      "hoverDirectContact",
      "hoverLevelingFeet",
      "hoverExplodedAssembly",
      "hoverCutList",
      "hoverRoutingTemplates",
      "hoverPrintEnvelope",
    ],
  };
  const modelSpecificCheckKeys: Record<string, string[]> = {
    "dining-table": [
      "tableEnvelope",
      "tabletopProfile",
      "legGeometry",
      "legEndRoundovers",
      "levelingFeet",
      "cornerPlates",
      "channelLayout",
      "printEnvelope",
      "minimumMockFeature",
    ],
  };

  for (const entry of catalog.models) {
    expect(catalogIds.has(entry.id)).toBe(false);
    catalogIds.add(entry.id);

    const model = readJson(
      path.join(root, "public", entry.configUrl.replace(/^\//, "")),
    ) as ModelJson;
    const parameterKeys = new Set<string>();
    const checkKeys = model.audit.checks.map((check) => check.key);

    expect(model.id).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    expect(model.id).toBe(entry.id);
    expect(model.stl.units).toBe("mm");
    expect(model.stl.url).toBe(`/models/${model.id}/${model.stl.fileName}`);
    expect(model.export.filePrefix).toBe(model.id);
    expect(model.audit.toleranceMm).toBeGreaterThan(0);
    expect(model.audit.toleranceMm).toBeLessThanOrEqual(1);
    expect(model.audit.dimensionTargets.length).toBeGreaterThanOrEqual(4);
    expect(model.audit.invariants.length).toBeGreaterThanOrEqual(5);
    expect(checkKeys).toEqual(
      modelSpecificCheckKeys[model.id] ?? expectedCheckKeys[model.viewer],
    );

    for (const parameter of model.parameters) {
      expect(parameter.key).toMatch(/^[a-z][a-zA-Z0-9]*$/);
      expect(parameterKeys.has(parameter.key)).toBe(false);
      parameterKeys.add(parameter.key);
      expect(parameter.label.trim()).not.toBe("");
      expect(Number.isFinite(parameter.default)).toBe(true);
      expect(parameter.limits.min).toBeLessThan(parameter.limits.max);
      expect(parameter.limits.step).toBeGreaterThan(0);
      expect(parameter.default).toBeGreaterThanOrEqual(parameter.limits.min);
      expect(parameter.default).toBeLessThanOrEqual(parameter.limits.max);
      if (parameter.statusLabel) {
        expect(parameter.statusLabel.trim()).not.toBe("");
      }
    }

    for (const script of model.scripts) {
      expect(script.path).toBe(`models/${model.id}/${script.name}.mjs`);
      expect(script.command).toContain(`npm run ${script.name} -- ${model.id}`);
      expect(fs.existsSync(path.join(root, script.path))).toBe(true);
    }
  }
});

test("model-specific parameter dependencies are declared auditable", () => {
  const holder = readJson(
    path.join(root, "public/models/paper-towel-holder/model.json"),
  ) as ModelJson & {
    geometry: {
      centerTubeInnerDiameter: number;
      centerTubeOuterDiameter: number;
      tubeToHolderDiameterClearance: number;
      sandBottomHeight: number;
      sandHeadspace: number;
      sandDensityGramsPerCc: number;
    };
  };
  const tray = readJson(
    path.join(root, "public/models/japandi-tray/model.json"),
  ) as ModelJson & {
    geometry: {
      originalFloorThickness: number;
      minimumFloorThickness: number;
      minimumWallHeight: number;
      maximumRibRelief: number;
      footprintRotationDegrees: number;
    };
  };
  const simpleBox = readJson(
    path.join(root, "public/models/simple-box/model.json"),
  ) as ModelJson & {
    geometry: {
      originalFloorThickness: number;
      stackingLipWallInset: number;
      stackingLipFloorOverlap: number;
      stackingLipChamferHeight: number;
      dividerWallInset: number;
      dividerFloorOverlap: number;
      gridfinityGridSize: number;
      gridfinityFootTopSize: number;
      gridfinityBottomChamfer: number;
      gridfinityStraightHeight: number;
      gridfinityTopChamfer: number;
      gridfinityLipInnerChamfer: number;
      gridfinityLipStraightHeight: number;
      gridfinityLipOuterChamfer: number;
    };
  };
  const adapter = readJson(
    path.join(root, "public/models/door-lock-adapter/model.json"),
  ) as ModelJson & {
    geometry: {
      radialSegments: number;
      minimumWallThickness: number;
    };
  };
  const drillBitHolder = readJson(
    path.join(root, "public/models/drill-bit-holder/model.json"),
  ) as ModelJson & {
    geometry: {
      defaultBitDiametersMm: number[];
      minimumBitDiameter: number;
      maximumBitDiameter: number;
      maximumBitCount: number;
      minimumFloorThickness: number;
      minimumWallThickness: number;
    };
  };
  const metricNutKnob = readJson(
    path.join(root, "public/models/metric-nut-knob/model.json"),
  ) as ModelJson & {
    geometry: {
      minimumRoofThickness: number;
      minimumWallThickness: number;
      sourceSha256: string;
      sourceDimensionsMm: { x: number; y: number; z: number };
    };
  };
  const pipeClampBed = readJson(
    path.join(root, "public/models/pipe-clamp-bed/model.json"),
  ) as ModelJson & {
    geometry: {
      minimumRoofThickness: number;
      minimumHookWallThickness: number;
      minimumCenterBridge: number;
      sourceSha256: string;
      sourceScaleToMm: number;
      sourceDimensionsMm: { x: number; y: number; z: number };
      sourceDegenerateTriangles: number;
      sourceNonManifoldEdges: number;
    };
  };
  const miterRunnerWedge = readJson(
    path.join(root, "public/models/miter-runner-wedge/model.json"),
  ) as ModelJson & {
    geometry: {
      sourceRunnerWidth: number;
      matingTaperDegrees: number;
      endBevelDegrees: number;
      safeBuildPlateSpan: number;
      sourceWedgeSha256: string;
      sourceMainPartSha256: string;
      sourceWedgeDimensionsMm: { x: number; y: number; z: number };
      sourceMainPartDimensionsMm: { x: number; y: number; z: number };
    };
  };

  const holderParams = Object.fromEntries(
    holder.parameters.map((parameter) => [parameter.key, parameter]),
  );
  expect(holderParams.diameter.default).toBeGreaterThanOrEqual(
    holderParams.tubeDiameter.default + holder.geometry.tubeToHolderDiameterClearance,
  );
  expect(holder.geometry.centerTubeInnerDiameter).toBeLessThan(
    holder.geometry.centerTubeOuterDiameter,
  );
  expect(holder.geometry.sandHeadspace).toBeGreaterThan(0);
  expect(holder.geometry.sandBottomHeight).toBeGreaterThan(0);
  expect(holder.geometry.sandDensityGramsPerCc).toBeGreaterThan(1);
  expect(holder.audit.invariants.join(" ")).toContain("Do not apply uniform XYZ scaling");

  const trayParams = Object.fromEntries(
    tray.parameters.map((parameter) => [parameter.key, parameter]),
  );
  expect(trayParams.floorThickness.default).toBeLessThan(trayParams.height.default);
  expect(tray.geometry.originalFloorThickness).toBeGreaterThanOrEqual(
    tray.geometry.minimumFloorThickness,
  );
  expect(tray.geometry.minimumWallHeight).toBeGreaterThan(
    tray.geometry.minimumFloorThickness,
  );
  expect(tray.geometry.maximumRibRelief).toBeLessThan(2);
  expect(trayParams.rotation.default).toBe(0);
  expect(trayParams.rotation.limits.max).toBe(
    tray.geometry.footprintRotationDegrees,
  );
  expect(tray.audit.invariants.join(" ")).toContain("Preserve the source STL");

  const simpleBoxParams = Object.fromEntries(
    simpleBox.parameters.map((parameter) => [parameter.key, parameter]),
  );
  expect(simpleBoxParams.ribRelief).toBeUndefined();
  expect(simpleBoxParams.length.default).toBe(330.2);
  expect(simpleBoxParams.width.default).toBe(76.2);
  expect(simpleBoxParams.height.default).toBe(88.9);
  expect(simpleBoxParams.dividerCount.default).toBe(2);
  expect(simpleBoxParams.dividerPosition1.default).toBe(146.05);
  expect(simpleBoxParams.dividerPosition2.default).toBe(228.6);
  expect(simpleBoxParams.gridfinityCompatible.default).toBe(0);
  expect(simpleBox.geometry.gridfinityGridSize).toBe(42);
  expect(simpleBox.geometry.gridfinityFootTopSize).toBe(41.5);
  expect(
    simpleBox.geometry.gridfinityBottomChamfer +
      simpleBox.geometry.gridfinityStraightHeight +
      simpleBox.geometry.gridfinityTopChamfer,
  ).toBeCloseTo(4.75, 5);
  expect(
    simpleBox.geometry.gridfinityLipInnerChamfer +
      simpleBox.geometry.gridfinityLipStraightHeight +
      simpleBox.geometry.gridfinityLipOuterChamfer,
  ).toBeCloseTo(4.4, 5);
  expect(simpleBox.geometry.stackingLipWallInset).toBe(
    simpleBox.geometry.originalFloorThickness,
  );
  expect(simpleBox.geometry.stackingLipFloorOverlap).toBeGreaterThan(0);
  expect(simpleBox.geometry.stackingLipChamferHeight).toBeGreaterThan(0);
  expect(simpleBox.geometry.dividerWallInset).toBeLessThan(
    simpleBox.geometry.originalFloorThickness,
  );
  expect(simpleBox.geometry.dividerFloorOverlap).toBeGreaterThan(0);

  const adapterParams = Object.fromEntries(
    adapter.parameters.map((parameter) => [parameter.key, parameter]),
  );
  expect(adapterParams.tubeDiameter.default).toBe(9.3);
  expect(adapterParams.tubeLength.default).toBe(23);
  expect(adapterParams.boxWidth.default).toBe(10.3);
  expect(adapterParams.boxLength.default).toBe(10.9);
  expect(adapterParams.notchHeight.default).toBe(1.5);
  expect(adapterParams.notchWidth.default).toBe(4);
  expect(adapterParams.notchWidth.default).toBeLessThan(
    adapterParams.boxWidth.default,
  );
  expect(adapterParams.notchLength.default).toBe(10.9);
  expect(adapterParams.cutoutWidth.default).toBe(3);
  expect(adapterParams.cutoutLength.default).toBe(7.3);
  expect(adapterParams.cutoutRotation.default).toBe(90);
  expect(adapterParams.cutoutRotation.limits).toMatchObject({
    min: 0,
    max: 180,
    step: 1,
  });
  expect(adapter.geometry.radialSegments).toBeGreaterThanOrEqual(32);
  expect(
    adapterParams.tubeDiameter.default / 2 -
      Math.hypot(
        adapterParams.cutoutWidth.default / 2,
        adapterParams.cutoutLength.default / 2,
      ),
  ).toBeGreaterThanOrEqual(adapter.geometry.minimumWallThickness);
  expect(adapter.audit.invariants.join(" ")).toContain(
    "rectangular slot open through both tube ends",
  );

  const drillParams = Object.fromEntries(
    drillBitHolder.parameters.map((parameter) => [parameter.key, parameter]),
  );
  expect(drillBitHolder.geometry.defaultBitDiametersMm).toEqual([
    3.175,
    3.96875,
    4.7625,
    6.35,
    7.9375,
    9.525,
    12.7,
  ]);
  expect(drillParams.bitClearance.default).toBe(0.5);
  expect(drillParams.bitClearance.label).toContain("wiggle room");
  expect(drillParams.bitSpacing.default).toBe(3);
  expect(drillParams.edgeMargin.default).toBe(3.2);
  expect(drillParams.bitCount.default).toBe(7);
  expect(drillBitHolder.geometry.maximumBitCount).toBe(24);
  expect(drillBitHolder.geometry.minimumBitDiameter).toBe(0.79375);
  expect(drillBitHolder.geometry.maximumBitDiameter).toBe(25.4);
  expect(
    Array.from({ length: 7 }, (_, index) =>
      drillParams[`bitDiameter${index + 1}`].default,
    ),
  ).toEqual(drillBitHolder.geometry.defaultBitDiametersMm);
  expect(drillParams.holderHeight.default - drillParams.holeDepth.default).toBeGreaterThanOrEqual(
    drillBitHolder.geometry.minimumFloorThickness,
  );
  expect(
    drillParams.bitSpacing.default - drillParams.edgeBevel.default * 2,
  ).toBeGreaterThanOrEqual(drillBitHolder.geometry.minimumWallThickness);
  expect(
    drillParams.edgeMargin.default - drillParams.edgeBevel.default * 2,
  ).toBeGreaterThanOrEqual(drillBitHolder.geometry.minimumWallThickness);
  expect(drillBitHolder.audit.invariants.join(" ")).toContain(
    "one to twenty-four editable bit positions",
  );
  expect(drillBitHolder.audit.invariants.join(" ")).toContain(
    "flat base on the build plate",
  );

  const knobParams = Object.fromEntries(
    metricNutKnob.parameters.map((parameter) => [parameter.key, parameter]),
  );
  expect(metricNutKnob.geometry.sourceSha256).toHaveLength(64);
  expect(metricNutKnob.geometry.sourceDimensionsMm).toEqual({
    x: 22.644,
    y: 25.038,
    z: 17,
  });
  expect(knobParams.lobeCount.default).toBe(6);
  expect(knobParams.handleHeight.default + knobParams.guardHeight.default).toBe(17);
  expect(knobParams.boltDiameter.default + knobParams.boltClearance.default).toBeCloseTo(8.102, 5);
  expect(knobParams.nutAcrossFlats.default + knobParams.nutClearance.default).toBeCloseTo(13.106, 5);
  expect(knobParams.handleHeight.default - knobParams.nutPocketDepth.default).toBeGreaterThanOrEqual(
    metricNutKnob.geometry.minimumRoofThickness,
  );
  expect(metricNutKnob.audit.invariants.join(" ")).toContain(
    "independently editable",
  );

  const pipeBedParams = Object.fromEntries(
    pipeClampBed.parameters.map((parameter) => [parameter.key, parameter]),
  );
  expect(pipeClampBed.geometry.sourceSha256).toHaveLength(64);
  expect(pipeClampBed.geometry.sourceScaleToMm).toBe(1000);
  expect(pipeClampBed.geometry.sourceDimensionsMm).toEqual({
    x: 77.5516,
    y: 46,
    z: 40,
  });
  expect(pipeClampBed.geometry.sourceDegenerateTriangles).toBe(37);
  expect(pipeClampBed.geometry.sourceNonManifoldEdges).toBe(58);
  expect(pipeBedParams.bedLength.default).toBe(177.8);
  expect(pipeBedParams.bedWidth.default).toBe(38.1);
  expect(pipeBedParams.pipeDiameter.default).toBe(26.67);
  expect(pipeBedParams.hookWidth.default).toBe(25.4);
  expect(pipeBedParams.crownCapThickness.default).toBeGreaterThanOrEqual(
    pipeClampBed.geometry.minimumRoofThickness,
  );
  expect(pipeBedParams.hookWallThickness.default).toBeGreaterThanOrEqual(
    pipeClampBed.geometry.minimumHookWallThickness,
  );
  expect(
    pipeBedParams.bedLength.default - pipeBedParams.hookWidth.default * 2,
  ).toBeGreaterThanOrEqual(pipeClampBed.geometry.minimumCenterBridge);
  expect(pipeClampBed.audit.invariants.join(" ")).toContain(
    "two downward-opening snap clips",
  );

  const miterParams = Object.fromEntries(
    miterRunnerWedge.parameters.map((entry) => [entry.key, entry]),
  );
  expect(miterRunnerWedge.geometry.sourceWedgeSha256).toHaveLength(64);
  expect(miterRunnerWedge.geometry.sourceMainPartSha256).toHaveLength(64);
  expect(miterRunnerWedge.geometry.sourceWedgeDimensionsMm).toEqual({
    x: 7.397315303284701,
    y: 240.08412724365584,
    z: 5.5,
  });
  expect(miterRunnerWedge.geometry.sourceMainPartDimensionsMm).toEqual({
    x: 18.8,
    y: 250,
    z: 9.2,
  });
  expect(miterRunnerWedge.geometry.matingTaperDegrees).toBe(1);
  expect(miterRunnerWedge.geometry.endBevelDegrees).toBe(40);
  expect(miterParams.miterSlotWidth.default - miterParams.runningClearance.default).toBe(
    miterRunnerWedge.geometry.sourceRunnerWidth,
  );
  expect(miterRunnerWedge.geometry.safeBuildPlateSpan).toBeGreaterThan(
    miterRunnerWedge.geometry.sourceWedgeDimensionsMm.y,
  );
  expect(miterRunnerWedge.audit.invariants.join(" ")).toContain(
    "move only the straight outside face",
  );
});

test("request coverage document tracks the app behaviors under Playwright", () => {
  const coverage = readText(path.join(root, "docs/testing-and-audit-coverage.md"));
  const requiredPhrases = [
    "View STL models in a Vite React app",
    "center tube holds sand with a flush base floor and rounded top",
    "Tube diameter is independently parameterized",
    "Imperial fractions such as `1/8th in` are accepted",
    "Unit control appears as contextual text with a caret",
    "Sidebar shows models, with search in place while they scroll",
    "Theme, rendering, and export are organized in the top-right actions menu",
    "Orientation cube is a non-interactive camera indicator",
    "Zoom, reset, and center controls remain easy to use in 3D",
    "Rendering options include a solid view",
    "Original inlay/source overlay can be toggled",
    "per-model JSON for parameters, audit, and scripts",
    "Japandi tray supports width, length, height, floor thickness, rib relief, and rotation",
    "Drill Bit Holder defaults to the seven requested fractional sizes",
    "Parametric Metric Nut Knob reconstructs the supplied M8 mesh",
    "Pipe Clamp Bed supports a 1-inch board on standard 3/4-inch pipe clamps",
    "Adjustable Miter Runner derives the wedge that is glued to its runner from the measured slot",
    "Handheld Router Mortise Jig derives its opening from the mortise, cutter, and guide bushing",
    "Handheld Router Tenon Jig sets the shoulder by its window and the thickness by the bit depth",
    "Dark theme is available",
    "Parameter state is saved in the URL",
    "Sidebars have collapsible and resizable rails",
    "Convex library keeps earlier saved versions and forks",
    "Comprehensive specifications and test plan stay current",
  ];

  for (const phrase of requiredPhrases) {
    expect(coverage).toContain(phrase);
  }
});

test("product specifications and test plan describe the release contract", () => {
  const specs = readText(path.join(root, "docs/specifications.md"));
  const testPlan = readText(path.join(root, "docs/test-plan.md"));
  const readme = readText(path.join(root, "README.md"));

  for (const phrase of [
    "The root route `/` opens the default model workspace",
    "Parameter query values are always stored in millimeters",
    "The app must never solve parameter changes by uniformly scaling all axes",
    "Arbitrary STL upload is intentionally unsupported",
    "Export downloads the current generated STL",
    "The sidebar resizers are keyboard reachable",
  ]) {
    expect(specs).toContain(phrase);
  }

  for (const phrase of [
    "Model audit scripts",
    "Browser E2E",
    "Live Convex persistence",
    "Production smoke",
    "Release Gate",
  ]) {
    expect(testPlan).toContain(phrase);
  }

  expect(readme).toContain("docs/specifications.md");
  expect(readme).toContain("docs/test-plan.md");
});

test("model-specific audit docs mention their JSON-owned runtime checks", () => {
  const paperDoc = readText(path.join(root, "docs/audit-specifications.md"));
  const trayDoc = readText(path.join(root, "docs/japandi-tray-audit-specifications.md"));
  const adapterDoc = readText(
    path.join(root, "docs/door-lock-adapter-audit-specifications.md"),
  );
  const compactWallBracketDoc = readText(
    path.join(root, "docs/compact-wall-bracket-audit-specifications.md"),
  );
  const drillBitHolderDoc = readText(
    path.join(root, "docs/drill-bit-holder-audit-specifications.md"),
  );
  const metricNutKnobDoc = readText(
    path.join(root, "docs/metric-nut-knob-audit-specifications.md"),
  );
  const pipeClampBedDoc = readText(
    path.join(root, "docs/pipe-clamp-bed-audit-specifications.md"),
  );
  const miterRunnerWedgeDoc = readText(
    path.join(root, "docs/miter-runner-wedge-audit-specifications.md"),
  );
  const routerMortiseJigDoc = readText(
    path.join(root, "docs/router-mortise-jig-audit-specifications.md"),
  );
  const routerTenonJigDoc = readText(
    path.join(root, "docs/router-tenon-jig-audit-specifications.md"),
  );
  const miterSledBracketDoc = readText(
    path.join(root, "docs/miter-sled-bracket-audit-specifications.md"),
  );
  const bandsawSledDoc = readText(
    path.join(root, "docs/bandsaw-sled-audit-specifications.md"),
  );
  const tubeJigDoc = readText(
    path.join(root, "docs/concentric-tube-jig-audit-specifications.md"),
  );
  const diningTableDoc = readText(
    path.join(root, "docs/dining-table-audit-specifications.md"),
  );
  const hoverTableDoc = readText(
    path.join(root, "docs/hover-dining-table-audit-specifications.md"),
  );
  const whispererTableDoc = readText(
    path.join(root, "docs/whisperer-table-audit-specifications.md"),
  );

  for (const phrase of [
    "weighted sand chamber",
    "flush base floor",
    "rounded top",
    "Center tube diameter is adjustable independently",
    "Do not apply uniform XYZ scaling",
    "Slicer review should confirm the center tube can be filled with sand",
  ]) {
    expect(paperDoc).toContain(phrase);
  }

  for (const phrase of [
    "length, width, wall height, floor thickness, rib relief, and rotation",
    "Keep the original STL available as an overlay reference",
    "Do not let floor thickness equal or exceed total wall height",
    "Runtime audit checks include tray length",
  ]) {
    expect(trayDoc).toContain(phrase);
  }

  for (const phrase of [
    "9.3 mm in diameter and 23 mm",
    "10.3 mm square cross-section",
    "triangular key ridge",
    "defaults to 4 mm wide",
    "3 mm by 7.3 mm",
    "perpendicular to the collar face",
    "adjustable from 0 to 180 degrees",
    "Every mesh edge belongs to exactly two triangles",
  ]) {
    expect(adapterDoc).toContain(phrase);
  }

  for (const phrase of [
    "none of their mesh was used",
    "Lying on the truss",
    "a straight driver path to every screw",
    "There is no load rating",
  ]) {
    expect(compactWallBracketDoc).toContain(phrase);
  }

  for (const phrase of [
    "1/8, 5/32, 3/16, 1/4, 5/16, 3/8, and 1/2 inch",
    "0.5 mm of total diametral wiggle room",
    "flat base on the build plate and the holes facing up",
    "76.3 × 19.6 × 24 mm",
    "leaving a 4 mm solid floor",
    "exactly two triangles per mesh edge",
  ]) {
    expect(drillBitHolderDoc).toContain(phrase);
  }

  for (const phrase of [
    "22.644 × 25.038 × 17 mm",
    "four mesh edges whose multiplicity is not two",
    "Six-lobe handle",
    "Spacer / guard",
    "13.106 mm across-flats hex pocket",
    "Metric nut thickness varies by standard and style",
    "exactly two triangles per mesh edge",
  ]) {
    expect(metricNutKnobDoc).toContain(phrase);
  }

  for (const phrase of [
    "177.8 × 38.1 mm",
    "26.67 mm",
    "1.6 mm above the nominal pipe crown",
    "27.635 mm above the pipe axis",
    "0.8 mm per side",
    "support face on the build plate",
    "fit coupon",
    "exactly two triangles per mesh edge",
  ]) {
    expect(pipeClampBedDoc).toContain(phrase);
  }

  for (const phrase of [
    "7.397315 × 240.084127 × 5.5 mm",
    "18.8 × 250 × 9.2 mm",
    "1.000° taper",
    "Both end faces are 40.0° to the runner centerline",
    "finished runner width",
    "exactly two triangles",
    "240.084127 mm length fits the 250 mm safe span",
  ]) {
    expect(miterRunnerWedgeDoc).toContain(phrase);
  }

  for (const phrase of [
    "mortise + guide-bushing outside diameter − cutter diameter + play",
    "20 to 80 mm stock",
    "Turning the jig end for end",
    "preview-only",
    "Nobody has printed or routed with this jig yet",
  ]) {
    expect(routerMortiseJigDoc).toContain(phrase);
  }

  for (const phrase of [
    "(bushing − bit) ÷ 2",
    "window − shoulder offset − tenon length",
    "the tenon is centered without measuring",
    "18 to 92 mm stock",
    "preview-only",
    "Nobody has printed or routed with this jig yet",
  ]) {
    expect(routerTenonJigDoc).toContain(phrase);
  }

  for (const phrase of [
    "X + Y = leg",
    "stopped dovetail groove",
    "0.25, 0.30, and 0.35 mm",
    "zero solid interference",
  ]) {
    expect(miterSledBracketDoc).toContain(phrase);
  }

  for (const phrase of [
    "base and sacrificial vertical fence from sheet wood",
    "two fixed M6 screw-in inserts in the wood base",
    "four M5 × 25 mm bolts",
    "100 N lateral comparison load",
    "Four individual, current-parameter STL files",
  ]) {
    expect(bandsawSledDoc).toContain(phrase);
  }

  for (const phrase of [
    "nine coaxial tube steps",
      "1/16 in",
      "1/4 in",
      "1/2 in",
      "widest default tube",
  ]) {
    expect(tubeJigDoc).toContain(phrase);
  }

  for (const phrase of [
    "76 × 38 × 1 1/2 in",
    "Four 4 × 4 in corner posts",
    "Three flush C-channels",
    "default 1:10 mock",
    "render materials only",
  ]) {
    expect(diningTableDoc).toContain(phrase);
  }

  for (const phrase of [
    "75 × 35.5 × 29.5 in",
    "flat, square end faces",
    "normalized cubic Bézier tension",
    "Zero end-box bottom spread",
    "topSupportStyle",
    "bottomSupportStyle",
    "original lengthwise stretchers",
    "one centered lengthwise board",
    "centered 50/50 half-lap",
    "straight-rail tangent",
    "flat angled end",
    "bottom-edge brace round-overs",
    "geometry-only structural screen",
    "overall-height sensitivity",
    "shim-free diagonal corner-rock test",
    "ISO 19682:2023",
    "upperBraceMaxZ",
    "lowerBraceMinZ",
    "zero air gap",
    "18–20 independently movable pieces",
    "Three blackened-steel widthwise C-channels",
    "presentation-only",
    "true-shape SVG views",
    "full-size finished dimensions",
  ]) {
    expect(hoverTableDoc).toContain(phrase);
  }

  for (const phrase of [
    "72 × 40 × 30 in",
    "recessed four-apron frame",
    "geometry-only comparison",
    "Long-apron racking",
    "Side-frame racking",
    "Apron-frame torsion",
    "Splayed-foot tipping margin",
    "four independently adjustable leveling feet",
    "registered support-free wood and hardware STLs",
    "full-size corner mock",
    "physical result overrides this screen",
  ]) {
    expect(whispererTableDoc).toContain(phrase);
  }
});

test("line coverage audit samples exactly ten documented request lines", () => {
  const lineAudit = readText(path.join(root, "docs/line-coverage-audit.md"));
  const sampledRows = lineAudit
    .split("\n")
    .filter((line) => /^\| \d+ \|/.test(line));

  expect(sampledRows).toHaveLength(10);
  expect(lineAudit).toContain("root and sidebar model-opening path");
  expect(lineAudit).toContain("All ten sampled lines");
});

test("Convex library persistence is documented and wired to Vercel builds", () => {
  const docs = readText(path.join(root, "docs/convex-library.md"));
  const schema = readText(path.join(root, "convex/schema.ts"));
  const functions = readText(path.join(root, "convex/library.ts"));
  const packageJson = readJson(path.join(root, "package.json"));
  const vercelJson = readJson(path.join(root, "vercel.json"));

  for (const phrase of [
    "Vercel Marketplace resource",
    "Save",
    "Fork",
    "The app has no Save, Fork or saved-versions list",
    "Arbitrary STL upload is intentionally not supported yet",
    "VITE_CONVEX_URL",
  ]) {
    expect(docs).toContain(phrase);
  }

  expect(schema).toContain("models: defineTable");
  expect(schema).toContain("versions: defineTable");
  expect(functions).toContain("generateUploadUrl");
  expect(functions).toContain("saveVersion");
  expect(functions).toContain("forkVersion");
  expect(functions).not.toContain("saveUploadedModel");
  expect(functions).not.toContain("uploaded STL");
  expect(functions).toContain("listLibrary");
  expect(functions).toContain("parentVersionId");
  expect(schema).toContain("source: v.union");
  expect(schema).toContain(".index(\"by_key\"");
  expect(schema).toContain(".index(\"by_parent\"");
  expect(packageJson.scripts["build:vercel"]).toContain("convex deploy");
  expect(packageJson.scripts["build:vercel"]).toContain("VITE_CONVEX_URL");
  expect(vercelJson.buildCommand).toBe("npm run build:vercel");
});

test("the page's icons and share image exist at their stated sizes", () => {
  const html = readText(path.join(root, "index.html"));
  const publicFile = (url: string) => fs.readFileSync(path.join(root, "public", url));
  for (const icon of ["/favicon.ico", "/favicon.svg", "/apple-touch-icon.png"]) {
    expect(html).toContain(`href="${icon}"`);
    expect(publicFile(icon).length, icon).toBeGreaterThan(0);
  }
  const share = new URL(html.match(/og:image" content="([^"]+)"/)![1]);
  const size = (png: Buffer) => [png.readUInt32BE(16), png.readUInt32BE(20)];
  expect(size(publicFile("/apple-touch-icon.png"))).toEqual([180, 180]);
  expect(size(publicFile(share.pathname))).toEqual([1200, 630]);
});

test("the mark is the same drawing everywhere", () => {
  const bars = (file: string) =>
    [...readText(path.join(root, file)).matchAll(/<rect[^>]*>/g)].map(([rect]) =>
      ["y", "width", "height"].map((name) => Number(rect.match(new RegExp(`\\b${name}="(\\d+)"`))?.[1] ?? 0)));
  const mark = bars("public/brand/mark.svg");
  expect(mark).toEqual([[0, 12, 6], [9, 18, 6], [18, 24, 6]]);
  for (const file of ["public/brand/mark-dark.svg", "public/brand/logo.svg", "public/brand/logo-dark.svg",
    "public/favicon.svg", "src/library/SiteName.tsx"]) {
    expect(bars(file), file).toEqual(mark);
  }
});

// Thin-Rip Push Stick Set with press-in TPU feet
// Parametric version for MakerWorld's Parametric Model Maker.
// No libraries or fonts needed. All sizes are in millimeters (1/8 in = 3.175).
//
// Print the plates named "TPU" in the notes below with TPU 95A, the rest in PLA:
//   1 fit coupon (PLA)   2 thin foot (TPU)   3-6 sticks (PLA)
//   7 rack (PLA)         8 other three feet (TPU)
//
// The handle and honeycomb look are inspired by "Ergonomic Table Saw Pusher" by
// naregj91 (makerworld.com/en/models/1515963). The geometry here is drawn from
// scratch; no files from that model are used.
//
// Checked with desktop OpenSCAD 2026.12.26 (Manifold engine) by check-scad.mjs;
// not yet run in MakerWorld itself. The feet, rack and coupon match the published
// STLs. The sticks match except in the honeycomb, which drops slivers at the
// border by width instead of area: one small opening more per stick by default.
//
// Desktop OpenSCAD: set `part` in the Hidden settings to see one part.

/* [Stick thickness] */
// Thin stick: 1/8 in = 3.175
thin_thickness = 3.175; // [2.4:0.025:30]
// Medium stick: 1/4 in = 6.35
medium_thickness = 6.35; // [2.4:0.025:30]
// Thick stick: 1/2 in = 12.7
thick_thickness = 12.7; // [2.4:0.025:30]
// Extra thick stick: 1 in = 25.4
extra_thickness = 25.4; // [2.4:0.025:30]

/* [Stick shape] */
// Length along the fence
stick_length = 240; // [180:1:240]
// Height of the long body, from the sole
body_height = 30; // [24:0.5:50]
// Height of the handle top, from the sole
handle_height = 135; // [106:1:160]
// How far the handle leans toward the front, in degrees
handle_lean = 12; // [0:1:25]
// Rounding on both faces' edges
edge_round = 2; // [0:0.25:6]

/* [Cutouts] */
// Honeycomb and circles print slower than windows or solid
cutout_style = "honeycomb"; // [honeycomb:Honeycomb, windows:Windows, circles:Circles, solid:Solid]
// Honeycomb or circle size
cutout_size = 16; // [6:0.5:24]

/* [TPU foot] */
// Gap around each press-in tab. Print the fit coupon first to choose it
foot_fit = 0.05; // [0:0.05:0.3]
// Height of the TPU strip
foot_height = 8; // [6:0.5:12]
// How far the heel hook reaches below the sole
hook_depth = 6; // [3:0.5:12.5]

/* [Rack] */
// Slot depth
slot_depth = 18; // [8:0.5:40]
// Free play on each side of a stick in its slot
slot_play = 0.75; // [0.25:0.05:2]

/* [Colors] */
pla_color = "#F2754E"; // color
tpu_color = "#2D2F33"; // color

/* [Hidden] */
// Desktop use only: "stick-thin", "foot-thin", ... "caddy", "fit-coupon", "assembly".
part = "none";

// Fixed sizes, the same as the published STLs.
bed = 248;
handle_width = 32;
pommel_flare = 10;
waist_sag = 3;
toe_taper = 90;
crotch_radius = 20;
hang_hole = 8;
corner_radius = 3;
toe_chamfer = 3;
hook_length = 14;
tab_neck = 8;
tab_width = 14;
tab_depth = 7;
tab_inset = 30;
tab_spacing = 90;
min_wall = 5;
label_room = 9;
rim = 3.5;
web = 1.7;
window_frame = 7;
window_corner = 4;
front_overhang = 30;
rear_margin = 10;
rack_wall = 3;
rack_floor = 3;
rack_divider = 3;
rack_corner = 3;
lead_in = 1.2;
base_margin = 15;
base_thickness = 4;
base_corner = 6;
mount_hole = 4.5;
coupon_fits = [0, 0.05, 0.10, 0.15];
coupon_pitch = 22;

// ---- Safe limits: settings that would collide are moved to the nearest size that works.
function clamp(v, lo, hi) = max(lo, min(hi, v));
L = clamp(stick_length, 180, bed);
fh = clamp(foot_height, 6, 12);
fit = clamp(foot_fit, 0, 0.3);
hook = clamp(hook_depth, 3, 12.7);
body = clamp(body_height, fh + tab_depth + fit + label_room, 50);
top = clamp(handle_height, body + handle_width + crotch_radius + 30, bed - hook);
lean = clamp(handle_lean, 0, 25);
play = clamp(slot_play, 0.25, 2);
cell = clamp(cutout_size, 6, 24);
thick = [for (t = [thin_thickness, medium_thickness, thick_thickness, extra_thickness]) clamp(t, 2.4, 30)];
names = ["thin", "medium", "thick", "extra"];

socket_top = fh + tab_depth + fit;
toe_height = min(body, socket_top + min_wall);
taper = min(toe_taper, L / 2);
function body_top(x) = x >= taper ? body : toe_height + (body - toe_height) * (1 - pow(1 - max(0, x) / taper, 2));
slot = min(slot_depth, floor(body_top(front_overhang) - 2));

if (body != body_height) echo(str("Body height changed to ", body, " mm to leave room for the foot tabs and the size label."));
if (top != handle_height) echo(str("Handle height changed to ", top, " mm to keep a full grip and fit the bed."));
if (slot != slot_depth) echo(str("Slot depth changed to ", slot, " mm so the slot stays below the tapered front."));

// ---- Tabs and sockets
tab_count = max(2, floor((L - 2 * tab_inset) / tab_spacing + 0.000001) + 1);
stations = [for (i = [0 : tab_count - 1]) tab_inset + (L - 2 * tab_inset) * i / (tab_count - 1)];

module tab(x, below) {
  flank = (tab_width - tab_neck) / 2 / tab_depth;
  half = tab_neck / 2 - below * flank;
  polygon([[x - half, fh - below], [x + half, fh - below],
           [x + tab_width / 2, fh + tab_depth], [x - tab_width / 2, fh + tab_depth]]);
}
module socket(x, gap) {
  if (gap > 0) offset(delta = gap) tab(x, 2);
  else tab(x, 2);
}

// ---- Stick outline
rise = top - body;
back_flare = pommel_flare * 0.4;
rear_top = [min(L, L - rise * tan(lean) + back_flare), top];
front_top = [rear_top[0] - handle_width - pommel_flare - back_flare, top];
front_base = [L - handle_width, body];
heel_top = [L, body];
hang = [(rear_top[0] + front_top[0]) / 2, top - hang_hole / 2 - 8];

function bezier(a, c, b, n = 24) = [for (i = [1 : n]) let (t = i / n, u = 1 - t) u * u * a + 2 * u * t * c + t * t * b];
rear_control = (heel_top + rear_top) / 2 - [2 * waist_sag + pommel_flare * 0.4, 0];
front_control = (front_base + front_top) / 2 + [2 * waist_sag + pommel_flare / 2, 0];
outline_points = concat(
  [[0, fh], [L, fh], heel_top],
  bezier(heel_top, rear_control, rear_top),
  [front_top],
  bezier(front_top, front_control, front_base),
  [[taper, body]],
  [for (i = [1 : 24]) let (x = taper * (1 - i / 24)) [x, body_top(x)]]
);

module outline() {
  offset(r = corner_radius, $fn = 48) offset(r = -corner_radius, $fn = 48)
    intersection() {
      offset(r = -crotch_radius, $fn = 64) offset(r = crotch_radius, $fn = 64) polygon(outline_points);
      translate([0, fh]) square([L, top - fh]);
    }
  // Square bottom corners, so the foot meets the stick flush.
  translate([0, fh]) square([L, corner_radius + 0.01]);
}
module face() {
  difference() {
    outline();
    translate(hang) circle(d = hang_hole, $fn = 48);
  }
}

// ---- Size label: "1/8" for sizes on a 1/16 in grid, whole millimeters otherwise
function gcd(a, b) = b == 0 ? a : gcd(b, a % b);
function size_label(t) =
  let (n = round(t / 25.4 * 16), on = n > 0 && abs(n / 16 * 25.4 - t) < 0.05, g = gcd(n, 16))
  on && n % 16 == 0 ? str(n / 16) : on && n < 16 ? str(n / g, "/", 16 / g) : str(round(t));
labels = [for (t = thick) size_label(t)];
label_x = taper + 12;
label_y = (socket_top + body) / 2;

// Strokes on a 1 x 1 cell, so no font is needed.
function glyph(c) =
  c == "0" ? [[[0,0],[1,0],[1,1],[0,1],[0,0]]] :
  c == "1" ? [[[0.15,0.75],[0.5,1],[0.5,0]], [[0.1,0],[0.9,0]]] :
  c == "2" ? [[[0,1],[1,1],[1,0.5],[0,0.5],[0,0],[1,0]]] :
  c == "3" ? [[[0,1],[1,1],[1,0],[0,0]], [[0.2,0.5],[1,0.5]]] :
  c == "4" ? [[[0,1],[0,0.45],[1,0.45]], [[1,1],[1,0]]] :
  c == "5" ? [[[1,1],[0,1],[0,0.5],[1,0.5],[1,0],[0,0]]] :
  c == "6" ? [[[1,1],[0,1],[0,0],[1,0],[1,0.5],[0,0.5]]] :
  c == "7" ? [[[0,1],[1,1],[0.35,0]]] :
  c == "8" ? [[[0,0],[1,0],[1,1],[0,1],[0,0]], [[0,0.5],[1,0.5]]] :
  c == "9" ? [[[0,0],[1,0],[1,1],[0,1],[0,0.5],[1,0.5]]] :
  [[[0.1,0],[0.9,1]]]; // "/"
module engraving(txt, x, y, z) {
  stroke = 0.9;
  start = x - (len(txt) * 2.8 + (len(txt) - 1) * 1.4) / 2 + stroke / 2;
  translate([0, 0, z - 0.6]) linear_extrude(height = 1.6)
    for (i = [0 : len(txt) - 1]) for (line = glyph(txt[i])) for (k = [0 : len(line) - 2])
      hull() for (p = [line[k], line[k + 1]])
        translate([start + i * 4.2 + p[0] * 1.9, y - 2.05 + p[1] * 4.1]) circle(d = stroke, $fn = 12);
}

// ---- Cutouts
module cutout_region(frame) {
  chars = max([for (t = labels) len(t)]);
  half = (chars * 2.8 + (chars - 1) * 1.4) / 2 + frame / 2;
  difference() {
    offset(r = -frame, $fn = 48) outline();
    for (x = stations) offset(r = frame, $fn = 32) socket(x, fit);
    translate([label_x - half, label_y - 2.5 - frame / 2]) square([2 * half, 5 + frame]);
    translate(hang) circle(r = hang_hole / 2 + frame, $fn = 48);
  }
}
pitch = cell + web;
row_step = pitch * sqrt(3) / 2;
rows = ceil(top / row_step) + 1;
cols = ceil(L / pitch) + 1;
centers = [for (r = [-rows : rows]) let (y = (fh + body) / 2 + r * row_step) if (y >= fh - cell && y <= top + cell)
  for (c = [-cols : cols]) let (x = L / 2 + (c + (abs(r) % 2) / 2) * pitch) if (x >= -cell && x <= L + cell) [x, y]];
// A clipped cell is kept only where a circle this size fits, which drops slivers.
keep_radius = max(1.5, 0.2 * cell);

module cutouts() {
  if (cutout_style == "windows") {
    offset(r = window_corner, $fn = 48) offset(r = -window_corner, $fn = 48) cutout_region(window_frame);
  } else if (cutout_style == "circles") {
    // Whole circles only: a center counts where the full circle fits.
    offset(r = cell / 2 - 0.01, $fn = 32) intersection() {
      offset(r = -(cell / 2 - 0.01), $fn = 48) cutout_region(rim);
      for (p = centers) translate(p) circle(r = 0.01, $fn = 8);
    }
  } else if (cutout_style == "honeycomb") {
    for (p = centers) intersection() {
      rounded_cell(p);
      offset(r = 3.5 * keep_radius, $fn = 24) offset(r = -keep_radius, $fn = 24) rounded_cell(p);
    }
  }
}
module rounded_cell(p) {
  offset(r = web / 2, $fn = 24) offset(r = -web / 2, $fn = 24) intersection() {
    translate(p) rotate(30) circle(r = cell / sqrt(3), $fn = 6);
    cutout_region(rim);
  }
}

// ---- Solids, flat on the bed as they print
module rounded_plate(t, r) {
  if (r < 0.05) linear_extrude(height = t) face();
  else {
    steps = min(10, max(2, ceil(r / 0.25)));
    for (i = [0 : steps - 1]) {
      z0 = r * i / steps;
      up = r - (z0 + r / steps / 2);
      inset = r - sqrt(max(0, r * r - up * up));
      // Nested, not stacked: layers that only touch can leave hairline gaps.
      translate([0, 0, z0]) linear_extrude(height = t - 2 * z0) intersection() {
        offset(r = -inset, $fn = 48) {
          face();
          translate([0, fh - r - 1]) square([L, r + 1.5]);
        }
        translate([-1, fh]) square([L + 2, top + 1 - fh]);
      }
    }
    translate([0, 0, r]) linear_extrude(height = t - 2 * r) face();
  }
}
module stick(i) {
  t = thick[i];
  color(pla_color) translate([0, hook, 0]) difference() {
    rounded_plate(t, max(0, min(edge_round, t / 2 - 0.3)));
    translate([0, 0, -1]) linear_extrude(height = t + 2) {
      for (x = stations) socket(x, fit);
      cutouts();
    }
    engraving(labels[i], label_x, label_y, t);
  }
}
module foot(i) {
  color(tpu_color) translate([0, hook, 0]) linear_extrude(height = thick[i]) {
    polygon([[toe_chamfer, 0], [L - hook_length, 0], [L - hook_length, -hook], [L, -hook], [L, fh], [0, fh], [0, toe_chamfer]]);
    for (x = stations) tab(x, 0.5);
  }
}

// ---- Rack
rack_length = L - front_overhang - hook_length - rear_margin;
slot_floor = hook + rack_floor;
rack_top = slot_floor + slot;
widths = [for (t = thick) t + 2 * play];
function total(v, n) = n <= 0 ? 0 : v[n - 1] + total(v, n - 1);
rack_width = total(widths, 4) + 2 * rack_wall + 3 * rack_divider;
function slot_y(i) = -rack_width / 2 + rack_wall + total(widths, i) + i * rack_divider;

module rounded_rect(l, w, r) {
  offset(r = r, $fn = 48) square([l - 2 * r, w - 2 * r], center = true);
}
module rack() {
  color(pla_color) difference() {
    union() {
      linear_extrude(height = base_thickness) rounded_rect(rack_length, rack_width + 2 * base_margin, base_corner);
      linear_extrude(height = rack_top) rounded_rect(rack_length, rack_width, rack_corner);
    }
    // Slots run out both ends, with a lead-in along the mouth.
    for (i = [0 : 3]) let (a = slot_y(i), b = a + widths[i])
      translate([-rack_length / 2 - 1, 0, 0]) rotate([90, 0, 90]) linear_extrude(height = rack_length + 2)
        polygon([[a, slot_floor], [b, slot_floor], [b, rack_top - lead_in], [b + lead_in, rack_top], [b + lead_in, rack_top + 1],
                 [a - lead_in, rack_top + 1], [a - lead_in, rack_top], [a, rack_top - lead_in]]);
    for (s = [-1, 1])
      translate([s * (rack_length / 2 - base_corner - mount_hole), s * (rack_width + base_margin) / 2, -1])
        cylinder(h = base_thickness + 2, d = mount_hole, $fn = 48);
  }
}

// ---- Fit coupon: one socket per fit, marked in hundredths of a millimeter
module coupon() {
  t = thick[0];
  mark_y = socket_top + min_wall + 2.5;
  color(pla_color) difference() {
    linear_extrude(height = t) difference() {
      translate([0, fh]) square([coupon_pitch * len(coupon_fits), mark_y + 2.5 + min_wall - fh]);
      for (i = [0 : len(coupon_fits) - 1]) socket(coupon_pitch * (i + 0.5), coupon_fits[i]);
    }
    for (i = [0 : len(coupon_fits) - 1]) let (n = round(coupon_fits[i] * 100))
      engraving(str(n < 10 ? "0" : "", n), coupon_pitch * (i + 0.5), mark_y, t);
  }
}

// ---- Plates for MakerWorld. It builds these itself; do not call them here.
module mw_plate_1() { coupon(); }
module mw_plate_2() { foot(0); }
module mw_plate_3() { stick(0); }
module mw_plate_4() { stick(1); }
module mw_plate_5() { stick(2); }
module mw_plate_6() { stick(3); }
module mw_plate_7() { rack(); }
module mw_plate_8() { for (i = [1 : 3]) translate([0, (i - 1) * (hook + fh + tab_depth + 6), 0]) foot(i); }
module mw_assembly_view() { assembly(); }

module assembly() {
  rack();
  for (i = [0 : 3])
    multmatrix([[1, 0, 0, -rack_length / 2 - front_overhang],
                [0, 0, -1, slot_y(i) + (widths[i] + thick[i]) / 2],
                [0, 1, 0, slot_floor - hook],
                [0, 0, 0, 1]]) { stick(i); foot(i); }
}

if (part == "assembly") assembly();
else if (part == "caddy") rack();
else if (part == "fit-coupon") coupon();
else for (i = [0 : 3]) {
  if (part == str("stick-", names[i])) stick(i);
  if (part == str("foot-", names[i])) foot(i);
}

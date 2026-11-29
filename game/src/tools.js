'use strict';
/* GRAVITY WORKSHOP — tools.js
 * Mouse tools and the workshop's interaction state: spawning parts from the
 * palette, dragging with optional grid snap, rotating, connecting pins,
 * ropes and springs, erasing, and the bomb. Keyboard shortcuts live here too.
 * One job: turn player input into edits of the world. */
window.GW = window.GW || {};

GW.Tools = (function () {
  var state = {
    tool: 'drag',            // drag | spawn | pin | rope | spring | erase | bomb
    spawnKind: 'crate',      // crate | ball | plank | wheel | ramp | car | thruster | balloon | cannon
    material: 'wood',
    snap: true,
    connectFirst: null,      // first body picked in a connect mode {body, x, y}
    dragBody: null, dragOff: { x: 0, y: 0 }, dragMoved: false,
    mouse: { x: 0, y: 0, down: false },
    onChange: null,          // callback after world edits (game refreshes HUD)
    onExplode: null          // callback(x, y, radius) for effects
  };

  function snap(v) { return state.snap ? Math.round(v / 20) * 20 : v; }

  function bodyAt(world, x, y) {
    for (var i = world.bodies.length - 1; i >= 0; i--) {
      var b = world.bodies[i];
      if (b.isStatic) continue;
      if (b.shape === 'circle') {
        var dx = x - b.x, dy = y - b.y;
        if (dx * dx + dy * dy <= b.r * b.r) return b;
      } else {
        var c = Math.cos(-b.angle), s = Math.sin(-b.angle);
        var lx = (x - b.x) * c - (y - b.y) * s, ly = (x - b.x) * s + (y - b.y) * c;
        if (Math.abs(lx) <= b.hw && Math.abs(ly) <= b.hh) return b;
      }
    }
    return null;
  }

  function spawnAt(world, x, y) {
    var B = GW.Bodies, b = null, k = state.spawnKind, m = state.material;
    x = snap(x); y = snap(y);
    if (k === 'crate') b = B.crate(x, y, 44, m);
    else if (k === 'ball') b = B.ball(x, y, 22, m);
    else if (k === 'plank') b = B.plank(x, y, 130, m);
    else if (k === 'wheel') b = B.wheel(x, y, 24, m);
    else if (k === 'ramp') b = B.ramp(x, y, 120, 48, m);
    else if (k === 'thruster') {
      b = B.crate(x, y, 36, 'steel'); b.part = 'thruster';
      b.attachments.push('thruster');
      var base = b.forceFn;
      b.forceFn = function (bb, dt, w) { if (base) base(bb, dt, w); GW.Joints.thrusterForce(2600)(bb, dt, w); };
    } else if (k === 'balloon') {
      b = B.ball(x, y, 20, 'rubber'); b.part = 'balloon';
      b.attachments.push('balloon');
      b.forceFn = function (bb, dt, w) { GW.Joints.balloonForce(1.35)(bb, dt, w); };
    } else if (k === 'cannon') {
      b = GW.Cannon.make(x, y);
    } else if (k === 'car') {
      GW.Tools.spawnCar(world, x, y);
      if (state.onChange) state.onChange();
      return null;
    }
    if (b) {
      // nudge upward until the spawn point is not inside another body
      var guard = 0;
      while (bodyAt(world, b.x, b.y) && guard < 6) { b.y -= 24; guard++; }
      b.bornAt = world.time; world.addBody(b);
    }
    if (state.onChange) state.onChange();
    return b;
  }

  /* A small driveable car: plank chassis, two wheels pinned at the axles,
   * one crate of cargo. Wheels share a collision group with the chassis. */
  function spawnCar(world, x, y) {
    var B = GW.Bodies, J = GW.Joints;
    var group = 'car' + Math.floor(Math.random() * 1e9);
    var chassis = B.plank(x, y, 120, 'wood'); chassis.part = 'chassis';
    chassis.group = group; chassis.noCollideGroup = true;
    var w1 = B.wheel(x - 42, y + 20, 22, 'rubber');
    var w2 = B.wheel(x + 42, y + 20, 22, 'rubber');
    w1.group = group; w2.group = group; w1.noCollideGroup = true; w2.noCollideGroup = true;
    w1.isWheel = true; w2.isWheel = true;
    var cargo = B.crate(x, y - 32, 36, 'wood');
    world.addBody(chassis); world.addBody(w1); world.addBody(w2); world.addBody(cargo);
    world.addJoint(J.pin(chassis, w1, x - 42, y + 20));
    world.addJoint(J.pin(chassis, w2, x + 42, y + 20));
    var car = { chassis: chassis, wheels: [w1, w2], cargo: cargo };
    world.lastCar = car;
    return car;
  }

  /* The Machine Kit: one click plants a ready-made mini contraption —
   * a ramp block with a ball resting on top and four standing domino
   * planks in a row beside it. Nudge the ball and the machine runs:
   * ball drops, rolls, and the dominoes go over one by one.
   * (x, y) is the floor line the kit stands on. */
  function spawnMachineKit(world, x, y) {
    var B = GW.Bodies;
    world.addBody(B.ramp(x, y - 24, 120, 48, 'wood'));
    world.addBody(B.ball(x - 28, y - 48 - 18, 18, 'rubber'));
    for (var i = 0; i < 4; i++) {
      var d = B.plank(x + 105 + i * 46, y - 32, 64, 'wood');
      d.angle = Math.PI / 2;   // stood on end: a 16-wide, 64-tall domino
      world.addBody(d);
    }
    if (GW.Game.hint) GW.Game.hint('Machine Kit placed — nudge the ball and watch the dominoes fall.');
    if (state.onChange) state.onChange();
  }

  function explode(world, x, y, radius, power) {
    radius = radius || 150; power = power || 620;
    for (var i = 0; i < world.bodies.length; i++) {
      var b = world.bodies[i];
      if (b.isStatic) continue;
      var dx = b.x - x, dy = b.y - y;
      var d = Math.sqrt(dx * dx + dy * dy);
      if (d > radius + 40) continue;
      world.wakeBody(b);
      var fall = Math.max(0, 1 - d / (radius + 40));
      var nx = d > 1 ? dx / d : 0, ny = d > 1 ? dy / d : -1;
      b.vx += nx * power * fall; b.vy += ny * power * fall - 90 * fall;
      b.va += (Math.random() - 0.5) * 6 * fall;
    }
    if (state.onExplode) state.onExplode(x, y, radius);
    if (state.onChange) state.onChange();
  }

  /* ---------- pointer handling (called from game.js) ---------- */
  function pointerDown(world, x, y) {
    state.mouse.down = true; state.dragMoved = false;
    var t = state.tool;
    if (t === 'spawn') { spawnAt(world, x, y); return; }
    if (t === 'bomb') { explode(world, x, y); return; }
    if (t === 'erase') {
      var hit = bodyAt(world, x, y);
      if (hit) { world.removeBody(hit); if (state.onChange) state.onChange(); }
      return;
    }
    if (t === 'pin' || t === 'rope' || t === 'spring') {
      var target = bodyAt(world, x, y);
      var anchor = target || GW.Joints.anchorBody(x, y);
      if (!state.connectFirst) {
        state.connectFirst = { body: anchor, x: x, y: y, isAnchor: !target };
        return;
      }
      var f = state.connectFirst, J = GW.Joints;
      if (f.body === anchor) { state.connectFirst = null; return; }
      if (t === 'pin') world.addJoint(J.pin(f.body, anchor, (f.x + x) / 2, (f.y + y) / 2));
      else if (t === 'rope') world.addJoint(J.rope(f.body, anchor, f.x, f.y, x, y));
      else world.addJoint(J.spring(f.body, anchor, f.x, f.y, x, y));
      state.connectFirst = null;
      if (state.onChange) state.onChange();
      return;
    }
    // drag
    var b = bodyAt(world, x, y);
    if (b) {
      state.dragBody = b;
      state.dragOff = { x: b.x - x, y: b.y - y };
      world.wakeBody(b);
      GW.Game.selected = b;
    }
  }
  function pointerMove(world, x, y) {
    state.mouse.x = x; state.mouse.y = y;
    if (state.dragBody && state.mouse.down) {
      // spring drag: the body is pulled toward the cursor and keeps the
      // velocity of the pull, so a fast flick throws it — and it cannot
      // tunnel through a wall the way a hard teleport could.
      var b = state.dragBody;
      var nx = snap(x + state.dragOff.x), ny = snap(y + state.dragOff.y);
      var vx = (nx - b.x) * 14, vy = (ny - b.y) * 14;
      var sp = Math.sqrt(vx * vx + vy * vy), max = 1500;
      if (sp > max) { vx *= max / sp; vy *= max / sp; }
      b.vx = vx; b.vy = vy;
      b.x += (nx - b.x) * 0.55; b.y += (ny - b.y) * 0.55;
      b.va *= 0.8;
      world.wakeBody(b);
      state.dragMoved = true;
    }
  }
  function pointerUp(world) {
    state.mouse.down = false;
    if (state.dragBody) { state.dragBody.vx *= 0.3; state.dragBody.vy *= 0.3; }
    state.dragBody = null;
  }

  function rotateSelected(world, dir) {
    var b = GW.Game.selected;
    if (b && !b.isStatic) { world.wakeBody(b); b.angle += dir * Math.PI / 12; }
  }

  return {
    state: state, bodyAt: bodyAt, spawnAt: spawnAt, spawnCar: spawnCar,
    spawnMachineKit: spawnMachineKit,
    explode: explode, pointerDown: pointerDown, pointerMove: pointerMove,
    pointerUp: pointerUp, rotateSelected: rotateSelected, snap: snap
  };
})();

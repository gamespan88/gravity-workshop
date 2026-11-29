'use strict';
/* GRAVITY WORKSHOP — joints.js
 * Connections between bodies: pin (revolute) joints that let parts rotate
 * around a shared point, distance ropes that only pull, springs that push and
 * pull, plus the two force attachments — thrusters and balloons.
 * One job: constrain and push. Collision lives in engine.js. */
window.GW = window.GW || {};

GW.Joints = (function () {
  function localAnchor(body, wx, wy) {
    var c = Math.cos(-body.angle), s = Math.sin(-body.angle);
    var dx = wx - body.x, dy = wy - body.y;
    return { x: dx * c - dy * s, y: dx * s + dy * c };
  }
  function worldAnchor(body, local) {
    var c = Math.cos(body.angle), s = Math.sin(body.angle);
    return { x: body.x + local.x * c - local.y * s, y: body.y + local.x * s + local.y * c };
  }
  function pointVel(body, wx, wy) {
    var rx = wx - body.x, ry = wy - body.y;
    return { x: body.vx - body.va * ry, y: body.vy + body.va * rx };
  }
  function applyAt(body, ix, iy, wx, wy) {
    if (body.isStatic) return;
    body.vx += ix * body.invMass; body.vy += iy * body.invMass;
    var rx = wx - body.x, ry = wy - body.y;
    body.va += body.invI * (rx * iy - ry * ix);
  }
  function wakeBoth(j) {
    if (j.a && !j.a.isStatic) { j.a.sleeping = false; j.a.sleepTimer = 0; }
    if (j.b && !j.b.isStatic) { j.b.sleeping = false; j.b.sleepTimer = 0; }
  }

  /* Pin (revolute): the two anchors must coincide. Solved in two parts —
   * a positional pull that closes the gap, and a point-velocity impulse
   * (with rotational terms) that stops the anchors drifting apart. */
  function pin(a, b, wx, wy) {
    var j = {
      kind: 'pin', a: a, b: b,
      la: localAnchor(a, wx, wy), lb: localAnchor(b, wx, wy),
      solve: function () {
        var ima = a.isStatic || a.sleeping ? 0 : a.invMass;
        var imb = b.isStatic || b.sleeping ? 0 : b.invMass;
        var tm = ima + imb;
        if (!tm) return;
        wakeBoth(j);
        var pa = worldAnchor(a, j.la), pb = worldAnchor(b, j.lb);
        var dx = pb.x - pa.x, dy = pb.y - pa.y;
        if (dx || dy) {
          if (!a.isStatic) { a.x += dx * (ima / tm) * 0.85; a.y += dy * (ima / tm) * 0.85; }
          if (!b.isStatic) { b.x -= dx * (imb / tm) * 0.85; b.y -= dy * (imb / tm) * 0.85; }
        }
        pa = worldAnchor(a, j.la); pb = worldAnchor(b, j.lb);
        var va = pointVel(a, pa.x, pa.y), vb = pointVel(b, pb.x, pb.y);
        var rvx = vb.x - va.x, rvy = vb.y - va.y;
        // effective mass at the anchor, including rotation
        var rax = pa.x - a.x, ray = pa.y - a.y, rbx = pb.x - b.x, rby = pb.y - b.y;
        var iiA = a.isStatic ? 0 : a.invI, iiB = b.isStatic ? 0 : b.invI;
        var kxx = tm + iiA * ray * ray + iiB * rby * rby;
        var kyy = tm + iiA * rax * rax + iiB * rbx * rbx;
        var ix = -rvx / (kxx || 1), iy = -rvy / (kyy || 1);
        if (!a.isStatic) applyAt(a, -ix, -iy, pa.x, pa.y);
        if (!b.isStatic) applyAt(b, ix, iy, pb.x, pb.y);
      }
    };
    return j;
  }

  /* Rope: a max-distance constraint — pulls only when taut. */
  function rope(a, b, wx1, wy1, wx2, wy2) {
    var la = localAnchor(a, wx1, wy1), lb = localAnchor(b, wx2, wy2);
    var pa0 = { x: wx1, y: wy1 }, pb0 = { x: wx2, y: wy2 };
    var rest = Math.sqrt((pb0.x - pa0.x) * (pb0.x - pa0.x) + (pb0.y - pa0.y) * (pb0.y - pa0.y));
    var j = {
      kind: 'rope', a: a, b: b, la: la, lb: lb, rest: rest,
      solve: function () {
        var pa = worldAnchor(a, la), pb = worldAnchor(b, lb);
        var dx = pb.x - pa.x, dy = pb.y - pa.y;
        var d = Math.sqrt(dx * dx + dy * dy) || 0.0001;
        if (d <= rest) return;
        wakeBoth(j);
        var nx = dx / d, ny = dy / d, over = d - rest;
        var wa = a.isStatic ? 0 : a.invMass, wb = b.isStatic ? 0 : b.invMass, tot = wa + wb;
        if (!tot) return;
        if (!a.isStatic) { a.x += nx * over * (wa / tot); a.y += ny * over * (wa / tot); }
        if (!b.isStatic) { b.x -= nx * over * (wb / tot); b.y -= ny * over * (wb / tot); }
        var va = pointVel(a, pa.x, pa.y), vb = pointVel(b, pb.x, pb.y);
        var rel = (vb.x - va.x) * nx + (vb.y - va.y) * ny;
        if (rel > 0) {
          var imp = rel / tot;
          if (!a.isStatic) applyAt(a, nx * imp * 1, ny * imp * 1, pa.x, pa.y);
          if (!b.isStatic) applyAt(b, -nx * imp * 1, -ny * imp * 1, pb.x, pb.y);
        }
      }
    };
    return j;
  }

  /* Spring: Hooke force toward the rest length, applied as a force during
   * prepare (engine calls prepare before the constraint iterations). */
  function spring(a, b, wx1, wy1, wx2, wy2, stiffness) {
    var la = localAnchor(a, wx1, wy1), lb = localAnchor(b, wx2, wy2);
    var dx0 = wx2 - wx1, dy0 = wy2 - wy1;
    var j = {
      kind: 'spring', a: a, b: b, la: la, lb: lb,
      rest: Math.sqrt(dx0 * dx0 + dy0 * dy0), k: stiffness || 14,
      prepare: function (dt) {
        var pa = worldAnchor(a, la), pb = worldAnchor(b, lb);
        var dx = pb.x - pa.x, dy = pb.y - pa.y;
        var d = Math.sqrt(dx * dx + dy * dy) || 0.0001;
        var stretch = d - j.rest;
        if (Math.abs(stretch) < 0.01) return;
        wakeBoth(j);
        // force magnitude, capped so a violent stretch cannot explode
        var f = Math.max(-900, Math.min(900, stretch * j.k));
        var fx = dx / d * f, fy = dy / d * f;
        // apply as velocity change over dt, scaled by each body's own mass
        if (!a.isStatic && !a.sleeping) { a.vx += fx * a.invMass * dt * 60 * 0.016; a.vy += fy * a.invMass * dt * 60 * 0.016; }
        if (!b.isStatic && !b.sleeping) { b.vx -= fx * b.invMass * dt * 60 * 0.016; b.vy -= fy * b.invMass * dt * 60 * 0.016; }
      },
      solve: function () { /* force-based: nothing to iterate */ }
    };
    return j;
  }

  /* Anchor point in the world that behaves like a static body. */
  function anchorBody(x, y) {
    return {
      id: -1, shape: 'box', x: x, y: y, vx: 0, vy: 0, angle: 0, va: 0,
      hw: 4, hh: 4, isStatic: true, invMass: 0, invI: 0, mass: Infinity,
      sleeping: false, friction: 0.5, restitution: 0, attachments: []
    };
  }

  /* Attachments: continuous forces, wired as body.forceFn by game code. */
  function thrusterForce(strength) {
    return function (b, dt) {
      // thrust points "up" out of the block's top face; heavier blocks
      // accelerate less, but everything lifts eventually — predictable.
      var c = Math.cos(b.angle - Math.PI / 2), s = Math.sin(b.angle - Math.PI / 2);
      var accel = strength * 4 / (b.mass + 4);
      b.vx += c * accel * dt;
      b.vy += s * accel * dt;
      b.firing = true;
    };
  }
  function balloonForce(lift) {
    return function (b, dt, world) {
      var g = Math.abs(world.gravity.y) || 980;
      b.vy -= g * lift * dt; // lift measured in gravities
    };
  }

  return {
    pin: pin, rope: rope, spring: spring, anchorBody: anchorBody,
    localAnchor: localAnchor, worldAnchor: worldAnchor,
    thrusterForce: thrusterForce, balloonForce: balloonForce
  };
})();

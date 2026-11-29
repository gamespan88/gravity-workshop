'use strict';
/* GRAVITY WORKSHOP — engine.js
 * Rigid-body physics core: fixed-step integration, broadphase, SAT collision
 * for oriented boxes, circle vs circle and circle vs box, impulse solver with
 * friction and restitution, positional correction and body sleeping.
 * One job: simulate. It knows nothing about tools, missions or drawing. */
window.GW = window.GW || {};

GW.Engine = (function () {
  var STEP = 1 / 60;          // fixed timestep (seconds)
  var ITERATIONS = 10;        // solver iterations per step
  var SLEEP_SPEED = 8;        // px/s below which a body may fall asleep
  var SLEEP_ANGULAR = 0.08;   // rad/s
  var SLEEP_TIME = 0.55;      // seconds of calm before sleeping
  var MAX_BODIES = 400;

  function World() {
    this.bodies = [];
    this.joints = [];
    this.gravity = { x: 0, y: 980 };   // px/s^2, Earth default
    this.time = 0;
    this.contacts = [];                // last step's contacts (for effects)
    this.removedCount = 0;
    this.bounds = { w: 1600, h: 1200 }; // bodies far below this are removed
  }

  World.prototype.addBody = function (b) {
    if (this.bodies.length >= MAX_BODIES) return null;
    this.bodies.push(b);
    return b;
  };
  World.prototype.removeBody = function (b) {
    var i = this.bodies.indexOf(b);
    if (i >= 0) this.bodies.splice(i, 1);
    for (var j = this.joints.length - 1; j >= 0; j--) {
      if (this.joints[j].a === b || this.joints[j].b === b) this.joints.splice(j, 1);
    }
    b.dead = true;
  };
  World.prototype.addJoint = function (j) { this.joints.push(j); return j; };
  World.prototype.removeJoint = function (j) {
    var i = this.joints.indexOf(j);
    if (i >= 0) this.joints.splice(i, 1);
  };
  World.prototype.clear = function () {
    this.bodies.length = 0; this.joints.length = 0; this.removedCount = 0;
  };
  World.prototype.wakeAll = function () {
    for (var i = 0; i < this.bodies.length; i++) wake(this.bodies[i]);
  };

  function wake(b) { if (b) { b.sleeping = false; b.sleepTimer = 0; } }
  World.prototype.wakeBody = wake;

  /* ---------- geometry helpers ---------- */
  function corners(b) {
    var c = Math.cos(b.angle), s = Math.sin(b.angle);
    var hw = b.hw, hh = b.hh, out = [];
    var pts = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
    for (var i = 0; i < 4; i++) {
      out.push({
        x: b.x + pts[i][0] * c - pts[i][1] * s,
        y: b.y + pts[i][0] * s + pts[i][1] * c
      });
    }
    return out;
  }
  function axesOf(b) {
    var c = Math.cos(b.angle), s = Math.sin(b.angle);
    return [{ x: c, y: s }, { x: -s, y: c }];
  }
  function project(pts, ax) {
    var min = Infinity, max = -Infinity;
    for (var i = 0; i < pts.length; i++) {
      var d = pts[i].x * ax.x + pts[i].y * ax.y;
      if (d < min) min = d; if (d > max) max = d;
    }
    return { min: min, max: max };
  }
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  /* ---------- narrowphase: each returns a contact or null ----------
   * Contact: { a, b, nx, ny, depth, px, py } normal points from a to b. */
  function collideBoxBox(a, b) {
    var pa = corners(a), pb = corners(b);
    var axes = axesOf(a).concat(axesOf(b));
    var best = null;
    for (var i = 0; i < 4; i++) {
      var ax = axes[i];
      var ra = project(pa, ax), rb = project(pb, ax);
      var overlap = Math.min(ra.max, rb.max) - Math.max(ra.min, rb.min);
      if (overlap <= 0) return null;
      if (!best || overlap < best.depth) {
        var dir = (b.x - a.x) * ax.x + (b.y - a.y) * ax.y;
        best = { nx: dir < 0 ? -ax.x : ax.x, ny: dir < 0 ? -ax.y : ax.y, depth: overlap };
      }
    }
    // contact point: deepest corner of b inside a, else deepest of a inside b
    var pt = deepestInside(pb, a) || deepestInside(pa, b) || { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    best.a = a; best.b = b; best.px = pt.x; best.py = pt.y;
    return best;
  }
  function deepestInside(pts, box) {
    var c = Math.cos(-box.angle), s = Math.sin(-box.angle), best = null, bestD = -Infinity;
    for (var i = 0; i < pts.length; i++) {
      var dx = pts[i].x - box.x, dy = pts[i].y - box.y;
      var lx = dx * c - dy * s, ly = dx * s + dy * c;
      if (Math.abs(lx) <= box.hw && Math.abs(ly) <= box.hh) {
        var d = Math.min(box.hw - Math.abs(lx), box.hh - Math.abs(ly));
        if (d > bestD) { bestD = d; best = pts[i]; }
      }
    }
    return best;
  }
  function collideCircleCircle(a, b) {
    var dx = b.x - a.x, dy = b.y - a.y, r = a.r + b.r;
    var d2 = dx * dx + dy * dy;
    if (d2 >= r * r) return null;
    var d = Math.sqrt(d2) || 0.0001;
    return { a: a, b: b, nx: dx / d, ny: dy / d, depth: r - d, px: a.x + dx / d * a.r, py: a.y + dy / d * a.r };
  }
  function collideCircleBox(circ, box) {
    var c = Math.cos(-box.angle), s = Math.sin(-box.angle);
    var dx = circ.x - box.x, dy = circ.y - box.y;
    var lx = dx * c - dy * s, ly = dx * s + dy * c;
    var qx = clamp(lx, -box.hw, box.hw), qy = clamp(ly, -box.hh, box.hh);
    var ddx = lx - qx, ddy = ly - qy, d2 = ddx * ddx + ddy * ddy;
    if (d2 > circ.r * circ.r) return null;
    var bc = Math.cos(box.angle), bs = Math.sin(box.angle);
    var nx, ny, depth, px, py;
    if (d2 > 1e-9) {
      var d = Math.sqrt(d2);
      nx = (ddx / d) * bc - (ddy / d) * bs; ny = (ddx / d) * bs + (ddy / d) * bc;
      depth = circ.r - d;
      px = box.x + qx * bc - qy * bs; py = box.y + qx * bs + qy * bc;
    } else {
      // circle centre inside the box: push out along the smallest exit
      var ex = box.hw - Math.abs(lx), ey = box.hh - Math.abs(ly);
      if (ex < ey) { var sx = lx > 0 ? 1 : -1; nx = sx * bc; ny = sx * bs; depth = ex + circ.r; }
      else { var sy = ly > 0 ? 1 : -1; nx = -sy * bs; ny = sy * bc; depth = ey + circ.r; }
      px = circ.x; py = circ.y;
    }
    // normal must point from box to circle
    return { a: box, b: circ, nx: nx, ny: ny, depth: depth, px: px, py: py };
  }
  function collide(a, b) {
    if (a.shape === 'circle' && b.shape === 'circle') return collideCircleCircle(a, b);
    if (a.shape === 'box' && b.shape === 'box') return collideBoxBox(a, b);
    if (a.shape === 'circle' && b.shape === 'box') {
      var c = collideCircleBox(a, b);
      if (c) { c.a = a; c.b = b; c.nx = -c.nx; c.ny = -c.ny; }
      return c;
    }
    return collideCircleBox(b, a);
  }

  /* ---------- solver ---------- */
  function solveContact(ct) {
    var a = ct.a, b = ct.b;
    // wake a sleeper when its partner arrives with real speed
    if (a.sleeping && !b.sleeping && Math.abs(b.vx) + Math.abs(b.vy) > 130) wake(a);
    if (b.sleeping && !a.sleeping && Math.abs(a.vx) + Math.abs(a.vy) > 130) wake(b);
    var rax = ct.px - a.x, ray = ct.py - a.y;
    var rbx = ct.px - b.x, rby = ct.py - b.y;
    var vax = a.vx - a.va * ray, vay = a.vy + a.va * rax;
    var vbx = b.vx - b.va * rby, vby = b.vy + b.va * rbx;
    var rvx = vbx - vax, rvy = vby - vay;
    var velN = rvx * ct.nx + rvy * ct.ny;
    var raCN = rax * ct.ny - ray * ct.nx, rbCN = rbx * ct.ny - rby * ct.nx;
    var massN = a.invMass + b.invMass + a.invI * raCN * raCN + b.invI * rbCN * rbCN;
    if (massN <= 0) return;
    // restitution: only bounce on a genuinely fast approach, so resting
    // stacks stay calm; the target normal velocity is -e * velN.
    var e = velN < -60 ? Math.max(a.restitution, b.restitution) : 0;
    var jimp = (-e * velN - velN) / massN;
    if (jimp > 0) {
      applyImpulse(a, b, ct.nx * jimp, ct.ny * jimp, rax, ray, rbx, rby);
      ct.impact = -velN;
    }
    // friction
    vax = a.vx - a.va * ray; vay = a.vy + a.va * rax;
    vbx = b.vx - b.va * rby; vby = b.vy + b.va * rbx;
    rvx = vbx - vax; rvy = vby - vay;
    var tx = -ct.ny, ty = ct.nx;
    var velT = rvx * tx + rvy * ty;
    var raCT = rax * ty - ray * tx, rbCT = rbx * ty - rby * tx;
    var massT = a.invMass + b.invMass + a.invI * raCT * raCT + b.invI * rbCT * rbCT;
    if (massT > 0) {
      var mu = Math.sqrt(a.friction * b.friction);
      var jt = -velT / massT;
      var maxF = mu * Math.max(0, jimp);
      jt = clamp(jt, -maxF, maxF);
      applyImpulse(a, b, tx * jt, ty * jt, rax, ray, rbx, rby);
    }
    // positional correction (split by inverse mass)
    var totalInv = a.invMass + b.invMass;
    if (totalInv > 0 && ct.depth > 0.05) {
      var corr = (ct.depth - 0.05) * 0.6 / totalInv;
      if (!a.isStatic && !a.sleeping) { a.x -= ct.nx * corr * a.invMass; a.y -= ct.ny * corr * a.invMass; }
      if (!b.isStatic && !b.sleeping) { b.x += ct.nx * corr * b.invMass; b.y += ct.ny * corr * b.invMass; }
    }
  }
  function applyImpulse(a, b, ix, iy, rax, ray, rbx, rby) {
    // a sleeping body behaves as static until something hits it hard
    if (!a.isStatic && !a.sleeping) { a.vx -= ix * a.invMass; a.vy -= iy * a.invMass; a.va -= a.invI * (rax * iy - ray * ix); }
    if (!b.isStatic && !b.sleeping) { b.vx += ix * b.invMass; b.vy += iy * b.invMass; b.va += b.invI * (rbx * iy - rby * ix); }
  }

  /* ---------- stepping ---------- */
  World.prototype.step = function (dt) {
    var i, b;
    this.time += dt;
    // external forces & attachments (thrusters, balloons, drive torque)
    for (i = 0; i < this.bodies.length; i++) {
      b = this.bodies[i];
      if (b.isStatic || b.sleeping) continue;
      b.vx += this.gravity.x * dt; b.vy += this.gravity.y * dt;
      if (b.forceFn) b.forceFn(b, dt, this);
      if (b.torqueDrive) { b.va += b.torqueDrive * dt; }
      b.vx *= (1 - b.damping * dt); b.vy *= (1 - b.damping * dt);
      b.va *= (1 - b.angDamping * dt);
    }
    // integrate
    for (i = 0; i < this.bodies.length; i++) {
      b = this.bodies[i];
      if (b.isStatic || b.sleeping) continue;
      b.x += b.vx * dt; b.y += b.vy * dt; b.angle += b.va * dt;
    }
    // joints pre-solve
    for (i = 0; i < this.joints.length; i++) if (this.joints[i].prepare) this.joints[i].prepare(dt);
    // collide + solve
    this.contacts.length = 0;
    var pairs = this.broadphase();
    for (var it = 0; it < ITERATIONS; it++) {
      for (i = 0; i < pairs.length; i++) {
        var ct = collide(pairs[i][0], pairs[i][1]);
        if (ct) { solveContact(ct); if (it === 0) this.contacts.push(ct); }
      }
      for (i = 0; i < this.joints.length; i++) if (this.joints[i].solve) this.joints[i].solve();
    }
    // sleeping & cleanup
    for (i = this.bodies.length - 1; i >= 0; i--) {
      b = this.bodies[i];
      if (b.isStatic) continue;
      if (b.y > this.bounds.h + 400 || b.x < -600 || b.x > this.bounds.w + 600) {
        this.removeBody(b); this.removedCount++; continue;
      }
      var sp = Math.abs(b.vx) + Math.abs(b.vy);
      if (sp < SLEEP_SPEED && Math.abs(b.va) < SLEEP_ANGULAR && this.gravity.y !== 0) {
        b.sleepTimer += dt;
        if (b.sleepTimer > SLEEP_TIME) { b.sleeping = true; b.vx = 0; b.vy = 0; b.va = 0; }
      } else b.sleepTimer = 0;
    }
  };

  World.prototype.broadphase = function () {
    // simple sweep on x with AABB overlap test — plenty for a few hundred bodies
    var list = this.bodies, pairs = [], i, j;
    var boxes = [];
    for (i = 0; i < list.length; i++) boxes.push({ b: list[i], r: aabbRadius(list[i]) });
    boxes.sort(function (p, q) { return (p.b.x - p.r) - (q.b.x - q.r); });
    for (i = 0; i < boxes.length; i++) {
      for (j = i + 1; j < boxes.length; j++) {
        if (boxes[j].b.x - boxes[j].r > boxes[i].b.x + boxes[i].r) break;
        var a = boxes[i].b, b = boxes[j].b;
        if (a.isStatic && b.isStatic) continue;
        if (a.sleeping && b.sleeping) continue;
        if (a.group && a.group === b.group && a.noCollideGroup) continue;
        if (Math.abs(a.y - b.y) > boxes[i].r + boxes[j].r) continue;
        pairs.push([a, b]);
      }
    }
    return pairs;
  };
  function aabbRadius(b) {
    if (b.shape === 'circle') return b.r;
    return Math.sqrt(b.hw * b.hw + b.hh * b.hh);
  }

  return { World: World, STEP: STEP, corners: corners, clamp: clamp };
})();

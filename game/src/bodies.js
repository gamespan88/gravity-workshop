'use strict';
/* GRAVITY WORKSHOP — bodies.js
 * Body factories and the material table. Every part the player can spawn is
 * made here: crates, balls, planks, wheels and triangle ramps, in five
 * materials with distinct density, friction, bounciness and look.
 * One job: create bodies. Physics lives in engine.js, drawing in render.js. */
window.GW = window.GW || {};

GW.Bodies = (function () {
  var idCounter = 1;

  var MATERIALS = {
    wood:  { name: 'Wood',  density: 0.0016, friction: 0.55, restitution: 0.08, fill: '#b9824e', edge: '#7c5227', dark: '#96683a' },
    steel: { name: 'Steel', density: 0.0042, friction: 0.35, restitution: 0.22, fill: '#9fb2c1', edge: '#5d7183', dark: '#7e96a9' },
    ice:   { name: 'Ice',   density: 0.0013, friction: 0.04, restitution: 0.12, fill: '#cfeef7', edge: '#7fb8cc', dark: '#a8d8e8' },
    rubber:{ name: 'Rubber',density: 0.0011, friction: 0.95, restitution: 0.78, fill: '#e2607a', edge: '#a83a52', dark: '#c94f6a' },
    stone: { name: 'Stone', density: 0.0034, friction: 0.8,  restitution: 0.03, fill: '#8d8d94', edge: '#5a5a61', dark: '#74747c' }
  };
  var MATERIAL_KEYS = ['wood', 'steel', 'ice', 'rubber', 'stone'];

  function base(x, y, matKey) {
    var m = MATERIALS[matKey] || MATERIALS.wood;
    return {
      id: idCounter++, shape: 'box', x: x, y: y, vx: 0, vy: 0,
      angle: 0, va: 0, hw: 10, hh: 10, r: 0,
      material: matKey, mat: m, part: 'crate',
      isStatic: false, sleeping: false, sleepTimer: 0,
      damping: 0.01, angDamping: 0.05,
      friction: m.friction, restitution: m.restitution,
      invMass: 0, invI: 0, mass: 0,
      forceFn: null, torqueDrive: 0, group: 0, noCollideGroup: false,
      attachments: [], // e.g. 'thruster', 'balloon' — drawn by render, forced by factories
      dead: false, bornAt: 0
    };
  }
  function finishBox(b, w, h) {
    b.hw = w / 2; b.hh = h / 2;
    var area = w * h;
    b.mass = area * b.mat.density;
    b.invMass = 1 / b.mass;
    var inertia = b.mass * (w * w + h * h) / 12;
    b.invI = 1 / inertia;
    return b;
  }
  function finishCircle(b, r) {
    b.shape = 'circle'; b.r = r;
    b.mass = Math.PI * r * r * b.mat.density;
    b.invMass = 1 / b.mass;
    b.invI = 1 / (0.5 * b.mass * r * r);
    return b;
  }

  function crate(x, y, size, matKey) {
    var b = base(x, y, matKey || 'wood'); b.part = 'crate';
    return finishBox(b, size || 44, size || 44);
  }
  function plank(x, y, len, matKey) {
    var b = base(x, y, matKey || 'wood'); b.part = 'plank';
    return finishBox(b, len || 130, 16);
  }
  function ball(x, y, r, matKey) {
    var b = base(x, y, matKey || 'rubber'); b.part = 'ball';
    b.angDamping = 0.01; // balls keep rolling
    return finishCircle(b, r || 22);
  }
  function wheel(x, y, r, matKey) {
    var b = base(x, y, matKey || 'rubber'); b.part = 'wheel';
    b.friction = Math.max(b.friction, 0.9); // wheels grip
    b.angDamping = 0.02;                       // but they stop when undriven
    b.damping = 0.02;
    return finishCircle(b, r || 24);
  }
  function ramp(x, y, w, h, matKey) {
    // a right-triangle wedge, simulated as a box but drawn as a wedge;
    // its sloped face is faked by a static-friendly low profile: we keep the
    // box collider (predictable) and the drawing sells the slope.
    var b = base(x, y, matKey || 'wood'); b.part = 'ramp';
    return finishBox(b, w || 120, h || 48);
  }
  function staticBox(x, y, w, h, matKey) {
    var b = base(x, y, matKey || 'stone'); b.part = 'static';
    b.isStatic = true; b.invMass = 0; b.invI = 0; b.mass = Infinity;
    b.hw = w / 2; b.hh = h / 2;
    return b;
  }
  function star(x, y) {
    var b = crate(x, y, 40, 'wood'); b.part = 'star'; b.isStar = true;
    b.fillOverride = '#ffd94d';
    b.mat = { name: 'Gold', density: b.mat.density, friction: 0.5, restitution: 0.3, fill: '#ffd94d', edge: '#c9930a', dark: '#e0aa16' };
    b.friction = 0.5; b.restitution = 0.3;
    return b;
  }

  return {
    MATERIALS: MATERIALS, MATERIAL_KEYS: MATERIAL_KEYS,
    crate: crate, plank: plank, ball: ball, wheel: wheel, ramp: ramp,
    staticBox: staticBox, star: star
  };
})();

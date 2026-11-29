'use strict';
/* GRAVITY WORKSHOP — cannon.js
 * The cannon: a fixed-base part that aims right and, every few seconds,
 * fires a steel ball with a muzzle flash, a puff of dust and a visible
 * recoil kick. This file owns the cannon body factory and its firing
 * clock; game.js calls step() once a frame. Bodies come from bodies.js,
 * the flash and dust from render.js — this file only conducts the shots.
 * One job: make cannons, and make them fire. */
window.GW = window.GW || {};

GW.Cannon = (function () {
  var MUZZLE_DX = 42;    // where the barrel ends, ahead of the body centre
  var BALL_SPEED = 640;

  function make(x, y) {
    var b = GW.Bodies.staticBox(x, y, 54, 40, 'steel');
    b.part = 'cannon';
    b.cool = 1.4;        // seconds until the first shot
    b.fireEvery = 2.8;   // seconds between shots
    b.recoil = 0;        // 1 just after firing, decays to 0 (renderer reads it)
    return b;
  }

  function muzzle(b) { return { x: b.x + MUZZLE_DX, y: b.y - 2 }; }

  function fire(world, b) {
    var m = muzzle(b);
    var ball = GW.Bodies.ball(m.x + 16, m.y, 14, 'steel');
    ball.part = 'cannonball';
    ball.vx = BALL_SPEED; ball.vy = -50;
    ball.bornAt = world.time;
    world.addBody(ball);
    b.recoil = 1;
    GW.Render.muzzleFx(m.x + 4, m.y);
    if (GW.Tools.state.onChange) GW.Tools.state.onChange();
  }

  function step(world, dt) {
    for (var i = 0; i < world.bodies.length; i++) {
      var b = world.bodies[i];
      if (b.part !== 'cannon' || b.dead) continue;
      if (b.recoil > 0) b.recoil = Math.max(0, b.recoil - dt * 4.5);
      b.cool -= dt;
      if (b.cool <= 0) { b.cool = b.fireEvery; fire(world, b); }
    }
  }

  return { make: make, step: step, muzzle: muzzle };
})();

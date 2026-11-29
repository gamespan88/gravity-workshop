'use strict';
/* GRAVITY WORKSHOP — missions.js
 * The four challenges: each sets up a scene, states one clear goal, checks
 * its win condition every step and raises the win banner. Free play is
 * mission "free" — no setup, no check. Goals beyond free play, per the brief.
 * One job: define challenges. Building the demo scene lives in game.js. */
window.GW = window.GW || {};

GW.Missions = (function () {
  var FLOOR_Y = 560;   // top surface of the ground in mission scenes

  function ground(world, w) {
    var B = GW.Bodies;
    var g = B.staticBox(w / 2, FLOOR_Y + 30, w, 60, 'stone');
    g.part = 'ground';
    world.addBody(g);
    return g;
  }
  function banner(text) { GW.Game.showBanner(text); }

  var LIST = {
    free: {
      name: 'Free Play', goal: 'Build anything. Topple it. Build it better.',
      setup: function (world, w) { ground(world, w); GW.Game.buildDemo(world); },
      check: function () { return false; }
    },

    delivery: {
      name: 'Delivery', goal: 'Get the gold STAR CRATE into the green goal zone.',
      zone: { x: 1180, y: FLOOR_Y - 90, w: 150, h: 180 },
      setup: function (world, w) {
        ground(world, w);
        var B = GW.Bodies;
        // start shelf on the left, a gap, then the goal platform on the right
        world.addBody(B.staticBox(150, FLOOR_Y - 60, 220, 16, 'wood'));
        world.addBody(B.staticBox(1255, FLOOR_Y - 8, 170, 16, 'steel'));
        var star = B.star(150, FLOOR_Y - 105);
        world.addBody(star);
        this.star = star;
        GW.Game.hint('Tip: build a ramp or a bridge, or balloon the crate across.');
      },
      check: function (world) {
        if (!this.star) return false;
        if (this.star.dead) { // the crate fell off-world: bring it back
          this.star = GW.Bodies.star(150, FLOOR_Y - 105);
          world.addBody(this.star);
          GW.Game.hint('The star crate fell off the world — it has been returned to the shelf.');
          return false;
        }
        var z = this.zone, s = this.star;
        return Math.abs(s.x - z.x) < z.w / 2 && Math.abs(s.y - z.y) < z.h / 2 &&
               Math.abs(s.vx) < 40 && Math.abs(s.vy) < 40;
      },
      winText: 'DELIVERED! The star crate reached the zone.'
    },

    bridge: {
      name: 'Bridge', goal: 'Build a bridge over the gap, then drive the car (A / D) to the flag.',
      gap: { x0: 480, x1: 800 },
      setup: function (world, w) {
        var B = GW.Bodies;
        // two cliffs with a gap between them; ground only under the cliffs
        var left = B.staticBox(240, FLOOR_Y + 30, 480, 60, 'stone'); left.part = 'ground';
        var right = B.staticBox(1010, FLOOR_Y + 30, 540, 60, 'stone'); right.part = 'ground';
        world.addBody(left); world.addBody(right);
        this.car = GW.Tools.spawnCar(world, 180, FLOOR_Y - 60);
        this.flagX = 1180;
        GW.Game.hint('Tip: lay planks across the gap, pin their ends, then drive with A / D.');
      },
      check: function (world) {
        if (!this.car || !this.car.chassis || this.car.chassis.dead) return false;
        return this.car.chassis.x > this.flagX;
      },
      winText: 'CROSSING COMPLETE! The car reached the flag.'
    },

    demolition: {
      name: 'Demolition', goal: 'Knock EVERY block off the platform. Wrecking ball provided.',
      setup: function (world, w) {
        ground(world, w);
        var B = GW.Bodies, J = GW.Joints;
        world.addBody(B.staticBox(820, FLOOR_Y - 10, 340, 20, 'steel'));
        this.blocks = [];
        for (var r = 0; r < 3; r++) {
          for (var i = 0; i < 4 - (r === 2 ? 1 : 0); i++) {
            var b = B.crate(730 + i * 52 + r * 24, FLOOR_Y - 45 - r * 47, 44, r === 1 ? 'steel' : 'wood');
            world.addBody(b); this.blocks.push(b);
          }
        }
        // wrecking ball on a rope from a crane arm
        world.addBody(B.staticBox(300, 120, 200, 18, 'steel'));
        var ball = B.ball(300, 300, 30, 'steel'); ball.part = 'wrecking';
        world.addBody(ball);
        world.addJoint(J.rope(J.anchorBody(300, 128), ball, 300, 128, 300, 272));
        this.ball = ball;
        GW.Game.hint('Tip: drag the wrecking ball back and let go — or drop a bomb (B).');
      },
      check: function (world) {
        if (!this.blocks) return false;
        for (var i = 0; i < this.blocks.length; i++) {
          var b = this.blocks[i];
          if (!b.dead && b.y < FLOOR_Y - 25 && Math.abs(b.x - 820) < 190) return false;
        }
        return true;
      },
      winText: 'DEMOLISHED! Every block is off the platform.'
    },

    tower: {
      name: 'Tower', goal: 'Stack 8 crates above the dashed line and hold them there for 3 seconds.',
      lineY: FLOOR_Y - 8 * 46,
      setup: function (world, w) {
        ground(world, w);
        var B = GW.Bodies;
        this.crates = [];
        for (var i = 0; i < 8; i++) {
          var c = B.crate(180 + i * 62, FLOOR_Y - 30, 44, 'wood');
          world.addBody(c); this.crates.push(c);
        }
        this.holdTime = 0;
        GW.Game.hint('Tip: crates spawn from the palette — wood grips, ice slides. Q / E rotates.');
      },
      check: function (world, dt) {
        if (!this.crates) return false;
        // a crate counts as "in the tower" when its centre is in the upper
        // half of the stack zone and it is moving slowly; the win also needs
        // at least one crate top poking above the dashed line.
        var n = 0, topAbove = false;
        for (var i = 0; i < this.crates.length; i++) {
          var c = this.crates[i];
          if (c.dead) continue;
          if (c.y < FLOOR_Y - 4 * 46 && Math.abs(c.vx) + Math.abs(c.vy) < 60) n++;
          if (c.y - c.hh < this.lineY) topAbove = true;
        }
        if (n >= 8 && topAbove) { this.holdTime += dt; } else this.holdTime = 0;
        this.lastCount = n;
        return this.holdTime >= 3;
      },
      winText: 'TOWER STANDING! Eight crates held above the line.'
    }
  };

  var order = ['free', 'delivery', 'bridge', 'demolition', 'tower'];

  return { LIST: LIST, order: order, FLOOR_Y: FLOOR_Y };
})();

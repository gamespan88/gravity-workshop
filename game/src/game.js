'use strict';
/* GRAVITY WORKSHOP — game.js
 * Game state and the main loop: owns the world, runs the fixed-timestep
 * simulation, wires the toolbar / top bar / keyboard to tools.js, builds the
 * demo scene that greets the player, and checks mission wins.
 * One job: conduct. Physics, parts, tools, missions and drawing live in
 * their own files. */
window.GW = window.GW || {};

GW.Game = (function () {
  var VIEW_W = 1280, VIEW_H = 720;
  var world = new GW.Engine.World();
  world.bounds = { w: VIEW_W, h: VIEW_H };

  var canvas, ctx, stage;
  var view = { scale: 1, ox: 0, oy: 0 };
  var running = true, slowmo = false, acc = 0, lastTs = 0;
  var missionKey = 'free', mission = null, won = false;
  var keys = {};
  var demoBall = null;
  var demoTower = [];   // the demo tower's pieces, in build order (staging)
  var bannerTimer = 0;

  var G = {
    world: world, selected: null,
    get missionKey() { return missionKey; }
  };

  /* ---------- demo scene ---------- */
  function buildDemo(w) {
    var B = GW.Bodies, J = GW.Joints, F = GW.Missions.FLOOR_Y;
    // raised stone shelf on the left — the car's hill
    var hill = B.staticBox(215, F - 15, 330, 30, 'stone'); hill.part = 'ground';
    w.addBody(hill);
    // the car, parked on the hill
    GW.Tools.spawnCar(w, 215, F - 78);
    // a ramp block at the foot of the hill
    w.addBody(B.ramp(455, F - 24, 120, 48, 'wood'));
    // the tower: three crate levels with plank shelves and a plank roof,
    // 11 pieces of mixed wood / steel / rubber, waiting to be toppled.
    // Every piece rests exactly on the one below (crate hh 22, plank hh 8).
    var tx = 950;
    demoTower = [];
    function towerPiece(b) { w.addBody(b); demoTower.push(b); return b; }
    towerPiece(B.crate(tx - 26, F - 22, 44, 'wood'));    // level 1
    towerPiece(B.crate(tx + 26, F - 22, 44, 'wood'));
    towerPiece(B.plank(tx, F - 52, 150, 'wood'));        // shelf 1 (top F-60)
    towerPiece(B.crate(tx - 26, F - 82, 44, 'steel'));   // level 2
    towerPiece(B.crate(tx + 26, F - 82, 44, 'wood'));
    towerPiece(B.plank(tx, F - 112, 150, 'wood'));       // shelf 2 (top F-120)
    towerPiece(B.crate(tx - 26, F - 142, 44, 'wood'));   // level 3: centred pair, fully
    towerPiece(B.crate(tx + 26, F - 142, 44, 'rubber')); // supported by shelf 2 below
    towerPiece(B.plank(tx, F - 172, 170, 'steel'));      // roof (top F-180)
    towerPiece(B.crate(tx - 26, F - 202, 44, 'wood'));   // toppers
    towerPiece(B.crate(tx + 26, F - 202, 44, 'rubber'));
    // a six-crate pyramid on the ground left of the tower (3-2-1)
    var px = 705;
    w.addBody(B.crate(px - 46, F - 22, 44, 'wood'));
    w.addBody(B.crate(px, F - 22, 44, 'steel'));
    w.addBody(B.crate(px + 46, F - 22, 44, 'wood'));
    w.addBody(B.crate(px - 23, F - 66, 44, 'wood'));
    w.addBody(B.crate(px + 23, F - 66, 44, 'rubber'));
    w.addBody(B.crate(px, F - 110, 44, 'steel'));
    // crane arm + hanging wrecking ball on a rope
    w.addBody(B.staticBox(800, 96, 190, 16, 'steel'));
    var ball = B.ball(800, 262, 28, 'steel'); ball.part = 'wrecking';
    w.addBody(ball);
    w.addJoint(J.rope(J.anchorBody(800, 104), ball, 800, 104, 800, 234));
    demoBall = ball;
    // loose toys on the right: a balloon tethered to a crate, spare balls
    var crate = B.crate(1175, F - 22, 44, 'wood'); w.addBody(crate);
    var bal = B.ball(1175, F - 120, 20, 'rubber'); bal.part = 'balloon';
    bal.attachments.push('balloon');
    bal.forceFn = function (bb, dt, ww) { GW.Joints.balloonForce(1.15)(bb, dt, ww); };
    w.addBody(bal);
    w.addJoint(J.rope(crate, bal, 1175, F - 44, 1175, F - 100));
    w.addBody(B.ball(560, F - 22, 22, 'rubber'));
    w.addBody(B.ball(610, F - 22, 22, 'ice'));
    // a seesaw right of the tower: plank balanced on a ramp fulcrum,
    // a ball resting on its left end (plank bottom sits exactly on the
    // fulcrum's top face, F-48; the ball sits exactly on the plank, F-64).
    // The whole assembly clears the tower's right edge (x 1035): the plank's
    // left face is flush with it, so nothing spawns interpenetrated.
    w.addBody(B.ramp(1085, F - 24, 120, 48, 'wood'));
    w.addBody(B.plank(1110, F - 56, 170, 'wood'));
    w.addBody(B.ball(1045, F - 84, 20, 'rubber'));
    // extra loose balls: one on the hill, one past the balloon crate
    w.addBody(B.ball(110, F - 48, 18, 'wood'));
    w.addBody(B.ball(1225, F - 18, 18, 'ice'));
    return ball;
  }
  G.buildDemo = buildDemo;

  function topple() {
    if (demoBall && !demoBall.dead) {
      world.wakeBody(demoBall);
      demoBall.vx = 560; demoBall.vy = -30;
      GW.Render.spawnDust(demoBall.x, demoBall.y + 28, 8, 6);
    }
  }
  G.topple = topple;

  /* ---------- screenshot staging (?shot= variants only) ----------
   * The stills are captured at load, so the action scenes are posed
   * deterministically instead of simulated: pieces are placed already
   * displaced, with the velocities the renderer turns into motion trails
   * and dust pre-spawned at the impact point. Real play is untouched. */

  // Recompute a rope's rest length from the ball's staged position, so
  // the rope stays drawn and taut but does not yank the ball back.
  function retether(ball) {
    for (var i = 0; i < world.joints.length; i++) {
      var j = world.joints[i];
      if (j.kind === 'rope' && j.b === ball) {
        var pa = GW.Joints.worldAnchor(j.a, j.la), pb = GW.Joints.worldAnchor(j.b, j.lb);
        j.rest = Math.sqrt((pb.x - pa.x) * (pb.x - pa.x) + (pb.y - pa.y) * (pb.y - pa.y));
      }
    }
  }

  function pose(b, x, y, angle, vx, vy, va) {
    b.x = x; b.y = y; b.angle = angle; b.vx = vx; b.vy = vy; b.va = va;
    world.wakeBody(b);
  }

  // The demo tower caught the instant after the wrecking ball's hit:
  // upper pieces already displaced and flying, ball touching the face.
  function stageCollapse() {
    var F = GW.Missions.FLOOR_Y, tx = 950;
    if (demoTower.length === 11) {
      pose(demoTower[5], tx + 8, F - 112, 0.1, 60, 0, 0.7);          // shelf 2 tipping
      pose(demoTower[6], tx - 40, F - 146, -0.18, -90, -30, -1.2);   // level 3, left
      pose(demoTower[7], tx + 46, F - 152, 0.3, 180, -50, 1.8);      // level 3, right
      pose(demoTower[8], tx + 26, F - 190, 0.3, 210, -60, 2.6);      // roof plank
      pose(demoTower[9], tx - 64, F - 252, -0.5, -170, -140, -3.2);  // topper, left
      pose(demoTower[10], tx + 70, F - 220, 0.7, 260, -80, 3.4);     // topper, right
    }
    if (demoBall && !demoBall.dead) {
      // face of the tower is x = tx-48 = 902; ball r 28 -> centre 874,
      // level with level 2, rebounding away from the hit (trail speed)
      pose(demoBall, 874, F - 88, 0, -380, -90, -2);
      retether(demoBall);
    }
    GW.Render.spawnDust(900, F - 82, 16, 9);   // the impact point
    GW.Render.spawnDust(tx, F - 170, 10, 7);   // among the falling pieces
  }

  // Bridge still: three planks resting across the gap, car mid-crossing.
  function stageBridge() {
    var B = GW.Bodies, J = GW.Joints, F = GW.Missions.FLOOR_Y;
    // Cliff tops are exactly FLOOR_Y (see missions.js: both cliff boxes
    // are centred FLOOR_Y+30 with height 60). Planks are 16 thick, so a
    // plank resting on the cliff tops has centre y = FLOOR_Y - 8 = 552.
    var py = F - 8;
    // The gap runs 480..740 (260 px). Three planks end to end span
    // 440..780, so each end bears on a cliff: 440..480 left, 740..780 right.
    var p1 = B.plank(497, py, 114, 'wood');
    var p2 = B.plank(610, py, 112, 'steel');
    var p3 = B.plank(723, py, 114, 'wood');
    world.addBody(p1); world.addBody(p2); world.addBody(p3);
    var left = null, right = null, i, b;
    for (i = 0; i < world.bodies.length; i++) {
      b = world.bodies[i];
      if (b.isStatic && b.part === 'ground') { if (!left || b.x < left.x) { right = left; left = b; } else right = b; }
    }
    if (left) world.addJoint(J.pin(left, p1, 462, py));
    world.addJoint(J.pin(p1, p2, 554, py));
    world.addJoint(J.pin(p2, p3, 666, py));
    if (right) world.addJoint(J.pin(p3, right, 758, py));
    // Move the mission's car to mid-gap (x 610, over plank 2): shift the
    // whole car by one delta so its pin anchors stay exact, and drop it
    // so the wheels (r 22) rest on the plank tops (py - 8 = 544).
    var car = mission && mission.car;
    if (car && car.chassis) {
      var dx = 610 - car.chassis.x;
      var dy = (py - 8 - car.wheels[0].r) - car.wheels[0].y;
      var parts = [car.chassis, car.cargo].concat(car.wheels);
      for (i = 0; i < parts.length; i++) { parts[i].x += dx; parts[i].y += dy; }
    }
  }

  // Demolition still: ball swung out beside the pyramid, two blocks
  // already off the platform (one mid-fall, one down on the ground).
  function stageDemolition() {
    var F = GW.Missions.FLOOR_Y;
    if (!mission) return;
    if (mission.ball && !mission.ball.dead) {
      // pyramid's left face is x 708 (first crate spans 708..752);
      // ball r 30 -> centre 674, aimed at the bottom row (centre F-45)
      // and raised 7 px so its underside clears the platform top (F-20)
      pose(mission.ball, 674, F - 52, 0, 540, -40, 0);
      retether(mission.ball);
    }
    if (mission.blocks && mission.blocks.length === 11) {
      // platform spans 650..990 with its top at F-20
      pose(mission.blocks[10], 1025, F - 40, 0.6, 130, 190, 2.4);  // mid-fall off the edge
      pose(mission.blocks[9], 1095, F - 27, 0.35, 0, 0, 0);        // tipped, on the ground
    }
  }

  /* ---------- missions ---------- */
  function loadMission(key) {
    missionKey = key; won = false; G.selected = null;
    world.clear();
    GW.Tools.state.connectFirst = null;
    mission = GW.Missions.LIST[key];
    mission.setup.call(mission, world, VIEW_W);
    document.getElementById('goal').textContent = mission.goal;
    document.getElementById('mission').value = key;
    hideBanner();
    refreshHud();
  }
  G.loadMission = loadMission;

  function showBanner(text) {
    var el = document.getElementById('banner');
    el.innerHTML = text + '<small>Mission complete — keep building, or pick another mission above.</small>';
    el.classList.add('show');
    bannerTimer = 5;
  }
  G.showBanner = showBanner;
  function hideBanner() { document.getElementById('banner').classList.remove('show'); }
  function hint(text) { document.getElementById('hint').textContent = text; }
  G.hint = hint;

  /* ---------- HUD & controls wiring ---------- */
  function refreshHud() {
    var n = 0;
    for (var i = 0; i < world.bodies.length; i++) if (!world.bodies[i].isStatic) n++;
    document.getElementById('hud').textContent =
      'parts: ' + n + ' · lost off-world: ' + world.removedCount +
      (slowmo ? ' · SLOW-MO' : '') + (running ? '' : ' · PAUSED');
  }
  G.refreshHud = refreshHud;

  function markActive(selector, attr, value) {
    var els = document.querySelectorAll(selector);
    for (var i = 0; i < els.length; i++) {
      els[i].classList.toggle('active', els[i].getAttribute(attr) === value);
    }
  }
  function setTool(t) { GW.Tools.state.tool = t; markActive('.toolbtn[data-tool]', 'data-tool', t); }
  G.setTool = setTool;

  function wireUi() {
    var i, els;
    els = document.querySelectorAll('.toolbtn[data-tool]');
    for (i = 0; i < els.length; i++) (function (el) {
      el.addEventListener('click', function () { setTool(el.getAttribute('data-tool')); });
    })(els[i]);
    els = document.querySelectorAll('.spawnbtn[data-spawn]');
    for (i = 0; i < els.length; i++) (function (el) {
      el.addEventListener('click', function () {
        GW.Tools.state.spawnKind = el.getAttribute('data-spawn');
        markActive('.spawnbtn[data-spawn]', 'data-spawn', GW.Tools.state.spawnKind);
        setTool('spawn');
      });
    })(els[i]);
    var mats = document.getElementById('materials');
    GW.Bodies.MATERIAL_KEYS.forEach(function (key) {
      var m = GW.Bodies.MATERIALS[key];
      var btn = document.createElement('button');
      btn.className = 'matbtn' + (key === 'wood' ? ' active' : '');
      btn.setAttribute('data-mat', key);
      btn.innerHTML = '<span class="swatch" style="background:' + m.fill + '"></span>' + m.name;
      btn.addEventListener('click', function () {
        GW.Tools.state.material = key;
        markActive('.matbtn[data-mat]', 'data-mat', key);
      });
      mats.appendChild(btn);
    });
    document.getElementById('btn-topple').addEventListener('click', topple);
    document.getElementById('btn-demo').addEventListener('click', function () { loadMission('free'); });
    var snapBtn = document.getElementById('btn-snap');
    snapBtn.addEventListener('click', function () {
      GW.Tools.state.snap = !GW.Tools.state.snap;
      snapBtn.textContent = '🧲 Grid Snap: ' + (GW.Tools.state.snap ? 'ON' : 'OFF');
    });
    document.getElementById('mission').addEventListener('change', function (e) { loadMission(e.target.value); });
    document.getElementById('btn-restart').addEventListener('click', function () { loadMission(missionKey); });
    document.getElementById('btn-clear').addEventListener('click', function () {
      world.clear(); demoBall = null; refreshHud();
    });
    var pauseBtn = document.getElementById('btn-pause');
    function togglePause() {
      running = !running;
      pauseBtn.textContent = running ? '⏸ Pause' : '▶ Play';
      refreshHud();
    }
    pauseBtn.addEventListener('click', togglePause);
    G.togglePause = togglePause;
    document.getElementById('btn-slow').addEventListener('click', function () {
      slowmo = !slowmo; refreshHud();
    });
    var gravSel = document.getElementById('gravity'), slider = document.getElementById('grav-slider');
    function applyGravity() {
      var v = gravSel.value, g = 980;
      if (v === 'moon') g = 160; else if (v === 'jupiter') g = 2400;
      else if (v === 'zero') g = 0; else if (v === 'custom') g = +slider.value;
      world.gravity.y = g;
      if (v !== 'custom') slider.value = g;
      world.wakeAll();
    }
    gravSel.addEventListener('change', applyGravity);
    slider.addEventListener('input', function () { gravSel.value = 'custom'; applyGravity(); });
  }

  /* ---------- input ---------- */
  function toWorld(e) {
    var r = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - r.left - view.ox) / view.scale,
      y: (e.clientY - r.top - view.oy) / view.scale
    };
  }
  function wireInput() {
    canvas.addEventListener('pointerdown', function (e) {
      var p = toWorld(e); canvas.setPointerCapture(e.pointerId);
      GW.Tools.pointerDown(world, p.x, p.y);
    });
    canvas.addEventListener('pointermove', function (e) {
      var p = toWorld(e); GW.Tools.pointerMove(world, p.x, p.y);
    });
    canvas.addEventListener('pointerup', function () { GW.Tools.pointerUp(world); });
    window.addEventListener('keydown', function (e) {
      if (e.target && (e.target.tagName === 'SELECT' || e.target.tagName === 'INPUT')) return;
      keys[e.code] = true;
      if (e.code === 'Space') { e.preventDefault(); G.togglePause(); }
      else if (e.code === 'KeyQ') GW.Tools.rotateSelected(world, -1);
      else if (e.code === 'KeyE') GW.Tools.rotateSelected(world, 1);
      else if (e.code === 'KeyB') {
        var m = GW.Tools.state.mouse;
        GW.Tools.explode(world, m.x || 640, m.y || 300);
      }
      else if (e.code === 'KeyR') loadMission(missionKey);
      var toolKeys = { Digit1: 'drag', Digit2: 'spawn', Digit3: 'pin', Digit4: 'rope', Digit5: 'spring', Digit6: 'erase' };
      if (toolKeys[e.code]) setTool(toolKeys[e.code]);
    });
    window.addEventListener('keyup', function (e) { keys[e.code] = false; });
  }

  function driveCar() {
    var car = world.lastCar;
    if (!car) return;
    var torque = 0;
    if (keys['KeyA'] || keys['ArrowLeft']) torque = -16;
    if (keys['KeyD'] || keys['ArrowRight']) torque = 16;
    for (var i = 0; i < car.wheels.length; i++) {
      var w = car.wheels[i];
      if (!w.dead) { w.torqueDrive = torque; if (torque) world.wakeBody(w); }
    }
  }

  /* ---------- main loop ---------- */
  function frame(ts) {
    requestAnimationFrame(frame);
    if (!lastTs) lastTs = ts;
    var dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    if (bannerTimer > 0) { bannerTimer -= dt; if (bannerTimer <= 0) hideBanner(); }
    if (running) {
      driveCar();
      acc += dt * (slowmo ? 0.35 : 1);
      var steps = 0;
      while (acc >= GW.Engine.STEP && steps < 4) {
        world.step(GW.Engine.STEP);
        acc -= GW.Engine.STEP; steps++;
        if (mission && !won && mission.check.call(mission, world, GW.Engine.STEP)) {
          won = true; showBanner(mission.winText || 'MISSION COMPLETE!');
        }
      }
      GW.Render.noteImpacts(world);
      GW.Render.noteTrails(world);
      GW.Render.stepEffects(dt * (slowmo ? 0.35 : 1));
      if (steps) refreshHud();
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#141d27'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(view.scale, 0, 0, view.scale, view.ox, view.oy);
    if (world.gravity.y === 0) { /* zero-g: no floor bias in drawing */ }
    GW.Render.draw(ctx, world, mission);
    if (GW.Tools.state.connectFirst) {
      var f = GW.Tools.state.connectFirst, m2 = GW.Tools.state.mouse;
      ctx.strokeStyle = '#ffd94d'; ctx.lineWidth = 2; ctx.setLineDash([5, 5]);
      ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(m2.x, m2.y); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = '#ffd94d';
      ctx.beginPath(); ctx.arc(f.x, f.y, 5, 0, Math.PI * 2); ctx.fill();
    }
  }

  function resize() {
    var w = stage.clientWidth, h = stage.clientHeight;
    canvas.width = w; canvas.height = h;
    view.scale = Math.min(w / VIEW_W, h / VIEW_H);
    view.ox = (w - VIEW_W * view.scale) / 2;
    view.oy = (h - VIEW_H * view.scale) / 2;
  }

  function init() {
    canvas = document.getElementById('game');
    stage = document.getElementById('stage');
    ctx = canvas.getContext('2d');
    GW.Tools.state.onChange = refreshHud;
    GW.Tools.state.onExplode = function (x, y, r) {
      GW.Render.explodeFx(x, y, r);
      stage.style.transform = 'translate(' + (Math.random() * 8 - 4) + 'px,' + (Math.random() * 8 - 4) + 'px)';
      setTimeout(function () { stage.style.transform = ''; }, 90);
    };
    wireUi(); wireInput(); resize();
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && running) G.togglePause();
    });
    var shot = new URLSearchParams(location.search).get('shot');
    if (shot === 'bridge') { loadMission('bridge'); stageBridge(); }
    else if (shot === 'demolition') { loadMission('demolition'); stageDemolition(); }
    else if (shot === 'delivery') loadMission('delivery');
    else if (shot === 'tower') loadMission('tower');
    else loadMission('free');
    if (shot === 'collapse') stageCollapse();
    requestAnimationFrame(frame);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
  return G;
})();

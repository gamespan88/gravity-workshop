'use strict';
/* GRAVITY WORKSHOP — render.js
 * Canvas renderer: a gradient workshop backdrop (deep slate to a warm
 * horizon, distant crane skyline, faint blueprint grid), textured materials
 * (wood grain, steel rivets, ice sheen, rubber tread, stone speckle), soft
 * shadows, dust puffs on hard impacts, explosion and muzzle-flash particles,
 * motion trails on fast bodies, the cannon and bell part drawings, and the
 * mission props (goal zone, flag, tower line, bell label).
 * One job: draw the world. It never changes the simulation. */
window.GW = window.GW || {};

GW.Render = (function () {
  var effects = [];   // {kind:'dust'|'spark'|'flash'|'ring', x,y,vx,vy,life,max,size}
  var trails = {};    // body id -> [{x,y}...]

  function spawnDust(x, y, n, power) {
    for (var i = 0; i < n; i++) {
      effects.push({
        kind: 'dust', x: x + (Math.random() - 0.5) * 16, y: y,
        vx: (Math.random() - 0.5) * 90, vy: -Math.random() * 70 - 10,
        life: 0, max: 0.5 + Math.random() * 0.4, size: 3 + Math.random() * (power || 5)
      });
    }
  }
  function muzzleFx(x, y) {
    // a cannon's muzzle blast: one bright flash, a fan of sparks, and a
    // puff of dust — deliberately no scorch and no shockwave ring.
    effects.push({ kind: 'flash', x: x, y: y, life: 0, max: 0.14, size: 48 });
    for (var i = 0; i < 9; i++) {
      var a = (Math.random() - 0.5) * 0.9, sp = 200 + Math.random() * 320;
      effects.push({
        kind: 'spark', x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: 0, max: 0.25 + Math.random() * 0.25, size: 2 + Math.random() * 3
      });
    }
    spawnDust(x + 6, y + 8, 5, 5);
  }
  function explodeFx(x, y, radius) {
    effects.push({ kind: 'scorch', x: x, y: y, life: 0, max: 6, size: radius * 0.55 });
    effects.push({ kind: 'flash', x: x, y: y, life: 0, max: 0.16, size: radius });
    effects.push({ kind: 'ring', x: x, y: y, life: 0, max: 0.4, size: radius });
    for (var i = 0; i < 26; i++) {
      var a = Math.random() * Math.PI * 2, sp = 120 + Math.random() * 380;
      effects.push({
        kind: 'spark', x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60,
        life: 0, max: 0.4 + Math.random() * 0.4, size: 2 + Math.random() * 3
      });
    }
    spawnDust(x, y + 10, 10, 8);
  }
  function stepEffects(dt) {
    for (var i = effects.length - 1; i >= 0; i--) {
      var e = effects[i];
      e.life += dt;
      if (e.life >= e.max) { effects.splice(i, 1); continue; }
      if (e.vx !== undefined) { e.x += e.vx * dt; e.y += e.vy * dt; e.vy += 300 * dt; }
    }
    if (effects.length > 400) effects.splice(0, effects.length - 400);
  }
  function noteImpacts(world) {
    for (var i = 0; i < world.contacts.length; i++) {
      var ct = world.contacts[i];
      if (ct.impact && ct.impact > 170) spawnDust(ct.px, ct.py, 3, 4);
    }
  }
  function noteTrails(world) {
    var seen = {};
    for (var i = 0; i < world.bodies.length; i++) {
      var b = world.bodies[i];
      var sp = Math.abs(b.vx) + Math.abs(b.vy);
      if (sp > 420 && !b.isStatic) {
        var t = trails[b.id] || (trails[b.id] = []);
        t.push({ x: b.x, y: b.y });
        if (t.length > 9) t.shift();
        seen[b.id] = true;
      }
    }
    for (var id in trails) if (!seen[id]) delete trails[id];
  }

  /* ---------- world drawing ---------- */
  function drawBackground(ctx, w, h) {
    // vertical gradient: deep slate blue up top, opening to a slightly
    // warmer horizon band where the floor sits, then dark again below.
    var grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#121d29');
    grad.addColorStop(0.62, '#22364a');
    grad.addColorStop(0.76, '#4c4438');
    grad.addColorStop(0.82, '#2a3644');
    grad.addColorStop(1, '#17242f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    drawSkyline(ctx, w, h);
    // the blueprint grid, kept faint over the gradient
    ctx.strokeStyle = 'rgba(140,190,230,0.07)'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (var x = 0; x <= w; x += 20) { ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, h); }
    for (var y = 0; y <= h; y += 20) { ctx.moveTo(0, y + 0.5); ctx.lineTo(w, y + 0.5); }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(140,190,230,0.11)';
    ctx.beginPath();
    for (var x2 = 0; x2 <= w; x2 += 100) { ctx.moveTo(x2 + 0.5, 0); ctx.lineTo(x2 + 0.5, h); }
    for (var y2 = 0; y2 <= h; y2 += 100) { ctx.moveTo(0, y2 + 0.5); ctx.lineTo(w, y2 + 0.5); }
    ctx.stroke();
  }

  // Distant workshop skyline along the horizon: plain dark roofline and
  // crane silhouettes, no detail — depth behind the action, nothing more.
  function drawSkyline(ctx, w, h) {
    var horizon = h * 0.778;   // the floor line in a 720-tall world
    ctx.fillStyle = 'rgba(8,12,18,0.5)';
    // rooftops
    ctx.fillRect(0, horizon - 44, 150, 44);
    ctx.fillRect(178, horizon - 28, 118, 28);
    ctx.fillRect(872, horizon - 36, 168, 36);
    ctx.fillRect(1086, horizon - 24, 194, 24);
    ctx.fillRect(596, horizon - 18, 96, 18);
    // crane one: mast, jib, counter-jib and a hanging hook line
    ctx.fillRect(352, horizon - 118, 8, 118);
    ctx.fillRect(292, horizon - 122, 196, 7);
    ctx.fillRect(292, horizon - 122, 26, 16);
    ctx.fillRect(466, horizon - 115, 3, 42);
    ctx.fillRect(458, horizon - 73, 18, 8);
    // crane two, smaller and further right
    ctx.fillRect(742, horizon - 84, 6, 84);
    ctx.fillRect(700, horizon - 87, 138, 5);
    ctx.fillRect(820, horizon - 82, 2, 30);
    ctx.fillRect(814, horizon - 52, 14, 6);
  }

  function drawBody(ctx, b) {
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.angle);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    if (b.shape === 'circle') { ctx.beginPath(); ctx.ellipse(5, 8, b.r, b.r * 0.92, 0, 0, Math.PI * 2); ctx.fill(); }
    else ctx.fillRect(-b.hw + 5, -b.hh + 8, b.hw * 2, b.hh * 2);
    var m = b.mat;
    ctx.fillStyle = b.fillOverride || m.fill;
    ctx.strokeStyle = m.edge; ctx.lineWidth = 3;
    if (b.shape === 'circle') {
      ctx.beginPath(); ctx.arc(0, 0, b.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      drawCircleTexture(ctx, b);
    } else {
      ctx.fillRect(-b.hw, -b.hh, b.hw * 2, b.hh * 2);
      ctx.strokeRect(-b.hw, -b.hh, b.hw * 2, b.hh * 2);
      drawBoxTexture(ctx, b);
    }
    if (b.isStar) drawStar(ctx, 0, 0, 15);
    if (b.part === 'cannon') drawCannon(ctx, b);
    if (b.part === 'bell') drawBell(ctx, b);
    if (b.sleeping && !b.isStatic) { // a settled body, honestly shown resting
      ctx.fillStyle = 'rgba(230,240,250,0.75)';
      ctx.font = 'bold 13px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('z', 8, -10); ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.fillText('z', 15, -17);
    }
    if (b.attachments && b.attachments.indexOf('balloon') >= 0) drawBalloonShape(ctx, b);
    ctx.restore();
    if (b.attachments && b.attachments.indexOf('thruster') >= 0 && b.firing) drawFlame(ctx, b);
    if (GW.Game.selected === b) {
      ctx.strokeStyle = '#ffd94d'; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
      var rr = b.shape === 'circle' ? b.r : Math.max(b.hw, b.hh);
      ctx.strokeRect(b.x - rr - 6, b.y - rr - 6, rr * 2 + 12, rr * 2 + 12);
      ctx.setLineDash([]);
    }
  }

  function drawBoxTexture(ctx, b) {
    var w = b.hw * 2, h = b.hh * 2, key = b.material;
    ctx.save();
    ctx.beginPath(); ctx.rect(-b.hw, -b.hh, w, h); ctx.clip();
    if (key === 'wood') {
      ctx.strokeStyle = b.mat.dark; ctx.lineWidth = 1.4; ctx.globalAlpha = 0.55;
      for (var y = -b.hh + 6; y < b.hh; y += 7) {
        ctx.beginPath(); ctx.moveTo(-b.hw, y);
        ctx.bezierCurveTo(-b.hw + w * 0.3, y + 2, -b.hw + w * 0.6, y - 2, b.hw, y + 1); ctx.stroke();
      }
      if (b.part === 'crate') {
        ctx.globalAlpha = 0.8; ctx.lineWidth = 4; ctx.strokeStyle = b.mat.dark;
        ctx.beginPath(); ctx.moveTo(-b.hw, -b.hh); ctx.lineTo(b.hw, b.hh);
        ctx.moveTo(b.hw, -b.hh); ctx.lineTo(-b.hw, b.hh); ctx.stroke();
      }
    } else if (key === 'steel') {
      ctx.fillStyle = 'rgba(255,255,255,0.20)';
      ctx.fillRect(-b.hw, -b.hh, w, 5);
      ctx.fillStyle = b.mat.edge;
      var pts = [[-b.hw + 7, -b.hh + 7], [b.hw - 7, -b.hh + 7], [-b.hw + 7, b.hh - 7], [b.hw - 7, b.hh - 7]];
      for (var i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(pts[i][0], pts[i][1], 2.4, 0, Math.PI * 2); ctx.fill(); }
    } else if (key === 'ice') {
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath(); ctx.moveTo(-b.hw, b.hh); ctx.lineTo(-b.hw + w * 0.45, -b.hh); ctx.lineTo(-b.hw + w * 0.7, -b.hh); ctx.lineTo(-b.hw + w * 0.25, b.hh); ctx.closePath(); ctx.fill();
    } else if (key === 'stone') {
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      var seed = b.id * 37;
      for (var s = 0; s < 9; s++) {
        var px = ((seed * (s + 3)) % 89) / 89 * w - b.hw, py = ((seed * (s + 7)) % 61) / 61 * h - b.hh;
        ctx.fillRect(px, py, 3, 2);
      }
    } else if (key === 'rubber') {
      ctx.strokeStyle = b.mat.dark; ctx.lineWidth = 3; ctx.globalAlpha = 0.7;
      ctx.strokeRect(-b.hw + 5, -b.hh + 5, w - 10, h - 10);
    }
    ctx.restore();
    if (b.part === 'ramp') {
      ctx.fillStyle = b.mat.dark; ctx.globalAlpha = 0.85;
      ctx.beginPath(); ctx.moveTo(-b.hw, b.hh); ctx.lineTo(b.hw, b.hh); ctx.lineTo(b.hw, -b.hh); ctx.closePath(); ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  function drawCircleTexture(ctx, b) {
    if (b.part === 'wheel') {
      ctx.strokeStyle = '#3a3f46'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(0, 0, b.r - 3, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = b.mat.edge; ctx.lineWidth = 3;
      for (var i = 0; i < 6; i++) {
        var a = i * Math.PI / 3;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * (b.r - 4), Math.sin(a) * (b.r - 4)); ctx.stroke();
      }
      ctx.fillStyle = '#d8dee6'; ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fill();
    } else if (b.part === 'wrecking') {
      ctx.strokeStyle = 'rgba(40,45,55,0.5)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, b.r * 0.62, 0, Math.PI * 2); ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath(); ctx.arc(-b.r * 0.35, -b.r * 0.35, b.r * 0.28, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawBalloonShape(ctx, b) {
    ctx.fillStyle = '#ff5d7a';
    ctx.beginPath(); ctx.ellipse(0, -b.r - 16, 15, 19, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(-6, -b.r - 2); ctx.lineTo(-13, -b.r - 12);
    ctx.moveTo(6, -b.r - 2); ctx.lineTo(13, -b.r - 12); ctx.stroke();
  }
  function drawFlame(ctx, b) {
    ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.angle);
    var flick = 14 + Math.random() * 12;
    var grad = ctx.createLinearGradient(0, b.hh, 0, b.hh + flick + 14);
    grad.addColorStop(0, 'rgba(255,220,120,0.95)');
    grad.addColorStop(0.5, 'rgba(255,140,40,0.8)');
    grad.addColorStop(1, 'rgba(255,60,20,0)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.moveTo(-9, b.hh); ctx.lineTo(0, b.hh + flick + 14); ctx.lineTo(9, b.hh); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  // A cannon is drawn over its steel base box: a barrel pointing right
  // (+x, the way it fires) that kicks back by b.recoil just after a shot,
  // a muzzle ring, and two squat feet. Drawn in body space.
  function drawCannon(ctx, b) {
    var kick = (b.recoil || 0) * 7;
    ctx.fillStyle = '#39434e';
    ctx.fillRect(-b.hw + 3, b.hh - 9, 13, 9);
    ctx.fillRect(b.hw - 16, b.hh - 9, 13, 9);
    ctx.fillStyle = '#4a5661';
    ctx.fillRect(-8 - kick, -9, 44, 18);
    ctx.fillStyle = '#2e363e';
    ctx.fillRect(30 - kick, -11, 8, 22);
    ctx.fillStyle = '#d8dee6';
    ctx.beginPath(); ctx.arc(-12, 2, 5, 0, Math.PI * 2); ctx.fill();
  }

  // The mission bell: a gold dome over the gold circle the factory made —
  // a knob on top, a clapper below, and a bright rim arc.
  function drawBell(ctx, b) {
    ctx.fillStyle = '#c9930a';
    ctx.beginPath(); ctx.arc(0, -b.r - 2, 4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(0, b.r * 0.52, 3.4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.65)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, b.r - 2.5, -2.2, -0.9); ctx.stroke();
  }

  function drawStar(ctx, x, y, r) {
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = '#fff3a0'; ctx.strokeStyle = '#c9930a'; ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (var i = 0; i < 10; i++) {
      var ang = -Math.PI / 2 + i * Math.PI / 5, rad = i % 2 ? r * 0.45 : r;
      var px = Math.cos(ang) * rad, py = Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  function drawJoint(ctx, j) {
    var J = GW.Joints;
    var pa = J.worldAnchor(j.a, j.la), pb = J.worldAnchor(j.b, j.lb);
    if (j.kind === 'pin') {
      ctx.fillStyle = '#e8edf2'; ctx.strokeStyle = '#5d7183'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(pa.x, pa.y, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else if (j.kind === 'rope') {
      ctx.strokeStyle = '#d8c49a'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
    } else if (j.kind === 'spring') {
      ctx.strokeStyle = '#ffd94d'; ctx.lineWidth = 2;
      var dx = pb.x - pa.x, dy = pb.y - pa.y, len = Math.sqrt(dx * dx + dy * dy) || 1;
      var nx = -dy / len, ny = dx / len, coils = 7;
      ctx.beginPath(); ctx.moveTo(pa.x, pa.y);
      for (var i = 1; i < coils; i++) {
        var t = i / coils, off = (i % 2 ? 6 : -6);
        ctx.lineTo(pa.x + dx * t + nx * off, pa.y + dy * t + ny * off);
      }
      ctx.lineTo(pb.x, pb.y); ctx.stroke();
    }
  }

  function drawMissionProps(ctx, mission, world) {
    if (!mission) return;
    if (mission.zone) {
      var z = mission.zone;
      ctx.fillStyle = 'rgba(80,220,130,0.16)';
      ctx.fillRect(z.x - z.w / 2, z.y - z.h / 2, z.w, z.h);
      ctx.strokeStyle = '#50dc82'; ctx.lineWidth = 2.5; ctx.setLineDash([9, 6]);
      ctx.strokeRect(z.x - z.w / 2, z.y - z.h / 2, z.w, z.h);
      ctx.setLineDash([]);
      ctx.fillStyle = '#50dc82'; ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.fillText('GOAL ZONE', z.x, z.y - z.h / 2 - 8);
    }
    if (mission.flagX) {
      var fy = GW.Missions.FLOOR_Y;
      ctx.strokeStyle = '#e8edf2'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(mission.flagX, fy); ctx.lineTo(mission.flagX, fy - 110); ctx.stroke();
      ctx.fillStyle = '#ff5d5d';
      ctx.beginPath(); ctx.moveTo(mission.flagX, fy - 110); ctx.lineTo(mission.flagX + 40, fy - 96); ctx.lineTo(mission.flagX, fy - 82); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.font = 'bold 14px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('FINISH', mission.flagX + 8, fy - 118);
    }
    if (mission.bellAt) {
      ctx.fillStyle = '#ffd94d'; ctx.font = 'bold 14px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('🔔 BELL', mission.bellAt.x, mission.bellAt.y - 36);
    }
    if (mission.lineY) {
      ctx.strokeStyle = '#ffd94d'; ctx.lineWidth = 2.5; ctx.setLineDash([12, 8]);
      ctx.beginPath(); ctx.moveTo(0, mission.lineY); ctx.lineTo(world.bounds.w, mission.lineY); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#ffd94d'; ctx.font = 'bold 14px system-ui, sans-serif'; ctx.textAlign = 'left';
      ctx.fillText('STACK ABOVE THIS LINE — ' + (mission.lastCount || 0) + ' / 8 crates up', 14, mission.lineY - 8);
    }
  }

  function drawEffects(ctx) {
    for (var i = 0; i < effects.length; i++) {
      var e = effects[i], t = e.life / e.max;
      if (e.kind === 'dust') {
        ctx.fillStyle = 'rgba(210,200,180,' + (0.4 * (1 - t)).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(e.x, e.y, e.size * (1 + t), 0, Math.PI * 2); ctx.fill();
      } else if (e.kind === 'spark') {
        ctx.fillStyle = 'rgba(255,' + Math.floor(190 - 120 * t) + ',60,' + (1 - t).toFixed(3) + ')';
        ctx.fillRect(e.x - e.size / 2, e.y - e.size / 2, e.size, e.size);
      } else if (e.kind === 'flash') {
        ctx.fillStyle = 'rgba(255,230,160,' + (0.55 * (1 - t)).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(e.x, e.y, e.size * (0.4 + t), 0, Math.PI * 2); ctx.fill();
      } else if (e.kind === 'scorch') {
        ctx.fillStyle = 'rgba(10,8,6,' + (0.35 * (1 - t)).toFixed(3) + ')';
        ctx.beginPath(); ctx.ellipse(e.x, e.y, e.size, e.size * 0.6, 0, 0, Math.PI * 2); ctx.fill();
      } else if (e.kind === 'ring') {
        ctx.strokeStyle = 'rgba(255,200,110,' + (0.7 * (1 - t)).toFixed(3) + ')'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(e.x, e.y, e.size * t + 8, 0, Math.PI * 2); ctx.stroke();
      }
    }
  }

  function draw(ctx, world, mission) {
    var w = world.bounds.w, h = world.bounds.h;
    drawBackground(ctx, w, h);
    var id, t, i;
    for (id in trails) {
      t = trails[id];
      ctx.strokeStyle = 'rgba(160,210,255,0.35)'; ctx.lineWidth = 3;
      ctx.beginPath();
      for (i = 0; i < t.length; i++) { if (i === 0) ctx.moveTo(t[i].x, t[i].y); else ctx.lineTo(t[i].x, t[i].y); }
      ctx.stroke();
    }
    drawMissionProps(ctx, mission, world);
    for (var j = 0; j < world.joints.length; j++) drawJoint(ctx, world.joints[j]);
    for (var k = 0; k < world.bodies.length; k++) drawBody(ctx, world.bodies[k]);
    drawEffects(ctx);
  }

  return {
    draw: draw, spawnDust: spawnDust, explodeFx: explodeFx, muzzleFx: muzzleFx,
    stepEffects: stepEffects, noteImpacts: noteImpacts, noteTrails: noteTrails
  };
})();

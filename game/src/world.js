// Harbor Kick rules, physics and both teams' AI. No drawing and no browser in here:
// ten players, a ball, a 45-second match read as 90 minutes, kickoffs after goals, and a
// full-time whistle. step() advances one fixed step and returns what happened as bit
// flags, so the caller can react (sound, banners) without the world knowing about them.
// Everything random comes from the seeded generator, so a seed replays exactly.
import { AI, BALL, FIELD, KICK, MATCH_SECONDS, PITCH, PLAYER, STAMINA, STEP } from './config.js';

export const EVENT_GOAL = 1;
export const EVENT_FULLTIME = 2;
export const EVENT_KICK = 4;
export const EVENT_PASS = 8;
export const EVENT_SAVE = 16;

const KICKOFF_PAUSE = 1.4;
const GOAL_PAUSE = 2.0;
const STEAL_POP = 130;

/** Kickoff spots: Gulls (team 1) attack the right goal, Foxes (team 0) the left. Two
 * forwards, so the carrier always has a mate ahead to pass to. */
function formation(team) {
  const dir = team === 1 ? 1 : -1;
  const gx = team === 1 ? PITCH.left + 40 : PITCH.right - 40;
  const mid = (f) => PITCH.centreX + dir * f;
  return [
    { x: gx, y: PITCH.centreY, role: 'GK' },
    { x: mid(-310), y: PITCH.centreY, role: 'DF' },
    { x: mid(-135), y: PITCH.centreY, role: 'MF' },
    { x: mid(-18), y: 150, role: 'FW' },
    { x: mid(-18), y: 330, role: 'FW' },
  ];
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

export function createWorld(random, duration = MATCH_SECONDS) {
  const players = [];
  for (let team = 1; team >= 0; team -= 1) {
    const spots = formation(team);
    for (let slot = 0; slot < 5; slot += 1) {
      players.push({
        x: spots[slot].x,
        y: spots[slot].y,
        vx: 0,
        vy: 0,
        fx: team === 1 ? 1 : -1,
        fy: 0,
        team,
        role: spots[slot].role,
        num: slot + 1,
        stamina: STAMINA.max,
        homeX: spots[slot].x,
        homeY: spots[slot].y,
        kickT: 0,
        settleT: 0,
        side: 0,
        sprinting: false,
      });
    }
  }
  // players[0..4] are the Gulls (team 1), players[5..9] the Foxes (team 0).

  const state = {
    time: 0,
    duration,
    phase: 'kickoff',
    phaseT: 0,
    score: [0, 0],
    shots: [0, 0],
    possession: [0, 0],
    players,
    controlled: 4,
    ball: { x: PITCH.centreX, y: PITCH.centreY, z: 0, vx: 0, vy: 0, vz: 0, carrier: 4, lastTouch: 4, noPickup: -1, noPickupT: 0, passT: 0, deflectT: 0 },
    goalFlash: 0,
    lastGoalTeam: -1,
    kickoffTeam: 1,
  };

  function ownGoalX(team) {
    return team === 1 ? PITCH.left : PITCH.right;
  }
  function oppGoalX(team) {
    return team === 1 ? PITCH.right : PITCH.left;
  }
  function attackDir(team) {
    return team === 1 ? 1 : -1;
  }

  function resetPositions(kickingTeam) {
    for (let team = 1; team >= 0; team -= 1) {
      const spots = formation(team);
      for (let slot = 0; slot < 5; slot += 1) {
        const p = players[team === 1 ? slot : 5 + slot];
        p.x = spots[slot].x;
        p.y = spots[slot].y;
        p.vx = 0;
        p.vy = 0;
        p.fx = attackDir(team);
        p.fy = 0;
        p.stamina = STAMINA.max;
        p.kickT = 0;
        p.settleT = 0;
        p.sprinting = false;
      }
    }
    const kickFw = kickingTeam === 1 ? 3 : 8;
    const otherFw = kickingTeam === 1 ? 8 : 3;
    // The kicking forward stands on the ball; the other forward waits off the centre.
    players[kickFw].x = PITCH.centreX - attackDir(kickingTeam) * 18;
    players[kickFw].y = PITCH.centreY;
    players[otherFw].x = PITCH.centreX + attackDir(kickingTeam) * 170;
    players[otherFw].y = PITCH.centreY;
    state.ball.x = PITCH.centreX;
    state.ball.y = PITCH.centreY;
    state.ball.z = 0;
    state.ball.vx = 0;
    state.ball.vy = 0;
    state.ball.vz = 0;
    state.ball.carrier = kickFw;
    state.ball.lastTouch = kickFw;
    state.ball.noPickup = -1;
    state.ball.noPickupT = 0;
    state.ball.passT = 0;
    state.ball.deflectT = 0;
    state.controlled = 3;
    state.kickoffTeam = kickingTeam;
    state.phase = 'kickoff';
    state.phaseT = 0;
  }

  function reset() {
    state.time = 0;
    state.score = [0, 0];
    state.shots = [0, 0];
    state.possession = [0, 0];
    state.goalFlash = 0;
    state.lastGoalTeam = -1;
    resetPositions(1);
  }

  function nearestOf(team, x, y, outfieldOnly) {
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < players.length; i += 1) {
      const p = players[i];
      if (p.team !== team) continue;
      if (outfieldOnly && p.role === 'GK') continue;
      const d = dist(p.x, p.y, x, y);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  function switchControl() {
    state.controlled = nearestOf(1, state.ball.x, state.ball.y, true);
  }

  /** Where the carrier is pointing the ball: along their movement, else toward the goal. */
  function carrierFacing(p) {
    if (Math.hypot(p.vx, p.vy) > 30) {
      const m = Math.hypot(p.vx, p.vy);
      return { x: p.vx / m, y: p.vy / m };
    }
    return { x: attackDir(p.team), y: 0 };
  }

  function shootBall(shooter) {
    const b = state.ball;
    const gx = oppGoalX(shooter.team);
    const d = dist(shooter.x, shooter.y, gx, PITCH.centreY);
    const aimY = PITCH.centreY + (random() * 100 - 50);
    const dx = gx - shooter.x;
    const dy = aimY - shooter.y;
    const m = Math.hypot(dx, dy) || 1;
    const speed = Math.min(KICK.shootBase + d * KICK.shootPerDist, KICK.shootMax);
    b.vx = (dx / m) * speed;
    b.vy = (dy / m) * speed;
    b.vz = d > KICK.lobDist ? 150 + random() * 90 : 30;
    b.carrier = -1;
    b.lastTouch = players.indexOf(shooter);
    b.noPickup = players.indexOf(shooter);
    b.noPickupT = 0.35;
    state.shots[shooter.team] += 1;
    shooter.kickT = KICK.cooldown;
    return EVENT_KICK;
  }

  function passBall(passer, aimX, aimY) {
    const b = state.ball;
    const me = players.indexOf(passer);
    const dir = attackDir(passer.team);
    let aimDx = aimX - passer.x;
    let aimDy = aimY - passer.y;
    const aimM = Math.hypot(aimDx, aimDy);
    if (aimM < 1) {
      aimDx = dir;
      aimDy = 0;
    } else {
      aimDx /= aimM;
      aimDy /= aimM;
    }
    let best = -1;
    let bestScore = -Infinity;
    // Two rounds: first only mates a real pass can reach, then anyone at all, so a pass
    // never goes to a mate standing on the passer when an outlet exists.
    for (let round = 0; round < 2 && best === -1; round += 1) {
      for (let i = 0; i < players.length; i += 1) {
        if (i === me) continue;
        const mate = players[i];
        if (mate.team !== passer.team) continue;
        const dx = mate.x - passer.x;
        const dy = mate.y - passer.y;
        const d = Math.hypot(dx, dy);
        if (d < 1) continue;
        if (round === 0 && d < 55) continue;
        const align = (dx / d) * aimDx + (dy / d) * aimDy;
        const upfield = ((mate.x - passer.x) * dir) / 400;
        let nearestFoe = Infinity;
        for (let j = 0; j < players.length; j += 1) {
          if (players[j].team === passer.team) continue;
          nearestFoe = Math.min(nearestFoe, dist(mate.x, mate.y, players[j].x, players[j].y));
        }
        const open = 1 - clamp(nearestFoe / 220, 0, 1);
        const score = align * 2 + upfield * 1.5 + open + (mate.role === 'GK' ? -2 : 0);
        if (score > bestScore) {
          bestScore = score;
          best = i;
        }
      }
    }
    if (best === -1) return 0;
    const mate = players[best];
    const d = dist(passer.x, passer.y, mate.x, mate.y);
    const speed = d < 240 ? KICK.passSpeed : KICK.passSpeedFar;
    const lead = d / speed;
    const tx = mate.x + mate.vx * lead;
    const ty = mate.y + mate.vy * lead;
    const dx = tx - passer.x;
    const dy = ty - passer.y;
    const m = Math.hypot(dx, dy) || 1;
    b.vx = (dx / m) * speed;
    b.vy = (dy / m) * speed;
    b.vz = 40;
    b.carrier = -1;
    b.lastTouch = me;
    b.noPickup = me;
    b.noPickupT = 0.35;
    // A pass gets a short grace: the pressing defender standing on the passer cannot
    // swallow it at the source — the ball has to travel before it can be intercepted.
    b.passT = 0.2;
    passer.kickT = KICK.cooldown;
    return EVENT_PASS;
  }

  /** Where a pressed carrier goes to beat the presser: sideways past them, toward the
   * middle of the pitch, and upfield. The point is picked once per sidestep and kept:
   * recomputing it every step from the presser's current spot makes the carrier chase a
   * rotating target and go nowhere. */
  function sidestepTarget(p, foeX, foeY, dir) {
    if (p.side !== 0) {
      if (Math.hypot(p.sideTX - p.x, p.sideTY - p.y) < 15) p.side = 0;
      else return { x: p.sideTX, y: p.sideTY };
    }
    const dx = foeX - p.x;
    const dy = foeY - p.y;
    const d = Math.hypot(dx, dy) || 1;
    let px = -dy / d;
    let py = dx / d;
    // The sidestep side is picked once per possession and kept: flipping it every time
    // the carrier crosses the centre line makes them jitter on the spot instead of
    // beating the presser.
    p.side = p.y < PITCH.centreY ? 1 : -1;
    if ((p.side === 1 && py < 0) || (p.side === -1 && py > 0)) {
      px = -px;
      py = -py;
    }
    const ax = px + dir * 1.2;
    const ay = py;
    const m = Math.hypot(ax, ay) || 1;
    p.sideTX = clamp(p.x + (ax / m) * 250, PITCH.left + 24, PITCH.right - 24);
    p.sideTY = clamp(p.y + (ay / m) * 250, PITCH.top + 24, PITCH.bottom - 24);
    return { x: p.sideTX, y: p.sideTY };
  }

  /** Move one player toward a target point at up to `speed`; returns true when sprinting. */
  function moveToward(p, tx, ty, dt, speed, sprint) {
    const dx = tx - p.x;
    const dy = ty - p.y;
    const d = Math.hypot(dx, dy);
    let want = 0;
    let wx = 0;
    let wy = 0;
    if (d > 4) {
      want = speed;
      wx = dx / d;
      wy = dy / d;
    }
    const sprinting = sprint && p.stamina > STAMINA.minToSprint && want > 0;
    if (sprinting) {
      want = PLAYER.sprint;
      p.stamina = Math.max(0, p.stamina - STAMINA.drain * dt);
    } else {
      p.stamina = Math.min(STAMINA.max, p.stamina + STAMINA.regen * dt);
    }
    p.sprinting = sprinting;
    if (state.ball.carrier === players.indexOf(p)) want *= PLAYER.dribbleFactor;
    const k = Math.min(1, PLAYER.accel * dt);
    p.vx += (wx * want - p.vx) * k;
    p.vy += (wy * want - p.vy) * k;
    if (Math.hypot(p.vx, p.vy) > 30) {
      const m = Math.hypot(p.vx, p.vy);
      p.fx = p.vx / m;
      p.fy = p.vy / m;
    }
    return sprinting;
  }

  function aiControl(p, dt) {
    const me = players.indexOf(p);
    const b = state.ball;
    const dir = attackDir(p.team);
    const gx = oppGoalX(p.team);
    const ballTeam = b.carrier >= 0 ? players[b.carrier].team : -1;
    const myGoalD = dist(p.x, p.y, gx, PITCH.centreY);

    if (b.carrier === me) {
      // First touch: take a touch and dribble, never pass or shoot straight away, or the
      // ball ping-pongs between two players standing on each other. The touch goes away
      // from the presser but still upfield, never straight back into the corner.
      if (p.settleT > 0) {
        let foeX = p.x;
        let foeY = p.y;
        let nearestFoe = Infinity;
        for (let j = 0; j < players.length; j += 1) {
          if (players[j].team === p.team) continue;
          const d = dist(p.x, p.y, players[j].x, players[j].y);
          if (d < nearestFoe) {
            nearestFoe = d;
            foeX = players[j].x;
            foeY = players[j].y;
          }
        }
        if (nearestFoe < 60) {
          const t = sidestepTarget(p, foeX, foeY, dir);
          moveToward(p, t.x, t.y, dt, PLAYER.walk, p.stamina > 40);
        } else {
          moveToward(p, gx, PITCH.centreY, dt, PLAYER.walk, false);
        }
        return 0;
      }
      // I have it: shoot close in or in range — a presser does not stop a shot — then
      // pass when pressed, otherwise dribble at goal.
      if (myGoalD < 110) return shootBall(p);
      if (myGoalD < KICK.shootRange && random() < AI.shootChance * dt) return shootBall(p);
      let nearestFoe = Infinity;
      let foeX = 0;
      let foeY = 0;
      for (let j = 0; j < players.length; j += 1) {
        if (players[j].team === p.team) continue;
        const d = dist(p.x, p.y, players[j].x, players[j].y);
        if (d < nearestFoe) {
          nearestFoe = d;
          foeX = players[j].x;
          foeY = players[j].y;
        }
      }
      if (nearestFoe < AI.pressDist) {
        // Pressed: pass only to a mate upfield with space and far enough away for the
        // pass to travel — a short pass to a mate standing on the carrier just hands the
        // presser the ball back. Otherwise sidestep and wait for an outlet to arrive.
        let outlet = -1;
        let outletScore = -Infinity;
        for (let i = 0; i < players.length; i += 1) {
          const mate = players[i];
          if (mate.team !== p.team || i === me || mate.role === 'GK') continue;
          const up = (mate.x - p.x) * dir;
          if (up < 40) continue;
          if (dist(p.x, p.y, mate.x, mate.y) < 55) continue;
          let foeNear = Infinity;
          for (let j = 0; j < players.length; j += 1) {
            if (players[j].team === p.team) continue;
            foeNear = Math.min(foeNear, dist(mate.x, mate.y, players[j].x, players[j].y));
          }
          const score = up / 120 + clamp(foeNear / 160, 0, 1);
          if (score > outletScore) {
            outletScore = score;
            outlet = i;
          }
        }
        if (outlet >= 0 && outletScore > 0.9) {
          passBall(p, players[outlet].x, players[outlet].y);
          return EVENT_PASS;
        }
        // No outlet ahead: go back to the most open mate and build again, so the attack
        // does not die on the presser's toes.
        let back = -1;
        let backScore = -Infinity;
        for (let i = 0; i < players.length; i += 1) {
          const mate = players[i];
          if (mate.team !== p.team || i === me || mate.role === 'GK') continue;
          if (dist(p.x, p.y, mate.x, mate.y) < 55) continue;
          let foeNear = Infinity;
          for (let j = 0; j < players.length; j += 1) {
            if (players[j].team === p.team) continue;
            foeNear = Math.min(foeNear, dist(mate.x, mate.y, players[j].x, players[j].y));
          }
          if (foeNear > 110 && foeNear > backScore) {
            backScore = foeNear;
            back = i;
          }
        }
        if (back >= 0) {
          passBall(p, players[back].x, players[back].y);
          return EVENT_PASS;
        }
        const t = sidestepTarget(p, foeX, foeY, dir);
        moveToward(p, t.x, t.y, dt, PLAYER.walk, p.stamina > 40);
        return 0;
      }
      moveToward(p, gx, PITCH.centreY + (random() * 40 - 20) * 0.1, dt, PLAYER.walk, p.stamina > 40 && myGoalD > 200);
      return 0;
    }
    if (b.carrier >= 0 && ballTeam === p.team) {
      // A teammate has it: shape up around the ball, ahead of it — forwards 190 ahead and
      // split wide, the midfielder just ahead, the defender covering behind. Fixed homes
      // leave the forwards trailing the ball, so the carrier never has an outlet ahead.
      const ahead = p.role === 'FW' ? 190 : p.role === 'MF' ? 70 : -110;
      const spread = p.role === 'FW' ? (p.num === 4 ? -85 : 85) : 0;
      const tx = clamp(b.x + dir * ahead, PITCH.left + 20, PITCH.right - 20);
      const ty = clamp(b.y + spread, PITCH.top + 30, PITCH.bottom - 30);
      // Sprint to the spot when far away: an outlet that takes 2 seconds to arrive is
      // no outlet at all, and the carrier gets stripped waiting for it.
      moveToward(p, tx, ty, dt, PLAYER.walk, dist(p.x, p.y, tx, ty) > 120 && p.stamina > 30);
      return 0;
    }
    if (b.carrier >= 0) {
      // They have it: the nearest outfielder presses at walking pace — a presser who
      // sprints stays glued to the carrier forever and the ball never moves. Slightly
      // slower than the carrier's walk, so a carrier who keeps moving pulls away.
      if (nearestOf(p.team, b.x, b.y, true) === me) {
        moveToward(p, b.x, b.y, dt, PLAYER.walk * 0.92, false);
      } else {
        moveToward(p, p.homeX + (b.x - p.homeX) * AI.shapeShift, p.homeY + (b.y - p.homeY) * AI.shapeShift, dt, PLAYER.walk, false);
      }
      return 0;
    }
    // Loose ball: nearest chases, the rest hold shape.
    if (nearestOf(p.team, b.x, b.y, true) === me) {
      moveToward(p, b.x, b.y, dt, PLAYER.walk, dist(p.x, p.y, b.x, b.y) > 120);
    } else {
      moveToward(p, p.homeX + (b.x - p.homeX) * AI.shapeShift, p.homeY + (b.y - p.homeY) * AI.shapeShift, dt, PLAYER.walk, false);
    }
    return 0;
  }

  function gkControl(p, dt) {
    const b = state.ball;
    const dir = attackDir(p.team);
    const me = players.indexOf(p);
    if (b.carrier === me) {
      // A keeper who catches it plays it out, never stands on it: one touch, then find a
      // teammate upfield. (Without this the keeper holds the ball to the whistle.)
      if (p.settleT <= 0) {
        passBall(p, p.x + dir * 380, PITCH.centreY + (random() * 160 - 80));
        return;
      }
      return;
    }
    const lineX = ownGoalX(p.team) + dir * 16;
    const incoming = b.carrier === -1 && Math.sign(b.vx) === -dir && Math.hypot(b.vx, b.vy) > 300
      && Math.abs(b.x - ownGoalX(p.team)) < 150;
    if (incoming) {
      // Dive at where the ball crosses the line.
      const t = (ownGoalX(p.team) - b.x) / (b.vx || 1);
      const iy = clamp(b.y + b.vy * t, PITCH.goalTop - 30, PITCH.goalBottom + 30);
      moveToward(p, ownGoalX(p.team) + dir * 10, iy, dt, AI.gkDiveSpeed, false);
      return;
    }
    const ty = clamp(PITCH.centreY + (b.y - PITCH.centreY) * 0.25, PITCH.goalTop - 40, PITCH.goalBottom + 40);
    moveToward(p, lineX, ty, dt, PLAYER.walk, false);
  }

  function goalScored(scoringTeam) {
    state.score[scoringTeam] += 1;
    state.lastGoalTeam = scoringTeam;
    state.goalFlash = 1;
    state.phase = 'goal';
    state.phaseT = 0;
    const b = state.ball;
    b.vx = 0;
    b.vy = 0;
    b.vz = 0;
    b.x = scoringTeam === 1 ? PITCH.right - 4 : PITCH.left + 4;
    b.carrier = -1;
  }

  function updateBall(dt) {
    const b = state.ball;
    if (b.passT > 0) b.passT -= dt;
    if (b.deflectT > 0) b.deflectT -= dt;
    if (b.carrier >= 0) {
      const c = players[b.carrier];
      const f = carrierFacing(c);
      b.x = c.x + f.x * (PLAYER.radius + BALL.radius + 3);
      b.y = c.y + f.y * (PLAYER.radius + BALL.radius + 3);
      b.z = 0;
      b.vx = 0;
      b.vy = 0;
      b.vz = 0;
      return 0;
    }
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;
    b.vz -= BALL.gravity * dt;
    if (b.z < 0) {
      b.z = 0;
      b.vz = -b.vz * BALL.bounce;
      if (Math.abs(b.vz) < 40) b.vz = 0;
    }
    const damp = Math.exp(-BALL.friction * dt);
    b.vx *= damp;
    b.vy *= damp;
    if (Math.hypot(b.vx, b.vy) < 8) {
      b.vx = 0;
      b.vy = 0;
    }
    // Top and bottom walls of the cage: the ball bounces back in.
    if (b.y < PITCH.top + BALL.radius) {
      b.y = PITCH.top + BALL.radius;
      b.vy = Math.abs(b.vy) * BALL.wallBounce;
    } else if (b.y > PITCH.bottom - BALL.radius) {
      b.y = PITCH.bottom - BALL.radius;
      b.vy = -Math.abs(b.vy) * BALL.wallBounce;
    }
    // Goal lines: inside the mouth and under the bar is a goal, otherwise a bounce.
    // The team that attacks a goal scores in it: Gulls attack the right goal, Foxes the left.
    const inMouth = b.y > PITCH.goalTop && b.y < PITCH.goalBottom && b.z < 16;
    if (b.x < PITCH.left + BALL.radius) {
      if (inMouth) {
        goalScored(0);
        return EVENT_GOAL;
      }
      b.x = PITCH.left + BALL.radius;
      b.vx = Math.abs(b.vx) * BALL.wallBounce;
    } else if (b.x > PITCH.right - BALL.radius) {
      if (inMouth) {
        goalScored(1);
        return EVENT_GOAL;
      }
      b.x = PITCH.right - BALL.radius;
      b.vx = -Math.abs(b.vx) * BALL.wallBounce;
    }
    return 0;
  }

  function tryPickups() {
    const b = state.ball;
    if (b.carrier >= 0) return 0;
    if (b.noPickupT > 0) b.noPickupT -= STEP;
    const speed = Math.hypot(b.vx, b.vy);
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < players.length; i += 1) {
      // The player who just kicked it cannot take it straight back: a pass has to travel.
      if (i === b.noPickup && b.noPickupT > 0) continue;
      // During a pass's grace, only the passing team can take it.
      if (b.passT > 0 && players[i].team !== players[b.lastTouch].team) continue;
      const p = players[i];
      // A keeper smothering a hard shot has a smaller reach than a player trapping a
      // slow ball: otherwise the keeper, tracking the ball, saves everything.
      const reach = speed >= BALL.fastBall && p.role === 'GK' ? 12 : BALL.pickupRadius + 4;
      const d = dist(p.x, p.y, b.x, b.y);
      if (d < reach && d < bestD) {
        bestD = d;
        best = i;
      }
    }
    if (best === -1) return 0;
    const p = players[best];
    const toOwnGoal = Math.sign(ownGoalX(p.team) - b.x);
    const headingAtGoal = Math.sign(b.vx) === toOwnGoal && speed > 300;
    if (speed < BALL.fastBall || (p.role === 'GK' && headingAtGoal)) {
      b.carrier = best;
      b.lastTouch = best;
      b.vx = 0;
      b.vy = 0;
      b.vz = 0;
      p.settleT = 0.5;
      return p.role === 'GK' && speed >= BALL.fastBall ? EVENT_SAVE : 0;
    }
    // A hard shot rattles off an outfielder instead of sticking — but only once per
    // shot, or a defender standing in the lane kills every shot by touching it repeatedly.
    if (speed >= BALL.fastBall && b.deflectT <= 0) {
      b.vx *= 0.55;
      b.vy = b.vy * 0.55 + (random() * 120 - 60);
      b.deflectT = 0.5;
    }
    return 0;
  }

  function trySteals(dt) {
    const b = state.ball;
    if (b.carrier < 0) return;
    const c = players[b.carrier];
    if (c.kickT > 0 || c.settleT > 0.3) return;
    for (let i = 0; i < players.length; i += 1) {
      const p = players[i];
      if (p.team === c.team || p.role === 'GK') continue;
      if (dist(p.x, p.y, c.x, c.y) < AI.tackleDist && random() < AI.stealChance * dt) {
        const dx = p.x - c.x;
        const dy = p.y - c.y;
        const m = Math.hypot(dx, dy) || 1;
        b.carrier = -1;
        b.vx = (dx / m) * STEAL_POP;
        b.vy = (dy / m) * STEAL_POP;
        b.vz = 20;
        b.lastTouch = i;
        return;
      }
    }
  }

  function separate() {
    for (let i = 0; i < players.length; i += 1) {
      for (let j = i + 1; j < players.length; j += 1) {
        const a = players[i];
        const c = players[j];
        const dx = c.x - a.x;
        const dy = c.y - a.y;
        const d = Math.hypot(dx, dy);
        const min = PLAYER.radius * 2 - 2;
        if (d > 0.01 && d < min) {
          const push = (min - d) / 2;
          const nx = dx / d;
          const ny = dy / d;
          a.x -= nx * push;
          a.y -= ny * push;
          c.x += nx * push;
          c.y += ny * push;
        }
      }
    }
  }

  function clampPlayers() {
    for (let i = 0; i < players.length; i += 1) {
      const p = players[i];
      // The carrier is clamped tighter: the ball rides ahead of them, so this keeps the
      // ball inside the cage instead of letting it be dribbled behind the goal line.
      const pad = state.ball.carrier === i ? PLAYER.radius + BALL.radius + 4 : -4;
      p.x = clamp(p.x, PITCH.left + pad, PITCH.right - pad);
      p.y = clamp(p.y, PITCH.top + pad, PITCH.bottom - pad);
    }
  }

  /**
   * One fixed step. `ctl` steers the controlled Gull: mx/my in [-1, 1], sprint, shoot and
   * pass as one-shot flags, passX/passY the mouse aim for a pass, switch to re-pick the
   * controlled player. During kickoff and goal pauses the players stand still.
   */
  function step(dt, ctl) {
    let events = 0;
    state.goalFlash = Math.max(0, state.goalFlash - dt * 0.35);
    if (state.phase === 'kickoff') {
      state.phaseT += dt;
      if (state.phaseT >= KICKOFF_PAUSE) {
        state.phase = 'play';
        state.phaseT = 0;
      }
      return 0;
    }
    if (state.phase === 'goal') {
      state.phaseT += dt;
      if (state.phaseT >= GOAL_PAUSE) resetPositions(state.lastGoalTeam === 1 ? 0 : 1);
      return 0;
    }
    if (state.phase === 'fulltime') return 0;

    state.time += dt;
    if (state.time >= state.duration) {
      state.time = state.duration;
      state.phase = 'fulltime';
      state.phaseT = 0;
      return EVENT_FULLTIME;
    }
    const holder = state.ball.lastTouch;
    if (holder >= 0) state.possession[players[holder].team] += dt;

    for (const p of players) if (p.kickT > 0) p.kickT -= dt;
    for (const p of players) if (p.settleT > 0) p.settleT -= dt;
    for (let i = 0; i < players.length; i += 1) {
      if (state.ball.carrier !== i) players[i].side = 0;
    }

    const controlled = players[state.controlled];
    if (ctl && ctl.switch) switchControl();
    // Controlled Gull: the human (or the autopilot) steers, everyone else thinks.
    for (let i = 0; i < players.length; i += 1) {
      const p = players[i];
      if (i === state.controlled) {
        const mx = ctl ? ctl.mx : 0;
        const my = ctl ? ctl.my : 0;
        const m = Math.hypot(mx, my);
        const nx = m > 1 ? mx / m : mx;
        const ny = m > 1 ? my / m : my;
        const want = Math.hypot(nx, ny) > 0.05 ? PLAYER.walk : 0;
        const sprinting = ctl && ctl.sprint && p.stamina > STAMINA.minToSprint && want > 0;
        if (sprinting) p.stamina = Math.max(0, p.stamina - STAMINA.drain * dt);
        else p.stamina = Math.min(STAMINA.max, p.stamina + STAMINA.regen * dt);
        p.sprinting = sprinting;
        const speed = sprinting ? PLAYER.sprint : want;
        const eff = state.ball.carrier === i ? speed * PLAYER.dribbleFactor : speed;
        const k = Math.min(1, PLAYER.accel * dt);
        p.vx += (nx * eff - p.vx) * k;
        p.vy += (ny * eff - p.vy) * k;
        if (Math.hypot(p.vx, p.vy) > 30) {
          const vm = Math.hypot(p.vx, p.vy);
          p.fx = p.vx / vm;
          p.fy = p.vy / vm;
        }
        if (state.ball.carrier === i && p.kickT <= 0) {
          if (ctl && ctl.shoot) events |= shootBall(p);
          else if (ctl && ctl.pass) events |= passBall(p, ctl.passX ?? p.x + p.fx * 300, ctl.passY ?? p.y + p.fy * 300);
        }
      } else if (p.role === 'GK') {
        gkControl(p, dt);
      } else {
        events |= aiControl(p, dt);
      }
    }

    for (const p of players) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    separate();
    clampPlayers();
    events |= updateBall(dt);
    if (!(events & EVENT_GOAL)) {
      events |= tryPickups();
      trySteals(dt);
    }
    return events;
  }

  /** Match clock as mm:ss, 90:00 at kick-off, 00:00 at the whistle. */
  function clockText() {
    const total = Math.max(0, Math.round((1 - state.time / state.duration) * 90 * 60));
    const mm = String(Math.floor(total / 60)).padStart(2, '0');
    const ss = String(total % 60).padStart(2, '0');
    return `${mm}:${ss}`;
  }

  reset();
  return { state, reset, step, switchControl, clockText, random };
}

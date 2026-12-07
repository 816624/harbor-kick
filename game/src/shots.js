// The screenshot scenes behind ?shot=kickoff|action|goal|fulltime. Each one plays the real
// rules forward from a fresh world, steered by a simple autopilot (the controlled Gull
// dribbles at the Foxes' goal, shoots in range, passes when pressed, otherwise chases the
// ball), so the frame is what a real game looks like and the same seed always gives the
// same frame. The goal scene only accepts a Gulls goal: a Foxes goal restarts the scene
// from the next seed, so the cover set never shows the wrong team scoring.
import { STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_FULLTIME, EVENT_GOAL } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const GOAL_X = 1208;
const GOAL_Y = 240;
const MAX_GOAL_ATTEMPTS = 40;

/** The autopilot's steering for one step: what a hurried human would do with the ball. */
function autopilot(world) {
  const st = world.state;
  const b = st.ball;
  // Keep the controlled Gull the one nearest the ball when we do not have it.
  if (b.carrier < 0 || st.players[b.carrier].team === 0) {
    let best = st.controlled;
    let bestD = Infinity;
    for (let i = 0; i < 5; i += 1) {
      const p = st.players[i];
      if (p.role === 'GK') continue;
      const d = Math.hypot(p.x - b.x, p.y - b.y);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    st.controlled = best;
  }
  const ctl = { mx: 0, my: 0, sprint: false, shoot: false, pass: false, passX: 0, passY: 0, switch: false };
  const c = st.players[st.controlled];
  if (b.carrier === st.controlled) {
    const dGoal = Math.hypot(GOAL_X - c.x, GOAL_Y - c.y);
    let foeD = Infinity;
    for (let i = 5; i < 10; i += 1) {
      foeD = Math.min(foeD, Math.hypot(st.players[i].x - c.x, st.players[i].y - c.y));
    }
    if (dGoal < 380) {
      ctl.shoot = true;
      return ctl;
    }
    if (foeD < 38) {
      ctl.pass = true;
      ctl.passX = c.x + 300;
      ctl.passY = c.y;
      return ctl;
    }
    const dx = GOAL_X - c.x;
    const dy = GOAL_Y - c.y;
    const m = Math.hypot(dx, dy) || 1;
    ctl.mx = dx / m;
    ctl.my = dy / m;
    ctl.sprint = c.stamina > 40;
    return ctl;
  }
  if (b.carrier >= 0 && st.players[b.carrier].team === 1) {
    // A Gull teammate has it: hold a supporting spot upfield, never crowd the carrier.
    const ahead = c.role === 'FW' ? 190 : c.role === 'MF' ? 70 : -110;
    const spread = c.role === 'FW' ? (c.num === 4 ? -85 : 85) : 0;
    const tx = Math.max(92, Math.min(1188, b.x + ahead));
    const ty = Math.max(92, Math.min(388, b.y + spread));
    const dx = tx - c.x;
    const dy = ty - c.y;
    const m = Math.hypot(dx, dy);
    if (m > 8) {
      ctl.mx = dx / m;
      ctl.my = dy / m;
    }
    return ctl;
  }
  const dx = b.x - c.x;
  const dy = b.y - c.y;
  const m = Math.hypot(dx, dy);
  if (m > 8) {
    ctl.mx = dx / m;
    ctl.my = dy / m;
    ctl.sprint = m > 160;
  }
  return ctl;
}

function playUntil(world, stop, maxSteps) {
  for (let index = 0; index < maxSteps; index += 1) {
    const events = world.step(STEP, autopilot(world));
    if (stop(events, world.state)) return events;
  }
  return 0;
}

/** Set a world to the named scene and return the world plus the screen to draw over it. */
export function stageShot(name, seed) {
  if (name === 'kickoff') {
    return { world: createWorld(createRandom(seed)), screen: SCREEN_TITLE };
  }
  if (name === 'action') {
    const world = createWorld(createRandom(seed));
    playUntil(world, () => false, Math.round(14 / STEP));
    return { world, screen: SCREEN_PLAY };
  }
  if (name === 'goal') {
    for (let attempt = 0; attempt < MAX_GOAL_ATTEMPTS; attempt += 1) {
      const world = createWorld(createRandom(seed + attempt * 7919));
      const events = playUntil(world, (ev) => (ev & EVENT_GOAL) !== 0, Math.round(60 / STEP));
      if ((events & EVENT_GOAL) !== 0 && world.state.lastGoalTeam === 1) {
        return { world, screen: SCREEN_PLAY };
      }
    }
    const world = createWorld(createRandom(seed));
    playUntil(world, (ev) => (ev & EVENT_GOAL) !== 0, Math.round(60 / STEP));
    return { world, screen: SCREEN_PLAY };
  }
  if (name === 'fulltime') {
    const world = createWorld(createRandom(seed));
    playUntil(world, (ev) => (ev & EVENT_FULLTIME) !== 0, Math.round(300 / STEP));
    return { world, screen: SCREEN_OVER };
  }
  return { world: createWorld(createRandom(seed)), screen: SCREEN_TITLE };
}

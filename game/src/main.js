// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between four screens: title, play, paused and full time.
//
// ?seed=N fixes the play. ?match=N sets the match length in seconds (45 reads as 90:00).
// ?shot=kickoff|action|goal|fulltime (with &seed=N) stages that scene instead of running
// the loop, paints it twice and sets window.__shotReady for a screenshot.
import { MATCH_SECONDS, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_FULLTIME, EVENT_GOAL, EVENT_KICK, EVENT_PASS, EVENT_SAVE } from './world.js';
import { ACTION_CONFIRM, ACTION_PASS, ACTION_PAUSE, ACTION_RESTART, ACTION_SHOOT, ACTION_SWITCH, createInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);
const matchParam = Number.parseInt(params.get('match') ?? '', 10);
const matchSeconds = Number.isInteger(matchParam) && matchParam > 0 ? matchParam : MATCH_SECONDS;

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed), matchSeconds);
const renderer = createRenderer(canvas);
const audio = createAudio();

/** The handle the test driver (and any embed) reads: live screen and live state. */
const game = { screen: SCREEN_TITLE, state: world.state };
window.__game = game;

function runShot(name) {
  const scene = stageShot(name, seed);
  game.state = scene.world.state;
  game.screen = scene.screen;
  let painted = 0;
  function paint() {
    renderer.draw(scene.world.state, scene.screen, 1.2);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let accumulator = 0;
  let last = performance.now();
  let justStarted = false;

  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    game.screen = SCREEN_PLAY;
    justStarted = true;
    audio.click();
    announce('Playing. Gulls against Foxes, 45 seconds.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    game.screen = SCREEN_OVER;
    const st = world.state;
    announce(`Full time. Gulls ${st.score[1]}, Foxes ${st.score[0]}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) {
      startGame();
      return { shoot: false, pass: false, passX: 0, passY: 0, doSwitch: false };
    }
    if (actions & ACTION_RESTART && screen === SCREEN_OVER) {
      startGame();
      return { shoot: false, pass: false, passX: 0, passY: 0, doSwitch: false };
    }
    if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      game.screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & ACTION_PAUSE && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      game.screen = SCREEN_PLAY;
      announce('Playing.');
    }
    const point = input.passPoint();
    return {
      shoot: Boolean(actions & ACTION_SHOOT) && screen === SCREEN_PLAY,
      pass: Boolean(actions & ACTION_PASS) && screen === SCREEN_PLAY,
      passX: point.x,
      passY: point.y,
      doSwitch: Boolean(actions & ACTION_SWITCH) && screen === SCREEN_PLAY,
    };
  }

  function react(events) {
    if (events & EVENT_KICK) audio.kick();
    if (events & EVENT_PASS) audio.pass();
    if (events & EVENT_SAVE) audio.save();
    if (events & EVENT_GOAL) {
      audio.cheer();
      audio.whistle(false);
      const st = world.state;
      announce(`Goal! Gulls ${st.score[1]}, Foxes ${st.score[0]}.`);
    }
    if (events & EVENT_FULLTIME) {
      audio.whistle(true);
      endGame();
    }
  }

  function step(latched) {
    const move = input.move();
    const ctl = {
      mx: move.mx,
      my: move.my,
      sprint: move.sprint,
      shoot: latched.shoot,
      pass: latched.pass,
      passX: latched.passX,
      passY: latched.passY,
      switch: latched.doSwitch,
    };
    const events = world.step(STEP, ctl);
    react(events);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    const latched = handleActions();
    if (justStarted) {
      // The Space that kicked off must not also shoot.
      latched.shoot = false;
      latched.pass = false;
      justStarted = false;
    }
    if (screen === SCREEN_PLAY) {
      while (accumulator >= STEP && screen === SCREEN_PLAY) {
        step(latched);
        latched.shoot = false;
        latched.pass = false;
        latched.doSwitch = false;
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, now / 1000);
  }

  // Leaving the tab pauses a running game rather than letting the clock run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      game.screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Harbor Kick. Gulls against Foxes. Press Space or click to kick off.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();

// Keyboard and pointer input. Held keys steer; one-shot presses (shoot, pass, switch,
// pause, restart, confirm) are queued as bit flags and taken once by the loop, so a press
// between two frames is never lost and never counted twice. A click also passes: the pass
// carries the click point, so the ball goes where the player points.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_SHOOT = 4;
export const ACTION_PASS = 8;
export const ACTION_SWITCH = 16;
export const ACTION_RESTART = 32;

const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const SPRINT = new Set(['ShiftLeft', 'ShiftRight']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const PASS = new Set(['KeyX']);
const SWITCH = new Set(['Tab']);
const RESTART = new Set(['KeyR']);

export function createInput(canvas) {
  let up = false;
  let down = false;
  let left = false;
  let right = false;
  let sprint = false;
  let actions = 0;
  let passX = 0;
  let passY = 0;
  let mouseX = 0;
  let mouseY = 0;

  function releaseAll() {
    up = false;
    down = false;
    left = false;
    right = false;
    sprint = false;
  }

  window.addEventListener('keydown', (event) => {
    if (UP.has(event.code)) up = true;
    else if (DOWN.has(event.code)) down = true;
    else if (LEFT.has(event.code)) left = true;
    else if (RIGHT.has(event.code)) right = true;
    else if (SPRINT.has(event.code)) sprint = true;
    else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM | ACTION_SHOOT;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (PASS.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PASS;
    } else if (SWITCH.has(event.code)) {
      if (!event.repeat) actions |= ACTION_SWITCH;
    } else if (RESTART.has(event.code)) {
      if (!event.repeat) actions |= ACTION_RESTART;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (UP.has(event.code)) up = false;
    else if (DOWN.has(event.code)) down = false;
    else if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
    else if (SPRINT.has(event.code)) sprint = false;
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', releaseAll);

  // The canvas fills the window at 1280x480, so client pixels are field pixels.
  function point(event) {
    const rect = canvas.getBoundingClientRect();
    const sx = 1280 / Math.max(1, rect.width);
    const sy = 480 / Math.max(1, rect.height);
    return { x: (event.clientX - rect.left) * sx, y: (event.clientY - rect.top) * sy };
  }
  canvas.addEventListener('pointermove', (event) => {
    const p = point(event);
    mouseX = p.x;
    mouseY = p.y;
  });
  canvas.addEventListener('pointerdown', (event) => {
    const p = point(event);
    mouseX = p.x;
    mouseY = p.y;
    passX = p.x;
    passY = p.y;
    actions |= ACTION_CONFIRM | ACTION_PASS;
  });

  return {
    /** Steering -1..1 on each axis, plus whether sprint is held. */
    move() {
      return { mx: (right ? 1 : 0) - (left ? 1 : 0), my: (down ? 1 : 0) - (up ? 1 : 0), sprint };
    },
    /** Where the pointer is now (field pixels), for a pass aimed with the mouse. */
    mouse() {
      return { x: mouseX, y: mouseY };
    },
    /** Where the last click pointed, for the pass it queues. */
    passPoint() {
      return { x: passX, y: passY };
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}

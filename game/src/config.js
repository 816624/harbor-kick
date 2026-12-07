// Harbor Kick: every tuning number and colour in one place. The playfield is a fixed
// 1280x480 logical area (the harbour cage); the renderer scales it to the window, so no
// rule below depends on the screen size.

export const FIELD = { width: 1280, height: 480 };

/** The pitch itself, inside the stands. Goals sit on the left and right lines. */
export const PITCH = {
  left: 72,
  right: 1208,
  top: 62,
  bottom: 418,
  centreX: 640,
  centreY: 240,
  goalTop: 198,
  goalBottom: 282,
  goalDepth: 16,
};

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** A real match is 45 seconds long and the clock reads it as a 90-minute game. */
export const MATCH_SECONDS = 45;
export const CLOCK_MINUTES = 90;

export const PLAYER = {
  radius: 11,
  walk: 172,
  sprint: 252,
  dribbleFactor: 1,
  accel: 20,
};

export const STAMINA = {
  max: 100,
  drain: 14,
  regen: 22,
  minToSprint: 8,
};

export const BALL = {
  radius: 7,
  friction: 0.9,
  maxSpeed: 780,
  pickupRadius: 16,
  fastBall: 450,
  gravity: 900,
  bounce: 0.45,
  wallBounce: 0.55,
};

export const KICK = {
  passSpeed: 400,
  passSpeedFar: 470,
  shootBase: 600,
  shootPerDist: 0.35,
  shootMax: 760,
  shootRange: 400,
  lobDist: 320,
  cooldown: 0.35,
};

export const AI = {
  pressDist: 38,
  shootChance: 2.2,
  stealChance: 0.18,
  tackleDist: 26,
  shapeShift: 0.2,
  gkDiveSpeed: 280,
  gkSaveReach: 30,
};

export const TEAMS = [
  { name: 'Foxes', short: 'FOX', shirt: '#f5821f', trim: '#7c3f0c', text: '#ffffff' },
  { name: 'Gulls', short: 'GUL', shirt: '#17a398', trim: '#0b5e56', text: '#ffffff' },
];

export const PALETTE = {
  backdrop: '#101820',
  stand: '#1a2632',
  standEdge: '#243441',
  pitchA: '#2f8f4e',
  pitchB: '#2a8347',
  line: '#e8f2e9',
  ball: '#f5f5f0',
  shadow: 'rgba(0,0,0,0.35)',
  panel: 'rgba(12,20,26,0.92)',
  text: '#eef4ef',
  muted: '#9db3a8',
  gold: '#f2c94c',
  banner: '#ffd23f',
};

export const CROWD_COLOURS = ['#e85d5d', '#f2c94c', '#5db9e8', '#e8e8e8', '#9b7ede', '#f08a4b', '#7ed491'];

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

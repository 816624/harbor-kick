// Drawing only: the world's state and the current screen in, pixels out. The 1280x480
// playfield is scaled to fit the window and centred. Flat shapes and canvas text: a
// striped harbour-cage pitch, two goals with nets, two readable kits, a ball that lifts
// off the ground on a shot (its shadow stays put), a bouncing crowd, and the scoreboard.
import { BALL, CROWD_COLOURS, FIELD, FONT, PALETTE, PITCH, PLAYER, TEAMS } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

function mulberry32(seed) {
  let a = seed | 0;
  return function random() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clockText(state) {
  const total = Math.max(0, Math.round((1 - state.time / state.duration) * 90 * 60));
  const mm = String(Math.floor(total / 60)).padStart(2, '0');
  const ss = String(total % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };

  // The crowd never moves seats: one fixed scatter, coloured dots that bounce when a goal goes in.
  const crowd = [];
  {
    const rand = mulberry32(20261207);
    for (let i = 0; i < 520; i += 1) {
      const top = i < 260;
      crowd.push({
        x: 8 + rand() * (FIELD.width - 16),
        y: top ? 6 + rand() * 44 : FIELD.height - 50 + rand() * 44,
        r: 2.2 + rand() * 2.4,
        c: CROWD_COLOURS[Math.floor(rand() * CROWD_COLOURS.length)],
        ph: rand() * Math.PI * 2,
      });
    }
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align, baseline = 'alphabetic') {
    if (!fonts.has(size)) fonts.set(size, `bold ${size}px ${FONT}`);
    context.font = fonts.get(size);
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = baseline;
    context.fillText(value, x, y);
  }

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(window.innerWidth * ratio);
    canvas.height = Math.round(window.innerHeight * ratio);
    view.scale = Math.min(canvas.width / FIELD.width, canvas.height / FIELD.height);
    view.x = (canvas.width - FIELD.width * view.scale) / 2;
    view.y = (canvas.height - FIELD.height * view.scale) / 2;
  }

  function drawStands(state, now) {
    context.fillStyle = PALETTE.stand;
    context.fillRect(0, 0, FIELD.width, PITCH.top - 6);
    context.fillRect(0, PITCH.bottom + 6, FIELD.width, FIELD.height - PITCH.bottom - 6);
    context.fillStyle = PALETTE.standEdge;
    context.fillRect(0, PITCH.top - 6, FIELD.width, 6);
    context.fillRect(0, PITCH.bottom, FIELD.width, 6);
    const lift = state.goalFlash;
    for (const dot of crowd) {
      const bounce = Math.abs(Math.sin(now * 5 + dot.ph)) * (1 + lift * 6);
      context.fillStyle = dot.c;
      context.globalAlpha = 0.55 + lift * 0.45;
      context.beginPath();
      context.arc(dot.x, dot.y - bounce, dot.r + lift * 1.2, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  function drawPitch() {
    // Mowing stripes, then the white paint.
    for (let i = 0; i < 16; i += 1) {
      context.fillStyle = i % 2 === 0 ? PALETTE.pitchA : PALETTE.pitchB;
      context.fillRect(PITCH.left + i * 71, PITCH.top, 71, PITCH.bottom - PITCH.top);
    }
    context.strokeStyle = PALETTE.line;
    context.lineWidth = 2;
    context.strokeRect(PITCH.left, PITCH.top, PITCH.right - PITCH.left, PITCH.bottom - PITCH.top);
    context.beginPath();
    context.moveTo(PITCH.centreX, PITCH.top);
    context.lineTo(PITCH.centreX, PITCH.bottom);
    context.stroke();
    context.beginPath();
    context.arc(PITCH.centreX, PITCH.centreY, 58, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = PALETTE.line;
    context.beginPath();
    context.arc(PITCH.centreX, PITCH.centreY, 3, 0, Math.PI * 2);
    context.fill();
    // Penalty boxes, six-yard boxes, arcs and corner arcs, both ends.
    for (const side of [0, 1]) {
      const gx = side === 0 ? PITCH.left : PITCH.right;
      const s = side === 0 ? 1 : -1;
      context.strokeRect(side === 0 ? gx : gx - 128, 132, 128, 216);
      context.strokeRect(side === 0 ? gx : gx - 56, 182, 56, 116);
      context.beginPath();
      context.arc(gx + s * 92, PITCH.centreY, 62, side === 0 ? -Math.PI / 3 : Math.PI * 2 / 3, side === 0 ? Math.PI / 3 : Math.PI * 4 / 3);
      context.stroke();
      context.fillStyle = PALETTE.line;
      context.beginPath();
      context.arc(gx + s * 92, PITCH.centreY, 3, 0, Math.PI * 2);
      context.fill();
      for (const cy of [PITCH.top, PITCH.bottom]) {
        context.beginPath();
        context.arc(gx, cy, 12, side === 0 ? 0 : Math.PI / 2, side === 0 ? Math.PI / 2 : Math.PI);
        context.stroke();
      }
    }
  }

  function drawGoals() {
    for (const side of [0, 1]) {
      const gx = side === 0 ? PITCH.left : PITCH.right;
      const nx = side === 0 ? gx - PITCH.goalDepth : gx;
      // Net: a pale mesh behind the mouth.
      context.fillStyle = 'rgba(232,242,233,0.16)';
      context.fillRect(nx, PITCH.goalTop, PITCH.goalDepth, PITCH.goalBottom - PITCH.goalTop);
      context.strokeStyle = 'rgba(232,242,233,0.5)';
      context.lineWidth = 1;
      for (let x = nx + 4; x < nx + PITCH.goalDepth; x += 4) {
        context.beginPath();
        context.moveTo(x, PITCH.goalTop);
        context.lineTo(x, PITCH.goalBottom);
        context.stroke();
      }
      for (let y = PITCH.goalTop + 6; y < PITCH.goalBottom; y += 6) {
        context.beginPath();
        context.moveTo(nx, y);
        context.lineTo(nx + PITCH.goalDepth, y);
        context.stroke();
      }
      // Posts and crossbar.
      context.strokeStyle = '#ffffff';
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(gx, PITCH.goalTop);
      context.lineTo(gx, PITCH.goalBottom);
      context.stroke();
      context.fillStyle = '#ffffff';
      context.beginPath();
      context.arc(gx, PITCH.goalTop, 4, 0, Math.PI * 2);
      context.arc(gx, PITCH.goalBottom, 4, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawPlayers(state) {
    for (let i = 0; i < state.players.length; i += 1) {
      const p = state.players[i];
      const team = TEAMS[p.team];
      // Shadow, then the shirt, the trim ring, the number and a nose for direction.
      context.fillStyle = PALETTE.shadow;
      context.beginPath();
      context.ellipse(p.x + 2, p.y + 4, PLAYER.radius, PLAYER.radius * 0.45, 0, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = team.shirt;
      context.beginPath();
      context.arc(p.x, p.y, PLAYER.radius, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = team.trim;
      context.lineWidth = 2;
      context.beginPath();
      context.arc(p.x, p.y, PLAYER.radius, 0, Math.PI * 2);
      context.stroke();
      context.fillStyle = team.text;
      text(String(p.num), p.x, p.y + 4, 12, team.text, 'center', 'middle');
      context.strokeStyle = 'rgba(255,255,255,0.85)';
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(p.x + p.fx * PLAYER.radius, p.y + p.fy * PLAYER.radius);
      context.lineTo(p.x + p.fx * (PLAYER.radius + 5), p.y + p.fy * (PLAYER.radius + 5));
      context.stroke();
      if (i === state.controlled) {
        context.strokeStyle = '#ffffff';
        context.lineWidth = 2.5;
        context.beginPath();
        context.arc(p.x, p.y, PLAYER.radius + 5, 0, Math.PI * 2);
        context.stroke();
        // Stamina bar under the controlled player.
        const w = 34;
        const x0 = p.x - w / 2;
        const y0 = p.y + PLAYER.radius + 7;
        context.fillStyle = 'rgba(0,0,0,0.55)';
        context.fillRect(x0 - 1, y0 - 1, w + 2, 6);
        context.fillStyle = p.stamina > 30 ? '#7ed491' : '#e85d5d';
        context.fillRect(x0, y0, w * (p.stamina / 100), 4);
      }
    }
  }

  function drawBall(state) {
    const b = state.ball;
    const lift = b.z * 0.55;
    context.fillStyle = PALETTE.shadow;
    context.beginPath();
    context.ellipse(b.x, b.y + 3, BALL.radius, BALL.radius * 0.45, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.ball;
    context.beginPath();
    context.arc(b.x, b.y - lift, BALL.radius, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = '#333333';
    context.lineWidth = 1;
    context.beginPath();
    context.arc(b.x, b.y - lift, BALL.radius, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = '#333333';
    context.beginPath();
    context.arc(b.x, b.y - lift, 2.4, 0, Math.PI * 2);
    context.fill();
  }

  function drawScoreboard(state) {
    const w = 430;
    const h = 34;
    const x = (FIELD.width - w) / 2;
    const y = 8;
    context.fillStyle = PALETTE.panel;
    context.beginPath();
    context.roundRect(x, y, w, h, 8);
    context.fill();
    text('GULLS', x + 16, y + 23, 18, TEAMS[1].shirt, 'left');
    text(`${state.score[1]} – ${state.score[0]}`, x + w * 0.38, y + 23, 20, PALETTE.text, 'center');
    text(clockText(state), x + w * 0.62, y + 23, 18, PALETTE.gold, 'center');
    text('FOXES', x + w - 16, y + 23, 18, TEAMS[0].shirt, 'right');
  }

  function drawBanner(title, lines, prompt) {
    const w = 560;
    const h = 150 + lines.length * 30;
    const x = (FIELD.width - w) / 2;
    const y = (FIELD.height - h) / 2;
    context.fillStyle = PALETTE.panel;
    context.beginPath();
    context.roundRect(x, y, w, h, 12);
    context.fill();
    text(title, FIELD.width / 2, y + 62, 46, PALETTE.banner, 'center');
    for (let i = 0; i < lines.length; i += 1) {
      text(lines[i], FIELD.width / 2, y + 104 + i * 30, 19, PALETTE.text, 'center');
    }
    if (prompt) text(prompt, FIELD.width / 2, y + h - 24, 18, PALETTE.gold, 'center');
  }

  function draw(state, screen, now) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawStands(state, now);
    drawPitch();
    drawGoals();
    drawPlayers(state);
    drawBall(state);
    drawScoreboard(state);
    if (screen === SCREEN_TITLE) {
      context.fillStyle = 'rgba(10,16,20,0.45)';
      context.fillRect(0, 0, FIELD.width, FIELD.height);
      drawBanner('HARBOR KICK', [
        'Gulls vs Foxes — 5-a-side at the old harbour cage',
        'WASD move · Shift sprint · Space shoot · X or click pass · Tab switch · P pause',
      ], 'Click or press Space to kick off');
    } else if (state.phase === 'goal') {
      const team = TEAMS[state.lastGoalTeam];
      drawBanner('GOAL!', [`${team.name} score — Gulls ${state.score[1]} – ${state.score[0]} Foxes`], '');
    } else if (state.phase === 'kickoff' && screen === SCREEN_PLAY) {
      text(state.kickoffTeam === 1 ? 'Gulls kick off' : 'Foxes kick off', FIELD.width / 2, 120, 22, PALETTE.text, 'center');
    }
    if (screen === SCREEN_PAUSED) {
      drawBanner('PAUSED', ['The cage waits for you.'], 'Press P to carry on');
    } else if (screen === SCREEN_OVER) {
      const total = state.possession[0] + state.possession[1];
      const gPoss = total > 0 ? Math.round((state.possession[1] / total) * 100) : 50;
      const winner = state.score[1] > state.score[0] ? 'Gulls win it!' : state.score[0] > state.score[1] ? 'Foxes win it.' : 'Honours even.';
      drawBanner('FULL TIME', [
        `Gulls ${state.score[1]} – ${state.score[0]} Foxes — ${winner}`,
        `Shots ${state.shots[1]}–${state.shots[0]} · Possession ${gPoss}%–${100 - gPoss}%`,
      ], 'Press R to play again');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}

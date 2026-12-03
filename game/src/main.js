// Boot. One job: wire the canvas to the game and run the frame loop.
// Nothing about racing lives here.

import { CONFIG } from './config.js';
import { createGame } from './game.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = CONFIG.canvasW;
canvas.height = CONFIG.canvasH;

const game = createGame(canvas);
// Exposed for automated play-testing (headless verification harnesses).
window.__game = game;

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.033, Math.max(0, (now - last) / 1000));
  last = now;
  game.update(dt);
  ctx.clearRect(0, 0, CONFIG.canvasW, CONFIG.canvasH);
  game.draw(ctx);
  game.input.endFrame();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

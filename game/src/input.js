// Keyboard and mouse. One job: a single source of truth for what the
// player is pressing, including edge-triggered "just pressed" keys.

export function createInput(canvas) {
  const keys = new Set();
  const justPressed = new Set();
  let mouseClicked = false;
  let clickX = 0;
  let clickY = 0;

  const GAME_KEYS = [
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ',
    'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyP', 'KeyR', 'KeyM', 'Enter',
  ];

  function onKeyDown(e) {
    if (GAME_KEYS.includes(e.code)) e.preventDefault();
    if (!keys.has(e.code)) justPressed.add(e.code);
    keys.add(e.code);
  }
  function onKeyUp(e) {
    keys.delete(e.code);
  }
  function onMouseDown(e) {
    const r = canvas.getBoundingClientRect();
    clickX = ((e.clientX - r.left) / r.width) * canvas.width;
    clickY = ((e.clientY - r.top) / r.height) * canvas.height;
    mouseClicked = true;
  }
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('mousedown', onMouseDown);

  return {
    get up() { return keys.has('ArrowUp') || keys.has('KeyW'); },
    get down() { return keys.has('ArrowDown') || keys.has('KeyS'); },
    get left() { return keys.has('ArrowLeft') || keys.has('KeyA'); },
    get right() { return keys.has('ArrowRight') || keys.has('KeyD'); },
    // e.code for the space bar is 'Space', not ' ' — the old check for ' '
    // could never be true, so boost never fired.
    get boost() { return keys.has('Space') || keys.has('ShiftLeft') || keys.has('ShiftRight'); },
    wasPressed(code) { return justPressed.has(code); },
    get clicked() { return mouseClicked; },
    get click() { return { x: clickX, y: clickY }; },
    endFrame() {
      justPressed.clear();
      mouseClicked = false;
    },
  };
}

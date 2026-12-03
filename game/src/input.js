// Keyboard and mouse state for the player car. One object the game polls
// each frame; listeners only record what is held, nothing here decides
// anything about the race.

export const input = {
  up: false,
  down: false,
  left: false,
  right: false,
  drift: false,
  anyKeyPressed: false, // set on a fresh keydown, cleared by the game
  clicked: false,       // set on a fresh pointerdown, cleared by the game
};

const KEYMAP = {
  ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  Space: 'drift',
};

export function bindInput(window_) {
  window_.addEventListener('keydown', (event) => {
    const action = KEYMAP[event.code];
    if (action) {
      input[action] = true;
      input.anyKeyPressed = true;
      event.preventDefault();
    } else if (event.code === 'Enter') {
      input.anyKeyPressed = true;
    }
  });
  window_.addEventListener('keyup', (event) => {
    const action = KEYMAP[event.code];
    if (action) {
      input[action] = false;
      event.preventDefault();
    }
  });
  window_.addEventListener('pointerdown', () => { input.clicked = true; });
  window_.addEventListener('blur', () => {
    input.up = input.down = input.left = input.right = input.drift = false;
  });
}

// Consume the "pressed since last frame" flags (start / restart gestures).
export function takePress() {
  const pressed = input.anyKeyPressed || input.clicked;
  input.anyKeyPressed = false;
  input.clicked = false;
  return pressed;
}

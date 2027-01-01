/** Every key the game listens to, for the join screen and the Controls page. `code` is the browser key code it stands for. */
export interface ControlRow {
  keys: string[];
  does: string;
  codes?: string[];
}
export type ControlGroupId = 'foot' | 'car' | 'boat' | 'plane' | 'place' | 'any';

const MOVE = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight'];
const LOOK_AROUND: ControlRow = { keys: ['Alt'], does: 'Hold to look around with the mouse', codes: ['AltLeft', 'AltRight'] };
const RADIO: ControlRow = { keys: [',', '.'], does: 'Previous or next radio station', codes: ['Comma', 'Period'] };
const RECOVER = 'Back to your last safe spot (Heat 0)';

export const CONTROL_GROUPS: { id: ControlGroupId; name: string; rows: ControlRow[] }[] = [
  {
    id: 'foot',
    name: 'On foot',
    rows: [
      { keys: ['W', 'A', 'S', 'D'], does: 'Walk (or the arrow keys)', codes: MOVE },
      { keys: ['Mouse'], does: 'Look around' },
      { keys: ['Shift'], does: 'Sprint', codes: ['ShiftLeft', 'ShiftRight'] },
      { keys: ['Space'], does: 'Jump', codes: ['Space'] },
      { keys: ['E'], does: 'Use, pick up, open, get in, trunk', codes: ['KeyE'] },
      { keys: ['Hold E'], does: 'Rob someone at gunpoint' },
      { keys: ['G'], does: 'Drop what you hold', codes: ['KeyG'] },
      { keys: ['F'], does: 'Give what you hold, or cash', codes: ['KeyF'] },
      { keys: ['Tab'], does: 'Open your inventory', codes: ['Tab'] },
      { keys: ['1', '2', '3'], does: 'Switch hand slot', codes: ['Digit1', 'Digit2', 'Digit3'] },
      { keys: ['Hold X'], does: 'Mask on, or off inside your hideout', codes: ['KeyX'] },
      { keys: ['Hold J'], does: 'Set down the Alarm Jammer in a robbery', codes: ['KeyJ'] },
      { keys: ['Hold 4'], does: 'Use a bandage or medkit, standing still', codes: ['Digit4'] },
      { keys: ['5'], does: 'Throw smoke', codes: ['Digit5'] },
      { keys: ['6'], does: 'Throw a flash', codes: ['Digit6'] },
      { keys: ['Left click'], does: 'Fire (mask on)' },
      { keys: ['Right click'], does: 'Hold to aim' },
      { keys: ['R'], does: 'Reload', codes: ['KeyR'] },
      { keys: ['Q'], does: 'Suppressor. Hold: Quick Bar', codes: ['KeyQ'] },
      { keys: ['Q'], does: 'Fishing: tension meter on or off' },
    ],
  },
  {
    id: 'car',
    name: 'Driving',
    rows: [
      { keys: ['W', 'S'], does: 'Gas, and brake or reverse' },
      { keys: ['A', 'D'], does: 'Steer' },
      { keys: ['Space'], does: 'Handbrake' },
      { keys: ['F'], does: 'Horn', codes: ['KeyF'] },
      { keys: ['E'], does: 'Get out, or use the shop here' },
      LOOK_AROUND,
      RADIO,
      { keys: ['K'], does: 'Lock or unlock the doors', codes: ['KeyK'] },
      { keys: ['R'], does: RECOVER },
    ],
  },
  {
    id: 'boat',
    name: 'Boat',
    rows: [
      { keys: ['W', 'S'], does: 'Throttle, and slow or reverse' },
      { keys: ['A', 'D'], does: 'Steer' },
      { keys: ['Space'], does: 'Hold for a tighter, sliding turn' },
      { keys: ['E'], does: 'Step off at a dock or the shore' },
      LOOK_AROUND,
      RADIO,
      { keys: ['R'], does: `${RECOVER}, or a lift ashore from a wreck` },
    ],
  },
  {
    id: 'plane',
    name: 'Plane',
    rows: [
      { keys: ['W', 'S'], does: 'More or less engine power' },
      { keys: ['A', 'D'], does: 'Turn' },
      { keys: ['↑', '↓'], does: 'Nose up or down (or the mouse)' },
      { keys: ['Space'], does: 'Wheel brakes on the ground' },
      { keys: ['G'], does: 'Drop a smuggling crate' },
      { keys: ['E'], does: 'Climb out, once you have landed' },
      LOOK_AROUND,
      RADIO,
      { keys: ['R'], does: RECOVER },
    ],
  },
  {
    id: 'place',
    name: 'Placing items',
    rows: [
      { keys: ['B'], does: 'Start or stop, in your hideout', codes: ['KeyB'] },
      { keys: ['[', ']'], does: 'Pick another item', codes: ['BracketLeft', 'BracketRight'] },
      { keys: ['R'], does: 'Turn it' },
      { keys: ['G'], does: 'Snap it to the grid, or not' },
      { keys: ['E'], does: 'Put it down' },
    ],
  },
  {
    id: 'any',
    name: 'Anywhere',
    rows: [
      { keys: ['P'], does: 'Phone: work, money, Heat', codes: ['KeyP'] },
      { keys: ['M'], does: 'City map. Click it to set a pin', codes: ['KeyM'] },
      { keys: ['C'], does: 'Switch camera', codes: ['KeyC'] },
      { keys: ['Enter'], does: 'Crew chat with friends in town' },
      { keys: ['Y'], does: 'Ping the spot you look at', codes: ['KeyY'] },
      { keys: ['H'], does: 'This page: every key', codes: ['KeyH'] },
      { keys: ['Esc'], does: 'Close what is open, or the menu', codes: ['Escape'] },
      { keys: ['F11'], does: 'Full screen', codes: ['F11'] },
    ],
  },
];

/** The handful you need first, for the join screen */
export const FIRST_CONTROLS: ControlRow[] = [
  { keys: ['W', 'A', 'S', 'D'], does: 'Walk and drive' },
  { keys: ['Mouse'], does: 'Look around' },
  { keys: ['E'], does: 'Use, get in and out' },
  { keys: ['P'], does: 'Phone: find work' },
  { keys: ['M'], does: 'City map' },
  { keys: ['Esc'], does: 'Menu and all controls' },
];

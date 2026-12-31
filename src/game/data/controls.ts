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
const RECOVER = 'Back to your last safe spot (only at Heat 0)';

export const CONTROL_GROUPS: { id: ControlGroupId; name: string; rows: ControlRow[] }[] = [
  {
    id: 'foot',
    name: 'On foot',
    rows: [
      { keys: ['W', 'A', 'S', 'D'], does: 'Walk (or the arrow keys)', codes: MOVE },
      { keys: ['Mouse'], does: 'Look around' },
      { keys: ['Shift'], does: 'Sprint', codes: ['ShiftLeft', 'ShiftRight'] },
      { keys: ['Space'], does: 'Jump', codes: ['Space'] },
      { keys: ['E'], does: 'Use, pick up, open, get in, rear trunk / cargo transfer', codes: ['KeyE'] },
      { keys: ['Hold E'], does: 'Rob someone you hold at gunpoint' },
      { keys: ['G'], does: 'Drop what you hold', codes: ['KeyG'] },
      { keys: ['F'], does: 'Give what you hold. Empty hand: give a friend cash', codes: ['KeyF'] },
      { keys: ['Tab'], does: 'Open your inventory', codes: ['Tab'] },
      { keys: ['1', '2', '3'], does: 'Switch hand slot', codes: ['Digit1', 'Digit2', 'Digit3'] },
      { keys: ['Hold X'], does: 'Put your mask on', codes: ['KeyX'] },
      { keys: ['Hold X'], does: 'Take your mask off, inside your hideout' },
      { keys: ['Left click'], does: 'Fire (mask on)' },
      { keys: ['Right click'], does: 'Hold to aim' },
      { keys: ['R'], does: 'Reload', codes: ['KeyR'] },
      { keys: ['Q'], does: 'Tap for suppressor, hold for Quick Bar', codes: ['KeyQ'] },
      { keys: ['Q'], does: 'With a fish on the line: show or hide the tension meter' },
      { keys: ['B'], does: 'Start placing items in your hideout', codes: ['KeyB'] },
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
      { keys: ['E'], does: 'Get out, or use the shop you stopped at' },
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
      { keys: ['↑', '↓'], does: 'Nose up or down (or move the mouse)' },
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
      { keys: ['B'], does: 'Start or stop placing, in your hideout' },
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
      { keys: ['Enter'], does: 'Crew chat: type a line to your friends in town' },
      { keys: ['Y'], does: 'Ping where you look, then 1 Here, 2 Danger or 3 Need a ride', codes: ['KeyY'] },
      { keys: ['H'], does: 'Quick controls card', codes: ['KeyH'] },
      { keys: ['Esc'], does: 'Close what is open, or this menu', codes: ['Escape'] },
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

/** The [H] card: every key above on one page, so a few rows hold more than one */
export const QUICK_CARD: ControlRow[] = [
  { keys: ['W', 'A', 'S', 'D'], does: 'Walk, drive and steer' },
  { keys: ['Mouse'], does: 'Look around. Click the game once first, Esc lets the mouse go' },
  { keys: ['Shift', 'Space'], does: 'On foot: Sprint / Jump. In a car: Space is the handbrake' },
  { keys: ['E'], does: 'Use, pick up, open, get in and out, start a heist. In a screen: its main button. Hold it to rob someone at gunpoint' },
  { keys: ['I'], does: 'Behind a vehicle: open its trunk' },
  { keys: ['Tab'], does: 'Inventory. Drag items, R rotates, Ctrl-click transfers' },
  { keys: ['1', '2', '3'], does: 'Switch hand slot or hold Q on foot for the Quick Bar' },
  { keys: ['G', 'F'], does: 'Drop what you hold / Give it to someone close. Empty hand: F gives a friend cash' },
  { keys: ['X'], does: 'Hold to put your mask on, for guns and heists. It comes off inside your hideout' },
  { keys: ['Left', 'Right click'], does: 'Mask on: Fire / Hold to aim' },
  { keys: ['R', 'Q'], does: 'With a gun: Reload / Fit or remove the suppressor. With a fish on the line, Q shows the tension meter' },
  { keys: ['R'], does: 'In a vehicle: back to your last safe spot (only at Heat 0)' },
  { keys: ['K', 'F'], does: 'In a car: lock or unlock the doors / Horn' },
  { keys: ['Alt'], does: 'In a vehicle: hold to look around' },
  { keys: [',', '.'], does: 'In a vehicle: change radio station. Volume: phone, Radio' },
  { keys: ['W', 'S', '↑', '↓'], does: 'Plane: engine power / Nose up and down. A, D turn, G drops a crate, Space brakes' },
  { keys: ['W', 'S', 'Space'], does: 'Boat: throttle and reverse / Tighter turn. E steps off at a dock, F sounds the horn' },
  { keys: ['B'], does: 'In your hideout: place items. [ and ] pick, R turns, G snaps, E puts it down' },
  { keys: ['P', 'M', 'C'], does: 'Phone / City map / Camera' },
  { keys: ['Enter', 'Y'], does: 'Crew chat / Ping where you look: 1 Here, 2 Danger, 3 Need a ride' },
  { keys: ['F11', 'Esc'], does: 'Full screen / Menu, with every key by vehicle' },
];

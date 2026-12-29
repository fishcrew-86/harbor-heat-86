import fs from 'node:fs';
import path from 'node:path';
import type { CrewRoom } from './crewRoom';
import type { SaveStore } from './diskStore';
import { MAX_CREW_PLAYERS, type CrewRoomSave } from './types';

/**
 * Who has which garage, and freeing one (#716). A browser keeps its garage for good, so a town fills up with devices that
 * never come back. Only somebody at the server's computer can do this: the command leaves a note in the data folder, and
 * the running server, which has the town in memory, does the work.
 */
interface Request {
  bay: number;
  /** Whose garage it was when asked, so nobody who has just moved in loses it */
  playerId: string;
}

const noteIn = (data: string) => path.join(data, 'free-garage.json');

function ago(ms: number): string {
  const days = Math.floor(ms / 86_400_000);
  if (days >= 1) return days === 1 ? 'yesterday' : `${days} days ago`;
  const hours = Math.floor(ms / 3_600_000);
  return hours < 1 ? 'in the last hour' : hours === 1 ? '1 hour ago' : `${hours} hours ago`;
}

export function listGarages(save: CrewRoomSave | null, now: number): string[] {
  return Array.from({ length: MAX_CREW_PLAYERS }, (_, i) => {
    const owner = save?.bayOwners[i + 1];
    if (!save || !owner) return `  ${i + 1}  free`;
    const player = save.players[owner];
    const home = Object.values(save.hideoutReservations).includes(owner) ? ', owns a home' : '';
    // names come from players: nothing in them may steer the terminal
    const name = (player?.name ?? 'unknown').replace(/\p{C}/gu, '');
    return `  ${i + 1}  ${name}, last came or left ${player ? ago(now - player.lastSeenMs) : 'long ago'}${home}`;
  });
}

/** `garages` lists them, `garages free 3` frees one. Returns what to print. */
export async function garagesCommand(args: string[], data: string, store: SaveStore, code: string, waitMs = 5000): Promise<string[]> {
  const save = store.load(code);
  if (!args.length) return ['Garages in this town:', ...listGarages(save, Date.now()), 'To free one: garages free <number>'];
  const bay = Number(args[1]);
  if (args[0] !== 'free' || args.length !== 2 || !Number.isInteger(bay) || bay < 1 || bay > MAX_CREW_PLAYERS) {
    return [`Use "garages" to list them, or "garages free <1 to ${MAX_CREW_PLAYERS}>".`];
  }
  const playerId = save?.bayOwners[bay];
  if (!save || !playerId) return [`Garage ${bay} is already free.`];
  const note = noteIn(data);
  fs.writeFileSync(`${note}.tmp`, JSON.stringify({ bay, playerId } satisfies Request));
  fs.renameSync(`${note}.tmp`, note);
  for (const until = Date.now() + waitMs; fs.existsSync(note);) {
    if (Date.now() > until) return [`The server isn't running. Garage ${bay} will be freed when it starts.`];
    await new Promise((done) => setTimeout(done, 100));
  }
  return store.load(code)?.bayOwners[bay] === playerId
    ? [`Garage ${bay} was not freed: its owner is playing right now.`]
    : [`Garage ${bay} is free. The next new player gets the lowest free number.`];
}

/** The server looks for a note now and then */
export function answerNote(data: string, room: CrewRoom): void {
  const note = noteIn(data);
  if (!fs.existsSync(note)) return;
  let asked: Partial<Request> | null = null;
  try {
    asked = JSON.parse(fs.readFileSync(note, 'utf8'));
  } catch {
    // not ours, or half a file: it goes away all the same
  }
  if (asked && typeof asked.bay === 'number' && typeof asked.playerId === 'string' && room.freeBay(asked.bay, asked.playerId)) {
    console.log(`Garage ${asked.bay} is free again.`);
  }
  // last, because the command reads the town once the note is gone
  fs.rmSync(note, { force: true });
}

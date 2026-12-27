// Teaching the AI tools on this computer to use Ooomni: a copy of SKILL.md in the folder each of them reads.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CMD, PROGRAM } from './workspace.mjs';

const at = (...p) => path.join(os.homedir(), ...p);

/** `signs` are folders that show the tool is in use here. */
export const PLACES = [
  { id: 'claude', name: 'Claude Code', skills: at('.claude', 'skills'), signs: [at('.claude')] },
  { id: 'agents', name: 'Codex、Antigravity', skills: at('.agents', 'skills'), signs: [at('.agents'), at('.codex'), at('.gemini')] },
  { id: 'workbuddy', name: 'WorkBuddy', skills: at('.workbuddy', 'skills'), signs: [at('.workbuddy')] },
];

const fileOf = (place) => path.join(place.skills, 'ooomni', 'SKILL.md');

function wanted() {
  const text = fs.readFileSync(path.join(PROGRAM, 'SKILL.md'), 'utf8');
  return CMD === 'ooomni' ? text : text.replaceAll('`ooomni', `\`${CMD}`);
}

/** missing | same | old | linked (the user made a link, it follows by itself) | other (someone else's skill with this name) */
function stateOf(place) {
  const file = fileOf(place);
  const real = (p) => fs.lstatSync(p, { throwIfNoEntry: false });
  if (real(path.dirname(file))?.isSymbolicLink() || real(file)?.isSymbolicLink()) return 'linked';
  if (!real(file)) return real(path.dirname(file)) ? 'other' : 'missing';
  if (fs.realpathSync(path.dirname(file)) === PROGRAM) return 'linked';
  const text = fs.readFileSync(file, 'utf8');
  if (text === wanted()) return 'same';
  return /^name: ooomni$/m.test(text) && text.includes('github.com/Amateur0x1/ooomni') ? 'old' : 'other';
}

export const listPlaces = () => PLACES.map((p) => ({ ...p, file: fileOf(p), used: p.signs.some((s) => fs.existsSync(s)), state: stateOf(p) }));

export function installTo(place) {
  fs.mkdirSync(path.dirname(place.file), { recursive: true });
  fs.writeFileSync(place.file, wanted());
}

/** After an update: only copies that are already there. */
export function refreshSkill() {
  if (!fs.existsSync(path.join(PROGRAM, 'SKILL.md'))) return [];
  const old = listPlaces().filter((p) => p.state === 'old');
  old.forEach(installTo);
  return old;
}

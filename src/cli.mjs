import { createRequire } from 'node:module';
import { findPage, renderPage, renderRoot, unknownMessage, wantsHelp } from './help.mjs';
import { CMD } from './workspace.mjs';

const pkg = createRequire(import.meta.url)('../package.json');

// What each command is for is written in help.mjs.
export const COMMANDS = {
  init: async () => (await import('./commands/init.mjs')).runInit,
  account: async () => (await import('./commands/account.mjs')).runAccount,
  studio: async () => (await import('./commands/studio.mjs')).runStudio,
  status: async () => (await import('./commands/status.mjs')).runStatus,
  show: async () => (await import('./commands/show.mjs')).runShow,
  refs: async () => (await import('./commands/refs.mjs')).runRefs,
  assets: async () => (await import('./commands/assets.mjs')).runAssets,
  skill: async () => (await import('./commands/skill.mjs')).runSkill,
  research: async () => (await import('./commands/research.mjs')).runResearch,
  data: async () => (await import('./commands/data.mjs')).runData,
  forecast: async () => (await import('./commands/forecast.mjs')).runForecast,
  finance: async () => (await import('./commands/finance.mjs')).runFinance,
  voice: async () => (await import('./commands/voice.mjs')).runVoice,
  config: async () => (await import('./commands/config.mjs')).runConfig,
  starter: async () => (await import('./commands/starter.mjs')).runStarter,
  update: async () => (await import('./commands/update.mjs')).runUpdate,
  doctor: async () => (await import('./commands/doctor.mjs')).runDoctor,
};

export async function run(argv) {
  const args = [...argv];
  const asksHelp = args[0] === 'help';
  if (asksHelp) args.shift();
  const [cmd, ...rest] = args;

  if (cmd === '-v' || cmd === '--version') return console.log(pkg.version);
  // Answered here, before any command runs: --help never changes anything.
  if (asksHelp || !cmd || wantsHelp(args)) {
    const { names, node, rest: extra } = findPage(args);
    const unknown = extra.find((a) => !a.startsWith('-'));
    if (!names.length && unknown) throw new Error(unknownMessage([], unknown));
    return console.log(names.length ? renderPage(names, node) : renderRoot(pkg.version));
  }
  if (!Object.hasOwn(COMMANDS, cmd)) throw new Error(unknownMessage([], cmd));
  await (await COMMANDS[cmd]())(rest);
}

export { CMD };

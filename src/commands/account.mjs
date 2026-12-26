import { parseArgs } from 'node:util';
import { createAccounts } from '../../studio/account.mjs';
import { HELP, printPage, unknownMessage } from '../help.mjs';
import { accountIds, CMD, mediaRoot } from '../workspace.mjs';

export async function runAccount(args) {
  const [sub, ...rest] = args;
  if (!sub) return printPage('account');
  if (!Object.hasOwn(HELP.account.subs, sub)) throw new Error(unknownMessage(['account'], sub));
  const { positionals } = parseArgs({ args: rest, options: {}, allowPositionals: true });
  const accounts = createAccounts({ mediaRoot: mediaRoot() });
  if (sub === 'list') {
    for (const id of accountIds()) console.log(`${id}\t${accounts.read(id).name || id}`);
    console.log(`(${accountIds().length})`);
    return;
  }
  if (positionals.length !== 2) throw new Error(`Usage: ${CMD} account add <id> "<名字>"`);
  accounts.create({ id: positionals[0], name: positionals[1] });
  console.log(`建好了：${positionals[1]}（media/${positionals[0]}/）\n下一步：${CMD} studio，在「连接器」里绑定各平台的号`);
}

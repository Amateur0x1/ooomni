import { parseArgs } from 'node:util';
import { aiVoice, engine, setAiVoice } from '../voice/engine.mjs';
import { CMD } from '../workspace.mjs';

// Each setting: what it is, how to read it, how to write it. Studio shows the same ones under 设置.
const SETTINGS = {
  'ai-voice': { label: 'AI 配音', get: () => aiVoice().on, set: setAiVoice },
};

export async function runConfig(args) {
  const { positionals: [key, value, ...more] } = parseArgs({ args, options: {}, allowPositionals: true });
  if (key === undefined) return Object.entries(SETTINGS).forEach(([k, s]) => console.log(`${k}\t${s.get() ? 'on' : 'off'}\t${s.label}`));
  if (!Object.hasOwn(SETTINGS, key)) throw new Error(`没有「${key}」这个设置。现有：${Object.keys(SETTINGS).join('、')}`);
  const s = SETTINGS[key];
  if (value === undefined) return console.log(s.get() ? 'on' : 'off');
  if (!['on', 'off'].includes(value) || more.length) throw new Error(`只能写 on 或 off，例如 ${CMD} config ${key} off`);
  s.set(value === 'on');
  console.log(`${s.label}：${value === 'on' ? '打开了' : '关掉了。Studio 里只留写稿和自己录音，做好的声音、音色和模型都还在'}`);
  if (key === 'ai-voice' && value === 'on' && !engine().python) console.log(`这台电脑还没装模型，先看要下载多少：${CMD} voice setup`);
}

// 对稿的纯文本写法：只改字，停顿、留言和说明不能丢
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { fromText, matches, toText, type TextRow } from '../studio/src/lib/scriptText'

const rows: TextRow[] = [
  { id: 1, type: 'remark', text: '说明' },
  { id: 2, type: 'section', text: '开头' },
  { id: 3, type: 'line', text: '第一句。', pause: 0.4, note: '' },
  { id: 4, type: 'line', text: '第二句，后半。', pause: 0.6, note: '短一点' },
  { id: 5, type: 'section', text: '结尾' },
  { id: 6, type: 'line', text: '再见。', pause: 1, note: '' },
]
const START = '## 开头\n第一句。\n第二句，后半。\n\n## 结尾\n再见。'
const edit = (text: string, from = rows) => {
  let id = 100
  return fromText(text, from, rows, () => id++)
}
const lines = (r: TextRow[]) => r.filter((x) => x.type === 'line').map((x) => [x.text, x.pause, x.note])

test('来回一趟什么都不变，空行不算改动', () => {
  assert.equal(toText(rows), START)
  assert.deepEqual(edit(START), rows)
  assert.ok(matches(`${START}\n\n`, rows))
  assert.ok(!matches(`${START}\n新的`, rows))
})

test('改字留着停顿和留言；加的句子是新的', () => {
  assert.deepEqual(lines(edit(START.replace('第二句', '第2句')))[1], ['第2句，后半。', 0.6, '短一点'])
  assert.deepEqual(lines(edit(START.replace('第一句。', '第一句。\n新句。'))), [['第一句。', 0.4, ''], ['新句。', null, ''], ['第二句，后半。', 0.6, '短一点'], ['再见。', 1, '']])
})

test('换行拆开，停顿和留言跟着后半句；并回来也不丢', () => {
  const split = edit(START.replace('第二句，', '第二句，\n'))
  assert.deepEqual(lines(split).slice(1, 3), [['第二句，', null, ''], ['后半。', 0.6, '短一点']])
  assert.deepEqual(lines(edit(START, split))[1], ['第二句，后半。', 0.6, '短一点'])
  assert.deepEqual(lines(edit(START.replace('后半。\n\n## 结尾\n', '后半。')))[1], ['第二句，后半。再见。', 1, '短一点'])
})

test('剪走再贴到别处，停顿还在；一下全删再贴回来也一样', () => {
  const cut = edit(START.replace('第一句。\n', ''))
  assert.deepEqual(lines(edit(`${START.replace('第一句。\n', '')}\n第一句。`, cut)).at(-1), ['第一句。', 0.4, ''])
  const empty = edit('')
  assert.deepEqual(empty.map((r) => r.type), ['remark'])
  assert.deepEqual(edit(START, empty), rows)
})

test('一个 # 也是段落名；带停顿的写法认得出来', () => {
  assert.deepEqual(edit('# 新段\n一句。|0.8', []).map((r) => [r.type, r.text, r.pause]), [['section', '新段', undefined], ['line', '一句。', 0.8]])
})

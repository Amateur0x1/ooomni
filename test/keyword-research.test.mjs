import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeResearch } from '../src/research/analyze.mjs';
import { renderHtmlReport } from '../src/research/render-html.mjs';
import { renderMarkdownReport } from '../src/research/render-md.mjs';

test('什么都没查到，报告也写得出来', () => {
  const report = analyzeResearch({ keyword: 'todo', country: 'us', apps: [], reviewBundles: [], seo: { totalUnique: 0, suggestions: [], groups: [] }, reddit: null });
  assert.equal(report.meta.keyword, 'todo');
  assert.match(renderMarkdownReport(report), /todo/);
  assert.match(renderHtmlReport(report), /todo/);
});

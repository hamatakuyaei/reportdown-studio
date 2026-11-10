import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readLocalFile, writeLocalFile } from '../src/local-file.js';

function mockFile(initial) {
  let contents = initial;
  let aborted = false;
  const handle = {
    name: '原稿.rd',
    async getFile() { return new File([contents], this.name); },
    async createWritable() {
      let pending;
      return {
        async write(text) { pending = text; },
        async close() { contents = pending; },
        async abort() { aborted = true; },
      };
    },
  };
  return { handle, contents: () => contents, aborted: () => aborted, externalWrite: (text) => { contents = text; } };
}

test('saves back to the selected file while preserving its UTF-8 BOM and line endings', async () => {
  const file = mockFile('\uFEFF# 見出し\r\n');
  const loaded = await readLocalFile(file.handle);
  assert.equal(loaded.source, '# 見出し\r\n');
  const saved = await writeLocalFile(file.handle, '# 見出し\n\n本文\n', loaded.binding.original);
  assert.equal(file.contents(), '\uFEFF# 見出し\r\n\r\n本文\r\n');
  assert.equal(saved.original, file.contents());
});

test('aborts writing when a local file was edited externally', async () => {
  const file = mockFile('旧原稿');
  const loaded = await readLocalFile(file.handle);
  file.externalWrite('外部から更新');
  await assert.rejects(writeLocalFile(file.handle, 'エディタから更新', loaded.binding.original), /外部で変更/);
  assert.equal(file.contents(), '外部から更新');
  assert.equal(file.aborted(), true);
});

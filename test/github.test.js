import assert from 'node:assert/strict';
import { test } from 'node:test';
import { connectGitHub } from '../src/github.js';

const token = 'github_pat_test_only';
const existingSha = '1'.repeat(40);
const updatedSha = '2'.repeat(40);
const commitSha = '3'.repeat(40);
const source = '# 実験\n\nF = ma\n';
const repository = 'owner/reports';
const path = 'reports/実験 レポート.rd';
const repoMetadata = { visibility: 'private', default_branch: 'main' };

function mockGitHub(t, ...responses) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url, ...options });
    assert.ok(responses.length, 'Unexpected GitHub request');
    const [data, status = 200] = responses.shift();
    return new Response(JSON.stringify(data), { status });
  });
  return calls;
}

test('opens a Unicode report and saves with the original blob SHA', async (t) => {
  const calls = mockGitHub(t, [repoMetadata], [{
    type: 'file', encoding: 'base64', sha: existingSha,
    content: Buffer.from(source).toString('base64'),
  }], [{ content: { sha: updatedSha }, commit: { sha: commitSha } }]);
  const client = await connectGitHub(repository, path, token);
  const opened = await client.open();
  assert.equal(opened.source, source);
  assert.equal(opened.binding.sha, existingSha);
  const saved = await client.save(opened.source, opened.binding);
  assert.equal(saved.binding.sha, updatedSha);
  assert.equal(saved.url, `https://github.com/${repository}/commit/${commitSha}`);
  assert.equal(calls[1].url, `https://api.github.com/repos/${repository}/contents/reports/${encodeURIComponent('実験 レポート.rd')}?ref=main`);
  assert.equal(calls[2].method, 'PUT');
  assert.equal(calls[2].headers.Authorization, `Bearer ${token}`);
  const body = JSON.parse(calls[2].body);
  assert.equal(body.sha, existingSha);
  assert.equal(body.branch, 'main');
  assert.equal(Buffer.from(body.content, 'base64').toString('utf8'), source);
});

test('creates a new report without SHA and refuses to overwrite an unopened file', async (t) => {
  const calls = mockGitHub(t, [repoMetadata], [null, 404], [{ content: { sha: updatedSha } }, 201], [{ sha: updatedSha }]);
  const client = await connectGitHub(repository, path, token);
  await client.save(source, null);
  assert.equal(calls[2].method, 'PUT');
  assert.equal(Object.hasOwn(JSON.parse(calls[2].body), 'sha'), false);
  await assert.rejects(client.save(source, null), /先に GitHub から開いて/);
  assert.equal(calls.length, 4);
});

test('rejects public repositories and unsafe paths before reading a manuscript', async (t) => {
  const calls = mockGitHub(t, [{ ...repoMetadata, visibility: 'public' }]);
  await assert.rejects(connectGitHub(repository, '../private.rd', token), /原稿パス/);
  await assert.rejects(connectGitHub(repository, path, token), /非公開/);
  assert.equal(calls.length, 1);
});

test('does not retry an update when GitHub reports a conflicting blob SHA', async (t) => {
  const calls = mockGitHub(t, [repoMetadata], [{}, 409]);
  const client = await connectGitHub(repository, path, token);
  await assert.rejects(client.save(source, { repository, path, branch: 'main', sha: existingSha }), /最新版/);
  assert.equal(JSON.parse(calls[1].body).sha, existingSha);
  assert.equal(calls.length, 2);
});

const test = require('node:test');
const assert = require('node:assert/strict');
const { githubRecoveryDestination } = require('../src/github-recovery-destination');

const event = { eventId: 'b6585539-8680-4249-97ef-79a86bc20755', window: 'weekly', observedAt: '2026-12-05T00:00:00.000Z' };
const repository = 'owner/events';
const repo = { visibility: 'private', full_name: repository, owner: { login: 'owner' }, id: 42, default_branch: 'main' };
const options = { signal: AbortSignal.timeout(5000) };

test('an unset destination stays off and public or redirected destinations receive no events', async () => {
  assert.equal(githubRecoveryDestination(''), null);
  for (const details of [{ ...repo, visibility: 'public' }, { ...repo, full_name: 'other/events' }]) {
    const send = githubRecoveryDestination(repository, async (method, route) => {
      assert.equal(method, 'GET');
      assert.equal(route, 'repos/' + repository);
      return details;
    });
    assert.equal(await send(event, options), false);
  }
});

test('resumes after ambiguous branch, commit and PR writes, including a closed PR', async () => {
  const writes = [];
  const pulls = [];
  const refs = [];
  let message = 'Base commit';
  const send = githubRecoveryDestination(repository, async (method, endpoint, fields, signal) => {
    assert.equal(signal, options.signal);
    const route = endpoint.slice(('repos/' + repository).length);
    if (method === 'GET') {
      if (!route) return repo;
      if (route === '/pulls') { assert.equal(fields.state, 'all'); return pulls; }
      if (route.startsWith('/git/matching-refs/')) return refs;
      if (route.startsWith('/git/ref/')) return { object: { sha: 'base' } };
      if (route.startsWith('/git/commits/')) return { message };
    }
    writes.push(method + ' ' + route);
    if (route === '/git/refs') refs.push({ ref: fields.ref, object: { sha: 'tip' } });
    else if (route.startsWith('/contents/')) {
      message = fields.message;
      assert.deepEqual(JSON.parse(Buffer.from(fields.content, 'base64')), event);
    } else if (route === '/pulls') {
      assert.deepEqual(JSON.parse(fields.body), event);
      pulls.push({ state: 'closed', body: fields.body, head: { ref: fields.head, repo } });
    } else assert.fail(route);
    throw new Error('response lost');
  });
  for (let attempt = 0; attempt < 3; attempt++) await assert.rejects(send(event, options), /response lost/);
  assert.equal(await send(event, options), true);
  assert.equal(writes.length, 3);
  assert.equal(pulls.length, 1);
});

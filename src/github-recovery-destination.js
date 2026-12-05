const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const run = promisify(execFile);

async function github(method, endpoint, fields, signal) {
  const args = ['api', '--hostname', 'github.com', '--method', method, endpoint];
  for (const [key, value] of Object.entries(fields || {})) args.push('-f', key + '=' + value);
  const { stdout } = await run('gh', args, { windowsHide: true, signal, maxBuffer: 4 * 1024 * 1024 });
  return JSON.parse(stdout);
}

function githubRecoveryDestination(repository, request = github) {
  if (!repository) return null;
  if (!/^[a-z0-9-]+\/[a-z0-9_.-]+$/i.test(repository) || repository.split('/')[1].startsWith('.')) {
    throw new Error('Invalid GitHub repository');
  }
  return async ({ eventId, window, observedAt }, { signal }) => {
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(eventId) ||
        !['fiveHour', 'weekly'].includes(window) || new Date(observedAt).toISOString() !== observedAt) return false;
    const root = 'repos/' + repository;
    const api = (method, route, fields) => request(method, root + route, fields, signal);
    const repo = await api('GET', '');
    if (repo.visibility !== 'private' || repo.full_name.toLowerCase() !== repository.toLowerCase()) return false;
    const branch = 'quota/' + eventId;
    const head = repo.owner.login + ':' + branch;
    const pulls = await api('GET', '/pulls', { head, state: 'all' });
    const matches = pr => {
      if (pr.head?.ref !== branch || pr.head.repo?.id !== repo.id) return false;
      const data = JSON.parse(pr.body || 'null');
      return data?.eventId === eventId && data.window === window && data.observedAt === observedAt;
    };
    if (pulls.length) return pulls.some(matches);

    const body = JSON.stringify({ eventId, window, observedAt }, null, 2);
    const refs = await api('GET', '/git/matching-refs/heads/' + branch);
    const ref = refs.find(item => item.ref === 'refs/heads/' + branch);
    let prepared = false;
    if (ref) {
      const commit = await api('GET', '/git/commits/' + ref.object.sha);
      prepared = commit.message === 'Quota Glance ' + eventId;
    } else {
      const base = await api('GET', '/git/ref/heads/' + encodeURIComponent(repo.default_branch));
      await api('POST', '/git/refs', { ref: 'refs/heads/' + branch, sha: base.object.sha });
    }
    if (!prepared) {
      await api('PUT', '/contents/events/' + eventId + '.json', {
        message: 'Quota Glance ' + eventId, branch, content: Buffer.from(body).toString('base64'),
      });
    }
    return matches(await api('POST', '/pulls', {
      title: 'Quota Glance ' + window, head: branch, base: repo.default_branch, body,
    }));
  };
}

module.exports = { githubRecoveryDestination };

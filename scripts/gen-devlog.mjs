import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const NO_FETCH = process.argv.includes('--no-fetch');
const MAX_TITLE_LEN = 72;
const RECORD_SEP = '\x1e';
const FIELD_SEP = '\x1f';

function git(args, { allowFail = false } = {}) {
  try {
    return execFileSync('git', args, {
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trimEnd();
  } catch (err) {
    if (allowFail) return null;
    const msg = err?.stderr?.toString().trim() || err?.message || String(err);
    throw new Error(`git ${args.join(' ')} failed: ${msg}`);
  }
}

function normalizeGitHubBaseUrl(remoteUrl) {
  if (!remoteUrl) return null;
  const cleaned = remoteUrl.trim().replace(/\.git$/, '');
  const sshMatch = cleaned.match(/^git@github\.com:([^/]+\/[^/]+)$/);
  if (sshMatch) return `https://github.com/${sshMatch[1]}`;
  const httpsMatch = cleaned.match(/^https:\/\/github\.com\/([^/]+\/[^/]+)$/);
  if (httpsMatch) return `https://github.com/${httpsMatch[1]}`;
  return null;
}

function formatCommitHash(shortHash, fullHash, githubBase) {
  if (githubBase) {
    return `[\`${shortHash}\`](${githubBase}/commit/${fullHash})`;
  }
  return `\`${shortHash}\``;
}

function getRemoteBranches() {
  const raw = git([
    'for-each-ref',
    '--format=%(refname:short)\x1f%(objectname:short)\x1f%(committerdate:short)\x1f%(authorname)',
    'refs/remotes/origin',
  ]);
  if (!raw) return [];
  return raw
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const [ref, shortHash, date, author] = line.split(FIELD_SEP);
      return { ref, name: ref.replace(/^origin\//, ''), shortHash, date, author };
    })
    .filter((b) => b.ref !== 'origin/HEAD' && b.ref !== 'origin');
}

function parseCommits(rangeArgs) {
  const format = `%H${FIELD_SEP}%h${FIELD_SEP}%ad${FIELD_SEP}%ct${FIELD_SEP}%an${FIELD_SEP}%s${FIELD_SEP}%b${RECORD_SEP}`;
  const raw = git(['log', ...rangeArgs, '--no-merges', '--date=short', `--format=${format}`]);
  if (!raw) return [];
  return raw
    .split(RECORD_SEP)
    .map((rec) => rec.replace(/^\r?\n/, ''))
    .filter(Boolean)
    .map((rec) => {
      const parts = rec.split(FIELD_SEP);
      const [fullHash = '', shortHash = '', date = '', ts = '0', author = '', subject = '', body = ''] = parts;
      return {
        fullHash: fullHash.trim(),
        shortHash: shortHash.trim(),
        date: date.trim(),
        timestamp: Number(ts.trim()) || 0,
        author: author.trim(),
        subject: subject.trim(),
        body: body.trim(),
      };
    })
    .filter((c) => c.fullHash.length > 0);
}

function inspectCommit(fullHash) {
  const raw = git(['show', '--numstat', '--format=', fullHash], { allowFail: true }) || '';
  const lines = raw.split(/\r?\n/).filter(Boolean);

  let files = 0;
  let additions = 0;
  let deletions = 0;
  const areas = new Set();
  const sqlFiles = [];
  let hasDeps = false;
  let hasVercel = false;
  let hasPatchNotes = false;

  for (const line of lines) {
    const parts = line.split('\t');
    if (parts.length < 3) continue;
    const [addStr, delStr, filePath] = parts;
    files += 1;
    if (/^\d+$/.test(addStr)) additions += Number(addStr);
    if (/^\d+$/.test(delStr)) deletions += Number(delStr);

    const normalized = filePath.replace(/\\/g, '/');
    if (/^supabase\/(schema\.sql|migrations\/)/.test(normalized)) {
      sqlFiles.push(normalized);
    }
    if (normalized === 'package.json' || normalized === 'package-lock.json') {
      hasDeps = true;
    }
    if (normalized === 'vercel.json') {
      hasVercel = true;
    }
    if (normalized === 'src/data/changelog.ts') {
      hasPatchNotes = true;
    }

    const segs = normalized.split('/');
    if (segs.length === 1) {
      areas.add('root');
    } else if (segs[0] === 'src' && segs.length >= 2) {
      areas.add(segs[1]);
    } else {
      areas.add(segs[0]);
    }
  }

  let bumpedVersion = null;
  if (hasPatchNotes) {
    const diff = git(['show', fullHash, '--', 'src/data/changelog.ts'], { allowFail: true }) || '';
    const match = diff.match(/^\+export const CURRENT_VERSION = '([^']+)'/m);
    if (match) bumpedVersion = match[1];
  }

  const tags = [];
  if (sqlFiles.length > 0) tags.push('[SQL]');
  if (hasDeps) tags.push('[DEPS]');
  if (hasVercel) tags.push('[VERCEL]');
  if (hasPatchNotes) tags.push('[PATCH NOTES]');

  return {
    files,
    additions,
    deletions,
    areas: [...areas].sort(),
    sqlFiles,
    hasDeps,
    hasVercel,
    hasPatchNotes,
    bumpedVersion,
    tags,
  };
}

function extractBodyBullets(body) {
  if (!body) return [];
  return body
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => line.replace(/^[-*•]\s+/, '').trim())
    .filter(Boolean);
}

function truncateTitle(subject, maxLen = MAX_TITLE_LEN) {
  const clean = subject.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

function renderCommitSection(commit, info, githubBase, branches = null) {
  const metaParts = [
    commit.date,
    formatCommitHash(commit.shortHash, commit.fullHash, githubBase),
    `**${commit.author}**`,
  ];
  if (info.bumpedVersion) metaParts.push(`\`${info.bumpedVersion}\``);
  if (info.tags.length > 0) metaParts.push(info.tags.map((t) => `\`${t}\``).join(' '));

  const lines = [
    `### ${truncateTitle(commit.subject)}`,
    metaParts.join(' · '),
    '',
  ];
  if (branches && branches.length > 0) {
    lines.push(`- **Branches:** ${branches.map((b) => `\`${b}\``).join(', ')}`);
  }

  const bullets = extractBodyBullets(commit.body);
  if (bullets.length > 0) {
    lines.push('- **Summary:**');
    for (const b of bullets) {
      lines.push(`  - ${b}`);
    }
  }

  if (info.sqlFiles.length > 0) {
    lines.push(`- **Supabase SQL touched:** ${info.sqlFiles.map((f) => `\`${f}\``).join(', ')}`);
  }

  const areaText = info.areas.length > 0 ? ` · ${info.areas.map((a) => `\`${a}\``).join(', ')}` : '';
  lines.push(`- **Scope:** ${info.files} file${info.files === 1 ? '' : 's'} (\`+${info.additions} / -${info.deletions}\`)${areaText}`);
  lines.push('');
  return lines.join('\n');
}

function main() {
  if (!NO_FETCH) {
    try {
      git(['fetch', 'origin', '--prune']);
    } catch (err) {
      console.warn(`Warning: ${err.message}\nContinuing with existing remote-tracking refs.`);
    }
  }

  const githubBase = normalizeGitHubBaseUrl(git(['remote', 'get-url', 'origin'], { allowFail: true }));
  const branches = getRemoteBranches();
  const hasOriginMain = branches.some((b) => b.ref === 'origin/main');

  if (!hasOriginMain) {
    throw new Error('origin/main ref not found. Fetch origin first.');
  }

  // Ahead counts + pending commits deduplicated across non-main branches
  const aheadByBranch = new Map();
  const pendingMap = new Map();

  for (const b of branches) {
    if (b.ref === 'origin/main') {
      aheadByBranch.set(b.ref, 0);
      continue;
    }
    const commits = parseCommits([`origin/main..${b.ref}`]);
    aheadByBranch.set(b.ref, commits.length);
    for (const c of commits) {
      if (!pendingMap.has(c.fullHash)) {
        pendingMap.set(c.fullHash, { commit: c, branches: new Set([b.name]) });
      } else {
        pendingMap.get(c.fullHash).branches.add(b.name);
      }
    }
  }

  const pendingEntries = [...pendingMap.values()].sort(
    (a, b) => b.commit.timestamp - a.commit.timestamp
  );
  const mergedCommits = parseCommits(['origin/main']);

  const generatedAt = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  const out = [];

  out.push('# Dev Log — 2.5D Virtual Office');
  out.push('');
  out.push(`> Auto-generated on **${generatedAt}** · Run \`make devlog\` or \`npm run devlog\` to refresh.`);
  out.push('> Local-only file (gitignored) — zero merge conflicts. Commits automatically move from **Pending** to **Merged on `main`** after merge.');
  out.push('');

  // Remote branches table
  out.push('## Remote Branches');
  out.push('');
  out.push('| Branch | Commit | Date | Latest Author | Ahead of `main` |');
  out.push('| --- | --- | --- | --- | --- |');
  for (const b of branches) {
    const ahead = b.ref === 'origin/main' ? '—' : String(aheadByBranch.get(b.ref) ?? 0);
    out.push(`| \`${b.name}\` | \`${b.shortHash}\` | ${b.date} | ${b.author} | ${ahead} |`);
  }
  out.push('');

  // Pending section + alert counters
  let pendingSql = 0;
  let pendingDeps = 0;
  let pendingVercel = 0;

  out.push('## Pending (Not on `main` yet)');
  out.push('');
  if (pendingEntries.length === 0) {
    out.push('- None — all remote branches are merged or up to date with `main`.');
    out.push('');
  } else {
    for (const entry of pendingEntries) {
      const info = inspectCommit(entry.commit.fullHash);
      if (info.sqlFiles.length > 0) pendingSql += 1;
      if (info.hasDeps) pendingDeps += 1;
      if (info.hasVercel) pendingVercel += 1;
      out.push(renderCommitSection(entry.commit, info, githubBase, [...entry.branches].sort()));
    }
  }

  // Merged section
  out.push(`## Merged on \`main\` (${mergedCommits.length} commits)`);
  out.push('');
  for (const c of mergedCommits) {
    const info = inspectCommit(c.fullHash);
    out.push(renderCommitSection(c, info, githubBase));
  }

  const outPath = resolve(process.cwd(), 'DEVLOG.md');
  writeFileSync(outPath, out.join('\n').trimEnd() + '\n', 'utf8');

  const alerts = [];
  if (pendingSql > 0) alerts.push(`${pendingSql} SQL`);
  if (pendingDeps > 0) alerts.push(`${pendingDeps} DEPS`);
  if (pendingVercel > 0) alerts.push(`${pendingVercel} VERCEL`);
  const alertText = alerts.length > 0 ? ` | Alerts: ${alerts.join(', ')}` : '';
  console.log(`Generated DEVLOG.md — ${pendingEntries.length} pending commit(s), ${mergedCommits.length} merged shown${alertText}`);
}

main();

// Rewrites the pinned "Dashboard" issue. Dependency-free, Node 20+.
// Env: GITHUB_TOKEN (required), GITHUB_REPOSITORY (default DhanushAnegondi/blogsite),
//      AUDIT_DAYS (default 30: closed stories older than this are not audited for evidence).
// Flags: --dry-run  print the body and the audited set, write nothing.
//        --self-check  run the evidence-audit logic on fixtures, no network.
const REPO = process.env.GITHUB_REPOSITORY || 'DhanushAnegondi/blogsite';
const TOKEN = process.env.GITHUB_TOKEN;
const DRY = process.argv.includes('--dry-run');
const SELF_CHECK = process.argv.includes('--self-check');
const AUDIT_DAYS = Number(process.env.AUDIT_DAYS || 30);
if (!TOKEN && !SELF_CHECK) { console.error('GITHUB_TOKEN missing'); process.exit(1); }
const API = 'https://api.github.com';
const TITLE = 'Dashboard';

async function gh(path, { method = 'GET', body, okStatus = [] } = {}) {
  const res = await fetch(path.startsWith('http') ? path : `${API}/repos/${REPO}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'blogsite-dashboard',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (okStatus.includes(res.status)) return null;
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

async function paged(path, max = 20) {
  const sep = path.includes('?') ? '&' : '?';
  const out = [];
  for (let p = 1; p <= max; p++) {
    const page = await gh(`${path}${sep}per_page=100&page=${p}`);
    out.push(...page);
    if (page.length < 100) break;
  }
  return out;
}

const labels = (i) => i.labels.map((l) => (typeof l === 'string' ? l : l.name));
const has = (i, l) => labels(i).includes(l);
const link = (i) => `[#${i.number}](${i.html_url}) ${esc(i.title)}`;
const esc = (s) => s.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
const details = (summary, body) => `<details><summary>${summary}</summary>\n\n${body}\n\n</details>`;
const bar = (done, total) => {
  const n = 6, f = total ? Math.round((done / total) * n) : 0;
  return `${'▓'.repeat(f)}${'░'.repeat(n - f)} ${done}/${total}`;
};
// Absolute UTC stamp: identical data gives an identical body, so the unchanged check can skip the write (#113).
const stamp = (iso) => new Date(iso).toISOString().slice(0, 16).replace('T', ' ');
const list = (items, empty = '_none_') => (items.length ? items.map((i) => `- ${link(i)}`).join('\n') : empty);

// Evidence audit (#118, D-6): a story in review, or closed recently, needs a comment image under evidence/<n>/.
const hasEvidence = (n, comments) => {
  const re = new RegExp(String.raw`raw\.githubusercontent\.com/${REPO}/evidence/${n}/[^\s)"'<>]+\.(?:png|jpe?g|gif|webp)`, 'i');
  return comments.some((c) => re.test(c.body || ''));
};
const auditable = (i, now = Date.now()) =>
  has(i, 'story') &&
  (i.state === 'open' ? has(i, 'review') : !i.closed_at || now - new Date(i.closed_at) <= AUDIT_DAYS * 864e5);
// fetchComments is injected so the logic can be checked without the network.
async function audit(issues, fetchComments) {
  const set = issues.filter((i) => auditable(i));
  const rows = [];
  for (const i of set) {
    // 0 comments cannot hold evidence: skip the API call.
    const ok = i.comments > 0 && hasEvidence(i.number, await fetchComments(i));
    rows.push({ issue: i, ok });
  }
  return rows;
}
const missingEvidenceLine = (n) => `${n} ${n === 1 ? 'story has' : 'stories have'} no evidence screenshot in ${n === 1 ? 'its' : 'their'} comments.`;

function selfCheck() {
  const mk = (number, state, ls, extra = {}) => ({ number, state, title: `t${number}`, comments: 1, labels: ls.map((name) => ({ name })), ...extra });
  const img = (n, ext = 'png') => ({ body: `![x](https://raw.githubusercontent.com/${REPO}/evidence/${n}/20261206-0000-a.${ext})` });
  const fixtures = [
    [mk(1, 'open', ['story', 'review']), [], false, 'review story, no comments, flagged'],
    [mk(2, 'open', ['story', 'review']), [img(2)], true, 'review story with evidence image, clear'],
    [mk(3, 'closed', ['story'], { closed_at: new Date().toISOString() }), [{ body: 'plain text' }], false, 'closed story, no image, flagged'],
    [mk(4, 'open', ['story', 'review']), [img(5)], false, 'image for another issue number does not count'],
    [mk(6, 'open', ['story', 'review']), [{ body: `https://raw.githubusercontent.com/${REPO}/evidence/6/x.txt` }], false, 'non-image file does not count'],
    [mk(7, 'open', ['bug', 'review']), [], null, 'bug ignored'],
    [mk(8, 'open', ['epic']), [], null, 'epic ignored'],
    [mk(9, 'open', ['story', 'in-progress']), [], null, 'in-progress story not audited yet'],
    [mk(10, 'closed', ['story'], { closed_at: '2020-01-01T00:00:00Z' }), [], null, 'old closed story outside the window'],
  ];
  let bad = 0;
  return (async () => {
    for (const [issue, comments, want, name] of fixtures) {
      const [row] = await audit([issue], async () => comments);
      const got = row ? row.ok : null;
      const pass = got === want;
      if (!pass) bad++;
      console.log(`${pass ? 'PASS' : 'FAIL'} ${name} (expected ${want}, got ${got})`);
    }
    for (const [n, want] of [[1, '1 story has no evidence screenshot in its comments.'], [4, '4 stories have no evidence screenshot in their comments.']]) {
      const got = missingEvidenceLine(n);
      if (got !== want) bad++;
      console.log(`${got === want ? 'PASS' : 'FAIL'} wording for ${n}: ${got}`);
    }
    process.exit(bad ? 1 : 0);
  })();
}

async function ensureLabel() {
  await gh('/labels', { method: 'POST', body: { name: 'dashboard', color: '0e8a16', description: 'Live dashboard issue' }, okStatus: [422] });
}

async function build() {
  const [all, prs, branches] = await Promise.all([
    paged('/issues?state=all&sort=created&direction=asc'),
    paged('/pulls?state=all&sort=updated&direction=desc', 1),
    paged('/branches', 5),
  ]);
  const issues = all.filter((i) => !i.pull_request && i.title !== TITLE);
  const stories = issues.filter((i) => has(i, 'story'));
  const open = (i) => i.state === 'open';
  const inProg = stories.filter((i) => open(i) && has(i, 'in-progress'));
  const inRev = stories.filter((i) => open(i) && has(i, 'review'));
  const backlog = stories.filter((i) => open(i) && !has(i, 'in-progress') && !has(i, 'review'));
  const done = stories.filter((i) => !open(i));
  const bugs = issues.filter((i) => open(i) && has(i, 'bug'));
  const epics = issues.filter((i) => has(i, 'epic'));

  const audited = await audit(stories, (i) => paged(`/issues/${i.number}/comments`, 5));
  if (DRY) {
    console.log(`audited set (${audited.length}), window ${AUDIT_DAYS}d:`);
    for (const { issue: i, ok } of audited) console.log(`  #${i.number} ${i.state}${has(i, 'review') ? '/review' : ''} comments=${i.comments} evidence=${ok ? 'yes' : 'NO'}  ${i.title}`);
    console.log('---');
  }
  const missing = audited.filter((r) => !r.ok).map((r) => r.issue);

  const parts = [];
  parts.push(
    `**Updated** ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC\n\n` +
      `| Stories | |\n|---|--:|\n| Open | ${backlog.length + inProg.length + inRev.length} |\n| In progress | ${inProg.length} |\n| In review | ${inRev.length} |\n| Closed | ${done.length} |\n| Open bugs | ${bugs.length} |`,
  );

  parts.push(
    '## Missing evidence\n' +
      (missing.length
        ? `> [!WARNING]\n> ${missingEvidenceLine(missing.length)}\n\n` +
          missing.map((i) => `- ${link(i)} · ${i.state === 'open' ? 'review' : 'closed'}`).join('\n')
        : '_none: every story in review or recently closed has a shot_'),
  );

  parts.push(
    '## Epics\n' +
      (epics.length
        ? epics
            .map((e) => {
              const s = e.sub_issues_summary || { total: 0, completed: 0 };
              return `- ${bar(s.completed, s.total)} · ${link(e)}${open(e) ? '' : ' (closed)'}`;
            })
            .join('\n')
        : '_none_'),
  );

  parts.push(
    '## Stories\n' +
      `**In progress (${inProg.length})**\n${list(inProg)}\n\n**In review (${inRev.length})**\n${list(inRev)}\n\n` +
      details(`Backlog (${backlog.length})`, list(backlog)) + '\n\n' +
      details(`Done (${done.length})`, list(done)),
  );

  parts.push(
    '## Open bugs\n' +
      ['P0', 'P1', 'P2', 'P3']
        .map((p) => {
          const b = bugs.filter((i) => has(i, p));
          return `**${p} (${b.length})**\n${list(b)}`;
        })
        .join('\n\n') +
      (() => {
        const u = bugs.filter((i) => !['P0', 'P1', 'P2', 'P3'].some((p) => has(i, p)));
        return u.length ? `\n\n**Unrated (${u.length})**\n${list(u)}` : '';
      })(),
  );

  const openPrs = prs.filter((p) => p.state === 'open');
  const merged = prs.filter((p) => p.merged_at).sort((a, b) => b.merged_at.localeCompare(a.merged_at)).slice(0, 10);
  const pr = (p) => `- [#${p.number}](${p.html_url}) ${esc(p.title)}`;
  parts.push(
    '## Pull requests\n' +
      `**Open (${openPrs.length})**\n${openPrs.length ? openPrs.map(pr).join('\n') : '_none_'}\n\n` +
      details(`Recently merged (${merged.length})`, merged.length ? merged.map((p) => `${pr(p)} · ${stamp(p.merged_at)}`).join('\n') : '_none_'),
  );

  const wanted = branches.map((b) => b.name).filter((n) => n === 'main' || n.startsWith('feat/') || n.startsWith('story/'));
  const blocks = [];
  for (const name of wanted) {
    const commits = await gh(`/commits?sha=${encodeURIComponent(name)}&per_page=3`);
    const lines = commits.map(
      (c) => `- \`${c.sha.slice(0, 7)}\` ${esc(c.commit.message.split('\n')[0])} · ${stamp(c.commit.author.date)}`,
    );
    blocks.push(details(`<code>${name}</code>`, lines.join('\n')));
  }
  parts.push('## Recent commits\n' + (blocks.join('\n\n') || '_none_'));

  parts.push(await evidence());
  return parts.join('\n\n') + '\n';
}

async function evidence() {
  const head = '## Evidence\n';
  const tree = await gh('/git/trees/evidence?recursive=1', { okStatus: [404, 409] });
  if (!tree) return head + '_no evidence branch yet_';
  const latest = new Map();
  for (const t of tree.tree) {
    const m = /^(\d+)\/([^/]+\.(?:png|jpe?g|gif|webp))$/i.exec(t.path);
    if (!m) continue;
    const cur = latest.get(m[1]);
    if (!cur || m[2] > cur.split('/')[1]) latest.set(m[1], t.path);
  }
  if (!latest.size) return head + '_no screenshots yet_';
  const items = [...latest.entries()]
    .sort((a, b) => Number(b[0]) - Number(a[0]))
    .map(([n, p]) => {
      const url = `https://raw.githubusercontent.com/${REPO}/evidence/${p.split('/').map(encodeURIComponent).join('/')}`;
      return `**[#${n}](https://github.com/${REPO}/issues/${n})** \`${p.split('/')[1]}\`\n\n<img width="320" src="${url}" alt="evidence for #${n}">`;
    });
  const body = items.join('\n\n');
  return head + (items.length > 6 ? details(`Screenshots (${items.length})`, body) : body);
}

async function pin(issue) {
  try {
    const r = await gh(`${API}/graphql`, {
      method: 'POST',
      body: { query: 'mutation($id:ID!){pinIssue(input:{issueId:$id}){issue{number}}}', variables: { id: issue.node_id } },
    });
    if (r.errors) throw new Error(JSON.stringify(r.errors));
    console.log(`pinned #${issue.number}`);
  } catch (e) {
    console.warn(`pin failed (token may lack permission): ${e.message}`);
  }
}

async function main() {
  if (SELF_CHECK) return selfCheck();
  const body = await build();
  if (DRY) { console.log(body); console.log('(dry run: nothing written)'); return; }
  const found = (await paged('/issues?state=open&labels=dashboard', 2)).find((i) => !i.pull_request && i.title === TITLE);
  if (!found) {
    await ensureLabel();
    const n = await gh('/issues', { method: 'POST', body: { title: TITLE, body, labels: ['dashboard'] } });
    console.log(`created #${n.number} ${n.html_url}`);
    await pin(n);
    return;
  }
  if ((found.body || '').replace(/\r\n/g, '\n').replace(/^\*\*Updated\*\*[^\n]*\n/, '') ===
      body.replace(/^\*\*Updated\*\*[^\n]*\n/, '')) {
    console.log(`unchanged #${found.number} (skip)`);
    return;
  }
  await gh(`/issues/${found.number}`, { method: 'PATCH', body: { body } });
  console.log(`updated #${found.number} ${found.html_url}`);
}

main().catch((e) => { console.error(e.message); process.exit(1); });

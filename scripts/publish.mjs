/** Explicit, non-destructive publishing helper. Never executed automatically. */
import { cpSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
const root = fileURLToPath(new URL('..', import.meta.url));
const usage = `Usage: npm run publish:github -- --repo https://github.com/OWNER/REPO.git [--branch feat/unsigned-verdict-mvp] [--directory unsigned-verdict] [--dry-run]

Requires your existing Git authentication and configured user.name/user.email.
Clones the specified repository; creates a NEW branch; copies the game into an
absent directory; commits; pushes only that branch. Does not force-push, overwrite
existing files, create a remote repository, or merge into the default branch.
--directory . is allowed only when no source file would overwrite an existing path.
--dry-run builds a local commit but does not push. Never paste access tokens here.`;
const args = process.argv.slice(2);
if (!args.length || args.includes('--help')) { console.log(usage); process.exit(0); }
const options = { branch: 'feat/unsigned-verdict-mvp', directory: 'unsigned-verdict', dryRun: false };
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--dry-run') options.dryRun = true;
  else if (['--repo', '--branch', '--directory'].includes(args[i]) && args[i + 1]) options[args[i].slice(2)] = args[++i];
  else { console.error(usage); process.exit(1); }
}
if (!/^(https:\/\/github\.com\/|git@github\.com:)[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\.git)?$/.test(options.repo ?? '')) throw new Error('Provide an explicit github.com OWNER/REPO URL without credentials.');
if (!/^[A-Za-z0-9][A-Za-z0-9_./-]*$/.test(options.branch) || ['main', 'master', 'HEAD'].includes(options.branch)) throw new Error('Use a new feature branch, not a default branch.');
if (options.directory !== '.' && !/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(options.directory)) throw new Error('Directory must be a single safe name, or .');
function git(cwd, ...argv) {
  const r = spawnSync('git', argv, { cwd, encoding: 'utf8', stdio: ['inherit', 'pipe', 'pipe'] });
  if (r.error || r.status !== 0) throw new Error(`git ${argv[0]} failed. Check local Git authentication/configuration.\n${r.stderr || r.error}`);
  return r.stdout.trim();
}
git(root, 'check-ref-format', '--branch', options.branch);
// Explicitly check the operator's global identity, not this delivered repository's assistant identity.
const operatorName = git(root, 'config', '--global', '--get', 'user.name');
const operatorEmail = git(root, 'config', '--global', '--get', 'user.email');
if (!operatorName || !operatorEmail) throw new Error('Configure your own global Git author identity before publishing.');
const temp = mkdtempSync(join(tmpdir(), 'unsigned-verdict-publish-'));
try {
  const clone = join(temp, 'repo');
  // Use Git transport even when an operator rewrites the URL to a local fixture.
  // Filesystem clone shortcuts can race with source object maintenance.
  git(temp, 'clone', '--no-local', '--', options.repo, clone);
  const remoteDefault = spawnSync('git', ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'], { cwd: clone, encoding: 'utf8' });
  if (remoteDefault.status === 0 && remoteDefault.stdout.trim() === `origin/${options.branch}`) throw new Error('The requested branch is the remote default branch; refusing.');
  if (git(clone, 'ls-remote', '--heads', 'origin', `refs/heads/${options.branch}`)) throw new Error('That branch already exists. Choose a new branch name; no existing branch will be overwritten.');
  const dest = options.directory === '.' ? clone : join(clone, options.directory);
  if (options.directory !== '.' && existsSync(dest)) throw new Error('The target directory already exists; refusing to overwrite it.');
  const items = ['public', 'shared', 'server', 'scripts', 'tests', 'docs', 'package.json', 'README.md', '.env.example', '.gitignore', 'Dockerfile', 'compose.yaml', '.dockerignore', '.github'];
  if (options.directory === '.') for (const item of items) if (existsSync(join(clone, item))) throw new Error(`Existing path ${item}; use an absent --directory instead.`);
  git(clone, 'switch', '-c', options.branch);
  git(clone, 'config', 'user.name', operatorName); git(clone, 'config', 'user.email', operatorEmail);
  const deny = new Set(['.git', 'node_modules', 'data', 'dist', '__pycache__']);
  for (const item of items) if (existsSync(resolve(root, item))) cpSync(resolve(root, item), join(dest, item), { recursive: true,
    filter: src => !relative(root, src).split(/[\\/]/).some(part => deny.has(part)) && !src.endsWith('.pyc') });
  // GitHub only runs workflows from the repository root. In a subfolder import the
  // bundled workflow remains a reference until its working-directory is adapted.
  git(clone, 'add', '--', options.directory);
  git(clone, 'commit', '-m', 'feat: implement Unsigned Verdict v3 narrative investigation MVP');
  const sha = git(clone, 'rev-parse', 'HEAD');
  if (options.dryRun) console.log(`DRY RUN: local commit ${sha}; nothing pushed. Temporary clone will be removed.`);
  else {
    git(clone, 'push', '--set-upstream', 'origin', `HEAD:refs/heads/${options.branch}`);
    console.log(`Pushed ${sha} to ${options.repo}, branch ${options.branch}. Default branch unchanged.`);
  }
} finally { rmSync(temp, { recursive: true, force: true }); }

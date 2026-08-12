import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const FORMATTABLE = /\.(ts|tsx|js|jsx|json|css|html|md)$/;

function readStdin() {
  try {
    return readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

function main() {
  const raw = readStdin();
  if (!raw) return;

  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    return;
  }

  const filePath =
    payload?.tool_response?.filePath ?? payload?.tool_input?.file_path;
  if (!filePath) return;

  const normalized = filePath.replace(/\\/g, '/');
  const projectDir = (process.env.CLAUDE_PROJECT_DIR ?? process.cwd()).replace(/\\/g, '/');
  const frontendDir = path.posix.join(projectDir, 'frontend');

  if (!normalized.startsWith(frontendDir + '/')) return;
  if (!FORMATTABLE.test(normalized)) return;
  if (!existsSync(filePath)) return;

  const prettierCli = path.join(
    frontendDir,
    'node_modules',
    'prettier',
    'bin',
    'prettier.cjs',
  );
  if (!existsSync(prettierCli)) return;

  try {
    execFileSync(process.execPath, [prettierCli, '--write', filePath], {
      stdio: 'inherit',
    });
  } catch (err) {
    process.stderr.write(`format-frontend hook: prettier failed: ${err.message}\n`);
  }
}

main();

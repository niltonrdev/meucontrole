import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { spawn } from 'node:child_process';

async function listarJs(dir, acc = []) {
  const nomes = await readdir(dir);
  for (const nome of nomes) {
    if (nome === 'node_modules' || nome === '.git') continue;
    const caminho = join(dir, nome);
    const info = await stat(caminho);
    if (info.isDirectory()) await listarJs(caminho, acc);
    else if (nome.endsWith('.js') || nome.endsWith('.mjs')) acc.push(caminho);
  }
  return acc;
}

const arquivos = await listarJs('.');
let falhou = false;
for (const arquivo of arquivos) {
  const codigo = await new Promise((resolve) => {
    const proc = spawn(process.execPath, ['--check', arquivo], { stdio: 'inherit' });
    proc.on('close', resolve);
  });
  if (codigo !== 0) falhou = true;
}
if (falhou) process.exit(1);
console.log(`sintaxe ok: ${arquivos.length} arquivos`);

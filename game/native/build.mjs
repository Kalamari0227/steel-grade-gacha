// node native/build.mjs [--zig]   (from game/)
// Default: Clang with the WebAssembly backend. --zig: pinned Zig C++ via uv.
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const cwd = fileURLToPath(new URL('.', import.meta.url));
const temp = mkdtempSync(join(tmpdir(), 'steel-cockpit-'));
const obj = join(temp, 'camera.o'), wasm = join(temp, 'drive.wasm');
const zig = process.argv.includes('--zig');
const compile = (bin, args) => execFileSync(bin, args, {cwd, stdio: 'inherit'});
try {
  const flags = ['-O3', '-std=c++17', '-ffreestanding', '-fno-exceptions', '-fno-rtti', '-nostdlib', '-c', 'camera.cpp', '-o', obj];
  if (zig) compile('uv', ['run', '--with', 'ziglang==0.14.1', 'python', '-m', 'ziglang', 'c++', '-target', 'wasm32-freestanding', ...flags]);
  else compile(process.env.CXX || 'clang++', ['--target=wasm32-unknown-unknown', ...flags]);
  compile('rustc', ['--edition=2021', '--target=wasm32-unknown-unknown', '--crate-type=cdylib', '-C', 'panic=abort', '-C', 'opt-level=3', '-C', 'strip=symbols', '-C', 'link-arg=' + obj, 'drive.rs', '-o', wasm]);
  const bytes = readFileSync(wasm);
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length) throw Error('Unexpected Wasm import');
  for (const dest of ['src', 'public']) writeFileSync(join(cwd, '..', dest, 'drive.wasm'), bytes);
  console.log('drive.wasm', bytes.length, 'bytes', WebAssembly.Module.exports(mod).map(x => x.name).join(', '));
} finally { rmSync(temp, {recursive: true, force: true}); }

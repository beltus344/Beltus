import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const assets = new Set([
  'vision_wasm_internal.js', 'vision_wasm_internal.wasm',
  'vision_wasm_nosimd_internal.js', 'vision_wasm_nosimd_internal.wasm',
]);

export const runtime = 'nodejs';

export async function GET(_request, { params }) {
  const { asset } = await params;
  if (!assets.has(asset)) return new Response(null, { status: 404 });
  const wasm = asset.endsWith('.wasm');
  const file = join(process.cwd(), 'node_modules/@mediapipe/tasks-vision/wasm', asset);
  const body = wasm ? await readFile(file) : (await readFile(file, 'utf8')).replace(
    'var err=console.error.bind(console);',
    'var err=(...args)=>{if(args.length===1&&String(args[0]).trim()==="INFO: Created TensorFlow Lite XNNPACK delegate for CPU.")console.info(...args);else console.error(...args);};',
  );
  return new Response(body, { headers: {
    'Content-Type': asset.endsWith('.wasm') ? 'application/wasm' : 'application/javascript; charset=utf-8',
    'Cache-Control': wasm ? 'public, max-age=86400' : 'public, no-cache',
  } });
}

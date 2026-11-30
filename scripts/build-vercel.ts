// Builds the Vercel deployment with the Build Output API: one bundled function
// serving /mcp. Vercel runs this as the build command (see vercel.json).
import { mkdir, rm, writeFile } from 'node:fs/promises';

const output = '.vercel/output';
const fn = `${output}/functions/mcp.func`;

await rm(output, { recursive: true, force: true });
await mkdir(fn, { recursive: true });

const result = await Bun.build({
	entrypoints: ['src/handler.ts'],
	target: 'node',
	format: 'esm',
	outdir: fn,
	naming: 'index.mjs',
});
if (!result.success) {
	for (const log of result.logs) console.error(log);
	process.exit(1);
}

await writeFile(
	`${fn}/.vc-config.json`,
	JSON.stringify({
		runtime: 'nodejs24.x',
		handler: 'index.mjs',
		launcherType: 'Nodejs',
		supportsResponseStreaming: true,
	})
);
await writeFile(`${output}/config.json`, JSON.stringify({ version: 3 }));

console.log(`Built ${fn}/index.mjs`);

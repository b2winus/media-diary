// npm test: 각 *.test.ts를 esbuild로 묶어 (obsidian → 메모리 스텁) Node에서 실행한다.
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const out = mkdtempSync(join(tmpdir(), "media-diary-test-"));
let failed = false;
try {
	for (const name of readdirSync(here).filter((f) => f.endsWith(".test.ts")).sort()) {
		const outfile = join(out, name.replace(/\.ts$/, ".cjs"));
		await build({
			entryPoints: [join(here, name)],
			bundle: true,
			platform: "node",
			format: "cjs",
			target: "node18",
			outfile,
			alias: { obsidian: join(here, "obsidian-stub.ts") },
			logLevel: "error",
		});
		try {
			execFileSync(process.execPath, [outfile], { stdio: "inherit" });
		} catch {
			failed = true;
		}
	}
} finally {
	rmSync(out, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);

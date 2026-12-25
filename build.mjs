// Copies src/ to build/. There is nothing to compile: the site is plain files.
// Browsers and Cloudflare keep scripts and styles for a day, but always ask again for a page. So every script and style
// address gets a version that changes with the content. Without it a new page would run with yesterday's scripts.
import { createHash } from "node:crypto";
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url)), [src, build] = [join(here, "src"), join(here, "build")];
for (const need of ["index.html", "face_landmarker.bin", "share.png"]) if (!existsSync(join(src, need))) throw new Error(`No ${need} in src/`);
rmSync(build, { recursive: true, force: true });
cpSync(src, build, { recursive: true });

const files = readdirSync(build).sort(), hash = createHash("sha256");
for (const name of files) hash.update(name).update(readFileSync(join(build, name)));
const version = hash.digest("hex").slice(0, 10);
for (const name of files.filter((f) => /\.(html|js)$/.test(f))) {
	const path = join(build, name), before = readFileSync(path, "utf8");
	const after = name.endsWith(".html") ? before.replace(/((?:href|src)=")(\/?[\w-]+\.(?:css|js|svg))"/g, `$1$2?v=${version}"`) : before.replace(/((?:from |import\()")(\.\/[\w-]+\.js)"/g, `$1$2?v=${version}"`);
	const left = name.endsWith(".html") ? /(?:href|src)="\/?[\w-]+\.(?:css|js|svg)"/ : /["'`]\.\/[\w-]+\.js["'`]/;
	if (left.test(after)) throw new Error(`${name} has a script or style address without a version: ${after.match(left)[0]}`);
	if (after !== before) writeFileSync(path, after);
}
console.log("Built", build, "version", version);

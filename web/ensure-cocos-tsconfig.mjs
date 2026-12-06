import { access, mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const file = join(dirname(fileURLToPath(import.meta.url)), "..", "temp", "tsconfig.cocos.json");

try {
  await access(file);
} catch {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, '{"compilerOptions":{}}\n');
}

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseLevelPack } from "../assets/scripts/core/level.ts";
import { countRotates, replaySolution, solve } from "../assets/scripts/core/solver.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const source = resolve(root, "assets/resources/levels/levels.json");
const reportPath = resolve(root, "reports/solvability.json");
const pack = parseLevelPack(JSON.parse(readFileSync(source, "utf8")));

const levels = pack.levels.map((level) => {
  const steps = solve(level);
  const rotatesUsed = steps ? countRotates(steps) : null;
  const replayed = steps ? replaySolution(level, steps) : false;
  const solvable = Boolean(steps) && rotatesUsed !== null && rotatesUsed <= level.maxRotates && replayed;
  return {
    id: level.id,
    width: level.width,
    height: level.height,
    sheep: level.sheep.length,
    obstacles: level.obstacles.length,
    maxRotates: level.maxRotates,
    solvable,
    rotatesUsed,
    replayed,
    steps,
  };
});

const failed = levels.filter((level) => !level.solvable).map((level) => level.id);
const report = {
  engineNote: "Search is leave order + remaining clockwise rotates + fixed obstacles. Peel text is not an input.",
  caps: { maxWidth: 9, maxHeight: 9, maxSheep: 30 },
  levelCount: levels.length,
  allSolvable: failed.length === 0,
  failed,
  levels,
};

mkdirSync(dirname(reportPath), { recursive: true });
writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);

if (failed.length > 0) {
  console.error(`Unsolvable official levels: ${failed.join(", ")}`);
  process.exit(1);
}

console.log(`All ${levels.length} official levels are solvable within maxRotates.`);
console.log(reportPath);

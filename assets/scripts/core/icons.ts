/**
 * Shared picture-button art. The web paints these as inline SVG.
 * The Cocos view traces the same paths, so the two shells stay in step.
 * Strokes stay round and chunky — no emoji glyphs.
 */
import { ICON } from "./copy";

export type KidTone = "sun" | "mint" | "sky" | "berry" | "lavender" | "locked";

export type IconPart =
  | {
      k: "shape";
      d: string;
      fill?: "ink" | "hi";
      stroke?: "ink" | "hi";
      w?: number;
    }
  | {
      k: "oval";
      cx: number;
      cy: number;
      rx: number;
      ry: number;
      fill?: "ink" | "hi";
      stroke?: "ink" | "hi";
      w?: number;
    };

const slash: IconPart[] = [
  { k: "shape", d: "M12 11 L36 37", stroke: "hi", w: 8 },
  { k: "shape", d: "M12 11 L36 37", stroke: "ink", w: 4.5 },
];

const music: IconPart[] = [
  { k: "shape", d: "M22 33 V14 L38 10.5 V23", stroke: "ink", w: 4.5 },
  { k: "oval", cx: 16.5, cy: 33, rx: 7, ry: 5, fill: "ink" },
  { k: "oval", cx: 33, cy: 23.5, rx: 6, ry: 4.4, fill: "ink" },
  { k: "shape", d: "M14 31 Q18 29.2 20.5 31.4", stroke: "hi", w: 2.2 },
];

const bell: IconPart[] = [
  { k: "shape", d: "M24 9.5 V14", stroke: "ink", w: 4.5 },
  { k: "shape", d: "M15 26 C15 19 18.2 15 24 15 C29.8 15 33 19 33 26 L36.2 33.2 H11.8 Z", fill: "ink", stroke: "ink", w: 3.5 },
  { k: "shape", d: "M19.5 35 Q24 41 28.5 35", stroke: "ink", w: 4 },
  { k: "shape", d: "M19 20.5 Q24 17.2 29 20.2", stroke: "hi", w: 2.4 },
];

const PARTS: Record<string, IconPart[]> = {
  [ICON.start]: [
    { k: "shape", d: "M17.5 13 L17.5 35 L36 24 Z", fill: "ink", stroke: "ink", w: 5 },
    { k: "shape", d: "M21.2 18.6 L21.2 29.4 L31 24 Z", fill: "hi" },
  ],
  [ICON.continue]: [
    { k: "shape", d: "M7 16 L7 32 L19.5 24 Z", fill: "ink", stroke: "ink", w: 4.5 },
    { k: "shape", d: "M23 16 L23 32 L35.5 24 Z", fill: "ink", stroke: "ink", w: 4.5 },
    { k: "shape", d: "M10.2 20.2 L10.2 27.8 L16.2 24 Z", fill: "hi" },
    { k: "shape", d: "M26.2 20.2 L26.2 27.8 L32.2 24 Z", fill: "hi" },
  ],
  [ICON.next]: [
    { k: "shape", d: "M10 24 H28", stroke: "ink", w: 5.5 },
    { k: "shape", d: "M20 13.5 L34.5 24 L20 34.5", stroke: "ink", w: 5.5 },
    { k: "shape", d: "M14 24 H22", stroke: "hi", w: 2.4 },
  ],
  [ICON.back]: [
    { k: "shape", d: "M38 24 H20", stroke: "ink", w: 5.5 },
    { k: "shape", d: "M28 13.5 L13.5 24 L28 34.5", stroke: "ink", w: 5.5 },
    { k: "shape", d: "M34 24 H24", stroke: "hi", w: 2.4 },
  ],
  [ICON.undo]: [
    { k: "shape", d: "M17 11.5 L9 19 L17 26.5", stroke: "ink", w: 5 },
    { k: "shape", d: "M13.5 19 H26 Q36 19 36 29 Q36 39 26 39 Q17 39 15 32", stroke: "ink", w: 5 },
  ],
  [ICON.reset]: [
    { k: "shape", d: "M33 15.5 C39 19.5 39 33 30 38 C20.5 43.2 9 36.5 10 26 C11 15.2 20 9 30 12", stroke: "ink", w: 5 },
    { k: "shape", d: "M23.5 6 L35 13 L23.5 17.5", stroke: "ink", w: 5 },
  ],
  [ICON.rotate]: [
    { k: "oval", cx: 24, cy: 25, rx: 3.3, ry: 3.3, fill: "ink" },
    { k: "shape", d: "M18 16 C18 10 32 9 36.5 16.5 C41 24 36 36.5 26 38.5 C16 40.5 10 32 12 24", stroke: "ink", w: 5 },
    { k: "shape", d: "M14 13 L8.5 23 L18.5 20.5", stroke: "ink", w: 5 },
  ],
  [ICON.replay]: [
    { k: "shape", d: "M18 13 C10 16.5 8 28 14.5 35.5 C22 44 36.5 40 39 30 C41.5 20 34 11 24 12", stroke: "ink", w: 5 },
    { k: "shape", d: "M16.5 28 L10 38.5 L21.5 34", stroke: "ink", w: 5 },
    { k: "oval", cx: 24, cy: 24, rx: 3, ry: 3, fill: "hi" },
  ],
  [ICON.settings]: [
    { k: "shape", d: "M8 15 H40", stroke: "ink", w: 4.5 },
    { k: "shape", d: "M8 24 H40", stroke: "ink", w: 4.5 },
    { k: "shape", d: "M8 33 H40", stroke: "ink", w: 4.5 },
    { k: "oval", cx: 30, cy: 15, rx: 5.2, ry: 5.2, fill: "hi", stroke: "ink", w: 4 },
    { k: "oval", cx: 17, cy: 24, rx: 5.2, ry: 5.2, fill: "hi", stroke: "ink", w: 4 },
    { k: "oval", cx: 28, cy: 33, rx: 5.2, ry: 5.2, fill: "hi", stroke: "ink", w: 4 },
  ],
  [ICON.home]: [
    { k: "shape", d: "M14 22 H34 V39 H14 Z", fill: "ink", stroke: "ink", w: 4 },
    { k: "shape", d: "M8 23.5 L24 9 L40 23.5", stroke: "ink", w: 5 },
    { k: "shape", d: "M21 39 V28.5 H27 V39 Z", fill: "hi" },
    { k: "shape", d: "M17.5 25.5 H22.5", stroke: "hi", w: 2.4 },
  ],
  [ICON.musicOn]: music,
  [ICON.musicOff]: [...music, ...slash],
  [ICON.sfxOn]: bell,
  [ICON.sfxOff]: [...bell, ...slash],
  [ICON.soundOn]: [
    { k: "shape", d: "M9 18 H16 L27 11 V37 L16 30 H9 Z", fill: "ink", stroke: "ink", w: 3.5 },
    { k: "shape", d: "M32 18 Q37.5 24 32 30", stroke: "ink", w: 4.2 },
    { k: "shape", d: "M36 14 Q44 24 36 34", stroke: "ink", w: 4.2 },
    { k: "shape", d: "M13 22.5 H18", stroke: "hi", w: 2.2 },
  ],
  [ICON.soundOff]: [
    { k: "shape", d: "M9 18 H16 L27 11 V37 L16 30 H9 Z", fill: "ink", stroke: "ink", w: 3.5 },
    { k: "shape", d: "M13 22.5 H18", stroke: "hi", w: 2.2 },
    ...slash,
  ],
};

export type DrawCmd =
  | { op: "M" | "L"; x: number; y: number }
  | { op: "Q"; cx: number; cy: number; x: number; y: number }
  | { op: "C"; c1x: number; c1y: number; c2x: number; c2y: number; x: number; y: number }
  | { op: "Z" };

/** Absolute M L H V Q C Z only. Shared by the SVG string and the Cocos tracer. */
export function parseIconPath(d: string): DrawCmd[] {
  const tokens = d.match(/[MLQCZHV]|-?\d*\.?\d+/g);
  if (!tokens) throw new Error(`empty icon path: ${d}`);
  const cmds: DrawCmd[] = [];
  let i = 0;
  let cmd = "";
  let cx = 0;
  let cy = 0;
  const num = (): number => {
    const token = tokens[i++];
    if (token === undefined || !/^-?\d*\.?\d+$/.test(token)) throw new Error(`bad icon path: ${d}`);
    return Number(token);
  };
  while (i < tokens.length) {
    const peek = tokens[i] ?? "";
    if (/^[MLQCZHV]$/.test(peek)) cmd = tokens[i++] ?? "";
    if (cmd === "Z") {
      cmds.push({ op: "Z" });
      continue;
    }
    if (cmd === "M" || cmd === "L") {
      const x = num();
      const y = num();
      cmds.push({ op: cmd === "M" ? "M" : "L", x, y });
      cx = x;
      cy = y;
      if (cmd === "M") cmd = "L";
    } else if (cmd === "H") {
      const x = num();
      cmds.push({ op: "L", x, y: cy });
      cx = x;
    } else if (cmd === "V") {
      const y = num();
      cmds.push({ op: "L", x: cx, y });
      cy = y;
    } else if (cmd === "Q") {
      const qx = num();
      const qy = num();
      const x = num();
      const y = num();
      cmds.push({ op: "Q", cx: qx, cy: qy, x, y });
      cx = x;
      cy = y;
    } else if (cmd === "C") {
      const c1x = num();
      const c1y = num();
      const c2x = num();
      const c2y = num();
      const x = num();
      const y = num();
      cmds.push({ op: "C", c1x, c1y, c2x, c2y, x, y });
      cx = x;
      cy = y;
    } else {
      throw new Error(`bad icon path: ${d}`);
    }
  }
  return cmds;
}

export function iconNames(): string[] {
  return Object.keys(PARTS);
}

export function iconParts(name: string): IconPart[] {
  return PARTS[name] ?? PARTS[ICON.start] ?? [];
}

function paintAttr(kind: "ink" | "hi" | undefined, fallback: string): string {
  if (kind === "ink") return "currentColor";
  if (kind === "hi") return "#fff6e4";
  return fallback;
}

export function iconSvg(name: string): string {
  const body = iconParts(name)
    .map((part) => {
      if (part.k === "oval") {
        const fill = paintAttr(part.fill, "none");
        const stroke = paintAttr(part.stroke, "none");
        const width = part.stroke ? ` stroke-width="${part.w ?? 4}"` : "";
        return `<ellipse cx="${part.cx}" cy="${part.cy}" rx="${part.rx}" ry="${part.ry}" fill="${fill}" stroke="${stroke}"${width}/>`;
      }
      const fill = paintAttr(part.fill, "none");
      const stroke = paintAttr(part.stroke, "none");
      const width = part.stroke ? ` stroke-width="${part.w ?? 4.5}"` : "";
      return `<path d="${part.d}" fill="${fill}" stroke="${stroke}"${width}/>`;
    })
    .join("");
  return `<svg class="ico" viewBox="0 0 48 48" aria-hidden="true" focusable="false" fill="none" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
}

const SUN = new Set<string>([ICON.start, ICON.next, ICON.rotate, ICON.home]);
const MINT = new Set<string>([ICON.continue, ICON.replay]);
const SKY = new Set<string>([ICON.undo, ICON.back]);
const BERRY = new Set<string>([ICON.reset]);

/** Pasture colors by job: play/next sun, continue mint, undo/back sky, reset berry, settings/audio lavender. */
export function toneForIcon(icon: string): KidTone {
  if (SUN.has(icon)) return "sun";
  if (MINT.has(icon)) return "mint";
  if (SKY.has(icon)) return "sky";
  if (BERRY.has(icon)) return "berry";
  return "lavender";
}

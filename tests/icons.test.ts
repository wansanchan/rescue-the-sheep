import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { COPY, ICON } from "../assets/scripts/core/copy.ts";
import { iconNames, iconParts, iconSvg, parseIconPath, toneForIcon } from "../assets/scripts/core/icons.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

describe("picture buttons", () => {
  it("names every icon without an emoji glyph", () => {
    const emoji = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2190}-\u{21FF}\u{2300}-\u{23FF}\u{25A0}-\u{27BF}\u{2B00}-\u{2BFF}]/u;
    const names = new Set(iconNames());
    for (const name of Object.values(ICON)) {
      assert.match(name, /^[a-z]+(?:-[a-z]+)*$/);
      assert.equal(emoji.test(name), false);
      assert.equal(names.has(name), true, name);
    }
    for (const value of Object.values(COPY)) {
      assert.equal(emoji.test(value), false, value);
    }
  });

  it("draws each icon as a rounded inline svg and a parseable path", () => {
    for (const name of Object.values(ICON)) {
      const svg = iconSvg(name);
      assert.match(svg, /class="ico"/);
      assert.match(svg, /viewBox="0 0 48 48"/);
      assert.match(svg, /stroke-linecap="round"/);
      assert.match(svg, /stroke-linejoin="round"/);
      assert.equal(svg.includes("emoji"), false);
      for (const part of iconParts(name)) {
        if (part.k === "shape") assert.ok(parseIconPath(part.d).length > 0, name);
      }
    }
  });

  it("parses lines, curves, and closes", () => {
    assert.deepEqual(parseIconPath("M10 12 H20 V18 Q30 18 30 28 Z"), [
      { op: "M", x: 10, y: 12 },
      { op: "L", x: 20, y: 12 },
      { op: "L", x: 20, y: 18 },
      { op: "Q", cx: 30, cy: 18, x: 30, y: 28 },
      { op: "Z" },
    ]);
  });

  it("paints jobs in pasture colors", () => {
    assert.equal(toneForIcon(ICON.start), "sun");
    assert.equal(toneForIcon(ICON.next), "sun");
    assert.equal(toneForIcon(ICON.continue), "mint");
    assert.equal(toneForIcon(ICON.replay), "mint");
    assert.equal(toneForIcon(ICON.undo), "sky");
    assert.equal(toneForIcon(ICON.back), "sky");
    assert.equal(toneForIcon(ICON.reset), "berry");
    assert.equal(toneForIcon(ICON.settings), "lavender");
    assert.equal(toneForIcon(ICON.soundOff), "lavender");
    assert.match(iconSvg(ICON.soundOff), /M12 11 L36 37/);
    assert.match(iconSvg(ICON.musicOff), /M12 11 L36 37/);
  });

  it("keeps the health notice on the title screen and off a separate splash", () => {
    const files = [
      "web/src/main.ts",
      "web/src/style.css",
      "assets/scripts/core/copy.ts",
      "assets/scripts/view/GameRoot.ts",
      "assets/scripts/view/ui.ts",
    ];
    const banned = ["自评", "8+", "ageSelf", "ageMark", "showAdvice", "drawAdvice", "▶️", "↩️", "🔄", "🔊", "🔇", "⚙️"];
    for (const file of files) {
      const text = readFileSync(join(root, file), "utf8");
      for (const token of banned) {
        assert.equal(text.includes(token), false, `${file} still has ${token}`);
      }
    }
    const web = readFileSync(join(root, "web/src/main.ts"), "utf8");
    assert.match(web, /let screen: Screen = "title"/);
    assert.match(web, /className = "health-foot"/);
    assert.match(web, /COPY\.ageLine/);
    assert.match(web, /hero-play/);
    const cocos = readFileSync(join(root, "assets/scripts/view/GameRoot.ts"), "utf8");
    assert.match(cocos, /this\.showTitle\(\)/);
    assert.match(cocos, /COPY\.ageLine/);
    assert.match(cocos, /paintKidIcon/);
  });
});

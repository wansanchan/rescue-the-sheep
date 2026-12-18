import {
  BlockInputEvents,
  Color,
  Graphics,
  Label,
  Layers,
  Node,
  Sprite,
  SpriteFrame,
  UITransform,
  Vec3,
  tween,
} from "cc";
import { roadDecor, roadOutline, type PlayPaths } from "../core/layout";
import { iconParts, parseIconPath, type DrawCmd, type KidTone } from "../core/icons";

export function uiNode(name: string, parent: Node, w: number, h: number): Node {
  const node = new Node(name);
  node.layer = parent.layer || Layers.Enum.UI_2D;
  const transform = node.addComponent(UITransform);
  transform.setContentSize(Math.max(0, w), Math.max(0, h));
  parent.addChild(node);
  return node;
}

export function place(node: Node, x: number, y: number): void {
  node.setPosition(x, y, 0);
}

export function paintRound(node: Node, color: Color, radius: number): void {
  const transform = node.getComponent(UITransform)!;
  const w = transform.width;
  const h = transform.height;
  const graphics = node.addComponent(Graphics);
  graphics.fillColor = color;
  if (radius <= 0) {
    graphics.rect(-w / 2, -h / 2, w, h);
  } else {
    graphics.roundRect(-w / 2, -h / 2, w, h, Math.min(radius, w / 2, h / 2));
  }
  graphics.fill();
}

/** One dirt path. Side lanes own the corners, so nothing is drawn twice. */
export function paintRoad(parent: Node, screenW: number, screenH: number, paths: PlayPaths): void {
  const node = uiNode("road", parent, screenW, screenH);
  const graphics = node.addComponent(Graphics);
  const xOf = (x: number) => x - screenW / 2;
  const yOf = (y: number) => screenH / 2 - y;
  const outline = roadOutline(paths);
  graphics.lineWidth = 12;
  graphics.strokeColor = new Color(142, 208, 122, 255);
  graphics.lineJoin = Graphics.LineJoin.ROUND;
  graphics.lineCap = Graphics.LineCap.ROUND;
  const first = outline[0];
  if (first) {
    graphics.moveTo(xOf(first.x), yOf(first.y));
    for (const point of outline.slice(1)) graphics.lineTo(xOf(point.x), yOf(point.y));
    graphics.close();
    graphics.stroke();
  }
  const bands = [paths.left, paths.right, paths.top, paths.bottom];
  graphics.fillColor = new Color(243, 215, 174, 255);
  for (const band of bands) {
    graphics.rect(xOf(band.x) - 0.5, yOf(band.y + band.h) - 0.5, band.w + 1, band.h + 1);
    graphics.fill();
  }
  graphics.fillColor = new Color(248, 230, 196, 255);
  for (const band of bands) {
    const mx = Math.min(band.w * 0.22, 10);
    const my = Math.min(band.h * 0.22, 8);
    if (band.w - mx * 2 < 6 || band.h - my * 2 < 6) continue;
    graphics.rect(xOf(band.x + mx), yOf(band.y + band.h - my), band.w - mx * 2, band.h - my * 2);
    graphics.fill();
  }
  const decor = roadDecor(paths);
  for (const pebble of decor.pebbles) {
    graphics.fillColor = pebble.light ? new Color(240, 215, 176, 255) : new Color(215, 177, 132, 255);
    graphics.circle(xOf(pebble.x), yOf(pebble.y), pebble.r);
    graphics.fill();
  }
  graphics.fillColor = new Color(196, 137, 74, 255);
  for (const post of decor.posts) {
    graphics.circle(xOf(post.x), yOf(post.y), 3.4);
    graphics.fill();
  }
}

export function addLabel(
  parent: Node,
  text: string,
  fontSize: number,
  color: Color,
  w: number,
  h: number,
): Label {
  const node = uiNode("label", parent, w, h);
  const label = node.addComponent(Label);
  label.string = text;
  label.fontSize = fontSize;
  label.lineHeight = Math.round(fontSize * 1.25);
  label.color = color;
  label.horizontalAlign = Label.HorizontalAlign.CENTER;
  label.verticalAlign = Label.VerticalAlign.CENTER;
  label.overflow = Label.Overflow.SHRINK;
  label.useSystemFont = true;
  label.fontFamily = "Arial";
  label.enableWrapText = true;
  return label;
}

export function addSprite(parent: Node, frame: SpriteFrame | undefined, w: number, h: number): Node {
  const node = uiNode("sprite", parent, w, h);
  if (!frame) return node;
  const sprite = node.addComponent(Sprite);
  sprite.spriteFrame = frame;
  sprite.sizeMode = Sprite.SizeMode.CUSTOM;
  sprite.type = Sprite.Type.SIMPLE;
  const transform = node.getComponent(UITransform)!;
  transform.setContentSize(w, h);
  return node;
}

export function onTap(node: Node, handler: () => void): void {
  node.on(Node.EventType.TOUCH_END, (event: { propagationStopped: boolean }) => {
    event.propagationStopped = true;
    handler();
  });
}

export function clear(node: Node): void {
  for (const child of [...node.children]) child.destroy();
}

export function tweenTo(node: Node, x: number, y: number, seconds: number): Promise<void> {
  return new Promise((resolve) => {
    tween(node)
      .to(seconds, { position: new Vec3(x, y, 0) })
      .call(() => resolve())
      .start();
  });
}

export function shake(node: Node): void {
  const origin = node.position.clone();
  tween(node)
    .to(0.05, { position: new Vec3(origin.x - 8, origin.y, 0) })
    .to(0.05, { position: new Vec3(origin.x + 8, origin.y, 0) })
    .to(0.05, { position: new Vec3(origin.x - 4, origin.y, 0) })
    .to(0.05, { position: origin })
    .start();
}

export function blocker(parent: Node, w: number, h: number, color: Color): Node {
  const node = uiNode("blocker", parent, w, h);
  node.addComponent(BlockInputEvents);
  paintRound(node, color, 0);
  return node;
}

const INK = new Color(92, 59, 34, 255);
const INK_MUTED = new Color(125, 112, 138, 255);
const CREAM_HI = new Color(255, 246, 228, 255);

const KID_FACE: Record<KidTone, { face: Color; deep: Color; lip: Color; hi: Color; lipH: number }> = {
  sun: { face: new Color(255, 200, 87, 255), deep: new Color(240, 154, 34, 255), lip: new Color(212, 120, 24, 255), hi: new Color(255, 236, 186, 255), lipH: 6 },
  mint: { face: new Color(142, 214, 122, 255), deep: new Color(92, 184, 92, 255), lip: new Color(62, 154, 76, 255), hi: new Color(216, 245, 196, 255), lipH: 6 },
  sky: { face: new Color(142, 207, 245, 255), deep: new Color(90, 174, 224, 255), lip: new Color(47, 134, 196, 255), hi: new Color(223, 244, 255, 255), lipH: 6 },
  berry: { face: new Color(255, 155, 142, 255), deep: new Color(240, 114, 116, 255), lip: new Color(212, 83, 98, 255), hi: new Color(255, 214, 206, 255), lipH: 6 },
  lavender: { face: new Color(230, 214, 248, 255), deep: new Color(208, 182, 238, 255), lip: new Color(169, 139, 200, 255), hi: new Color(247, 240, 255, 255), lipH: 6 },
  locked: { face: new Color(228, 224, 216, 255), deep: new Color(212, 207, 198, 255), lip: new Color(183, 177, 166, 255), hi: new Color(244, 241, 234, 255), lipH: 4 },
};

const MUTED_FACE = {
  face: new Color(221, 212, 230, 255),
  deep: new Color(207, 196, 220, 255),
  lip: new Color(181, 168, 196, 255),
  hi: new Color(243, 238, 248, 210),
  lipH: 5,
};

/**
 * Plump candy shell: glossy top, solid bottom lip. No blur shadow —
 * the lip is a second rounded rect so the board stays cheap to draw.
 */
export function paintKidShell(node: Node, tone: KidTone, muted = false): void {
  const transform = node.getComponent(UITransform)!;
  const w = transform.width;
  const h = transform.height;
  const look = muted ? MUTED_FACE : KID_FACE[tone];
  const radius = Math.min(w > h * 1.45 ? h / 2 : Math.min(w, h) * 0.34, w / 2, h / 2);
  const lip = look.lipH;
  const graphics = node.getComponent(Graphics) ?? node.addComponent(Graphics);
  graphics.clear();
  graphics.fillColor = look.lip;
  graphics.roundRect(-w / 2, -h / 2, w, h, radius);
  graphics.fill();
  graphics.fillColor = look.face;
  graphics.roundRect(-w / 2, -h / 2 + lip, w, Math.max(1, h - lip), radius);
  graphics.fill();
  const shadeH = Math.max(4, (h - lip) * 0.22);
  graphics.fillColor = look.deep;
  graphics.roundRect(-w / 2, -h / 2 + lip, w, shadeH, Math.min(radius, shadeH / 2));
  graphics.fill();
  const band = Math.max(6, (h - lip) * 0.26);
  const inset = Math.min(16, w * 0.12);
  graphics.fillColor = new Color(look.hi.r, look.hi.g, look.hi.b, 185);
  graphics.roundRect(-w / 2 + inset, h / 2 - band - 7, Math.max(4, w - inset * 2), band, band / 2);
  graphics.fill();
}

function sx(x: number, scale: number): number {
  return (x - 24) * scale;
}

function sy(y: number, scale: number): number {
  return (24 - y) * scale;
}

function traceIcon(graphics: Graphics, cmds: DrawCmd[], scale: number): void {
  for (const cmd of cmds) {
    if (cmd.op === "M") graphics.moveTo(sx(cmd.x, scale), sy(cmd.y, scale));
    else if (cmd.op === "L") graphics.lineTo(sx(cmd.x, scale), sy(cmd.y, scale));
    else if (cmd.op === "Q") {
      graphics.quadraticCurveTo(sx(cmd.cx, scale), sy(cmd.cy, scale), sx(cmd.x, scale), sy(cmd.y, scale));
    } else if (cmd.op === "C") {
      graphics.bezierCurveTo(
        sx(cmd.c1x, scale),
        sy(cmd.c1y, scale),
        sx(cmd.c2x, scale),
        sy(cmd.c2y, scale),
        sx(cmd.x, scale),
        sy(cmd.y, scale),
      );
    } else graphics.close();
  }
}

/** Chunky rounded icon, same paths as the web SVG. */
export function paintKidIcon(parent: Node, name: string, box: number, muted = false): Node {
  const node = uiNode("ico", parent, box, box);
  place(node, 0, 2);
  const graphics = node.addComponent(Graphics);
  const scale = box / 48;
  const ink = muted ? INK_MUTED : INK;
  graphics.lineCap = Graphics.LineCap.ROUND;
  graphics.lineJoin = Graphics.LineJoin.ROUND;
  const colorOf = (kind: "ink" | "hi" | undefined): Color => (kind === "hi" ? CREAM_HI : ink);
  for (const part of iconParts(name)) {
    if (part.k === "oval") {
      const cx = sx(part.cx, scale);
      const cy = sy(part.cy, scale);
      const rx = part.rx * scale;
      const ry = part.ry * scale;
      graphics.lineWidth = (part.w ?? 4) * scale;
      if (part.fill) {
        graphics.fillColor = colorOf(part.fill);
        graphics.ellipse(cx, cy, rx, ry);
        graphics.fill();
      }
      if (part.stroke) {
        graphics.strokeColor = colorOf(part.stroke);
        graphics.ellipse(cx, cy, rx, ry);
        graphics.stroke();
      }
      continue;
    }
    graphics.lineWidth = (part.w ?? 4.5) * scale;
    const cmds = parseIconPath(part.d);
    if (part.fill) {
      graphics.fillColor = colorOf(part.fill);
      traceIcon(graphics, cmds, scale);
      graphics.fill();
    }
    if (part.stroke) {
      graphics.strokeColor = colorOf(part.stroke);
      traceIcon(graphics, cmds, scale);
      graphics.stroke();
    }
  }
  return node;
}

/** Press the shell down, then spring it back. The lip stays a solid offset, not a blur. */
export function bindKidPress(node: Node, action: () => void): void {
  const home = node.position.clone();
  node.on(Node.EventType.TOUCH_START, (event: { propagationStopped: boolean }) => {
    event.propagationStopped = true;
    tween(node).stop();
    tween(node).to(0.08, { position: new Vec3(home.x, home.y - 5, 0) }).start();
  });
  node.on(Node.EventType.TOUCH_CANCEL, (event: { propagationStopped: boolean }) => {
    event.propagationStopped = true;
    tween(node).stop();
    tween(node).to(0.22, { position: home }, { easing: "backOut" }).start();
  });
  node.on(Node.EventType.TOUCH_END, (event: { propagationStopped: boolean }) => {
    event.propagationStopped = true;
    tween(node).stop();
    if (node.isValid) node.setPosition(home);
    action();
  });
}

export const PALETTE = {
  ink: new Color(92, 59, 34, 255),
  cream: new Color(255, 236, 196, 255),
  pen: new Color(255, 214, 140, 255),
  grass: new Color(126, 196, 92, 255),
  grassDeep: new Color(92, 168, 72, 255),
  cellA: new Color(186, 224, 132, 255),
  cellB: new Color(168, 210, 114, 255),
  wood: new Color(214, 164, 92, 255),
  orange: new Color(255, 159, 67, 255),
  blue: new Color(90, 169, 230, 255),
  white: new Color(255, 252, 245, 255),
  locked: new Color(196, 196, 196, 255),
  shade: new Color(40, 30, 20, 150),
  sky: new Color(186, 224, 255, 255),
  warn: new Color(255, 120, 110, 255),
  select: new Color(255, 214, 64, 255),
};

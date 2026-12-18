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

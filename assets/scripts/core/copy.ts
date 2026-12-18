/** Player-facing strings. Rotate tutorial copy is locked. */
export const COPY = {
  title: "解救小羊",
  start: "开始",
  continue: "继续",
  settings: "设置",
  music: "音乐",
  sfx: "音效",
  back: "返回",
  undo: "撤销",
  reset: "重置",
  mute: "静音",
  sound: "声音",
  next: "下一关",
  replay: "再玩一次",
  backToSelect: "返回选关",
  win: "小羊都回家啦",
  stuck: "好像走不通了",
  rotateTutorial: "转个方向，路就通了",
  level1Hint: "先点脸朝空地、前面没有挡住的小羊",
  tryRotate: "试试转向",
  pen: "羊圈",
  locked: "还没解锁",
  allClear: "小羊都回家啦",
  on: "开",
  off: "关",
  healthTitle: "《健康游戏忠告》",
  ageLine: "适合3岁以上儿童游玩",
} as const;

/** Official four-line health notice. Keep the wording exact. */
export const HEALTH_LINES = [
  "抵制不良游戏，拒绝盗版游戏。",
  "注意自我保护，谨防受骗上当。",
  "适度游戏益脑，沉迷游戏伤身。",
  "合理安排时间，享受健康生活。",
] as const;

export function rotateLabel(left: number): string {
  return `转向 ×${left}`;
}

/** Picture-button names. Words stay in COPY for screen readers. Drawn as custom icons, never emoji. */
export const ICON = {
  start: "play",
  continue: "forward",
  settings: "settings",
  musicOn: "music",
  musicOff: "music-off",
  sfxOn: "bell",
  sfxOff: "bell-off",
  back: "back",
  home: "home",
  undo: "undo",
  reset: "reset",
  rotate: "rotate",
  next: "next",
  replay: "replay",
  soundOn: "sound",
  soundOff: "sound-off",
} as const;

export function levelTitle(id: number): string {
  return `第 ${id} 关`;
}

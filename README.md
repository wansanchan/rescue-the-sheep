# 《解救小羊》

## 在手机或 Linux 上试玩

Cocos Creator 3.8.8 的编辑器和 Dashboard 只有 Windows 和 macOS。Zorin 和其他 Linux 不能打开官方编辑器。网页预览用的是同一份关卡和同一套规则（`assets/resources/levels/levels.json` 与 `assets/scripts/core/`），不改微信工程。

```bash
npm install
npm run build
npm start
```

浏览器打开 `http://127.0.0.1:4173`。`npm start` 监听 `0.0.0.0:4173`，同一局域网的手机用这台机器的地址加端口 `4173`。竖屏即可。已发布的网页在 <https://rescue-the-sheep.pages.dev/>。打开网页就进入「解救小羊」标题页，居中正下方是《健康游戏忠告》和「适合3岁以上儿童游玩」。底部是空草地，没有广告。进度存在浏览器本地，键名 `rescue-sheep-save-v1`。音乐和音效可在设置里分开开关，对局里的「静音」会一起关掉。

开发时也可以 `npm run dev`，端口 `5173`。

发布到 grok.me 由 Charles 在 Grok Build 的预览/发布托盘里自己做：自己选子域名和谁可以打开。这里没有代为发布，也没有把游戏送到微信。

微信小游戏，竖屏。点一只小羊，它会沿面朝方向跑出棋盘，再顺着左右小道跑回上方的羊圈。只有从下一格到棋盘边缘的整条射线都空着（没有别的羊、没有障碍）才会出发。只有上下左右，没有斜向。转向是顺时针 90°（U→R→D→L→U），每关有次数上限。走不通可以撤销或重置，没有体力、没有内购、没有抽卡、没有激励视频、没有分享。

引擎锁定为 **Cocos Creator 3.8.8**（3.8 LTS 的当前补丁，2025-12-16 发布）。选它是因为 3.8 是微信小游戏文档对应的 LTS 线，3.8.8 补上了小游戏 `getSystemInfoSync` 缓存和此前 3.8.7 的构建修复，并且仍是 3.8 的最新正式版。不要用 3.7、3.9 或 Creator 4 打开本工程。

## 打开工程

1. 安装 [Cocos Creator 3.8.8](https://www.cocos.com/creator-download)（Dashboard 里选 3.8 LTS，补丁号 3.8.8）。
2. 用 Dashboard 的「打开其他项目」选中本目录（含 `assets/` 和 `package.json` 的那一层）。
3. 打开 `assets/scenes/Main.scene`。场景里只有 Canvas、摄像机和 `GameRoot`。界面、棋盘和弹层都由 `GameRoot` 在运行时搭出来。
4. 点编辑器上方的预览。设计分辨率是 720×1280，宽度适配，竖屏。

第一次打开时编辑器会生成 `library/` 和 `temp/`，这两项目录不进版本库。若脚本报找不到 `cc`，等编辑器编译完 `temp/tsconfig.cocos.json` 再预览。

预览里没有微信广告接口，底部会一直是空草地。这是故意的：广告位 ID 还是空的。

## 跑测试

规则、关卡上限、30 关可解性和广告失败路径都不依赖编辑器。需要 Node.js 22。

```bash
npm install
npm test
npm run check-levels
```

`npm test` 覆盖 `canLeave`、转向、撤销、重置、胜利、走不通、9×9 / 30 羊上限，以及横幅失败不顶起棋盘、插屏 `show()` 失败仍能进入下一关。

`npm run check-levels` 用独立搜索（离场顺序 + 剩余顺时针转向 + 不动的障碍）验证 `assets/resources/levels/levels.json` 里全部 30 关，并把证明写到 `reports/solvability.json`。搜索不读取策划写的 `peel`。第 13 关在 0 次转向下无解，在 1 次内有解。关卡从 3×3 递增到 9×9，小羊从 3 只递增到 30 只。

占位图和占位音如果要重画，运行 `python3 tools/gen_placeholders.py`。不要把它们当成最终美术。

## 构建微信小游戏

公众平台账号、AppID、提审、发布、流量主开通都由 Charles 自己做。本仓库没有登录过微信开放平台或公众平台，也没有商户号。

1. 编辑器菜单 **项目 → 项目设置 → 功能裁剪**：关掉用不到的 3D 物理（bullet / ammo）、Spine、DragonBones、地形。微信主包上限 4MB，默认物理 WASM 很容易超。
2. **项目 → 构建发布**，平台选 **微信小游戏**。
3. 设备方向选 **Portrait**。起始场景选 `Main`。
4. AppID 先可沿用构建配置里的 `wx6ac3f5090a6b99c5`。这是 Cocos 文档里的公开测试号，只能本地预览，发布前换成你自己的小游戏 AppID。
5. 构建。产物在 `build/wechatgame`。用微信开发者工具打开这个目录。
6. 编辑器 **偏好设置 → 外部程序** 里填好微信开发者工具路径后，也可以在构建面板里直接运行。

命令行构建可以把 `tools/wechatgame.build.json` 交给本机的 3.8.8 可执行文件（路径以安装位置为准）：

```bash
# macOS 默认安装位置
/Applications/Cocos/Creator/3.8.8/CocosCreator.app/Contents/MacOS/CocosCreator \
  --project . \
  --build "configPath=tools/wechatgame.build.json"
```

构建配置里的 AppID 同样只是文档中的测试号。日常构建用编辑器面板即可。

标题页写着「适合3岁以上儿童游玩」。公众平台的适龄提示由 Charles 自行设置，见[微信适龄指引](https://developers.weixin.qq.com/minigame/introduction/guide/slts.html)。

## 广告

只接微信官方流量主，没有第三方广告 SDK。ID 写在 `assets/resources/config/ads.json`：

```json
{
  "bannerAdUnitId": "",
  "interstitialAdUnitId": "",
  "bannerRefreshIntervalMs": 30000
}
```

空字符串和 `TODO` 都是占位：游戏不会调用 `wx.createBannerAd` / `wx.createInterstitialAd`。Charles 开通流量主并创建广告位之后，只改这两个字符串。刷新间隔必须 ≥ 30000 毫秒，配置更短会在加载时被拒绝。

- 对局页底部是草地。横幅创建后听 `onResize`，草地高度至少是横幅高度加安全区。加载失败或没有 ID 时草地保持空牧场，不出现破损广告框，也不把棋盘顶上去。
- 横幅只在对局页创建，标题页和选关页会拆掉，避免挡住「开始 / 继续」。
- 每累计成功通关 5、10、15… 次，玩家点「下一关」、成功层已经关掉之后才 `show()` 插屏。`show()` 失败（频控、超时、没有 ID）就静默跳过，仍然进入下一关，不重试刷。
- 最后一关没有「下一关」，也就没有插屏。再玩一次不播插屏。
- v1 没有激励视频。

## 玩法备注

- 第 1 关是 3×3、三只羊、朝向各不相同。文案提示先点脸朝空地、前面没有挡住的羊。朝向看羊角和脸，没有箭头。
- 第 1–10 关 `maxRotates` 为 0，不显示转向按钮。棋盘从 3×3、4×4 走到 5×5，羊数从 3 只慢慢增加。
- 第 13 关是转向教学，配额正好 1 次，文案是「转个方向，路就通了」。之后进入 6×6 到 9×9，最后一关是 9×9、30 只羊。
- 转向按钮只在配额大于 0 且还有剩余时出现。先点选羊，再点「转向 ×N」，或点羊旁边的「转」。
- 一只羊开跑后就可以点下一只。它马上让出格子，后面被挡住的羊不用等它进圈。撤销和重置会停掉还在路上的羊，再按当前局面重画。
- 无人能离场且转向次数用完时弹出「好像走不通了」，可以撤销或重置。还有转向次数时不弹这层，只提示「试试转向」。
- 全部进圈后显示「小羊都回家啦」。
- 进度、音乐和音效开关、以及当前关的中途局面写在本地存储 `rescue-sheep-save-v1`。静音会同时关掉音乐和音效，并记住。

关卡数据在 `assets/resources/levels/levels.json`。棋盘上限 9×9，单关最多 30 只羊；加载和可解性检查都会拒绝超出的关。改关卡后要跑 `npm run check-levels`。

# 坦克大战 2 · Ricochet Tank Arena

**[▶ 在线试玩](https://yuehua-meng.github.io/ricochet-tank-arena/)**　打开即看六车混战，切换「单人训练」即可亲自驾驶。

连续三局完整对战录像（MP4）　[第 1 局](https://yuehua-meng.github.io/ricochet-tank-arena/videos/round-01.mp4) · [第 2 局](https://yuehua-meng.github.io/ricochet-tank-arena/videos/round-02.mp4) · [第 3 局](https://yuehua-meng.github.io/ricochet-tank-arena/videos/round-03.mp4)

五格装甲混战 · 完整原速录像　[Astra 6.2 · 第 21 局](https://yuehua-meng.github.io/ricochet-tank-arena/videos/astra-arena.mp4) · [Claude Fable 5.2 · 第 52 局](https://yuehua-meng.github.io/ricochet-tank-arena/videos/fable-arena.mp4) · [Gemini · 第 2 局](https://yuehua-meng.github.io/ricochet-tank-arena/videos/gemini-arena.mp4)

**一发子弹撞墙折返，你会继续右转，还是沿墙直行？**

下面的动图来自早期赛制。第 2 回合进行到 9.45 秒，DouBao 的弹丸即将折返。Grok 比较了 8 种走位，放弃原定的右转，先直行避开来弹。白色虚线是预测弹道，金色实线是坦克真正走过的路线。

![黑金战术回放：Grok 从三条标注的路线中选择直行，避开撞墙折返的弹丸](docs/images/ricochet-replay.gif)

**TypeScript · Canvas 2D · Web Audio**　｜　[快速开始](#快速开始) · [玩法与操作](#玩法与操作) · [MIT 许可证](LICENSE)

## 快速开始

准备 Node.js 22.12 或更高版本和 npm。从任一平台克隆仓库或下载源码，在项目目录运行：

```sh
npm ci
npm run dev
```

打开终端输出的本地地址，默认进入六车混战。坦克的寻路、弹道预测、逐帧回放和声音合成都在浏览器里运行，无需配置账号、服务器或模型 API 密钥。

## 玩法与操作

| 模式 | 试试看 |
| --- | --- |
| **AI 混战** | 看六辆坦克在同一张迷宫里寻路、瞄准、躲弹。最后存活的坦克得 1 分，积分相同按击杀数排序。一场赛事共 100 回合。 |
| **单人训练** | 用 **W / S** 前进、后退，**A / D** 左右转向，**空格**开火。方向键也能驾驶。试着对墙打一发再让开，自己的反弹弹也能击中自己。 |
| **战术回放** | 点 **慢放实况**，以 0.25 倍速看 Gemini 如何躲开 Astra 的反弹弹。拖动时间轴可逐帧定位，点 **撞墙反弹** 可直接跳到片段的第 21 帧。 |

![AI 混战实机截图：迷宫中的六辆彩色坦克，右侧为实时排行榜](docs/images/arena.png)

顶部可以分别开关音效和原创街机 BGM。打开音效后，试着听弹丸从左墙弹到右墙；切到黑金回放，配乐会压低，方便听清关键一弹。

## 从哪里读代码

| 想改什么 | 从这里开始 |
| --- | --- |
| 迷宫墙段、坦克手感和子弹反弹 | [simulation.ts](src/simulation.ts) 以每秒 60 步推进模拟，游戏与预测共用碰撞规则。 |
| 给坦克换一种躲法 | [battle.ts](src/battle.ts) 中的控制器会试算候选走位，评估未来 0.9 秒内与弹丸接近的风险。参赛名称是本地控制器的显示标签。 |
| 研究一次躲弹决策 | [replay.ts](src/replay.ts) 从确定性的对局中提取关键片段；[replay-view.ts](src/replay-view.ts) 将候选路线和实况叠在同一张图上。 |
| 改配乐或反弹声 | [music.ts](src/music.ts) 写了 A 小调的八小节循环；[sound.ts](src/sound.ts) 合成开火、反弹、命中与结算音效。 |

运行 `npm run build` 检查 TypeScript 并生成可静态托管的 `dist/`。项目源码采用 [MIT 许可证](LICENSE)。

## 发布与同步

向 GitHub 的 `main` 推送后，GitHub Actions 会构建游戏并发布到上方的试玩地址，同时将该提交（含源码与 README）推送到 Gitee 的 `main`。两项任务独立运行，可在 [Publish game 运行记录](https://github.com/yuehua-meng/ricochet-tank-arena/actions/workflows/publish.yml) 分别查看结果。Gitee 写入令牌由仓库的 Actions Secret `GITEE_SYNC_TOKEN` 提供。

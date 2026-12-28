---
name: quick-film
description: 一句话短片：用户说一句话，就做出一条带光线、大字、配乐和音效的短片（3:4、9:16、16:9），本机导出 MP4，只要 Node 和 Chrome。用于「帮我做条短片」「做个宣发片」「产品介绍视频」「把这几张图做成视频」。不剪辑实拍素材，不配人声。Make a short motion-graphics film from one sentence and export it to MP4.
metadata:
  title: 一句话短片
  type: 视频
  output: MP4 成片, 工程文件
  platforms: 小红书, 抖音, 视频号, B站, X
---

# 一句话短片

用户给一句话，你写一个 `film.json`，画面、动作、配乐和音效由引擎负责。**不要改引擎，先把内容想清楚。**

## 步骤

1. **问清两件事**，用户说过就别再问：给谁看、看完要记住哪一句。有截图、照片、logo 就请他给你。
2. **放好文件**：在作品的 `raw/film/` 里建 `film.json`，用到的图片放在旁边。没有作品就先用 `ooomni` 建一条。可以从 `example/` 复制一份来改。
3. **先给分镜，再出片**：每段一行（画面 + 大字 + 几秒），用户点头再往下。
4. **截图自己看**：`node <这个 skill>/make.mjs shot film.json /tmp/shots`，每一张都打开看：字有没有太小、挤出去、被压住。
5. **给用户预览**：`node <这个 skill>/make.mjs preview film.json`，把打印出来的网址给他。这条命令一直开着，放后台跑。
6. **导出**：`node <这个 skill>/make.mjs export film.json 成片.mp4`。一般一分钟以内。要横版再加 `--ratio 16:9`，内容不用改。
7. **对齐视频自带封面**：如果单独做了封面图（或要发 X 等不支持单独传封面的平台），把封面图压进视频第一帧（片头拼 0.1–0.2 秒封面帧，或直接让首帧就是封面画面），确保视频自带封面和独立封面一致。
8. 你听不见声音。告诉用户你只检查了画面，声音请他听一遍。

## film.json

```json
{
  "title": "片名", "ratio": "3:4", "color": "#bff037",
  "music": "audio/bgm/fs_663949_Smooth-Electric-Piano-Loop-123BPM.mp3",
  "scenes": [ { "type": "say", "text": "帮我做一条短片", "caption": "一句话，|做条片" } ]
}
```

- `ratio`：`3:4` 小红书，`9:16` 抖音和视频号，`16:9` B 站和 X。
- `color`：主色，六位色号，选亮一点的，背景是黑的。
- `music`、`musicVolume`：路径从内容文件夹算起，找别的：`ooomni assets find 配乐 --kind bgm`。
- `sounds`：换音效，如 `{"pop": "audio/sfx/….mp3"}`，有 `click` `pop` `ding` 三种；不要音效就写 `false`。
- 每段都能写：`caption` 大字（`|` 后面变成主色）、`note` 大字下面的小标签、`dur` 秒数（不写就自动算）。

| type | 画面 | 要写 |
|---|---|---|
| `say` | 输入框里打出一句话，按下发送 | `text`，14 个字以内 |
| `cards` | 一张张卡片弹出来 | `items` 1 到 6 个：`{"image": "a.png", "label": "日落"}`，也可以只写文字 |
| `screen` | 一张大截图，慢慢往下滚 | `image`；`scroll` 0 到 1，滚多远 |
| `points` | 一条条打勾 | `items` 1 到 5 条，每条 9 个字以内 |
| `number` | 一条线画上去，数字跟着变 | `from` `to` `unit` |
| `end` | 光线收成标志，出名字 | `name`；可选 `line` `tag` `logo` |

## 怎么做得好看

- **15 到 30 秒，4 到 7 段**。开头 2 秒就给出结果或问题，不要先自我介绍。
- **一段只说一件事**，大字 8 个字以内，`|` 前后各一半最好看。
- 有真的界面和照片就用真的，比图标可信。截图先裁掉隐私和没用的边。
- 相邻两段换不同的 `type`，光线变形才有看头。
- 数字必须是真的。没有数据就别用 `number`。
- 图片和 logo 要有权用；配乐来源写在内容文件夹的 `catalog.json` 里。

## 出问题时

- `没找到 Chrome`：装 Chrome 或 Edge，或加 `--chrome <路径>`。
- `找不到声音`：路径写错了，或者 `film.json` 不在内容文件夹里。
- 导出后没有声音，而且显示 `声音 opus`：这个浏览器不能编码 AAC，换正式版 Chrome 再导一次，不然有的平台不收。

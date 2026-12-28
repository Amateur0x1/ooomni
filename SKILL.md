---
name: ooomni
description: 用 Ooomni 帮用户做自媒体内容：找选题、记灵感、写各平台文案、整理参考和素材、排期、看数据、记账。用户提到 Ooomni、自媒体账号、作品（如 M05）、小红书、抖音、B 站、公众号、Instagram、YouTube、X 的内容创作、发布准备或数据时使用。Use for planning, drafting and tracking social media posts with the ooomni command line.
---

# Ooomni

Ooomni 是装在用户电脑上的自媒体工作台。你用命令行 `ooomni` 读资料、写草稿；用户在浏览器里的 Studio 看、改、拍板。

## 每次先做

1. 运行 `ooomni status`：有哪些账号，现在该做什么。
2. 要做某条作品，运行 `ooomni show <作品> -a <账号>`，再读它列出来的稿子。
3. 不确定命令怎么写，就看 `ooomni <命令> --help`，不要猜。

内容文件夹里有 `AGENTS.md`，写着文件怎么放。动文件之前先读它。

## 常见的事

| 用户想要 | 你做什么 |
|---|---|
| 想选题 | 看 `ooomni status` 里的灵感，用 `ooomni refs --help` 找参考，用 `ooomni research --help` 查有没有人搜 |
| 写文案 | `ooomni show` 读完稿子，再写进作品里各平台的文件夹。每个平台单独写，不要一份照抄 |
| 想标题、做封面 | 候选标题写进 `raw/titles.txt`：一行一个，下一行可以写「# 理由：」；「# 改：」是用户要你改的，改完删掉那行。封面放 `raw/cover/`，名字带比例，例如 `封面-3x4.png`。用户在创作专区里配着看、挑给各平台 |
| 准备视频和封面 | **视频自带封面（首帧 / 片头前 0.1–0.2 秒）必须与单独做的封面图对齐**。X 等平台不支持单独传封面，其他平台在起播前或封面上传兜底时也会直接展示首帧，避免露出平淡过渡画面 |
| 沿用以前的做法 | `ooomni skill list`，再用 `ooomni skill show <名字>` 读合适的那份 |
| 做一条短片，或者素材库还是空的 | 问过用户再运行 `ooomni starter` 装上手包，然后 `ooomni skill show quick-film` |
| 做口播、配音，或者贴来一份口播标记 | `ooomni voice --help` |
| 开关某个功能，比如 AI 配音（语音模型） | `ooomni config --help` |
| 找音效、音乐、图片 | 先用 `ooomni assets find <词>` 找自己的素材库，没有再去外面找，并看清授权 |
| 看数据：播放、每天新增、哪条好 | `ooomni data show`、`ooomni data posts --sort views`。数字旧了，先跟用户说浏览器会自己开几个标签页，再运行 `ooomni data sync` |
| 猜播放量、复盘 | `ooomni forecast --help` |
| 记收入和支出 | `ooomni finance --help` |
| 自己看、自己改 | `ooomni studio`，会在浏览器里打开工作台 |
| 更新 Ooomni | `ooomni update`，然后用几句话说说新版有什么 |
| 哪里不对劲 | `ooomni doctor` |

## 要用户拍板

这些事停下来问，不要替用户做：

- 发布。你把标题、正文、封面准备好，发布键由用户自己按。
- 花钱，或者替用户联系别人。
- 删除作品、素材，覆盖用户改过的稿子。

数据只说查得到的，没有就说没有，不要编播放量和评论。参考别人的作品是学做法，不要照搬原文和画面。

## 还没安装

运行 `ooomni --version` 没有反应，就是还没装。先问用户要不要装，同意了再运行 `npm install -g ooomni`（要 Node.js 20 或更新），然后运行 `ooomni studio`。国内慢就在安装命令后面加 `--registry=https://registry.npmmirror.com`。遇到问题看 https://github.com/Amateur0x1/ooomni 的 README。用户可能不懂编程，用大白话说每一步在做什么。

装好了但提示没有内容文件夹，运行 `ooomni studio`，让用户在网页里选。

# Ooomni

**一个人的自媒体工作室：AI 干活，你拍板。**

*A local-first content studio for one person: AI does the work, you make the calls.*

[![Ooomni 宣发片：你说一句，接上你自己的 AI，找参考、用素材、先猜流量、填好七个平台，最后一下你来](docs/promo.webp)](https://cdn.jsdelivr.net/gh/Amateur0x1/ooomni@main/docs/film.mp4)

<sub>点画面看完整视频（46 秒，有声音）。数字和参考卡片是示意；各家图标归各自公司所有，和本项目没有合作关系。</sub>

> 🌱 第一版，还在快速变化。更新前先备份你的内容文件夹。

## 为什么做

AI 几分钟就能做出内容，人却还在好几个平台之间复制粘贴：找参考、传素材、填标题、改封面、一个个后台点过去。

Ooomni 想把这条路接起来：

**参考 → 草稿 → 成片 → 发布 → 数据 → 下一条**

## 怎么用

[![Ooomni 演示：选文件夹、装插件、新建账号、记灵感、写稿、排期、看数据](docs/demo.gif)](https://cdn.jsdelivr.net/gh/Amateur0x1/ooomni@main/docs/demo.mp4)

<sub>从安装到看数据的操作演示，点画面看高清视频（55 秒，没有声音）。账号和数据都是演示用的，AI 对话是示意。</sub>

**不用懂编程。** 把下面这段话整个复制，发给能在你电脑上运行命令的 AI（比如 Claude Code、Codex），它会一步步带你装好：

```text
帮我在这台电脑上安装 Ooomni，说明在这里：https://github.com/Amateur0x1/ooomni

我可能不懂编程，请用大白话告诉我每一步在做什么。出错了先解释原因，再处理。

1. 检查有没有 Node.js 20 或更新的版本（npm 会跟它一起装好）。没有就先告诉我，我同意了再装。
2. 运行 npm install -g ooomni。我在国内的话，后面加上 --registry=https://registry.npmmirror.com，只对这一次生效，不要改我电脑上的 npm 设置。不要用 sudo，提示没有权限就先跟我说，再照 README 里「提示没有权限」处理。
3. 运行 ooomni studio。它会留在后台，并在浏览器里打开网页。
4. 告诉我接下来在网页里做三件事：选放内容的文件夹、装浏览器插件、新建账号。这些由我来点，我卡住了你再帮我。
5. 等我说好了，再运行 ooomni doctor 和 ooomni status，确认能用。然后问我要不要让你以后在哪里都认识 Ooomni，我同意了再运行 ooomni skill install。最后告诉我第一步可以做什么。
```

### 需要准备什么

| | 用来做什么 |
|---|---|
| [Node.js](https://nodejs.org/zh-cn) 20 或更新 | 运行 Ooomni。选网站上的 LTS 版本，npm 已经包含在里面 |
| Chrome 浏览器 | 打开 Studio，安装插件 |
| Python 3（可选） | 只有整理素材库（`ooomni assets`）要用 |
| ffmpeg（可选） | 只有收藏画面和声音分开的视频时要用 |
| 一个能运行命令的 AI | 帮你安装，也帮你做内容 |

Studio 是一个 React 网页，只在你自己的电脑上运行。你不需要会 React，平时在浏览器里打开就行。

### 自己动手装

```bash
npm install -g ooomni
ooomni studio
```

最后一条会在浏览器里打开网页，跟着它选放内容的文件夹、装插件、新建账号就行。想全用命令做，就先运行 `ooomni init <文件夹>` 和 `ooomni account add <英文名> "<名字>"`。

`ooomni studio` 开好以后一直在后台运行，关掉终端也没事，网址是 http://127.0.0.1:24900。停掉用 `ooomni studio stop`，想开机自动打开用 `ooomni studio autostart on`（macOS）。

### 在国内安装（走镜像）

npm 官方源在国内可能很慢，可以换成 [npmmirror 镜像](https://npmmirror.com)：

```bash
npm install -g ooomni --registry=https://registry.npmmirror.com
```

地址只对这一次生效，不会改你电脑上的 npm 设置。更新的时候也一样，在前面加上镜像地址（macOS 和 Linux）：

```bash
npm_config_registry=https://registry.npmmirror.com ooomni update
```

- **每次都想走镜像**：运行 `npm config set registry https://registry.npmmirror.com`。这会影响你电脑上所有用 npm 的项目，想改回来就运行 `npm config delete registry`。
- **刚出的新版本**：镜像可能要晚一会儿才有。
- **Node.js 下载慢**：也可以从[镜像](https://npmmirror.com/mirrors/node/)下载，选 20 或更新的版本。

### 提示没有权限

macOS 上看到 `EACCES`，是因为 npm 想写进系统文件夹。不用 `sudo`，让 npm 改放到你自己的文件夹里就行：

```bash
npm config set prefix ~/.npm-global
echo 'export PATH="$HOME/.npm-global/bin:$PATH"' >> ~/.zshrc
```

关掉终端重新打开，再装一次。

目前主要在 macOS 上使用，Windows 和 Linux 还没有完整测试。

## 三个部分

| | 给谁用 | 做什么 |
|---|---|---|
| **Studio** | 你 | 在浏览器里看作品、改内容、做决定 |
| **`ooomni` 命令行** | AI | 找素材、读上下文、写草稿，做到该你决定的地方停下来 |
| **浏览器插件** | 网站和 Studio 之间 | 收藏参考、把作品填进各平台的发布页、带回数据 |

支持的平台：小红书、抖音、B 站、微信公众号、Instagram、YouTube、X。平台会改版，哪个对不上了，欢迎提 issue。

## 让 AI 认识 Ooomni

仓库最外层的 [`SKILL.md`](SKILL.md) 是写给 AI 看的使用说明。运行一次，就会放到这台电脑上各个 AI 工具读得到的地方：

```bash
ooomni skill install
```

| AI 工具 | 放在哪 |
|---|---|
| Claude Code | `~/.claude/skills/ooomni/SKILL.md` |
| Codex、Antigravity | `~/.agents/skills/ooomni/SKILL.md` |
| WorkBuddy | `~/.workbuddy/skills/ooomni/SKILL.md` |

`ooomni init` 会先问你要不要放，`ooomni update` 会一起更新。其他支持 Agent Skills 的工具，把 `SKILL.md` 放进它的 `skills/ooomni/` 文件夹就行。放好后新开一个对话，说「看看我的账号现在该做什么」。

## 上手包

刚装好时素材库是空的。运行一次，就有现成的声音和 Skill：

```bash
ooomni starter
```

- **26 个声音**：4 段配乐、22 个音效，都是 CC0，可以商用。
- **一句话短片**：跟 AI 说「用 quick-film 帮我做一条短片，讲……」，在你电脑上导出 MP4。
- **爆款评定**：发布前给作品打分，指出最该改的两处。

再运行一次就是更新。你改过的不会被覆盖，删掉的不会再放回来。内容都在 [`starter/`](starter)，从 GitHub 下载，约 4 MB。

## 口播

不想自己录，就让 AI 用你的声音念。模型是 Qwen3-TTS，在你电脑上跑，不花钱，也不用联网。现在只支持苹果芯片的 Mac，第一次要下载模型，有两档：8bit 约 3.1 GB，省内存，默认用它；16bit 是没压缩的原版，约 4.5 GB。

1. 在工作台左侧打开「音色」，照着念十几秒，就有了自己的音色。也能用录音文件，或者选自带音色。可以只给一个账号用，也可以公用。
2. 说「给这条作品做口播」。AI 会把稿子拆成一句一行。
3. 先对稿：在工作台打开作品，「创作专区」里有口播。自己改字、调停顿，或者写一句「让 AI 改」。满意了点「定稿」，AI 再念。
4. 再试听：整条听、按段听、一句一句听都行，边听边标：重念、删掉、改写、改停顿。
5. 点「复制给 AI」，它只改你标的那几句。

只克隆自己的声音，或者本人同意过的声音。录音和音色都在你的内容文件夹里。

## 更新

对 AI 说一句「更新 Ooomni」，或者自己运行：

```bash
ooomni update
```

只更新程序，不会动你的内容文件夹。

## 命令

AI 从 `ooomni status` 开始就行，每一层都有 `--help`。

| 命令 | 做什么 |
|---|---|
| `init` | 绑定放内容的文件夹 |
| `account` | 新建、列出账号 |
| `studio` | 在后台打开、停掉、重启工作台 |
| `status` | 每个账号现在有什么要做 |
| `show` | 一条作品的全部资料 |
| `refs` | 找参考、写拆解 |
| `assets` | 找音效、音乐、图片，打标签 |
| `skill` | 看沉淀下来的做法；让 AI 工具认识 Ooomni |
| `research` | 查搜索词、Reddit 和 App Store 评论 |
| `data` | 看各平台的数据、每天新增、哪条最好；`data sync` 让浏览器插件去同步 |
| `forecast` | 发布前猜播放量，之后对答案 |
| `finance` | 记账号的投入和收入 |
| `voice` | 用你的声音念口播稿，不顺的一句一句改 |
| `starter` | 装上手包：能商用的声音，和做短片、给作品打分的 Skill |
| `update` | 更新到最新版，失败会退回旧版 |
| `doctor` | 检查有没有装好 |

想放进自己的命令行工具里，就原样转发参数，并设置这几个环境变量：`OOOMNI_HOME`（内容文件夹）、`OOOMNI_COMMAND`（帮助里显示的命令名）、`OOOMNI_SKILLS`（另外的 Skill 文件夹）。

## 四样东西

- **作品**：每条内容一个文件夹，各平台的版本放在一起。
- **参考**：别人的好作品，和它好在哪。
- **素材**：能反复用的音效、音乐、图片、视频。
- **Skills**：一类作品的完整做法，就是一份 `SKILL.md`。做得好的作品，可以沉淀成新的 skill。

## 东西都存在哪

- **内容文件夹**（你自己选的）：作品、排期、参考、素材、数据、记账，全在里面。备份、搬家只管它就行。
- **`~/.config/ooomni/`**：只记着内容文件夹在哪，还有后台的运行记录。
- **浏览器里**：侧边栏开没开这类界面习惯，和插件最近一次同步的数据副本。删掉不影响内容。
- **开了开机自动打开的话**：`~/Library/LaunchAgents/` 里多一个启动文件，`ooomni studio autostart off` 会删掉它。

## 几条原则

- **内容在你自己电脑上。** 都是普通文件夹和文件，不用注册账号。
- **发布键永远由你按。** 插件只负责填好，不会替你点发布。
- **不绑定某一家 AI。** 能运行命令的 AI 都能用。
- **程序和内容分开。** 内容放在哪个文件夹由你指定，不会混进程序里。

## 接下来

- [ ] Studio「今天」：等你决定的事都在这里
- [ ] AI 做到一半，能停下来等你点头
- [ ] 在 Windows 和 Linux 上完整测试

## 改代码

```bash
git clone https://github.com/Amateur0x1/ooomni.git
cd ooomni
npm install
npm run build        # 打包 Studio 网页
npm link             # 让 ooomni 命令用这份代码
npm test             # 测试
npm run typecheck    # 检查类型
```

`src/` 是命令行，`studio/` 是工作台（`*.mjs` 是后台，`src/` 是网页），`extension/` 是浏览器插件，`demo/` 是录演示视频的脚本（`node demo/record.mjs`，在 Mac 上用，需要 Chrome 和 ffmpeg）。

改动提到 `develop` 分支。攒够一批再从 `develop` 合进 `main`（用 merge commit，不要 squash），合进去才会发新版。

想法和建议欢迎开 issue。

## 许可证

[MIT](LICENSE)

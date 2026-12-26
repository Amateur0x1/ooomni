# Ooomni

**一个人的自媒体工作室：AI 干活，你拍板。**

*A local-first content studio for one person: AI does the work, you make the calls.*

> 🚧 代码正在整理，还没有放上来。这里先写清楚它要做成什么样。

## 为什么做

AI 几分钟就能做出内容，人却还在好几个平台之间复制粘贴：找参考、传素材、填标题、改封面、一个个后台点过去。

Ooomni 想把这条路接起来：

**参考 → 草稿 → 成片 → 发布 → 数据 → 下一条**

## 怎么用

> 代码放上来之后，下面的步骤才能用。现在可以先点 Watch 等更新。

**不用懂编程。** 把下面这段话整个复制，发给能在你电脑上运行命令的 AI（比如 Claude Code、Codex），它会一步步带你装好：

```text
帮我在这台电脑上安装 Ooomni，项目地址：https://github.com/Amateur0x1/ooomni

我可能不懂编程，请用大白话告诉我每一步在做什么。出错了先解释原因，再处理。

1. 先读仓库的 README。如果仓库里还没有 package.json，说明代码还没放出来，直接告诉我，不要继续。
2. 检查有没有 Git 和 Node.js 20 或更新的版本（npm 会跟 Node.js 一起装好）。缺什么先告诉我，我同意了再装。
3. 问我程序放在哪个文件夹，默认是用户目录下的 ooomni，然后用 git clone 下载到那里。
4. 在程序文件夹里依次运行 npm install、npm run build、npm link。不要用 sudo，遇到权限问题先跟我说。
5. 问我内容想放在哪个文件夹，要和程序分开，然后运行 ooomni init <那个文件夹>。已有的文件不要改动或删除。
6. 运行 ooomni studio，告诉我在浏览器里打开哪个网址。
7. 教我安装浏览器插件：打开 chrome://extensions，开启「开发者模式」，点「加载已解压的扩展程序」，选程序文件夹里的 extension。这一步由我来点。
8. 最后运行 ooomni status，确认能用，再告诉我第一步可以做什么。
```

### 需要准备什么

| | 用来做什么 |
|---|---|
| [Node.js](https://nodejs.org/zh-cn) 20 或更新 | 运行 Ooomni。选网站上的 LTS 版本，npm 已经包含在里面 |
| [Git](https://git-scm.com/downloads) | 下载和更新程序 |
| Chrome 浏览器 | 打开 Studio，安装插件 |
| 一个能运行命令的 AI | 帮你安装，也帮你做内容 |

Studio 是一个 React 网页，只在你自己的电脑上运行。你不需要会 React，平时在浏览器里打开就行。

### 自己动手装

```bash
git clone https://github.com/Amateur0x1/ooomni.git
cd ooomni
npm install
npm run build
npm link
ooomni init ~/my-content
ooomni studio
```

目前主要在 macOS 上使用，Windows 和 Linux 还没有完整测试。

## 三个部分

| | 给谁用 | 做什么 |
|---|---|---|
| **Studio** | 你 | 在浏览器里看作品、改内容、做决定 |
| **`ooomni` 命令行** | AI | 找素材、读上下文、写草稿，做到该你决定的地方停下来 |
| **浏览器插件** | 网站和 Studio 之间 | 收藏参考、把作品填进各平台的发布页、带回数据 |

计划支持：小红书、抖音、B 站、微信公众号、Instagram、YouTube、X。

## 四样东西

- **作品**：每条内容一个文件夹，各平台的版本放在一起。
- **参考**：别人的好作品，和它好在哪。
- **素材**：能反复用的音效、音乐、图片、视频。
- **Skills**：一类作品的完整做法，就是一份 `SKILL.md`。做得好的作品，可以沉淀成新的 skill。

## 几条原则

- **内容在你自己电脑上。** 都是普通文件夹和文件，不用注册账号。
- **发布键永远由你按。** 插件只负责填好，不会替你点发布。
- **不绑定某一家 AI。** 能运行命令的 AI 都能用。
- **程序和内容分开。** 内容放在哪个文件夹由你指定，不会混进程序里。

## 进度

- [ ] 整理并放出 Studio、命令行和浏览器插件的代码
- [ ] `ooomni init`：绑定一个本机文件夹
- [ ] `ooomni status` / `show`：让 AI 一条命令看懂现在该做什么
- [ ] Studio「今天」：等你决定的事都在这里
- [ ] Skills 页
- [ ] 按账号看数据

想法和建议欢迎开 issue。

## 许可证

[MIT](LICENSE)

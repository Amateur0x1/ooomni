# Changelog

## [0.1.13](https://github.com/Amateur0x1/ooomni/compare/ooomni-v0.1.12...ooomni-v0.1.13) (2026-12-28)


### Features

* **voice:** voice-over workbench with a voice library ([7e40f4f](https://github.com/Amateur0x1/ooomni/commit/7e40f4fc4e27ef21a02bd6a76ea053f4a05441ac))
* **voice:** voice-over workbench with a voice library ([ce567b2](https://github.com/Amateur0x1/ooomni/commit/ce567b2403422d11fd936a70de5a4e9a9f87871d))

## [0.1.12](https://github.com/Amateur0x1/ooomni/compare/ooomni-v0.1.11...ooomni-v0.1.12) (2026-12-28)


### Features

* **skill:** instruct AI to align video first frame with designed cover ([a911f3a](https://github.com/Amateur0x1/ooomni/commit/a911f3a8444c1e7aa90115f5688e8ae221721388))
* **skill:** 明确要求 AI 将视频自带封面（首帧）与独立封面对齐 ([deed675](https://github.com/Amateur0x1/ooomni/commit/deed675709838066bf3b4883606665c619c675be))

## [0.1.11](https://github.com/Amateur0x1/ooomni/compare/ooomni-v0.1.10...ooomni-v0.1.11) (2026-12-28)


### Bug Fixes

* **bilibili:** wait for buploader SDK and retry video file injection if micro-app drops change ([8051dfe](https://github.com/Amateur0x1/ooomni/commit/8051dfe89dbc58f0b8d4d16411599e8970ad1406))
* **bilibili:** 修复B站投稿页 micro-app 未就绪时视频注入被吞问题 ([7d3de3b](https://github.com/Amateur0x1/ooomni/commit/7d3de3b66fd5e00269901eb85d6f2480afe23fc7))

## [0.1.10](https://github.com/Amateur0x1/ooomni/compare/ooomni-v0.1.9...ooomni-v0.1.10) (2026-12-28)


### Bug Fixes

* **xhs:** prevent schedule date deselection and ensure uploaded cover is active ([8f2ece4](https://github.com/Amateur0x1/ooomni/commit/8f2ece40a4ca487f15e4ea19b0a85135506a109c))
* **xhs:** 修复定时发布反选清空与视频封面未激活问题 ([44aa15a](https://github.com/Amateur0x1/ooomni/commit/44aa15af80306a41677c1be724d3e0236d623674))

## [0.1.9](https://github.com/Amateur0x1/ooomni/compare/ooomni-v0.1.8...ooomni-v0.1.9) (2026-12-27)


### Bug Fixes

* detach stale content-studio listener when extension reloads ([256ed84](https://github.com/Amateur0x1/ooomni/commit/256ed849bffd1219121c19331e362abe1399255f))
* 修复刷新扩展后旧 Studio 页面触发 Extension context invalidated 报错 ([8f541bf](https://github.com/Amateur0x1/ooomni/commit/8f541bf25273c015fceb77b137b394115c6e8e1f))

## [0.1.8](https://github.com/Amateur0x1/ooomni/compare/ooomni-v0.1.7...ooomni-v0.1.8) (2026-12-27)


### Features

* keep the starter pack in this repository ([37a10f7](https://github.com/Amateur0x1/ooomni/commit/37a10f7284b696d133833b0f48858f724121bfd1))
* 上手包，ooomni starter ([479f6e6](https://github.com/Amateur0x1/ooomni/commit/479f6e63286a3cba67feca624370a08bb9a81527))


### Performance Improvements

* leave docs/ out of GitHub's archive ([a94e8c8](https://github.com/Amateur0x1/ooomni/commit/a94e8c8f6ae858e80c1fa575549f915693c1a827))

## [0.1.7](https://github.com/Amateur0x1/ooomni/compare/ooomni-v0.1.6...ooomni-v0.1.7) (2026-12-27)


### Bug Fixes

* visual video cards, no auto-select, and stop leaking feed images into video posts ([389e4e3](https://github.com/Amateur0x1/ooomni/commit/389e4e321925acb1346d3d01b95e6fcd572e90ab))
* 修复剪藏侧边栏误混推荐流图片、假视频报错、默认自动勾选，并为视频增加可视化封面卡片 ([d33c47e](https://github.com/Amateur0x1/ooomni/commit/d33c47ee839ecaa479ef4d9d36b3db3075f58197))

## [0.1.6](https://github.com/Amateur0x1/ooomni/compare/ooomni-v0.1.5...ooomni-v0.1.6) (2026-12-27)


### Features

* creator-friendly clipper UX on feed pages and clean YouTube descriptions ([f962236](https://github.com/Amateur0x1/ooomni/commit/f962236db2f79f88da751174be50f1ce5ab10372))
* 按自媒体逻辑优化剪藏侧边栏（列表页引导 + 去技术黑话 + YouTube 正文清理） ([cd57525](https://github.com/Amateur0x1/ooomni/commit/cd5752515790645ddc014855890c5a564c49ff85))

## [0.1.5](https://github.com/Amateur0x1/ooomni/compare/ooomni-v0.1.4...ooomni-v0.1.5) (2026-12-27)


### Features

* AI 可以用命令行看数据、同步数据 ([71daefe](https://github.com/Amateur0x1/ooomni/commit/71daefe3e0c72526400a9552e742052efc6d96c5))
* first version of Ooomni ([aba1ac8](https://github.com/Amateur0x1/ooomni/commit/aba1ac85c3ab07768b1ec81838452e58285a5685))
* guide new users through first run in the browser ([fc06bf6](https://github.com/Amateur0x1/ooomni/commit/fc06bf6aa787058259d4d05b67e3b26e609d88eb))
* guide new users through first run in the browser ([ea3faa1](https://github.com/Amateur0x1/ooomni/commit/ea3faa11492783e7745e2759c0996ce044c96877))
* install and update from npm ([1b37cde](https://github.com/Amateur0x1/ooomni/commit/1b37cdec18941289b243d4633a8631fcfbe4ce7e))
* install and update from npm ([5d91059](https://github.com/Amateur0x1/ooomni/commit/5d910599387d2a2aee89b5e8be10d68b1cab38e8))
* let AI read and sync post data from the command line ([8e4b4c3](https://github.com/Amateur0x1/ooomni/commit/8e4b4c328daca9894f198b26683033d024fe25fd))
* rework the analytics dashboard layout ([22e5d23](https://github.com/Amateur0x1/ooomni/commit/22e5d234a7c78ad0191411c1228cbec9f02a9648))
* show results by day ([8dea3d5](https://github.com/Amateur0x1/ooomni/commit/8dea3d592701edf54e7b54cc8abae8b1fdecacc5))
* show the Star and contact buttons in the sidebar ([2e140bb](https://github.com/Amateur0x1/ooomni/commit/2e140bb78721f494e9a6a37ea60620498514da49))
* show the Star and contact buttons in the sidebar ([d0f6665](https://github.com/Amateur0x1/ooomni/commit/d0f6665d47a2f5d541ae37d63d79dba9e2ab06f0))
* teach AI tools to use Ooomni ([0325e3f](https://github.com/Amateur0x1/ooomni/commit/0325e3fea978b0fa62a8965ca498d810ac1d3871))
* teach AI tools to use Ooomni with one SKILL.md ([73d815e](https://github.com/Amateur0x1/ooomni/commit/73d815eef2000ada990668891da7cfeeb02251d4))
* 数据页支持按日看 ([83c4ef9](https://github.com/Amateur0x1/ooomni/commit/83c4ef98d5be3764955c931ab832149edb923466))
* 数据页重新排版 ([60d9ca3](https://github.com/Amateur0x1/ooomni/commit/60d9ca3cdfdd1ae636741034c828ad307786a1dd))


### Bug Fixes

* bring back the title card of the demo video ([e6f5da2](https://github.com/Amateur0x1/ooomni/commit/e6f5da23e97882c32e78b14af459d4503d0c0e23))
* demo video title card and playback ([b89f5f7](https://github.com/Amateur0x1/ooomni/commit/b89f5f73257f6b2ce2c87bbc7fcb2bab15360574))
* support X DOM without data-testid, quote tweets, and X Articles ([3dfc210](https://github.com/Amateur0x1/ooomni/commit/3dfc210833c5f51cde28ee7e16f17364688009c3))
* tell sooner that the browser extension is missing ([68354f4](https://github.com/Amateur0x1/ooomni/commit/68354f41cb419de3fdc142097b39d62bdff3b81d))
* upload Douyin vertical and horizontal covers to the right input ([13d9b1d](https://github.com/Amateur0x1/ooomni/commit/13d9b1d5bfa09fd9b10959a6dbfde4e4f84d9912))
* wait for Bilibili tag validation and harden XHS AI declaration selection ([cb34120](https://github.com/Amateur0x1/ooomni/commit/cb341203e7d4b9d2a5d0c43822ac7efb1c047e60))
* 修复 B站慢网标签校验阻塞与小红书 AI 声明误选 ([0fc5159](https://github.com/Amateur0x1/ooomni/commit/0fc5159719d19879f2787bf55432652d9dea3ba0))
* 修复 X 改版移除 data-testid 导致抓不到正文/数据及支持 X 长文 ([37f1eda](https://github.com/Amateur0x1/ooomni/commit/37f1eda8f7800dfde76cfdac6d2de26f1a6f005e))
* 修复抖音发布页封面上传误入 AI 参考图并支持横竖双封面 ([93c0083](https://github.com/Amateur0x1/ooomni/commit/93c00836c90e0a4e45feec08fd9ee06db177f310))

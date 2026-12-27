# 上手包

`ooomni starter` 会把这里的 `audio/` 和 `skills/` 放进用户的内容文件夹。改了这里，合并到 main，用户再运行一次就能拿到，不用发新版。

![一句话短片的五种画面](quick-film.jpg)

| | 是什么 | 怎么用 |
|---|---|---|
| 26 个声音 | 4 段配乐，22 个音效，都是 CC0，可以商用。[清单和出处](SOUNDS.md) | 跟 AI 说「找个轻一点的弹出声」 |
| 一句话短片 `quick-film` | 光线、大字、卡片、截图，自动配乐和音效，在你电脑上导出 MP4 | 「用 quick-film 帮我做一条短片，讲……」 |
| 爆款评定 `hit-check` | 发布前打分，指出最拖后腿的两处，给出改好的标题 | 「用 hit-check 看看这条」 |

加声音：文件放进 `audio/`，在 `catalog.json` 里写好标签、出处和许可，再加进 `SOUNDS.md`。只收 CC0。`npm test` 会核对。

声音是 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)，代码和 Skill 跟仓库一样是 MIT。

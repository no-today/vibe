# 怎么改、怎么上线

## 常见改动

| 想改什么 | 改哪里 |
|---|---|
| 某个时刻的颜色 | `scene/palette.js` 的 `KEYS` |
| 云的位置和大小 | `scene/clouds.js` 的 `blobs()` |
| 列车多久来一趟 | `main.js` 的 `tick()`，搜 `trainAt = time +` |
| 她多久扶一次帽子 | `scene/actors.js` 的 `Her`，搜 `r < .30` |
| 衣服、帽子的颜色 | `shaders/mesh.js` 的 `meshF`，搜 `vM < 6.15` 那几行 |
| 环境声的时段和频率 | `audio.js` 的 `LIFE` |
| 打开时停在几点 | `main.js` 的 `LAND` |
| 事件多久后变稀、稀多少 | `main.js` 的 `tick()`，搜 `rare` |
| 多久没人碰就回到此刻 | `main.js` 的 `HOME` |
| 时间流逝的快慢 | `main.js` 的 `FLOW` 和 `pace()` |

改了 js 或 css 不用动版本号：`index.html` 里固定写 `?v=dev`，`worker/` 在返回首页时换成当次部署的版本号，老访客就不会拿到缓存。新加的脚本也照写 `?v=dev`，离线缓存靠它认文件。

## 加一首曲子

1. 转成 `.m4a`，统一到 -19 LUFS，放进 `music/`。
2. 在 `music/list.js`（或只留在本机、不进仓库的 `music/list.local.js`）加一行：

```js
{ from: 16, to: 19.7, file: '作者 - 曲名.m4a' },
```

`from`、`to` 是小时，19.7 就是 19:42；`from` 比 `to` 大表示跨过午夜。文件名会直接显示在页面上。

音频和 `music/list.local.js` 都不进代码仓库，线上读的是 R2 桶 `notoday` 的 `vibe/music/`，提交代码不会更新它们。加歌或改曲目表后要单独上传，先传音频，再传曲目表：

```sh
npx wrangler r2 object put "notoday/vibe/music/作者 - 曲名.m4a" --file "music/作者 - 曲名.m4a" --content-type audio/mp4 --remote
npx wrangler r2 object put notoday/vibe/music/list.js --file music/list.local.js --content-type text/javascript --remote
```

本机 `npx wrangler dev` 读的是 `music/` 文件夹。部署自己的版本时，把 `wrangler.jsonc` 里的桶换成自己的，或删掉 `r2_buckets` 那行，直接用文件夹里的曲子。

## 改完看哪里

- 至少看这五个时刻：`?t=5.3`、`?t=12`、`?t=14&rain=24`、`?t=18.45`、`?t=21`。
- 动云的时候还要看拖动后的构图。`?t=` 会把云固定住；临时把 `view()` 里 `drift` 那行的 `LAND` 换成 `18.45`，就是真实拖到那一刻的样子。看完改回来。
- 再看一眼手机尺寸。竖屏的构图是单独调的：云塔拔高，银河抬高。

## 装到主屏幕后的顶部颜色

状态栏后面那层渐变是 iOS 自己铺的，颜色取自网页底色，所以底色必须始终等于天顶的颜色：

- `main.js` 的 `showTime()` 每过 5 分钟（画面里的时间）算一次天顶色，同时写进 `theme-color` 和 CSS 变量 `--top`。
- `style.css` 里 `html, body` 的 `background-color` 用 `--top`。渐变图只能写在 `background-image`，写成 `background:` 会把底色冲掉，顶部又变白。

本机的 iOS 18 模拟器没用来验证过这一点，改完要在真机上看。

底部偶尔露出一条底色，推测是 iOS 把 `100dvh` 算矮了，画布没铺满。所以装到主屏幕后改用 `100vh`（`style.css` 里 `display-mode` 那段）；点按位置也按画布高度算，不用 `innerHeight`。

## 上线

```sh
npx wrangler deploy
```

站点在 Cloudflare 上，Worker 名为 `vibe`，地址 `vibe.notoday.dev`。哪些文件会上传，由 `.assetsignore` 的白名单决定：默认全部不传，只放行页面文件、分享图、图标、`scene/` 和 `shaders/` 里的 `.js`，以及 `music/` 里的成品。这份文档不会上线。

刚部署完有时还会拿到旧文件，等十几秒再看。

根域名 `notoday.dev` 是首页（一片星空），在 `../notoday.dev/`，只用链接指到这里。地址加 `?embed` 会去掉控件、并把天顶色告诉外层页面，供别的网页嵌入，首页没有用它。

## 换分享图

`card.jpg` 是 1200×630 的截图，现在用 21:00 的夜景。换图后把 `index.html` 里 `og:image` 的 `?v=` 加一。聊天软件有自己的缓存，可能过一阵才更新。

## 打不开时会怎样

| 情况 | 表现 |
|---|---|
| 断网，但以前打开过 | 页面照常（`sw.js` 存了一份），没有音乐，环境声还在 |
| 浏览器不支持 WebGL2，或缺少浮点渲染 | 显示一片渐变的黄昏天空，链接仍可用 |
| 某首曲子加载失败 | 跳过；全部失败就只留环境声 |
| 显卡中途断开 | 恢复后自动刷新页面 |

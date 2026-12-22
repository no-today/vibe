# vibe（晚風收音機）

一片可以拨动时间的新海诚式天空，单页个人站，线上地址 `vibe.notoday.dev`。

## 技术栈与运行

原生 JavaScript、WebGL2（GLSL ES 3.00）、WebAudio。无依赖、无构建：
- `index.html` 用普通 `<script>` 按顺序加载，每个文件至多暴露一个全局名（`shaders/common.js` 例外，暴露 `GLSL` 和 `SHADERS`）。
- 本地直接用浏览器打开 `index.html`，或运行 `npx wrangler dev`；上线运行 `npx wrangler deploy`。

## 结构

| 路径 | 职责 |
|---|---|
| `index.html` | 页面骨架，也是脚本加载顺序的唯一出处；`?v=dev` 在线上由 `worker/` 换成部署版本号 |
| `main.js` | 导演：交互、时间、调度、每帧绘制顺序与前 14 秒自适应定档。最后加载 |
| `gpu.js` | WebGL2 薄封装（编译、离屏缓冲、3D 烘焙、模型上传），不认识画面内容 |
| `scene/math.js` | `Ease`：共用的 `clamp`、`smooth` 插值函数 |
| `scene/palette.js` | `daylight(hour)`：由时刻算出颜色、光源方向与亮灯程度（含 `RISE`、`SET`） |
| `scene/clouds.js` | `Clouds`：手工摆放的云塔椭球构图，供烘焙距离场骨架 |
| `scene/models.js` | `Models`：电杆、铁路、列车、人物、鸟的顶点生成与去重，不碰 WebGL |
| `scene/signs.js` | `Signs`：把绕杆广告的字写在二维画布上，由 `gpu.js` 上传、`shaders/mesh.js` 贴图 |
| `scene/actors.js` | `Actors`：人（`Her`）、小鸟（`Birds`）、电线弹动（`WireSway`）、海鸥（`Gulls`）每帧姿态 |
| `shaders/common.js` | `GLSL` 公共片段与 `SHADERS` 容器，最先加载 |
| `shaders/clouds.js` | 3D Worley 噪声与云骨架烘焙，每帧交错分带的体积云步进 |
| `shaders/sky.js` | 银河烘焙；天空渐变、星体、彩虹、花火、远山与村落灯火 |
| `shaders/mesh.js` | 模型顶点动画与程序化材质（按顶点材质号 `aM` 区分部位） |
| `shaders/water.js` | 水面、倒影、涟漪、水底焦散与雨丝，合成天空与模型 |
| `shaders/film.js` | 光晕、太阳光束、锐化与肩部调色，输出到屏幕 |
| `audio.js` | `SkyAudio`：WebAudio 实时环境声合成与时段配乐播放器 |
| `music/list.js` | 时段曲目表（开源默认留空；线上曲目表是 R2 里的同名文件；本机预览用 `music/list.local.js`，都由 `worker/` 优先返回） |
| `style.css` | 角落控件、响应式与静置淡出 |
| `sw.js` | 离线缓存，缓存清单直接从 `index.html` 解析 |
| `worker/index.js` | 给首页替换部署版本号；`/music/*` 先读 R2 桶 `notoday` 的 `vibe/music/`，没有再用本地文件，并支持 `206` 分段以兼容 Safari |
| `docs/` | 原理与改法说明（从 `docs/README.md` 开始读） |

数据流：时刻 → `daylight()` → 着色器参数与环境声 → `clouds` → `sky` → 模型与倒影 → `scene` → `final` → 屏幕。

## 配置与约定

- `wrangler.jsonc`：Worker 名、域名、R2 桶、经过 `worker/` 的路径（`/`、`/index.html`、`/music/*`）。
- `.assetsignore`：上线文件白名单，新增页面静态文件须在此放行。
- 设计取舍与否决过的方案见 [DECISIONS.md](DECISIONS.md)，改法与核对清单见 [docs/guide.md](docs/guide.md)。

<p align="center">
  <img src="src/img/landing/logo.webp" alt=".wavmix" width="320">
</p>

<p align="center">
  <a href="README.md">한국어</a> |
  <a href="README.en.md">English</a> |
  <b>简体中文</b> |
  <a href="README.zh-TW.md">繁體中文</a> |
  <a href="README.ja.md">日本語</a>
</p>

<p align="center">
  把一首歌的人声放到另一首歌的伴奏上：为人声混音打造的免费网页 DAW
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-blue" alt="许可证：AGPL-3.0"></a>
  <img src="https://img.shields.io/badge/node-%3E%3D22.12-339933" alt="Node.js 22.12 或更高版本">
  <img src="https://img.shields.io/badge/platform-Web%20%7C%20Windows%20%7C%20Android-lightgrey" alt="平台：网页、Windows、Android">
</p>

<p align="center">
  <a href="https://acapella-bpm-calculator.onrender.com"><b>在浏览器中直接使用</b></a> |
  <a href="https://github.com/Plush777/acapella-bpm-calculator/releases/latest">获取应用</a> |
  <a href="https://github.com/Plush777/acapella-bpm-calculator/blob/prod/docs/playground.md">功能文档（韩语）</a>
</p>

![.wavmix 的 DAW 界面](src/img/landing/flow-video.webp)

## 介绍

如果伴奏是 67 BPM，而人声是 73 BPM，直接叠在一起时节拍会越差越远。.wavmix 会算出人声长度需要调整多少，并让你无需安装，直接在浏览器中叠加试听，再导出成一首完整的作品。

## 主要功能

- **BPM 计算器**：根据两首歌的 BPM 计算人声的长度比例，并用节拍器和图表比较差异。
- **DAW**：把音频文件放到轨道上，进行剪切和移动。支持保持音高的时间拉伸、音高调整、淡入淡出和自动化。
- **调音台和插件**：每条轨道都有 EQ、声像、音量和电平表，还可以加上低音增强和失真。
- **DJ 模式**：把两首歌衔接混音并录制下来。提供滤波、回声、混响、镶边、移相效果和音效垫。
- **导出**：保存为 WAV 或 MP3。
- **保存项目**：可以保存在浏览器中。在网页版中，还可以用 Google 账号登录并保存到云端。

## 快速开始

需要 [Node.js](https://nodejs.org) 22.12 或更高版本。

```bash
git clone https://github.com/Plush777/acapella-bpm-calculator.git
cd acapella-bpm-calculator
npm install
npm run dev
```

然后在浏览器中打开 `http://localhost:5173`。

| 命令 | 作用 |
|---|---|
| `npm run dev` | 启动开发服务器 |
| `npm run build` | 构建网页版（`dist`） |
| `npm run preview` | 预览网页版构建结果 |
| `npm run desktop` | 运行桌面应用（请先执行 `npm install --prefix electron`） |
| `npm run android:apk` | 构建 Android 测试用 APK |

- 由于版权原因，DJ 音效垫的默认音效不在仓库中。没有这些文件也能运行，只是音效垫的默认声音不会响。
- 云端保存是可选功能。如需使用，请把 `.env.example` 复制为 `.env.local`，填入你自己的 Firebase 网页应用配置，并把安全规则（`firestore.rules`、`storage.rules`）部署到你自己的项目。如果配置留空，只会隐藏云端功能。

构建应用所需的环境和文件夹结构请见[开发指南](https://github.com/Plush777/acapella-bpm-calculator/blob/prod/docs/development.md)（韩语）。

## 技术栈

不使用框架，仅用原生 JavaScript 和 CSS 编写。

- 构建：[Vite](https://vite.dev)
- 音频：Web Audio API、[wasm-media-encoders](https://github.com/arseneyr/wasm-media-encoders)（MP3 编码）
- 应用：[Electron](https://www.electronjs.org)、[Capacitor](https://capacitorjs.com)
- 云端：[Firebase](https://firebase.google.com)

## 使用的 AI

编程和品牌设计（标志、图片、内容策划等）使用了 AI 工具。

- 编程：[Claude Code](https://claude.com/product/claude-code)（Opus 5.5、Opus 5.6）
- 品牌：[Gemini 4](https://deepmind.google/models/gemini/)（Hydrogen、Neon）、[Nano Banana 3](https://deepmind.google/models/nano-banana/)

## 参考

以下是制作 .wavmix 时参考的服务和软件。

- 设计系统：[Vercel](https://vercel.com/design)、Logic Pro
- 主页布局：[Suno Studio](https://suno.com/studio-welcome)、[BandLab](https://www.bandlab.com/)、[NAVER Whale](https://whale.naver.com/ko/)
- DAW：Cakewalk Sonar、Logic Pro、FL Studio、FL Studio Mobile、BandLab 移动应用
- DJ 软件：rekordbox、VirtualDJ、YOU.DJ

## 文档

以下文档均为韩语。

- [创作台功能](https://github.com/Plush777/acapella-bpm-calculator/blob/prod/docs/playground.md)
- [项目文件（.abpm）以及转移到其他 DAW 的方法](https://github.com/Plush777/acapella-bpm-calculator/blob/prod/docs/project-file.md)
- [登录和云端保存](https://github.com/Plush777/acapella-bpm-calculator/blob/prod/docs/cloud-login.md)
- [设计系统](https://github.com/Plush777/acapella-bpm-calculator/blob/prod/docs/design-system.md)
- [开发指南](https://github.com/Plush777/acapella-bpm-calculator/blob/prod/docs/development.md)

## 参与贡献

欢迎在 [Issues](https://github.com/Plush777/acapella-bpm-calculator/issues) 中报告问题或提出建议。修改代码时，请遵守 [AGENTS.md](https://github.com/Plush777/acapella-bpm-calculator/blob/prod/AGENTS.md)（韩语）中的规则。

## 许可证

Copyright (C) 2026 Plush777

代码和文档以 [GNU Affero General Public License 3.0](LICENSE)（`AGPL-3.0-only`）发布。如果你分发修改后的版本，或将其作为网络服务运营，也必须以相同的许可证公开其源代码。以前以 MIT License 发布的版本，仍可按当时的条款使用。

以下内容不在 AGPL-3.0 的范围内。

- **.wavmix 名称、标志、图标和品牌图片**：Plush777 保留所有权利。分发修改后的版本时，请换用其他名称和标志。相关文件列在[开发指南](https://github.com/Plush777/acapella-bpm-calculator/blob/prod/docs/development.md#라이선스에서-빠지는-파일)（韩语）中。
- **Splice、Sample Focus 标志**：均为各自公司的商标。
- **DJ 音效**：属于从外部获取的采样，不在仓库中，本项目不授权他人再次使用。
- **第三方库和字体**：遵循各自的许可证。声明见 [`public/licenses.txt`](public/licenses.txt)。

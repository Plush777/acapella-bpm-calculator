<p align="center">
  <img src="src/img/landing/logo.webp" alt=".wavmix" width="320">
</p>

<p align="center">
  <a href="README.md">한국어</a> |
  <a href="README.en.md">English</a> |
  <a href="README.zh-CN.md">简体中文</a> |
  <b>繁體中文</b> |
  <a href="README.ja.md">日本語</a>
</p>

<p align="center">
  把一首歌的人聲放到另一首歌的伴奏上：為人聲混音打造的免費網頁 DAW
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-blue" alt="授權條款：AGPL-3.0"></a>
  <img src="https://img.shields.io/badge/node-%3E%3D22.12-339933" alt="Node.js 22.12 以上版本">
  <img src="https://img.shields.io/badge/platform-Web%20%7C%20Windows%20%7C%20Android-lightgrey" alt="平台：網頁、Windows、Android">
</p>

<p align="center">
  <a href="https://acapella-bpm-calculator.onrender.com"><b>在瀏覽器中直接使用</b></a> |
  <a href="https://github.com/Plush777/acapella-bpm-calculator/releases/latest">取得應用程式</a> |
  <a href="https://github.com/Plush777/acapella-bpm-calculator/blob/prod/docs/playground.md">功能文件（韓文）</a>
</p>

![.wavmix 的 DAW 畫面](src/img/landing/flow-video.webp)

## 介紹

如果伴奏是 67 BPM，而人聲是 73 BPM，直接疊在一起時節拍會越差越遠。.wavmix 會算出人聲長度需要調整多少，並讓你不用安裝，直接在瀏覽器中疊加試聽，再匯出成一首完整的作品。

## 主要功能

- **BPM 計算機**：根據兩首歌的 BPM 計算人聲的長度比例，並用節拍器和圖表比較差異。
- **DAW**：把音訊檔放到軌道上，進行剪切和移動。支援維持音高的時間伸縮、音高調整、淡入淡出和自動化。
- **混音台和外掛程式**：每條軌道都有 EQ、聲像、音量和電平表，還可以加上低音增強和失真。
- **DJ 模式**：把兩首歌銜接混音並錄製下來。提供濾波、回音、殘響、鑲邊、相位效果和音效打擊墊。
- **匯出**：儲存為 WAV 或 MP3。
- **儲存專案**：可以儲存在瀏覽器中。在網頁版中，還可以用 Google 帳號登入並儲存到雲端。

## 快速開始

需要 [Node.js](https://nodejs.org) 22.12 以上版本。

```bash
git clone https://github.com/Plush777/acapella-bpm-calculator.git
cd acapella-bpm-calculator
npm install
npm run dev
```

接著在瀏覽器中開啟 `http://localhost:5173`。

| 指令 | 用途 |
|---|---|
| `npm run dev` | 啟動開發伺服器 |
| `npm run build` | 建置網頁版（`dist`） |
| `npm run preview` | 預覽網頁版建置結果 |
| `npm run desktop` | 執行桌面應用程式（請先執行 `npm install --prefix electron`） |
| `npm run android:apk` | 建置 Android 測試用 APK |

- 基於著作權考量，DJ 音效打擊墊的預設音效不在儲存庫中。沒有這些檔案也能執行，只是打擊墊的預設聲音不會響。
- 雲端儲存是選用功能。如需使用，請把 `.env.example` 複製為 `.env.local`，填入你自己的 Firebase 網頁應用程式設定，並把安全性規則（`firestore.rules`、`storage.rules`）部署到你自己的專案。如果設定留空，只會隱藏雲端功能。

建置應用程式所需的環境和資料夾結構請見[開發指南](https://github.com/Plush777/acapella-bpm-calculator/blob/prod/docs/development.md)（韓文）。

## 技術堆疊

不使用框架，僅用原生 JavaScript 和 CSS 撰寫。

- 建置：[Vite](https://vite.dev)
- 音訊：Web Audio API、[wasm-media-encoders](https://github.com/arseneyr/wasm-media-encoders)（MP3 編碼）
- 應用程式：[Electron](https://www.electronjs.org)、[Capacitor](https://capacitorjs.com)
- 雲端：[Firebase](https://firebase.google.com)

## 使用的 AI

程式開發和品牌設計（標誌、圖片、內容企劃等）使用了 AI 工具。

- 程式開發：[Claude Code](https://claude.com/product/claude-code)（Opus 5.5、Opus 5.6）
- 品牌：[Gemini 4](https://deepmind.google/models/gemini/)（Hydrogen、Neon）、[Nano Banana 3](https://deepmind.google/models/nano-banana/)

## 參考

以下是製作 .wavmix 時參考的服務和軟體。

- 設計系統：[Vercel](https://vercel.com/design)、Logic Pro
- 首頁版面：[Suno Studio](https://suno.com/studio-welcome)、[BandLab](https://www.bandlab.com/)、[NAVER Whale](https://whale.naver.com/ko/)
- DAW：Cakewalk Sonar、Logic Pro、FL Studio、FL Studio Mobile、BandLab 行動應用程式
- DJ 軟體：rekordbox、VirtualDJ、YOU.DJ

## 文件

以下文件皆為韓文。

- [創作台功能](https://github.com/Plush777/acapella-bpm-calculator/blob/prod/docs/playground.md)
- [專案檔（.abpm）以及轉移到其他 DAW 的方法](https://github.com/Plush777/acapella-bpm-calculator/blob/prod/docs/project-file.md)
- [登入和雲端儲存](https://github.com/Plush777/acapella-bpm-calculator/blob/prod/docs/cloud-login.md)
- [設計系統](https://github.com/Plush777/acapella-bpm-calculator/blob/prod/docs/design-system.md)
- [開發指南](https://github.com/Plush777/acapella-bpm-calculator/blob/prod/docs/development.md)

## 參與貢獻

歡迎在 [Issues](https://github.com/Plush777/acapella-bpm-calculator/issues) 中回報問題或提出建議。修改程式碼時，請遵守 [AGENTS.md](https://github.com/Plush777/acapella-bpm-calculator/blob/prod/AGENTS.md)（韓文）中的規則。

## 授權條款

Copyright (C) 2026 Plush777

程式碼和文件以 [GNU Affero General Public License 3.0](LICENSE)（`AGPL-3.0-only`）釋出。如果你散布修改後的版本，或將其作為網路服務營運，也必須以相同的授權條款公開其原始碼。以前以 MIT License 釋出的版本，仍可依當時的條款使用。

以下內容不在 AGPL-3.0 的範圍內。

- **.wavmix 名稱、標誌、圖示和品牌圖片**：Plush777 保留所有權利。散布修改後的版本時，請換用其他名稱和標誌。相關檔案列在[開發指南](https://github.com/Plush777/acapella-bpm-calculator/blob/prod/docs/development.md#라이선스에서-빠지는-파일)（韓文）中。
- **Splice、Sample Focus 標誌**：皆為各自公司的商標。
- **DJ 音效**：屬於從外部取得的取樣，不在儲存庫中，本專案不授權他人再次使用。
- **第三方函式庫和字型**：遵循各自的授權條款。聲明請見 [`public/licenses.txt`](public/licenses.txt)。

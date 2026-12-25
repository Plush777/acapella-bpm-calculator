<p align="center">
  <img src="src/img/landing/logo.webp" alt=".wavmix" width="320">
</p>

<p align="center">
  <a href="README.md">한국어</a> |
  <a href="README.en.md">English</a> |
  <a href="README.zh-CN.md">简体中文</a> |
  <a href="README.zh-TW.md">繁體中文</a> |
  <b>日本語</b>
</p>

<p align="center">
  ある曲のボーカルを別の曲のビートに乗せる、アカペラリミックスのための無料Web DAW
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-blue" alt="ライセンス: AGPL-3.0"></a>
  <img src="https://img.shields.io/badge/node-%3E%3D22.12-339933" alt="Node.js 22.12以上">
  <img src="https://img.shields.io/badge/platform-Web%20%7C%20Windows%20%7C%20Android-lightgrey" alt="プラットフォーム: Web、Windows、Android">
</p>

<p align="center">
  <a href="https://acapella-bpm-calculator.onrender.com"><b>ブラウザですぐに使う</b></a> |
  <a href="https://github.com/Plush777/acapella-bpm-calculator/releases/latest">アプリを入手</a> |
  <a href="https://github.com/Plush777/acapella-bpm-calculator/blob/prod/docs/playground.md">機能ドキュメント(韓国語)</a>
</p>

![.wavmixのDAW画面](src/img/landing/flow-video.webp)

## 紹介

ビートが67 BPMでアカペラが73 BPMの場合、そのまま重ねるとタイミングが少しずつずれていきます。.wavmixは、アカペラの長さをどれだけ調整すればいいかを計算し、インストールなしでブラウザ上ですぐに重ねて聴き、曲として書き出せるようにします。

## 主な機能

- **BPM計算機**: 2曲のBPMからアカペラの長さの比率を計算し、メトロノームとグラフで違いを比べられます。
- **DAW**: 音声ファイルをトラックに置き、切ったり動かしたりできます。音の高さを保つタイムストレッチ、ピッチ調整、フェード、オートメーションに対応しています。
- **コンソールとプラグイン**: トラックごとにEQ、パン、音量、メーターがあり、ベースブースターとディストーションをかけられます。
- **DJモード**: 2曲をつなげてミックスし、録音します。フィルター、エコー、リバーブ、フランジャー、フェイザーと効果音パッドがあります。
- **書き出し**: WAVとMP3で保存します。
- **プロジェクトの保存**: ブラウザに保存できます。Web版ではGoogleアカウントでログインして、クラウドにも保存できます。

## はじめかた

[Node.js](https://nodejs.org) 22.12以上が必要です。

```bash
git clone https://github.com/Plush777/acapella-bpm-calculator.git
cd acapella-bpm-calculator
npm install
npm run dev
```

ブラウザで`http://localhost:5173`を開きます。

| コマンド | 内容 |
|---|---|
| `npm run dev` | 開発サーバーを起動 |
| `npm run build` | Web用にビルド (`dist`) |
| `npm run preview` | Web用ビルドをプレビュー |
| `npm run desktop` | デスクトップアプリを起動 (先に`npm install --prefix electron`) |
| `npm run android:apk` | Androidのテスト用APKをビルド |

- DJパッドの標準の効果音は、著作権のためリポジトリに含まれていません。なくても動作し、パッドの標準の音だけが鳴りません。
- クラウド保存は任意です。使う場合は`.env.example`を`.env.local`にコピーしてご自身のFirebase Webアプリの設定を入れ、セキュリティルール(`firestore.rules`、`storage.rules`)もご自身のプロジェクトにデプロイします。設定を空のままにすると、クラウド機能だけが非表示になります。

アプリのビルドに必要なものとフォルダー構成は[開発ガイド](https://github.com/Plush777/acapella-bpm-calculator/blob/prod/docs/development.md)(韓国語)にあります。

## 技術スタック

フレームワークを使わず、素のJavaScriptとCSSで作っています。

- ビルド: [Vite](https://vite.dev)
- オーディオ: Web Audio API、[wasm-media-encoders](https://github.com/arseneyr/wasm-media-encoders)(MP3変換)
- アプリ: [Electron](https://www.electronjs.org)、[Capacitor](https://capacitorjs.com)
- クラウド: [Firebase](https://firebase.google.com)

## 使用したAI

コーディングとブランディングデザイン(ロゴ、画像、内容の企画など)にAIツールを使用しました。

- コーディング: [Claude Code](https://claude.com/product/claude-code)(Opus 5.5、Opus 5.6)
- ブランディング: [Gemini 4](https://deepmind.google/models/gemini/)(Hydrogen、Neon)、[Nano Banana 3](https://deepmind.google/models/nano-banana/)

## 参考

.wavmixを作るときに参考にしたサービスとソフトウェアです。

- デザインシステム: [Vercel](https://vercel.com/design)、Logic Pro
- メインページのレイアウト: [Suno Studio](https://suno.com/studio-welcome)、[BandLab](https://www.bandlab.com/)、[NAVER Whale](https://whale.naver.com/ko/)
- DAW: Cakewalk Sonar、Logic Pro、FL Studio、FL Studio Mobile、BandLabモバイルアプリ
- DJソフトウェア: rekordbox、VirtualDJ、YOU.DJ

## ドキュメント

ドキュメントは韓国語で書かれています。

- [プレイグラウンドの機能](https://github.com/Plush777/acapella-bpm-calculator/blob/prod/docs/playground.md)
- [プロジェクトファイル(.abpm)と他のDAWへの移し方](https://github.com/Plush777/acapella-bpm-calculator/blob/prod/docs/project-file.md)
- [ログインとクラウド保存](https://github.com/Plush777/acapella-bpm-calculator/blob/prod/docs/cloud-login.md)
- [デザインシステム](https://github.com/Plush777/acapella-bpm-calculator/blob/prod/docs/design-system.md)
- [開発ガイド](https://github.com/Plush777/acapella-bpm-calculator/blob/prod/docs/development.md)

## コントリビュート

不具合の報告や提案は[Issues](https://github.com/Plush777/acapella-bpm-calculator/issues)にお寄せください。コードを変更するときは[AGENTS.md](https://github.com/Plush777/acapella-bpm-calculator/blob/prod/AGENTS.md)(韓国語)のルールに従ってください。

## ライセンス

Copyright (C) 2026 Plush777

コードとドキュメントは[GNU Affero General Public License 3.0](LICENSE)(`AGPL-3.0-only`)で公開しています。変更したものを配布したりWebサービスとして運営したりする場合は、そのソースも同じライセンスで公開する必要があります。MIT Licenseで公開していた以前のバージョンは、当時の条件のまま利用できます。

次のものはAGPL-3.0の対象外です。

- **.wavmixの名称、ロゴ、アイコン、ブランド画像**: すべての権利はPlush777が保有します。変更版を配布するときは、別の名称とロゴに変えてください。該当するファイルは[開発ガイド](https://github.com/Plush777/acapella-bpm-calculator/blob/prod/docs/development.md#라이선스에서-빠지는-파일)(韓国語)にあります。
- **Splice、Sample Focusのロゴ**: 各社の商標です。
- **DJ効果音**: 外部から入手したサンプルのためリポジトリには含まれておらず、このプロジェクトは再利用を許可しません。
- **外部ライブラリとフォント**: それぞれのライセンスに従います。表示は[`public/licenses.txt`](public/licenses.txt)にあります。

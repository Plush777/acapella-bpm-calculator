<p align="center">
  <img src="src/img/landing/logo.webp" alt=".wavmix" width="320">
</p>

<p align="center">
  <a href="README.md">한국어</a> |
  <b>English</b> |
  <a href="README.zh-CN.md">简体中文</a> |
  <a href="README.zh-TW.md">繁體中文</a> |
  <a href="README.ja.md">日本語</a>
</p>

<p align="center">
  A free web DAW for acapella remixes: put the vocals of one song on the beat of another
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-blue" alt="License: AGPL-3.0"></a>
  <img src="https://img.shields.io/badge/node-%3E%3D22.12-339933" alt="Node.js 22.12 or later">
  <img src="https://img.shields.io/badge/platform-Web%20%7C%20Windows%20%7C%20Android-lightgrey" alt="Platforms: Web, Windows, Android">
</p>

<p align="center">
  <a href="https://acapella-bpm-calculator.onrender.com"><b>Open in your browser</b></a> |
  <a href="https://github.com/Plush777/acapella-bpm-calculator/releases/latest">Get the app</a> |
  <a href="https://github.com/Plush777/acapella-bpm-calculator/blob/prod/docs/playground.md">Feature docs (Korean)</a>
</p>

![The .wavmix DAW](src/img/landing/flow-video.webp)

## About

If the beat is 67 BPM and the acapella is 73 BPM, simply layering them makes the timing drift further and further apart. .wavmix works out how much to adjust the length of the acapella, then lets you layer the two, listen, and export the result as a track, right in your browser with nothing to install.

## Features

- **BPM calculator**: Works out the length ratio for the acapella from the BPMs of both songs, and lets you compare the difference with a metronome and a graph.
- **DAW**: Place audio files on tracks, then cut and move them. Supports time stretching that keeps the pitch, pitch shifting, fades, and automation.
- **Console and plugins**: Every track has EQ, pan, volume, and a meter, and you can add a bass booster or distortion.
- **DJ mode**: Mix from one song into another and record it. Includes filter, echo, reverb, flanger, phaser, and sound effect pads.
- **Export**: Save as WAV or MP3.
- **Project saving**: Save projects in your browser. On the web, you can also sign in with a Google account to save them to the cloud.

## Getting started

You need [Node.js](https://nodejs.org) 22.12 or later.

```bash
git clone https://github.com/Plush777/acapella-bpm-calculator.git
cd acapella-bpm-calculator
npm install
npm run dev
```

Then open `http://localhost:5173` in your browser.

| Command | What it does |
|---|---|
| `npm run dev` | Start the development server |
| `npm run build` | Build for the web (`dist`) |
| `npm run preview` | Preview the web build |
| `npm run desktop` | Run the desktop app (run `npm install --prefix electron` first) |
| `npm run android:apk` | Build a test APK for Android |

- The default sounds for the DJ pads are not in the repository for copyright reasons. The app runs without them; only the default pad sounds are silent.
- Cloud saving is optional. To use it, copy `.env.example` to `.env.local`, fill in the settings of your own Firebase web app, and deploy the security rules (`firestore.rules`, `storage.rules`) to your own project. If you leave the settings empty, only the cloud features are hidden.

See the [development guide](https://github.com/Plush777/acapella-bpm-calculator/blob/prod/docs/development.md) (Korean) for app build requirements and the folder structure.

## Tech stack

Built with plain JavaScript and CSS, without a framework.

- Build: [Vite](https://vite.dev)
- Audio: Web Audio API, [wasm-media-encoders](https://github.com/arseneyr/wasm-media-encoders) (MP3 encoding)
- Apps: [Electron](https://www.electronjs.org), [Capacitor](https://capacitorjs.com)
- Cloud: [Firebase](https://firebase.google.com)

## AI tools used

AI tools were used for coding and for branding design, including the logo, images, and content planning.

- Coding: [Claude Code](https://claude.com/product/claude-code) (Opus 5.5, Opus 5.6)
- Branding: [Gemini 4](https://deepmind.google/models/gemini/) (Hydrogen, Neon), [Nano Banana 3](https://deepmind.google/models/nano-banana/)

## References

These are the services and software we referred to while making .wavmix.

- Design system: [Vercel](https://vercel.com/design), Logic Pro
- Main page layout: [Suno Studio](https://suno.com/studio-welcome), [BandLab](https://www.bandlab.com/), [NAVER Whale](https://whale.naver.com/ko/)
- DAW: Cakewalk Sonar, Logic Pro, FL Studio, FL Studio Mobile, BandLab mobile app
- DJ software: rekordbox, VirtualDJ, YOU.DJ

## Documentation

The documents are written in Korean.

- [Playground features](https://github.com/Plush777/acapella-bpm-calculator/blob/prod/docs/playground.md)
- [Project files (.abpm) and moving to another DAW](https://github.com/Plush777/acapella-bpm-calculator/blob/prod/docs/project-file.md)
- [Sign-in and cloud saving](https://github.com/Plush777/acapella-bpm-calculator/blob/prod/docs/cloud-login.md)
- [Design system](https://github.com/Plush777/acapella-bpm-calculator/blob/prod/docs/design-system.md)
- [Development guide](https://github.com/Plush777/acapella-bpm-calculator/blob/prod/docs/development.md)

## Contributing

Please report bugs and share ideas in [Issues](https://github.com/Plush777/acapella-bpm-calculator/issues). If you change the code, please follow the rules in [AGENTS.md](https://github.com/Plush777/acapella-bpm-calculator/blob/prod/AGENTS.md) (Korean).

## License

Copyright (C) 2026 Plush777

The code and documentation are released under the [GNU Affero General Public License 3.0](LICENSE) (`AGPL-3.0-only`). If you distribute a modified version or run it as a web service, you must release its source under the same license. Earlier versions released under the MIT License remain available under those terms.

The following are not covered by AGPL-3.0.

- **The .wavmix name, logos, icons, and brand images**: All rights reserved by Plush777. If you distribute a modified version, please use a different name and logo. The files are listed in the [development guide](https://github.com/Plush777/acapella-bpm-calculator/blob/prod/docs/development.md#라이선스에서-빠지는-파일) (Korean).
- **Splice and Sample Focus logos**: Trademarks of their respective companies.
- **DJ sound effects**: These are third-party samples that are not in the repository, and this project does not grant permission to reuse them.
- **Third-party libraries and fonts**: Each is under its own license. The notices are in [`public/licenses.txt`](public/licenses.txt).

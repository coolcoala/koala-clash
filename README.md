# Koala Clash
<p align="center">
  <img src="./build/icon.png" alt="Clash" width="128" />
  <br>
  <br>
  <a href="https://github.com/coolcoala/koala-clash/releases">
    <img src="https://img.shields.io/github/release/coolcoala/koala-clash/all.svg">
  </a>
</p>
<h3 align="center">GUI client for <a href="https://github.com/MetaCubeX/mihomo">Mihomo</a></h3>

## Features

- [x] Out-of-the-box Tun mode without service mode
- [x] Multiple color themes
- [x] Support for most Mihomo configuration options
- [x] Bundled Mihomo v1.19.34 with SHA-256 verification and optional alpha builds

The stable release and its per-platform digests are pinned in `scripts/prepare.mjs` and
`scripts/mihomo-checksums.json`. To test only the network engine, run
`node scripts/prepare.mjs --core-only` followed by `bun run test`.

On macOS, Lightweight mode can unload the hidden window after 30 seconds. When the
Mihomo service owns the core, a small native menu can keep Open and Quit available
without keeping Electron in memory. Local cores, PAC, scheduled profile updates,
global shortcuts and network monitoring require the full tray. Pending edits can
delay suspension. Change the mode under Settings → General.

## Screenshots
![Preview](./docs/preview.png)

## Development

### Requirements

- **Node.js** 24 LTS
- **Bun** 1.4.5 (pinned in package.json)
- **Git**
- **macOS** Xcode Command Line Tools for the Swift menu helper

### Tech Stack

Koala Clash is built with Electron + React + TypeScript.

**Frontend:** React 19, shadcn/UI, Tailwind CSS, Monaco Editor

**Backend:** Electron, Mihomo Core, sysproxy-go

### Quick Start

```bash
git clone https://github.com/coolcoala/koala-clash.git
cd koala-clash
bun install --frozen-lockfile
bun run dev
```

If Electron fails to install:

```bash
bun run install-electron
```

### Project Structure

```
src/
├── main/               # Electron main process
│   ├── core/           # Mihomo core management
│   ├── config/         # Configuration management
│   ├── resolve/        # Tray, shortcuts, auto-updater
│   ├── sys/            # System integration (sysproxy, autorun)
│   └── utils/          # Utilities
├── renderer/           # React frontend
│   └── src/
│       ├── components/ # React components
│       ├── pages/      # Page components
│       ├── hooks/      # Hooks and context providers
│       └── utils/      # Frontend utilities
├── preload/            # Preload scripts (IPC bridge)
└── shared/types/       # Shared TypeScript types
```

### Commands

| Command | Description |
|---------|-------------|
| `bun run dev` | Start dev server (renderer hot reloads, main requires restart) |
| `bun run lint` | Run ESLint |
| `bun run format` | Run Prettier |
| `bun run typecheck` | TypeScript type checking |
| `bun run build:win` | Build for Windows |
| `bun run build:mac` | Build for macOS |
| `bun run build:linux` | Build for Linux |

Architecture and format can be specified via flags:

```bash
bun run build:win nsis --x64
bun run build:mac pkg --arm64
bun run build:linux deb --x64
```

### Quality checks

To work on the renderer and tests without installing the proxy core, run
`bun install --frozen-lockfile --ignore-scripts` and `bun run install-electron`.
Use a regular installation for the full application. Run the test suite with `bun run test` so
Bun invokes Vitest. Node.js remains the runtime for the Electron build tools.

The type checks use TypeScript 7 through the `typescript-native` alias. ESLint and dependency-cruiser
still load the TypeScript 6 JavaScript API. Keep that dependency until both support the new API.
Vite bundles Monaco's workers as local files. The patch for monaco-worker-manager 2.0.1 adapts
monaco-yaml to the worker API in Monaco 0.58. Recheck it when upgrading either package.

| Command | Purpose |
|---|---|
| `bun run test` | Run the Vitest regression suite |
| `bun run lint:check` | Check source, scripts and tests without rewriting files |
| `bun run check:cycles` | Report circular imports with dependency-cruiser |
| `bun run check:unused` | Check unused files and dependencies with Knip |
| `bun run build:app && bun run test:electron` | Exercise the built preload and renderer in Electron using Playwright and a test main process |
| `bun run profile:renderer` | Build with React Profiler and record a Perfetto trace in `out/test-results/renderer.pftrace` |

The Electron test uses temporary user data and fixture IPC responses. It exercises log updates and
connection controls without launching Mihomo or modifying system settings. On headless Linux,
use `xvfb-run -a bun run test:electron` after the build. Rebuild with `bun run build:app` after profiling
to restore the normal renderer.

### Build Artifacts

- **Windows**: `.exe` (NSIS installer), `.7z` (portable)
- **macOS**: `.pkg`
- **Linux**: `.deb`, `.rpm`, `.pkg.tar.xz` (pacman)

### NixOS

Koala Clash isn't packaged in nixpkgs, but there's a community-maintained flake: [koala-clash-nix](https://github.com/endotrizine/koala-clash-nix). It provides a package and a NixOS module with TUN mode support out of the box (no root required).

## Credits

Based on [Sparkle](https://github.com/xishang0128/sparkle) by [xishang0128](https://github.com/xishang0128).

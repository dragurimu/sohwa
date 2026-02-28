// @ts-nocheck
import type { ElectrobunConfig } from "electrobun";

import pkg from "./package.json";

export default {
  app: {
    name: "Sohwa",
    version: pkg.version,
    identifier: "com.sohwa.app",
  },
  build: {
    bun: {
      entrypoint: "src/bun/index.ts",
    },
    mac: {
      icons: "icon.iconset",
      chromiumFlags: {
        "user-agent": "Sohwa/1.0.0 (Build; Electrobun)",
      }
    },
    win: {
      icon: "icon.iconset/icon_256x256.png",
      chromiumFlags: {
        "user-agent": "Sohwa/1.0.0 (Build; Electrobun)",
      }
    },
    linux: {
      icon: "icon.iconset/icon_256x256.png",
      chromiumFlags: {
        "user-agent": "Sohwa/1.0.0 (Build; Electrobun)",
      }
    },
    copy: {
      "src/mainview/build/_app": "views/mainview/_app",
      "src/mainview/build/index.html": "views/mainview/index.html"
    },
    watchIgnore: ["dist/**"],
  },
  runtime: {
    dragRegions: true,
  },
} satisfies ElectrobunConfig;

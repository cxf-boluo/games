// 入口：初始化主屏 Canvas、窗口尺寸与安全区，启动渲染循环。
import { App } from "./app.js";

const canvas = wx.createCanvas();
const ctx = canvas.getContext("2d");
const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
const W = info.screenWidth;
const H = info.screenHeight;
const dpr = Math.min(3, info.pixelRatio || 2);
canvas.width = Math.round(W * dpr);
canvas.height = Math.round(H * dpr);

let safeTop = info.safeArea ? info.safeArea.top : 24;
try {
  const menu = wx.getMenuButtonBoundingClientRect();
  if (menu && menu.bottom) safeTop = Math.max(safeTop, menu.bottom + 4);
} catch {
  /* ignore */
}

// 逻辑坐标系固定为 CSS 像素
ctx.scale(dpr, dpr);

export default class Main {
  constructor() {
    this.app = new App(canvas, ctx, W, H, safeTop);
    const endpoint = resolveServerUrl();
    this.app.serverUrl = endpoint.url;
    this.app.serverUrlIssue = endpoint.issue;
    this.app.start();
    this.loop = this.loop.bind(this);
    this.raf = 0;
    this.raf = requestAnimationFrame(this.loop);
    wx.onShow(() => {
      // 回到前台时立即重连并刷新
      if (!this.app.net.connected) {
        this.app.net.shouldReconnect = true;
        this.app.net.openSocket();
      }
      this.app.dirty = true;
    });
  }

  loop() {
    this.app.tick();
    this.raf = requestAnimationFrame(this.loop);
  }
}

// 服务端地址优先级：
// 1. 显式联调覆盖 wx.setStorageSync("bieniu_ws_url", "ws://<局域网IP>:8080")
// 2. 上线前填写的生产 WSS 地址（留空时仍未配置，绝不让真机静默连接 127.0.0.1）
// 3. 仅微信开发者工具/本地环境使用 ws://127.0.0.1:8080
export const PRODUCTION_WS_URL = "";

function isLocalRuntime(info) {
  const platform = String((info && info.platform) || "").toLowerCase();
  // 只允许微信开发者工具本地热调；生产 Windows/macOS 客户端同样可能真机联网。
  return platform === "devtools";
}

export function resolveServerUrl(info = null) {
  let custom = "";
  try {
    const value = wx.getStorageSync("bieniu_ws_url");
    if (typeof value === "string") custom = value.trim();
  } catch {
    /* ignore */
  }
  if (custom) {
    if (/^wss?:\/\/[^\s]+$/i.test(custom)) return { url: custom, issue: "" };
    return { url: "", issue: "联调地址格式无效，请设为 ws://IP:8080 或 wss://域名" };
  }

  if (PRODUCTION_WS_URL) return { url: PRODUCTION_WS_URL, issue: "" };

  let runtime = info;
  if (!runtime) {
    try {
      runtime = wx.getAppBaseInfo ? wx.getAppBaseInfo() : wx.getSystemInfoSync ? wx.getSystemInfoSync() : null;
    } catch {
      runtime = null;
    }
  }
  if (isLocalRuntime(runtime)) return { url: "ws://127.0.0.1:8080", issue: "" };
  return {
    url: "",
    issue: "真机服务地址未配置：请设置 bieniu_ws_url（wss://…）",
  };
}

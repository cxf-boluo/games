// WebSocket 连接层：登录/重连（同 token 无感恢复）、事件分发、心跳。
// 连接地址由 Main 按运行环境设置；Net 不隐式兜底 localhost，避免真机误连自身。

export class Net {
  constructor() {
    this.ws = null;
    this.url = "";
    this.tk = "";
    this.uid = "";
    this.name = "";
    this.listeners = new Map();
    this.connected = false;
    this.lastError = "";
    this.shouldReconnect = true;
    this.reconnectDelay = 500;
    this.pingTimer = 0;
    this.reconnectTimer = 0;
    this.queue = [];
  }

  on(type, fn) {
    const arr = this.listeners.get(type) || [];
    arr.push(fn);
    this.listeners.set(type, arr);
    return () => {
      const cur = this.listeners.get(type) || [];
      this.listeners.set(type, cur.filter((f) => f !== fn));
    };
  }

  emit(type, data) {
    for (const fn of this.listeners.get(type) || []) {
      try {
        fn(data);
      } catch (e) {
        console.error("[net] listener error", e);
      }
    }
  }

  setUrl(url) {
    this.url = typeof url === "string" ? url.trim() : "";
  }

  /** 连接并发送登录（带 token 即重连身份）。 */
  connect(name) {
    this.shouldReconnect = true;
    if (name) this.name = name;
    this.openSocket();
  }

  openSocket() {
    if (this.ws && (this.ws.readyState === 1 || this.ws.readyState === 0)) return false;
    if (!this.url) {
      this.connected = false;
      this.emit("socket_error", { errMsg: "WebSocket 服务地址未配置" });
      return false;
    }
    const ws = wx.connectSocket({ url: this.url, tcpNoDelay: true });
    this.ws = ws;
    ws.onOpen(() => {
      this.connected = true;
      this.lastError = "";
      this.reconnectDelay = 500;
      this.reconnectTimer = 0;
      this.send({ t: "login", d: { n: this.name, tk: this.tk || undefined } });
      this.startPing();
      this.emit("open");
    });
    ws.onMessage((res) => {
      let msg;
      try {
        msg = JSON.parse(res.data);
      } catch {
        return;
      }
      if (!msg || typeof msg !== "object") return;
      if (msg.t === "hello") {
        this.tk = msg.d.tk;
        this.uid = msg.d.u;
        this.name = msg.d.n;
        this.emit("hello", msg.d);
      } else if (msg.t === "room") {
        this.emit("room", msg.d);
      } else if (msg.t === "ev") {
        // 保留 eid/at 信封，导演层用于去重、排序与节拍对齐；同时兼容旧监听方直接读取 d
        this.emit("ev", { ...msg.d, eid: msg.eid, at: msg.at });
      } else if (msg.t === "err") {
        this.emit("err", msg.d);
      } else if (msg.t === "left") {
        this.emit("left");
      } else if (msg.t === "pong") {
        this.emit("pong");
      }
    });
    ws.onClose(() => {
      this.connected = false;
      this.ws = null;
      this.stopPing();
      this.emit("close");
      if (this.shouldReconnect) this.scheduleReconnect();
    });
    ws.onError((err) => {
      this.lastError = (err && (err.errMsg || err.message)) || "socket error";
      this.emit("socket_error", err);
    });
    return true;
  }

  retryNow() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = 0;
    }
    this.reconnectDelay = 500;
    return this.openSocket();
  }

  scheduleReconnect() {
    if (this.reconnectTimer) return;
    const delay = this.reconnectDelay;
    this.reconnectDelay = Math.min(5000, Math.round(this.reconnectDelay * 1.6));
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = 0;
      if (this.shouldReconnect) this.openSocket();
    }, delay);
  }

  close() {
    this.shouldReconnect = false;
    this.stopPing();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = 0;
    }
    if (this.ws) {
      try {
        this.ws.close({});
      } catch {
        /* ignore */
      }
      this.ws = null;
    }
    this.connected = false;
  }

  startPing() {
    this.stopPing();
    this.pingTimer = setInterval(() => {
      if (this.connected) this.send({ t: "ping" });
    }, 10000);
  }

  stopPing() {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = 0;
    }
  }

  send(msg) {
    if (!this.ws || !this.connected) return false;
    try {
      this.ws.send({ data: JSON.stringify(msg) });
      return true;
    } catch {
      return false;
    }
  }
}


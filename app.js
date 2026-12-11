// === Loopy app.js: Safe Startup + On-Screen Crash & Lag Monitor ===
(() => {
  // 1. On-screen diagnostic banner (creates a clean banner if not already in HTML)
  function getOrCreateDiagBanner() {
    let banner = document.getElementById("loopy-diag-banner");
    if (!banner) {
      banner = document.createElement("div");
      banner.id = "loopy-diag-banner";
      banner.style.cssText = [
        "position:fixed",
        "left:10px",
        "right:10px",
        "bottom:10px",
        "z-index:99999",
        "padding:10px 12px",
        "border-radius:8px",
        "background:rgba(20,20,28,0.94)",
        "color:#fff",
        "font-family:monospace",
        "font-size:12px",
        "line-height:1.4",
        "border:1px solid #ff5555",
        "display:none"
      ].join(";");
      (document.body || document.documentElement).appendChild(banner);
    }
    return banner;
  }

  function showScreenAlert(kind, message) {
    const banner = getOrCreateDiagBanner();
    banner.style.display = "block";
    banner.style.borderColor = kind === "LAG" ? "#ffaa00" : "#ff5555";
    banner.textContent = `[${kind}] ${message}`;
  }

  // Catch runtime crashes and unhandled Promise rejections
  window.addEventListener("error", (event) => {
    const loc = event.filename ? ` (${event.filename}:${event.lineno})` : "";
    showScreenAlert("CRASH", `${event.message || "Script error"}${loc}`);
  });

  window.addEventListener("unhandledrejection", (event) => {
    const reason =
      event.reason && event.reason.message
        ? event.reason.message
        : String(event.reason || "Unhandled promise error");
    showScreenAlert("ERROR", reason);
  });

  // Detect UI thread lag (if a frame takes > 1500ms instead of ~16-1000ms)
  let lastTick = performance.now();
  let lagCooldown = 0;
  setInterval(() => {
    const now = performance.now();
    const driftMs = now - lastTick - 500;
    lastTick = now;

    if (driftMs > 1500 && now - lagCooldown > 4000) {
      lagCooldown = now;
      showScreenAlert("LAG", `UI thread stalled for ~${Math.round(driftMs)}ms.`);
    }
  }, 500);

  // 2. Sync & Link Engine
  const loopySync = {
    isHost: false,
    isReady: false,
    hostStarted: false,
    hostStartEpoch: null,
    pausedOffsetSec: 0,
    baseUrl: "",
    holdTimer: null,
    videoEl: null,
    iframeEl: null,
    sendPeerMessage: null,
    logChat: null,

    init({ videoEl, iframeEl, sendFn, logChat } = {}) {
      this.videoEl = videoEl || null;
      this.iframeEl = iframeEl || null;
      this.sendPeerMessage = typeof sendFn === "function" ? sendFn : null;
      this.logChat = typeof logChat === "function" ? logChat : () => {};
    },

    loadLink(rawUrl, { isHostRole = this.isHost, broadcast = true } = {}) {
      const url = (rawUrl || "").trim();
      if (!url) return;

      this.isHost = isHostRole;
      this.isReady = false;
      this.hostStarted = false;
      this.hostStartEpoch = null;
      this.pausedOffsetSec = 0;
      this.baseUrl = url;
      this.stopReadyHold();

      if (this.isDirectVideoFile(url)) {
        if (this.iframeEl) {
          this.iframeEl.hidden = true;
          this.iframeEl.src = "about:blank";
        }
        if (this.videoEl) {
          this.videoEl.hidden = false;
          this.videoEl.src = url;
          this.videoEl.load();
        }
      } else {
        if (this.videoEl) {
          this.videoEl.pause();
          this.videoEl.hidden = true;
          this.videoEl.removeAttribute("src");
        }
        if (this.iframeEl) {
          this.iframeEl.hidden = false;
          this.iframeEl.src = this.normalizeEmbedUrl(url);
        }
      }

      if (broadcast && this.sendPeerMessage) {
        this.sendPeerMessage({ type: "LOAD_LINK", url });
      }
    },

    setReady(readyState) {
      this.isReady = Boolean(readyState);
      if (this.isReady && !this.hostStarted) {
        this.startReadyHold();
      } else {
        this.stopReadyHold();
      }
      if (this.sendPeerMessage) {
        this.sendPeerMessage({ type: "READY_STATE", ready: this.isReady });
      }
    },

    startReadyHold() {
      this.stopReadyHold();
      if (this.videoEl && !this.videoEl.hidden && this.videoEl.src) {
        this.videoEl.muted = true;
        this.videoEl.play().catch(() => {});
        this.holdTimer = setInterval(() => {
          if (!this.hostStarted && this.videoEl.currentTime >= 1) {
            this.videoEl.currentTime = 0;
          }
        }, 200);
      } else if (this.iframeEl && !this.iframeEl.hidden && this.isYouTube(this.baseUrl)) {
        this.postYouTubeCommand("seekTo", [0, true]);
        this.postYouTubeCommand("pauseVideo");
      }
    },

    stopReadyHold() {
      if (this.holdTimer) {
        clearInterval(this.holdTimer);
        this.holdTimer = null;
      }
      if (this.videoEl && !this.videoEl.hidden) {
        this.videoEl.muted = false;
      }
    },

    onHostPlay({ broadcast = true, startEpoch = Date.now(), offsetSec = this.pausedOffsetSec } = {}) {
      this.hostStarted = true;
      this.hostStartEpoch = startEpoch;
      this.pausedOffsetSec = offsetSec;
      this.stopReadyHold();

      if (this.videoEl && !this.videoEl.hidden && this.videoEl.src) {
        this.videoEl.play().catch(() => {});
      } else if (this.iframeEl && !this.iframeEl.hidden && this.isYouTube(this.baseUrl)) {
        this.postYouTubeCommand("playVideo");
      }

      if (broadcast && this.isHost && this.sendPeerMessage) {
        this.sendPeerMessage({
          type: "HOST_PLAY",
          hostStartEpoch: this.hostStartEpoch,
          pausedOffsetSec: this.pausedOffsetSec
        });
      }
    },

    getHostElapsedSeconds() {
      if (this.isHost && this.videoEl && !this.videoEl.hidden && !Number.isNaN(this.videoEl.currentTime)) {
        return Math.floor(this.videoEl.currentTime);
      }
      const running =
        this.hostStarted && this.hostStartEpoch
          ? Math.max(0, Math.floor((Date.now() - this.hostStartEpoch) / 1000))
          : 0;
      return this.pausedOffsetSec + running;
    },

    onSyncButtonClick() {
      if (this.isHost) {
        const sec = this.getHostElapsedSeconds();
        if (this.sendPeerMessage) {
          this.sendPeerMessage({
            type: "SYNC_STATE",
            hostStarted: this.hostStarted,
            hostStartEpoch: this.hostStartEpoch,
            pausedOffsetSec: this.pausedOffsetSec,
            targetSec: sec
          });
        }
        this.logChat(`Broadcasted host timestamp (${this.formatTime(sec)}) to GC.`);
        return;
      }

      if (this.sendPeerMessage) {
        this.sendPeerMessage({ type: "SYNC_REQUEST" });
      }
      this.applyTimestampSync(this.getHostElapsedSeconds());
    },

    applyTimestampSync(targetSec) {
      const sec = Math.max(0, Math.floor(targetSec));
      this.stopReadyHold();

      if (this.videoEl && !this.videoEl.hidden && this.videoEl.src) {
        const seekNow = () => {
          this.videoEl.currentTime = sec;
          if (this.hostStarted) this.videoEl.play().catch(() => {});
        };
        if (this.videoEl.readyState >= 1) seekNow();
        else this.videoEl.addEventListener("loadedmetadata", seekNow, { once: true });
        this.logChat(`Snapped video to host timestamp (${this.formatTime(sec)}).`);
        return;
      }

      if (this.iframeEl && !this.iframeEl.hidden && this.isYouTube(this.baseUrl)) {
        this.postYouTubeCommand("seekTo", [sec, true]);
        if (this.hostStarted) this.postYouTubeCommand("playVideo");
        this.logChat(`Snapped YouTube to host timestamp (${this.formatTime(sec)}).`);
        return;
      }

      if (this.iframeEl && !this.iframeEl.hidden && this.baseUrl) {
        this.iframeEl.src = this.buildTimestampUrl(this.baseUrl, sec);
        this.logChat(`Jumped link to host timestamp (${this.formatTime(sec)}).`);
      }
    },

    handlePeerMessage(msg) {
      if (!msg || !msg.type) return;
      if (msg.type === "LOAD_LINK") {
        this.loadLink(msg.url, { isHostRole: false, broadcast: false });
      } else if (msg.type === "HOST_PLAY") {
        this.onHostPlay({
          broadcast: false,
          startEpoch: msg.hostStartEpoch || Date.now(),
          offsetSec: msg.pausedOffsetSec || 0
        });
      } else if (msg.type === "SYNC_REQUEST" && this.isHost && this.sendPeerMessage) {
        this.sendPeerMessage({
          type: "SYNC_STATE",
          hostStarted: this.hostStarted,
          hostStartEpoch: this.hostStartEpoch,
          pausedOffsetSec: this.pausedOffsetSec,
          targetSec: this.getHostElapsedSeconds()
        });
      } else if (msg.type === "SYNC_STATE" && !this.isHost) {
        this.hostStarted = Boolean(msg.hostStarted);
        this.hostStartEpoch = msg.hostStartEpoch || null;
        this.pausedOffsetSec = msg.pausedOffsetSec || 0;
        this.applyTimestampSync(msg.targetSec ?? this.getHostElapsedSeconds());
      }
    },

    isDirectVideoFile(url) {
      return /^blob:/i.test(url) || /\.(mp4|webm|ogg|mov)(\?.*)?$/i.test(url);
    },

    isYouTube(url) {
      return /(?:youtube\.com|youtu\.be)/i.test(url || "");
    },

    normalizeEmbedUrl(url) {
      try {
        const u = new URL(url);
        if (u.hostname.includes("youtu.be")) {
          return `https://www.youtube.com/embed/${u.pathname.replace("/", "")}?enablejsapi=1`;
        }
        if (u.hostname.includes("youtube.com") && u.pathname === "/watch") {
          const id = u.searchParams.get("v");
          if (id) return `https://www.youtube.com/embed/${id}?enablejsapi=1`;
        }
        if (u.hostname.includes("youtube.com") && u.pathname.startsWith("/embed/")) {
          u.searchParams.set("enablejsapi", "1");
          return u.toString();
        }
        return url;
      } catch {
        return url;
      }
    },

    buildTimestampUrl(rawUrl, seconds) {
      try {
        const parsed = new URL(rawUrl);
        if (this.isYouTube(rawUrl)) {
          parsed.searchParams.set("start", String(seconds));
          parsed.searchParams.set("autoplay", "1");
          parsed.searchParams.set("enablejsapi", "1");
        } else {
          parsed.searchParams.set("t", String(seconds));
          parsed.hash = `t=${seconds}`;
        }
        return parsed.toString();
      } catch {
        const joiner = rawUrl.includes("?") ? "&" : "?";
        return `${rawUrl}${joiner}t=${seconds}#t=${seconds}`;
      }
    },

    postYouTubeCommand(func, args = []) {
      if (!this.iframeEl || !this.iframeEl.contentWindow) return;
      this.iframeEl.contentWindow.postMessage(
        JSON.stringify({ event: "command", func, args }),
        "*"
      );
    },

    formatTime(totalSec) {
      const mins = Math.floor(totalSec / 60);
      const secs = String(totalSec % 60).padStart(2, "0");
      return `${mins}:${secs}`;
    }
  };

  window.loopySync = loopySync;

  // 3. Non-blocking login & screen transition helper
  document.addEventListener("DOMContentLoaded", () => {
    const loginForm = document.querySelector("form");
    const loginBtn = document.querySelector("[data-login], #loginBtn, button[type='submit']");

    const unlockAppView = () => {
      const loginScreen = document.querySelector("#loginScreen, .login-screen, [data-login-screen]");
      const mainApp = document.querySelector("#appScreen, #mainScreen, .app-screen, main");
      if (loginScreen) loginScreen.style.display = "none";
      if (mainApp) mainApp.style.display = "";
    };

    if (loginForm) {
      loginForm.addEventListener("submit", (e) => {
        e.preventDefault();
        unlockAppView();
      });
    } else if (loginBtn) {
      loginBtn.addEventListener("click", (e) => {
        e.preventDefault();
        unlockAppView();
      });
    }
  });
})();

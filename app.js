(() => {
  const TWO_HOURS_MS = 2 * 60 * 60 * 1000;
  const STORY_TTL_MS = 24 * 60 * 60 * 1000;
  const PROFILE_KEY = "loopy_profile_v2";
  const ROOMS_INDEX_KEY = "loopy_rooms_index_v2";
  const STATUS_KEY = "loopy_status_v2";
  const FRIENDS_KEY = "loopy_friends_v1";
  const BLOCKED_KEY = "loopy_blocked_v1";
  const THEME_KEY = "loopy_theme_v1";

  function loadThemePrefs() {
    try {
      const parsed = JSON.parse(localStorage.getItem(THEME_KEY) || "null");
      if (parsed && parsed.mode && parsed.accent) return parsed;
    } catch {}
    return { mode: "system", accent: "emerald" };
  }

  function applyThemePrefs(prefs) {
    const mode = prefs?.mode || "system";
    const accent = prefs?.accent || "emerald";
    document.body.classList.remove("theme-system", "theme-dark", "theme-light");
    document.body.classList.add(`theme-${mode}`);
    document.body.setAttribute("data-accent", accent);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    const colors = { emerald: "#00e5a8", ocean: "#0284c7", violet: "#8b5cf6", coral: "#f97316", rose: "#ec4899" };
    if (metaTheme) metaTheme.setAttribute("content", colors[accent] || "#00e5a8");
  }

  function getOrCreateDiagBanner() {
    let banner = document.getElementById("loopy-diag-banner");
    if (!banner) {
      banner = document.createElement("div");
      banner.id = "loopy-diag-banner";
      banner.style.cssText =
        "position:fixed;left:10px;right:10px;bottom:10px;z-index:99999;padding:10px 12px;border-radius:8px;background:rgba(17,27,33,0.96);color:#e9edef;font-family:monospace;font-size:12px;border:1px solid #ea4335;display:none";
      (document.body || document.documentElement).appendChild(banner);
    }
    return banner;
  }

  function showErrorPopup(kind, title, details = "") {
    let modal = document.getElementById("loopy-error-modal");
    if (!modal) {
      modal = document.createElement("div");
      modal.id = "loopy-error-modal";
      modal.style.cssText =
        "position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,0.85);display:flex;align-items:center;justify-content:center;padding:16px;";
      modal.innerHTML = `
        <div style="width:100%;max-width:420px;background:#121212;color:#e9edef;border:1px solid #ff4d5a;border-radius:16px;padding:16px;font-family:monospace;box-shadow:0 18px 40px rgba(0,0,0,0.7);">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">
            <strong id="loopy-err-title" style="color:#ff6b76;font-size:14px;"></strong>
            <button id="loopy-err-close" type="button" style="background:#262626;color:#e9edef;border:none;border-radius:8px;padding:4px 10px;cursor:pointer;">✕</button>
          </div>
          <pre id="loopy-err-body" style="white-space:pre-wrap;word-break:break-word;background:#1a1a1a;padding:10px;border-radius:10px;font-size:11px;max-height:45dvh;overflow:auto;margin-bottom:12px;"></pre>
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button id="loopy-err-copy" type="button" style="background:#00e5a8;color:#000;border:none;border-radius:10px;padding:8px 14px;font-weight:800;cursor:pointer;">Copy Error</button>
            <button id="loopy-err-ok" type="button" style="background:#262626;color:#e9edef;border:none;border-radius:10px;padding:8px 14px;font-weight:700;cursor:pointer;">Dismiss</button>
          </div>
        </div>`;
      (document.body || document.documentElement).appendChild(modal);
      const closeModal = () => { modal.style.display = "none"; };
      modal.querySelector("#loopy-err-close").addEventListener("click", closeModal);
      modal.querySelector("#loopy-err-ok").addEventListener("click", closeModal);
      modal.querySelector("#loopy-err-copy").addEventListener("click", () => {
        const text = `${modal.querySelector("#loopy-err-title").textContent}\n${modal.querySelector("#loopy-err-body").textContent}`;
        navigator.clipboard?.writeText(text).catch(() => {});
        modal.querySelector("#loopy-err-copy").textContent = "Copied ✓";
        setTimeout(() => { modal.querySelector("#loopy-err-copy").textContent = "Copy Error"; }, 1500);
      });
    }
    modal.querySelector("#loopy-err-title").textContent = `[${kind}] ${title}`;
    modal.querySelector("#loopy-err-body").textContent = details || "No extra stack trace available.";
    modal.style.display = "flex";
  }

  function showScreenAlert(kind, message, details = "") {
    const banner = getOrCreateDiagBanner();
    banner.style.display = "block";
    banner.style.borderColor = kind === "LAG" ? "#ffaa00" : kind === "SAVED" ? "#00e5a8" : "#ea4335";
    banner.textContent = `[${kind}] ${message}`;
    clearTimeout(showScreenAlert._t);
    showScreenAlert._t = setTimeout(() => { banner.style.display = "none"; }, 4500);
    if (kind === "CRASH" || kind === "ERROR") {
      showErrorPopup(kind, message, details || `URL: ${location.href}\nUA: ${navigator.userAgent}`);
    }
  }

  window.addEventListener("error", (event) => {
    const loc = event.filename ? ` (${event.filename.split("/").pop()}:${event.lineno})` : "";
    const detail = [
      event.filename ? `File: ${event.filename}:${event.lineno}:${event.colno || 0}` : "",
      event.error?.stack || ""
    ].filter(Boolean).join("\n\n");
    showScreenAlert("CRASH", `${event.message || "Script error"}${loc}`, detail);
  });
  window.addEventListener("unhandledrejection", (event) => {
    const msg = String(event.reason?.message || event.reason || "Promise error");
    showScreenAlert("ERROR", msg, event.reason?.stack || String(event.reason || ""));
  });

  function compressImageFile(file, maxSize = 180, quality = 0.72) {
    return new Promise((resolve) => {
      if (!file) return resolve("");
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement("canvas");
          const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL("image/webp", quality));
        };
        img.onerror = () => resolve("");
        img.src = String(reader.result || "");
      };
      reader.onerror = () => resolve("");
      reader.readAsDataURL(file);
    });
  }

  const loopySync = {
    isHost: false, isReady: false, hostStarted: false, hostStartEpoch: null, pausedOffsetSec: 0,
    baseUrl: "", localFileName: "", holdTimer: null, videoEl: null, iframeEl: null, placeholderEl: null,
    sendPeerMessage: null, logChat: null, onSyncEvent: null,

    init({ videoEl, iframeEl, placeholderEl, sendFn, logChat, onSyncEvent } = {}) {
      this.videoEl = videoEl || null; this.iframeEl = iframeEl || null; this.placeholderEl = placeholderEl || null;
      this.sendPeerMessage = typeof sendFn === "function" ? sendFn : null;
      this.logChat = typeof logChat === "function" ? logChat : () => {};
      this.onSyncEvent = typeof onSyncEvent === "function" ? onSyncEvent : () => {};
    },
    loadLink(rawUrl, { isHostRole = this.isHost, broadcast = true, fileName = "" } = {}) {
      const url = (rawUrl || "").trim();
      if (!url) return;
      const isBlob = /^blob:/i.test(url);
      this.isHost = Boolean(isHostRole); this.isReady = false; this.hostStarted = false; this.hostStartEpoch = null;
      this.pausedOffsetSec = 0; this.baseUrl = isBlob ? "" : url; this.localFileName = isBlob ? fileName : "";
      this.stopReadyHold(); this.placeholderEl?.classList.add("hidden");
      if (this.isDirectVideoFile(url)) {
        if (this.iframeEl) { this.iframeEl.classList.add("hidden"); this.iframeEl.src = "about:blank"; }
        if (this.videoEl) {
          this.videoEl.classList.remove("hidden"); this.videoEl.src = url; this.videoEl.load();
          if (!this.isHost && isBlob) { this.videoEl.currentTime = 0; this.videoEl.pause(); }
        }
      } else {
        if (this.videoEl) { this.videoEl.pause(); this.videoEl.classList.add("hidden"); this.videoEl.removeAttribute("src"); }
        if (this.iframeEl) { this.iframeEl.classList.remove("hidden"); this.iframeEl.src = this.normalizeEmbedUrl(url); }
      }
      if (broadcast && this.sendPeerMessage) {
        if (isBlob && this.isHost) this.sendPeerMessage({ type: "HOST_LOCAL_FILE", fileName: fileName || "video" });
        else if (!isBlob) this.sendPeerMessage({ type: "LOAD_LINK", url });
      }
      this.onSyncEvent({ mediaUrl: this.baseUrl, localFileName: this.localFileName });
    },
    setReady(readyState) {
      this.isReady = Boolean(readyState);
      if (this.isReady && !this.hostStarted && !this.isHost) this.startReadyHold();
      else this.stopReadyHold();
      if (this.sendPeerMessage) this.sendPeerMessage({ type: "READY_STATE", ready: this.isReady });
    },
    startReadyHold() {
      this.stopReadyHold();
      if (this.videoEl && !this.videoEl.classList.contains("hidden") && this.videoEl.src) {
        this.videoEl.currentTime = 0; this.videoEl.pause();
        this.holdTimer = setInterval(() => {
          if (!this.hostStarted && !this.videoEl.paused) { this.videoEl.pause(); this.videoEl.currentTime = 0; }
        }, 250);
      }
    },
    stopReadyHold() { if (this.holdTimer) { clearInterval(this.holdTimer); this.holdTimer = null; } },
    onHostPlay({ broadcast = true, startEpoch = Date.now(), offsetSec = this.pausedOffsetSec } = {}) {
      this.hostStarted = true; this.hostStartEpoch = startEpoch; this.pausedOffsetSec = offsetSec; this.stopReadyHold();
      if (this.videoEl && !this.videoEl.classList.contains("hidden") && this.videoEl.src) {
        if (!this.isHost && Math.abs((this.videoEl.currentTime || 0) - offsetSec) > 1.5) this.videoEl.currentTime = offsetSec;
        this.videoEl.play().catch(() => {});
      }
      if (broadcast

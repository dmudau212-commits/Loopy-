// === Complete Loopy Sync + Ready-Gate + Timestamp Link Engine ===
const loopySync = {
  isHost: false,
  isReady: false,
  hostStarted: false,
  hostStartEpoch: null,
  pausedOffsetSec: 0,
  baseUrl: "",
  holdTimer: null,
  sendPeerMessage: null, // Plug in your existing P2P/WebRTC send function

  // Initialize once with your existing DOM elements and P2P send function
  init({ videoEl, iframeEl, sendFn, logChat }) {
    this.videoEl = videoEl;
    this.iframeEl = iframeEl;
    this.sendPeerMessage = sendFn;
    this.logChat = logChat || (() => {});
  },

  // 1. Load Link (Direct .mp4/.webm, YouTube, or General Movie Website)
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

  // 2. Ready Toggle: Loops silently at 0:00-0:01 until Host presses Play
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

  // 3. Host Presses Play: Releases everyone's 0:01 hold and starts the live clock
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

  // Host Presses Pause: Freezes the live clock
  onHostPause({ broadcast = true, elapsedSec = null } = {}) {
    const current = typeof elapsedSec === "number" ? elapsedSec : this.getHostElapsedSeconds();
    this.hostStarted = false;
    this.hostStartEpoch = null;
    this.pausedOffsetSec = current;

    if (this.videoEl && !this.videoEl.hidden) this.videoEl.pause();
    if (this.iframeEl && !this.iframeEl.hidden && this.isYouTube(this.baseUrl)) {
      this.postYouTubeCommand("pauseVideo");
    }

    if (broadcast && this.isHost && this.sendPeerMessage) {
      this.sendPeerMessage({
        type: "HOST_PAUSE",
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

  // 4. Guest Taps Sync: Snaps player or jumps via ?t= / ?start= timestamp link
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

    // Case A: Local file or direct .mp4/.webm <video>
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

    // Case B: YouTube Embed (instant seekTo via postMessage)
    if (this.iframeEl && !this.iframeEl.hidden && this.isYouTube(this.baseUrl)) {
      this.postYouTubeCommand("seekTo", [sec, true]);
      if (this.hostStarted) this.postYouTubeCommand("playVideo");
      this.logChat(`Snapped YouTube to host timestamp (${this.formatTime(sec)}).`);
      return;
    }

    // Case C: General Movie Website Link (reloads iframe with ?t=SECONDS#t=SECONDS)
    if (this.iframeEl && !this.iframeEl.hidden && this.baseUrl) {
      this.iframeEl.src = this.buildTimestampUrl(this.baseUrl, sec);
      this.logChat(`Jumped link to host timestamp (${this.formatTime(sec)}).`);
    }
  },

  // 5. Handle Incoming Peer Messages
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
    } else if (msg.type === "HOST_PAUSE") {
      this.onHostPause({
        broadcast: false,
        elapsedSec: msg.pausedOffsetSec || 0
      });
    } else if (msg.type === "SYNC_REQUEST" && this.isHost) {
      if (this.sendPeerMessage) {
        this.sendPeerMessage({
          type: "SYNC_STATE",
          hostStarted: this.hostStarted,
          hostStartEpoch: this.hostStartEpoch,
          pausedOffsetSec: this.pausedOffsetSec,
          targetSec: this.getHostElapsedSeconds()
        });
      }
    } else if (msg.type === "SYNC_STATE" && !this.isHost) {
      this.hostStarted = Boolean(msg.hostStarted);
      this.hostStartEpoch = msg.hostStartEpoch || null;
      this.pausedOffsetSec = msg.pausedOffsetSec || 0;
      this.applyTimestampSync(msg.targetSec ?? this.getHostElapsedSeconds());
    }
  },

  // --- Helpers ---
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
        const id = u.pathname.replace("/", "");
        return `https://www.youtube.com/embed/${id}?enablejsapi=1`;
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

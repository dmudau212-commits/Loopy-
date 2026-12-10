// === Loopy Ready-Gate + 0:01 Hold + Host Clock & Timestamp Sync ===
const loopySync = {
  isHost: false,
  isReady: false,
  hostStarted: false,
  hostStartEpoch: null, // Timestamp (ms) when host pressed Play
  pausedOffsetSec: 0,   // Accumulated seconds if host pauses/resumes
  baseUrl: "",
  holdTimer: null,

  // 1. Call when a video URL or local file is loaded
  setMediaSource(url, isHostRole = false) {
    this.isHost = isHostRole;
    this.isReady = false;
    this.hostStarted = false;
    this.hostStartEpoch = null;
    this.pausedOffsetSec = 0;
    this.baseUrl = url || "";
    this.stopReadyHold();
  },

  // 2. Call when user toggles the Ready button
  setReady(readyState, videoEl, iframeEl) {
    this.isReady = readyState;
    if (this.isReady && !this.hostStarted) {
      this.startReadyHold(videoEl, iframeEl);
    } else {
      this.stopReadyHold(videoEl);
    }
  },

  // Keeps stream warm at 0:00-0:01 without reloading iframes
  startReadyHold(videoEl, iframeEl) {
    this.stopReadyHold();
    if (videoEl && !videoEl.hidden && videoEl.src) {
      videoEl.muted = true;
      videoEl.play().catch(() => {});
      this.holdTimer = setInterval(() => {
        if (!this.hostStarted && videoEl.currentTime >= 1) {
          videoEl.currentTime = 0;
        }
      }, 200);
    } else if (iframeEl && !iframeEl.hidden && this.isYouTube(this.baseUrl)) {
      this.postYouTubeCommand(iframeEl, "seekTo", [0, true]);
      this.postYouTubeCommand(iframeEl, "pauseVideo");
    }
  },

  stopReadyHold(videoEl) {
    if (this.holdTimer) {
      clearInterval(this.holdTimer);
      this.holdTimer = null;
    }
    if (videoEl && !videoEl.hidden) {
      videoEl.muted = false;
    }
  },

  // 3. Call when Host presses Play (broadcast this event to peers)
  onHostPlay(videoEl, iframeEl) {
    if (!this.hostStarted) {
      this.hostStarted = true;
      this.hostStartEpoch = Date.now();
    }
    this.stopReadyHold(videoEl);

    if (videoEl && !videoEl.hidden && videoEl.src) {
      videoEl.play().catch(() => {});
    } else if (iframeEl && !iframeEl.hidden && this.isYouTube(this.baseUrl)) {
      this.postYouTubeCommand(iframeEl, "playVideo");
    }
  },

  // Optional: Call if Host pauses (broadcast to peers)
  onHostPause(videoEl, iframeEl) {
    if (this.hostStarted && this.hostStartEpoch) {
      this.pausedOffsetSec += Math.floor((Date.now() - this.hostStartEpoch) / 1000);
      this.hostStarted = false;
      this.hostStartEpoch = null;
    }
    if (videoEl && !videoEl.hidden) videoEl.pause();
    if (iframeEl && !iframeEl.hidden && this.isYouTube(this.baseUrl)) {
      this.postYouTubeCommand(iframeEl, "pauseVideo");
    }
  },

  // Calculate exact second the host is currently on
  getHostElapsedSeconds(hostVideoEl = null) {
    if (hostVideoEl && !hostVideoEl.hidden && !Number.isNaN(hostVideoEl.currentTime)) {
      return Math.floor(hostVideoEl.currentTime);
    }
    const runningSec =
      this.hostStarted && this.hostStartEpoch
        ? Math.floor((Date.now() - this.hostStartEpoch) / 1000)
        : 0;
    return this.pausedOffsetSec + runningSec;
  },

  // 4. Call when Guest taps the Sync button
  syncToHost({ videoEl, iframeEl, hostTimestampSec, logChat }) {
    const targetSec =
      typeof hostTimestampSec === "number"
        ? Math.floor(hostTimestampSec)
        : this.getHostElapsedSeconds();

    this.stopReadyHold(videoEl);

    // Case A: Local Phone File or Direct .mp4/.webm <video>
    if (videoEl && !videoEl.hidden && videoEl.src) {
      const applySeek = () => {
        videoEl.currentTime = targetSec;
        if (this.hostStarted) videoEl.play().catch(() => {});
      };
      if (videoEl.readyState >= 1) {
        applySeek();
      } else {
        videoEl.addEventListener("loadedmetadata", applySeek, { once: true });
      }
      if (logChat) logChat(`Snapped video to host timestamp (${this.formatTime(targetSec)}).`);
      return;
    }

    // Case B: YouTube Embed (instant postMessage seek, or ?start= reload fallback)
    if (iframeEl && !iframeEl.hidden && this.isYouTube(this.baseUrl)) {
      this.postYouTubeCommand(iframeEl, "seekTo", [targetSec, true]);
      if (this.hostStarted) {
        this.postYouTubeCommand(iframeEl, "playVideo");
      }
      if (logChat) logChat(`Snapped YouTube to host timestamp (${this.formatTime(targetSec)}).`);
      return;
    }

    // Case C: General Website Link (append timestamp deep-link & reload iframe)
    if (iframeEl && !iframeEl.hidden && this.baseUrl) {
      iframeEl.src = this.buildTimestampUrl(this.baseUrl, targetSec);
      if (logChat) {
        logChat(`Synced link to host timestamp (${this.formatTime(targetSec)}).`);
      }
    }
  },

  // --- Helpers ---
  isYouTube(url) {
    return /(?:youtube\.com|youtu\.be)/i.test(url || "");
  },

  postYouTubeCommand(iframeEl, func, args = []) {
    if (!iframeEl || !iframeEl.contentWindow) return;
    iframeEl.contentWindow.postMessage(
      JSON.stringify({ event: "command", func, args }),
      "*"
    );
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

  formatTime(totalSec) {
    const mins = Math.floor(totalSec / 60);
    const secs = String(totalSec % 60).padStart(2, "0");
    return `${mins}:${secs}`;
  }
};

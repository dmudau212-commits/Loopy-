(() => {
  // --- 1. ON-SCREEN CRASH & LAG MONITOR ---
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
        "background:rgba(17,27,33,0.96)",
        "color:#e9edef",
        "font-family:monospace",
        "font-size:12px",
        "line-height:1.4",
        "border:1px solid #ea4335",
        "display:none"
      ].join(";");
      (document.body || document.documentElement).appendChild(banner);
    }
    return banner;
  }

  function showScreenAlert(kind, message) {
    const banner = getOrCreateDiagBanner();
    banner.style.display = "block";
    banner.style.borderColor = kind === "LAG" ? "#ffaa00" : "#ea4335";
    banner.textContent = `[${kind}] ${message}`;
  }

  window.addEventListener("error", (event) => {
    const loc = event.filename ? ` (${event.filename.split("/").pop()}:${event.lineno})` : "";
    showScreenAlert("CRASH", `${event.message || "Script error"}${loc}`);
  });

  window.addEventListener("unhandledrejection", (event) => {
    const reason =
      event.reason && event.reason.message
        ? event.reason.message
        : String(event.reason || "Unhandled promise error");
    showScreenAlert("ERROR", reason);
  });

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

  // --- 2. SYNC + READY-GATE + TIMESTAMP LINK ENGINE ---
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
    placeholderEl: null,
    sendPeerMessage: null,
    logChat: null,

    init({ videoEl, iframeEl, placeholderEl, sendFn, logChat } = {}) {
      this.videoEl = videoEl || null;
      this.iframeEl = iframeEl || null;
      this.placeholderEl = placeholderEl || null;
      this.sendPeerMessage = typeof sendFn === "function" ? sendFn : null;
      this.logChat = typeof logChat === "function" ? logChat : () => {};
    },

    loadLink(rawUrl, { isHostRole = this.isHost, broadcast = true } = {}) {
      const url = (rawUrl || "").trim();
      if (!url) return;

      this.isHost = Boolean(isHostRole);
      this.isReady = false;
      this.hostStarted = false;
      this.hostStartEpoch = null;
      this.pausedOffsetSec = 0;
      this.baseUrl = url;
      this.stopReadyHold();

      if (this.placeholderEl) {
        this.placeholderEl.classList.add("hidden");
      }

      if (this.isDirectVideoFile(url)) {
        if (this.iframeEl) {
          this.iframeEl.classList.add("hidden");
          this.iframeEl.src = "about:blank";
        }
        if (this.videoEl) {
          this.videoEl.classList.remove("hidden");
          this.videoEl.src = url;
          this.videoEl.load();
        }
      } else {
        if (this.videoEl) {
          this.videoEl.pause();
          this.videoEl.classList.add("hidden");
          this.videoEl.removeAttribute("src");
        }
        if (this.iframeEl) {
          this.iframeEl.classList.remove("hidden");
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
      if (this.videoEl && !this.videoEl.classList.contains("hidden") && this.videoEl.src) {
        this.videoEl.muted = true;
        this.videoEl.play().catch(() => {});
        this.holdTimer = setInterval(() => {
          if (!this.hostStarted && this.videoEl.currentTime >= 1) {
            this.videoEl.currentTime = 0;
          }
        }, 200);
      } else if (this.iframeEl && !this.iframeEl.classList.contains("hidden") && this.isYouTube(this.baseUrl)) {
        this.postYouTubeCommand("seekTo", [0, true]);
        this.postYouTubeCommand("pauseVideo");
      }
    },

    stopReadyHold() {
      if (this.holdTimer) {
        clearInterval(this.holdTimer);
        this.holdTimer = null;
      }
      if (this.videoEl && !this.videoEl.classList.contains("hidden")) {
        this.videoEl.muted = false;
      }
    },

    onHostPlay({ broadcast = true, startEpoch = Date.now(), offsetSec = this.pausedOffsetSec } = {}) {
      this.hostStarted = true;
      this.hostStartEpoch = startEpoch;
      this.pausedOffsetSec = offsetSec;
      this.stopReadyHold();

      if (this.videoEl && !this.videoEl.classList.contains("hidden") && this.videoEl.src) {
        this.videoEl.play().catch(() => {});
      } else if (this.iframeEl && !this.iframeEl.classList.contains("hidden") && this.isYouTube(this.baseUrl)) {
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

    onHostPause({ broadcast = true, elapsedSec = null } = {}) {
      const current = typeof elapsedSec === "number" ? elapsedSec : this.getHostElapsedSeconds();
      this.hostStarted = false;
      this.hostStartEpoch = null;
      this.pausedOffsetSec = current;

      if (this.videoEl && !this.videoEl.classList.contains("hidden")) {
        this.videoEl.pause();
      }
      if (this.iframeEl && !this.iframeEl.classList.contains("hidden") && this.isYouTube(this.baseUrl)) {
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
      if (this.isHost && this.videoEl && !this.videoEl.classList.contains("hidden") && !Number.isNaN(this.videoEl.currentTime)) {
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

      if (this.videoEl && !this.videoEl.classList.contains("hidden") && this.videoEl.src) {
        const seekNow = () => {
          this.videoEl.currentTime = sec;
          if (this.hostStarted) this.videoEl.play().catch(() => {});
        };
        if (this.videoEl.readyState >= 1) seekNow();
        else this.videoEl.addEventListener("loadedmetadata", seekNow, { once: true });
        this.logChat(`Snapped video to host timestamp (${this.formatTime(sec)}).`);
        return;
      }

      if (this.iframeEl && !this.iframeEl.classList.contains("hidden") && this.isYouTube(this.baseUrl)) {
        this.postYouTubeCommand("seekTo", [sec, true]);
        if (this.hostStarted) this.postYouTubeCommand("playVideo");
        this.logChat(`Snapped YouTube to host timestamp (${this.formatTime(sec)}).`);
        return;
      }

      if (this.iframeEl && !this.iframeEl.classList.contains("hidden") && this.baseUrl) {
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
      } else if (msg.type === "HOST_PAUSE") {
        this.onHostPause({
          broadcast: false,
          elapsedSec: msg.pausedOffsetSec || 0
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

  // --- 3. LOOPY GC + PEERJS ROOM CONTROLLER ---
  document.addEventListener("DOMContentLoaded", () => {
    const authScreen = document.getElementById("auth-screen");
    const appScreen = document.getElementById("app-screen");
    const usernameInput = document.getElementById("username-input");
    const gcNameInput = document.getElementById("gc-name-input");
    const roomCodeInput = document.getElementById("room-code-input");
    const genCodeBtn = document.getElementById("gen-code-btn");
    const enterGcBtn = document.getElementById("enter-gc-btn");

    const gcAvatar = document.getElementById("gc-avatar");
    const gcTitle = document.getElementById("gc-title");
    const gcStatus = document.getElementById("gc-status");
    const copyCodeBtn = document.getElementById("copy-code-btn");
    const toggleWatchBtn = document.getElementById("toggle-watch-btn");
    const leaveGcBtn = document.getElementById("leave-gc-btn");

    const watchDock = document.getElementById("watch-dock");
    const localVideo = document.getElementById("local-video");
    const embedFrame = document.getElementById("embed-frame");
    const videoPlaceholder = document.getElementById("video-placeholder");
    const filePicker = document.getElementById("file-picker");
    const urlInput = document.getElementById("url-input");
    const loadUrlBtn = document.getElementById("load-url-btn");
    const syncNowBtn = document.getElementById("sync-now-btn");
    const readyBtn = document.getElementById("ready-btn");

    const chatFeed = document.getElementById("chat-feed");
    const msgInput = document.getElementById("msg-input");
    const sendBtn = document.getElementById("send-btn");

    let peer = null;
    let connections = [];
    let currentRoom = "";
    let currentUser = "";
    let isRoomHost = false;

    function makeCode() {
      const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
      let out = "LOOP-";
      for (let i = 0; i < 4; i++) {
        out += chars[Math.floor(Math.random() * chars.length)];
      }
      return out;
    }

    if (roomCodeInput && !roomCodeInput.value.trim()) {
      roomCodeInput.value = makeCode();
    }

    genCodeBtn?.addEventListener("click", () => {
      if (roomCodeInput) roomCodeInput.value = makeCode();
    });

    function appendSystemPill(text) {
      if (!chatFeed) return;
      const el = document.createElement("div");
      el.className = "system-pill";
      el.textContent = text;
      chatFeed.appendChild(el);
      chatFeed.scrollTop = chatFeed.scrollHeight;
    }

    function appendChatBubble(sender, text, isMe) {
      if (!chatFeed) return;
      const bubble = document.createElement("div");
      bubble.className = `msg-bubble ${isMe ? "me" : "other"}`;

      if (!isMe) {
        const senderEl = document.createElement("span");
        senderEl.className = "msg-sender";
        senderEl.textContent = sender;
        bubble.appendChild(senderEl);
      }

      const bodyEl = document.createElement("span");
      bodyEl.textContent = text;
      bubble.appendChild(bodyEl);

      const timeEl = document.createElement("span");
      timeEl.className = "msg-time";
      const now = new Date();
      timeEl.textContent = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
      bubble.appendChild(timeEl);

      chatFeed.appendChild(bubble);
      chatFeed.scrollTop = chatFeed.scrollHeight;
    }

    function broadcast(payload) {
      for (const conn of connections) {
        if (conn && conn.open) {
          try {
            conn.send(payload);
          } catch (err) {
            showScreenAlert("ERROR", `Send failed: ${err.message || err}`);
          }
        }
      }
    }

    function attachConnection(conn) {
      if (!conn) return;
      conn.on("open", () => {
        if (!connections.includes(conn)) connections.push(conn);
        appendSystemPill(`Connected peer (${connections.length} link${connections.length > 1 ? "s" : ""}).`);
        if (isRoomHost && loopySync.baseUrl) {
          conn.send({ type: "LOAD_LINK", url: loopySync.baseUrl });
        }
      });

      conn.on("data", (data) => {
        if (!data || !data.type) return;
        if (data.type === "CHAT") {
          appendChatBubble(data.sender || "Peer", data.text || "", false);
          return;
        }
        if (data.type === "READY_STATE") {
          appendSystemPill(`${data.sender || "Peer"} is ${data.ready ? "Ready" : "Not Ready"}.`);
          return;
        }
        loopySync.handlePeerMessage(data);
      });

      conn.on("close", () => {
        connections = connections.filter((c) => c !== conn);
      });
    }

    function connectPeerRoom(code) {
      if (typeof Peer === "undefined") {
        appendSystemPill("Offline / PeerJS still loading — chat & local player still work.");
        return;
      }

      const cleanId = `loopy-gc-${code.toLowerCase().replace(/[^a-z0-9-]/g, "")}`;
      try {
        peer = new Peer(cleanId);
        isRoomHost = true;
        loopySync.isHost = true;

        peer.on("open", () => {
          if (gcStatus) gcStatus.textContent = `@${currentUser} • Room: ${code} (Host)`;
          appendSystemPill(`Room ${code} active. Share code with friends.`);
        });

        peer.on("connection", (conn) => attachConnection(conn));

        peer.on("error", (err) => {
          if (err && err.type === "unavailable-id") {
            isRoomHost = false;
            loopySync.isHost = false;
            try {
              peer.destroy();
            } catch {}
            peer = new Peer();
            peer.on("open", () => {
              if (gcStatus) gcStatus.textContent = `@${currentUser} • Room: ${code}`;
              const guestConn = peer.connect(cleanId);
              attachConnection(guestConn);
            });
            peer.on("error", (guestErr) => {
              showScreenAlert("ERROR", `Peer connection: ${guestErr.message || guestErr.type}`);
            });
          } else {
            showScreenAlert("ERROR", `Peer error: ${err.message || err.type}`);
          }
        });
      } catch (err) {
        showScreenAlert("ERROR", `Peer init failed: ${err.message || err}`);
      }
    }

    loopySync.init({
      videoEl: localVideo,
      iframeEl: embedFrame,
      placeholderEl: videoPlaceholder,
      sendFn: (msg) => broadcast({ ...msg, sender: currentUser }),
      logChat: (txt) => appendSystemPill(txt)
    });

    enterGcBtn?.addEventListener("click", () => {
      currentUser = (usernameInput?.value || "").trim() || "guest";
      const gcName = (gcNameInput?.value || "").trim() || "Movie Night GC";
      currentRoom = (roomCodeInput?.value || "").trim().toUpperCase() || makeCode();
      if (roomCodeInput) roomCodeInput.value = currentRoom;

      if (gcAvatar) gcAvatar.textContent = gcName.charAt(0).toUpperCase() || "L";
      if (gcTitle) gcTitle.textContent = gcName;
      if (gcStatus) gcStatus.textContent = `@${currentUser} • Room: ${currentRoom}`;

      authScreen?.classList.remove("active");
      appScreen?.classList.add("active");

      connectPeerRoom(currentRoom);
    });

    copyCodeBtn?.addEventListener("click", () => {
      if (!currentRoom) return;
      navigator.clipboard?.writeText(currentRoom).catch(() => {});
      appendSystemPill(`Copied room code: ${currentRoom}`);
    });

    toggleWatchBtn?.addEventListener("click", () => {
      if (!watchDock) return;
      const isHidden = watchDock.classList.toggle("hidden");
      toggleWatchBtn.classList.toggle("active", !isHidden);
      syncNowBtn?.classList.toggle("hidden", isHidden);
    });

    leaveGcBtn?.addEventListener("click", () => {
      loopySync.stopReadyHold();
      try {
        peer?.destroy();
      } catch {}
      peer = null;
      connections = [];
      isRoomHost = false;
      loopySync.isHost = false;

      if (localVideo) {
        localVideo.pause();
        localVideo.removeAttribute("src");
        localVideo.classList.add("hidden");
      }
      if (embedFrame) {
        embedFrame.src = "about:blank";
        embedFrame.classList.add("hidden");
      }
      videoPlaceholder?.classList.remove("hidden");
      watchDock?.classList.add("hidden");
      toggleWatchBtn?.classList.remove("active");
      syncNowBtn?.classList.add("hidden");

      appScreen?.classList.remove("active");
      authScreen?.classList.add("active");
    });

    loadUrlBtn?.addEventListener("click", () => {
      const val = (urlInput?.value || "").trim();
      if (!val) return;
      loopySync.loadLink(val, { isHostRole: isRoomHost, broadcast: true });
    });

    filePicker?.addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const blobUrl = URL.createObjectURL(file);
      loopySync.loadLink(blobUrl, { isHostRole: isRoomHost, broadcast: true });
      appendSystemPill(`Loaded local file: ${file.name}`);
    });

    readyBtn?.addEventListener("click", () => {
      const nextReady = readyBtn.getAttribute("data-ready") !== "true";
      readyBtn.setAttribute("data-ready", String(nextReady));
      readyBtn.classList.toggle("is-ready", nextReady);
      readyBtn.textContent = nextReady ? "✅ Ready" : "⏳ Not Ready";
      loopySync.setReady(nextReady);
    });

    syncNowBtn?.addEventListener("click", () => {
      loopySync.onSyncButtonClick();
    });

    localVideo?.addEventListener("play", () => {
      if (isRoomHost) {
        loopySync.onHostPlay({
          broadcast: true,
          startEpoch: Date.now(),
          offsetSec: Math.floor(localVideo.currentTime || 0)
        });
      }
    });

    localVideo?.addEventListener("pause", () => {
      if (isRoomHost) {
        loopySync.onHostPause({
          broadcast: true,
          elapsedSec: Math.floor(localVideo.currentTime || 0)
        });
      }
    });

    function sendChatMessage() {
      const text = (msgInput?.value || "").trim();
      if (!text) return;
      appendChatBubble(currentUser || "me", text, true);
      broadcast({ type: "CHAT", sender: currentUser || "me", text });
      if (msgInput) msgInput.value = "";
    }

    sendBtn?.addEventListener("click", sendChatMessage);
    msgInput?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") sendChatMessage();
    });
  });
})();

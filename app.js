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
    localFileName: "",
    holdTimer: null,
    videoEl: null,
    iframeEl: null,
    placeholderEl: null,
    sendPeerMessage: null,
    logChat: null,
    onSyncEvent: null,

    init({ videoEl, iframeEl, placeholderEl, sendFn, logChat, onSyncEvent } = {}) {
      this.videoEl = videoEl || null;
      this.iframeEl = iframeEl || null;
      this.placeholderEl = placeholderEl || null;
      this.sendPeerMessage = typeof sendFn === "function" ? sendFn : null;
      this.logChat = typeof logChat === "function" ? logChat : () => {};
      this.onSyncEvent = typeof onSyncEvent === "function" ? onSyncEvent : () => {};
    },

    loadLink(rawUrl, { isHostRole = this.isHost, broadcast = true, fileName = "" } = {}) {
      const url = (rawUrl || "").trim();
      if (!url) return;

      const isBlob = /^blob:/i.test(url);
      this.isHost = Boolean(isHostRole);
      this.isReady = false;
      this.hostStarted = false;
      this.hostStartEpoch = null;
      this.pausedOffsetSec = 0;
      this.baseUrl = isBlob ? "" : url;
      this.localFileName = isBlob ? fileName : "";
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
          if (!this.isHost && isBlob) {
            this.videoEl.currentTime = 0;
            this.videoEl.pause();
          }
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
        if (isBlob && this.isHost) {
          this.sendPeerMessage({ type: "HOST_LOCAL_FILE", fileName: fileName || "video" });
        } else if (!isBlob) {
          this.sendPeerMessage({ type: "LOAD_LINK", url });
        }
      }
    },

    setReady(readyState) {
      this.isReady = Boolean(readyState);
      if (this.isReady && !this.hostStarted && !this.isHost) {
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
        this.videoEl.currentTime = 0;
        this.videoEl.pause();
        this.holdTimer = setInterval(() => {
          if (!this.hostStarted && !this.videoEl.paused) {
            this.videoEl.pause();
            this.videoEl.currentTime = 0;
          }
        }, 250);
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
    },

    onHostPlay({ broadcast = true, startEpoch = Date.now(), offsetSec = this.pausedOffsetSec } = {}) {
      this.hostStarted = true;
      this.hostStartEpoch = startEpoch;
      this.pausedOffsetSec = offsetSec;
      this.stopReadyHold();

      if (this.videoEl && !this.videoEl.classList.contains("hidden") && this.videoEl.src) {
        if (!this.isHost && Math.abs((this.videoEl.currentTime || 0) - offsetSec) > 1.5) {
          this.videoEl.currentTime = offsetSec;
        }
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
        this.onSyncEvent({ selfSyncedAt: sec });
        this.logChat(`Broadcasted host timestamp (${this.formatTime(sec)}) to GC.`);
        return;
      }

      if (this.sendPeerMessage) {
        this.sendPeerMessage({ type: "SYNC_REQUEST" });
      }
      this.logChat("Syncing to Host...");
    },

    applyTimestampSync(targetSec, shouldPlay = this.hostStarted) {
      const sec = Math.max(0, Math.floor(targetSec));
      this.stopReadyHold();

      if (this.videoEl && !this.videoEl.classList.contains("hidden") && this.videoEl.src) {
        const seekNow = () => {
          this.videoEl.currentTime = sec;
          if (shouldPlay) this.videoEl.play().catch(() => {});
          else this.videoEl.pause();
        };
        if (this.videoEl.readyState >= 1) seekNow();
        else this.videoEl.addEventListener("loadedmetadata", seekNow, { once: true });
      } else if (this.iframeEl && !this.iframeEl.classList.contains("hidden") && this.isYouTube(this.baseUrl)) {
        this.postYouTubeCommand("seekTo", [sec, true]);
        if (shouldPlay) this.postYouTubeCommand("playVideo");
        else this.postYouTubeCommand("pauseVideo");
      } else if (this.iframeEl && !this.iframeEl.classList.contains("hidden") && this.baseUrl) {
        this.iframeEl.src = this.buildTimestampUrl(this.baseUrl, sec);
      }

      this.onSyncEvent({ selfSyncedAt: sec });
      if (this.sendPeerMessage) {
        this.sendPeerMessage({ type: "SYNC_ACK", syncedSec: sec });
      }
      this.logChat(`Synced to Host (${this.formatTime(sec)}).`);
    },

    handlePeerMessage(msg, senderName = "") {
      if (!msg || !msg.type) return;
      if (msg.type === "HOST_LOCAL_FILE" && !this.isHost) {
        this.hostStarted = false;
        this.logChat(`Host loaded local file: "${msg.fileName}". Pick the same file from Phone File, tap Sync, and wait for Host to press Play.`);
      } else if (msg.type === "LOAD_LINK" && !this.isHost) {
        this.loadLink(msg.url, { isHostRole: false, broadcast: false });
      } else if (msg.type === "HOST_PLAY" && !this.isHost) {
        this.onHostPlay({
          broadcast: false,
          startEpoch: msg.hostStartEpoch || Date.now(),
          offsetSec: msg.pausedOffsetSec || 0
        });
      } else if (msg.type === "HOST_PAUSE" && !this.isHost) {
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
        this.applyTimestampSync(msg.targetSec ?? this.getHostElapsedSeconds(), this.hostStarted);
      } else if (msg.type === "SYNC_ACK") {
        this.onSyncEvent({ peerName: msg.sender || senderName, syncedSec: msg.syncedSec ?? 0 });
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

  // --- 3. LOOPY v1.0.0 GC + PEERJS ROOM CONTROLLER ---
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
    const memberCountEl = document.getElementById("member-count");
    const membersBtn = document.getElementById("members-btn");
    const membersDrawer = document.getElementById("members-drawer");
    const closeMembersBtn = document.getElementById("close-members-btn");
    const membersList = document.getElementById("members-list");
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
    const typingIndicator = document.getElementById("typing-indicator");
    const msgInput = document.getElementById("msg-input");
    const sendBtn = document.getElementById("send-btn");

    const stickerToggleBtn = document.getElementById("sticker-toggle-btn");
    const closeStickerBtn = document.getElementById("close-sticker-btn");
    const stickerStudioToggle = document.getElementById("sticker-studio-toggle");
    const stickerCreator = document.getElementById("sticker-creator");
    const stickerCanvas = document.getElementById("sticker-canvas");
    const stickerFileInput = document.getElementById("sticker-file-input");
    const stickerCaptionInput = document.getElementById("sticker-caption-input");
    const saveCreatedStickerBtn = document.getElementById("save-created-sticker-btn");
    const cancelCreatorBtn = document.getElementById("cancel-creator-btn");
    const stickerDrawer = document.getElementById("sticker-drawer");
    const stickerGrid = document.getElementById("sticker-grid");

    let peer = null;
    let connections = [];
    let currentRoom = "";
    let currentUser = "";
    let isRoomHost = false;
    let selfSyncedSec = null;
    let pendingStickerImg = null;

    const roster = new Map();
    const typingUsers = new Set();
    let isTypingLocal = false;
    let typingStopTimer = null;

    const SENDER_COLORS = ["#53bdeb", "#ff9f43", "#a29bfe", "#f368e0", "#00e5a8", "#ffd166"];
    function getUserColor(name) {
      let hash = 0;
      const str = String(name || "user");
      for (let i = 0; i < str.length; i++) {
        hash = str.charCodeAt(i) + ((hash << 5) - hash);
      }
      return SENDER_COLORS[Math.abs(hash) % SENDER_COLORS.length];
    }

    function renderRoster() {
      const total = 1 + roster.size;
      if (memberCountEl) memberCountEl.textContent = String(total);
      if (!membersList) return;

      membersList.innerHTML = "";
      const entries = [
        {
          name: `${currentUser || "You"} (You)`,
          isHost: isRoomHost,
          ready: loopySync.isReady,
          syncedSec: isRoomHost ? loopySync.getHostElapsedSeconds() : selfSyncedSec
        },
        ...Array.from(roster.values())
      ];

      for (const m of entries) {
        const row = document.createElement("div");
        row.className = "member-row";

        const left = document.createElement("span");
        left.textContent = `${m.name}${m.isHost ? " • Host" : ""}`;
        row.appendChild(left);

        const tag = document.createElement("span");
        if (typeof m.syncedSec === "number") {
          tag.className = "sync-tag synced";
          tag.textContent = `Synced ${loopySync.formatTime(m.syncedSec)}`;
        } else if (m.ready) {
          tag.className = "sync-tag ready";
          tag.textContent = "Ready";
        } else {
          tag.className = "sync-tag waiting";
          tag.textContent = "Waiting";
        }
        row.appendChild(tag);
        membersList.appendChild(row);
      }
    }

    // --- TIKTOK-STYLE STICKER STUDIO ---
    function getStickerKey() {
      return `loopy_stickers_${(currentUser || "guest").toLowerCase()}`;
    }

    function loadUserStickers() {
      try {
        const raw = localStorage.getItem(getStickerKey());
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }

    function saveUserStickers(list) {
      try {
        localStorage.setItem(getStickerKey(), JSON.stringify(list.slice(0, 30)));
      } catch {
        appendSystemPill("Sticker storage full — delete a few old stickers first.");
      }
    }

    function addStickerSrc(src) {
      const clean = String(src || "").trim();
      if (!clean) return;
      const list = loadUserStickers();
      if (!list.includes(clean)) {
        list.unshift(clean);
        saveUserStickers(list);
      }
      renderStickerGrid();
    }

    function removeStickerSrc(src) {
      const list = loadUserStickers().filter((item) => item !== src);
      saveUserStickers(list);
      renderStickerGrid();
    }

    function drawStickerPreview() {
      if (!stickerCanvas) return;
      const ctx = stickerCanvas.getContext("2d");
      const size = stickerCanvas.width;
      ctx.clearRect(0, 0, size, size);

      if (pendingStickerImg) {
        const iw = pendingStickerImg.width;
        const ih = pendingStickerImg.height;
        const side = Math.min(iw, ih);
        const sx = (iw - side) / 2;
        const sy = (ih - side) / 2;
        ctx.drawImage(pendingStickerImg, sx, sy, side, side, 0, 0, size, size);
      } else {
        ctx.fillStyle = "#0e1a22";
        ctx.fillRect(0, 0, size, size);
        ctx.fillStyle = "#6c808f";
        ctx.font = "bold 16px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("Pick a photo", size / 2, size / 2 + 6);
      }

      const caption = (stickerCaptionInput?.value || "").trim().toUpperCase();
      if (caption) {
        ctx.font = "900 28px sans-serif";
        ctx.textAlign = "center";
        ctx.lineWidth = 5;
        ctx.strokeStyle = "#000000";
        ctx.fillStyle = "#ffffff";
        ctx.strokeText(caption, size / 2, size - 20, size - 16);
        ctx.fillText(caption, size / 2, size - 20, size - 16);
      }
    }

    function renderStickerGrid() {
      if (!stickerGrid) return;
      const list = loadUserStickers();
      stickerGrid.innerHTML = "";

      if (list.length === 0) {
        const empty = document.createElement("div");
        empty.className = "system-pill";
        empty.style.gridColumn = "1 / -1";
        empty.textContent = "No stickers yet. Tap + Create to make one from any photo!";
        stickerGrid.appendChild(empty);
        return;
      }

      for (const src of list) {
        const tile = document.createElement("div");
        tile.className = "sticker-tile";

        const img = document.createElement("img");
        img.src = src;
        img.alt = "Custom sticker";
        img.addEventListener("click", () => {
          sendSticker(src);
          stickerDrawer?.classList.add("hidden");
        });
        tile.appendChild(img);

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "sticker-del";
        delBtn.textContent = "✕";
        delBtn.title = "Delete sticker";
        delBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          removeStickerSrc(src);
        });
        tile.appendChild(delBtn);

        stickerGrid.appendChild(tile);
      }
    }

    function sendSticker(src) {
      appendStickerBubble(currentUser || "me", src, true, isRoomHost);
      broadcast({ type: "STICKER", sender: currentUser || "me", src, isHost: isRoomHost });
    }

    stickerToggleBtn?.addEventListener("click", () => {
      stickerDrawer?.classList.toggle("hidden");
      renderStickerGrid();
      drawStickerPreview();
    });

    closeStickerBtn?.addEventListener("click", () => {
      stickerDrawer?.classList.add("hidden");
    });

    stickerStudioToggle?.addEventListener("click", () => {
      stickerCreator?.classList.toggle("hidden");
      drawStickerPreview();
    });

    cancelCreatorBtn?.addEventListener("click", () => {
      pendingStickerImg = null;
      if (stickerCaptionInput) stickerCaptionInput.value = "";
      stickerCreator?.classList.add("hidden");
      drawStickerPreview();
    });

    stickerFileInput?.addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          pendingStickerImg = img;
          drawStickerPreview();
        };
        img.src = String(reader.result || "");
      };
      reader.readAsDataURL(file);
      e.target.value = "";
    });

    stickerCaptionInput?.addEventListener("input", drawStickerPreview);

    saveCreatedStickerBtn?.addEventListener("click", () => {
      if (!pendingStickerImg || !stickerCanvas) return;
      const dataUrl = stickerCanvas.toDataURL("image/webp", 0.72);
      addStickerSrc(dataUrl);
      pendingStickerImg = null;
      if (stickerCaptionInput) stickerCaptionInput.value = "";
      stickerCreator?.classList.add("hidden");
      drawStickerPreview();
    });

    membersBtn?.addEventListener("click", () => {
      membersDrawer?.classList.toggle("hidden");
      renderRoster();
    });

    closeMembersBtn?.addEventListener("click", () => {
      membersDrawer?.classList.add("hidden");
    });

    function updateTypingBanner() {
      if (!typingIndicator) return;
      const list = Array.from(typingUsers);
      if (list.length === 0) {
        typingIndicator.textContent = "";
        typingIndicator.classList.add("hidden");
        return;
      }
      typingIndicator.textContent =
        list.length === 1
          ? `${list[0]} is typing...`
          : `${list.join(", ")} are typing...`;
      typingIndicator.classList.remove("hidden");
    }

    function sendTypingState(active) {
      if (isTypingLocal === active) return;
      isTypingLocal = active;
      broadcast({ type: "TYPING", sender: currentUser || "guest", active });
    }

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

    let scrollPending = false;
    function scrollToBottom() {
      if (!chatFeed || scrollPending) return;
      scrollPending = true;
      requestAnimationFrame(() => {
        chatFeed.scrollTop = chatFeed.scrollHeight;
        scrollPending = false;
      });
    }

    function appendSystemPill(text) {
      if (!chatFeed) return;
      const el = document.createElement("div");
      el.className = "system-pill";
      el.textContent = text;
      chatFeed.appendChild(el);
      scrollToBottom();
    }

    function buildSenderRow(sender, senderIsHost) {
      const row = document.createElement("div");
      row.className = "msg-sender-row";

      const senderEl = document.createElement("span");
      senderEl.className = "msg-sender";
      senderEl.style.color = getUserColor(sender);
      senderEl.textContent = sender;
      row.appendChild(senderEl);

      if (senderIsHost) {
        const badge = document.createElement("span");
        badge.className = "role-badge";
        badge.textContent = "Host";
        row.appendChild(badge);
      }
      return row;
    }

    function appendChatBubble(sender, text, isMe, senderIsHost = false) {
      if (!chatFeed) return;
      const bubble = document.createElement("div");
      bubble.className = `msg-bubble ${isMe ? "me" : "other"}`;

      if (!isMe) bubble.appendChild(buildSenderRow(sender, senderIsHost));

      const bodyEl = document.createElement("span");
      bodyEl.textContent = text;
      bubble.appendChild(bodyEl);

      const timeEl = document.createElement("span");
      timeEl.className = "msg-time";
      const now = new Date();
      timeEl.textContent = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
      bubble.appendChild(timeEl);

      chatFeed.appendChild(bubble);
      scrollToBottom();
    }

    function appendStickerBubble(sender, src, isMe, senderIsHost = false) {
      if (!chatFeed) return;
      const bubble = document.createElement("div");
      bubble.className = `msg-bubble sticker-bubble ${isMe ? "me" : "other"}`;

      if (!isMe) bubble.appendChild(buildSenderRow(sender, senderIsHost));

      const wrap = document.createElement("div");
      wrap.className = "sticker-msg-wrap";

      const img = document.createElement("img");
      img.className = "sticker-img";
      img.src = src;
      img.alt = `${sender} sticker`;
      wrap.appendChild(img);

      if (!isMe) {
        const saveBtn = document.createElement("button");
        saveBtn.type = "button";
        saveBtn.className = "sticker-save-pill";
        const alreadySaved = loadUserStickers().includes(src);
        saveBtn.textContent = alreadySaved ? "Saved ✓" : "+ Save";
        if (alreadySaved) saveBtn.classList.add("saved");

        saveBtn.addEventListener("click", () => {
          addStickerSrc(src);
          saveBtn.textContent = "Saved ✓";
          saveBtn.classList.add("saved");
        });
        wrap.appendChild(saveBtn);
      }

      bubble.appendChild(wrap);
      chatFeed.appendChild(bubble);
      scrollToBottom();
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
      const connKey = conn.peer || `conn-${Math.random().toString(36).slice(2, 8)}`;

      conn.on("open", () => {
        if (!connections.includes(conn)) connections.push(conn);
        conn.send({
          type: "HELLO",
          sender: currentUser,
          isHost: isRoomHost,
          ready: loopySync.isReady,
          syncedSec: isRoomHost ? loopySync.getHostElapsedSeconds() : selfSyncedSec
        });
        if (isRoomHost) {
          if (loopySync.baseUrl) {
            conn.send({ type: "LOAD_LINK", url: loopySync.baseUrl });
          } else if (loopySync.localFileName) {
            conn.send({ type: "HOST_LOCAL_FILE", fileName: loopySync.localFileName });
          }
        }
        renderRoster();
      });

      conn.on("data", (data) => {
        if (!data || !data.type) return;
        const peerName = data.sender || conn._peerUser || "Peer";

        if (data.type === "HELLO") {
          conn._peerUser = peerName;
          roster.set(connKey, {
            name: peerName,
            isHost: Boolean(data.isHost),
            ready: Boolean(data.ready),
            syncedSec: typeof data.syncedSec === "number" ? data.syncedSec : null
          });
          appendSystemPill(`${peerName}${data.isHost ? " (Host)" : ""} joined the GC.`);
          renderRoster();
          return;
        }
        if (data.type === "TYPING") {
          if (data.active) typingUsers.add(peerName);
          else typingUsers.delete(peerName);
          updateTypingBanner();
          return;
        }
        if (data.type === "CHAT") {
          typingUsers.delete(peerName);
          updateTypingBanner();
          appendChatBubble(peerName, data.text || "", false, Boolean(data.isHost));
          return;
        }
        if (data.type === "STICKER" && data.src) {
          appendStickerBubble(peerName, data.src, false, Boolean(data.isHost));
          return;
        }
        if (data.type === "READY_STATE") {
          const entry = roster.get(connKey) || { name: peerName, isHost: false, ready: false, syncedSec: null };
          entry.ready = Boolean(data.ready);
          roster.set(connKey, entry);
          appendSystemPill(`${peerName} is ${entry.ready ? "Ready" : "Not Ready"}.`);
          renderRoster();
          return;
        }
        if (data.type === "SYNC_ACK") {
          const entry = roster.get(connKey) || { name: peerName, isHost: false, ready: true, syncedSec: null };
          entry.syncedSec = data.syncedSec ?? 0;
          roster.set(connKey, entry);
          renderRoster();
          return;
        }
        loopySync.handlePeerMessage(data, peerName);
      });

      conn.on("close", () => {
        roster.delete(connKey);
        if (conn._peerUser) {
          typingUsers.delete(conn._peerUser);
          updateTypingBanner();
          appendSystemPill(`${conn._peerUser} left the GC.`);
        }
        connections = connections.filter((c) => c !== conn);
        renderRoster();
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
        renderRoster();

        peer.on("open", () => {
          if (gcStatus) gcStatus.textContent = `@${currentUser} • Room: ${code} (Host)`;
          appendSystemPill(`Room ${code} active. You are Host.`);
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
              if (gcStatus) gcStatus.textContent = `@${currentUser} • Room: ${code} (Guest)`;
              const guestConn = peer.connect(cleanId, { reliable: true });
              attachConnection(guestConn);
              renderRoster();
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
      sendFn: (msg) => broadcast({ ...msg, sender: currentUser, isHost: isRoomHost }),
      logChat: (txt) => appendSystemPill(txt),
      onSyncEvent: ({ selfSyncedAt } = {}) => {
        if (typeof selfSyncedAt === "number") selfSyncedSec = selfSyncedAt;
        renderRoster();
      }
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
      renderRoster();
      renderStickerGrid();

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
      sendTypingState(false);
      typingUsers.clear();
      updateTypingBanner();
      roster.clear();
      selfSyncedSec = null;
      pendingStickerImg = null;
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
      membersDrawer?.classList.add("hidden");
      stickerDrawer?.classList.add("hidden");
      stickerCreator?.classList.add("hidden");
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
      loopySync.loadLink(blobUrl, { isHostRole: isRoomHost, broadcast: isRoomHost, fileName: file.name });
      appendSystemPill(
        isRoomHost
          ? `Loaded local file: ${file.name}. Waiting for guests to pick their copy & tap Sync.`
          : `Loaded local file: ${file.name}. Tap Ready or Sync and wait for Host to press Play.`
      );
    });

    readyBtn?.addEventListener("click", () => {
      const nextReady = readyBtn.getAttribute("data-ready") !== "true";
      readyBtn.setAttribute("data-ready", String(nextReady));
      readyBtn.classList.toggle("is-ready", nextReady);
      readyBtn.textContent = nextReady ? "✅ Ready" : "⏳ Not Ready";
      loopySync.setReady(nextReady);
      renderRoster();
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

    msgInput?.addEventListener("input", () => {
      if (msgInput.value.trim().length > 0) {
        sendTypingState(true);
        clearTimeout(typingStopTimer);
        typingStopTimer = setTimeout(() => sendTypingState(false), 1800);
      } else {
        clearTimeout(typingStopTimer);
        sendTypingState(false);
      }
    });

    function sendChatMessage() {
      const text = (msgInput?.value || "").trim();
      if (!text) return;
      clearTimeout(typingStopTimer);
      sendTypingState(false);
      if (msgInput) {
        msgInput.value = "";
        msgInput.focus();
      }
      appendChatBubble(currentUser || "me", text, true, isRoomHost);
      broadcast({ type: "CHAT", sender: currentUser || "me", text, isHost: isRoomHost });
    }

    sendBtn?.addEventListener("click", sendChatMessage);
    msgInput?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") sendChatMessage();
    });
  });
})();

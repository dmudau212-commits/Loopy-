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
      this.onSyncEvent({ mediaUrl: this.baseUrl, localFileName: this.localFileName });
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
        this.localFileName = msg.fileName || "video";
        this.onSyncEvent({ localFileName: this.localFileName });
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

  // --- 3. LOOPY GC + PERSISTENCE + KEY AUTH CONTROLLER ---
  document.addEventListener("DOMContentLoaded", () => {
    const authScreen = document.getElementById("auth-screen");
    const appScreen = document.getElementById("app-screen");
    const usernameInput = document.getElementById("username-input");
    const accessKeyInput = document.getElementById("access-key-input");
    const genKeyBtn = document.getElementById("gen-key-btn");
    const keyHint = document.getElementById("key-hint");
    const gcNameInput = document.getElementById("gc-name-input");
    const roomCodeInput = document.getElementById("room-code-input");
    const genCodeBtn = document.getElementById("gen-code-btn");
    const enterGcBtn = document.getElementById("enter-gc-btn");
    const savedRoomsSection = document.getElementById("saved-rooms-section");
    const savedRoomsList = document.getElementById("saved-rooms-list");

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

    const pinnedBar = document.getElementById("pinned-bar");
    const pinnedPreview = document.getElementById("pinned-preview");
    const unpinBtn = document.getElementById("unpin-btn");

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
    let currentGcName = "Movie Night GC";
    let currentUser = "";
    let isRoomHost = false;
    let selfSyncedSec = null;
    let pendingStickerImg = null;

    const roster = new Map();
    const typingUsers = new Set();
    let isTypingLocal = false;
    let typingStopTimer = null;

    const ROOMS_INDEX_KEY = "loopy_rooms_index_v1";
    const AUTH_KEY = "loopy_auth_v1";

    // --- KEY / PASSWORD AUTH (NO EMAIL / NO PHONE) ---
    function generateAccessKey() {
      const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
      let out = "LPK-";
      for (let i = 0; i < 8; i++) out += chars[Math.floor(Math.random() * chars.length)];
      return out;
    }

    function hashKey(str) {
      let h = 2166136261;
      for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return (h >>> 0).toString(16);
    }

    function loadSavedAuth() {
      try {
        return JSON.parse(localStorage.getItem(AUTH_KEY) || "null");
      } catch {
        return null;
      }
    }

    const existingAuth = loadSavedAuth();
    if (existingAuth) {
      if (usernameInput && existingAuth.username) usernameInput.value = existingAuth.username;
      if (keyHint) keyHint.textContent = "Saved key/password detected — enter it to unlock.";
    }

    genKeyBtn?.addEventListener("click", () => {
      const key = generateAccessKey();
      if (accessKeyInput) {
        accessKeyInput.type = "text";
        accessKeyInput.value = key;
      }
      if (keyHint) keyHint.textContent = `Generated key: ${key} (save it somewhere safe)`;
    });

    // --- ROOM PERSISTENCE ---
    function roomStorageKey(code) {
      return `loopy_room_${String(code || "").toUpperCase()}`;
    }

    function getRoomsIndex() {
      try {
        const list = JSON.parse(localStorage.getItem(ROOMS_INDEX_KEY) || "[]");
        return Array.isArray(list) ? list : [];
      } catch {
        return [];
      }
    }

    function loadRoomState(code) {
      try {
        const raw = localStorage.getItem(roomStorageKey(code));
        const parsed = raw ? JSON.parse(raw) : null;
        return parsed || {
          code: String(code || "").toUpperCase(),
          name: "Movie Night GC",
          mediaUrl: "",
          localFileName: "",
          pinned: null,
          messages: [],
          updatedAt: Date.now()
        };
      } catch {
        return { code, name: "Movie Night GC", mediaUrl: "", localFileName: "", pinned: null, messages: [], updatedAt: Date.now() };
      }
    }

    function saveRoomState(state) {
      if (!state || !state.code) return;
      state.updatedAt = Date.now();
      state.messages = (state.messages || []).slice(-120);
      try {
        localStorage.setItem(roomStorageKey(state.code), JSON.stringify(state));
        const idx = getRoomsIndex().filter((r) => r.code !== state.code);
        idx.unshift({ code: state.code, name: state.name, updatedAt: state.updatedAt });
        localStorage.setItem(ROOMS_INDEX_KEY, JSON.stringify(idx.slice(0, 15)));
      } catch {}
    }

    function renderSavedRooms() {
      if (!savedRoomsSection || !savedRoomsList) return;
      const rooms = getRoomsIndex();
      savedRoomsList.innerHTML = "";
      if (rooms.length === 0) {
        savedRoomsSection.classList.add("hidden");
        return;
      }
      savedRoomsSection.classList.remove("hidden");
      for (const r of rooms) {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "saved-room-chip";
        const label = document.createElement("span");
        label.textContent = r.name || r.code;
        const codeTag = document.createElement("span");
        codeTag.className = "saved-room-code";
        codeTag.textContent = r.code;
        chip.appendChild(label);
        chip.appendChild(codeTag);
        chip.addEventListener("click", () => {
          if (roomCodeInput) roomCodeInput.value = r.code;
          const st = loadRoomState(r.code);
          if (gcNameInput && st.name) gcNameInput.value = st.name;
        });
        savedRoomsList.appendChild(chip);
      }
    }
    renderSavedRooms();

    let activeRoomState = null;

    function renderPinnedBar() {
      if (!pinnedBar || !pinnedPreview) return;
      const pin = activeRoomState && activeRoomState.pinned;
      if (!pin) {
        pinnedBar.classList.add("hidden");
        pinnedPreview.innerHTML = "";
        return;
      }
      pinnedBar.classList.remove("hidden");
      pinnedPreview.innerHTML = "";
      if (pin.kind === "sticker" && pin.src) {
        const img = document.createElement("img");
        img.className = "pinned-thumb";
        img.src = pin.src;
        pinnedPreview.appendChild(img);
      }
      const txt = document.createElement("span");
      txt.textContent = pin.kind === "sticker" ? `${pin.sender}: Sticker` : `${pin.sender}: ${pin.text || ""}`;
      pinnedPreview.appendChild(txt);
    }

    function setPinnedMessage(item, broadcastChange = true) {
      if (!activeRoomState) return;
      activeRoomState.pinned = item ? {
        id: item.id,
        kind: item.kind,
        sender: item.sender,
        text: item.text || "",
        src: item.src || ""
      } : null;
      saveRoomState(activeRoomState);
      renderPinnedBar();
      if (broadcastChange) {
        broadcast({ type: "PIN_MSG", sender: currentUser, pinned: activeRoomState.pinned });
      }
    }

    unpinBtn?.addEventListener("click", () => setPinnedMessage(null, true));

    function deleteMessageById(msgId, broadcastChange = true) {
      if (!activeRoomState || !msgId) return;
      activeRoomState.messages = (activeRoomState.messages || []).filter((m) => m.id !== msgId);
      if (activeRoomState.pinned && activeRoomState.pinned.id === msgId) {
        activeRoomState.pinned = null;
        renderPinnedBar();
      }
      saveRoomState(activeRoomState);
      const node = chatFeed?.querySelector(`[data-msg-id="${msgId}"]`);
      if (node) node.remove();
      if (broadcastChange) {
        broadcast({ type: "DELETE_MSG", sender: currentUser, msgId });
      }
    }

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
      const msgId = `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const item = { id: msgId, kind: "sticker", sender: currentUser || "me", src, isHost: isRoomHost, time: formatClock() };
      recordMessage(item);
      appendStickerBubble(item, true);
      broadcast({ type: "STICKER", ...item });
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

    function formatClock() {
      const now = new Date();
      return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    }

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

    function recordMessage(item) {
      if (!activeRoomState) return;
      activeRoomState.messages = activeRoomState.messages || [];
      if (!activeRoomState.messages.some((m) => m.id === item.id)) {
        activeRoomState.messages.push(item);
        saveRoomState(activeRoomState);
      }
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

    function buildMessageActions(item) {
      const actions = document.createElement("div");
      actions.className = "msg-actions";

      const pinBtn = document.createElement("button");
      pinBtn.type = "button";
      pinBtn.className = "msg-act-btn";
      pinBtn.textContent = "📌 Pin";
      pinBtn.addEventListener("click", () => setPinnedMessage(item, true));
      actions.appendChild(pinBtn);

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "msg-act-btn del";
      delBtn.textContent = "Delete";
      delBtn.addEventListener("click", () => deleteMessageById(item.id, true));
      actions.appendChild(delBtn);

      return actions;
    }

    function appendChatBubble(item, isMe) {
      if (!chatFeed) return;
      const bubble = document.createElement("div");
      bubble.className = `msg-bubble ${isMe ? "me" : "other"}`;
      if (item.id) bubble.dataset.msgId = item.id;

      if (!isMe) bubble.appendChild(buildSenderRow(item.sender, Boolean(item.isHost)));

      const bodyEl = document.createElement("span");
      bodyEl.textContent = item.text || "";
      bubble.appendChild(bodyEl);

      const timeEl = document.createElement("span");
      timeEl.className = "msg-time";
      timeEl.textContent = item.time || formatClock();
      bubble.appendChild(timeEl);

      bubble.appendChild(buildMessageActions(item));
      chatFeed.appendChild(bubble);
      scrollToBottom();
    }

    function appendStickerBubble(item, isMe) {
      if (!chatFeed) return;
      const bubble = document.createElement("div");
      bubble.className = `msg-bubble sticker-bubble ${isMe ? "me" : "other"}`;
      if (item.id) bubble.dataset.msgId = item.id;

      if (!isMe) bubble.appendChild(buildSenderRow(item.sender, Boolean(item.isHost)));

      const wrap = document.createElement("div");
      wrap.className = "sticker-msg-wrap";

      const img = document.createElement("img");
      img.className = "sticker-img";
      img.src = item.src;
      img.alt = `${item.sender} sticker`;
      wrap.appendChild(img);

      if (!isMe) {
        const saveBtn = document.createElement("button");
        saveBtn.type = "button";
        saveBtn.className = "sticker-save-pill";
        const alreadySaved = loadUserStickers().includes(item.src);
        saveBtn.textContent = alreadySaved ? "Saved ✓" : "+ Save";
        if (alreadySaved) saveBtn.classList.add("saved");

        saveBtn.addEventListener("click", () => {
          addStickerSrc(item.src);
          saveBtn.textContent = "Saved ✓";
          saveBtn.classList.add("saved");
        });
        wrap.appendChild(saveBtn);
      }

      bubble.appendChild(wrap);
      bubble.appendChild(buildMessageActions(item));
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
          const item = {
            id: data.id || `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            kind: "text",
            sender: peerName,
            text: data.text || "",
            isHost: Boolean(data.isHost),
            time: data.time || formatClock()
          };
          recordMessage(item);
          appendChatBubble(item, false);
          return;
        }
        if (data.type === "STICKER" && data.src) {
          const item = {
            id: data.id || `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            kind: "sticker",
            sender: peerName,
            src: data.src,
            isHost: Boolean(data.isHost),
            time: data.time || formatClock()
          };
          recordMessage(item);
          appendStickerBubble(item, false);
          return;
        }
        if (data.type === "DELETE_MSG" && data.msgId) {
          deleteMessageById(data.msgId, false);
          return;
        }
        if (data.type === "PIN_MSG") {
          if (activeRoomState) {
            activeRoomState.pinned = data.pinned || null;
            saveRoomState(activeRoomState);
            renderPinnedBar();
          }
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
        appendSystemPill("Offline / PeerJS still loading — saved chat & local player still work.");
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
      onSyncEvent: ({ selfSyncedAt, mediaUrl, localFileName } = {}) => {
        if (typeof selfSyncedAt === "number") selfSyncedSec = selfSyncedAt;
        if (activeRoomState) {
          if (typeof mediaUrl === "string") activeRoomState.mediaUrl = mediaUrl;
          if (typeof localFileName === "string") activeRoomState.localFileName = localFileName;
          saveRoomState(activeRoomState);
        }
        renderRoster();
      }
    });

    enterGcBtn?.addEventListener("click", () => {
      currentUser = (usernameInput?.value || "").trim() || "guest";
      const rawKey = (accessKeyInput?.value || "").trim();
      const authRecord = loadSavedAuth();
      if (rawKey) {
        const hash = hashKey(rawKey);
        if (authRecord && authRecord.username === currentUser && authRecord.keyHash && authRecord.keyHash !== hash) {
          showScreenAlert("ERROR", "Wrong access key/password for this username.");
          return;
        }
        try {
          localStorage.setItem(AUTH_KEY, JSON.stringify({ username: currentUser, keyHash: hash }));
        } catch {}
      }

      currentGcName = (gcNameInput?.value || "").trim() || "Movie Night GC";
      currentRoom = (roomCodeInput?.value || "").trim().toUpperCase() || makeCode();
      if (roomCodeInput) roomCodeInput.value = currentRoom;

      activeRoomState = loadRoomState(currentRoom);
      activeRoomState.name = currentGcName;
      saveRoomState(activeRoomState);

      if (gcAvatar) gcAvatar.textContent = currentGcName.charAt(0).toUpperCase() || "L";
      if (gcTitle) gcTitle.textContent = currentGcName;
      if (gcStatus) gcStatus.textContent = `@${currentUser} • Room: ${currentRoom}`;

      // Restore saved messages & pin
      if (chatFeed) {
        chatFeed.innerHTML = `<div class="system-pill">Welcome to Loopy! Tap <b>🎬 Watch</b> above to open the movie player.</div>`;
        for (const item of activeRoomState.messages || []) {
          const isMe = item.sender === currentUser;
          if (item.kind === "sticker") appendStickerBubble(item, isMe);
          else appendChatBubble(item, isMe);
        }
      }
      renderPinnedBar();

      // Restore last movie link if saved
      if (activeRoomState.mediaUrl) {
        if (urlInput) urlInput.value = activeRoomState.mediaUrl;
        loopySync.loadLink(activeRoomState.mediaUrl, { isHostRole: false, broadcast: false });
      } else if (activeRoomState.localFileName) {
        appendSystemPill(`Saved movie in this room: "${activeRoomState.localFileName}" (pick file to replay).`);
      }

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
      if (activeRoomState) saveRoomState(activeRoomState);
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
      renderSavedRooms();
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
      const item = {
        id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        kind: "text",
        sender: currentUser || "me",
        text,
        isHost: isRoomHost,
        time: formatClock()
      };
      recordMessage(item);
      appendChatBubble(item, true);
      broadcast({ type: "CHAT", ...item });
    }

    sendBtn?.addEventListener("click", sendChatMessage);
    msgInput?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") sendChatMessage();
    });
  });
})();

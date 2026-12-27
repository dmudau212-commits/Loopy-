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
    const colors = { emerald: "#00a884", ocean: "#0284c7", violet: "#8b5cf6", coral: "#f97316", rose: "#ec4899" };
    if (metaTheme) metaTheme.setAttribute("content", colors[accent] || "#00a884");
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

  function showScreenAlert(kind, message) {
    const banner = getOrCreateDiagBanner();
    banner.style.display = "block";
    banner.style.borderColor = kind === "LAG" ? "#ffaa00" : kind === "SAVED" ? "#00a884" : "#ea4335";
    banner.textContent = `[${kind}] ${message}`;
    clearTimeout(showScreenAlert._t);
    showScreenAlert._t = setTimeout(() => { banner.style.display = "none"; }, 4500);
  }

  window.addEventListener("error", (event) => {
    const loc = event.filename ? ` (${event.filename.split("/").pop()}:${event.lineno})` : "";
    showScreenAlert("CRASH", `${event.message || "Script error"}${loc}`);
  });
  window.addEventListener("unhandledrejection", (event) => {
    showScreenAlert("ERROR", String(event.reason?.message || event.reason || "Promise error"));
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
      if (broadcast && this.isHost && this.sendPeerMessage) this.sendPeerMessage({ type: "HOST_PLAY", hostStartEpoch: this.hostStartEpoch, pausedOffsetSec: this.pausedOffsetSec });
    },
    onHostPause({ broadcast = true, elapsedSec = null } = {}) {
      const current = typeof elapsedSec === "number" ? elapsedSec : this.getHostElapsedSeconds();
      this.hostStarted = false; this.hostStartEpoch = null; this.pausedOffsetSec = current;
      if (this.videoEl && !this.videoEl.classList.contains("hidden")) this.videoEl.pause();
      if (broadcast && this.isHost && this.sendPeerMessage) this.sendPeerMessage({ type: "HOST_PAUSE", pausedOffsetSec: this.pausedOffsetSec });
    },
    getHostElapsedSeconds() {
      if (this.isHost && this.videoEl && !this.videoEl.classList.contains("hidden") && !Number.isNaN(this.videoEl.currentTime)) return Math.floor(this.videoEl.currentTime);
      const running = this.hostStarted && this.hostStartEpoch ? Math.max(0, Math.floor((Date.now() - this.hostStartEpoch) / 1000)) : 0;
      return this.pausedOffsetSec + running;
    },
    onSyncButtonClick() {
      if (this.isHost) {
        const sec = this.getHostElapsedSeconds();
        if (this.sendPeerMessage) this.sendPeerMessage({ type: "SYNC_STATE", hostStarted: this.hostStarted, hostStartEpoch: this.hostStartEpoch, pausedOffsetSec: this.pausedOffsetSec, targetSec: sec });
        this.onSyncEvent({ selfSyncedAt: sec });
        this.logChat(`Broadcasted timestamp (${this.formatTime(sec)}).`);
        return;
      }
      if (this.sendPeerMessage) this.sendPeerMessage({ type: "SYNC_REQUEST" });
      this.logChat("Syncing to Host...");
    },
    applyTimestampSync(targetSec, shouldPlay = this.hostStarted) {
      const sec = Math.max(0, Math.floor(targetSec));
      this.stopReadyHold();
      if (this.videoEl && !this.videoEl.classList.contains("hidden") && this.videoEl.src) {
        const seekNow = () => { this.videoEl.currentTime = sec; if (shouldPlay) this.videoEl.play().catch(() => {}); else this.videoEl.pause(); };
        if (this.videoEl.readyState >= 1) seekNow();
        else this.videoEl.addEventListener("loadedmetadata", seekNow, { once: true });
      }
      this.onSyncEvent({ selfSyncedAt: sec });
      if (this.sendPeerMessage) this.sendPeerMessage({ type: "SYNC_ACK", syncedSec: sec });
      this.logChat(`Synced to Host (${this.formatTime(sec)}).`);
    },
    handlePeerMessage(msg, senderName = "") {
      if (!msg || !msg.type) return;
      if (msg.type === "HOST_LOCAL_FILE" && !this.isHost) { this.localFileName = msg.fileName || "video"; this.logChat(`Host loaded "${msg.fileName}". Pick the same file from Phone File & tap Sync.`); }
      else if (msg.type === "LOAD_LINK" && !this.isHost) this.loadLink(msg.url, { isHostRole: false, broadcast: false });
      else if (msg.type === "HOST_PLAY" && !this.isHost) this.onHostPlay({ broadcast: false, startEpoch: msg.hostStartEpoch || Date.now(), offsetSec: msg.pausedOffsetSec || 0 });
      else if (msg.type === "HOST_PAUSE" && !this.isHost) this.onHostPause({ broadcast: false, elapsedSec: msg.pausedOffsetSec || 0 });
      else if (msg.type === "SYNC_REQUEST" && this.isHost && this.sendPeerMessage) this.sendPeerMessage({ type: "SYNC_STATE", hostStarted: this.hostStarted, hostStartEpoch: this.hostStartEpoch, pausedOffsetSec: this.pausedOffsetSec, targetSec: this.getHostElapsedSeconds() });
      else if (msg.type === "SYNC_STATE" && !this.isHost) { this.hostStarted = Boolean(msg.hostStarted); this.hostStartEpoch = msg.hostStartEpoch || null; this.pausedOffsetSec = msg.pausedOffsetSec || 0; this.applyTimestampSync(msg.targetSec ?? 0, this.hostStarted); }
      else if (msg.type === "SYNC_ACK") this.onSyncEvent({ peerName: msg.sender || senderName, syncedSec: msg.syncedSec ?? 0 });
    },
    isDirectVideoFile(url) { return /^blob:/i.test(url) || /\.(mp4|webm|ogg|mov)(\?.*)?$/i.test(url); },
    normalizeEmbedUrl(url) {
      try {
        const u = new URL(url);
        if (u.hostname.includes("youtu.be")) return `https://www.youtube.com/embed/${u.pathname.replace("/", "")}?enablejsapi=1`;
        if (u.hostname.includes("youtube.com") && u.pathname === "/watch") { const id = u.searchParams.get("v"); if (id) return `https://www.youtube.com/embed/${id}?enablejsapi=1`; }
        return url;
      } catch { return url; }
    },
    formatTime(totalSec) { return `${Math.floor(totalSec / 60)}:${String(totalSec % 60).padStart(2, "0")}`; }
  };

  function boot() {
    let themePrefs = loadThemePrefs();
    applyThemePrefs(themePrefs);

    const setupScreen = document.getElementById("setup-screen");
    const homeScreen = document.getElementById("home-screen");
    const appScreen = document.getElementById("app-screen");
    const settingsScreen = document.getElementById("settings-screen");

    // Setup
    const setupAvatarInput = document.getElementById("setup-avatar-input");
    const setupAvatarPreview = document.getElementById("setup-avatar-preview");
    const setupAvatarPlaceholder = document.getElementById("setup-avatar-placeholder");
    const usernameInput = document.getElementById("username-input");
    const generatedKeyInput = document.getElementById("generated-key-input");
    const regenKeyBtn = document.getElementById("regen-key-btn");
    const acceptKeyBtn = document.getElementById("accept-key-btn");
    const keyStatusHint = document.getElementById("key-status-hint");
    const passwordInput = document.getElementById("password-input");
    const pwReqLabel = document.getElementById("pw-req-label");
    const finishSetupBtn = document.getElementById("finish-setup-btn");

    // Home
    const homeUserAvatar = document.getElementById("home-user-avatar");
    const homeUserInitial = document.getElementById("home-user-initial");
    const homeMenuBtn = document.getElementById("home-menu-btn");
    const homeMenuDrawer = document.getElementById("home-menu-drawer");
    const menuAccountBtn = document.getElementById("menu-account-btn");
    const homeAvatarInput = document.getElementById("home-avatar-input");
    const menuCreateRoomBtn = document.getElementById("menu-create-room-btn");
    const menuJoinCodeBtn = document.getElementById("menu-join-code-btn");
    const menuResetProfileBtn = document.getElementById("menu-reset-profile-btn");
    const oculonBar = document.getElementById("oculon-bar");
    const oculonToast = document.getElementById("oculon-toast");
    const realSearchInput = document.getElementById("real-search-input");
    const peopleSearchResults = document.getElementById("people-search-results");
    const chatsList = document.getElementById("chats-list");
    const roomsList = document.getElementById("rooms-list");
    const statusList = document.getElementById("status-list");
    const createRoomBtn = document.getElementById("create-room-btn");
    const joinRoomBtn = document.getElementById("join-room-btn");
    const newRoomQuickBtn = document.getElementById("new-room-quick-btn");

    // Stories
    const storiesTray = document.getElementById("stories-tray");
    const storyMineTitle = document.getElementById("story-mine-title");
    const storyMineSub = document.getElementById("story-mine-sub");
    const storyMineViewersBtn = document.getElementById("story-mine-viewers-btn");
    const storyMineAddBtn = document.getElementById("story-mine-add-btn");
    const openStoryCreatorBtn = document.getElementById("open-story-creator-btn");
    const storyCreatorModal = document.getElementById("story-creator-modal");
    const closeStoryCreator = document.getElementById("close-story-creator");
    const storyStage = document.getElementById("story-stage");
    const storyStageImg = document.getElementById("story-stage-img");
    const storyStageCaption = document.getElementById("story-stage-caption");
    const storyStageStickers = document.getElementById("story-stage-stickers");
    const storyPhotoInput = document.getElementById("story-photo-input");
    const storyCaptionInput = document.getElementById("story-caption-input");
    const storyStickerTray = document.getElementById("story-sticker-tray");
    const publishStoryBtn = document.getElementById("publish-story-btn");
    const storyViewer = document.getElementById("story-viewer");
    const storyProgressRow = document.getElementById("story-progress-row");
    const storyViewerAvatar = document.getElementById("story-viewer-avatar");
    const storyViewerAuthor = document.getElementById("story-viewer-author");
    const storyViewerTime = document.getElementById("story-viewer-time");
    const storyPauseBtn = document.getElementById("story-pause-btn");
    const storyDeleteBtn = document.getElementById("story-delete-btn");
    const storyViewerClose = document.getElementById("story-viewer-close");
    const storyViewerStage = document.getElementById("story-viewer-stage");
    const storyTapLeft = document.getElementById("story-tap-left");
    const storyTapRight = document.getElementById("story-tap-right");
    const storyReplyInput = document.getElementById("story-reply-input");
    const storyReplySend = document.getElementById("story-reply-send");
    const storyViewersSheet = document.getElementById("story-viewers-sheet");
    const closeViewersSheet = document.getElementById("close-viewers-sheet");
    const storyViewersList = document.getElementById("story-viewers-list");

    // Modals
    const createRoomModal = document.getElementById("create-room

(() => {
  const TWO_HOURS_MS = 2 * 60 * 60 * 1000;
  const STORY_TTL_MS = 24 * 60 * 60 * 1000;
  const PROFILE_KEY = "loopy_profile_v2";
  const ROOMS_INDEX_KEY = "loopy_rooms_index_v2";
  const STATUS_KEY = "loopy_status_v2";
  const FRIENDS_KEY = "loopy_friends_v1";
  const BLOCKED_KEY = "loopy_blocked_v1";
  const THEME_KEY = "loopy_theme_v1";

  function escapeHtml(str = "") {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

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

  function showErrorPopup(kind, title, details = "") {
    let modal = document.getElementById("loopy-error-modal");
    if (!modal) {
      modal = document.createElement("div");
      modal.id = "loopy-error-modal";
      modal.style.cssText =
        "position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,0.72);display:flex;align-items:center;justify-content:center;padding:16px;";
      modal.innerHTML = `
        <div style="width:100%;max-width:420px;background:#111b21;color:#e9edef;border:1px solid #ff4d5a;border-radius:16px;padding:16px;font-family:monospace;box-shadow:0 18px 40px rgba(0,0,0,0.55);">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">
            <strong id="loopy-err-title" style="color:#ff6b76;font-size:14px;"></strong>
            <button id="loopy-err-close" type="button" style="background:#2a3942;color:#e9edef;border:none;border-radius:8px;padding:4px 10px;cursor:pointer;">✕</button>
          </div>
          <pre id="loopy-err-body" style="white-space:pre-wrap;word-break:break-word;background:#0b141a;padding:10px;border-radius:10px;font-size:11px;max-height:45dvh;overflow:auto;margin-bottom:12px;"></pre>
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button id="loopy-err-copy" type="button" style="background:#00a884;color:#061014;border:none;border-radius:10px;padding:8px 14px;font-weight:800;cursor:pointer;">Copy Error</button>
            <button id="loopy-err-ok" type="button" style="background:#2a3942;color:#e9edef;border:none;border-radius:10px;padding:8px 14px;font-weight:700;cursor:pointer;">Dismiss</button>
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
    banner.style.borderColor = kind === "LAG" ? "#ffaa00" : kind === "SAVED" ? "#00a884" : "#ea4335";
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
    const homeMainHeader = document.getElementById("home-main-header");
    const updatesHeader = document.getElementById("updates-header");
    const homeSearchWrap = document.getElementById("home-search-wrap");
    const updatesSearchBtn = document.getElementById("updates-search-btn");
    const updatesMenuBtn = document.getElementById("updates-menu-btn");
    const homeUserAvatar = document.getElementById("home-user-avatar");
    const homeUserInitial = document.getElementById("home-user-initial");
    const homeUsernameTitle = document.getElementById("home-username-title");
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
    const inboxQuickStrip = document.getElementById("inbox-quick-strip");
    const chatsList = document.getElementById("chats-list");
    const roomsList = document.getElementById("rooms-list");
    const statusList = document.getElementById("status-list");
    const createRoomBtn = document.getElementById("create-room-btn");
    const joinRoomBtn = document.getElementById("join-room-btn");
    const newRoomQuickBtn = document.getElementById("new-room-quick-btn");

    // Statuses & WhatsApp Add Status Sheet
    const waAddStatusRow = document.getElementById("wa-add-status-row");
    const waStatusAvatar = document.getElementById("wa-status-avatar");
    const waStatusInitial = document.getElementById("wa-status-initial");
    const waFabText = document.getElementById("wa-fab-text");
    const waAddStatusSheet = document.getElementById("wa-add-status-sheet");
    const waSheetClose = document.getElementById("wa-sheet-close");
    const waToolText = document.getElementById("wa-tool-text");
    const waToolMusic = document.getElementById("wa-tool-music");
    const waToolLayout = document.getElementById("wa-tool-layout");
    const waToolVoice = document.getElementById("wa-tool-voice");
    const waOpenFullStudio = document.getElementById("wa-open-full-studio");
    const waRecentsGrid = document.getElementById("wa-recents-grid");
    const waSheetCameraInput = document.getElementById("wa-sheet-camera-input");
    const waSheetGalleryInput = document.getElementById("wa-sheet-gallery-input");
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
    const createRoomModal = document.getElementById("create-room-modal");
    const closeCreateModal = document.getElementById("close-create-modal");
    const roomPicInput = document.getElementById("room-pic-input");
    const roomPicPreview = document.getElementById("room-pic-preview");
    const roomPicPlaceholder = document.getElementById("room-pic-placeholder");
    const newRoomName = document.getElementById("new-room-name");
    const confirmCreateRoom = document.getElementById("confirm-create-room");
    const joinRoomModal = document.getElementById("join-room-modal");
    const closeJoinModal = document.getElementById("close-join-modal");
    const joinKeyInput = document.getElementById("join-key-input");
    const confirmJoinRoom = document.getElementById("confirm-join-room");
    const shareModal = document.getElementById("share-modal");
    const closeShareModal = document.getElementById("close-share-modal");
    const shareExpiryNote = document.getElementById("share-expiry-note");
    const shareContactsList = document.getElementById("share-contacts-list");

    // Room
    const backToHomeBtn = document.getElementById("back-to-home-btn");
    const gcAvatarImg = document.getElementById("gc-avatar-img");
    const gcAvatar = document.getElementById("gc-avatar");
    const gcTitle = document.getElementById("gc-title");
    const gcStatus = document.getElementById("gc-status");
    const dmLimitBanner = document.getElementById("dm-limit-banner");
    const memberCountEl = document.getElementById("member-count");
    const membersBtn = document.getElementById("members-btn");
    const membersDrawer = document.getElementById("members-drawer");
    const closeMembersBtn = document.getElementById("close-members-btn");
    const membersList = document.getElementById("members-list");
    const shareRoomBtn = document.getElementById("share-room-btn");
    const toggleWatchBtn = document.getElementById("toggle-watch-btn");
    const roomMenuBtn = document.getElementById("room-menu-btn");
    const roomMenuDrawer = document.getElementById("room-menu-drawer");
    const closeRoomMenuBtn = document.getElementById("close-room-menu-btn");
    const roomAddPeopleBtn = document.getElementById("room-add-people-btn");
    const roomAvatarChangeInput = document.getElementById("room-avatar-change-input");
    const leaveGcBtn = document.getElementById("leave-gc-btn");
    const ownerSettingsBlock = document.getElementById("owner-settings-block");
    const toggleAdminsAccept = document.getElementById("toggle-admins-accept");
    const requestsBlock = document.getElementById("requests-block");
    const requestsList = document.getElementById("requests-list");
    const adminMembersList = document.getElementById("admin-members-list");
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

    // Settings
    const settingsBackBtn = document.getElementById("settings-back-btn");
    const settingsAvatarImg = document.getElementById("settings-avatar-img");
    const settingsAvatarInitial = document.getElementById("settings-avatar-initial");
    const settingsAvatarInput = document.getElementById("settings-avatar-input");
    const settingsUsernameLabel = document.getElementById("settings-username-label");
    const themeModeSelect = document.getElementById("theme-mode-select");
    const friendsListBox = document.getElementById("friends-list-box");
    const blockedListBox = document.getElementById("blocked-list-box");

    // State
    let profile = loadProfile();
    let pendingAvatar = "";
    let pendingRoomPic = "";
    let activeRoomState = null;
    let currentRoom = "";
    let isRoomHost = false;
    let peer = null;
    let connections = [];
    let selfSyncedSec = null;
    let pendingStickerImg = null;
    let searchFilter = "";
    let storyDraft = { photo: "", bg: "linear-gradient(135deg,#1f2c34,#515bd4)", caption: "", stickers: [] };
    let viewerStories = [];
    let viewerIndex = 0;
    let viewerTimer = null;
    let viewerPaused = false;

    const roster = new Map();
    const typingUsers = new Set();

    function loadJSON(key, fallback) {
      try { return JSON.parse(localStorage.getItem(key) || "null") ?? fallback; } catch { return fallback; }
    }
    function saveJSON(key, val) {
      try { localStorage.setItem(key, JSON.stringify(val)); } catch (err) {
        showScreenAlert("ERROR", `Storage write failed for ${key}`, String(err?.message || err));
      }
    }
    function loadProfile() { return loadJSON(PROFILE_KEY, null); }
    function saveProfile(p) { profile = p; saveJSON(PROFILE_KEY, p); }
    function getFriends() { return loadJSON(FRIENDS_KEY, []); }
    function getBlocked() { return loadJSON(BLOCKED_KEY, []); }
    function isBlocked(name) { return getBlocked().includes(name); }

    function genKey() {
      const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
      const seg = (n) => Array.from({ length: n }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
      return `LPK-${seg(4)}-${seg(4)}`;
    }
    function makeRoomCode() {
      const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
      return "LOOP-" + Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
    }
    function formatClock() {
      const d = new Date();
      return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    }

    function roomKey(code) { return `loopy_room_${String(code).toUpperCase()}`; }
    function getRoomsIndex() { return loadJSON(ROOMS_INDEX_KEY, []); }
    function loadRoom(code) {
      const existing = loadJSON(roomKey(code), null);
      if (existing) return existing;
      return {
        code: String(code).toUpperCase(), name: "Movie Night GC", avatar: "",
        owner: profile?.name || "me", inviteExpiresAt: Date.now() + TWO_HOURS_MS,
        admins: [], adminAcceptAllowed: true, adminAcceptPerms: {}, pendingRequests: [],
        mediaUrl: "", localFileName: "", pinned: null, messages: [], updatedAt: Date.now()
      };
    }
    function saveRoom(state) {
      if (!state || !state.code) return;
      state.updatedAt = Date.now();
      state.messages = (state.messages || []).slice(-120);
      saveJSON(roomKey(state.code), state);
      const idx = getRoomsIndex().filter((r) => r.code !== state.code);
      idx.unshift({
        code: state.code, name: state.name, avatar: state.avatar || "",
        lastMsg: state.messages.length ? (state.messages[state.messages.length - 1].text || "Sticker / Invite") : "Room created",
        updatedAt: state.updatedAt
      });
      saveJSON(ROOMS_INDEX_KEY, idx.slice(0, 25));
    }

    // SETUP: MUTUALLY EXCLUSIVE GENERATED KEY vs PASSWORD
    function setKeyAccepted(accepted) {
      if (!acceptKeyBtn || !passwordInput) return;
      acceptKeyBtn.setAttribute("data-accepted", String(accepted));
      acceptKeyBtn.classList.toggle("accepted", accepted);
      if (accepted) {
        if (generatedKeyInput && !generatedKeyInput.value) generatedKeyInput.value = genKey();
        passwordInput.value = "";
        passwordInput.disabled = true;
        passwordInput.placeholder = "Disabled (using generated key)";
        if (keyStatusHint) keyStatusHint.textContent = "✓ Generated key accepted — no password needed.";
        if (pwReqLabel) pwReqLabel.textContent = "(not needed)";
      } else {
        passwordInput.disabled = false;
        passwordInput.placeholder = "Create password...";
        if (keyStatusHint) keyStatusHint.textContent = "Enter a password OR tap ✓ to accept the generated key.";
        if (pwReqLabel) pwReqLabel.textContent = "(required if key not accepted)";
      }
    }

    if (generatedKeyInput && !generatedKeyInput.value) generatedKeyInput.value = genKey();
    setKeyAccepted(false);

    regenKeyBtn?.addEventListener("click", () => {
      generatedKeyInput.value = genKey();
      setKeyAccepted(true);
    });
    acceptKeyBtn?.addEventListener("click", () => {
      const currentlyAccepted = acceptKeyBtn.getAttribute("data-accepted") === "true";
      setKeyAccepted(!currentlyAccepted);
    });
    passwordInput?.addEventListener("input", () => {
      if (passwordInput.value.trim().length > 0 && acceptKeyBtn?.getAttribute("data-accepted") === "true") {
        acceptKeyBtn.setAttribute("data-accepted", "false");
        acceptKeyBtn.classList.remove("accepted");
        if (keyStatusHint) keyStatusHint.textContent = "Using password — generated key not accepted.";
        if (pwReqLabel) pwReqLabel.textContent = "(active)";
      }
    });
    setupAvatarInput?.addEventListener("change", async (e) => {
      const url = await compressImageFile(e.target.files?.[0]);
      if (!url) return;
      pendingAvatar = url;
      setupAvatarPreview.src = url;
      setupAvatarPreview.classList.remove("hidden");
      setupAvatarPlaceholder.classList.add("hidden");
    });
    finishSetupBtn?.addEventListener("click", () => {
      const name = (usernameInput?.value || "").trim();
      const accepted = acceptKeyBtn?.getAttribute("data-accepted") === "true";
      const pw = (passwordInput?.value || "").trim();

      if (!name) return showScreenAlert("ERROR", "Enter your name first.", "username-input was empty.");
      if (accepted && pw) return showScreenAlert("ERROR", "Pick one: accept the generated key OR use a password.", "Both key and password were active.");
      if (!accepted && !pw) return showScreenAlert("ERROR", "Tap ✓ to accept the generated key OR enter a password.", "Neither auth path was chosen.");

      saveProfile({
        name,
        key: accepted ? generatedKeyInput.value : "",
        hasPassword: !accepted && Boolean(pw),
        avatar: pendingAvatar
      });
      openHome();
    });

    function showScreen(target) {
      [setupScreen, homeScreen, appScreen, settingsScreen].forEach((s) => s?.classList.remove("active"));
      target?.classList.add("active");
    }

    function renderHomeAvatar() {
      if (!profile) return;
      if (homeUsernameTitle) homeUsernameTitle.textContent = profile.name || "Loopy";
      const initial = (profile.name || "L").charAt(0).toUpperCase();
      if (profile.avatar) {
        homeUserAvatar.src = profile.avatar; homeUserAvatar.classList.remove("hidden"); homeUserInitial.classList.add("hidden");
        if (waStatusAvatar) { waStatusAvatar.src = profile.avatar; waStatusAvatar.classList.remove("hidden"); }
        waStatusInitial?.classList.add("hidden");
      } else {
        homeUserAvatar.classList.add("hidden"); homeUserInitial.textContent = initial; homeUserInitial.classList.remove("hidden");
        waStatusAvatar?.classList.add("hidden");
        if (waStatusInitial) { waStatusInitial.textContent = initial; waStatusInitial.classList.remove("hidden"); }
      }
    }

    function openHome() {
      showScreen(homeScreen);
      renderHomeAvatar();
      renderInboxQuickStrip();
      renderInbox();
      renderStories();
    }

    if (profile && profile.name) openHome();

    // Home Menu & Settings
    homeMenuBtn?.addEventListener("click", () => homeMenuDrawer?.classList.toggle("hidden"));
    updatesMenuBtn?.addEventListener("click", () => homeMenuDrawer?.classList.toggle("hidden"));
    updatesSearchBtn?.addEventListener("click", () => {
      homeSearchWrap?.classList.remove("hidden");
      oculonBar?.click();
    });
    homeAvatarInput?.addEventListener("change", async (e) => {
      const url = await compressImageFile(e.target.files?.[0]);
      if (!url || !profile) return;
      profile.avatar = url; saveProfile(profile); renderHomeAvatar(); homeMenuDrawer?.classList.add("hidden");
    });
    menuAccountBtn?.addEventListener("click", () => { homeMenuDrawer?.classList.add("hidden"); openSettings(); });
    menuResetProfileBtn?.addEventListener("click", () => {
      localStorage.removeItem(PROFILE_KEY); profile = null; homeMenuDrawer?.classList.add("hidden");
      if (generatedKeyInput) generatedKeyInput.value = genKey();
      setKeyAccepted(false);
      showScreen(setupScreen);
    });

    function openSettings() {
      showScreen(settingsScreen);
      settingsUsernameLabel.textContent = `@${profile?.name || "user"}`;
      if (profile?.avatar) { settingsAvatarImg.src = profile.avatar; settingsAvatarImg.classList.remove("hidden"); settingsAvatarInitial.classList.add("hidden"); }
      else { settingsAvatarImg.classList.add("hidden"); settingsAvatarInitial.textContent = (profile?.name || "L").charAt(0).toUpperCase(); settingsAvatarInitial.classList.remove("hidden"); }
      if (themeModeSelect) themeModeSelect.value = themePrefs.mode;
      document.querySelectorAll(".accent-swatch").forEach((b) => b.classList.toggle("active", b.dataset.accent === themePrefs.accent));
      renderFriendsAndBlocked();
    }
    settingsBackBtn?.addEventListener("click", openHome);
    settingsAvatarInput?.addEventListener("change", async (e) => {
      const url = await compressImageFile(e.target.files?.[0]);
      if (!url || !profile) return;
      profile.avatar = url; saveProfile(profile); openSettings();
    });
    themeModeSelect?.addEventListener("change", () => {
      themePrefs.mode = themeModeSelect.value; saveJSON(THEME_KEY, themePrefs); applyThemePrefs(themePrefs);
    });
    document.querySelectorAll(".accent-swatch").forEach((btn) => {
      btn.addEventListener("click", () => {
        themePrefs.accent = btn.dataset.accent; saveJSON(THEME_KEY, themePrefs); applyThemePrefs(themePrefs);
        document.querySelectorAll(".accent-swatch").forEach((b) => b.classList.toggle("active", b === btn));
      });
    });

    function renderFriendsAndBlocked() {
      if (friendsListBox) {
        const friends = getFriends();
        friendsListBox.innerHTML = friends.length ? "" : `<div class="system-pill">No friends added yet.</div>`;
        for (const f of friends) {
          const row = document.createElement("div"); row.className = "member-row";
          const span = document.createElement("span"); span.textContent = f;
          row.appendChild(span);
          const btn = document.createElement("button"); btn.className = "mini-pill-btn danger"; btn.textContent = "Remove";
          btn.addEventListener("click", () => { saveJSON(FRIENDS_KEY, getFriends().filter((x) => x !== f)); renderFriendsAndBlocked(); });
          row.appendChild(btn); friendsListBox.appendChild(row);
        }
      }
      if (blockedListBox) {
        const blocked = getBlocked();
        blockedListBox.innerHTML = blocked.length ? "" : `<div class="system-pill">No blocked users.</div>`;
        for (const b of blocked) {
          const row = document.createElement("div"); row.className = "member-row";
          const span = document.createElement("span"); span.textContent = b;
          row.appendChild(span);
          const btn = document.createElement("button"); btn.className = "mini-pill-btn"; btn.textContent = "Unblock";
          btn.addEventListener("click", () => { saveJSON(BLOCKED_KEY, getBlocked().filter((x) => x !== b)); renderFriendsAndBlocked(); });
          row.appendChild(btn); blockedListBox.appendChild(row);
        }
      }
    }

    // Search
    oculonBar?.addEventListener("click", () => {
      oculonToast?.classList.remove("hidden");
      realSearchInput?.classList.remove("hidden");
      realSearchInput?.focus();
    });
    realSearchInput?.addEventListener("input", () => {
      searchFilter = (realSearchInput.value || "").trim().toLowerCase();
      renderInbox();
      if (!peopleSearchResults) return;
      const matches = getFriends().filter((f) => f.toLowerCase().includes(searchFilter));
      peopleSearchResults.classList.toggle("hidden", !searchFilter || matches.length === 0);
      peopleSearchResults.innerHTML = matches.map((m) => `<div class="member-row"><span>@${escapeHtml(m)}</span><span class="sync-tag ready">Friend</span></div>`).join("");
    });

    // Tabs
    document.querySelectorAll(".nav-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".nav-tab").forEach((b) => b.classList.remove("active"));
        document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
        btn.classList.add("active");
        const tabName = btn.dataset.tab;
        const isStatus = tabName === "status";
        document.getElementById(`tab-${tabName}`)?.classList.add("active");
        homeMainHeader?.classList.toggle("hidden", isStatus);
        updatesHeader?.classList.toggle("hidden", !isStatus);
        homeSearchWrap?.classList.toggle("hidden", isStatus);
        inboxQuickStrip?.classList.toggle("hidden", tabName !== "chats");
      });
    });

    // IG-style quick strip above Chats
    function renderInboxQuickStrip() {
      if (!inboxQuickStrip) return;
      inboxQuickStrip.innerHTML = "";
      const rooms = getRoomsIndex().slice(0, 8);
      const addTile = document.createElement("button");
      addTile.type = "button"; addTile.className = "inbox-quick-item";
      addTile.innerHTML = `<div class="inbox-quick-avatar">+</div><span class="inbox-quick-label">New room</span>`;
      addTile.addEventListener("click", () => createRoomModal?.classList.remove("hidden"));
      inboxQuickStrip.appendChild(addTile);

      for (const r of rooms) {
        const tile = document.createElement("button");
        tile.type = "button"; tile.className = "inbox-quick-item";
        tile.innerHTML = `<div class="inbox-quick-avatar">${r.avatar ? `<img src="${r.avatar}" />` : escapeHtml((r.name || "R").charAt(0).toUpperCase())}</div><span class="inbox-quick-label">${escapeHtml(r.name || r.code)}</span>`;
        tile.addEventListener("click", () => enterRoom(r.code));
        inboxQuickStrip.appendChild(tile);
      }
    }

    // Inbox
    function renderInboxRow(r) {
      const row = document.createElement("div"); row.className = "inbox-row";
      const av = document.createElement("div"); av.className = "row-avatar";
      if (r.avatar) { const img = document.createElement("img"); img.src = r.avatar; av.appendChild(img); }
      else av.textContent = (r.name || "R").charAt(0).toUpperCase();
      row.appendChild(av);
      const body = document.createElement("div"); body.className = "row-body";
      body.innerHTML = `<div class="row-top"><span class="row-title">${escapeHtml(r.name || r.code)}</span><span class="row-time">${escapeHtml(r.code)}</span></div><div class="row-sub">${escapeHtml(r.lastMsg || "Tap to open")}</div>`;
      row.appendChild(body);
      row.addEventListener("click", () => enterRoom(r.code));
      return row;
    }

    function renderInbox() {
      const rooms = getRoomsIndex().filter((r) => !searchFilter || (r.name || "").toLowerCase().includes(searchFilter) || (r.code || "").toLowerCase().includes(searchFilter));
      [chatsList, roomsList].forEach((container) => {
        if (!container) return;
        container.innerHTML = "";
        if (!rooms.length) {
          container.innerHTML = `<div class="system-pill" style="margin-top:20px;">${searchFilter ? "No matching rooms or chats." : "No rooms yet. Tap + to create a Watch Room."}</div>`;
          return;
        }
        rooms.forEach((r) => container.appendChild(renderInboxRow(r)));
      });
    }

    // Statuses (24h TTL) & WhatsApp Add Status Sheet
    function loadStories() {
      const now = Date.now();
      const list = loadJSON(STATUS_KEY, []).filter((s) => !s.expiresAt || s.expiresAt > now);
      saveJSON(STATUS_KEY, list);
      return list;
    }
    function renderStories() {
      const all = loadStories();
      const me = profile?.name || "You";
      const mine = all.filter((s) => s.author === me);
      if (storyMineTitle) storyMineTitle.textContent = mine.length ? `My Status (${mine.length})` : "Add status";
      if (storyMineSub) storyMineSub.textContent = mine.length ? "Active for 24h" : "Share a thought";
      storyMineViewersBtn?.classList.toggle("hidden", mine.length === 0);

      if (storiesTray) {
        storiesTray.innerHTML = "";
        const addBtn = document.createElement("button");
        addBtn.type = "button"; addBtn.className = "story-item";
        addBtn.innerHTML = `<div class="story-ring"><div class="story-avatar">${profile?.avatar ? `<img src="${profile.avatar}" />` : escapeHtml(me.charAt(0).toUpperCase())}</div><span class="story-plus-badge">+</span></div><span class="story-label">Your status</span>`;
        addBtn.addEventListener("click", openWaAddStatusSheet);
        storiesTray.appendChild(addBtn);

        const byAuthor = new Map();
        for (const s of all) {
          if (!byAuthor.has(s.author)) byAuthor.set(s.author, []);
          byAuthor.get(s.author).push(s);
        }
        for (const [author, items] of byAuthor.entries()) {
          const itemBtn = document.createElement("button");
          itemBtn.type = "button"; itemBtn.className = "story-item";
          const seen = items.every((x) => (x.viewers || []).includes(me));
          itemBtn.innerHTML = `<div class="story-ring has-story ${seen ? "seen" : ""}"><div class="story-avatar">${items[0].avatar ? `<img src="${items[0].avatar}" />` : escapeHtml(author.charAt(0).toUpperCase())}</div></div><span class="story-label">${escapeHtml(author)}</span>`;
          itemBtn.addEventListener("click", () => openStoryViewer(items, 0));
          storiesTray.appendChild(itemBtn);
        }
      }

      if (statusList) {
        statusList.innerHTML = "";
        if (!all.length) { statusList.innerHTML = `<div class="system-pill" style="margin-top:12px;">No status updates yet.</div>`; return; }
        for (const s of all) {
          const row = document.createElement("div"); row.className = "inbox-row";
          row.innerHTML = `<div class="row-avatar">${s.avatar ? `<img src="${s.avatar}" />` : escapeHtml((s.author || "U").charAt(0).toUpperCase())}</div><div class="row-body"><div class="row-top"><span class="row-title">${escapeHtml(s.author)}</span><span class="row-time">${escapeHtml(s.time || "")}</span></div><div class="row-sub">${escapeHtml(s.caption || "Photo / Sticker status")}</div></div>`;
          row.addEventListener("click", () => openStoryViewer([s], 0));
          statusList.appendChild(row);
        }
      }
    }

    function openWaAddStatusSheet() {
      waAddStatusSheet?.classList.remove("hidden");
      renderWaRecentsGrid();
    }
    function closeWaAddStatusSheet() {
      waAddStatusSheet?.classList.add("hidden");
    }
    function renderWaRecentsGrid() {
      if (!waRecentsGrid) return;
      waRecentsGrid.querySelectorAll(".wa-recent-tile").forEach((n) => n.remove());
      const recentPhotos = loadStories().map((s) => s.photo).filter(Boolean).slice(0, 10);
      for (const src of recentPhotos) {
        const tile = document.createElement("button");
        tile.type = "button";
        tile.className = "wa-recent-tile";
        tile.innerHTML = `<img src="${src}" alt="Recent status" />`;
        tile.addEventListener("click", () => {
          closeWaAddStatusSheet();
          openStoryCreator();
          storyDraft.photo = src;
          renderStoryStage();
        });
        waRecentsGrid.appendChild(tile);
      }
    }

    function openStoryCreator() {
      storyDraft = { photo: "", bg: "linear-gradient(135deg,#1f2c34,#515bd4)", caption: "", stickers: [] };
      if (storyCaptionInput) storyCaptionInput.value = "";
      renderStoryStage();
      renderStoryStickerTray();
      storyCreatorModal?.classList.remove("hidden");
    }
    function renderStoryStage() {
      if (!storyStage) return;
      storyStage.style.background = storyDraft.bg;
      if (storyDraft.photo) { storyStageImg.src = storyDraft.photo; storyStageImg.classList.remove("hidden"); }
      else { storyStageImg.classList.add("hidden"); }
      storyStageCaption.textContent = storyDraft.caption || "";
      storyStageStickers.innerHTML = "";
      storyDraft.stickers.forEach((st, idx) => {
        const node = document.createElement("div");
        node.className = "story-sticker-node";
        node.style.left = `${st.x}%`; node.style.top = `${st.y}%`;
        node.innerHTML = st.type === "pill" ? `<div class="story-sticker-pill">${escapeHtml(st.value)}</div>` : `<img src="${st.value}" />`;
        const del = document.createElement("button"); del.className = "story-sticker-remove"; del.textContent = "✕";
        del.addEventListener("click", (e) => { e.stopPropagation(); storyDraft.stickers.splice(idx, 1); renderStoryStage(); });
        node.appendChild(del);
        node.addEventListener("pointerdown", (e) => {
          if (e.target === del) return;
          const rect = storyStage.getBoundingClientRect();
          const move = (ev) => {
            st.x = Math.max(8, Math.min(92, ((ev.clientX - rect.left) / rect.width) * 100));
            st.y = Math.max(8, Math.min(92, ((ev.clientY - rect.top) / rect.height) * 100));
            node.style.left = `${st.x}%`; node.style.top = `${st.y}%`;
          };
          const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
          window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
        });
        storyStageStickers.appendChild(node);
      });
    }
    function renderStoryStickerTray() {
      if (!storyStickerTray) return;
      storyStickerTray.innerHTML = "";
      ["🔥 Vibe", "🎬 Watch", "😂 LOL", "💜 Loopy"].forEach((lbl) => {
        const chip = document.createElement("button"); chip.type = "button"; chip.className = "story-sticker-chip"; chip.textContent = lbl;
        chip.addEventListener("click", () => { storyDraft.stickers.push({ type: "pill", value: lbl, x: 50, y: 78 }); renderStoryStage(); });
        storyStickerTray.appendChild(chip);
      });
      for (const src of loadStickers()) {
        const chip = document.createElement("button"); chip.type = "button"; chip.className = "story-sticker-chip";
        chip.innerHTML = `<img src="${src}" />`;
        chip.addEventListener("click", () => { storyDraft.stickers.push({ type: "img", value: src, x: 50, y: 68 }); renderStoryStage(); });
        storyStickerTray.appendChild(chip);
      }
    }

    waAddStatusRow?.addEventListener("click", (e) => {
      if (e.target === storyMineViewersBtn) { storyMineViewersBtn?.click(); return; }
      openWaAddStatusSheet();
    });
    openStoryCreatorBtn?.addEventListener("click", openWaAddStatusSheet);
    storyMineAddBtn?.addEventListener("click", openWaAddStatusSheet);
    waFabText?.addEventListener("click", () => { openStoryCreator(); storyCaptionInput?.focus(); });
    waSheetClose?.addEventListener("click", closeWaAddStatusSheet);
    waAddStatusSheet?.addEventListener("click", (e) => { if (e.target === waAddStatusSheet) closeWaAddStatusSheet(); });
    waToolText?.addEventListener("click", () => { closeWaAddStatusSheet(); openStoryCreator(); storyCaptionInput?.focus(); });
    waToolMusic?.addEventListener("click", () => { closeWaAddStatusSheet(); openStoryCreator(); storyDraft.stickers.push({ type: "pill", value: "🎵 Now Playing", x: 50, y: 78 }); renderStoryStage(); });
    waToolLayout?.addEventListener("click", () => { closeWaAddStatusSheet(); openStoryCreator(); storyDraft.bg = "linear-gradient(135deg,#0f172a,#00a884)"; renderStoryStage(); });
    waToolVoice?.addEventListener("click", () => { closeWaAddStatusSheet(); openStoryCreator(); storyDraft.stickers.push({ type: "pill", value: "🎤 Voice Note", x: 50, y: 78 }); renderStoryStage(); });
    waOpenFullStudio?.addEventListener("click", () => { closeWaAddStatusSheet(); openStoryCreator(); });
    const handleWaMediaPick = async (file) => {
      if (!file) return;
      const compressed = await compressImageFile(file, 540, 0.75);
      closeWaAddStatusSheet();
      openStoryCreator();
      storyDraft.photo = compressed;
      renderStoryStage();
    };
    waSheetCameraInput?.addEventListener("change", (e) => handleWaMediaPick(e.target.files?.[0]));
    waSheetGalleryInput?.addEventListener("change", (e) => handleWaMediaPick(e.target.files?.[0]));

    closeStoryCreator?.addEventListener("click", () => storyCreatorModal?.classList.add("hidden"));
    storyPhotoInput?.addEventListener("change", async (e) => { storyDraft.photo = await compressImageFile(e.target.files?.[0], 540, 0.75); renderStoryStage(); });
    storyCaptionInput?.addEventListener("input", () => { storyDraft.caption = storyCaptionInput.value; renderStoryStage(); });
    document.querySelectorAll(".story-bg-dot").forEach((dot) => {
      dot.addEventListener("click", () => {
        document.querySelectorAll(".story-bg-dot").forEach((d) => d.classList.remove("active"));
        dot.classList.add("active"); storyDraft.bg = dot.dataset.bg; renderStoryStage();
      });
    });
    publishStoryBtn?.addEventListener("click", () => {
      const list = loadStories();
      list.unshift({
        id: `st_${Date.now()}`, author: profile?.name || "You", avatar: profile?.avatar || "",
        photo: storyDraft.photo, bg: storyDraft.bg, caption: storyDraft.caption.trim(),
        stickers: storyDraft.stickers, viewers: [], time: formatClock(), expiresAt: Date.now() + STORY_TTL_MS
      });
      saveJSON(STATUS_KEY, list.slice(0, 40));
      storyCreatorModal?.classList.add("hidden");
      renderStories();
    });

    function openStoryViewer(items, startIdx = 0) {
      viewerStories = items; viewerIndex = startIdx; viewerPaused = false;
      storyViewer?.classList.remove("hidden");
      renderViewerStory();
    }
    function renderViewerStory() {
      clearTimeout(viewerTimer);
      const s = viewerStories[viewerIndex];
      if (!s) return closeStoryViewer();
      const me = profile?.name || "You";
      if (!Array.isArray(s.viewers)) s.viewers = [];
      if (!s.viewers.includes(me)) {
        s.viewers.push(me);
        const all = loadStories().map((x) => (x.id === s.id ? s : x));
        saveJSON(STATUS_KEY, all);
      }
      storyProgressRow.innerHTML = viewerStories.map((_, i) => `<div class="story-seg"><div class="story-seg-fill" style="width:${i < viewerIndex ? "100%" : i === viewerIndex ? "55%" : "0%"}"></div></div>`).join("");
      if (s.avatar) {
        storyViewerAvatar.src = s.avatar;
        storyViewerAvatar.classList.remove("hidden");
      } else {
        storyViewerAvatar.removeAttribute("src");
        storyViewerAvatar.classList.add("hidden");
      }
      storyViewerAuthor.textContent = s.author;
      storyViewerTime.textContent = s.time || "";
      storyDeleteBtn?.classList.toggle("hidden", s.author !== me);
      storyViewerStage.querySelectorAll(".story-render-content").forEach((n) => n.remove());
      const wrap = document.createElement("div");
      wrap.className = "story-render-content";
      wrap.style.cssText = `position:relative;width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:${s.bg || "#111b21"};`;
      if (s.photo) wrap.innerHTML += `<img class="story-bg-img" src="${s.photo}" />`;
      if (s.caption) wrap.innerHTML += `<div class="story-caption-overlay">${escapeHtml(s.caption)}</div>`;
      for (const st of s.stickers || []) {
        wrap.innerHTML += `<div class="story-sticker-node" style="left:${st.x}%;top:${st.y}%;">${st.type === "pill" ? `<div class="story-sticker-pill">${escapeHtml(st.value)}</div>` : `<img src="${st.value}" />`}</div>`;
      }
      storyViewerStage.appendChild(wrap);
      if (!viewerPaused) viewerTimer = setTimeout(() => { if (viewerIndex + 1 < viewerStories.length) { viewerIndex++; renderViewerStory(); } else closeStoryViewer(); }, 5000);
    }
    function closeStoryViewer() { clearTimeout(viewerTimer); storyViewer?.classList.add("hidden"); renderStories(); }
    storyViewerClose?.addEventListener("click", closeStoryViewer);
    storyPauseBtn?.addEventListener("click", () => { viewerPaused = !viewerPaused; storyPauseBtn.textContent = viewerPaused ? "▶" : "⏸"; renderViewerStory(); });
    storyTapLeft?.addEventListener("click", () => { if (viewerIndex > 0) { viewerIndex--; renderViewerStory(); } });
    storyTapRight?.addEventListener("click", () => { if (viewerIndex + 1 < viewerStories.length) { viewerIndex++; renderViewerStory(); } else closeStoryViewer(); });
    storyDeleteBtn?.addEventListener("click", () => {
      const s = viewerStories[viewerIndex]; if (!s) return;
      saveJSON(STATUS_KEY, loadStories().filter((x) => x.id !== s.id));
      closeStoryViewer();
    });
    storyMineViewersBtn?.addEventListener("click", (e) => {
      e.stopPropagation();
      const mine = loadStories().filter((s) => s.author === (profile?.name || "You"));
      const viewers = [...new Set(mine.flatMap((s) => s.viewers || []))];
      storyViewersList.innerHTML = viewers.length ? viewers.map((v) => `<div class="member-row"><span>${escapeHtml(v)}</span><span class="sync-tag synced">Seen</span></div>`).join("") : `<div class="system-pill">No viewers yet.</div>`;
      storyViewersSheet?.classList.remove("hidden");
    });
    closeViewersSheet?.addEventListener("click", () => storyViewersSheet?.classList.add("hidden"));
    document.querySelectorAll(".story-react-btn").forEach((btn) => {
      btn.addEventListener("click", () => showScreenAlert("SAVED", `Reacted ${btn.dataset.emoji} to ${viewerStories[viewerIndex]?.author || "status"}`));
    });
    storyReplySend?.addEventListener("click", () => {
      const txt = (storyReplyInput?.value || "").trim(); if (!txt) return;
      storyReplyInput.value = "";
      showScreenAlert("SAVED", `Replied: "${txt}"`);
    });

    // Room creation & join modals
    const openCreateModal = () => { homeMenuDrawer?.classList.add("hidden"); createRoomModal?.classList.remove("hidden"); };
    newRoomQuickBtn?.addEventListener("click", openCreateModal);
    menuCreateRoomBtn?.addEventListener("click", openCreateModal);
    createRoomBtn?.addEventListener("click", openCreateModal);
    closeCreateModal?.addEventListener("click", () => createRoomModal?.classList.add("hidden"));
    roomPicInput?.addEventListener("change", async (e) => {
      const url = await compressImageFile(e.target.files?.[0]); if (!url) return;
      pendingRoomPic = url; roomPicPreview.src = url; roomPicPreview.classList.remove("hidden"); roomPicPlaceholder.classList.add("hidden");
    });
    confirmCreateRoom?.addEventListener("click", () => {
      const code = makeRoomCode(); const state = loadRoom(code);
      state.name = (newRoomName?.value || "").trim() || "Movie Night GC";
      state.avatar = pendingRoomPic; state.owner = profile?.name || "me"; state.inviteExpiresAt = Date.now() + TWO_HOURS_MS;
      saveRoom(state); pendingRoomPic = ""; if (newRoomName) newRoomName.value = "";
      roomPicPreview?.classList.add("hidden"); roomPicPlaceholder?.classList.remove("hidden");
      createRoomModal?.classList.add("hidden"); enterRoom(code);
    });
    const openJoinModal = () => { homeMenuDrawer?.classList.add("hidden"); joinRoomModal?.classList.remove("hidden"); };
    menuJoinCodeBtn?.addEventListener("click", openJoinModal);
    joinRoomBtn?.addEventListener("click", openJoinModal);
    closeJoinModal?.addEventListener("click", () => joinRoomModal?.classList.add("hidden"));
    confirmJoinRoom?.addEventListener("click", () => {
      const code = (joinKeyInput?.value || "").trim().toUpperCase(); if (!code) return;
      joinRoomModal?.classList.add("hidden"); enterRoom(code, true);
    });

    // Share modal (2h expiring invite card)
    function openShareModal() {
      if (!activeRoomState) return;
      activeRoomState.inviteExpiresAt = Date.now() + TWO_HOURS_MS; saveRoom(activeRoomState);
      const minsLeft = Math.max(1, Math.round((activeRoomState.inviteExpiresAt - Date.now()) / 60000));
      shareExpiryNote.textContent = `Key ${activeRoomState.code} expires in ${minsLeft} min (2 hours).`;
      shareContactsList.innerHTML = "";
      const targets = getRoomsIndex().filter((r) => r.code !== activeRoomState.code);
      if (!targets.length) {
        shareContactsList.innerHTML = `<div class="system-pill">Copied key ${escapeHtml(activeRoomState.code)}.</div>`;
        navigator.clipboard?.writeText(activeRoomState.code).catch(() => {});
      } else {
        for (const t of targets) {
          const row = document.createElement("div"); row.className = "member-row";
          const nameSpan = document.createElement("span"); nameSpan.textContent = t.name; row.appendChild(nameSpan);
          const sendInviteBtn = document.createElement("button"); sendInviteBtn.type = "button"; sendInviteBtn.className = "mini-pill-btn"; sendInviteBtn.textContent = "Send";
          sendInviteBtn.addEventListener("click", () => {
            const targetState = loadRoom(t.code);
            targetState.messages.push({
              id: `inv_${Date.now()}`, kind: "invite", sender: profile?.name || "You",
              roomCode: activeRoomState.code, roomName: activeRoomState.name, roomAvatar: activeRoomState.avatar || "",
              expiresAt: activeRoomState.inviteExpiresAt, time: formatClock()
            });
            saveRoom(targetState); sendInviteBtn.textContent = "Sent ✓";
          });
          row.appendChild(sendInviteBtn); shareContactsList.appendChild(row);
        }
      }
      shareModal?.classList.remove("hidden");
    }
    shareRoomBtn?.addEventListener("click", openShareModal);
    roomAddPeopleBtn?.addEventListener("click", () => { roomMenuDrawer?.classList.add("hidden"); openShareModal(); });
    closeShareModal?.addEventListener("click", () => shareModal?.classList.add("hidden"));

    // Owner & admin controls
    function isOwner() { return activeRoomState && activeRoomState.owner === (profile?.name || ""); }
    function isAdmin(name) { return activeRoomState && (activeRoomState.admins || []).includes(name); }
    function canAcceptRequests() {
      if (isOwner()) return true;
      const me = profile?.name || "";
      if (!isAdmin(me) || !activeRoomState.adminAcceptAllowed) return false;
      return activeRoomState.adminAcceptPerms?.[me] !== false;
    }
    function renderRoomMenu() {
      if (!activeRoomState) return;
      ownerSettingsBlock?.classList.toggle("hidden", !isOwner());
      if (toggleAdminsAccept) toggleAdminsAccept.checked = activeRoomState.adminAcceptAllowed !== false;
      const showReqs = canAcceptRequests() && (activeRoomState.pendingRequests || []).length > 0;
      requestsBlock?.classList.toggle("hidden", !showReqs);
      if (requestsList) {
        requestsList.innerHTML = "";
        for (const req of activeRoomState.pendingRequests || []) {
          const row = document.createElement("div"); row.className = "member-row";
          const span = document.createElement("span"); span.textContent = req.name; row.appendChild(span);
          const btns = document.createElement("div"); btns.style.cssText = "display:flex;gap:4px;";
          const acc = document.createElement("button"); acc.className = "mini-pill-btn"; acc.textContent = "Accept";
          acc.addEventListener("click", () => { activeRoomState.pendingRequests = activeRoomState.pendingRequests.filter((r) => r.name !== req.name); saveRoom(activeRoomState); appendSystemPill(`${req.name} accepted.`); renderRoomMenu(); });
          const dec = document.createElement("button"); dec.className = "mini-pill-btn danger"; dec.textContent = "Decline";
          dec.addEventListener("click", () => { activeRoomState.pendingRequests = activeRoomState.pendingRequests.filter((r) => r.name !== req.name); saveRoom(activeRoomState); renderRoomMenu(); });
          btns.appendChild(acc); btns.appendChild(dec); row.appendChild(btns); requestsList.appendChild(row);
        }
      }
      if (adminMembersList) {
        adminMembersList.innerHTML = "";
        const names = [...new Set([activeRoomState.owner, ...Array.from(roster.values()).map((m) => m.name)].filter(Boolean))];
        for (const name of names) {
          const row = document.createElement("div"); row.className = "member-row";
          const isThisOwner = name === activeRoomState.owner;
          const isThisAdmin = isAdmin(name);
          row.innerHTML = `<span>${escapeHtml(name)} • <b>${isThisOwner ? "Owner" : isThisAdmin ? "Admin" : "Member"}</b></span>`;
          if (isOwner() && !isThisOwner) {
            const controls = document.createElement("div"); controls.style.cssText = "display:flex;gap:4px;flex-wrap:wrap;";
            if (!isThisAdmin) {
              const makeBtn = document.createElement("button"); makeBtn.className = "mini-pill-btn"; makeBtn.textContent = "Make Admin";
              makeBtn.addEventListener("click", () => { activeRoomState.admins.push(name); activeRoomState.adminAcceptPerms[name] = true; saveRoom(activeRoomState); renderRoomMenu(); });
              controls.appendChild(makeBtn);
            } else {
              const allowed = activeRoomState.adminAcceptPerms?.[name] !== false;
              const permBtn = document.createElement("button"); permBtn.className = "mini-pill-btn"; permBtn.textContent = allowed ? "Accept: ON" : "Accept: OFF";
              permBtn.addEventListener("click", () => { activeRoomState.adminAcceptPerms[name] = !allowed; saveRoom(activeRoomState); renderRoomMenu(); });
              const stripBtn = document.createElement("button"); stripBtn.className = "mini-pill-btn danger"; stripBtn.textContent = "Strip Admin";
              stripBtn.addEventListener("click", () => { activeRoomState.admins = activeRoomState.admins.filter((a) => a !== name); delete activeRoomState.adminAcceptPerms[name]; saveRoom(activeRoomState); renderRoomMenu(); });
              controls.appendChild(permBtn); controls.appendChild(stripBtn);
            }
            row.appendChild(controls);
          }
          adminMembersList.appendChild(row);
        }
      }
    }
    toggleAdminsAccept?.addEventListener("change", () => { if (isOwner() && activeRoomState) { activeRoomState.adminAcceptAllowed = Boolean(toggleAdminsAccept.checked); saveRoom(activeRoomState); } });
    roomMenuBtn?.addEventListener("click", () => { roomMenuDrawer?.classList.toggle("hidden"); renderRoomMenu(); });
    closeRoomMenuBtn?.addEventListener("click", () => roomMenuDrawer?.classList.add("hidden"));
    roomAvatarChangeInput?.addEventListener("change", async (e) => {
      const url = await compressImageFile(e.target.files?.[0]); if (!url || !activeRoomState) return;
      activeRoomState.avatar = url; saveRoom(activeRoomState); renderRoomAvatar();
    });
    function renderRoomAvatar() {
      if (activeRoomState?.avatar) { gcAvatarImg.src = activeRoomState.avatar; gcAvatarImg.classList.remove("hidden"); gcAvatar.classList.add("hidden"); }
      else { gcAvatarImg.classList.add("hidden"); gcAvatar.textContent = (activeRoomState?.name || "L").charAt(0).toUpperCase(); gcAvatar.classList.remove("hidden"); }
    }

    // Roster, Pin, Delete, Stickers
    function renderRoster() {
      if (memberCountEl) memberCountEl.textContent = String(1 + roster.size);
      if (!membersList) return;
      membersList.innerHTML = "";
      const entries = [{ name: `${profile?.name || "You"} (You)`, isHost: isRoomHost, ready: loopySync.isReady, syncedSec: isRoomHost ? loopySync.getHostElapsedSeconds() : selfSyncedSec }, ...Array.from(roster.values())];
      for (const m of entries) {
        const row = document.createElement("div"); row.className = "member-row";
        const tagClass = typeof m.syncedSec === "number" ? "synced" : m.ready ? "ready" : "waiting";
        const tagText = typeof m.syncedSec === "number" ? `Synced ${loopySync.formatTime(m.syncedSec)}` : m.ready ? "Ready" : "Waiting";
        row.innerHTML = `<span>${escapeHtml(m.name)}${m.isHost ? " • Host" : ""}</span><span class="sync-tag ${tagClass}">${tagText}</span>`;
        membersList.appendChild(row);
      }
    }
    function renderPinnedBar() {
      const pin = activeRoomState?.pinned;
      if (!pin) { pinnedBar?.classList.add("hidden"); pinnedPreview.innerHTML = ""; return; }
      pinnedBar?.classList.remove("hidden");
      pinnedPreview.innerHTML = `${pin.kind === "sticker" && pin.src ? `<img class="pinned-thumb" src="${pin.src}" />` : ""}${escapeHtml(pin.sender)}: ${pin.kind === "sticker" ? "Sticker" : escapeHtml(pin.text || "")}`;
    }
    function setPinned(item, send = true) {
      if (!activeRoomState) return;
      activeRoomState.pinned = item ? { id: item.id, kind: item.kind, sender: item.sender, text: item.text || "", src: item.src || "" } : null;
      saveRoom(activeRoomState); renderPinnedBar();
      if (send) broadcast({ type: "PIN_MSG", pinned: activeRoomState.pinned });
    }
    unpinBtn?.addEventListener("click", () => setPinned(null, true));
    function deleteMsg(id, send = true) {
      if (!activeRoomState || !id) return;
      activeRoomState.messages = (activeRoomState.messages || []).filter((m) => m.id !== id);
      if (activeRoomState.pinned?.id === id) { activeRoomState.pinned = null; renderPinnedBar(); }
      saveRoom(activeRoomState); chatFeed?.querySelector(`[data-msg-id="${id}"]`)?.remove();
      if (send) broadcast({ type: "DELETE_MSG", msgId: id });
    }
    function getStickerKey() { return `loopy_stickers_${(profile?.name || "guest").toLowerCase()}`; }
    function loadStickers() { return loadJSON(getStickerKey(), []); }
    function saveStickers(list) { saveJSON(getStickerKey(), list.slice(0, 30)); }
    function addSticker(src) { const list = loadStickers(); if (!list.includes(src)) { list.unshift(src); saveStickers(list); } renderStickerGrid(); }
    function drawStickerPreview() {
      if (!stickerCanvas) return;
      const ctx = stickerCanvas.getContext("2d"); const size = stickerCanvas.width;
      ctx.clearRect(0, 0, size, size);
      if (pendingStickerImg) { const s = Math.min(pendingStickerImg.width, pendingStickerImg.height); ctx.drawImage(pendingStickerImg, (pendingStickerImg.width - s) / 2, (pendingStickerImg.height - s) / 2, s, s, 0, 0, size, size); }
      else { ctx.fillStyle = "#0e1a22"; ctx.fillRect(0, 0, size, size); }
      const cap = (stickerCaptionInput?.value || "").trim().toUpperCase();
      if (cap) { ctx.font = "900 28px sans-serif"; ctx.textAlign = "center"; ctx.lineWidth = 5; ctx.strokeStyle = "#000"; ctx.fillStyle = "#fff"; ctx.strokeText(cap, size / 2, size - 20, size - 16); ctx.fillText(cap, size / 2, size - 20, size - 16); }
    }
    function renderStickerGrid() {
      if (!stickerGrid) return;
      const list = loadStickers(); stickerGrid.innerHTML = "";
      if (!list.length) { stickerGrid.innerHTML = `<div class="system-pill" style="grid-column:1/-1;">No stickers yet. Tap + Create!</div>`; return; }
      for (const src of list) {
        const tile = document.createElement("div"); tile.className = "sticker-tile";
        tile.innerHTML = `<img src="${src}" /><button class="sticker-del">✕</button>`;
        tile.querySelector("img").addEventListener("click", () => { sendSticker(src); stickerDrawer?.classList.add("hidden"); });
        tile.querySelector(".sticker-del").addEventListener("click", (e) => { e.stopPropagation(); saveStickers(loadStickers().filter((x) => x !== src)); renderStickerGrid(); });
        stickerGrid.appendChild(tile);
      }
    }
    stickerToggleBtn?.addEventListener("click", () => { stickerDrawer?.classList.toggle("hidden"); renderStickerGrid(); drawStickerPreview(); });
    closeStickerBtn?.addEventListener("click", () => stickerDrawer?.classList.add("hidden"));
    stickerStudioToggle?.addEventListener("click", () => { stickerCreator?.classList.toggle("hidden"); drawStickerPreview(); });
    cancelCreatorBtn?.addEventListener("click", () => { pendingStickerImg = null; stickerCaptionInput.value = ""; stickerCreator?.classList.add("hidden"); });
    stickerFileInput?.addEventListener("change", (e) => {
      const f = e.target.files?.[0]; if (!f) return;
      const r = new FileReader(); r.onload = () => { const img = new Image(); img.onload = () => { pendingStickerImg = img; drawStickerPreview(); }; img.src = String(r.result || ""); }; r.readAsDataURL(f);
    });
    stickerCaptionInput?.addEventListener("input", drawStickerPreview);
    saveCreatedStickerBtn?.addEventListener("click", () => {
      if (!pendingStickerImg) return; addSticker(stickerCanvas.toDataURL("image/webp", 0.72));
      pendingStickerImg = null; stickerCaptionInput.value = ""; stickerCreator?.classList.add("hidden");
    });

    function appendSystemPill(text) {
      if (!chatFeed) return;
      const el = document.createElement("div"); el.className = "system-pill"; el.textContent = text;
      chatFeed.appendChild(el); chatFeed.scrollTop = chatFeed.scrollHeight;
    }
    function appendMsgBubble(item, isMe) {
      if (!chatFeed || isBlocked(item.sender)) return;
      const bubble = document.createElement("div");
      bubble.className = `msg-bubble ${item.kind === "sticker" ? "sticker-bubble " : ""}${isMe ? "me" : "other"}`;
      if (item.id) bubble.dataset.msgId = item.id;
      if (!isMe) bubble.innerHTML += `<div class="msg-sender-row"><span class="msg-sender">${escapeHtml(item.sender)}</span>${item.isHost ? '<span class="role-badge">Host</span>' : ""}</div>`;
      if (item.kind === "invite") {
        const expired = item.expiresAt && Date.now() > item.expiresAt;
        const card = document.createElement("div"); card.className = "invite-card";
        card.innerHTML = `<div class="invite-card-top"><div class="invite-gc-pic">${item.roomAvatar ? `<img src="${item.roomAvatar}" />` : escapeHtml((item.roomName || "R").charAt(0).toUpperCase())}</div><div><div style="font-weight:800;">${escapeHtml(item.roomName)}</div><div style="font-size:11px;color:var(--text-muted);">${expired ? "Invite expired (2h)" : `Key: ${escapeHtml(item.roomCode)}`}</div></div></div>`;
        const joinBtn = document.createElement("button"); joinBtn.className = `invite-join-btn${expired ? " expired" : ""}`; joinBtn.textContent = expired ? "Expired" : "Join Now";
        if (!expired) joinBtn.addEventListener("click", () => enterRoom(item.roomCode, true));
        card.appendChild(joinBtn); bubble.appendChild(card);
      } else if (item.kind === "sticker") {
        const wrap = document.createElement("div"); wrap.className = "sticker-msg-wrap";
        wrap.innerHTML = `<img class="sticker-img" src="${item.src}" />`;
        if (!isMe) {
          const saveBtn = document.createElement("button"); saveBtn.className = "sticker-save-pill";
          const saved = loadStickers().includes(item.src); saveBtn.textContent = saved ? "Saved ✓" : "+ Save";
          if (saved) saveBtn.classList.add("saved");
          saveBtn.addEventListener("click", () => { addSticker(item.src); saveBtn.textContent = "Saved ✓"; saveBtn.classList.add("saved"); });
          wrap.appendChild(saveBtn);
        }
        bubble.appendChild(wrap);
      } else {
        bubble.innerHTML += `<span>${escapeHtml(item.text || "")}</span><span class="msg-time">${escapeHtml(item.time || formatClock())}</span>`;
      }
      const acts = document.createElement("div"); acts.className = "msg-actions";
      const pinBtn = document.createElement("button"); pinBtn.className = "msg-act-btn"; pinBtn.textContent = "📌 Pin"; pinBtn.addEventListener("click", () => setPinned(item, true));
      const delBtn = document.createElement("button"); delBtn.className = "msg-act-btn"; delBtn.textContent = "Delete"; delBtn.addEventListener("click", () => deleteMsg(item.id, true));
      acts.appendChild(pinBtn); acts.appendChild(delBtn); bubble.appendChild(acts);
      chatFeed.appendChild(bubble); chatFeed.scrollTop = chatFeed.scrollHeight;
    }

    function recordMsg(item) {
      if (!activeRoomState) return;
      if (!activeRoomState.messages.some((m) => m.id === item.id)) { activeRoomState.messages.push(item); saveRoom(activeRoomState); }
    }
    function broadcast(payload) { for (const conn of connections) { if (conn?.open) try { conn.send(payload); } catch {} } }

    function connectPeerRoom(code, isJoinRequest = false) {
      if (typeof Peer === "undefined") { appendSystemPill("Offline / PeerJS unavailable — saved chat & local player still work."); return; }
      const cleanId = `loopy-gc-${code.toLowerCase().replace(/[^a-z0-9-]/g, "")}`;
      try {
        peer?.destroy(); peer = new Peer(cleanId); isRoomHost = true; loopySync.isHost = true;
        peer.on("open", () => { gcStatus.textContent = `@${profile?.name} • ${code} (Owner)`; renderRoster(); });
        peer.on("connection", (conn) => attachConn(conn));
        peer.on("error", (err) => {
          if (err?.type === "unavailable-id") {
            isRoomHost = false; loopySync.isHost = false; try { peer.destroy(); } catch {}
            peer = new Peer();
            peer.on("open", () => { attachConn(peer.connect(cleanId, { reliable: true }), isJoinRequest); gcStatus.textContent = `@${profile?.name} • ${code} (Guest)`; });
          } else {
            showScreenAlert("ERROR", `PeerJS error (${err?.type || "unknown"})`, String(err?.message || err));
          }
        });
      } catch (err) {
        showScreenAlert("ERROR", "Failed to initialize PeerJS", String(err?.message || err));
      }
    }

    function attachConn(conn, sendJoinReq = false) {
      const connKey = conn.peer || Math.random().toString(36).slice(2);
      conn.on("open", () => {
        if (!connections.includes(conn)) connections.push(conn);
        if (sendJoinReq && !isRoomHost) { conn.send({ type: "JOIN_REQUEST", sender: profile?.name || "Guest" }); appendSystemPill("Join request sent — waiting for Host/Admin approval."); }
        else conn.send({ type: "HELLO", sender: profile?.name || "Guest", isHost: isRoomHost, ready: loopySync.isReady });
        renderRoster();
      });
      conn.on("data", (data) => {
        if (!data?.type) return;
        const sender = data.sender || conn._peerUser || "Peer";
        if (isBlocked(sender)) return;
        if (data.type === "JOIN_REQUEST" && canAcceptRequests() && activeRoomState) {
          if (!activeRoomState.pendingRequests.some((r) => r.name === sender)) { activeRoomState.pendingRequests.push({ name: sender, at: Date.now() }); saveRoom(activeRoomState); appendSystemPill(`${sender} requested to join.`); renderRoomMenu(); }
          return;
        }
        if (data.type === "HELLO") { conn._peerUser = sender; roster.set(connKey, { name: sender, isHost: Boolean(data.isHost), ready: Boolean(data.ready), syncedSec: null }); renderRoster(); return; }
        if (data.type === "CHAT" || data.type === "STICKER") { recordMsg(data); appendMsgBubble(data, false); return; }
        if (data.type === "DELETE_MSG") { deleteMsg(data.msgId, false); return; }
        if (data.type === "PIN_MSG") { if (activeRoomState) { activeRoomState.pinned = data.pinned; saveRoom(activeRoomState); renderPinnedBar(); } return; }
        if (data.type === "TYPING") {
          if (data.active) typingUsers.add(sender); else typingUsers.delete(sender);
          typingIndicator.textContent = typingUsers.size ? `${Array.from(typingUsers).join(", ")} typing...` : "";
          typingIndicator.classList.toggle("hidden", typingUsers.size === 0); return;
        }
        if (data.type === "READY_STATE") { const e = roster.get(connKey) || { name: sender, isHost: false, ready: false, syncedSec: null }; e.ready = Boolean(data.ready); roster.set(connKey, e); renderRoster(); return; }
        loopySync.handlePeerMessage(data, sender);
      });
      conn.on("close", () => { roster.delete(connKey); connections = connections.filter((c) => c !== conn); renderRoster(); });
    }

    function enterRoom(code, isJoinRequest = false) {
      currentRoom = String(code).toUpperCase(); activeRoomState = loadRoom(currentRoom); saveRoom(activeRoomState);
      gcTitle.textContent = activeRoomState.name; gcStatus.textContent = `@${profile?.name} • ${currentRoom}`;
      renderRoomAvatar(); renderPinnedBar();
      dmLimitBanner?.classList.add("hidden");
      chatFeed.innerHTML = `<div class="system-pill">Welcome to Loopy! Tap <b>🎬 Watch</b> above to open the movie player.</div>`;
      for (const m of activeRoomState.messages || []) appendMsgBubble(m, m.sender === profile?.name);
      if (activeRoomState.mediaUrl) { urlInput.value = activeRoomState.mediaUrl; loopySync.loadLink(activeRoomState.mediaUrl, { isHostRole: false, broadcast: false }); }
      showScreen(appScreen); renderRoster(); renderStickerGrid(); connectPeerRoom(currentRoom, isJoinRequest);
    }

    function exitToHome() {
      if (activeRoomState) saveRoom(activeRoomState);
      try { peer?.destroy(); } catch {} peer = null; connections = []; roster.clear(); loopySync.stopReadyHold();
      [watchDock, roomMenuDrawer, membersDrawer, stickerDrawer].forEach((d) => d?.classList.add("hidden"));
      openHome();
    }
    backToHomeBtn?.addEventListener("click", exitToHome); leaveGcBtn?.addEventListener("click", exitToHome);
    membersBtn?.addEventListener("click", () => { membersDrawer?.classList.toggle("hidden"); renderRoster(); });
    closeMembersBtn?.addEventListener("click", () => membersDrawer?.classList.add("hidden"));
    toggleWatchBtn?.addEventListener("click", () => { const hidden = watchDock.classList.toggle("hidden"); toggleWatchBtn.classList.toggle("active", !hidden); syncNowBtn?.classList.toggle("hidden", hidden); });
    loadUrlBtn?.addEventListener("click", () => loopySync.loadLink(urlInput.value, { isHostRole: isRoomHost, broadcast: true }));
    filePicker?.addEventListener("change", (e) => { const file = e.target.files?.[0]; if (file) loopySync.loadLink(URL.createObjectURL(file), { isHostRole: isRoomHost, broadcast: isRoomHost, fileName: file.name }); });
    readyBtn?.addEventListener("click", () => {
      const next = readyBtn.getAttribute("data-ready") !== "true";
      readyBtn.setAttribute("data-ready", String(next)); readyBtn.classList.toggle("is-ready", next); readyBtn.textContent = next ? "✅ Ready" : "⏳ Not Ready";
      loopySync.setReady(next); renderRoster();
    });
    syncNowBtn?.addEventListener("click", () => loopySync.onSyncButtonClick());

    loopySync.init({
      videoEl: localVideo, iframeEl: embedFrame, placeholderEl: videoPlaceholder,
      sendFn: (msg) => broadcast({ ...msg, sender: profile?.name || "me", isHost: isRoomHost }),
      logChat: (txt) => appendSystemPill(txt),
      onSyncEvent: ({ selfSyncedAt, mediaUrl, localFileName } = {}) => {
        if (typeof selfSyncedAt === "number") selfSyncedSec = selfSyncedAt;
        if (activeRoomState) { if (typeof mediaUrl === "string") activeRoomState.mediaUrl = mediaUrl; if (typeof localFileName === "string") activeRoomState.localFileName = localFileName; saveRoom(activeRoomState); }
        renderRoster();
      }
    });

    function sendSticker(src) {
      const item = { id: `m_${Date.now()}`, kind: "sticker", sender: profile?.name || "me", src, isHost: isRoomHost, time: formatClock() };
      recordMsg(item); appendMsgBubble(item, true); broadcast({ type: "STICKER", ...item });
    }
    function sendChat() {
      const text = (msgInput?.value || "").trim(); if (!text) return; msgInput.value = "";
      const item = { id: `m_${Date.now()}`, kind: "text", sender: profile?.name || "me", text, isHost: isRoomHost, time: formatClock() };
      recordMsg(item); appendMsgBubble(item, true); broadcast({ type: "CHAT", ...item });
    }
    sendBtn?.addEventListener("click", sendChat);
    msgInput?.addEventListener("keydown", (e) => { if (e.key === "Enter") sendChat(); });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot, { once: true });
  else boot();
})();

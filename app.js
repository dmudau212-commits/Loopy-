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

  applyThemePrefs(loadThemePrefs());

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
    banner.style.borderColor = kind === "LAG" ? "#ffaa00" : "#ea4335";
    banner.textContent = `[${kind}] ${message}`;
    setTimeout(() => { banner.style.display = "none"; }, 4500);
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

  document.addEventListener("DOMContentLoaded", () => {
    const setupScreen = document.getElementById("setup-screen");
    const homeScreen = document.getElementById("home-screen");
    const appScreen = document.getElementById("app-screen");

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

    const homeUserAvatar = document.getElementById("home-user-avatar");
    const homeUserInitial = document.getElementById("home-user-initial");
    const homeMenuBtn = document.getElementById("home-menu-btn");
    const homeMenuDrawer = document.getElementById("home-menu-drawer");
    const menuAccountBtn = document.getElementById("menu-account-btn");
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

    // Stories refs
    const storiesTray = document.getElementById("stories-tray");
    const storyMineCard = document.getElementById("story-mine-card");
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
    const storyViewerImg = document.getElementById("story-viewer-img");
    const storyViewerCaption = document.getElementById("story-viewer-caption");
    const storyViewerStickers = document.getElementById("story-viewer-stickers");
    const storyReplyRow = document.getElementById("story-reply-row");
    const storyReplyInput = document.getElementById("story-reply-input");
    const storyReplySend = document.getElementById("story-reply-send");
    const storyViewerViewsBtn = document.getElementById("story-viewer-views-btn");
    const storyViewersSheet = document.getElementById("story-viewers-sheet");
    const closeStoryViewers = document.getElementById("close-story-viewers");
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

    // Room refs
    const backToHomeBtn = document.getElementById("back-to-home-btn");
    const gcAvatarImg = document.getElementById("gc-avatar-img");
    const gcAvatar = document.getElementById("gc-avatar");
    const gcTitle = document.getElementById("gc-title");
    const gcStatus = document.getElementById("gc-status");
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
    const dmLimitBanner = document.getElementById("dm-limit-banner");
    const dmLimitText = document.getElementById("dm-limit-text");
    const dmAcceptBtn = document.getElementById("dm-accept-btn");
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

    // Settings / Account / Lists / Chats refs
    const settingsScreen = document.getElementById("settings-screen");
    const settingsBackBtn = document.getElementById("settings-back-btn");
    const settingsAvatarImg = document.getElementById("settings-avatar-img");
    const settingsAvatarInitial = document.getElementById("settings-avatar-initial");
    const settingsAvatarInput = document.getElementById("settings-avatar-input");
    const settingsUsernameLabel = document.getElementById("settings-username-label");
    const openAccountSubBtn = document.getElementById("open-account-sub-btn");
    const openListsSubBtn = document.getElementById("open-lists-sub-btn");
    const openChatsSubBtn = document.getElementById("open-chats-sub-btn");
    const downloadDataBtn = document.getElementById("download-data-btn");
    const accountScreen = document.getElementById("account-screen");
    const accountBackBtn = document.getElementById("account-back-btn");
    const accUsernameInput = document.getElementById("acc-username-input");
    const accPasswordInput = document.getElementById("acc-password-input");
    const accSaveBtn = document.getElementById("acc-save-btn");
    const toggleStoriesVisible = document.getElementById("toggle-stories-visible");
    const toggleDmBeforeAccept = document.getElementById("toggle-dm-before-accept");
    const blockedUsersList = document.getElementById("blocked-users-list");
    const listsScreen = document.getElementById("lists-screen");
    const listsBackBtn = document.getElementById("lists-back-btn");
    const listsAddUserInput = document.getElementById("lists-add-user-input");
    const listsAddUserBtn = document.getElementById("lists-add-user-btn");
    const listsRequestsList = document.getElementById("lists-requests-list");
    const listsFriendsList = document.getElementById("lists-friends-list");
    const chatsSettingsScreen = document.getElementById("chats-settings-screen");
    const chatsSettingsBackBtn = document.getElementById("chats-settings-back-btn");
    const themeModeSelect = document.getElementById("theme-mode-select");
    const accentSwatches = Array.from(document.querySelectorAll(".accent-swatch"));

    let profile = loadProfile();
    let themePrefs = loadThemePrefs();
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

    let draftStoryBg = "linear-gradient(135deg,#1f2c34,#515bd4)";
    let draftStoryPhoto = "";
    let draftStoryStickers = [];
    let viewerQueue = [];
    let viewerIndex = 0;
    let viewerTimer = null;
    let viewerPaused = false;

    const roster = new Map();
    const typingUsers = new Set();

    function loadProfile() { try { return JSON.parse(localStorage.getItem(PROFILE_KEY) || "null"); } catch { return null; } }
    function saveProfile(p) { profile = p; try { localStorage.setItem(PROFILE_KEY, JSON.stringify(p)); } catch {} }
    function loadFriends() { try { return JSON.parse(localStorage.getItem(FRIENDS_KEY) || "[]"); } catch { return []; } }
    function saveFriends(list) { try { localStorage.setItem(FRIENDS_KEY, JSON.stringify(list)); } catch {} }
    function loadBlocked() { try { return JSON.parse(localStorage.getItem(BLOCKED_KEY) || "[]"); } catch { return []; } }
    function saveBlocked(list) { try { localStorage.setItem(BLOCKED_KEY, JSON.stringify(list)); } catch {} }
    function isDmBeforeAcceptOn() { return profile?.allowDmBeforeAccept !== false; }

    function syncThemeControls() {
      if (themeModeSelect) themeModeSelect.value = themePrefs.mode || "system";
      accentSwatches.forEach((btn) => btn.classList.toggle("active", btn.dataset.accent === themePrefs.accent));
    }
    syncThemeControls();

    themeModeSelect?.addEventListener("change", () => {
      themePrefs = { ...themePrefs, mode: themeModeSelect.value };
      try { localStorage.setItem(THEME_KEY, JSON.stringify(themePrefs)); } catch {}
      applyThemePrefs(themePrefs);
    });
    accentSwatches.forEach((btn) => {
      btn.addEventListener("click", () => {
        themePrefs = { ...themePrefs, accent: btn.dataset.accent || "emerald" };
        try { localStorage.setItem(THEME_KEY, JSON.stringify(themePrefs)); } catch {}
        applyThemePrefs(themePrefs); syncThemeControls();
      });
    });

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
    function getRoomsIndex() { try { return JSON.parse(localStorage.getItem(ROOMS_INDEX_KEY) || "[]"); } catch { return []; } }
    function loadRoom(code) {
      try { const raw = localStorage.getItem(roomKey(code)); if (raw) return JSON.parse(raw); } catch {}
      return {
        code: String(code).toUpperCase(), name: "Movie Night GC", avatar: "", owner: profile?.name || "me",
        inviteExpiresAt: Date.now() + TWO_HOURS_MS, admins: [], adminAcceptAllowed: true, adminAcceptPerms: {},
        pendingRequests: [], mediaUrl: "", localFileName: "", pinned: null, messages: [], updatedAt: Date.now()
      };
    }
    function saveRoom(state) {
      if (!state || !state.code) return;
      state.updatedAt = Date.now();
      state.messages = (state.messages || []).slice(-120);
      try {
        localStorage.setItem(roomKey(state.code), JSON.stringify(state));
        const idx = getRoomsIndex().filter((r) => r.code !== state.code);
        idx.unshift({
          code: state.code, name: state.name, avatar: state.avatar || "",
          lastMsg: state.messages.length ? (state.messages[state.messages.length - 1].text || "Sticker / Invite") : "Room created",
          updatedAt: state.updatedAt
        });
        localStorage.setItem(ROOMS_INDEX_KEY, JSON.stringify(idx.slice(0, 25)));
      } catch {}
    }

    if (generatedKeyInput) generatedKeyInput.value = genKey();
    regenKeyBtn?.addEventListener("click", () => {
      if (generatedKeyInput) generatedKeyInput.value = genKey();
      acceptKeyBtn?.setAttribute("data-accepted", "false"); acceptKeyBtn?.classList.remove("accepted");
      if (keyStatusHint) keyStatusHint.textContent = "New key ready — tap ✓ to accept or enter a password.";
      if (pwReqLabel) pwReqLabel.textContent = "(required unless ✓ key accepted)";
    });
    acceptKeyBtn?.addEventListener("click", () => {
      const next = acceptKeyBtn.getAttribute("data-accepted") !== "true";
      acceptKeyBtn.setAttribute("data-accepted", String(next)); acceptKeyBtn.classList.toggle("accepted", next);
      if (keyStatusHint) keyStatusHint.textContent = next ? "✓ Key accepted — password is optional." : "Key not accepted — password required.";
      if (pwReqLabel) pwReqLabel.textContent = next ? "(optional)" : "(required unless ✓ key accepted)";
    });
    setupAvatarInput?.addEventListener("change", async (e) => {
      const url = await compressImageFile(e.target.files?.[0]);
      if (!url) return;
      pendingAvatar = url; setupAvatarPreview.src = url; setupAvatarPreview.classList.remove("hidden"); setupAvatarPlaceholder.classList.add("hidden");
    });
    finishSetupBtn?.addEventListener("click", () => {
      const name = (usernameInput?.value || "").trim();
      const accepted = acceptKeyBtn?.getAttribute("data-accepted") === "true";
      const pw = (passwordInput?.value || "").trim();
      if (!name) return showScreenAlert("ERROR", "Enter your name first.");
      if (!accepted && !pw) return showScreenAlert("ERROR", "Tap ✓ to accept the generated key OR enter a password.");
      saveProfile({ name, key: accepted ? generatedKeyInput.value : "", password: pw, hasPassword: Boolean(pw), avatar: pendingAvatar, showStories: true, allowDmBeforeAccept: true });
      openHome();
    });

    function renderHomeAvatar() {
      if (!profile) return;
      if (profile.avatar) { homeUserAvatar.src = profile.avatar; homeUserAvatar.classList.remove("hidden"); homeUserInitial.classList.add("hidden"); }
      else { homeUserAvatar.classList.add("hidden"); homeUserInitial.textContent = (profile.name || "L").charAt(0).toUpperCase(); homeUserInitial.classList.remove("hidden"); }
    }
    function hideAllExtraScreens() {
      settingsScreen?.classList.remove("active"); accountScreen?.classList.remove("active");
      listsScreen?.classList.remove("active"); chatsSettingsScreen?.classList.remove("active");
    }
    function openHome() {
      hideAllExtraScreens(); setupScreen?.classList.remove("active"); appScreen?.classList.remove("active"); homeScreen?.classList.add("active");
      renderHomeAvatar(); renderInbox(); renderStatuses();
    }
    if (profile && profile.name) openHome();

    homeMenuBtn?.addEventListener("click", () => homeMenuDrawer?.classList.toggle("hidden"));
    menuResetProfileBtn?.addEventListener("click", () => {
      localStorage.removeItem(PROFILE_KEY); profile = null; homeMenuDrawer?.classList.add("hidden");
      homeScreen?.classList.remove("active"); setupScreen?.classList.add("active");
    });

    function renderSettingsHero() {
      if (!profile) return;
      if (settingsUsernameLabel) settingsUsernameLabel.textContent = `@${profile.name || "user"}`;
      if (profile.avatar) { if (settingsAvatarImg) { settingsAvatarImg.src = profile.avatar; settingsAvatarImg.classList.remove("hidden"); } settingsAvatarInitial?.classList.add("hidden"); }
      else { settingsAvatarImg?.classList.add("hidden"); if (settingsAvatarInitial) { settingsAvatarInitial.textContent = (profile.name || "L").charAt(0).toUpperCase(); settingsAvatarInitial.classList.remove("hidden"); } }
    }
    function openSettings() { homeMenuDrawer?.classList.add("hidden"); homeScreen?.classList.remove("active"); hideAllExtraScreens(); renderSettingsHero(); settingsScreen?.classList.add("active"); }
    menuAccountBtn?.addEventListener("click", openSettings);
    settingsBackBtn?.addEventListener("click", openHome);
    settingsAvatarInput?.addEventListener("change", async (e) => {
      const url = await compressImageFile(e.target.files?.[0]);
      if (!url || !profile) return;
      profile.avatar = url; saveProfile(profile); renderSettingsHero(); renderHomeAvatar();
    });

    function renderBlocked() {
      if (!blockedUsersList) return;
      const list = loadBlocked(); blockedUsersList.innerHTML = "";
      if (!list.length) { blockedUsersList.innerHTML = `<div class="system-pill">No blocked users.</div>`; return; }
      for (const name of list) {
        const row = document.createElement("div"); row.className = "member-row"; row.innerHTML = `<span>@${name}</span>`;
        const unb = document.createElement("button"); unb.type = "button"; unb.className = "mini-pill-btn"; unb.textContent = "Unblock";
        unb.addEventListener("click", () => { saveBlocked(loadBlocked().filter((u) => u !== name)); renderBlocked(); });
        row.appendChild(unb); blockedUsersList.appendChild(row);
      }
    }
    openAccountSubBtn?.addEventListener("click", () => {
      hideAllExtraScreens();
      if (accUsernameInput) accUsernameInput.value = profile?.name || "";
      if (accPasswordInput) accPasswordInput.value = profile?.password || "";
      if (toggleStoriesVisible) toggleStoriesVisible.checked = profile?.showStories !== false;
      if (toggleDmBeforeAccept) toggleDmBeforeAccept.checked = isDmBeforeAcceptOn();
      renderBlocked(); accountScreen?.classList.add("active");
    });
    accountBackBtn?.addEventListener("click", openSettings);
    accSaveBtn?.addEventListener("click", () => {
      if (!profile) return;
      const nextName = (accUsernameInput?.value || "").trim();
      if (!nextName) return showScreenAlert("ERROR", "Username cannot be empty.");
      profile.name = nextName; profile.password = (accPasswordInput?.value || "").trim(); profile.hasPassword = Boolean(profile.password);
      saveProfile(profile); renderSettingsHero(); renderHomeAvatar(); showScreenAlert("SAVED", "Account updated.");
    });
    toggleStoriesVisible?.addEventListener("change", () => { if (profile) { profile.showStories = Boolean(toggleStoriesVisible.checked); saveProfile(profile); } });
    toggleDmBeforeAccept?.addEventListener("change", () => { if (profile) { profile.allowDmBeforeAccept = Boolean(toggleDmBeforeAccept.checked); saveProfile(profile); updateDmLimitUI(); } });
    openChatsSubBtn?.addEventListener("click", () => { hideAllExtraScreens(); syncThemeControls(); chatsSettingsScreen?.classList.add("active"); });
    chatsSettingsBackBtn?.addEventListener("click", openSettings);
    downloadDataBtn?.addEventListener("click", () => {
      const payload = { exportedAt: new Date().toISOString(), version: "1.0.0", profile, theme: themePrefs, friends: loadFriends(), blocked: loadBlocked(), rooms: getRoomsIndex().map((r) => loadRoom(r.code)), statuses: loadStatuses(), stickers: loadStickers() };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `loopy-data-${(profile?.name || "user").toLowerCase()}.json`; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    });

    function getOrCreateDm(username) {
      const clean = username.trim().replace(/^@/, "");
      const code = `DM-${clean.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10)}`;
      const friends = loadFriends();
      let entry = friends.find((f) => f.name.toLowerCase() === clean.toLowerCase());
      if (!entry) { entry = { name: clean, code, status: "pending_out", sentBeforeAccept: 0 }; friends.unshift(entry); saveFriends(friends); }
      const room = loadRoom(entry.code); room.name = `@${entry.name}`; room.isDm = true; room.dmUser = entry.name; saveRoom(room);
      return entry;
    }
    function renderListsScreen() {
      const friends = loadFriends();
      if (listsRequestsList) {
        listsRequestsList.innerHTML = "";
        const pending = friends.filter((f) => f.status !== "accepted");
        if (!pending.length) listsRequestsList.innerHTML = `<div class="system-pill">No pending requests.</div>`;
        for (const f of pending) {
          const row = document.createElement("div"); row.className = "member-row"; row.innerHTML = `<span>@${f.name} • ${f.status === "pending_in" ? "Incoming" : "Sent"}</span>`;
          const btns = document.createElement("div"); btns.style.display = "flex"; btns.style.gap = "4px";
          const acc = document.createElement("button"); acc.className = "mini-pill-btn"; acc.textContent = "Accept";
          acc.addEventListener("click", () => { f.status = "accepted"; saveFriends(friends); renderListsScreen(); });
          const blk = document.createElement("button"); blk.className = "mini-pill-btn danger"; blk.textContent = "Block";
          blk.addEventListener("click", () => { const b = loadBlocked(); if (!b.includes(f.name)) { b.push(f.name); saveBlocked(b); } saveFriends(friends.filter((x) => x.name !== f.name)); renderListsScreen(); });
          btns.appendChild(acc); btns.appendChild(blk); row.appendChild(btns); listsRequestsList.appendChild(row);
        }
      }
      if (listsFriendsList) {
        listsFriendsList.innerHTML = "";
        const accepted = friends.filter((f) => f.status === "accepted");
        if (!accepted.length) listsFriendsList.innerHTML = `<div class="system-pill">No accepted friends yet.</div>`;
        for (const f of accepted) {
          const row = document.createElement("div"); row.className = "member-row"; row.innerHTML = `<span>@${f.name}</span>`;
          const chatBtn = document.createElement("button"); chatBtn.className = "mini-pill-btn"; chatBtn.textContent = "Message";
          chatBtn.addEventListener("click", () => { hideAllExtraScreens(); enterRoom(f.code); });
          row.appendChild(chatBtn); listsFriendsList.appendChild(row);
        }
      }
    }
    openListsSubBtn?.addEventListener("click", () => { hideAllExtraScreens(); renderListsScreen(); listsScreen?.classList.add("active"); });
    listsBackBtn?.addEventListener("click", openSettings);
    listsAddUserBtn?.addEventListener("click", () => {
      const target = (listsAddUserInput?.value || "").trim().replace(/^@/, "");
      if (!target) return;
      const entry = getOrCreateDm(target); listsAddUserInput.value = ""; renderListsScreen(); hideAllExtraScreens(); enterRoom(entry.code);
    });

    oculonBar?.addEventListener("click", () => { oculonToast?.classList.remove("hidden"); realSearchInput?.classList.remove("hidden"); realSearchInput?.focus(); });
    realSearchInput?.addEventListener("input", () => {
      const raw = (realSearchInput.value || "").trim(); searchFilter = raw.toLowerCase(); renderInbox();
      if (!peopleSearchResults) return;
      const q = raw.replace(/^@/, "");
      if (!q) { peopleSearchResults.classList.add("hidden"); peopleSearchResults.innerHTML = ""; return; }
      peopleSearchResults.classList.remove("hidden"); peopleSearchResults.innerHTML = "";
      const row = document.createElement("div"); row.className = "inbox-row";
      row.innerHTML = `<div class="row-avatar">@</div><div class="row-body"><div class="row-title">Add &amp; message @${q}</div><div class="row-sub">Send friend request (2-msg limit until accepted)</div></div>`;
      row.addEventListener("click", () => { const entry = getOrCreateDm(q); enterRoom(entry.code); });
      peopleSearchResults.appendChild(row);
    });

    document.querySelectorAll(".nav-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".nav-tab").forEach((b) => b.classList.remove("active"));
        document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
        btn.classList.add("active"); document.getElementById(`tab-${btn.dataset.tab}`)?.classList.add("active");
      });
    });

    function renderInboxRow(r) {
      const row = document.createElement("div"); row.className = "inbox-row";
      const av = document.createElement("div"); av.className = "row-avatar";
      if (r.avatar) { const img = document.createElement("img"); img.src = r.avatar; av.appendChild(img); }
      else av.textContent = (r.name || "R").charAt(0).toUpperCase();
      row.appendChild(av);
      const body = document.createElement("div"); body.className = "row-body";
      const top = document.createElement("div"); top.className = "row-top";
      const title = document.createElement("span"); title.className = "row-title"; title.textContent = r.name || r.code;
      const time = document.createElement("span"); time.className = "row-time"; time.textContent = r.code;
      top.appendChild(title); top.appendChild(time);
      const sub = document.createElement("div"); sub.className = "row-sub"; sub.textContent = r.lastMsg || "Tap to open";
      body.appendChild(top); body.appendChild(sub); row.appendChild(body);
      row.addEventListener("click", () => enterRoom(r.code));
      return row;
    }
    function renderInbox() {
      const rooms = getRoomsIndex().filter((r) => !searchFilter || (r.name || "").toLowerCase().includes(searchFilter) || (r.code || "").toLowerCase().includes(searchFilter));
      [chatsList, roomsList].forEach((container) => {
        if (!container) return; container.innerHTML = "";
        if (!rooms.length) {
          const empty = document.createElement("div"); empty.className = "system-pill"; empty.style.marginTop = "20px";
          empty.textContent = searchFilter ? "No matching rooms or chats." : "No rooms yet. Tap + to create a Watch Room.";
          container.appendChild(empty); return;
        }
        rooms.forEach((r) => container.appendChild(renderInboxRow(r)));
      });
    }

    // --- INSTA STORIES ---
    function loadStatuses() {
      try {
        const raw = JSON.parse(localStorage.getItem(STATUS_KEY) || "[]");
        const now = Date.now();
        return raw.map((s) => ({
          id: s.id || `st_${Math.random().toString(36).slice(2, 8)}`,
          author: s.author || profile?.name || "You",
          avatar: s.avatar || "", text: s.text || "", photo: s.photo || "",
          bg: s.bg || "linear-gradient(135deg,#1f2c34,#515bd4)",
          stickers: Array.isArray(s.stickers) ? s.stickers : [],
          time: s.time || formatClock(), createdAt: s.createdAt || now,
          expiresAt: s.expiresAt || (now + STORY_TTL_MS),
          viewers: Array.isArray(s.viewers) ? s.viewers : [],
          seenByMe: Boolean(s.seenByMe)
        })).filter((s) => s.expiresAt > now);
      } catch { return []; }
    }
    function saveStatuses(list) { try { localStorage.setItem(STATUS_KEY, JSON.stringify(list.slice(0, 50))); } catch {} }

    function renderDraftStickers() {
      if (!storyStageStickers) return;
      storyStageStickers.innerHTML = "";
      draftStoryStickers.forEach((st, idx) => {
        const node = document.createElement("div"); node.className = "story-sticker-node";
        node.style.left = `${st.x}%`; node.style.top = `${st.y}%`;
        if (st.kind === "image") { const img = document.createElement("img"); img.src = st.src; node.appendChild(img); }
        else { const pill = document.createElement("div"); pill.className = "story-sticker-pill"; pill.textContent = st.label; node.appendChild(pill); }
        const del = document.createElement("button"); del.type = "button"; del.className = "story-sticker-remove"; del.textContent = "✕";
        del.addEventListener("click", (e) => { e.stopPropagation(); draftStoryStickers.splice(idx, 1); renderDraftStickers(); });
        node.appendChild(del);
        node.addEventListener("pointerdown", (e) => {
          if (e.target === del) return;
          e.preventDefault();
          const rect = storyStage.getBoundingClientRect();
          const move = (ev) => {
            const x = Math.max(10, Math.min(90, ((ev.clientX - rect.left) / rect.width) * 100));
            const y = Math.max(12, Math.min(88, ((ev.clientY - rect.top) / rect.height) * 100));
            st.x = x; st.y = y; node.style.left = `${x}%`; node.style.top = `${y}%`;
          };
          const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
          window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
        });
        storyStageStickers.appendChild(node);
      });
    }

    function openStoryCreator() {
      draftStoryBg = "linear-gradient(135deg,#1f2c34,#515bd4)"; draftStoryPhoto = ""; draftStoryStickers = [];
      if (storyCaptionInput) storyCaptionInput.value = "";
      if (storyStageCaption) storyStageCaption.textContent = "";
      storyStageImg?.classList.add("hidden");
      if (storyStage) storyStage.style.background = draftStoryBg;
      if (storyStickerTray) {
        storyStickerTray.innerHTML = "";
        const presets = [
          { kind: "pill", label: `🕒 ${formatClock()}` },
          { kind: "pill", label: "🔥 Live" },
          { kind: "pill", label: "❓ Q&A" },
          { kind: "pill", label: "📊 Poll: Yes / No" }
        ];
        for (const p of presets) {
          const btn = document.createElement("button"); btn.type = "button"; btn.className = "story-sticker-chip"; btn.textContent = p.label;
          btn.addEventListener("click", () => { draftStoryStickers.push({ kind: "pill", label: p.label, x: 50, y: 35 + draftStoryStickers.length * 8 }); renderDraftStickers(); });
          storyStickerTray.appendChild(btn);
        }
        for (const src of loadStickers()) {
          const btn = document.createElement("button"); btn.type = "button"; btn.className = "story-sticker-chip";
          btn.innerHTML = `<img src="${src}" /><span>Sticker</span>`;
          btn.addEventListener("click", () => { draftStoryStickers.push({ kind: "image", src, x: 50, y: 50 }); renderDraftStickers(); });
          storyStickerTray.appendChild(btn);
        }
      }
      renderDraftStickers(); storyCreatorModal?.classList.remove("hidden");
    }

    openStoryCreatorBtn?.addEventListener("click", openStoryCreator);
    storyMineAddBtn?.addEventListener("click", openStoryCreator);
    closeStoryCreator?.addEventListener("click", () => storyCreatorModal?.classList.add("hidden"));
    document.querySelectorAll(".story-bg-dot").forEach((dot) => {
      dot.addEventListener("click", () => {
        document.querySelectorAll(".story-bg-dot").forEach((d) => d.classList.remove("active"));
        dot.classList.add("active"); draftStoryBg = dot.dataset.bg || draftStoryBg;
        if (!draftStoryPhoto && storyStage) storyStage.style.background = draftStoryBg;
      });
    });
    storyPhotoInput?.addEventListener("change", async (e) => {
      const url = await compressImageFile(e.target.files?.[0], 720, 0.78);
      if (!url) return;
      draftStoryPhoto = url; if (storyStageImg) { storyStageImg.src = url; storyStageImg.classList.remove("hidden"); }
    });
    storyCaptionInput?.addEventListener("input", () => { if (storyStageCaption) storyStageCaption.textContent = storyCaptionInput.value || ""; });
    publishStoryBtn?.addEventListener("click", () => {
      const text = (storyCaptionInput?.value || "").trim();
      if (!text && !draftStoryPhoto && draftStoryStickers.length === 0) return;
      const list = loadStatuses(); const me = profile?.name || "You";
      list.unshift({
        id: `st_${Date.now()}`, author: me, avatar: profile?.avatar || "", text, photo: draftStoryPhoto, bg: draftStoryBg,
        stickers: draftStoryStickers.slice(), time: formatClock(), createdAt: Date.now(), expiresAt: Date.now() + STORY_TTL_MS,
        viewers: [], seenByMe: true
      });
      saveStatuses(list); storyCreatorModal?.classList.add("hidden"); renderStatuses();
    });

    function openStoryViewer(items, startIndex = 0) {
      if (!items.length) return;
      viewerQueue = items; viewerIndex = Math.max(0, Math.min(startIndex, items.length - 1));
      viewerPaused = false; if (storyPauseBtn) storyPauseBtn.textContent = "⏸";
      storyViewer?.classList.remove("hidden"); renderStorySlide();
    }
    function renderStorySlide() {
      clearTimeout(viewerTimer);
      const item = viewerQueue[viewerIndex];
      if (!item) return closeStoryViewer();
      const me = profile?.name || "You"; const isMine = item.author === me;
      const all = loadStatuses(); const target = all.find((s) => s.id === item.id);
      if (target) { target.seenByMe = true; if (!isMine && !target.viewers.includes(me)) target.viewers.push(me); saveStatuses(all); }
      storyProgressRow.innerHTML = "";
      viewerQueue.forEach((_, idx) => {
        const seg = document.createElement("div"); seg.className = "story-seg";
        const fill = document.createElement("div"); fill.className = "story-seg-fill";
        fill.style.width = idx < viewerIndex ? "100%" : idx === viewerIndex ? "65%" : "0%";
        seg.appendChild(fill); storyProgressRow.appendChild(seg);
      });
      storyViewerAuthor.textContent = isMine ? "Your story" : item.author;
      storyViewerTime.textContent = item.time;
      storyViewerAvatar.textContent = (item.author || "L").charAt(0).toUpperCase();
      storyViewerStage.style.background = item.bg || "#111b21";
      if (item.photo) { storyViewerImg.src = item.photo; storyViewerImg.classList.remove("hidden"); } else storyViewerImg.classList.add("hidden");
      storyViewerCaption.textContent = item.text || "";
      storyViewerStickers.innerHTML = "";
      for (const st of item.stickers || []) {
        const node = document.createElement("div"); node.className = "story-sticker-node"; node.style.left = `${st.x}%`; node.style.top = `${st.y}%`;
        if (st.kind === "image") node.innerHTML = `<img src="${st.src}" />`; else node.innerHTML = `<div class="story-sticker-pill">${st.label}</div>`;
        storyViewerStickers.appendChild(node);
      }
      storyDeleteBtn?.classList.toggle("hidden", !isMine);
      storyViewerViewsBtn?.classList.toggle("hidden", !isMine);
      storyReplyRow?.classList.toggle("hidden", isMine);
      if (!viewerPaused) {
        viewerTimer = setTimeout(() => { if (viewerIndex + 1 < viewerQueue.length) { viewerIndex += 1; renderStorySlide(); } else closeStoryViewer(); }, 5500);
      }
    }
    function closeStoryViewer() { clearTimeout(viewerTimer); storyViewer?.classList.add("hidden"); storyViewersSheet?.classList.add("hidden"); renderStatuses(); }
    storyViewerClose?.addEventListener("click", closeStoryViewer);
    storyTapLeft?.addEventListener("click", () => { if (viewerIndex > 0) { viewerIndex -= 1; renderStorySlide(); } });
    storyTapRight?.addEventListener("click", () => { if (viewerIndex + 1 < viewerQueue.length) { viewerIndex += 1; renderStorySlide(); } else closeStoryViewer(); });
    storyPauseBtn?.addEventListener("click", () => { viewerPaused = !viewerPaused; storyPauseBtn.textContent = viewerPaused ? "▶" : "⏸"; if (!viewerPaused) renderStorySlide(); else clearTimeout(viewerTimer); });
    storyDeleteBtn?.addEventListener("click", () => {
      const current = viewerQueue[viewerIndex]; if (!current) return;
      saveStatuses(loadStatuses().filter((s) => s.id !== current.id));
      viewerQueue.splice(viewerIndex, 1);
      if (!viewerQueue.length) closeStoryViewer(); else { viewerIndex = Math.min(viewerIndex, viewerQueue.length - 1); renderStorySlide(); }
    });
    function openViewersSheet(storyItem) {
      if (!storyViewersList) return; storyViewersList.innerHTML = "";
      const viewers = storyItem?.viewers || [];
      if (!viewers.length) storyViewersList.innerHTML = `<div class="system-pill">No views yet.</div>`;
      else for (const v of viewers) { const row = document.createElement("div"); row.className = "member-row"; row.textContent = `@${v}`; storyViewersList.appendChild(row); }
      storyViewersSheet?.classList.remove("hidden");
    }
    storyViewerViewsBtn?.addEventListener("click", () => openViewersSheet(viewerQueue[viewerIndex]));
    storyMineViewersBtn?.addEventListener("click", () => { const mine = loadStatuses().filter((s) => s.author === (profile?.name || "You")); openViewersSheet(mine[0]); });
    closeStoryViewers?.addEventListener("click", () => storyViewersSheet?.classList.add("hidden"));
    function sendStoryReply(text) {
      const item = viewerQueue[viewerIndex]; if (!item || !text.trim()) return;
      const entry = getOrCreateDm(item.author); const dmRoom = loadRoom(entry.code);
      dmRoom.messages.push({ id: `sr_${Date.now()}`, kind: "text", sender: profile?.name || "me", text: `Replied to story: ${text.trim()}`, time: formatClock() });
      saveRoom(dmRoom); if (storyReplyInput) storyReplyInput.value = ""; closeStoryViewer(); enterRoom(entry.code);
    }
    document.querySelectorAll(".story-react-btn").forEach((btn) => btn.addEventListener("click", () => sendStoryReply(btn.dataset.emoji || "❤️")));
    storyReplySend?.addEventListener("click", () => sendStoryReply(storyReplyInput?.value || ""));
    storyReplyInput?.addEventListener("keydown", (e) => { if (e.key === "Enter") sendStoryReply(storyReplyInput.value || ""); });

    function renderStatuses() {
      const me = profile?.name || "You"; const all = loadStatuses();
      const mine = all.filter((s) => s.author === me);
      const others = all.filter((s) => s.author !== me && (profile?.showStories !== false));
      if (storiesTray) {
        storiesTray.innerHTML = "";
        const myBtn = document.createElement("button"); myBtn.type = "button"; myBtn.className = "story-item";
        const ring = document.createElement("div"); ring.className = `story-ring${mine.length ? " has-story" : ""}`;
        const av = document.createElement("div"); av.className = "story-avatar";
        if (profile?.avatar) av.innerHTML = `<img src="${profile.avatar}" style="width:100%;height:100%;object-fit:cover;" />`;
        else av.textContent = me.charAt(0).toUpperCase();
        ring.appendChild(av);
        const plus = document.createElement("span"); plus.className = "story-plus-badge"; plus.textContent = "+"; ring.appendChild(plus);
        myBtn.appendChild(ring);
        const lbl = document.createElement("span"); lbl.className = "story-label"; lbl.textContent = "Your story"; myBtn.appendChild(lbl);
        myBtn.addEventListener("click", () => mine.length ? openStoryViewer(mine, 0) : openStoryCreator());
        storiesTray.appendChild(myBtn);

        const grouped = new Map();
        for (const s of others) { if (!grouped.has(s.author)) grouped.set(s.author, []); grouped.get(s.author).push(s); }
        for (const [author, items] of grouped.entries()) {
          const btn = document.createElement("button"); btn.type = "button"; btn.className = "story-item";
          const allSeen = items.every((i) => i.seenByMe);
          const r = document.createElement("div"); r.className = `story-ring has-story${allSeen ? " seen" : ""}`;
          const a = document.createElement("div"); a.className = "story-avatar"; a.textContent = author.charAt(0).toUpperCase(); r.appendChild(a);
          btn.appendChild(r);
          const l = document.createElement("span"); l.className = "story-label"; l.textContent = author; btn.appendChild(l);
          btn.addEventListener("click", () => openStoryViewer(items, 0));
          storiesTray.appendChild(btn);
        }
      }
      if (storyMineCard) {
        if (!mine.length) storyMineCard.classList.add("hidden");
        else {
          storyMineCard.classList.remove("hidden");
          const totalViews = mine.reduce((acc, s) => acc + (s.viewers?.length || 0), 0);
          storyMineTitle.textContent = `Your story (${mine.length})`;
          storyMineSub.textContent = `${totalViews} view${totalViews === 1 ? "" : "s"} • Tap ring to watch`;
        }
      }
      if (!statusList) return; statusList.innerHTML = "";
      const visible = [...mine, ...others];
      if (!visible.length) { statusList.innerHTML = `<div class="system-pill" style="margin-top:12px;">No stories yet. Tap + Story to share one.</div>`; return; }
      for (const s of visible) {
        const card = document.createElement("div"); card.className = "inbox-row"; card.style.borderRadius = "18px";
        const av = document.createElement("div"); av.className = "row-avatar";
        av.style.border = s.seenByMe ? "2px solid var(--text-muted)" : "2px solid var(--accent)";
        av.textContent = (s.author || "L").charAt(0).toUpperCase();
        const body = document.createElement("div"); body.className = "row-body";
        body.innerHTML = `<div class="row-top"><span class="row-title">${s.author === me ? "Your story" : s.author}</span><span class="row-time">${s.time}</span></div><div class="row-sub">${s.text || (s.stickers?.length ? "Live sticker story" : "Photo story")}</div>`;
        card.appendChild(av); card.appendChild(body);
        card.addEventListener("click", () => { const sameAuthor = all.filter((x) => x.author === s.author); openStoryViewer(sameAuthor, Math.max(0, sameAuthor.findIndex((x) => x.id === s.id))); });
        statusList.appendChild(card);
      }
    }

    // Create / Join Room Modals
    const openCreateModal = () => { homeMenuDrawer?.classList.add("hidden"); createRoomModal?.classList.remove("hidden"); };
    newRoomQuickBtn?.addEventListener("click", openCreateModal); menuCreateRoomBtn?.addEventListener("click", openCreateModal); createRoomBtn?.addEventListener("click", openCreateModal);
    closeCreateModal?.addEventListener("click", () => createRoomModal?.classList.add("hidden"));
    roomPicInput?.addEventListener("change", async (e) => {
      const url = await compressImageFile(e.target.files?.[0]); if (!url) return;
      pendingRoomPic = url; roomPicPreview.src = url; roomPicPreview.classList.remove("hidden"); roomPicPlaceholder.classList.add("hidden");
    });
    confirmCreateRoom?.addEventListener("click", () => {
      const code = makeRoomCode(); const state = loadRoom(code);
      state.name = (newRoomName?.value || "").trim() || "Movie Night GC"; state.avatar = pendingRoomPic; state.owner = profile?.name || "me"; state.inviteExpiresAt = Date.now() + TWO_HOURS_MS;
      saveRoom(state); pendingRoomPic = ""; if (newRoomName) newRoomName.value = ""; roomPicPreview?.classList.add("hidden"); roomPicPlaceholder?.classList.remove("hidden");
      createRoomModal?.classList.add("hidden"); enterRoom(code);
    });
    const openJoinModal = () => { homeMenuDrawer?.classList.add("hidden"); joinRoomModal?.classList.remove("hidden"); };
    menuJoinCodeBtn?.addEventListener("click", openJoinModal); joinRoomBtn?.addEventListener("click", openJoinModal);
    closeJoinModal?.addEventListener("click", () => joinRoomModal?.classList.add("hidden"));
    confirmJoinRoom?.addEventListener("click", () => { const code = (joinKeyInput?.value || "").trim().toUpperCase(); if (!code) return; joinRoomModal?.classList.add("hidden"); enterRoom(code, true); });

    function openShareModal() {
      if (!activeRoomState) return; activeRoomState.inviteExpiresAt = Date.now() + TWO_HOURS_MS; saveRoom(activeRoomState);
      const minsLeft = Math.max(1, Math.round((activeRoomState.inviteExpiresAt - Date.now()) / 60000));
      shareExpiryNote.textContent = `Key ${activeRoomState.code} expires in ${minsLeft} min (2 hours).`; shareContactsList.innerHTML = "";
      const targets = getRoomsIndex().filter((r) => r.code !== activeRoomState.code);
      if (!targets.length) { shareContactsList.innerHTML = `<div class="system-pill">Copied key ${activeRoomState.code} — create/join another chat to send invite cards in-app.</div>`; navigator.clipboard?.writeText(activeRoomState.code).catch(() => {}); }
      else {
        for (const t of targets) {
          const row = document.createElement("div"); row.className = "member-row"; row.innerHTML = `<span>${t.name}</span>`;
          const sendInviteBtn = document.createElement("button"); sendInviteBtn.type = "button"; sendInviteBtn.className = "mini-pill-btn"; sendInviteBtn.textContent = "Send";
          sendInviteBtn.addEventListener("click", () => {
            const targetState = loadRoom(t.code);
            targetState.messages.push({ id: `inv_${Date.now()}`, kind: "invite", sender: profile?.name || "You", roomCode: activeRoomState.code, roomName: activeRoomState.name, roomAvatar: activeRoomState.avatar || "", expiresAt: activeRoomState.inviteExpiresAt, time: formatClock() });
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

    function isOwner() { return activeRoomState && activeRoomState.owner === (profile?.name || ""); }
    function isAdmin(name) { return activeRoomState && (activeRoomState.admins || []).includes(name); }
    function canAcceptRequests() {
      if (isOwner()) return true; const me = profile?.name || "";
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
          const row = document.createElement("div"); row.className = "member-row"; row.innerHTML = `<span>${req.name}</span>`;
          const btns = document.createElement("div"); btns.style.display = "flex"; btns.style.gap = "4px";
          const acc = document.createElement("button"); acc.className = "mini-pill-btn"; acc.textContent = "Accept";
          acc.addEventListener("click", () => { activeRoomState.pendingRequests = activeRoomState.pendingRequests.filter((r) => r.name !== req.name); saveRoom(activeRoomState); broadcast({ type: "JOIN_APPROVED", target: req.name }); appendSystemPill(`${req.name} was accepted into the room.`); renderRoomMenu(); });
          const dec = document.createElement("button"); dec.className = "mini-pill-btn danger"; dec.textContent = "Decline";
          dec.addEventListener("click", () => { activeRoomState.pendingRequests = activeRoomState.pendingRequests.filter((r) => r.name !== req.name); saveRoom(activeRoomState); renderRoomMenu(); });
          btns.appendChild(acc); btns.appendChild(dec); row.appendChild(btns); requestsList.appendChild(row);
        }
      }
      if (adminMembersList) {
        adminMembersList.innerHTML = "";
        const unique = [...new Set([activeRoomState.owner, ...Array.from(roster.values()).map((m) => m.name)].filter(Boolean))];
        for (const name of unique) {
          const row = document.createElement("div"); row.className = "member-row";
          const isThisOwner = name === activeRoomState.owner; const isThisAdmin = isAdmin(name);
          row.innerHTML = `<span>${name} • <b>${isThisOwner ? "Owner" : isThisAdmin ? "Admin" : "Member"}</b></span>`;
          if (isOwner() && !isThisOwner) {
            const controls = document.createElement("div"); controls.style.display = "flex"; controls.style.gap = "4px"; controls.style.flexWrap = "wrap";
            if (!isThisAdmin) {
              const makeBtn = document.createElement("button"); makeBtn.className = "mini-pill-btn"; makeBtn.textContent = "Make Admin";
              makeBtn.addEventListener("click", () => { activeRoomState.admins.push(name); activeRoomState.adminAcceptPerms[name] = true; saveRoom(activeRoomState); renderRoomMenu(); });
              controls.appendChild(makeBtn);
            } else {
              const permBtn = document.createElement("button"); const allowed = activeRoomState.adminAcceptPerms?.[name] !== false;
              permBtn.className = "mini-pill-btn"; permBtn.textContent = allowed ? "Accept: ON" : "Accept: OFF";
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
    roomAvatarChangeInput?.addEventListener("change", async (e) => { const url = await compressImageFile(e.target.files?.[0]); if (!url || !activeRoomState) return; activeRoomState.avatar = url; saveRoom(activeRoomState); renderRoomAvatar(); });
    function renderRoomAvatar() {
      if (activeRoomState?.avatar) { gcAvatarImg.src = activeRoomState.avatar; gcAvatarImg.classList.remove("hidden"); gcAvatar.classList.add("hidden"); }
      else { gcAvatarImg.classList.add("hidden"); gcAvatar.textContent = (activeRoomState?.name || "L").charAt(0).toUpperCase(); gcAvatar.classList.remove("hidden"); }
    }

    function renderRoster() {
      if (memberCountEl) memberCountEl.textContent = String(1 + roster.size);
      if (!membersList) return; membersList.innerHTML = "";
      const entries = [{ name: `${profile?.name || "You"} (You)`, isHost: isRoomHost, ready: loopySync.isReady, syncedSec: isRoomHost ? loopySync.getHostElapsedSeconds() : selfSyncedSec }, ...Array.from(roster.values())];
      for (const m of entries) {
        const row = document.createElement("div"); row.className = "member-row"; row.innerHTML = `<span>${m.name}${m.isHost ? " • Host" : ""}</span>`;
        const tag = document.createElement("span");
        if (typeof m.syncedSec === "number") { tag.className = "sync-tag synced"; tag.textContent = `Synced ${loopySync.formatTime(m.syncedSec)}`; }
        else if (m.ready) { tag.className = "sync-tag ready"; tag.textContent = "Ready"; }
        else { tag.className = "sync-tag waiting"; tag.textContent = "Waiting"; }
        row.appendChild(tag); membersList.appendChild(row);
      }
    }
    function renderPinnedBar() {
      const pin = activeRoomState?.pinned; if (!pin) { pinnedBar?.classList.add("hidden"); pinnedPreview.innerHTML = ""; return; }
      pinnedBar?.classList.remove("hidden"); pinnedPreview.innerHTML = "";
      if (pin.kind === "sticker" && pin.src) { const img = document.createElement("img"); img.className = "pinned-thumb"; img.src = pin.src; pinnedPreview.appendChild(img); }
      const txt = document.createElement("span"); txt.textContent = pin.kind === "sticker" ? `${pin.sender}: Sticker` : `${pin.sender}: ${pin.text || ""}`; pinnedPreview.appendChild(txt);
    }
    function setPinned(item, send = true) {
      if (!activeRoomState) return;
      activeRoomState.pinned = item ? { id: item.id, kind: item.kind, sender: item.sender, text: item.text || "", src: item.src || "" } : null;
      saveRoom(activeRoomState); renderPinnedBar(); if (send) broadcast({ type: "PIN_MSG", pinned: activeRoomState.pinned });
    }
    unpinBtn?.addEventListener("click", () => setPinned(null, true));
    function deleteMsg(id, send = true) {
      if (!activeRoomState || !id) return;
      activeRoomState.messages = (activeRoomState.messages || []).filter((m) => m.id !== id);
      if (activeRoomState.pinned?.id === id) { activeRoomState.pinned = null; renderPinnedBar(); }
      saveRoom(activeRoomState); chatFeed?.querySelector(`[data-msg-id="${id}"]`)?.remove(); if (send) broadcast({ type: "DELETE_MSG", msgId: id });
    }

    function getStickerKey() { return `loopy_stickers_${(profile?.name || "guest").toLowerCase()}`; }
    function loadStickers() { try { return JSON.parse(localStorage.getItem(getStickerKey()) || "[]"); } catch { return []; } }
    function saveStickers(list) { try { localStorage.setItem(getStickerKey(), JSON.stringify(list.slice(0, 30))); } catch {} }
    function addSticker(src) { const list = loadStickers(); if (!list.includes(src)) { list.unshift(src); saveStickers(list); } renderStickerGrid(); }
    function drawStickerPreview() {
      if (!stickerCanvas) return; const ctx = stickerCanvas.getContext("2d"); const size = stickerCanvas.width; ctx.clearRect(0, 0, size, size);
      if (pendingStickerImg) { const s = Math.min(pendingStickerImg.width, pendingStickerImg.height); ctx.drawImage(pendingStickerImg, (pendingStickerImg.width - s) / 2, (pendingStickerImg.height - s) / 2, s, s, 0, 0, size, size); }
      else { ctx.fillStyle = "#0e1a22"; ctx.fillRect(0, 0, size, size); }
      const cap = (stickerCaptionInput?.value || "").trim().toUpperCase();
      if (cap) { ctx.font = "900 28px sans-serif"; ctx.textAlign = "center"; ctx.lineWidth = 5; ctx.strokeStyle = "#000"; ctx.fillStyle = "#fff"; ctx.strokeText(cap, size / 2, size - 20, size - 16); ctx.fillText(cap, size / 2, size - 20, size - 16); }
    }
    function renderStickerGrid() {
      if (!stickerGrid) return; const list = loadStickers(); stickerGrid.innerHTML = "";
      if (!list.length) { stickerGrid.innerHTML = `<div class="system-pill" style="grid-column:1/-1;">No stickers yet. Tap + Create!</div>`; return; }
      for (const src of list) {
        const tile = document.createElement("div"); tile.className = "sticker-tile";
        const img = document.createElement("img"); img.src = src; img.addEventListener("click", () => { sendSticker(src); stickerDrawer?.classList.add("hidden"); });
        const del = document.createElement("button"); del.className = "sticker-del"; del.textContent = "✕";
        del.addEventListener("click", (e) => { e.stopPropagation(); saveStickers(loadStickers().filter((x) => x !== src)); renderStickerGrid(); });
        tile.appendChild(img); tile.appendChild(del); stickerGrid.appendChild(tile);
      }
    }
    stickerToggleBtn?.addEventListener("click", () => { stickerDrawer?.classList.toggle("hidden"); renderStickerGrid(); drawStickerPreview(); });
    closeStickerBtn?.addEventListener("click", () => stickerDrawer?.classList.add("hidden"));
    stickerStudioToggle?.addEventListener("click", () => { stickerCreator?.classList.toggle("hidden"); drawStickerPreview(); });
    cancelCreatorBtn?.addEventListener("click", () => { pendingStickerImg = null; stickerCaptionInput.value = ""; stickerCreator?.classList.add("hidden"); });
    stickerFileInput?.addEventListener("change", (e) => { const f = e.target.files?.[0]; if (!f) return; const r = new FileReader(); r.onload = () => { const img = new Image(); img.onload = () => { pendingStickerImg = img; drawStickerPreview(); }; img.src = String(r.result || ""); }; r.readAsDataURL(f); });
    stickerCaptionInput?.addEventListener("input", drawStickerPreview);
    saveCreatedStickerBtn?.addEventListener("click", () => { if (!pendingStickerImg) return; addSticker(stickerCanvas.toDataURL("image/webp", 0.72)); pendingStickerImg = null; stickerCaptionInput.value = ""; stickerCreator?.classList.add("hidden"); });

    function appendSystemPill(text) { if (!chatFeed) return; const el = document.createElement("div"); el.className = "system-pill"; el.textContent = text; chatFeed.appendChild(el); chatFeed.scrollTop = chatFeed.scrollHeight; }
    function appendMsgBubble(item, isMe) {
      if (!chatFeed) return;
      const bubble = document.createElement("div"); bubble.className = `msg-bubble ${item.kind === "sticker" ? "sticker-bubble " : ""}${isMe ? "me" : "other"}`;
      if (item.id) bubble.dataset.msgId = item.id;
      if (!isMe) { const sr = document.createElement("div"); sr.className = "msg-sender-row"; sr.innerHTML = `<span class="msg-sender">${item.sender}</span>${item.isHost ? '<span class="role-badge">Host</span>' : ""}`; bubble.appendChild(sr); }
      if (item.kind === "invite") {
        const expired = item.expiresAt && Date.now() > item.expiresAt;
        const card = document.createElement("div"); card.className = "invite-card";
        card.innerHTML = `<div class="invite-card-top"><div class="invite-gc-pic">${item.roomAvatar ? `<img src="${item.roomAvatar}" />` : (item.roomName || "R").charAt(0).toUpperCase()}</div><div><div style="font-weight:800;">${item.roomName}</div><div style="font-size:11px;color:var(--text-muted);">${expired ? "Invite expired (2h)" : `Key: ${item.roomCode}`}</div></div></div>`;
        const joinBtn = document.createElement("button"); joinBtn.className = `invite-join-btn${expired ? " expired" : ""}`; joinBtn.textContent = expired ? "Expired" : "Join Now";
        if (!expired) joinBtn.addEventListener("click", () => enterRoom(item.roomCode, true));
        card.appendChild(joinBtn); bubble.appendChild(card);
      } else if (item.kind === "sticker") {
        const wrap = document.createElement("div"); wrap.className = "sticker-msg-wrap";
        const img = document.createElement("img"); img.className = "sticker-img"; img.src = item.src; wrap.appendChild(img);
        if (!isMe) {
          const saveBtn = document.createElement("button"); saveBtn.className = "sticker-save-pill"; const saved = loadStickers().includes(item.src);
          saveBtn.textContent = saved ? "Saved ✓" : "+ Save"; if (saved) saveBtn.classList.add("saved");
          saveBtn.addEventListener("click", () => { addSticker(item.src); saveBtn.textContent = "Saved ✓"; saveBtn.classList.add("saved"); });
          wrap.appendChild(saveBtn);
        }
        bubble.appendChild(wrap);
      } else {
        const body = document.createElement("span"); body.textContent = item.text || ""; bubble.appendChild(body);
        const tm = document.createElement("span"); tm.className = "msg-time"; tm.textContent = item.time || formatClock(); bubble.appendChild(tm);
      }
      const acts = document.createElement("div"); acts.className = "msg-actions";
      const pinBtn = document.createElement("button"); pinBtn.className = "msg-act-btn"; pinBtn.textContent = "📌 Pin"; pinBtn.addEventListener("click", () => setPinned(item, true));
      const delBtn = document.createElement("button"); delBtn.className = "msg-act-btn"; delBtn.textContent = "Delete"; delBtn.addEventListener("click", () => deleteMsg(item.id, true));
      acts.appendChild(pinBtn); acts.appendChild(delBtn); bubble.appendChild(acts);
      chatFeed.appendChild(bubble); chatFeed.scrollTop = chatFeed.scrollHeight;
    }
    function recordMsg(item) { if (activeRoomState && !activeRoomState.messages.some((m) => m.id === item.id)) { activeRoomState.messages.push(item); saveRoom(activeRoomState); } }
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
            isRoomHost = false; loopySync.isHost = false; try { peer.destroy(); } catch {} peer = new Peer();
            peer.on("open", () => { const guestConn = peer.connect(cleanId, { reliable: true }); attachConn(guestConn, isJoinRequest); gcStatus.textContent = `@${profile?.name} • ${code} (Guest)`; });
          }
        });
      } catch {}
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
        if (loadBlocked().includes(sender)) return;
        if (data.type === "JOIN_REQUEST") {
          if (canAcceptRequests() && activeRoomState && !activeRoomState.pendingRequests.some((r) => r.name === sender)) {
            activeRoomState.pendingRequests.push({ name: sender, at: Date.now() }); saveRoom(activeRoomState);
            appendSystemPill(`${sender} requested to join (open ⋮ menu to Accept/Decline).`); renderRoomMenu();
          }
          return;
        }
        if (data.type === "HELLO") { conn._peerUser = sender; roster.set(connKey, { name: sender, isHost: Boolean(data.isHost), ready: Boolean(data.ready), syncedSec: null }); renderRoster(); return; }
        if (data.type === "CHAT" || data.type === "STICKER") {
          if (activeRoomState?.isDm && !isDmBeforeAcceptOn()) { const entry = loadFriends().find((f) => f.code === activeRoomState.code); if (!entry || entry.status !== "accepted") return; }
          recordMsg(data); appendMsgBubble(data, false); return;
        }
        if (data.type === "DELETE_MSG") { deleteMsg(data.msgId, false); return; }
        if (data.type === "PIN_MSG") { if (activeRoomState) { activeRoomState.pinned = data.pinned; saveRoom(activeRoomState); renderPinnedBar(); } return; }
        if (data.type === "TYPING") { if (data.active) typingUsers.add(sender); else typingUsers.delete(sender); typingIndicator.textContent = typingUsers.size ? `${Array.from(typingUsers).join(", ")} typing...` : ""; typingIndicator.classList.toggle("hidden", typingUsers.size === 0); return; }
        if (data.type === "READY_STATE") { const entry = roster.get(connKey) || { name: sender, isHost: false, ready: false, syncedSec: null }; entry.ready = Boolean(data.ready); roster.set(connKey, entry); renderRoster(); return; }
        loopySync.handlePeerMessage(data, sender);
      });
      conn.on("close", () => { roster.delete(connKey); connections = connections.filter((c) => c !== conn); renderRoster(); });
    }

    function updateDmLimitUI() {
      if (!activeRoomState || !activeRoomState.isDm || !dmLimitBanner) { dmLimitBanner?.classList.add("hidden"); if (msgInput) msgInput.disabled = false; if (sendBtn) sendBtn.disabled = false; return; }
      const entry = loadFriends().find((f) => f.code === activeRoomState.code);
      if (!entry || entry.status === "accepted") { dmLimitBanner.classList.add("hidden"); if (msgInput) msgInput.disabled = false; if (sendBtn) sendBtn.disabled = false; return; }
      const allowPreDm = isDmBeforeAcceptOn(); const maxMsgs = allowPreDm ? 2 : 0; const used = entry.sentBeforeAccept || 0; const locked = used >= maxMsgs;
      dmLimitBanner.classList.remove("hidden"); dmLimitBanner.classList.toggle("locked", locked); dmAcceptBtn?.classList.remove("hidden");
      dmLimitText.textContent = !allowPreDm ? `Direct messaging before accept is OFF — accept @${entry.name} first.` : locked ? `2/2 messages sent. Waiting for @${entry.name} to accept.` : `Request pending — ${used}/2 messages sent before accept.`;
      if (msgInput) msgInput.disabled = locked; if (sendBtn) sendBtn.disabled = locked;
    }
    dmAcceptBtn?.addEventListener("click", () => {
      if (!activeRoomState?.isDm) return;
      const friends = loadFriends(); const entry = friends.find((f) => f.code === activeRoomState.code);
      if (entry) { entry.status = "accepted"; saveFriends(friends); updateDmLimitUI(); appendSystemPill(`Friend request accepted with @${entry.name}. Unlimited chat unlocked!`); }
    });

    function enterRoom(code, isJoinRequest = false) {
      currentRoom = String(code).toUpperCase(); activeRoomState = loadRoom(currentRoom); saveRoom(activeRoomState);
      gcTitle.textContent = activeRoomState.name; gcStatus.textContent = `@${profile?.name} • ${currentRoom}`;
      renderRoomAvatar(); renderPinnedBar(); updateDmLimitUI();
      chatFeed.innerHTML = `<div class="system-pill">Welcome to Loopy! Tap <b>🎬 Watch</b> above to open the movie player.</div>`;
      for (const m of activeRoomState.messages || []) appendMsgBubble(m, m.sender === profile?.name);
      if (activeRoomState.mediaUrl) { urlInput.value = activeRoomState.mediaUrl; loopySync.loadLink(activeRoomState.mediaUrl, { isHostRole: false, broadcast: false }); }
      homeScreen?.classList.remove("active"); appScreen?.classList.add("active");
      renderRoster(); renderStickerGrid(); connectPeerRoom(currentRoom, isJoinRequest);
    }
    function exitToHome() {
      if (activeRoomState) saveRoom(activeRoomState);
      try { peer?.destroy(); } catch {} peer = null; connections = []; roster.clear(); loopySync.stopReadyHold();
      watchDock?.classList.add("hidden"); roomMenuDrawer?.classList.add("hidden"); membersDrawer?.classList.add("hidden"); stickerDrawer?.classList.add("hidden"); openHome();
    }
    backToHomeBtn?.addEventListener("click", exitToHome); leaveGcBtn?.addEventListener("click", exitToHome);
    membersBtn?.addEventListener("click", () => { membersDrawer?.classList.toggle("hidden"); renderRoster(); });
    closeMembersBtn?.addEventListener("click", () => membersDrawer?.classList.add("hidden"));
    toggleWatchBtn?.addEventListener("click", () => { const hidden = watchDock.classList.toggle("hidden"); toggleWatchBtn.classList.toggle("active", !hidden); syncNowBtn?.classList.toggle("hidden", hidden); });
    loadUrlBtn?.addEventListener("click", () => loopySync.loadLink(urlInput.value, { isHostRole: isRoomHost, broadcast: true }));
    filePicker?.addEventListener("change", (e) => { const file = e.target.files?.[0]; if (!file) return; loopySync.loadLink(URL.createObjectURL(file), { isHostRole: isRoomHost, broadcast: isRoomHost, fileName: file.name }); });
    readyBtn?.addEventListener("click", () => { const next = readyBtn.getAttribute("data-ready") !== "true"; readyBtn.setAttribute("data-ready", String(next)); readyBtn.classList.toggle("is-ready", next); readyBtn.textContent = next ? "✅ Ready" : "⏳ Not Ready"; loopySync.setReady(next); renderRoster(); });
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

    function canSendDmNow() {
      if (!activeRoomState?.isDm) return true;
      const friends = loadFriends(); const entry = friends.find((f) => f.code === activeRoomState.code);
      if (!entry || entry.status === "accepted") return true;
      const maxMsgs = isDmBeforeAcceptOn() ? 2 : 0; const used = entry.sentBeforeAccept || 0;
      if (used >= maxMsgs) { updateDmLimitUI(); return false; }
      entry.sentBeforeAccept = used + 1; saveFriends(friends); updateDmLimitUI(); return true;
    }
    function sendSticker(src) { if (!canSendDmNow()) return; const item = { id: `m_${Date.now()}`, kind: "sticker", sender: profile?.name || "me", src, isHost: isRoomHost, time: formatClock() }; recordMsg(item); appendMsgBubble(item, true); broadcast({ type: "STICKER", ...item }); }
    function sendChat() { const text = (msgInput?.value || "").trim(); if (!text || !canSendDmNow()) return; msgInput.value = ""; const item = { id: `m_${Date.now()}`, kind: "text", sender: profile?.name || "me", text, isHost: isRoomHost, time: formatClock() }; recordMsg(item); appendMsgBubble(item, true); broadcast({ type: "CHAT", ...item }); }
    sendBtn?.addEventListener("click", sendChat);
    msgInput?.addEventListener("keydown", (e) => { if (e.key === "Enter") sendChat(); });
  });
})();

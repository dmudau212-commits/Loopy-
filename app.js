(() => {
  const TWO_HOURS_MS = 2 * 60 * 60 * 1000;
  const PROFILE_KEY = "loopy_profile_v2";
  const ROOMS_INDEX_KEY = "loopy_rooms_index_v2";
  const STATUS_KEY = "loopy_status_v2";

  // --- 1. ON-SCREEN CRASH & LAG MONITOR ---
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

  // --- IMAGE COMPRESSOR (FOR AVATARS, GC PICS & STATUS) ---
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

  // --- 2. SYNC + READY-GATE ENGINE ---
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
      this.placeholderEl?.classList.add("hidden");

      if (this.isDirectVideoFile(url)) {
        if (this.iframeEl) { this.iframeEl.classList.add("hidden"); this.iframeEl.src = "about:blank"; }
        if (this.videoEl) {
          this.videoEl.classList.remove("hidden");
          this.videoEl.src = url;
          this.videoEl.load();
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
        this.videoEl.currentTime = 0;
        this.videoEl.pause();
        this.holdTimer = setInterval(() => {
          if (!this.hostStarted && !this.videoEl.paused) {
            this.videoEl.pause();
            this.videoEl.currentTime = 0;
          }
        }, 250);
      }
    },

    stopReadyHold() {
      if (this.holdTimer) { clearInterval(this.holdTimer); this.holdTimer = null; }
    },

    onHostPlay({ broadcast = true, startEpoch = Date.now(), offsetSec = this.pausedOffsetSec } = {}) {
      this.hostStarted = true;
      this.hostStartEpoch = startEpoch;
      this.pausedOffsetSec = offsetSec;
      this.stopReadyHold();
      if (this.videoEl && !this.videoEl.classList.contains("hidden") && this.videoEl.src) {
        if (!this.isHost && Math.abs((this.videoEl.currentTime || 0) - offsetSec) > 1.5) this.videoEl.currentTime = offsetSec;
        this.videoEl.play().catch(() => {});
      }
      if (broadcast && this.isHost && this.sendPeerMessage) {
        this.sendPeerMessage({ type: "HOST_PLAY", hostStartEpoch: this.hostStartEpoch, pausedOffsetSec: this.pausedOffsetSec });
      }
    },

    onHostPause({ broadcast = true, elapsedSec = null } = {}) {
      const current = typeof elapsedSec === "number" ? elapsedSec : this.getHostElapsedSeconds();
      this.hostStarted = false;
      this.hostStartEpoch = null;
      this.pausedOffsetSec = current;
      if (this.videoEl && !this.videoEl.classList.contains("hidden")) this.videoEl.pause();
      if (broadcast && this.isHost && this.sendPeerMessage) {
        this.sendPeerMessage({ type: "HOST_PAUSE", pausedOffsetSec: this.pausedOffsetSec });
      }
    },

    getHostElapsedSeconds() {
      if (this.isHost && this.videoEl && !this.videoEl.classList.contains("hidden") && !Number.isNaN(this.videoEl.currentTime)) {
        return Math.floor(this.videoEl.currentTime);
      }
      const running = this.hostStarted && this.hostStartEpoch ? Math.max(0, Math.floor((Date.now() - this.hostStartEpoch) / 1000)) : 0;
      return this.pausedOffsetSec + running;
    },

    onSyncButtonClick() {
      if (this.isHost) {
        const sec = this.getHostElapsedSeconds();
        if (this.sendPeerMessage) {
          this.sendPeerMessage({ type: "SYNC_STATE", hostStarted: this.hostStarted, hostStartEpoch: this.hostStartEpoch, pausedOffsetSec: this.pausedOffsetSec, targetSec: sec });
        }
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
        const seekNow = () => {
          this.videoEl.currentTime = sec;
          if (shouldPlay) this.videoEl.play().catch(() => {});
          else this.videoEl.pause();
        };
        if (this.videoEl.readyState >= 1) seekNow();
        else this.videoEl.addEventListener("loadedmetadata", seekNow, { once: true });
      }
      this.onSyncEvent({ selfSyncedAt: sec });
      if (this.sendPeerMessage) this.sendPeerMessage({ type: "SYNC_ACK", syncedSec: sec });
      this.logChat(`Synced to Host (${this.formatTime(sec)}).`);
    },

    handlePeerMessage(msg, senderName = "") {
      if (!msg || !msg.type) return;
      if (msg.type === "HOST_LOCAL_FILE" && !this.isHost) {
        this.localFileName = msg.fileName || "video";
        this.logChat(`Host loaded "${msg.fileName}". Pick the same file from Phone File & tap Sync.`);
      } else if (msg.type === "LOAD_LINK" && !this.isHost) {
        this.loadLink(msg.url, { isHostRole: false, broadcast: false });
      } else if (msg.type === "HOST_PLAY" && !this.isHost) {
        this.onHostPlay({ broadcast: false, startEpoch: msg.hostStartEpoch || Date.now(), offsetSec: msg.pausedOffsetSec || 0 });
      } else if (msg.type === "HOST_PAUSE" && !this.isHost) {
        this.onHostPause({ broadcast: false, elapsedSec: msg.pausedOffsetSec || 0 });
      } else if (msg.type === "SYNC_REQUEST" && this.isHost && this.sendPeerMessage) {
        this.sendPeerMessage({ type: "SYNC_STATE", hostStarted: this.hostStarted, hostStartEpoch: this.hostStartEpoch, pausedOffsetSec: this.pausedOffsetSec, targetSec: this.getHostElapsedSeconds() });
      } else if (msg.type === "SYNC_STATE" && !this.isHost) {
        this.hostStarted = Boolean(msg.hostStarted);
        this.hostStartEpoch = msg.hostStartEpoch || null;
        this.pausedOffsetSec = msg.pausedOffsetSec || 0;
        this.applyTimestampSync(msg.targetSec ?? 0, this.hostStarted);
      } else if (msg.type === "SYNC_ACK") {
        this.onSyncEvent({ peerName: msg.sender || senderName, syncedSec: msg.syncedSec ?? 0 });
      }
    },

    isDirectVideoFile(url) { return /^blob:/i.test(url) || /\.(mp4|webm|ogg|mov)(\?.*)?$/i.test(url); },
    normalizeEmbedUrl(url) {
      try {
        const u = new URL(url);
        if (u.hostname.includes("youtu.be")) return `https://www.youtube.com/embed/${u.pathname.replace("/", "")}?enablejsapi=1`;
        if (u.hostname.includes("youtube.com") && u.pathname === "/watch") {
          const id = u.searchParams.get("v");
          if (id) return `https://www.youtube.com/embed/${id}?enablejsapi=1`;
        }
        return url;
      } catch { return url; }
    },
    formatTime(totalSec) { return `${Math.floor(totalSec / 60)}:${String(totalSec % 60).padStart(2, "0")}`; }
  };

  // --- 3. APP CONTROLLER ---
  document.addEventListener("DOMContentLoaded", () => {
    const setupScreen = document.getElementById("setup-screen");
    const homeScreen = document.getElementById("home-screen");
    const appScreen = document.getElementById("app-screen");

    // Setup refs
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

    // Home refs
    const homeUserAvatar = document.getElementById("home-user-avatar");
    const homeUserInitial = document.getElementById("home-user-initial");
    const homeMenuBtn = document.getElementById("home-menu-btn");
    const homeMenuDrawer = document.getElementById("home-menu-drawer");
    const homeAvatarInput = document.getElementById("home-avatar-input");
    const newRoomQuickBtn = document.getElementById("new-room-quick-btn");
    const menuCreateRoomBtn = document.getElementById("menu-create-room-btn");
    const menuJoinCodeBtn = document.getElementById("menu-join-code-btn");
    const menuResetProfileBtn = document.getElementById("menu-reset-profile-btn");
    const oculonBar = document.getElementById("oculon-bar");
    const oculonToast = document.getElementById("oculon-toast");
    const realSearchInput = document.getElementById("real-search-input");
    const chatsList = document.getElementById("chats-list");
    const roomsList = document.getElementById("rooms-list");
    const statusList = document.getElementById("status-list");
    const statusPhotoInput = document.getElementById("status-photo-input");
    const statusTextInput = document.getElementById("status-text-input");
    const postStatusBtn = document.getElementById("post-status-btn");
    const createRoomBtn = document.getElementById("create-room-btn");
    const joinRoomBtn = document.getElementById("join-room-btn");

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

    // --- STATE ---
    let profile = loadProfile();
    let pendingAvatar = "";
    let pendingRoomPic = "";
    let pendingStatusPhoto = "";
    let activeRoomState = null;
    let currentRoom = "";
    let isRoomHost = false;
    let peer = null;
    let connections = [];
    let selfSyncedSec = null;
    let pendingStickerImg = null;
    let searchFilter = "";

    const roster = new Map();
    const typingUsers = new Set();
    let isTypingLocal = false;
    let typingStopTimer = null;

    function loadProfile() {
      try { return JSON.parse(localStorage.getItem(PROFILE_KEY) || "null"); } catch { return null; }
    }
    function saveProfile(p) {
      profile = p;
      try { localStorage.setItem(PROFILE_KEY, JSON.stringify(p)); } catch {}
    }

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

    // --- STORAGE HELPERS ---
    function roomKey(code) { return `loopy_room_${String(code).toUpperCase()}`; }
    function getRoomsIndex() {
      try { return JSON.parse(localStorage.getItem(ROOMS_INDEX_KEY) || "[]"); } catch { return []; }
    }
    function loadRoom(code) {
      try {
        const raw = localStorage.getItem(roomKey(code));
        if (raw) return JSON.parse(raw);
      } catch {}
      return {
        code: String(code).toUpperCase(),
        name: "Movie Night GC",
        avatar: "",
        owner: profile?.name || "me",
        inviteExpiresAt: Date.now() + TWO_HOURS_MS,
        admins: [],
        adminAcceptAllowed: true,
        adminAcceptPerms: {},
        pendingRequests: [],
        mediaUrl: "",
        localFileName: "",
        pinned: null,
        messages: [],
        updatedAt: Date.now()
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
          code: state.code,
          name: state.name,
          avatar: state.avatar || "",
          lastMsg: state.messages.length ? (state.messages[state.messages.length - 1].text || "Sticker / Invite") : "Room created",
          updatedAt: state.updatedAt
        });
        localStorage.setItem(ROOMS_INDEX_KEY, JSON.stringify(idx.slice(0, 25)));
      } catch {}
    }

    // --- SETUP FLOW ---
    if (generatedKeyInput) generatedKeyInput.value = genKey();
    regenKeyBtn?.addEventListener("click", () => {
      if (generatedKeyInput) generatedKeyInput.value = genKey();
      acceptKeyBtn?.setAttribute("data-accepted", "false");
      acceptKeyBtn?.classList.remove("accepted");
      if (keyStatusHint) keyStatusHint.textContent = "New key ready — tap ✓ to accept or enter a password.";
      if (pwReqLabel) pwReqLabel.textContent = "(required unless ✓ key accepted)";
    });

    acceptKeyBtn?.addEventListener("click", () => {
      const next = acceptKeyBtn.getAttribute("data-accepted") !== "true";
      acceptKeyBtn.setAttribute("data-accepted", String(next));
      acceptKeyBtn.classList.toggle("accepted", next);
      if (keyStatusHint) keyStatusHint.textContent = next ? "✓ Key accepted — password is optional." : "Key not accepted — password required.";
      if (pwReqLabel) pwReqLabel.textContent = next ? "(optional)" : "(required unless ✓ key accepted)";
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
      if (!name) return showScreenAlert("ERROR", "Enter your name first.");
      if (!accepted && !pw) return showScreenAlert("ERROR", "Tap ✓ to accept the generated key OR enter a password.");

      saveProfile({
        name,
        key: accepted ? generatedKeyInput.value : "",
        hasPassword: Boolean(pw),
        avatar: pendingAvatar
      });
      openHome();
    });

    function renderHomeAvatar() {
      if (!profile) return;
      if (profile.avatar) {
        homeUserAvatar.src = profile.avatar;
        homeUserAvatar.classList.remove("hidden");
        homeUserInitial.classList.add("hidden");
      } else {
        homeUserAvatar.classList.add("hidden");
        homeUserInitial.textContent = (profile.name || "L").charAt(0).toUpperCase();
        homeUserInitial.classList.remove("hidden");
      }
    }

    function openHome() {
      setupScreen?.classList.remove("active");
      appScreen?.classList.remove("active");
      homeScreen?.classList.add("active");
      renderHomeAvatar();
      renderInbox();
      renderStatuses();
    }

    // Auto-skip setup if profile exists
    if (profile && profile.name) openHome();

    // Home Menu & Avatar Change
    homeMenuBtn?.addEventListener("click", () => homeMenuDrawer?.classList.toggle("hidden"));
    homeAvatarInput?.addEventListener("change", async (e) => {
      const url = await compressImageFile(e.target.files?.[0]);
      if (!url || !profile) return;
      profile.avatar = url;
      saveProfile(profile);
      renderHomeAvatar();
      homeMenuDrawer?.classList.add("hidden");
    });
    menuResetProfileBtn?.addEventListener("click", () => {
      localStorage.removeItem(PROFILE_KEY);
      profile = null;
      homeMenuDrawer?.classList.add("hidden");
      homeScreen?.classList.remove("active");
      setupScreen?.classList.add("active");
    });

    // Two-step Search: Ask Oculon -> Search for rooms/chats
    oculonBar?.addEventListener("click", () => {
      oculonToast?.classList.remove("hidden");
      realSearchInput?.classList.remove("hidden");
      realSearchInput?.focus();
    });
    realSearchInput?.addEventListener("input", () => {
      searchFilter = (realSearchInput.value || "").trim().toLowerCase();
      renderInbox();
    });

    // Bottom Navigation (Chats / Status / Rooms)
    document.querySelectorAll(".nav-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".nav-tab").forEach((b) => b.classList.remove("active"));
        document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
        btn.classList.add("active");
        document.getElementById(`tab-${btn.dataset.tab}`)?.classList.add("active");
      });
    });

    // Inbox rendering
    function renderInboxRow(r) {
      const row = document.createElement("div");
      row.className = "inbox-row";
      const av = document.createElement("div");
      av.className = "row-avatar";
      if (r.avatar) {
        const img = document.createElement("img");
        img.src = r.avatar;
        av.appendChild(img);
      } else {
        av.textContent = (r.name || "R").charAt(0).toUpperCase();
      }
      row.appendChild(av);

      const body = document.createElement("div");
      body.className = "row-body";
      const top = document.createElement("div");
      top.className = "row-top";
      const title = document.createElement("span");
      title.className = "row-title";
      title.textContent = r.name || r.code;
      const time = document.createElement("span");
      time.className = "row-time";
      time.textContent = r.code;
      top.appendChild(title);
      top.appendChild(time);
      const sub = document.createElement("div");
      sub.className = "row-sub";
      sub.textContent = r.lastMsg || "Tap to open";
      body.appendChild(top);
      body.appendChild(sub);
      row.appendChild(body);
      row.addEventListener("click", () => enterRoom(r.code));
      return row;
    }

    function renderInbox() {
      const rooms = getRoomsIndex().filter((r) => {
        if (!searchFilter) return true;
        return (r.name || "").toLowerCase().includes(searchFilter) || (r.code || "").toLowerCase().includes(searchFilter);
      });
      [chatsList, roomsList].forEach((container) => {
        if (!container) return;
        container.innerHTML = "";
        if (rooms.length === 0) {
          const empty = document.createElement("div");
          empty.className = "system-pill";
          empty.style.marginTop = "20px";
          empty.textContent = searchFilter ? "No matching rooms or chats." : "No rooms yet. Tap + to create a Watch Room.";
          container.appendChild(empty);
          return;
        }
        rooms.forEach((r) => container.appendChild(renderInboxRow(r)));
      });
    }

    // Status tab
    function loadStatuses() {
      try { return JSON.parse(localStorage.getItem(STATUS_KEY) || "[]"); } catch { return []; }
    }
    function renderStatuses() {
      if (!statusList) return;
      const list = loadStatuses();
      statusList.innerHTML = "";
      if (!list.length) {
        statusList.innerHTML = `<div class="system-pill" style="margin-top:16px;">No status updates yet.</div>`;
        return;
      }
      for (const s of list) {
        const card = document.createElement("div");
        card.className = "status-card";
        card.innerHTML = `<div class="row-top"><strong>${s.author}</strong><span class="row-time">${s.time}</span></div>`;
        if (s.text) {
          const p = document.createElement("p");
          p.style.fontSize = "13px";
          p.style.marginTop = "5px";
          p.textContent = s.text;
          card.appendChild(p);
        }
        if (s.photo) {
          const img = document.createElement("img");
          img.src = s.photo;
          card.appendChild(img);
        }
        statusList.appendChild(card);
      }
    }
    statusPhotoInput?.addEventListener("change", async (e) => {
      pendingStatusPhoto = await compressImageFile(e.target.files?.[0], 420, 0.72);
    });
    postStatusBtn?.addEventListener("click", () => {
      const text = (statusTextInput?.value || "").trim();
      if (!text && !pendingStatusPhoto) return;
      const list = loadStatuses();
      list.unshift({ author: profile?.name || "You", text, photo: pendingStatusPhoto, time: formatClock() });
      try { localStorage.setItem(STATUS_KEY, JSON.stringify(list.slice(0, 20))); } catch {}
      statusTextInput.value = "";
      pendingStatusPhoto = "";
      renderStatuses();
    });

    // Create Room Modal
    const openCreateModal = () => { homeMenuDrawer?.classList.add("hidden"); createRoomModal?.classList.remove("hidden"); };
    newRoomQuickBtn?.addEventListener("click", openCreateModal);
    menuCreateRoomBtn?.addEventListener("click", openCreateModal);
    createRoomBtn?.addEventListener("click", openCreateModal);
    closeCreateModal?.addEventListener("click", () => createRoomModal?.classList.add("hidden"));
    roomPicInput?.addEventListener("change", async (e) => {
      const url = await compressImageFile(e.target.files?.[0]);
      if (!url) return;
      pendingRoomPic = url;
      roomPicPreview.src = url;
      roomPicPreview.classList.remove("hidden");
      roomPicPlaceholder.classList.add("hidden");
    });
    confirmCreateRoom?.addEventListener("click", () => {
      const code = makeRoomCode();
      const state = loadRoom(code);
      state.name = (newRoomName?.value || "").trim() || "Movie Night GC";
      state.avatar = pendingRoomPic;
      state.owner = profile?.name || "me";
      state.inviteExpiresAt = Date.now() + TWO_HOURS_MS;
      saveRoom(state);
      pendingRoomPic = "";
      if (newRoomName) newRoomName.value = "";
      roomPicPreview?.classList.add("hidden");
      roomPicPlaceholder?.classList.remove("hidden");
      createRoomModal?.classList.add("hidden");
      enterRoom(code);
    });

    // Join Room Modal
    const openJoinModal = () => { homeMenuDrawer?.classList.add("hidden"); joinRoomModal?.classList.remove("hidden"); };
    menuJoinCodeBtn?.addEventListener("click", openJoinModal);
    joinRoomBtn?.addEventListener("click", openJoinModal);
    closeJoinModal?.addEventListener("click", () => joinRoomModal?.classList.add("hidden"));
    confirmJoinRoom?.addEventListener("click", () => {
      const code = (joinKeyInput?.value || "").trim().toUpperCase();
      if (!code) return;
      joinRoomModal?.classList.add("hidden");
      enterRoom(code, true);
    });

    // --- SHARE ROOM (2-HOUR EXPIRING INVITE CARD) ---
    function openShareModal() {
      if (!activeRoomState) return;
      activeRoomState.inviteExpiresAt = Date.now() + TWO_HOURS_MS;
      saveRoom(activeRoomState);
      const minsLeft = Math.max(1, Math.round((activeRoomState.inviteExpiresAt - Date.now()) / 60000));
      shareExpiryNote.textContent = `Key ${activeRoomState.code} expires in ${minsLeft} min (2 hours).`;
      shareContactsList.innerHTML = "";
      const targets = getRoomsIndex().filter((r) => r.code !== activeRoomState.code);
      if (targets.length === 0) {
        shareContactsList.innerHTML = `<div class="system-pill">Copied key ${activeRoomState.code} — create/join another chat to send invite cards in-app.</div>`;
        navigator.clipboard?.writeText(activeRoomState.code).catch(() => {});
      } else {
        for (const t of targets) {
          const row = document.createElement("div");
          row.className = "member-row";
          row.innerHTML = `<span>${t.name}</span>`;
          const sendInviteBtn = document.createElement("button");
          sendInviteBtn.type = "button";
          sendInviteBtn.className = "mini-pill-btn";
          sendInviteBtn.textContent = "Send";
          sendInviteBtn.addEventListener("click", () => {
            const targetState = loadRoom(t.code);
            targetState.messages.push({
              id: `inv_${Date.now()}`,
              kind: "invite",
              sender: profile?.name || "You",
              roomCode: activeRoomState.code,
              roomName: activeRoomState.name,
              roomAvatar: activeRoomState.avatar || "",
              expiresAt: activeRoomState.inviteExpiresAt,
              time: formatClock()
            });
            saveRoom(targetState);
            sendInviteBtn.textContent = "Sent ✓";
          });
          row.appendChild(sendInviteBtn);
          shareContactsList.appendChild(row);
        }
      }
      shareModal?.classList.remove("hidden");
    }
    shareRoomBtn?.addEventListener("click", openShareModal);
    roomAddPeopleBtn?.addEventListener("click", () => { roomMenuDrawer?.classList.add("hidden"); openShareModal(); });
    closeShareModal?.addEventListener("click", () => shareModal?.classList.add("hidden"));

    // --- ROOM PERMISSIONS & ADMIN DRAWER ---
    function isOwner() { return activeRoomState && activeRoomState.owner === (profile?.name || ""); }
    function isAdmin(name) { return activeRoomState && (activeRoomState.admins || []).includes(name); }
    function canAcceptRequests() {
      if (isOwner()) return true;
      const me = profile?.name || "";
      if (!isAdmin(me)) return false;
      if (!activeRoomState.adminAcceptAllowed) return false;
      return activeRoomState.adminAcceptPerms?.[me] !== false;
    }

    function renderRoomMenu() {
      if (!activeRoomState) return;
      ownerSettingsBlock?.classList.toggle("hidden", !isOwner());
      if (toggleAdminsAccept) toggleAdminsAccept.checked = activeRoomState.adminAcceptAllowed !== false;

      // Pending join requests
      const showReqs = canAcceptRequests() && (activeRoomState.pendingRequests || []).length > 0;
      requestsBlock?.classList.toggle("hidden", !showReqs);
      if (requestsList) {
        requestsList.innerHTML = "";
        for (const req of activeRoomState.pendingRequests || []) {
          const row = document.createElement("div");
          row.className = "member-row";
          row.innerHTML = `<span>${req.name}</span>`;
          const btns = document.createElement("div");
          btns.style.display = "flex";
          btns.style.gap = "4px";
          const acc = document.createElement("button");
          acc.className = "mini-pill-btn";
          acc.textContent = "Accept";
          acc.addEventListener("click", () => {
            activeRoomState.pendingRequests = activeRoomState.pendingRequests.filter((r) => r.name !== req.name);
            saveRoom(activeRoomState);
            broadcast({ type: "JOIN_APPROVED", target: req.name });
            appendSystemPill(`${req.name} was accepted into the room.`);
            renderRoomMenu();
          });
          const dec = document.createElement("button");
          dec.className = "mini-pill-btn danger";
          dec.textContent = "Decline";
          dec.addEventListener("click", () => {
            activeRoomState.pendingRequests = activeRoomState.pendingRequests.filter((r) => r.name !== req.name);
            saveRoom(activeRoomState);
            renderRoomMenu();
          });
          btns.appendChild(acc);
          btns.appendChild(dec);
          row.appendChild(btns);
          requestsList.appendChild(row);
        }
      }

      // Members & Admin controls (Strip Admin + per-admin accept toggle ONLY visible to owner)
      if (adminMembersList) {
        adminMembersList.innerHTML = "";
        const names = [activeRoomState.owner, ...Array.from(roster.values()).map((m) => m.name)];
        const unique = [...new Set(names.filter(Boolean))];
        for (const name of unique) {
          const row = document.createElement("div");
          row.className = "member-row";
          const isThisOwner = name === activeRoomState.owner;
          const isThisAdmin = isAdmin(name);
          const tag = isThisOwner ? "Owner" : isThisAdmin ? "Admin" : "Member";
          row.innerHTML = `<span>${name} • <b>${tag}</b></span>`;

          if (isOwner() && !isThisOwner) {
            const controls = document.createElement("div");
            controls.style.display = "flex";
            controls.style.gap = "4px";
            controls.style.flexWrap = "wrap";

            if (!isThisAdmin) {
              const makeBtn = document.createElement("button");
              makeBtn.className = "mini-pill-btn";
              makeBtn.textContent = "Make Admin";
              makeBtn.addEventListener("click", () => {
                activeRoomState.admins.push(name);
                activeRoomState.adminAcceptPerms[name] = true;
                saveRoom(activeRoomState);
                renderRoomMenu();
              });
              controls.appendChild(makeBtn);
            } else {
              const permBtn = document.createElement("button");
              const allowed = activeRoomState.adminAcceptPerms?.[name] !== false;
              permBtn.className = "mini-pill-btn";
              permBtn.textContent = allowed ? "Accept: ON" : "Accept: OFF";
              permBtn.addEventListener("click", () => {
                activeRoomState.adminAcceptPerms[name] = !allowed;
                saveRoom(activeRoomState);
                renderRoomMenu();
              });
              const stripBtn = document.createElement("button");
              stripBtn.className = "mini-pill-btn danger";
              stripBtn.textContent = "Strip Admin";
              stripBtn.addEventListener("click", () => {
                activeRoomState.admins = activeRoomState.admins.filter((a) => a !== name);
                delete activeRoomState.adminAcceptPerms[name];
                saveRoom(activeRoomState);
                renderRoomMenu();
              });
              controls.appendChild(permBtn);
              controls.appendChild(stripBtn);
            }
            row.appendChild(controls);
          }
          adminMembersList.appendChild(row);
        }
      }
    }

    toggleAdminsAccept?.addEventListener("change", () => {
      if (!isOwner() || !activeRoomState) return;
      activeRoomState.adminAcceptAllowed = Boolean(toggleAdminsAccept.checked);
      saveRoom(activeRoomState);
    });

    roomMenuBtn?.addEventListener("click", () => {
      roomMenuDrawer?.classList.toggle("hidden");
      renderRoomMenu();
    });
    closeRoomMenuBtn?.addEventListener("click", () => roomMenuDrawer?.classList.add("hidden"));

    roomAvatarChangeInput?.addEventListener("change", async (e) => {
      const url = await compressImageFile(e.target.files?.[0]);
      if (!url || !activeRoomState) return;
      activeRoomState.avatar = url;
      saveRoom(activeRoomState);
      renderRoomAvatar();
    });

    function renderRoomAvatar() {
      if (activeRoomState?.avatar) {
        gcAvatarImg.src = activeRoomState.avatar;
        gcAvatarImg.classList.remove("hidden");
        gcAvatar.classList.add("hidden");
      } else {
        gcAvatarImg.classList.add("hidden");
        gcAvatar.textContent = (activeRoomState?.name || "L").charAt(0).toUpperCase();
        gcAvatar.classList.remove("hidden");
      }
    }

    // --- ROSTER, PIN, DELETE, STICKER STUDIO ---
    function renderRoster() {
      if (memberCountEl) memberCountEl.textContent = String(1 + roster.size);
      if (!membersList) return;
      membersList.innerHTML = "";
      const entries = [
        { name: `${profile?.name || "You"} (You)`, isHost: isRoomHost, ready: loopySync.isReady, syncedSec: isRoomHost ? loopySync.getHostElapsedSeconds() : selfSyncedSec },
        ...Array.from(roster.values())
      ];
      for (const m of entries) {
        const row = document.createElement("div");
        row.className = "member-row";
        row.innerHTML = `<span>${m.name}${m.isHost ? " • Host" : ""}</span>`;
        const tag = document.createElement("span");
        if (typeof m.syncedSec === "number") { tag.className = "sync-tag synced"; tag.textContent = `Synced ${loopySync.formatTime(m.syncedSec)}`; }
        else if (m.ready) { tag.className = "sync-tag ready"; tag.textContent = "Ready"; }
        else { tag.className = "sync-tag waiting"; tag.textContent = "Waiting"; }
        row.appendChild(tag);
        membersList.appendChild(row);
      }
    }

    function renderPinnedBar() {
      const pin = activeRoomState?.pinned;
      if (!pin) { pinnedBar?.classList.add("hidden"); pinnedPreview.innerHTML = ""; return; }
      pinnedBar?.classList.remove("hidden");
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

    function setPinned(item, send = true) {
      if (!activeRoomState) return;
      activeRoomState.pinned = item ? { id: item.id, kind: item.kind, sender: item.sender, text: item.text || "", src: item.src || "" } : null;
      saveRoom(activeRoomState);
      renderPinnedBar();
      if (send) broadcast({ type: "PIN_MSG", pinned: activeRoomState.pinned });
    }
    unpinBtn?.addEventListener("click", () => setPinned(null, true));

    function deleteMsg(id, send = true) {
      if (!activeRoomState || !id) return;
      activeRoomState.messages = (activeRoomState.messages || []).filter((m) => m.id !== id);
      if (activeRoomState.pinned?.id === id) { activeRoomState.pinned = null; renderPinnedBar(); }
      saveRoom(activeRoomState);
      chatFeed?.querySelector(`[data-msg-id="${id}"]`)?.remove();
      if (send) broadcast({ type: "DELETE_MSG", msgId: id });
    }

    function getStickerKey() { return `loopy_stickers_${(profile?.name || "guest").toLowerCase()}`; }
    function loadStickers() { try { return JSON.parse(localStorage.getItem(getStickerKey()) || "[]"); } catch { return []; } }
    function saveStickers(list) { try { localStorage.setItem(getStickerKey(), JSON.stringify(list.slice(0, 30))); } catch {} }
    function addSticker(src) {
      const list = loadStickers();
      if (!list.includes(src)) { list.unshift(src); saveStickers(list); }
      renderStickerGrid();
    }
    function drawStickerPreview() {
      if (!stickerCanvas) return;
      const ctx = stickerCanvas.getContext("2d");
      const size = stickerCanvas.width;
      ctx.clearRect(0, 0, size, size);
      if (pendingStickerImg) {
        const s = Math.min(pendingStickerImg.width, pendingStickerImg.height);
        ctx.drawImage(pendingStickerImg, (pendingStickerImg.width - s) / 2, (pendingStickerImg.height - s) / 2, s, s, 0, 0, size, size);
      } else {
        ctx.fillStyle = "#0e1a22";
        ctx.fillRect(0, 0, size, size);
      }
      const cap = (stickerCaptionInput?.value || "").trim().toUpperCase();
      if (cap) {
        ctx.font = "900 28px sans-serif";
        ctx.textAlign = "center";
        ctx.lineWidth = 5;
        ctx.strokeStyle = "#000";
        ctx.fillStyle = "#fff";
        ctx.strokeText(cap, size / 2, size - 20, size - 16);
        ctx.fillText(cap, size / 2, size - 20, size - 16);
      }
    }
    function renderStickerGrid() {
      if (!stickerGrid) return;
      const list = loadStickers();
      stickerGrid.innerHTML = "";
      if (!list.length) {
        stickerGrid.innerHTML = `<div class="system-pill" style="grid-column:1/-1;">No stickers yet. Tap + Create!</div>`;
        return;
      }
      for (const src of list) {
        const tile = document.createElement("div");
        tile.className = "sticker-tile";
        const img = document.createElement("img");
        img.src = src;
        img.addEventListener("click", () => { sendSticker(src); stickerDrawer?.classList.add("hidden"); });
        const del = document.createElement("button");
        del.className = "sticker-del";
        del.textContent = "✕";
        del.addEventListener("click", (e) => { e.stopPropagation(); saveStickers(loadStickers().filter((x) => x !== src)); renderStickerGrid(); });
        tile.appendChild(img);
        tile.appendChild(del);
        stickerGrid.appendChild(tile);
      }
    }

    stickerToggleBtn?.addEventListener("click", () => { stickerDrawer?.classList.toggle("hidden"); renderStickerGrid(); drawStickerPreview(); });
    closeStickerBtn?.addEventListener("click", () => stickerDrawer?.classList.add("hidden"));
    stickerStudioToggle?.addEventListener("click", () => { stickerCreator?.classList.toggle("hidden"); drawStickerPreview(); });
    cancelCreatorBtn?.addEventListener("click", () => { pendingStickerImg = null; stickerCaptionInput.value = ""; stickerCreator?.classList.add("hidden"); });
    stickerFileInput?.addEventListener("change", (e) => {
      const f = e.target.files?.[0]; if (!f) return;
      const r = new FileReader();
      r.onload = () => { const img = new Image(); img.onload = () => { pendingStickerImg = img; drawStickerPreview(); }; img.src = String(r.result || ""); };
      r.readAsDataURL(f);
    });
    stickerCaptionInput?.addEventListener("input", drawStickerPreview);
    saveCreatedStickerBtn?.addEventListener("click", () => {
      if (!pendingStickerImg) return;
      addSticker(stickerCanvas.toDataURL("image/webp", 0.72));
      pendingStickerImg = null;
      stickerCaptionInput.value = "";
      stickerCreator?.classList.add("hidden");
    });

    function appendSystemPill(text) {
      if (!chatFeed) return;
      const el = document.createElement("div");
      el.className = "system-pill";
      el.textContent = text;
      chatFeed.appendChild(el);
      chatFeed.scrollTop = chatFeed.scrollHeight;
    }

    function appendMsgBubble(item, isMe) {
      if (!chatFeed) return;
      const bubble = document.createElement("div");
      bubble.className = `msg-bubble ${item.kind === "sticker" ? "sticker-bubble " : ""}${isMe ? "me" : "other"}`;
      if (item.id) bubble.dataset.msgId = item.id;

      if (!isMe) {
        const sr = document.createElement("div");
        sr.className = "msg-sender-row";
        sr.innerHTML = `<span class="msg-sender">${item.sender}</span>${item.isHost ? '<span class="role-badge">Host</span>' : ""}`;
        bubble.appendChild(sr);
      }

      if (item.kind === "invite") {
        const expired = item.expiresAt && Date.now() > item.expiresAt;
        const card = document.createElement("div");
        card.className = "invite-card";
        card.innerHTML = `
          <div class="invite-card-top">
            <div class="invite-gc-pic">${item.roomAvatar ? `<img src="${item.roomAvatar}" />` : (item.roomName || "R").charAt(0).toUpperCase()}</div>
            <div><div style="font-weight:800;">${item.roomName}</div><div style="font-size:11px;color:var(--text-muted);">${expired ? "Invite expired (2h)" : `Key: ${item.roomCode}`}</div></div>
          </div>`;
        const joinBtn = document.createElement("button");
        joinBtn.className = `invite-join-btn${expired ? " expired" : ""}`;
        joinBtn.textContent = expired ? "Expired" : "Join Now";
        if (!expired) joinBtn.addEventListener("click", () => enterRoom(item.roomCode, true));
        card.appendChild(joinBtn);
        bubble.appendChild(card);
      } else if (item.kind === "sticker") {
        const wrap = document.createElement("div");
        wrap.className = "sticker-msg-wrap";
        const img = document.createElement("img");
        img.className = "sticker-img";
        img.src = item.src;
        wrap.appendChild(img);
        if (!isMe) {
          const saveBtn = document.createElement("button");
          saveBtn.className = "sticker-save-pill";
          const saved = loadStickers().includes(item.src);
          saveBtn.textContent = saved ? "Saved ✓" : "+ Save";
          if (saved) saveBtn.classList.add("saved");
          saveBtn.addEventListener("click", () => { addSticker(item.src); saveBtn.textContent = "Saved ✓"; saveBtn.classList.add("saved"); });
          wrap.appendChild(saveBtn);
        }
        bubble.appendChild(wrap);
      } else {
        const body = document.createElement("span");
        body.textContent = item.text || "";
        bubble.appendChild(body);
        const tm = document.createElement("span");
        tm.className = "msg-time";
        tm.textContent = item.time || formatClock();
        bubble.appendChild(tm);
      }

      const acts = document.createElement("div");
      acts.className = "msg-actions";
      const pinBtn = document.createElement("button");
      pinBtn.className = "msg-act-btn";
      pinBtn.textContent = "📌 Pin";
      pinBtn.addEventListener("click", () => setPinned(item, true));
      const delBtn = document.createElement("button");
      delBtn.className = "msg-act-btn";
      delBtn.textContent = "Delete";
      delBtn.addEventListener("click", () => deleteMsg(item.id, true));
      acts.appendChild(pinBtn);
      acts.appendChild(delBtn);
      bubble.appendChild(acts);

      chatFeed.appendChild(bubble);
      chatFeed.scrollTop = chatFeed.scrollHeight;
    }

    function recordMsg(item) {
      if (!activeRoomState) return;
      if (!activeRoomState.messages.some((m) => m.id === item.id)) {
        activeRoomState.messages.push(item);
        saveRoom(activeRoomState);
      }
    }

    function broadcast(payload) {
      for (const conn of connections) {
        if (conn?.open) try { conn.send(payload); } catch {}
      }
    }

    function connectPeerRoom(code, isJoinRequest = false) {
      if (typeof Peer === "undefined") {
        appendSystemPill("Offline / PeerJS unavailable — saved chat & local player still work.");
        return;
      }
      const cleanId = `loopy-gc-${code.toLowerCase().replace(/[^a-z0-9-]/g, "")}`;
      try {
        peer?.destroy();
        peer = new Peer(cleanId);
        isRoomHost = true;
        loopySync.isHost = true;
        peer.on("open", () => {
          gcStatus.textContent = `@${profile?.name} • ${code} (Owner)`;
          renderRoster();
        });
        peer.on("connection", (conn) => attachConn(conn));
        peer.on("error", (err) => {
          if (err?.type === "unavailable-id") {
            isRoomHost = false;
            loopySync.isHost = false;
            try { peer.destroy(); } catch {}
            peer = new Peer();
            peer.on("open", () => {
              const guestConn = peer.connect(cleanId, { reliable: true });
              attachConn(guestConn, isJoinRequest);
              gcStatus.textContent = `@${profile?.name} • ${code} (Guest)`;
            });
          }
        });
      } catch {}
    }

    function attachConn(conn, sendJoinReq = false) {
      const connKey = conn.peer || Math.random().toString(36).slice(2);
      conn.on("open", () => {
        if (!connections.includes(conn)) connections.push(conn);
        if (sendJoinReq && !isRoomHost) {
          conn.send({ type: "JOIN_REQUEST", sender: profile?.name || "Guest" });
          appendSystemPill("Join request sent — waiting for Host/Admin approval.");
        } else {
          conn.send({ type: "HELLO", sender: profile?.name || "Guest", isHost: isRoomHost, ready: loopySync.isReady });
        }
        renderRoster();
      });
      conn.on("data", (data) => {
        if (!data?.type) return;
        const sender = data.sender || conn._peerUser || "Peer";
        if (data.type === "JOIN_REQUEST") {
          if (canAcceptRequests() && activeRoomState) {
            if (!activeRoomState.pendingRequests.some((r) => r.name === sender)) {
              activeRoomState.pendingRequests.push({ name: sender, at: Date.now() });
              saveRoom(activeRoomState);
              appendSystemPill(`${sender} requested to join (open ⋮ menu to Accept/Decline).`);
              renderRoomMenu();
            }
          }
          return;
        }
        if (data.type === "HELLO") {
          conn._peerUser = sender;
          roster.set(connKey, { name: sender, isHost: Boolean(data.isHost), ready: Boolean(data.ready), syncedSec: null });
          renderRoster();
          return;
        }
        if (data.type === "CHAT" || data.type === "STICKER") {
          recordMsg(data);
          appendMsgBubble(data, false);
          return;
        }
        if (data.type === "DELETE_MSG") { deleteMsg(data.msgId, false); return; }
        if (data.type === "PIN_MSG") { if (activeRoomState) { activeRoomState.pinned = data.pinned; saveRoom(activeRoomState); renderPinnedBar(); } return; }
        if (data.type === "TYPING") {
          if (data.active) typingUsers.add(sender); else typingUsers.delete(sender);
          typingIndicator.textContent = typingUsers.size ? `${Array.from(typingUsers).join(", ")} typing...` : "";
          typingIndicator.classList.toggle("hidden", typingUsers.size === 0);
          return;
        }
        if (data.type === "READY_STATE") {
          const entry = roster.get(connKey) || { name: sender, isHost: false, ready: false, syncedSec: null };
          entry.ready = Boolean(data.ready);
          roster.set(connKey, entry);
          renderRoster();
          return;
        }
        loopySync.handlePeerMessage(data, sender);
      });
      conn.on("close", () => {
        roster.delete(connKey);
        connections = connections.filter((c) => c !== conn);
        renderRoster();
      });
    }

    function enterRoom(code, isJoinRequest = false) {
      currentRoom = String(code).toUpperCase();
      activeRoomState = loadRoom(currentRoom);
      saveRoom(activeRoomState);

      gcTitle.textContent = activeRoomState.name;
      gcStatus.textContent = `@${profile?.name} • ${currentRoom}`;
      renderRoomAvatar();
      renderPinnedBar();

      chatFeed.innerHTML = `<div class="system-pill">Welcome to Loopy! Tap <b>🎬 Watch</b> above to open the movie player.</div>`;
      for (const m of activeRoomState.messages || []) {
        appendMsgBubble(m, m.sender === profile?.name);
      }

      if (activeRoomState.mediaUrl) {
        urlInput.value = activeRoomState.mediaUrl;
        loopySync.loadLink(activeRoomState.mediaUrl, { isHostRole: false, broadcast: false });
      }

      homeScreen?.classList.remove("active");
      appScreen?.classList.add("active");
      renderRoster();
      renderStickerGrid();
      connectPeerRoom(currentRoom, isJoinRequest);
    }

    function exitToHome() {
      if (activeRoomState) saveRoom(activeRoomState);
      try { peer?.destroy(); } catch {}
      peer = null;
      connections = [];
      roster.clear();
      loopySync.stopReadyHold();
      watchDock?.classList.add("hidden");
      roomMenuDrawer?.classList.add("hidden");
      membersDrawer?.classList.add("hidden");
      stickerDrawer?.classList.add("hidden");
      openHome();
    }
    backToHomeBtn?.addEventListener("click", exitToHome);
    leaveGcBtn?.addEventListener("click", exitToHome);

    membersBtn?.addEventListener("click", () => { membersDrawer?.classList.toggle("hidden"); renderRoster(); });
    closeMembersBtn?.addEventListener("click", () => membersDrawer?.classList.add("hidden"));
    toggleWatchBtn?.addEventListener("click", () => {
      const hidden = watchDock.classList.toggle("hidden");
      toggleWatchBtn.classList.toggle("active", !hidden);
      syncNowBtn?.classList.toggle("hidden", hidden);
    });
    loadUrlBtn?.addEventListener("click", () => loopySync.loadLink(urlInput.value, { isHostRole: isRoomHost, broadcast: true }));
    filePicker?.addEventListener("change", (e) => {
      const file = e.target.files?.[0]; if (!file) return;
      loopySync.loadLink(URL.createObjectURL(file), { isHostRole: isRoomHost, broadcast: isRoomHost, fileName: file.name });
    });
    readyBtn?.addEventListener("click", () => {
      const next = readyBtn.getAttribute("data-ready") !== "true";
      readyBtn.setAttribute("data-ready", String(next));
      readyBtn.classList.toggle("is-ready", next);
      readyBtn.textContent = next ? "✅ Ready" : "⏳ Not Ready";
      loopySync.setReady(next);
      renderRoster();
    });
    syncNowBtn?.addEventListener("click", () => loopySync.onSyncButtonClick());

    loopySync.init({
      videoEl: localVideo,
      iframeEl: embedFrame,
      placeholderEl: videoPlaceholder,
      sendFn: (msg) => broadcast({ ...msg, sender: profile?.name || "me", isHost: isRoomHost }),
      logChat: (txt) => appendSystemPill(txt),
      onSyncEvent: ({ selfSyncedAt, mediaUrl, localFileName } = {}) => {
        if (typeof selfSyncedAt === "number") selfSyncedSec = selfSyncedAt;
        if (activeRoomState) {
          if (typeof mediaUrl === "string") activeRoomState.mediaUrl = mediaUrl;
          if (typeof localFileName === "string") activeRoomState.localFileName = localFileName;
          saveRoom(activeRoomState);
        }
        renderRoster();
      }
    });

    function sendSticker(src) {
      const item = { id: `m_${Date.now()}`, kind: "sticker", sender: profile?.name || "me", src, isHost: isRoomHost, time: formatClock() };
      recordMsg(item);
      appendMsgBubble(item, true);
      broadcast({ type: "STICKER", ...item });
    }
    function sendChat() {
      const text = (msgInput?.value || "").trim();
      if (!text) return;
      msgInput.value = "";
      const item = { id: `m_${Date.now()}`, kind: "text", sender: profile?.name || "me", text, isHost: isRoomHost, time: formatClock() };
      recordMsg(item);
      appendMsgBubble(item, true);
      broadcast({ type: "CHAT", ...item });
    }
    sendBtn?.addEventListener("click", sendChat);
    msgInput?.addEventListener("keydown", (e) => { if (e.key === "Enter") sendChat(); });
  });
})();

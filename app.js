/* Loopy v1.9.6 — IndexedDB Storage, Image Compression, Mailbox DMs, Typing, Notifications & Auto-Reconnect */
(() => {
  "use strict";

  const STORAGE = {
    ACCOUNTS: "loopy_accounts_v1",
    PROFILE: "loopy_profile_v1",
    ROOMS: "loopy_rooms_v1",
    STICKERS: "loopy_stickers_v1",
    STORIES: "loopy_stories_v1",
    FRIENDS: "loopy_friends_v1",
    BLOCKED: "loopy_blocked_v1",
    THEME: "loopy_theme_v1",
    ACCENT: "loopy_accent_v1",
    DM_LIMITS: "loopy_dm_limits_v1",
    LINK_REQUESTS: "loopy_link_requests_v1"
  };

  const STORY_TTL = 24 * 60 * 60 * 1000;
  const INVITE_TTL = 2 * 60 * 60 * 1000;
  const STORY_DURATION_MS = 5000;
  const DM_REQUEST_LIMIT = 2;

  const $ = (id) => document.getElementById(id);

  // Screens
  const setupScreen = $("setup-screen");
  const homeScreen = $("home-screen");
  const appScreen = $("app-screen");
  const settingsScreen = $("settings-screen");

  // Setup
  const setupAvatarInput = $("setup-avatar-input");
  const setupAvatarPreview = $("setup-avatar-preview");
  const setupAvatarPlaceholder = $("setup-avatar-placeholder");
  const usernameInput = $("username-input");
  const generatedKeyInput = $("generated-key-input");
  const regenKeyBtn = $("regen-key-btn");
  const acceptKeyBtn = $("accept-key-btn");
  const keyStatusHint = $("key-status-hint");
  const passwordInput = $("password-input");
  const pwReqLabel = $("pw-req-label");
  const finishSetupBtn = $("finish-setup-btn");

  // Home
  const homeUserAvatar = $("home-user-avatar");
  const homeUserInitial = $("home-user-initial");
  const linkRequestToast = $("link-request-toast");
  const newRoomQuickBtn = $("new-room-quick-btn");
  const homeMenuBtn = $("home-menu-btn");
  const homeMenuDrawer = $("home-menu-drawer");
  const menuAccountBtn = $("menu-account-btn");
  const homeAvatarInput = $("home-avatar-input");
  const menuCreateRoomBtn = $("menu-create-room-btn");
  const menuJoinCodeBtn = $("menu-join-code-btn");
  const menuResetProfileBtn = $("menu-reset-profile-btn");
  const oculonBar = $("oculon-bar");
  const oculonToast = $("oculon-toast");
  const realSearchInput = $("real-search-input");
  const peopleSearchResults = $("people-search-results");
  const chatsList = $("chats-list");
  const roomsList = $("rooms-list");
  const statusList = $("status-list");
  const storiesTray = $("stories-tray");
  const storyMineTitle = $("story-mine-title");
  const storyMineSub = $("story-mine-sub");
  const storyMineViewersBtn = $("story-mine-viewers-btn");
  const storyMineAddBtn = $("story-mine-add-btn");
  const openStoryCreatorBtn = $("open-story-creator-btn");
  const createRoomBtn = $("create-room-btn");
  const joinRoomBtn = $("join-room-btn");

  // Room / DM
  const backToHomeBtn = $("back-to-home-btn");
  const gcAvatarImg = $("gc-avatar-img");
  const gcAvatar = $("gc-avatar");
  const gcTitle = $("gc-title");
  const gcStatus = $("gc-status");
  const membersBtn = $("members-btn");
  const memberCount = $("member-count");
  const shareRoomBtn = $("share-room-btn");
  const toggleWatchBtn = $("toggle-watch-btn");
  const roomMenuBtn = $("room-menu-btn");
  const dmLimitBanner = $("dm-limit-banner");
  const roomMenuDrawer = $("room-menu-drawer");
  const roomDrawerTitle = $("room-drawer-title");
  const closeRoomMenuBtn = $("close-room-menu-btn");
  const roomAddPeopleBtn = $("room-add-people-btn");
  const roomPicMenuLabel = $("room-pic-menu-label");
  const roomAvatarChangeInput = $("room-avatar-change-input");
  const leaveGcBtn = $("leave-gc-btn");
  const ownerSettingsBlock = $("owner-settings-block");
  const toggleAdminsAccept = $("toggle-admins-accept");
  const requestsBlock = $("requests-block");
  const rosterSectionWrap = $("roster-section-wrap");
  const adminMembersList = $("admin-members-list");
  const pinnedBar = $("pinned-bar");
  const pinnedPreview = $("pinned-preview");
  const unpinBtn = $("unpin-btn");
  const membersDrawer = $("members-drawer");
  const closeMembersBtn = $("close-members-btn");
  const membersList = $("members-list");
  const watchDock = $("watch-dock");
  const localVideo = $("local-video");
  const embedFrame = $("embed-frame");
  const videoPlaceholder = $("video-placeholder");
  const filePicker = $("file-picker");
  const urlInput = $("url-input");
  const loadUrlBtn = $("load-url-btn");
  const syncNowBtn = $("sync-now-btn");
  const syncStatusLine = $("sync-status-line");
  const readyBtn = $("ready-btn");
  const chatFeed = $("chat-feed");
  const stickerDrawer = $("sticker-drawer");
  const stickerStudioToggle = $("sticker-studio-toggle");
  const closeStickerBtn = $("close-sticker-btn");
  const stickerCreator = $("sticker-creator");
  const stickerCanvas = $("sticker-canvas");
  const stickerFileInput = $("sticker-file-input");
  const stickerCaptionInput = $("sticker-caption-input");
  const saveCreatedStickerBtn = $("save-created-sticker-btn");
  const cancelCreatorBtn = $("cancel-creator-btn");
  const stickerGrid = $("sticker-grid");
  const typingIndicator = $("typing-indicator");
  const stickerToggleBtn = $("sticker-toggle-btn");
  const msgInput = $("msg-input");
  const sendBtn = $("send-btn");

  // Settings
  const settingsBackBtn = $("settings-back-btn");
  const settingsAvatarInput = $("settings-avatar-input");
  const settingsAvatarImg = $("settings-avatar-img");
  const settingsAvatarInitial = $("settings-avatar-initial");
  const settingsUsernameLabel = $("settings-username-label");
  const settingsKeyLabel = $("settings-key-label");
  const themeModeSelect = $("theme-mode-select");
  const requestsSettingsBox = $("requests-settings-box");
  const friendsListBox = $("friends-list-box");
  const blockedListBox = $("blocked-list-box");
  const statFriends = $("stat-friends");
  const statBlocked = $("stat-blocked");
  const statRooms = $("stat-rooms");
  const blockHandleInput = $("block-handle-input");
  const blockHandleBtn = $("block-handle-btn");

  // Modals & Moments
  const createRoomModal = $("create-room-modal");
  const closeCreateModal = $("close-create-modal");
  const roomPicInput = $("room-pic-input");
  const roomPicPreview = $("room-pic-preview");
  const roomPicPlaceholder = $("room-pic-placeholder");
  const newRoomName = $("new-room-name");
  const confirmCreateRoom = $("confirm-create-room");
  const joinRoomModal = $("join-room-modal");
  const closeJoinModal = $("close-join-modal");
  const joinKeyInput = $("join-key-input");
  const confirmJoinRoom = $("confirm-join-room");
  const shareModal = $("share-modal");
  const closeShareModal = $("close-share-modal");
  const shareExpiryNote = $("share-expiry-note");
  const shareContactsList = $("share-contacts-list");
  const storyCreatorModal = $("story-creator-modal");
  const closeStoryCreator = $("close-story-creator");
  const storyStage = $("story-stage");
  const storyStageImg = $("story-stage-img");
  const storyStageCaption = $("story-stage-caption");
  const storyStageStickers = $("story-stage-stickers");
  const storyPhotoInput = $("story-photo-input");
  const storyCaptionInput = $("story-caption-input");
  const storyStickerTray = $("story-sticker-tray");
  const publishStoryBtn = $("publish-story-btn");
  const storyViewer = $("story-viewer");
  const storyProgressRow = $("story-progress-row");
  const storyViewerAvatar = $("story-viewer-avatar");
  const storyViewerAuthor = $("story-viewer-author");
  const storyViewerTime = $("story-viewer-time");
  const storyPauseBtn = $("story-pause-btn");
  const storyDeleteBtn = $("story-delete-btn");
  const storyViewerClose = $("story-viewer-close");
  const storyViewerStage = $("story-viewer-stage");
  const storyHoldBadge = $("story-hold-badge");
  const storyTapLeft = $("story-tap-left");
  const storyTapRight = $("story-tap-right");
  const storyReplyInput = $("story-reply-input");
  const storyReplySend = $("story-reply-send");
  const storyViewersSheet = $("story-viewers-sheet");
  const closeViewersSheet = $("close-viewers-sheet");
  const storyViewersList = $("story-viewers-list");

  // State
  let accounts = loadJSON(STORAGE.ACCOUNTS, {});
  let profile = loadJSON(STORAGE.PROFILE, null);
  let rooms = loadJSON(STORAGE.ROOMS, []);
  let stickers = loadJSON(STORAGE.STICKERS, []);
  let stories = loadJSON(STORAGE.STORIES, []);
  let friends = loadJSON(STORAGE.FRIENDS, []);
  let blocked = loadJSON(STORAGE.BLOCKED, []);
  let dmLimits = loadJSON(STORAGE.DM_LIMITS, {});
  let linkRequests = loadJSON(STORAGE.LINK_REQUESTS, { incoming: [], outgoing: [] });
  let activeTab = "chats";
  let activeRoom = null;
  let pendingAvatarData = "";
  let pendingRoomPicData = "";
  let pendingKeyAccepted = false;
  let creatorImageData = "";
  let oculonTapTimer = null;

  // PeerJS & Sync
  let peer = null;
  let inboxPeer = null;
  let connections = new Map();
  let isHost = false;
  let hostTime = 0;
  let hostDuration = 0;
  let typingTimeout = null;
  let lastTypingSent = 0;

  // Moments Viewer
  let draftStoryBg = "linear-gradient(135deg,#18222d,#3b4cca)";
  let draftStoryImg = "";
  let draftStoryStickers = [];
  let viewerQueue = [];
  let viewerIndex = 0;
  let viewerTimer = null;
  let viewerProgress = 0;
  let viewerPaused = false;
  let holdTimer = null;
  let holdTriggered = false;
  let suppressNextTap = false;

  // SANDBOXED ON-DEVICE DATABASE (IndexedDB — stays inside app, never touches Files/Gallery)
  const DB_NAME = "loopy_db_v1";
  const DB_STORE = "kv";
  let idbPromise = null;

  function openDB() {
    if (idbPromise) return idbPromise;
    idbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE);
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    return idbPromise;
  }

  async function dbGet(key, fallback) {
    const db = await openDB();
    if (!db) return loadJSON(key, fallback);
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(DB_STORE, "readonly");
        const req = tx.objectStore(DB_STORE).get(key);
        req.onsuccess = () => resolve(req.result !== undefined ? req.result : loadJSON(key, fallback));
        req.onerror = () => resolve(loadJSON(key, fallback));
      } catch {
        resolve(loadJSON(key, fallback));
      }
    });
  }

  async function dbSet(key, val) {
    const db = await openDB();
    if (!db) { saveJSON(key, val); return; }
    try {
      const tx = db.transaction(DB_STORE, "readwrite");
      tx.objectStore(DB_STORE).put(val, key);
    } catch {}
  }

  const HEAVY_KEYS = new Set([STORAGE.ROOMS, STORAGE.STICKERS, STORAGE.STORIES]);

  function loadJSON(key, fallback) {
    try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; } catch { return fallback; }
  }
  function saveJSON(key, val) {
    if (HEAVY_KEYS.has(key)) {
      dbSet(key, val);
      return;
    }
    try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
  }
  function compressImage(dataUrl, maxWidth = 720, quality = 0.72) {
    return new Promise((resolve) => {
      if (!dataUrl || !dataUrl.startsWith("data:image/")) return resolve(dataUrl);
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxWidth / (img.width || maxWidth));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round((img.width || maxWidth) * scale));
        canvas.height = Math.max(1, Math.round((img.height || maxWidth) * scale));
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });
  }
  function genCode(prefix = "LOOP") {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let out = "";
    for (let i = 0; i < 4; i++) out += chars[Math.floor(Math.random() * chars.length)];
    return `${prefix}-${out}`;
  }
  function nowTime() {
    return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  function showScreen(el) {
    [setupScreen, homeScreen, appScreen, settingsScreen].forEach((s) => s.classList.remove("active"));
    el.classList.add("active");
  }
  function escapeHTML(str) {
    return String(str || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function readFileAsDataURL(file, cb) {
    if (!file) return;
    const r = new FileReader();
    r.onload = () => cb(String(r.result || ""));
    r.readAsDataURL(file);
  }
  function showToast(msg) {
    const el = document.createElement("div");
    el.className = "system-pill";
    el.style.cssText = "position:fixed;bottom:82px;left:50%;transform:translateX(-50%);z-index:120;box-shadow:0 8px 24px rgba(0,0,0,0.45);";
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2200);
  }
  function normalizeHandle(raw) {
    return String(raw || "").trim().replace(/^@+/, "").toLowerCase().replace(/[^a-z0-9_]/g, "_");
  }
  function dmRoomId(a, b) {
    return `dm:${[a, b].sort().join(":")}`;
  }
  function isLinkedHandle(h) {
    return friends.includes(h);
  }
  function isOutgoingRequest(h) {
    return (linkRequests.outgoing || []).includes(h);
  }

  // NOTIFICATIONS
  function requestNotificationPermission() {
    if (!("Notification" in window)) return;
    if (Notification.permission === "default") {
      Notification.requestPermission().catch(() => {});
    }
  }
  function fireNotification(title, body) {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    try {
      new Notification(title, {
        body,
        icon: "https://placehold.co/192x192/00a884/061014/png?text=L",
        badge: "https://placehold.co/192x192/00a884/061014/png?text=L"
      });
    } catch {}
  }

  // USER MAILBOX HELPER (USED BY LINK REQUESTS, ACCEPT NOTIFICATIONS, TYPING & DMS)
  function sendToUserInbox(targetHandle, payload) {
    if (typeof Peer === "undefined") return;
    const clean = normalizeHandle(targetHandle);
    if (!clean) return;
    try {
      const targetId = `loopy-inbox-${clean.replace(/[^a-z0-9_-]/g, "-")}`;
      const sendViaPeer = (activePeer, ownsPeer) => {
        const conn = activePeer.connect(targetId);
        conn.on("open", () => {
          conn.send(payload);
          setTimeout(() => {
            try { conn.close(); } catch {}
            if (ownsPeer) { try { activePeer.destroy(); } catch {} }
          }, 600);
        });
        conn.on("error", () => {
          if (ownsPeer) { try { activePeer.destroy(); } catch {} }
        });
      };

      if (inboxPeer && inboxPeer.open) {
        sendViaPeer(inboxPeer, false);
      } else {
        const tempPeer = new Peer();
        tempPeer.on("open", () => sendViaPeer(tempPeer, true));
        tempPeer.on("error", () => { try { tempPeer.destroy(); } catch {} });
      }
    } catch {}
  }

  // LINK REQUESTS & BLOCKING
  function renderRequestBanner() {
    const inc = linkRequests.incoming || [];
    if (!inc.length) { linkRequestToast.classList.add("hidden"); return; }
    const sender = inc[0];
    linkRequestToast.classList.remove("hidden");
    linkRequestToast.innerHTML = `<span>Link request from <strong>@${escapeHTML(sender)}</strong></span><div style="display:flex;gap:5px;"><button type="button" class="mini-pill-btn" id="banner-accept-req">Accept</button><button type="button" class="mini-pill-btn danger" id="banner-decline-req">Decline</button></div>`;
    $("banner-accept-req").addEventListener("click", () => acceptLinkRequest(sender));
    $("banner-decline-req").addEventListener("click", () => declineLinkRequest(sender));
  }
  function addFriendHandle(handle) {
    const clean = normalizeHandle(handle);
    if (!clean || !profile || clean === profile.handle) return;
    linkRequests.outgoing = (linkRequests.outgoing || []).filter((h) => h !== clean);
    saveJSON(STORAGE.LINK_REQUESTS, linkRequests);
    if (!friends.includes(clean)) { friends.unshift(clean); saveJSON(STORAGE.FRIENDS, friends); showToast(`Linked with @${clean}`); }
    renderSettingsLists();
  }
  function acceptLinkRequest(handle) {
    const clean = normalizeHandle(handle);
    if (!clean || !profile) return;
    linkRequests.incoming = linkRequests.incoming.filter((h) => h !== clean);
    saveJSON(STORAGE.LINK_REQUESTS, linkRequests);
    addFriendHandle(clean);
    renderRequestBanner();
    sendToUserInbox(clean, { type: "link_accepted", from: profile.handle, to: clean });
    if (activeRoom && activeRoom.type === "dm" && activeRoom.peerHandle === clean) updateDmLimitBanner();
  }
  function declineLinkRequest(handle) {
    const clean = normalizeHandle(handle);
    linkRequests.incoming = linkRequests.incoming.filter((h) => h !== clean);
    saveJSON(STORAGE.LINK_REQUESTS, linkRequests);
    renderRequestBanner(); renderSettingsLists();
    showToast(`Declined @${clean}`);
  }
  function sendLinkRequest(handle) {
    const clean = normalizeHandle(handle);
    if (!clean || !profile || clean === profile.handle || blocked.includes(clean)) return;
    if (isLinkedHandle(clean)) return showToast(`Already linked with @${clean}`);
    if (!linkRequests.outgoing.includes(clean)) {
      linkRequests.outgoing.push(clean);
      saveJSON(STORAGE.LINK_REQUESTS, linkRequests);
    }
    const payload = { type: "link_request", from: profile.handle, to: clean };
    broadcast(payload);
    sendToUserInbox(clean, payload);
    showToast(`Request sent to @${clean}`);
    if (activeRoom && activeRoom.type === "dm" && activeRoom.peerHandle === clean) updateDmLimitBanner();
    renderPeopleSearch();
  }
  function blockHandle(raw) {
    const clean = normalizeHandle(raw);
    if (!clean || !profile || clean === profile.handle) return showToast("Invalid handle");
    friends = friends.filter((x) => x !== clean);
    linkRequests.incoming = linkRequests.incoming.filter((x) => x !== clean);
    linkRequests.outgoing = linkRequests.outgoing.filter((x) => x !== clean);
    if (!blocked.includes(clean)) blocked.unshift(clean);
    saveJSON(STORAGE.FRIENDS, friends); saveJSON(STORAGE.BLOCKED, blocked); saveJSON(STORAGE.LINK_REQUESTS, linkRequests);
    renderRequestBanner(); renderSettingsLists();
    if (activeRoom && activeRoom.type === "dm" && activeRoom.peerHandle === clean) updateDmLimitBanner();
    showToast(`Blocked @${clean}`);
  }
  function unblockHandle(clean) {
    blocked = blocked.filter((x) => x !== clean);
    saveJSON(STORAGE.BLOCKED, blocked); renderSettingsLists();
    if (activeRoom && activeRoom.type === "dm" && activeRoom.peerHandle === clean) updateDmLimitBanner();
    showToast(`Unblocked @${clean}`);
  }

  // THEME
  function applyTheme() {
    const mode = localStorage.getItem(STORAGE.THEME) || "system";
    const accent = localStorage.getItem(STORAGE.ACCENT) || "emerald";
    document.body.classList.remove("theme-system", "theme-dark", "theme-light");
    document.body.classList.add(`theme-${mode}`);
    document.body.setAttribute("data-accent", accent);
    themeModeSelect.value = mode;
    document.querySelectorAll(".accent-swatch").forEach((b) => b.classList.toggle("active", b.dataset.accent === accent));
  }
  themeModeSelect.addEventListener("change", () => { localStorage.setItem(STORAGE.THEME, themeModeSelect.value); applyTheme(); });
  document.querySelectorAll(".accent-swatch").forEach((btn) => btn.addEventListener("click", () => { localStorage.setItem(STORAGE.ACCENT, btn.dataset.accent); applyTheme(); }));

  // SETUP
  function refreshGeneratedKey() { generatedKeyInput.value = genCode("KEY"); setKeyAccepted(false); }
  function setKeyAccepted(flag) {
    pendingKeyAccepted = flag; acceptKeyBtn.dataset.accepted = flag ? "true" : "false"; acceptKeyBtn.classList.toggle("accepted", flag);
    keyStatusHint.textContent = flag ? "Key accepted — password is optional" : "Not accepted yet — enter a password below or accept key";
    pwReqLabel.textContent = flag ? "(optional — key accepted)" : "(required unless key accepted)";
    if (flag) passwordInput.value = "";
  }
  regenKeyBtn.addEventListener("click", refreshGeneratedKey);
  acceptKeyBtn.addEventListener("click", () => setKeyAccepted(!pendingKeyAccepted));
  passwordInput.addEventListener("input", () => { if (passwordInput.value.trim() && pendingKeyAccepted) setKeyAccepted(false); });
  setupAvatarInput.addEventListener("change", (e) => readFileAsDataURL(e.target.files[0], async (d) => {
    pendingAvatarData = await compressImage(d, 360, 0.78);
    setupAvatarPreview.src = pendingAvatarData; setupAvatarPreview.classList.remove("hidden"); setupAvatarPlaceholder.classList.add("hidden");
  }));

  finishSetupBtn.addEventListener("click", () => {
    const username = usernameInput.value.trim();
    const handle = normalizeHandle(username);
    const keyVal = generatedKeyInput.value.trim();
    const password = passwordInput.value.trim();
    if (!handle) return showToast("Enter your name first");
    const existing = accounts[handle];
    if (existing) {
      const keyMatch = pendingKeyAccepted && existing.key && keyVal === existing.key;
      const pwMatch = existing.password && password === existing.password;
      if (!keyMatch && !pwMatch) return showToast("Account exists — enter matching key or password");
      profile = { ...existing, avatar: pendingAvatarData || existing.avatar || "" };
    } else {
      if (!pendingKeyAccepted && password.length < 3) return showToast("Accept key or enter a password");
      profile = { username, handle, key: keyVal, password, avatar: pendingAvatarData || "", createdAt: Date.now() };
    }
    accounts[handle] = profile; saveJSON(STORAGE.ACCOUNTS, accounts); saveJSON(STORAGE.PROFILE, profile);
    ensureSeedRooms(); syncProfileUI(); initInboxPeer(); requestNotificationPermission(); showScreen(homeScreen); renderAllHome();
  });

  function ensureSeedRooms() {
    if (rooms.length === 0) {
      rooms = [{ id: "LOOP-88", name: "Movie Night GC", type: "room", avatar: "", owner: profile ? profile.handle : "host", admins: [profile ? profile.handle : "host"], adminsCanAccept: true, members: [{ handle: profile ? profile.handle : "host", name: profile ? profile.username : "You", role: "owner", ready: false }], requests: [], messages: [{ id: "sys-1", sender: "System", role: "system", text: "Welcome to Loopy. Tap Watch above to open the movie player.", time: nowTime(), type: "system" }], pinned: null, lastTime: nowTime() }];
      saveJSON(STORAGE.ROOMS, rooms);
    }
  }
  function syncProfileUI() {
    if (!profile) return;
    const init = (profile.username[0] || "L").toUpperCase();
    homeUserInitial.textContent = init; settingsAvatarInitial.textContent = init;
    settingsUsernameLabel.textContent = `@${profile.handle}`; settingsKeyLabel.textContent = profile.key ? `Key: ${profile.key}` : "Password protected";
    if (profile.avatar) { [homeUserAvatar, settingsAvatarImg].forEach((img) => { img.src = profile.avatar; img.classList.remove("hidden"); }); [homeUserInitial, settingsAvatarInitial].forEach((el) => el.classList.add("hidden")); }
    else { [homeUserAvatar, settingsAvatarImg].forEach((img) => img.classList.add("hidden")); [homeUserInitial, settingsAvatarInitial].forEach((el) => el.classList.remove("hidden")); }
  }
  async function updateAvatar(dataUrl) {
    if (!profile) return;
    profile.avatar = await compressImage(dataUrl, 360, 0.78);
    accounts[profile.handle] = profile; saveJSON(STORAGE.ACCOUNTS, accounts); saveJSON(STORAGE.PROFILE, profile); syncProfileUI(); renderStories();
  }
  homeAvatarInput.addEventListener("change", (e) => readFileAsDataURL(e.target.files[0], updateAvatar));
  settingsAvatarInput.addEventListener("change", (e) => readFileAsDataURL(e.target.files[0], updateAvatar));

  // NAV & MENU
  document.querySelectorAll(".nav-tab").forEach((tab) => tab.addEventListener("click", () => {
    activeTab = tab.dataset.tab;
    document.querySelectorAll(".nav-tab").forEach((t) => t.classList.toggle("active", t === tab));
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === `tab-${activeTab}`));
    if (activeTab === "status") renderStories();
  }));
  homeMenuBtn.addEventListener("click", (e) => { e.stopPropagation(); homeMenuDrawer.classList.toggle("hidden"); });
  document.addEventListener("click", (e) => { if (!homeMenuDrawer.contains(e.target) && e.target !== homeMenuBtn) homeMenuDrawer.classList.add("hidden"); });
  menuAccountBtn.addEventListener("click", () => { homeMenuDrawer.classList.add("hidden"); renderSettingsLists(); showScreen(settingsScreen); });
  settingsBackBtn.addEventListener("click", () => { showScreen(homeScreen); renderAllHome(); });
  menuCreateRoomBtn.addEventListener("click", () => { homeMenuDrawer.classList.add("hidden"); openCreateRoomModal(); });
  newRoomQuickBtn.addEventListener("click", openCreateRoomModal); createRoomBtn.addEventListener("click", openCreateRoomModal);
  menuJoinCodeBtn.addEventListener("click", () => { homeMenuDrawer.classList.add("hidden"); joinRoomModal.classList.remove("hidden"); });
  joinRoomBtn.addEventListener("click", () => joinRoomModal.classList.remove("hidden"));
  menuResetProfileBtn.addEventListener("click", () => {
    homeMenuDrawer.classList.add("hidden");
    localStorage.removeItem(STORAGE.PROFILE);
    profile = null;
    if (inboxPeer) { try { inboxPeer.destroy(); } catch {} inboxPeer = null; }
    refreshGeneratedKey();
    showScreen(setupScreen);
  });

  // SEARCH & DM
  oculonBar.addEventListener("click", () => {
    oculonToast.classList.remove("hidden"); realSearchInput.classList.remove("hidden"); realSearchInput.focus();
    clearTimeout(oculonTapTimer); oculonTapTimer = setTimeout(() => oculonToast.classList.add("hidden"), 2200);
  });
  function openOrCreateDM(rawHandle) {
    const clean = normalizeHandle(rawHandle);
    if (!clean || !profile || clean === profile.handle) return;
    if (blocked.includes(clean)) return showToast(`@${clean} is blocked`);
    const id = dmRoomId(profile.handle, clean);
    let room = rooms.find((r) => r.id === id);
    if (!room) {
      room = { id, name: `@${clean}`, type: "dm", peerHandle: clean, avatar: "", owner: profile.handle, admins: [], adminsCanAccept: false, members: [{ handle: profile.handle, name: profile.username, role: "member", ready: false }, { handle: clean, name: `@${clean}`, role: "member", ready: false }], requests: [], messages: [{ id: `sys-${Date.now()}`, sender: "System", role: "system", text: `DM with @${clean}. 2 preview messages before link is accepted.`, time: nowTime(), type: "system" }], pinned: null, lastTime: nowTime() };
      rooms.unshift(room); saveJSON(STORAGE.ROOMS, rooms); renderAllHome();
    }
    realSearchInput.value = ""; peopleSearchResults.classList.add("hidden"); openRoom(id);
  }
  function renderPeopleSearch() {
    const raw = realSearchInput.value.trim(); const q = raw.toLowerCase();
    renderChatsList(q); renderRoomsList(q);
    if (!raw) { peopleSearchResults.classList.add("hidden"); peopleSearchResults.innerHTML = ""; return; }
    const cleanHandle = normalizeHandle(raw);
    const roomMatches = rooms.filter((r) => r.name.toLowerCase().includes(q) || r.id.toLowerCase().includes(q));
    let html = "";
    if (cleanHandle.length >= 2 && profile && cleanHandle !== profile.handle) {
      const linked = isLinkedHandle(cleanHandle);
      const sent = isOutgoingRequest(cleanHandle);
      const reqLabel = linked ? "Linked" : sent ? "Request Sent" : "Request";
      html += `<div class="member-row"><span><strong>@${escapeHTML(cleanHandle)}</strong></span><div style="display:flex;gap:5px;"><button type="button" class="mini-pill-btn" data-req-link="${escapeHTML(cleanHandle)}" ${linked || sent ? "disabled style='opacity:0.6;'" : ""}>${reqLabel}</button><button type="button" class="mini-pill-btn" data-open-dm="${escapeHTML(cleanHandle)}">DM</button></div></div>`;
    }
    html += roomMatches.slice(0, 3).map((r) => `<div class="member-row" data-room-jump="${escapeHTML(r.id)}"><span><strong>${escapeHTML(r.name)}</strong></span><button type="button" class="mini-pill-btn">Open</button></div>`).join("");
    peopleSearchResults.classList.toggle("hidden", !html); peopleSearchResults.innerHTML = html;
    peopleSearchResults.querySelectorAll("[data-req-link]").forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); sendLinkRequest(b.dataset.reqLink); }));
    peopleSearchResults.querySelectorAll("[data-open-dm]").forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); openOrCreateDM(b.dataset.openDm); }));
    peopleSearchResults.querySelectorAll("[data-room-jump]").forEach((row) => row.addEventListener("click", () => openRoom(row.dataset.roomJump)));
  }
  realSearchInput.addEventListener("input", renderPeopleSearch);

  function renderAllHome() { renderRequestBanner(); renderChatsList(); renderRoomsList(); renderStories(); }
  function renderInboxRow(r) {
    const last = r.messages[r.messages.length - 1];
    const sub = last ? (last.type === "sticker" ? "Sticker" : last.type === "invite" ? "Room Invite" : `${last.sender}: ${last.text}`) : `Room key: ${r.id}`;
    return `<div class="inbox-row" data-open-room="${escapeHTML(r.id)}"><div class="row-avatar">${r.avatar ? `<img src="${r.avatar}" alt="" />` : escapeHTML((r.name[0] || "R").toUpperCase())}</div><div class="row-body"><div class="row-top"><span class="row-title">${escapeHTML(r.name)}</span><span class="row-time">${escapeHTML(r.lastTime || "")}</span></div><div class="row-sub">${escapeHTML(sub)}</div></div></div>`;
  }
  function renderChatsList(filter = "") { const list = rooms.filter((r) => !filter || r.name.toLowerCase().includes(filter)); chatsList.innerHTML = list.length ? list.map(renderInboxRow).join("") : `<div class="system-pill">No chats yet.</div>`; chatsList.querySelectorAll("[data-open-room]").forEach((el) => el.addEventListener("click", () => openRoom(el.dataset.openRoom))); }
  function renderRoomsList(filter = "") { const list = rooms.filter((r) => r.type === "room" && (!filter || r.name.toLowerCase().includes(filter))); roomsList.innerHTML = list.length ? list.map(renderInboxRow).join("") : `<div class="system-pill">No rooms yet.</div>`; roomsList.querySelectorAll("[data-open-room]").forEach((el) => el.addEventListener("click", () => openRoom(el.dataset.openRoom))); }

  // CREATE & JOIN ROOM
  function openCreateRoomModal() { pendingRoomPicData = ""; roomPicPreview.classList.add("hidden"); roomPicPlaceholder.classList.remove("hidden"); newRoomName.value = ""; createRoomModal.classList.remove("hidden"); }
  closeCreateModal.addEventListener("click", () => createRoomModal.classList.add("hidden"));
  closeJoinModal.addEventListener("click", () => joinRoomModal.classList.add("hidden"));
  roomPicInput.addEventListener("change", (e) => readFileAsDataURL(e.target.files[0], async (d) => {
    pendingRoomPicData = await compressImage(d, 480, 0.75);
    roomPicPreview.src = pendingRoomPicData; roomPicPreview.classList.remove("hidden"); roomPicPlaceholder.classList.add("hidden");
  }));
  confirmCreateRoom.addEventListener("click", () => {
    const name = newRoomName.value.trim() || "Watch Room"; const id = genCode("LOOP");
    rooms.unshift({ id, name, type: "room", avatar: pendingRoomPicData || "", owner: profile.handle, admins: [profile.handle], adminsCanAccept: true, members: [{ handle: profile.handle, name: profile.username, role: "owner", ready: false }], requests: [], messages: [{ id: `sys-${Date.now()}`, sender: "System", role: "system", text: `Room created. Key: ${id}`, time: nowTime(), type: "system" }], pinned: null, lastTime: nowTime() });
    saveJSON(STORAGE.ROOMS, rooms); createRoomModal.classList.add("hidden"); renderAllHome(); openRoom(id);
  });
  confirmJoinRoom.addEventListener("click", () => {
    const code = joinKeyInput.value.trim().toUpperCase(); if (!code) return showToast("Enter a room key");
    if (!rooms.find((r) => r.id === code)) { rooms.unshift({ id: code, name: `Room ${code}`, type: "room", avatar: "", owner: "remote-host", admins: ["remote-host"], adminsCanAccept: true, members: [{ handle: profile.handle, name: profile.username, role: "member", ready: false }], requests: [], messages: [{ id: `sys-${Date.now()}`, sender: "System", role: "system", text: `Joined room ${code}`, time: nowTime(), type: "system" }], pinned: null, lastTime: nowTime() }); saveJSON(STORAGE.ROOMS, rooms); }
    joinRoomModal.classList.add("hidden"); joinKeyInput.value = ""; openRoom(code);
  });

  // OPEN ROOM / DM
  function openRoom(roomId) {
    activeRoom = rooms.find((r) => r.id === roomId); if (!activeRoom) return;
    const isDM = activeRoom.type === "dm";
    showScreen(appScreen);
    typingIndicator.classList.add("hidden");
    gcTitle.textContent = activeRoom.name;
    gcStatus.textContent = isDM ? `Direct Message • @${activeRoom.peerHandle || ""}` : `@${profile.handle} • Room: ${activeRoom.id}`;
    shareRoomBtn.classList.toggle("hidden", isDM); membersBtn.classList.toggle("hidden", isDM);
    roomAddPeopleBtn.classList.toggle("hidden", isDM); roomPicMenuLabel.classList.toggle("hidden", isDM);
    rosterSectionWrap.classList.toggle("hidden", isDM); roomDrawerTitle.textContent = isDM ? "DM Menu" : "Room Menu";
    if (activeRoom.avatar) { gcAvatarImg.src = activeRoom.avatar; gcAvatarImg.classList.remove("hidden"); gcAvatar.classList.add("hidden"); }
    else { gcAvatarImg.classList.add("hidden"); gcAvatar.classList.remove("hidden"); gcAvatar.textContent = (activeRoom.name[0] || "R").toUpperCase(); }
    isHost = !isDM && activeRoom.owner === profile.handle;
    syncNowBtn.classList.toggle("hidden", isHost); ownerSettingsBlock.classList.toggle("hidden", isDM || !isHost);
    toggleAdminsAccept.checked = activeRoom.adminsCanAccept !== false; syncStatusLine.classList.add("hidden");
    updateDmLimitBanner(); renderPinnedBar(); renderMessages(); renderMembersDrawer();
    if (!isDM) initPeer(activeRoom.id);
  }
  backToHomeBtn.addEventListener("click", () => { closeRoomDrawers(); showScreen(homeScreen); renderAllHome(); });
  leaveGcBtn.addEventListener("click", () => { closeRoomDrawers(); showScreen(homeScreen); renderAllHome(); });
  function closeRoomDrawers() { membersDrawer.classList.add("hidden"); roomMenuDrawer.classList.add("hidden"); stickerDrawer.classList.add("hidden"); typingIndicator.classList.add("hidden"); }
  membersBtn.addEventListener("click", () => { roomMenuDrawer.classList.add("hidden"); membersDrawer.classList.toggle("hidden"); renderMembersDrawer(); });
  closeMembersBtn.addEventListener("click", () => membersDrawer.classList.add("hidden"));
  roomMenuBtn.addEventListener("click", () => { membersDrawer.classList.add("hidden"); roomMenuDrawer.classList.toggle("hidden"); renderMembersDrawer(); });
  closeRoomMenuBtn.addEventListener("click", () => roomMenuDrawer.classList.add("hidden"));
  roomAvatarChangeInput.addEventListener("change", (e) => { if (!activeRoom || activeRoom.type === "dm") return; readFileAsDataURL(e.target.files[0], async (d) => {
    activeRoom.avatar = await compressImage(d, 480, 0.75);
    gcAvatarImg.src = activeRoom.avatar; gcAvatarImg.classList.remove("hidden"); gcAvatar.classList.add("hidden"); saveJSON(STORAGE.ROOMS, rooms); renderAllHome();
  }); });
  toggleAdminsAccept.addEventListener("change", () => { if (activeRoom && isHost) { activeRoom.adminsCanAccept = toggleAdminsAccept.checked; saveJSON(STORAGE.ROOMS, rooms); } });

  function renderMembersDrawer() {
    if (!activeRoom) return;
    memberCount.textContent = activeRoom.members.length;
    const html = activeRoom.members.map((m) => `<div class="member-row"><span><strong>${escapeHTML(m.name)}</strong> <span class="role-badge">${escapeHTML(m.role || "member")}</span></span><span class="sync-tag ${m.ready ? "ready" : "waiting"}">${m.ready ? "Ready" : "Waiting"}</span></div>`).join("");
    membersList.innerHTML = html; adminMembersList.innerHTML = html;
    requestsBlock.classList.toggle("hidden", activeRoom.type === "dm" || !(activeRoom.requests && activeRoom.requests.length));
  }
  function updateDmLimitBanner() {
    if (!activeRoom || activeRoom.type !== "dm") { dmLimitBanner.classList.add("hidden"); return; }
    const peerHandle = activeRoom.peerHandle || "";
    if (blocked.includes(peerHandle)) { dmLimitBanner.classList.remove("hidden"); dmLimitBanner.classList.add("locked"); dmLimitBanner.textContent = `@${peerHandle} is blocked`; return; }
    if (isLinkedHandle(peerHandle)) { dmLimitBanner.classList.add("hidden"); return; }
    const used = dmLimits[activeRoom.id] || 0;
    const isIncoming = linkRequests.incoming.includes(peerHandle);
    const sent = isOutgoingRequest(peerHandle);
    dmLimitBanner.classList.remove("hidden");
    dmLimitBanner.classList.toggle("locked", used >= DM_REQUEST_LIMIT && !sent);
    if (isIncoming) {
      dmLimitBanner.innerHTML = `<span>@${escapeHTML(peerHandle)} sent a link request (${used}/${DM_REQUEST_LIMIT} preview msgs)</span><button type="button" class="mini-pill-btn" id="accept-dm-link-btn">Accept Link</button>`;
      $("accept-dm-link-btn").addEventListener("click", () => acceptLinkRequest(peerHandle));
    } else if (sent) {
      dmLimitBanner.innerHTML = `<span>Link request sent to @${escapeHTML(peerHandle)} — waiting for accept</span><button type="button" class="mini-pill-btn" disabled style="opacity:0.6;">Request Sent</button>`;
    } else {
      dmLimitBanner.innerHTML = `<span>Link preview: ${used}/${DM_REQUEST_LIMIT} msgs before accept</span><button type="button" class="mini-pill-btn" id="send-dm-link-btn">Request Link</button>`;
      $("send-dm-link-btn").addEventListener("click", () => sendLinkRequest(peerHandle));
    }
  }

  // SHARE (GC ONLY)
  shareRoomBtn.addEventListener("click", openShareModal);
  roomAddPeopleBtn.addEventListener("click", () => { roomMenuDrawer.classList.add("hidden"); openShareModal(); });
  closeShareModal.addEventListener("click", () => shareModal.classList.add("hidden"));
  function openShareModal() {
    if (!activeRoom || activeRoom.type === "dm") return;
    const expiresAt = Date.now() + INVITE_TTL;
    shareExpiryNote.textContent = `Key ${activeRoom.id} expires at ${new Date(expiresAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
    shareContactsList.innerHTML = `<div class="member-row"><span>Copy Room Key: <strong>${escapeHTML(activeRoom.id)}</strong></span><button type="button" id="copy-room-key-btn" class="mini-pill-btn">Copy</button></div><div class="member-row"><span>Drop Invite Card in Current Chat</span><button type="button" id="drop-invite-card-btn" class="mini-pill-btn">Send</button></div>`;
    $("copy-room-key-btn").addEventListener("click", () => { navigator.clipboard?.writeText(activeRoom.id).catch(() => {}); showToast(`Copied ${activeRoom.id}`); });
    $("drop-invite-card-btn").addEventListener("click", () => { const msg = { id: `inv-${Date.now()}`, sender: profile.username, role: isHost ? "owner" : "member", type: "invite", roomId: activeRoom.id, roomName: activeRoom.name, expiresAt, time: nowTime() }; pushMessage(msg); broadcast({ type: "chat", payload: msg }); shareModal.classList.add("hidden"); });
    shareModal.classList.remove("hidden");
  }

  // WATCH DOCK & DURATION-CHECKED SYNC
  toggleWatchBtn.addEventListener("click", () => { const open = watchDock.classList.toggle("hidden"); toggleWatchBtn.classList.toggle("active", !open); });
  filePicker.addEventListener("change", (e) => {
    const file = e.target.files[0]; if (!file) return;
    embedFrame.classList.add("hidden"); embedFrame.src = ""; videoPlaceholder.classList.add("hidden");
    localVideo.src = URL.createObjectURL(file); localVideo.classList.remove("hidden");
    localVideo.onloadedmetadata = () => { if (isHost) { hostDuration = localVideo.duration || 0; broadcast({ type: "media_meta", duration: hostDuration }); } };
    localVideo.play().catch(() => {});
  });
  loadUrlBtn.addEventListener("click", () => {
    const raw = urlInput.value.trim(); if (!raw) return;
    const ytMatch = raw.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
    videoPlaceholder.classList.add("hidden");
    if (ytMatch) { localVideo.classList.add("hidden"); localVideo.pause(); embedFrame.src = `https://www.youtube.com/embed/${ytMatch[1]}?autoplay=1&enablejsapi=1`; embedFrame.classList.remove("hidden"); }
    else { embedFrame.classList.add("hidden"); embedFrame.src = ""; localVideo.src = raw; localVideo.classList.remove("hidden"); localVideo.onloadedmetadata = () => { if (isHost) { hostDuration = localVideo.duration || 0; broadcast({ type: "media_meta", duration: hostDuration }); } }; }
    broadcast({ type: "media", url: raw });
  });
  syncNowBtn.addEventListener("click", () => {
    if (localVideo.classList.contains("hidden") || !Number.isFinite(localVideo.duration) || localVideo.duration <= 0) {
      syncStatusLine.textContent = "No recognized — load a matching movie file first"; syncStatusLine.classList.remove("hidden"); syncStatusLine.classList.add("error"); return;
    }
    if (!hostDuration || Math.abs(localVideo.duration - hostDuration) > 2) {
      syncStatusLine.textContent = "No recognized — movie length does not match"; syncStatusLine.classList.remove("hidden"); syncStatusLine.classList.add("error"); return;
    }
    localVideo.currentTime = hostTime;
    syncStatusLine.textContent = `Synced to ${Math.floor(hostTime)}s`; syncStatusLine.classList.remove("hidden"); syncStatusLine.classList.remove("error");
  });
  readyBtn.addEventListener("click", () => {
    const next = readyBtn.dataset.ready !== "true"; readyBtn.dataset.ready = next ? "true" : "false"; readyBtn.classList.toggle("is-ready", next); readyBtn.textContent = next ? "Ready" : "Not Ready";
    if (activeRoom) { const me = activeRoom.members.find((m) => m.handle === profile.handle); if (me) me.ready = next; saveJSON(STORAGE.ROOMS, rooms); renderMembersDrawer(); broadcast({ type: "ready", handle: profile.handle, ready: next }); }
  });
  localVideo.addEventListener("timeupdate", () => { if (isHost) { hostTime = localVideo.currentTime; hostDuration = localVideo.duration || hostDuration; broadcast({ type: "sync", time: hostTime, duration: hostDuration, paused: localVideo.paused }); } });

  // CHAT & STICKERS
  function renderPinnedBar() {
    if (!activeRoom || !activeRoom.pinned) { pinnedBar.classList.add("hidden"); return; }
    pinnedBar.classList.remove("hidden"); const p = activeRoom.pinned;
    pinnedPreview.innerHTML = p.type === "sticker" ? `<img src="${p.data}" class="pinned-thumb" alt="" /> Sticker from ${escapeHTML(p.sender)}` : `${escapeHTML(p.sender)}: ${escapeHTML(p.text || "")}`;
  }
  unpinBtn.addEventListener("click", () => { if (activeRoom) { activeRoom.pinned = null; saveJSON(STORAGE.ROOMS, rooms); renderPinnedBar(); } });
  function pushMessage(msg) { if (!activeRoom) return; activeRoom.messages.push(msg); activeRoom.lastTime = msg.time || nowTime(); saveJSON(STORAGE.ROOMS, rooms); renderMessages(); chatFeed.scrollTop = chatFeed.scrollHeight; }
  function renderMessages() {
    if (!activeRoom) return;
    if (!activeRoom.messages.length) { chatFeed.innerHTML = '<div class="system-pill">Welcome to Loopy. Tap <b>Watch</b> above to open the movie player.</div>'; return; }
    chatFeed.innerHTML = activeRoom.messages.map((m) => {
      if (m.type === "system") return `<div class="system-pill">${escapeHTML(m.text)}</div>`;
      const isMe = m.sender === profile.username;
      let body = "";
      if (m.type === "sticker") body = `<div class="sticker-msg-wrap"><img src="${m.data}" class="sticker-img" alt="Sticker" />${!isMe ? `<button type="button" class="sticker-save-pill" data-save-stk="${escapeHTML(m.id)}">Save</button>` : ""}</div>`;
      else if (m.type === "invite") { const expired = Date.now() > (m.expiresAt || 0); body = `<div class="invite-card"><div class="invite-card-top"><div class="invite-gc-pic">${escapeHTML((m.roomName || "R")[0])}</div><div><strong>${escapeHTML(m.roomName)}</strong><div class="status-text">Key: ${escapeHTML(m.roomId)}</div></div></div><button type="button" class="invite-join-btn ${expired ? "expired" : ""}" ${expired ? "disabled" : ""} data-join-invite="${escapeHTML(m.roomId)}">${expired ? "Expired" : "Join Room"}</button></div>`; }
      else body = `<div>${escapeHTML(m.text)}</div>`;
      return `<div class="msg-bubble ${isMe ? "me" : "other"} ${m.type === "sticker" ? "sticker-bubble" : ""}">${!isMe ? `<div class="msg-sender-row"><span class="msg-sender">${escapeHTML(m.sender)}</span>${m.role && m.role !== "member" ? `<span class="role-badge">${escapeHTML(m.role)}</span>` : ""}</div>` : ""}${body}<span class="msg-time">${escapeHTML(m.time || "")}</span><div class="msg-actions"><button type="button" class="msg-act-btn" data-pin-id="${escapeHTML(m.id)}">Pin</button>${isMe ? `<button type="button" class="msg-act-btn" data-del-id="${escapeHTML(m.id)}">Delete</button>` : ""}</div></div>`;
    }).join("");
    chatFeed.querySelectorAll("[data-pin-id]").forEach((b) => b.addEventListener("click", () => { const t = activeRoom.messages.find((x) => x.id === b.dataset.pinId); if (t) { activeRoom.pinned = t; saveJSON(STORAGE.ROOMS, rooms); renderPinnedBar(); } }));
    chatFeed.querySelectorAll("[data-del-id]").forEach((b) => b.addEventListener("click", () => { activeRoom.messages = activeRoom.messages.filter((x) => x.id !== b.dataset.delId); saveJSON(STORAGE.ROOMS, rooms); renderMessages(); }));
    chatFeed.querySelectorAll("[data-save-stk]").forEach((b) => b.addEventListener("click", () => { const t = activeRoom.messages.find((x) => x.id === b.dataset.saveStk); if (t && t.data) { stickers.unshift({ id: `stk-${Date.now()}`, data: t.data }); saveJSON(STORAGE.STICKERS, stickers); b.textContent = "Saved"; b.classList.add("saved"); renderStickers(); } }));
    chatFeed.querySelectorAll("[data-join-invite]").forEach((b) => b.addEventListener("click", () => openRoom(b.dataset.joinInvite)));
  }

  function sendTextMessage() {
    const text = msgInput.value.trim();
    if (!text || !activeRoom) return;

    if (activeRoom.type === "dm") {
      const peerHandle = activeRoom.peerHandle || "";
      if (blocked.includes(peerHandle)) {
        updateDmLimitBanner();
        return showToast(`@${peerHandle} is blocked`);
      }
      if (!isLinkedHandle(peerHandle)) {
        const used = dmLimits[activeRoom.id] || 0;
        if (used >= DM_REQUEST_LIMIT) {
          updateDmLimitBanner();
          return showToast("2-message request limit reached — accept link to continue");
        }
        dmLimits[activeRoom.id] = used + 1;
        saveJSON(STORAGE.DM_LIMITS, dmLimits);
        updateDmLimitBanner();
      }

      const msg = {
        id: `m-${Date.now()}`,
        sender: profile.username,
        senderHandle: profile.handle,
        role: "member",
        type: "text",
        text,
        time: nowTime()
      };
      msgInput.value = "";
      pushMessage(msg);
      sendToUserInbox(peerHandle, {
        type: "dm_chat",
        from: profile.handle,
        to: peerHandle,
        roomId: activeRoom.id,
        payload: msg
      });
      return;
    }

    const msg = {
      id: `m-${Date.now()}`,
      sender: profile.username,
      role: isHost ? "owner" : "member",
      type: "text",
      text,
      time: nowTime()
    };
    msgInput.value = "";
    pushMessage(msg);
    broadcast({ type: "chat", payload: msg });
  }
  sendBtn.addEventListener("click", sendTextMessage);
  msgInput.addEventListener("keydown", (e) => { if (e.key === "Enter") sendTextMessage(); });
  msgInput.addEventListener("input", () => {
    const now = Date.now();
    if (!activeRoom || !profile || now - lastTypingSent < 1200) return;
    lastTypingSent = now;
    if (activeRoom.type === "dm" && activeRoom.peerHandle) {
      sendToUserInbox(activeRoom.peerHandle, { type: "dm_typing", from: profile.handle, sender: profile.username, to: activeRoom.peerHandle });
    } else {
      broadcast({ type: "typing", sender: profile.username });
    }
  });

  stickerToggleBtn.addEventListener("click", () => { stickerDrawer.classList.toggle("hidden"); renderStickers(); });
  closeStickerBtn.addEventListener("click", () => stickerDrawer.classList.add("hidden"));
  stickerStudioToggle.addEventListener("click", () => stickerCreator.classList.toggle("hidden"));
  cancelCreatorBtn.addEventListener("click", () => stickerCreator.classList.add("hidden"));
  stickerFileInput.addEventListener("change", (e) => readFileAsDataURL(e.target.files[0], async (d) => {
    creatorImageData = await compressImage(d, 512, 0.8);
    drawStickerPreview();
  }));
  stickerCaptionInput.addEventListener("input", drawStickerPreview);
  function drawStickerPreview() {
    const ctx = stickerCanvas.getContext("2d"); ctx.clearRect(0, 0, 256, 256);
    const drawText = () => { const cap = stickerCaptionInput.value.trim(); if (!cap) return; ctx.font = "bold 28px sans-serif"; ctx.textAlign = "center"; ctx.lineWidth = 6; ctx.strokeStyle = "#000"; ctx.strokeText(cap, 128, 224); ctx.fillStyle = "#fff"; ctx.fillText(cap, 128, 224); };
    if (creatorImageData) { const img = new Image(); img.onload = () => { ctx.drawImage(img, 0, 0, 256, 256); drawText(); }; img.src = creatorImageData; }
    else { ctx.fillStyle = "#18232e"; ctx.fillRect(0, 0, 256, 256); drawText(); }
  }
  saveCreatedStickerBtn.addEventListener("click", () => { stickers.unshift({ id: `stk-${Date.now()}`, data: stickerCanvas.toDataURL("image/png") }); saveJSON(STORAGE.STICKERS, stickers); stickerCaptionInput.value = ""; creatorImageData = ""; stickerCreator.classList.add("hidden"); renderStickers(); showToast("Sticker saved"); });
  function renderStickers() {
    stickerGrid.innerHTML = stickers.length ? stickers.map((s) => `<div class="sticker-tile" data-send-stk="${escapeHTML(s.id)}"><img src="${s.data}" alt="Sticker" /><button type="button" class="sticker-del" data-del-stk="${escapeHTML(s.id)}">✕</button></div>`).join("") : `<div style="grid-column:1/-1;font-size:12px;color:var(--text-muted);text-align:center;padding:12px;">No stickers yet. Tap Create.</div>`;
    stickerGrid.querySelectorAll("[data-send-stk]").forEach((tile) => tile.addEventListener("click", (e) => { if (e.target.dataset.delStk) return; const s = stickers.find((x) => x.id === tile.dataset.sendStk); if (!s || !activeRoom) return; const msg = { id: `stkmsg-${Date.now()}`, sender: profile.username, role: isHost ? "owner" : "member", type: "sticker", data: s.data, time: nowTime() }; pushMessage(msg); if (activeRoom.type === "dm") sendToUserInbox(activeRoom.peerHandle, { type: "dm_chat", from: profile.handle, to: activeRoom.peerHandle, roomId: activeRoom.id, payload: msg }); else broadcast({ type: "chat", payload: msg }); stickerDrawer.classList.add("hidden"); }));
    stickerGrid.querySelectorAll("[data-del-stk]").forEach((btn) => btn.addEventListener("click", (e) => { e.stopPropagation(); stickers = stickers.filter((x) => x.id !== btn.dataset.delStk); saveJSON(STORAGE.STICKERS, stickers); renderStickers(); }));
  }

  // MOMENTS + APK-FRIENDLY HOLD TO DOWNLOAD
  function pruneStories() { const cutoff = Date.now() - STORY_TTL; stories = stories.filter((s) => s.createdAt > cutoff); saveJSON(STORAGE.STORIES, stories); }
  function renderStories() {
    pruneStories();
    const mine = stories.filter((s) => profile && s.handle === profile.handle);
    storyMineTitle.textContent = mine.length ? `My Moments (${mine.length})` : "My Moment";
    storyMineSub.textContent = mine.length ? "Tap New Drop to add another" : "Share a 24h photo or sticker drop";
    storyMineViewersBtn.classList.toggle("hidden", mine.length === 0);
    const grouped = new Map(); stories.forEach((s) => { if (!grouped.has(s.handle)) grouped.set(s.handle, []); grouped.get(s.handle).push(s); });
    const myInit = profile ? (profile.username[0] || "L").toUpperCase() : "L";
    const myTile = `<button type="button" class="story-item" id="tray-my-moment"><div class="story-ring ${mine.length ? "has-story" : ""}"><div class="story-avatar">${profile && profile.avatar ? `<img src="${profile.avatar}" class="avatar-preview" alt="" />` : escapeHTML(myInit)}</div><span class="story-plus-badge">+</span></div><span class="story-label">You</span></button>`;
    const otherTiles = [...grouped.entries()].filter(([h]) => !profile || h !== profile.handle).map(([h, items]) => `<button type="button" class="story-item" data-view-handle="${escapeHTML(h)}"><div class="story-ring has-story"><div class="story-avatar">${escapeHTML((items[0].author[0] || "U").toUpperCase())}</div></div><span class="story-label">${escapeHTML(items[0].author)}</span></button>`).join("");
    storiesTray.innerHTML = myTile + otherTiles;
    const myBtn = $("tray-my-moment"); if (myBtn) myBtn.addEventListener("click", () => mine.length ? openStoryViewer(mine) : openStoryCreator());
    storiesTray.querySelectorAll("[data-view-handle]").forEach((btn) => btn.addEventListener("click", () => openStoryViewer(grouped.get(btn.dataset.viewHandle) || [])));
    statusList.innerHTML = stories.length ? stories.map((s) => `<div class="inbox-row" data-view-story="${escapeHTML(s.id)}"><div class="row-avatar">${escapeHTML((s.author[0] || "M").toUpperCase())}</div><div class="row-body"><div class="row-top"><span class="row-title">${escapeHTML(s.author)}</span><span class="row-time">${escapeHTML(s.timeLabel)}</span></div><div class="row-sub">${escapeHTML(s.caption || "Photo drop")}</div></div></div>`).join("") : `<div class="system-pill">No active moments yet.</div>`;
    statusList.querySelectorAll("[data-view-story]").forEach((row) => row.addEventListener("click", () => { const s = stories.find((x) => x.id === row.dataset.viewStory); if (s) openStoryViewer([s]); }));
  }

  function openStoryCreator() { draftStoryImg = ""; draftStoryStickers = []; storyStageImg.classList.add("hidden"); storyCaptionInput.value = ""; storyStageCaption.textContent = ""; storyStageStickers.innerHTML = ""; storyStage.style.background = draftStoryBg; renderStoryStickerTray(); storyCreatorModal.classList.remove("hidden"); }
  storyMineAddBtn.addEventListener("click", openStoryCreator); openStoryCreatorBtn.addEventListener("click", openStoryCreator); closeStoryCreator.addEventListener("click", () => storyCreatorModal.classList.add("hidden"));
  document.querySelectorAll(".story-bg-dot").forEach((dot) => dot.addEventListener("click", () => { document.querySelectorAll(".story-bg-dot").forEach((d) => d.classList.remove("active")); dot.classList.add("active"); draftStoryBg = dot.dataset.bg; storyStage.style.background = draftStoryBg; }));
  storyPhotoInput.addEventListener("change", (e) => readFileAsDataURL(e.target.files[0], async (d) => {
    draftStoryImg = await compressImage(d, 720, 0.72);
    storyStageImg.src = draftStoryImg; storyStageImg.classList.remove("hidden");
  }));
  storyCaptionInput.addEventListener("input", () => { storyStageCaption.textContent = storyCaptionInput.value; });
  function renderStoryStickerTray() {
    const chips = ["Hype", "Watch", "LOL", "Loopy"];
    storyStickerTray.innerHTML = chips.map((l) => `<button type="button" class="story-sticker-chip" data-add-chip="${l}">${l}</button>`).join("") + stickers.slice(0, 6).map((s) => `<button type="button" class="story-sticker-chip" data-add-img="${escapeHTML(s.id)}"><img src="${s.data}" alt="" />Sticker</button>`).join("");
    storyStickerTray.querySelectorAll("[data-add-chip]").forEach((b) => b.addEventListener("click", () => addStoryStickerNode({ type: "pill", text: b.dataset.addChip })));
    storyStickerTray.querySelectorAll("[data-add-img]").forEach((b) => b.addEventListener("click", () => { const s = stickers.find((x) => x.id === b.dataset.addImg); if (s) addStoryStickerNode({ type: "img", data: s.data }); }));
  }
  function addStoryStickerNode(item) {
    const nodeData = { ...item, x: 50, y: 50 }; draftStoryStickers.push(nodeData);
    const el = document.createElement("div"); el.className = "story-sticker-node"; el.style.left = "50%"; el.style.top = "50%";
    el.innerHTML = item.type === "img" ? `<img src="${item.data}" alt="" /><button type="button" class="story-sticker-remove">✕</button>` : `<div class="story-sticker-pill">${escapeHTML(item.text)}</div><button type="button" class="story-sticker-remove">✕</button>`;
    el.querySelector(".story-sticker-remove").addEventListener("click", (e) => { e.stopPropagation(); draftStoryStickers = draftStoryStickers.filter((x) => x !== nodeData); el.remove(); });
    storyStageStickers.appendChild(el);
  }
  publishStoryBtn.addEventListener("click", () => {
    if (!draftStoryImg && !storyCaptionInput.value.trim()) return showToast("Add a photo or caption first");
    stories.unshift({ id: `st-${Date.now()}`, handle: profile.handle, author: profile.username, avatar: profile.avatar || "", bg: draftStoryBg, img: draftStoryImg, caption: storyCaptionInput.value.trim(), stickers: draftStoryStickers, viewers: [], createdAt: Date.now(), timeLabel: nowTime() });
    saveJSON(STORAGE.STORIES, stories); storyCreatorModal.classList.add("hidden"); renderStories(); showToast("Moment posted");
  });

  async function dataUrlToFile(dataUrl, filename) {
    const res = await fetch(dataUrl);
    const blob = await res.blob();
    return new File([blob], filename, { type: blob.type || "image/png" });
  }

  async function downloadMomentImage(story) {
    if (!story) return;
    const filename = `loopy-moment-${story.handle || "drop"}-${Date.now()}.png`;
    let dataUrl = story.img;
    if (!dataUrl) {
      const canvas = document.createElement("canvas");
      canvas.width = 720; canvas.height = 1280;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#18222d"; ctx.fillRect(0, 0, canvas.width, canvas.height);
      if (story.caption) { ctx.fillStyle = "#ffffff"; ctx.font = "bold 46px sans-serif"; ctx.textAlign = "center"; ctx.fillText(story.caption.slice(0, 36), canvas.width / 2, canvas.height / 2); }
      dataUrl = canvas.toDataURL("image/png");
    }
    try {
      const file = await dataUrlToFile(dataUrl, filename);
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: "Loopy Moment" });
        showToast("Moment shared/saved");
        return;
      }
      const url = URL.createObjectURL(file);
      const a = document.createElement("a");
      a.href = url; a.download = filename;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      showToast("Moment downloaded");
    } catch {
      const a = document.createElement("a");
      a.href = dataUrl; a.download = filename;
      document.body.appendChild(a); a.click(); a.remove();
      showToast("Moment saved");
    }
  }

  function bindMomentHold(targetEl, getStory) {
    const start = () => {
      holdTriggered = false; suppressNextTap = false; viewerPaused = true;
      if (storyHoldBadge) { storyHoldBadge.textContent = "Hold to save..."; storyHoldBadge.classList.remove("hidden"); }
      clearTimeout(holdTimer);
      holdTimer = setTimeout(() => {
        holdTriggered = true; suppressNextTap = true;
        if (storyHoldBadge) storyHoldBadge.textContent = "Saving moment...";
        downloadMomentImage(getStory());
      }, 550);
    };
    const end = () => {
      clearTimeout(holdTimer);
      if (storyHoldBadge) storyHoldBadge.classList.add("hidden");
      if (!holdTriggered) viewerPaused = false;
      setTimeout(() => { suppressNextTap = false; }, 180);
    };
    targetEl.addEventListener("pointerdown", start);
    targetEl.addEventListener("pointerup", end);
    targetEl.addEventListener("pointercancel", end);
    targetEl.addEventListener("pointerleave", end);
  }
  bindMomentHold(storyViewerStage, () => viewerQueue[viewerIndex]);

  function openStoryViewer(list) { if (!list.length) return; viewerQueue = list; viewerIndex = 0; viewerPaused = false; storyPauseBtn.textContent = "II"; storyViewer.classList.remove("hidden"); showCurrentStory(); }
  function showCurrentStory() {
    clearInterval(viewerTimer);
    const s = viewerQueue[viewerIndex]; if (!s) { storyViewer.classList.add("hidden"); return; }
    storyViewerAuthor.textContent = s.author; storyViewerTime.textContent = s.timeLabel;
    storyDeleteBtn.classList.toggle("hidden", !profile || s.handle !== profile.handle);
    if (s.avatar) { storyViewerAvatar.src = s.avatar; storyViewerAvatar.classList.remove("hidden"); } else storyViewerAvatar.classList.add("hidden");
    storyViewerStage.style.background = s.bg || "#05080c";
    storyViewerStage.querySelectorAll(".story-bg-img, .story-caption-overlay").forEach((n) => n.remove());
    if (s.img) { const img = document.createElement("img"); img.src = s.img; img.className = "story-bg-img"; storyViewerStage.appendChild(img); }
    if (s.caption) { const cap = document.createElement("div"); cap.className = "story-caption-overlay"; cap.textContent = s.caption; storyViewerStage.appendChild(cap); }
    storyProgressRow.innerHTML = viewerQueue.map((_, i) => `<div class="story-seg"><div class="story-seg-fill" id="seg-${i}" style="width:${i < viewerIndex ? 100 : 0}%"></div></div>`).join("");
    viewerProgress = 0;
    viewerTimer = setInterval(() => {
      if (viewerPaused) return;
      viewerProgress += 100;
      const fill = $(`seg-${viewerIndex}`); if (fill) fill.style.width = `${Math.min(100, (viewerProgress / STORY_DURATION_MS) * 100)}%`;
      if (viewerProgress >= STORY_DURATION_MS) { viewerIndex++; showCurrentStory(); }
    }, 100);
  }
  storyTapLeft.addEventListener("click", () => { if (!suppressNextTap && !holdTriggered) { viewerIndex = Math.max(0, viewerIndex - 1); showCurrentStory(); } });
  storyTapRight.addEventListener("click", () => { if (!suppressNextTap && !holdTriggered) { viewerIndex++; showCurrentStory(); } });
  storyPauseBtn.addEventListener("click", () => { viewerPaused = !viewerPaused; storyPauseBtn.textContent = viewerPaused ? "Play" : "II"; });
  storyDeleteBtn.addEventListener("click", () => { const s = viewerQueue[viewerIndex]; if (!s) return; stories = stories.filter((x) => x.id !== s.id); saveJSON(STORAGE.STORIES, stories); clearInterval(viewerTimer); storyViewer.classList.add("hidden"); renderStories(); showToast("Moment deleted"); });
  storyViewerClose.addEventListener("click", () => { clearInterval(viewerTimer); storyViewer.classList.add("hidden"); });
  storyMineViewersBtn.addEventListener("click", () => { const mine = stories.filter((s) => profile && s.handle === profile.handle); const all = mine.flatMap((s) => s.viewers || []); storyViewersList.innerHTML = all.length ? all.map((v) => `<div class="member-row"><span>${escapeHTML(v)}</span></div>`).join("") : `<div class="system-pill">No viewers yet</div>`; storyViewersSheet.classList.remove("hidden"); });
  closeViewersSheet.addEventListener("click", () => storyViewersSheet.classList.add("hidden"));
  document.querySelectorAll(".story-react-btn").forEach((b) => b.addEventListener("click", () => showToast(`Sent ${b.dataset.emoji}`)));
  storyReplySend.addEventListener("click", () => { const txt = storyReplyInput.value.trim(); if (!txt) return; storyReplyInput.value = ""; showToast("Reply sent"); });

  // SETTINGS
  if (blockHandleBtn) blockHandleBtn.addEventListener("click", () => { const v = blockHandleInput.value.trim(); if (!v) return showToast("Enter a @handle"); blockHandle(v); blockHandleInput.value = ""; });
  document.querySelectorAll(".accordion-head").forEach((h) => h.addEventListener("click", () => { const t = $(h.dataset.acc); if (!t) return; const hid = t.classList.toggle("hidden"); h.classList.toggle("open", !hid); }));
  function renderSettingsLists() {
    if (statFriends) statFriends.textContent = friends.length; if (statBlocked) statBlocked.textContent = blocked.length; if (statRooms) statRooms.textContent = rooms.filter((r) => r.type === "room").length;
    requestsSettingsBox.innerHTML = (linkRequests.incoming || []).length ? linkRequests.incoming.map((h) => `<div class="member-row"><span><strong>@${escapeHTML(h)}</strong></span><div style="display:flex;gap:5px;"><button type="button" class="mini-pill-btn" data-acc-req="${escapeHTML(h)}">Accept</button><button type="button" class="mini-pill-btn danger" data-dec-req="${escapeHTML(h)}">Decline</button></div></div>`).join("") : `<div class="status-text">No incoming link requests.</div>`;
    requestsSettingsBox.querySelectorAll("[data-acc-req]").forEach((b) => b.addEventListener("click", () => acceptLinkRequest(b.dataset.accReq)));
    requestsSettingsBox.querySelectorAll("[data-dec-req]").forEach((b) => b.addEventListener("click", () => declineLinkRequest(b.dataset.decReq)));
    friendsListBox.innerHTML = friends.length ? friends.map((f) => `<div class="member-row"><span><strong>@${escapeHTML(f)}</strong></span><div style="display:flex;gap:5px;"><button type="button" class="mini-pill-btn" data-friend-dm="${escapeHTML(f)}">DM</button><button type="button" class="mini-pill-btn" data-friend-unlink="${escapeHTML(f)}">Unlink</button><button type="button" class="mini-pill-btn danger" data-friend-block="${escapeHTML(f)}">Block</button></div></div>`).join("") : `<div class="status-text">No linked people yet.</div>`;
    friendsListBox.querySelectorAll("[data-friend-dm]").forEach((b) => b.addEventListener("click", () => openOrCreateDM(b.dataset.friendDm)));
    friendsListBox.querySelectorAll("[data-friend-unlink]").forEach((b) => b.addEventListener("click", () => { friends = friends.filter((x) => x !== b.dataset.friendUnlink); saveJSON(STORAGE.FRIENDS, friends); renderSettingsLists(); showToast(`Unlinked @${b.dataset.friendUnlink}`); }));
    friendsListBox.querySelectorAll("[data-friend-block]").forEach((b) => b.addEventListener("click", () => blockHandle(b.dataset.friendBlock)));
    blockedListBox.innerHTML = blocked.length ? blocked.map((b) => `<div class="member-row"><span><strong>@${escapeHTML(b)}</strong></span><button type="button" class="mini-pill-btn" data-unblock="${escapeHTML(b)}">Unblock</button></div>`).join("") : `<div class="status-text">No blocked accounts.</div>`;
    blockedListBox.querySelectorAll("[data-unblock]").forEach((b) => b.addEventListener("click", () => unblockHandle(b.dataset.unblock)));
  }

  // PEERJS
  function initInboxPeer() {
    if (typeof Peer === "undefined" || !profile) return;
    try {
      if (inboxPeer) inboxPeer.destroy();
      const safeHandle = normalizeHandle(profile.handle).replace(/[^a-z0-9_-]/g, "-");
      inboxPeer = new Peer(`loopy-inbox-${safeHandle}`);
      inboxPeer.on("connection", (conn) => setupConn(conn));
    } catch {}
  }
  function initPeer(roomId) {
    if (typeof Peer === "undefined") return;
    try {
      if (peer) peer.destroy();
      const safeId = roomId.toLowerCase().replace(/[^a-z0-9_-]/g, "-");
      const id = isHost ? `loopy-${safeId}` : undefined;
      peer = new Peer(id);
      peer.on("connection", (conn) => setupConn(conn));
      if (!isHost) peer.on("open", () => { const conn = peer.connect(`loopy-${safeId}`); setupConn(conn); });
    } catch {}
  }
  function setupConn(conn) { connections.set(conn.peer, conn); conn.on("data", (d) => handlePeerData(d)); conn.on("close", () => connections.delete(conn.peer)); }
  function broadcast(data) { connections.forEach((c) => { if (c.open) c.send(data); }); }

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && profile && (!inboxPeer || inboxPeer.disconnected || inboxPeer.destroyed)) {
      initInboxPeer();
    }
  });

  function showTypingBanner(senderName) {
    typingIndicator.textContent = `${senderName} is typing...`;
    typingIndicator.classList.remove("hidden");
    clearTimeout(typingTimeout);
    typingTimeout = setTimeout(() => typingIndicator.classList.add("hidden"), 2000);
  }

  function handlePeerData(data) {
    if (!data || !data.type) return;

    if (data.type === "chat" && data.payload) {
      pushMessage(data.payload);
      if (document.hidden && data.payload.sender !== profile.username) {
        fireNotification(activeRoom ? activeRoom.name : "Loopy", `${data.payload.sender}: ${data.payload.text || "Sent a message"}`);
      }
    } else if (data.type === "dm_chat" && data.payload && profile && data.to === profile.handle) {
      const senderHandle = normalizeHandle(data.from);
      if (blocked.includes(senderHandle)) return;
      const targetRoomId = dmRoomId(profile.handle, senderHandle);
      let dm = rooms.find((r) => r.id === targetRoomId);
      if (!dm) {
        dm = {
          id: targetRoomId,
          name: `@${senderHandle}`,
          type: "dm",
          peerHandle: senderHandle,
          avatar: "",
          owner: profile.handle,
          admins: [],
          adminsCanAccept: false,
          members: [
            { handle: profile.handle, name: profile.username, role: "member", ready: false },
            { handle: senderHandle, name: `@${senderHandle}`, role: "member", ready: false }
          ],
          requests: [],
          messages: [],
          pinned: null,
          lastTime: data.payload.time || nowTime()
        };
        rooms.unshift(dm);
      }
      dm.messages.push(data.payload);
      dm.lastTime = data.payload.time || nowTime();
      saveJSON(STORAGE.ROOMS, rooms);
      if (activeRoom && activeRoom.id === targetRoomId) {
        typingIndicator.classList.add("hidden");
        renderMessages();
        chatFeed.scrollTop = chatFeed.scrollHeight;
      } else {
        renderAllHome();
        showToast(`New DM from @${senderHandle}`);
      }
      if (document.hidden || !activeRoom || activeRoom.id !== targetRoomId) {
        fireNotification(`@${senderHandle}`, data.payload.type === "sticker" ? "Sent a sticker" : (data.payload.text || "New message"));
      }
    } else if (data.type === "dm_typing" && profile && data.to === profile.handle) {
      const senderHandle = normalizeHandle(data.from);
      if (activeRoom && activeRoom.type === "dm" && activeRoom.peerHandle === senderHandle) {
        showTypingBanner(data.sender || `@${senderHandle}`);
      }
    } else if (data.type === "link_request" && data.from && profile && data.to === profile.handle && !blocked.includes(data.from)) {
      if (!linkRequests.incoming.includes(data.from)) {
        linkRequests.incoming.unshift(data.from);
        saveJSON(STORAGE.LINK_REQUESTS, linkRequests);
        renderRequestBanner();
        renderSettingsLists();
        showToast(`Link request from @${data.from}`);
        fireNotification("New Link Request", `@${data.from} wants to link with you on Loopy`);
      }
    } else if (data.type === "link_accepted" && data.from && profile && data.to === profile.handle) {
      addFriendHandle(data.from);
      renderSettingsLists();
      if (activeRoom && activeRoom.type === "dm" && activeRoom.peerHandle === data.from) {
        updateDmLimitBanner();
      }
      showToast(`@${data.from} accepted your link request!`);
      fireNotification("Link Accepted", `@${data.from} accepted your link request`);
    } else if (data.type === "typing") {
      showTypingBanner(data.sender);
    } else if ((data.type === "sync" || data.type === "media_meta") && !isHost) {
      hostTime = data.time || hostTime;
      hostDuration = data.duration || hostDuration;
    } else if (data.type === "ready" && activeRoom) {
      const m = activeRoom.members.find((x) => x.handle === data.handle);
      if (m) m.ready = data.ready;
      renderMembersDrawer();
    }
  }

  // BOOT
  (async () => {
    rooms = await dbGet(STORAGE.ROOMS, rooms);
    stickers = await dbGet(STORAGE.STICKERS, stickers);
    stories = await dbGet(STORAGE.STORIES, stories);
    applyTheme();
    refreshGeneratedKey();
    if (profile) {
      ensureSeedRooms();
      syncProfileUI();
      initInboxPeer();
      requestNotificationPermission();
      showScreen(homeScreen);
      renderAllHome();
    } else {
      showScreen(setupScreen);
    }
  })();
})();

/* Loopy v2.0.0 — Per-Account Namespaced IndexedDB, Profile Edit, Account Switching, P2P Watch Sync Only */
(() => {
  "use strict";

  const BASE = {
    ACCOUNTS: "loopy_accounts_v2",
    ACTIVE_HANDLE: "loopy_active_handle_v2",
    THEME: "loopy_theme_v2",
    ACCENT: "loopy_accent_v2"
  };

  // Helper to isolate all data per account handle so chats never leak
  function acctKey(kind, handle) {
    const h = normalizeHandle(handle || (profile && profile.handle) || "guest");
    return `loopy_${kind}_${h}_v2`;
  }

  const STORY_TTL = 24 * 60 * 60 * 1000;
  const INVITE_TTL = 2 * 60 * 60 * 1000;
  const STORY_DURATION_MS = 5000;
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

  // Room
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
  const roomMenuDrawer = $("room-menu-drawer");
  const closeRoomMenuBtn = $("close-room-menu-btn");
  const roomAddPeopleBtn = $("room-add-people-btn");
  const roomAvatarChangeInput = $("room-avatar-change-input");
  const leaveGcBtn = $("leave-gc-btn");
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
  const storyCreatorModal = $("story-creator-modal");
  const closeStoryCreator = $("close-story-creator");
  const storyStage = $("story-stage");
  const storyStageImg = $("story-stage-img");
  const storyStageCaption = $("story-stage-caption");
  const storyPhotoInput = $("story-photo-input");
  const storyCaptionInput = $("story-caption-input");
  const publishStoryBtn = $("publish-story-btn");
  const storyViewer = $("story-viewer");
  const storyViewerAuthor = $("story-viewer-author");
  const storyViewerTime = $("story-viewer-time");
  const storyViewerClose = $("story-viewer-close");
  const storyViewerStage = $("story-viewer-stage");

  // State
  let accounts = loadJSON(BASE.ACCOUNTS, {});
  let activeHandle = localStorage.getItem(BASE.ACTIVE_HANDLE) || "";
  let profile = activeHandle && accounts[activeHandle] ? accounts[activeHandle] : null;
  let rooms = [];
  let stickers = [];
  let stories = [];
  let friends = [];
  let blocked = [];
  let activeTab = "chats";
  let activeRoom = null;
  let pendingAvatarData = "";
  let pendingRoomPicData = "";
  let pendingKeyAccepted = false;
  let creatorImageData = "";
  let draftStoryImg = "";

  // PeerJS (STRICTLY FOR WATCH DOCK MOVIE SYNC)
  let peer = null;
  let connections = new Map();
  let isHost = false;
  let hostTime = 0;
  let hostDuration = 0;

  // IndexedDB
  const DB_NAME = "loopy_db_v2";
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

  function loadJSON(key, fallback) {
    try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; } catch { return fallback; }
  }
  function saveJSON(key, val) {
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
  function normalizeHandle(raw) {
    return String(raw || "").trim().replace(/^@+/, "").toLowerCase().replace(/[^a-z0-9_]/g, "_");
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
    [setupScreen, homeScreen, appScreen, settingsScreen].forEach((s) => s && s.classList.remove("active"));
    if (el) el.classList.add("active");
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
    el.style.cssText = "position:fixed;bottom:84px;left:50%;transform:translateX(-50%);z-index:120;";
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1800);
  }

  // LOAD / SAVE ACCOUNT-ISOLATED DATA
  async function loadAccountData(handle) {
    rooms = await dbGet(acctKey("rooms", handle), []);
    stickers = await dbGet(acctKey("stickers", handle), []);
    stories = await dbGet(acctKey("stories", handle), []);
    friends = loadJSON(acctKey("friends", handle), []);
    blocked = loadJSON(acctKey("blocked", handle), []);
    ensureSeedRooms();
  }
  function saveRooms() { if (profile) dbSet(acctKey("rooms", profile.handle), rooms); }
  function saveStickers() { if (profile) dbSet(acctKey("stickers", profile.handle), stickers); }
  function saveStories() { if (profile) dbSet(acctKey("stories", profile.handle), stories); }
  function saveFriends() { if (profile) saveJSON(acctKey("friends", profile.handle), friends); }
  function saveBlocked() { if (profile) saveJSON(acctKey("blocked", profile.handle), blocked); }

  function ensureSeedRooms() {
    if (rooms.length === 0 && profile) {
      rooms = [{
        id: "LOOP-88",
        name: "Movie Night GC",
        type: "room",
        avatar: "",
        owner: profile.handle,
        members: [{ handle: profile.handle, name: profile.username, role: "owner", ready: false }],
        messages: [{ id: "sys-1", sender: "System", type: "system", text: "Welcome to Loopy. Tap Watch above to sync a movie.", time: nowTime() }],
        lastTime: nowTime()
      }];
      saveRooms();
    }
  }

  // THEME
  function applyTheme() {
    const mode = localStorage.getItem(BASE.THEME) || "dark";
    const accent = localStorage.getItem(BASE.ACCENT) || "emerald";
    document.body.classList.remove("theme-system", "theme-dark", "theme-light");
    document.body.classList.add(`theme-${mode}`);
    document.body.setAttribute("data-accent", accent);
    if (themeModeSelect) themeModeSelect.value = mode;
  }
  if (themeModeSelect) themeModeSelect.addEventListener("change", () => { localStorage.setItem(BASE.THEME, themeModeSelect.value); applyTheme(); });

  // SETUP & LOGIN
  function refreshGeneratedKey() { if (generatedKeyInput) generatedKeyInput.value = genCode("KEY"); setKeyAccepted(false); }
  function setKeyAccepted(flag) {
    pendingKeyAccepted = flag;
    if (!acceptKeyBtn) return;
    acceptKeyBtn.dataset.accepted = flag ? "true" : "false";
    if (keyStatusHint) keyStatusHint.textContent = flag ? "Key accepted — password is optional" : "Accept key or enter a password";
    if (pwReqLabel) pwReqLabel.textContent = flag ? "(optional)" : "(required unless key accepted)";
  }
  if (regenKeyBtn) regenKeyBtn.addEventListener("click", refreshGeneratedKey);
  if (acceptKeyBtn) acceptKeyBtn.addEventListener("click", () => setKeyAccepted(!pendingKeyAccepted));
  if (setupAvatarInput) setupAvatarInput.addEventListener("change", (e) => readFileAsDataURL(e.target.files[0], async (d) => {
    pendingAvatarData = await compressImage(d, 360, 0.78);
    if (setupAvatarPreview) { setupAvatarPreview.src = pendingAvatarData; setupAvatarPreview.classList.remove("hidden"); }
    if (setupAvatarPlaceholder) setupAvatarPlaceholder.classList.add("hidden");
  }));

  if (finishSetupBtn) finishSetupBtn.addEventListener("click", async () => {
    const username = (usernameInput.value || "").trim();
    const handle = normalizeHandle(username);
    const keyVal = (generatedKeyInput.value || "").trim();
    const password = (passwordInput.value || "").trim();
    if (!handle) return showToast("Enter your name");
    const existing = accounts[handle];
    if (existing) {
      const ok = (pendingKeyAccepted && existing.key === keyVal) || (existing.password && password === existing.password);
      if (!ok) return showToast("Wrong key or password for this account");
      profile = { ...existing, avatar: pendingAvatarData || existing.avatar || "" };
    } else {
      if (!pendingKeyAccepted && password.length < 3) return showToast("Accept key or set a password");
      profile = { username, handle, key: keyVal, password, avatar: pendingAvatarData || "", createdAt: Date.now() };
    }
    accounts[handle] = profile;
    saveJSON(BASE.ACCOUNTS, accounts);
    localStorage.setItem(BASE.ACTIVE_HANDLE, handle);
    activeHandle = handle;
    await loadAccountData(handle);
    syncProfileUI();
    showScreen(homeScreen);
    renderAllHome();
  });

  function syncProfileUI() {
    if (!profile) return;
    const init = (profile.username[0] || "L").toUpperCase();
    if (homeUserInitial) homeUserInitial.textContent = init;
    if (settingsAvatarInitial) settingsAvatarInitial.textContent = init;
    if (settingsUsernameLabel) settingsUsernameLabel.textContent = `${profile.username} (@${profile.handle})`;
    if (settingsKeyLabel) settingsKeyLabel.textContent = profile.key ? `Key: ${profile.key}` : "Password protected";
    const showImg = !!profile.avatar;
    [homeUserAvatar, settingsAvatarImg].forEach((img) => { if (img) { if (showImg) img.src = profile.avatar; img.classList.toggle("hidden", !showImg); } });
    [homeUserInitial, settingsAvatarInitial].forEach((el) => { if (el) el.classList.toggle("hidden", showImg); });
  }

  async function updateAvatar(dataUrl) {
    if (!profile) return;
    profile.avatar = await compressImage(dataUrl, 360, 0.78);
    accounts[profile.handle] = profile;
    saveJSON(BASE.ACCOUNTS, accounts);
    syncProfileUI();
    renderStories();
  }
  if (homeAvatarInput) homeAvatarInput.addEventListener("change", (e) => readFileAsDataURL(e.target.files[0], updateAvatar));
  if (settingsAvatarInput) settingsAvatarInput.addEventListener("change", (e) => readFileAsDataURL(e.target.files[0], updateAvatar));

  // INJECT EDIT NAME + SWITCH ACCOUNT CONTROLS IN SETTINGS
  function renderAccountControls() {
    if (!settingsScreen || $("loopy-account-tools")) return;
    const card = document.createElement("div");
    card.id = "loopy-account-tools";
    card.className = "settings-card";
    card.style.flexDirection = "column";
    card.style.alignItems = "stretch";
    card.innerHTML = `
      <strong style="font-size:15px;">Account & Switcher</strong>
      <div style="display:flex;gap:8px;margin-top:6px;">
        <input id="edit-display-name-input" type="text" placeholder="Change display name" style="flex:1;" />
        <button type="button" id="save-display-name-btn" class="btn-primary">Save</button>
      </div>
      <div id="saved-accounts-list" style="display:flex;flex-direction:column;gap:6px;margin-top:8px;"></div>
      <button type="button" id="signout-new-account-btn" class="mini-pill-btn danger" style="margin-top:6px;">Sign Out / Add New Account</button>
    `;
    settingsScreen.appendChild(card);

    $("save-display-name-btn").addEventListener("click", () => {
      const next = $("edit-display-name-input").value.trim();
      if (!next || !profile) return;
      profile.username = next;
      accounts[profile.handle] = profile;
      saveJSON(BASE.ACCOUNTS, accounts);
      syncProfileUI();
      showToast("Name updated");
    });

    $("signout-new-account-btn").addEventListener("click", () => {
      localStorage.removeItem(BASE.ACTIVE_HANDLE);
      activeHandle = "";
      profile = null;
      rooms = []; stickers = []; stories = [];
      refreshGeneratedKey();
      showScreen(setupScreen);
    });
  }

  function refreshSavedAccountsUI() {
    const box = $("saved-accounts-list");
    if (!box) return;
    const list = Object.values(accounts);
    box.innerHTML = list.map((a) => `
      <div class="member-row" style="margin:0;">
        <span><strong>${escapeHTML(a.username)}</strong> <small style="color:var(--text-muted)">@${escapeHTML(a.handle)}</small></span>
        <button type="button" class="mini-pill-btn" data-switch-acct="${escapeHTML(a.handle)}" ${profile && a.handle === profile.handle ? "disabled style='opacity:0.5'" : ""}>
          ${profile && a.handle === profile.handle ? "Active" : "Switch"}
        </button>
      </div>
    `).join("");
    box.querySelectorAll("[data-switch-acct]").forEach((btn) => btn.addEventListener("click", async () => {
      const h = btn.dataset.switchAcct;
      if (!accounts[h]) return;
      profile = accounts[h];
      activeHandle = h;
      localStorage.setItem(BASE.ACTIVE_HANDLE, h);
      await loadAccountData(h);
      syncProfileUI();
      renderSettingsLists();
      refreshSavedAccountsUI();
      showScreen(homeScreen);
      renderAllHome();
    }));
  }

  // NAV
  document.querySelectorAll(".nav-tab").forEach((tab) => tab.addEventListener("click", () => {
    activeTab = tab.dataset.tab;
    document.querySelectorAll(".nav-tab").forEach((t) => t.classList.toggle("active", t === tab));
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === `tab-${activeTab}`));
    if (activeTab === "status") renderStories();
  }));
  if (homeMenuBtn) homeMenuBtn.addEventListener("click", (e) => { e.stopPropagation(); homeMenuDrawer.classList.toggle("hidden"); });
  if (menuAccountBtn) menuAccountBtn.addEventListener("click", () => {
    homeMenuDrawer.classList.add("hidden");
    renderAccountControls();
    renderSettingsLists();
    refreshSavedAccountsUI();
    showScreen(settingsScreen);
  });
  if (settingsBackBtn) settingsBackBtn.addEventListener("click", () => { showScreen(homeScreen); renderAllHome(); });
  if (menuCreateRoomBtn) menuCreateRoomBtn.addEventListener("click", () => { homeMenuDrawer.classList.add("hidden"); openCreateRoomModal(); });
  if (newRoomQuickBtn) newRoomQuickBtn.addEventListener("click", openCreateRoomModal);
  if (createRoomBtn) createRoomBtn.addEventListener("click", openCreateRoomModal);
  if (menuJoinCodeBtn) menuJoinCodeBtn.addEventListener("click", () => { homeMenuDrawer.classList.add("hidden"); joinRoomModal.classList.remove("hidden"); });
  if (joinRoomBtn) joinRoomBtn.addEventListener("click", () => joinRoomModal.classList.remove("hidden"));
  if (menuResetProfileBtn) menuResetProfileBtn.addEventListener("click", () => {
    homeMenuDrawer.classList.add("hidden");
    localStorage.removeItem(BASE.ACTIVE_HANDLE);
    profile = null; activeHandle = ""; rooms = [];
    refreshGeneratedKey();
    showScreen(setupScreen);
  });

  // HOME LISTS
  function renderAllHome() { renderChatsList(); renderRoomsList(); renderStories(); }
  function renderInboxRow(r) {
    const last = r.messages[r.messages.length - 1];
    const sub = last ? (last.type === "sticker" ? "Sticker" : `${last.sender}: ${last.text}`) : `Room key: ${r.id}`;
    return `<div class="inbox-row" data-open-room="${escapeHTML(r.id)}"><div class="row-avatar">${r.avatar ? `<img src="${r.avatar}" alt="" />` : escapeHTML((r.name[0] || "R").toUpperCase())}</div><div class="row-body"><div class="row-top"><span class="row-title">${escapeHTML(r.name)}</span><span class="row-time">${escapeHTML(r.lastTime || "")}</span></div><div class="row-sub">${escapeHTML(sub)}</div></div></div>`;
  }
  function renderChatsList(filter = "") {
    if (!chatsList) return;
    const list = rooms.filter((r) => !filter || r.name.toLowerCase().includes(filter));
    chatsList.innerHTML = list.length ? list.map(renderInboxRow).join("") : `<div class="system-pill">No rooms yet.</div>`;
    chatsList.querySelectorAll("[data-open-room]").forEach((el) => el.addEventListener("click", () => openRoom(el.dataset.openRoom)));
  }
  function renderRoomsList(filter = "") {
    if (!roomsList) return;
    const list = rooms.filter((r) => r.type === "room" && (!filter || r.name.toLowerCase().includes(filter)));
    roomsList.innerHTML = list.length ? list.map(renderInboxRow).join("") : `<div class="system-pill">No rooms yet.</div>`;
    roomsList.querySelectorAll("[data-open-room]").forEach((el) => el.addEventListener("click", () => openRoom(el.dataset.openRoom)));
  }

  // ROOMS
  function openCreateRoomModal() { pendingRoomPicData = ""; createRoomModal.classList.remove("hidden"); }
  if (closeCreateModal) closeCreateModal.addEventListener("click", () => createRoomModal.classList.add("hidden"));
  if (closeJoinModal) closeJoinModal.addEventListener("click", () => joinRoomModal.classList.add("hidden"));
  if (roomPicInput) roomPicInput.addEventListener("change", (e) => readFileAsDataURL(e.target.files[0], async (d) => {
    pendingRoomPicData = await compressImage(d, 480, 0.75);
    if (roomPicPreview) { roomPicPreview.src = pendingRoomPicData; roomPicPreview.classList.remove("hidden"); }
    if (roomPicPlaceholder) roomPicPlaceholder.classList.add("hidden");
  }));
  if (confirmCreateRoom) confirmCreateRoom.addEventListener("click", () => {
    const name = (newRoomName.value || "").trim() || "Watch Room";
    const id = genCode("LOOP");
    rooms.unshift({ id, name, type: "room", avatar: pendingRoomPicData || "", owner: profile.handle, members: [{ handle: profile.handle, name: profile.username, role: "owner", ready: false }], messages: [{ id: `sys-${Date.now()}`, sender: "System", type: "system", text: `Room key: ${id}`, time: nowTime() }], lastTime: nowTime() });
    saveRooms(); createRoomModal.classList.add("hidden"); renderAllHome(); openRoom(id);
  });
  if (confirmJoinRoom) confirmJoinRoom.addEventListener("click", () => {
    const code = (joinKeyInput.value || "").trim().toUpperCase();
    if (!code) return showToast("Enter a room key");
    if (!rooms.find((r) => r.id === code)) {
      rooms.unshift({ id: code, name: `Room ${code}`, type: "room", avatar: "", owner: "remote-host", members: [{ handle: profile.handle, name: profile.username, role: "member", ready: false }], messages: [{ id: `sys-${Date.now()}`, sender: "System", type: "system", text: `Joined room ${code}`, time: nowTime() }], lastTime: nowTime() });
      saveRooms();
    }
    joinRoomModal.classList.add("hidden"); joinKeyInput.value = ""; openRoom(code);
  });

  function openRoom(roomId) {
    activeRoom = rooms.find((r) => r.id === roomId);
    if (!activeRoom) return;
    showScreen(appScreen);
    if (gcTitle) gcTitle.textContent = activeRoom.name;
    if (gcStatus) gcStatus.textContent = `Room: ${activeRoom.id}`;
    isHost = activeRoom.owner === profile.handle;
    if (syncNowBtn) syncNowBtn.classList.toggle("hidden", isHost);
    renderMessages();
    initWatchPeer(activeRoom.id);
  }
  if (backToHomeBtn) backToHomeBtn.addEventListener("click", () => { showScreen(homeScreen); renderAllHome(); });
  if (leaveGcBtn) leaveGcBtn.addEventListener("click", () => { showScreen(homeScreen); renderAllHome(); });
  if (toggleWatchBtn) toggleWatchBtn.addEventListener("click", () => watchDock.classList.toggle("hidden"));

  // MESSAGES (Local until Supabase is wired)
  function pushMessage(msg) {
    if (!activeRoom) return;
    activeRoom.messages.push(msg);
    activeRoom.lastTime = msg.time || nowTime();
    saveRooms();
    renderMessages();
    if (chatFeed) chatFeed.scrollTop = chatFeed.scrollHeight;
  }
  function renderMessages() {
    if (!activeRoom || !chatFeed) return;
    chatFeed.innerHTML = activeRoom.messages.map((m) => {
      if (m.type === "system") return `<div class="system-pill">${escapeHTML(m.text)}</div>`;
      const isMe = m.sender === profile.username;
      const body = m.type === "sticker" ? `<img src="${m.data}" class="sticker-img" alt="Sticker" />` : `<div>${escapeHTML(m.text)}</div>`;
      return `<div class="msg-bubble ${isMe ? "me" : "other"}">${body}<span class="msg-time">${escapeHTML(m.time || "")}</span></div>`;
    }).join("");
  }
  function sendMessage() {
    const text = (msgInput.value || "").trim();
    if (!text || !activeRoom) return;
    msgInput.value = "";
    pushMessage({ id: `m-${Date.now()}`, sender: profile.username, type: "text", text, time: nowTime() });
  }
  if (sendBtn) sendBtn.addEventListener("click", sendMessage);
  if (msgInput) msgInput.addEventListener("keydown", (e) => { if (e.key === "Enter") sendMessage(); });

  // STORIES
  function pruneStories() {
    const cutoff = Date.now() - STORY_TTL;
    stories = stories.filter((s) => s.createdAt > cutoff);
    saveStories();
  }
  function renderStories() {
    pruneStories();
    if (!statusList) return;
    statusList.innerHTML = stories.length ? stories.map((s) => `<div class="inbox-row" data-view-story="${escapeHTML(s.id)}"><div class="row-avatar">${escapeHTML((s.author[0] || "M").toUpperCase())}</div><div class="row-body"><div class="row-top"><span class="row-title">${escapeHTML(s.author)}</span><span class="row-time">${escapeHTML(s.timeLabel)}</span></div><div class="row-sub">${escapeHTML(s.caption || "Photo drop")}</div></div></div>`).join("") : `<div class="system-pill">No moments yet.</div>`;
  }
  if (openStoryCreatorBtn) openStoryCreatorBtn.addEventListener("click", () => storyCreatorModal.classList.remove("hidden"));
  if (closeStoryCreator) closeStoryCreator.addEventListener("click", () => storyCreatorModal.classList.add("hidden"));
  if (storyPhotoInput) storyPhotoInput.addEventListener("change", (e) => readFileAsDataURL(e.target.files[0], async (d) => {
    draftStoryImg = await compressImage(d, 720, 0.72);
    if (storyStageImg) { storyStageImg.src = draftStoryImg; storyStageImg.classList.remove("hidden"); }
  }));
  if (publishStoryBtn) publishStoryBtn.addEventListener("click", () => {
    if (!draftStoryImg && !(storyCaptionInput.value || "").trim()) return showToast("Add a photo or caption");
    stories.unshift({ id: `st-${Date.now()}`, handle: profile.handle, author: profile.username, img: draftStoryImg, caption: (storyCaptionInput.value || "").trim(), createdAt: Date.now(), timeLabel: nowTime() });
    saveStories(); draftStoryImg = ""; storyCreatorModal.classList.add("hidden"); renderStories();
  });

  // SETTINGS STATS
  function renderSettingsLists() {
    if (statFriends) statFriends.textContent = friends.length;
    if (statBlocked) statBlocked.textContent = blocked.length;
    if (statRooms) statRooms.textContent = rooms.filter((r) => r.type === "room").length;
  }

  // PEERJS — STRICTLY FOR WATCH DOCK MOVIE SYNC
  function initWatchPeer(roomId) {
    if (typeof Peer === "undefined") return;
    try {
      if (peer) peer.destroy();
      const safeId = roomId.toLowerCase().replace(/[^a-z0-9_-]/g, "-");
      peer = new Peer(isHost ? `loopy-watch-${safeId}` : undefined);
      peer.on("connection", (conn) => {
        connections.set(conn.peer, conn);
        conn.on("data", (d) => {
          if (d && (d.type === "sync" || d.type === "media_meta") && !isHost) {
            hostTime = d.time || hostTime;
            hostDuration = d.duration || hostDuration;
          }
        });
        conn.on("close", () => connections.delete(conn.peer));
      });
      if (!isHost) peer.on("open", () => {
        const conn = peer.connect(`loopy-watch-${safeId}`);
        connections.set(conn.peer, conn);
      });
    } catch {}
  }
  function broadcastWatch(data) { connections.forEach((c) => { if (c.open) c.send(data); }); }
  if (localVideo) localVideo.addEventListener("timeupdate", () => {
    if (isHost) {
      hostTime = localVideo.currentTime;
      hostDuration = localVideo.duration || hostDuration;
      broadcastWatch({ type: "sync", time: hostTime, duration: hostDuration, paused: localVideo.paused });
    }
  });
  if (syncNowBtn) syncNowBtn.addEventListener("click", () => {
    if (!localVideo || localVideo.classList.contains("hidden") || !hostDuration) return showToast("Load matching video first");
    localVideo.currentTime = hostTime;
    showToast(`Synced to ${Math.floor(hostTime)}s`);
  });

  // BOOT
  (async () => {
    applyTheme();
    refreshGeneratedKey();
    if (profile) {
      await loadAccountData(profile.handle);
      syncProfileUI();
      showScreen(homeScreen);
      renderAllHome();
    } else {
      showScreen(setupScreen);
    }
  })();
})();

(() => {
  "use strict";

  const BASE = {
    ACCOUNTS: "loopy_accounts_v2",
    ACTIVE_HANDLE: "loopy_active_handle_v2",
    THEME: "loopy_theme_v2"
  };

  const STORY_TTL = 24 * 60 * 60 * 1000;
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
  const homeAvatarInput = $("home-avatar-input");
  const newRoomQuickBtn = $("new-room-quick-btn");
  const homeMenuBtn = $("home-menu-btn");
  const homeMenuDrawer = $("home-menu-drawer");
  const menuAccountBtn = $("menu-account-btn");
  const menuCreateRoomBtn = $("menu-create-room-btn");
  const menuJoinCodeBtn = $("menu-join-code-btn");
  const menuResetProfileBtn = $("menu-reset-profile-btn");
  const searchInput = $("search-input");
  const chatsList = $("chats-list");
  const chatsNewBtn = $("chats-new-btn");
  const momentsList = $("moments-list");
  const momentMineTitle = $("moment-mine-title");
  const momentMineSub = $("moment-mine-sub");
  const openStoryCreatorBtn = $("open-story-creator-btn");
  const createRoomBtn = $("create-room-btn");
  const joinRoomBtn = $("join-room-btn");
  const roomsList = $("rooms-list");

  // Room
  const backToHomeBtn = $("back-to-home-btn");
  const gcAvatarImg = $("gc-avatar-img");
  const gcAvatar = $("gc-avatar");
  const gcTitle = $("gc-title");
  const gcStatus = $("gc-status");
  const toggleWatchBtn = $("toggle-watch-btn");
  const roomMenuBtn = $("room-menu-btn");
  const roomMenuDrawer = $("room-menu-drawer");
  const copyRoomKeyBtn = $("copy-room-key-btn");
  const leaveGcBtn = $("leave-gc-btn");
  const watchDock = $("watch-dock");
  const localVideo = $("local-video");
  const embedFrame = $("embed-frame");
  const videoPlaceholder = $("video-placeholder");
  const filePicker = $("file-picker");
  const urlInput = $("url-input");
  const loadUrlBtn = $("load-url-btn");
  const syncNowBtn = $("sync-now-btn");
  const chatFeed = $("chat-feed");
  const stickerDrawer = $("sticker-drawer");
  const stickerToggleBtn = $("sticker-toggle-btn");
  const closeStickerBtn = $("close-sticker-btn");
  const stickerFileInput = $("sticker-file-input");
  const stickerCaptionInput = $("sticker-caption-input");
  const saveCreatedStickerBtn = $("save-created-sticker-btn");
  const stickerGrid = $("sticker-grid");
  const msgInput = $("msg-input");
  const sendBtn = $("send-btn");

  // Settings
  const settingsBackBtn = $("settings-back-btn");
  const settingsAvatarInput = $("settings-avatar-input");
  const settingsAvatarImg = $("settings-avatar-img");
  const settingsAvatarInitial = $("settings-avatar-initial");
  const settingsUsernameLabel = $("settings-username-label");
  const settingsKeyLabel = $("settings-key-label");
  const editDisplayNameInput = $("edit-display-name-input");
  const saveDisplayNameBtn = $("save-display-name-btn");
  const themeModeSelect = $("theme-mode-select");
  const savedAccountsList = $("saved-accounts-list");
  const signoutNewAccountBtn = $("signout-new-account-btn");
  const statRooms = $("stat-rooms");
  const statStickers = $("stat-stickers");
  const statMoments = $("stat-moments");

  // Modals
  const createRoomModal = $("create-room-modal");
  const newRoomName = $("new-room-name");
  const closeCreateModal = $("close-create-modal");
  const confirmCreateRoom = $("confirm-create-room");
  const joinRoomModal = $("join-room-modal");
  const joinKeyInput = $("join-key-input");
  const closeJoinModal = $("close-join-modal");
  const confirmJoinRoom = $("confirm-join-room");
  const storyCreatorModal = $("story-creator-modal");
  const storyPhotoInput = $("story-photo-input");
  const storyStageImg = $("story-stage-img");
  const storyCaptionInput = $("story-caption-input");
  const closeStoryCreator = $("close-story-creator");
  const publishStoryBtn = $("publish-story-btn");

  // State
  let accounts = loadJSON(BASE.ACCOUNTS, {});
  let activeHandle = localStorage.getItem(BASE.ACTIVE_HANDLE) || "";
  let profile = activeHandle && accounts[activeHandle] ? accounts[activeHandle] : null;
  let rooms = [];
  let stickers = [];
  let stories = [];
  let activeRoom = null;
  let pendingAvatarData = "";
  let pendingKeyAccepted = false;
  let draftStoryImg = "";
  let pendingStickerData = "";

  // PeerJS (STRICTLY Watch Dock movie sync)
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
          if (!req.result.objectStoreNames.contains(DB_STORE)) {
            req.result.createObjectStore(DB_STORE);
          }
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
        const req = db.transaction(DB_STORE, "readonly").objectStore(DB_STORE).get(key);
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
    try { db.transaction(DB_STORE, "readwrite").objectStore(DB_STORE).put(val, key); } catch {}
  }

  function loadJSON(key, fallback) {
    try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; } catch { return fallback; }
  }
  function saveJSON(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
  }
  function normalizeHandle(raw) {
    return String(raw || "").trim().replace(/^@+/, "").toLowerCase().replace(/[^a-z0-9_]/g, "_");
  }
  function acctKey(kind, handle) {
    return `loopy_${kind}_${normalizeHandle(handle || (profile && profile.handle) || "guest")}_v2`;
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
  function escapeHTML(str) {
    return String(str || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function showScreen(el) {
    [setupScreen, homeScreen, appScreen, settingsScreen].forEach((s) => s.classList.remove("active"));
    el.classList.add("active");
    homeMenuDrawer.classList.add("hidden");
    roomMenuDrawer.classList.add("hidden");
  }
  function showToast(msg) {
    const el = document.createElement("div");
    el.className = "system-pill";
    el.style.cssText = "position:fixed;bottom:84px;left:50%;transform:translateX(-50%);z-index:120;";
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1800);
  }
  function readFileAsDataURL(file, cb) {
    if (!file) return;
    const r = new FileReader();
    r.onload = () => cb(String(r.result || ""));
    r.readAsDataURL(file);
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
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });
  }

  // ACCOUNT-ISOLATED DATA
  async function loadAccountData(handle) {
    rooms = await dbGet(acctKey("rooms", handle), []);
    stickers = await dbGet(acctKey("stickers", handle), []);
    stories = await dbGet(acctKey("stories", handle), []);
    if (rooms.length === 0) {
      rooms = [{
        id: "LOOP-88",
        name: "Movie Night GC",
        type: "room",
        owner: handle,
        messages: [{ id: "sys-1", sender: "System", type: "system", text: "Tap Watch above to load a movie and sync with friends.", time: nowTime() }],
        lastTime: nowTime()
      }];
      dbSet(acctKey("rooms", handle), rooms);
    }
  }
  function saveRooms() { if (profile) dbSet(acctKey("rooms", profile.handle), rooms); }
  function saveStickers() { if (profile) dbSet(acctKey("stickers", profile.handle), stickers); }
  function saveStories() { if (profile) dbSet(acctKey("stories", profile.handle), stories); }

  // THEME
  function applyTheme() {
    const mode = localStorage.getItem(BASE.THEME) || "dark";
    document.body.classList.remove("theme-dark", "theme-light");
    document.body.classList.add(`theme-${mode}`);
    themeModeSelect.value = mode;
  }
  themeModeSelect.addEventListener("change", () => {
    localStorage.setItem(BASE.THEME, themeModeSelect.value);
    applyTheme();
  });

  // SETUP
  function refreshKey() {
    generatedKeyInput.value = genCode("KEY");
    setKeyAccepted(false);
  }
  function setKeyAccepted(flag) {
    pendingKeyAccepted = flag;
    acceptKeyBtn.dataset.accepted = flag ? "true" : "false";
    acceptKeyBtn.classList.toggle("accepted", flag);
    keyStatusHint.textContent = flag ? "Key accepted — password is optional" : "Tap ✓ to accept key, or set a password below";
    pwReqLabel.textContent = flag ? "(optional)" : "(required unless key accepted)";
  }
  regenKeyBtn.addEventListener("click", refreshKey);
  acceptKeyBtn.addEventListener("click", () => setKeyAccepted(!pendingKeyAccepted));
  setupAvatarInput.addEventListener("change", (e) => readFileAsDataURL(e.target.files[0], async (d) => {
    pendingAvatarData = await compressImage(d, 360, 0.78);
    setupAvatarPreview.src = pendingAvatarData;
    setupAvatarPreview.classList.remove("hidden");
    setupAvatarPlaceholder.classList.add("hidden");
  }));

  finishSetupBtn.addEventListener("click", async () => {
    const username = usernameInput.value.trim();
    const handle = normalizeHandle(username);
    const keyVal = generatedKeyInput.value.trim();
    const password = passwordInput.value.trim();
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
    renderAllHome();
    showScreen(homeScreen);
  });

  function syncProfileUI() {
    if (!profile) return;
    const init = (profile.username[0] || "L").toUpperCase();
    homeUserInitial.textContent = init;
    settingsAvatarInitial.textContent = init;
    settingsUsernameLabel.textContent = `${profile.username} (@${profile.handle})`;
    settingsKeyLabel.textContent = profile.key ? `Key: ${profile.key}` : "Password protected";
    editDisplayNameInput.value = profile.username;
    const hasImg = !!profile.avatar;
    [homeUserAvatar, settingsAvatarImg].forEach((img) => {
      if (hasImg) img.src = profile.avatar;
      img.classList.toggle("hidden", !hasImg);
    });
    [homeUserInitial, settingsAvatarInitial].forEach((el) => el.classList.toggle("hidden", hasImg));
  }

  async function updateAvatar(dataUrl) {
    if (!profile) return;
    profile.avatar = await compressImage(dataUrl, 360, 0.78);
    accounts[profile.handle] = profile;
    saveJSON(BASE.ACCOUNTS, accounts);
    syncProfileUI();
  }
  homeAvatarInput.addEventListener("change", (e) => readFileAsDataURL(e.target.files[0], updateAvatar));
  settingsAvatarInput.addEventListener("change", (e) => readFileAsDataURL(e.target.files[0], updateAvatar));

  // NAV & TABS
  document.querySelectorAll(".nav-tab").forEach((tab) => tab.addEventListener("click", () => {
    const target = tab.dataset.tab;
    document.querySelectorAll(".nav-tab").forEach((t) => t.classList.toggle("active", t === tab));
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === `tab-${target}`));
    if (target === "moments") renderMoments();
  }));

  homeMenuBtn.addEventListener("click", (e) => { e.stopPropagation(); homeMenuDrawer.classList.toggle("hidden"); });
  document.addEventListener("click", (e) => {
    if (!homeMenuDrawer.contains(e.target) && e.target !== homeMenuBtn) homeMenuDrawer.classList.add("hidden");
    if (!roomMenuDrawer.contains(e.target) && e.target !== roomMenuBtn) roomMenuDrawer.classList.add("hidden");
  });

  menuAccountBtn.addEventListener("click", () => { renderSettings(); showScreen(settingsScreen); });
  settingsBackBtn.addEventListener("click", () => { renderAllHome(); showScreen(homeScreen); });
  menuCreateRoomBtn.addEventListener("click", () => createRoomModal.classList.remove("hidden"));
  newRoomQuickBtn.addEventListener("click", () => createRoomModal.classList.remove("hidden"));
  chatsNewBtn.addEventListener("click", () => createRoomModal.classList.remove("hidden"));
  createRoomBtn.addEventListener("click", () => createRoomModal.classList.remove("hidden"));
  menuJoinCodeBtn.addEventListener("click", () => joinRoomModal.classList.remove("hidden"));
  joinRoomBtn.addEventListener("click", () => joinRoomModal.classList.remove("hidden"));

  function signOut() {
    localStorage.removeItem(BASE.ACTIVE_HANDLE);
    profile = null;
    activeHandle = "";
    rooms = [];
    stickers = [];
    stories = [];
    pendingAvatarData = "";
    usernameInput.value = "";
    passwordInput.value = "";
    refreshKey();
    showScreen(setupScreen);
  }
  menuResetProfileBtn.addEventListener("click", signOut);
  signoutNewAccountBtn.addEventListener("click", signOut);

  // SEARCH & LISTS
  searchInput.addEventListener("input", () => {
    renderChats();
    renderRooms();
  });

  function rowHTML(r) {
    const last = r.messages[r.messages.length - 1];
    const sub = last ? (last.type === "sticker" ? "Sticker" : `${last.sender}: ${last.text}`) : `Key: ${r.id}`;
    return `
      <div class="inbox-row clickable" data-open-room="${escapeHTML(r.id)}">
        <div class="avatar-circle sm">${escapeHTML((r.name[0] || "R").toUpperCase())}</div>
        <div class="row-body">
          <div class="row-top">
            <span class="row-title">${escapeHTML(r.name)}</span>
            <span class="row-time">${escapeHTML(r.lastTime || "")}</span>
          </div>
          <div class="row-sub">${escapeHTML(sub)}</div>
        </div>
      </div>`;
  }

  function renderChats() {
    const q = searchInput.value.trim().toLowerCase();
    const list = rooms.filter((r) => !q || r.name.toLowerCase().includes(q) || r.id.toLowerCase().includes(q));
    chatsList.innerHTML = list.length ? list.map(rowHTML).join("") : `<div class="system-pill">No chats yet.</div>`;
    chatsList.querySelectorAll("[data-open-room]").forEach((el) => el.addEventListener("click", () => openRoom(el.dataset.openRoom)));
  }

  function renderRooms() {
    const q = searchInput.value.trim().toLowerCase();
    const list = rooms.filter((r) => r.type === "room" && (!q || r.name.toLowerCase().includes(q) || r.id.toLowerCase().includes(q)));
    roomsList.innerHTML = list.length ? list.map(rowHTML).join("") : `<div class="system-pill">No rooms yet.</div>`;
    roomsList.querySelectorAll("[data-open-room]").forEach((el) => el.addEventListener("click", () => openRoom(el.dataset.openRoom)));
  }

  function renderMoments() {
    stories = stories.filter((s) => Date.now() - s.createdAt < STORY_TTL);
    saveStories();
    const mine = stories.filter((s) => profile && s.handle === profile.handle);
    momentMineTitle.textContent = mine.length ? `My Moments (${mine.length})` : "My Moment";
    momentMineSub.textContent = mine.length ? "Expires after 24 hours" : "Share a 24h photo or text drop";
    momentsList.innerHTML = stories.length ? stories.map((s) => `
      <div class="inbox-row">
        <div class="avatar-circle sm">${escapeHTML((s.author[0] || "M").toUpperCase())}</div>
        <div class="row-body">
          <div class="row-top">
            <span class="row-title">${escapeHTML(s.author)}</span>
            <span class="row-time">${escapeHTML(s.timeLabel)}</span>
          </div>
          <div class="row-sub">${escapeHTML(s.caption || "Photo drop")}</div>
        </div>
      </div>`).join("") : `<div class="system-pill">No active moments yet.</div>`;
  }

  function renderAllHome() {
    renderChats();
    renderRooms();
    renderMoments();
  }

  // CREATE / JOIN ROOM
  closeCreateModal.addEventListener("click", () => createRoomModal.classList.add("hidden"));
  confirmCreateRoom.addEventListener("click", () => {
    const name = newRoomName.value.trim() || "Watch Room";
    const id = genCode("LOOP");
    rooms.unshift({
      id,
      name,
      type: "room",
      owner: profile.handle,
      messages: [{ id: `sys-${Date.now()}`, sender: "System", type: "system", text: `Room key: ${id}`, time: nowTime() }],
      lastTime: nowTime()
    });
    saveRooms();
    newRoomName.value = "";
    createRoomModal.classList.add("hidden");
    renderAllHome();
    openRoom(id);
  });

  closeJoinModal.addEventListener("click", () => joinRoomModal.classList.add("hidden"));
  confirmJoinRoom.addEventListener("click", () => {
    const code = joinKeyInput.value.trim().toUpperCase();
    if (!code) return showToast("Enter a room key");
    if (!rooms.find((r) => r.id === code)) {
      rooms.unshift({
        id: code,
        name: `Room ${code}`,
        type: "room",
        owner: "remote-host",
        messages: [{ id: `sys-${Date.now()}`, sender: "System", type: "system", text: `Joined room ${code}`, time: nowTime() }],
        lastTime: nowTime()
      });
      saveRooms();
    }
    joinKeyInput.value = "";
    joinRoomModal.classList.add("hidden");
    openRoom(code);
  });

  // OPEN ROOM
  function openRoom(roomId) {
    activeRoom = rooms.find((r) => r.id === roomId);
    if (!activeRoom) return;
    gcTitle.textContent = activeRoom.name;
    gcStatus.textContent = `Room: ${activeRoom.id}`;
    gcAvatar.textContent = (activeRoom.name[0] || "R").toUpperCase();
    isHost = activeRoom.owner === profile.handle;
    syncNowBtn.classList.toggle("hidden", isHost);
    stickerDrawer.classList.add("hidden");
    renderMessages();
    initWatchPeer(activeRoom.id);
    showScreen(appScreen);
  }
  backToHomeBtn.addEventListener("click", () => { renderAllHome(); showScreen(homeScreen); });
  leaveGcBtn.addEventListener("click", () => { renderAllHome(); showScreen(homeScreen); });
  roomMenuBtn.addEventListener("click", (e) => { e.stopPropagation(); roomMenuDrawer.classList.toggle("hidden"); });
  copyRoomKeyBtn.addEventListener("click", () => {
    if (activeRoom) navigator.clipboard?.writeText(activeRoom.id).catch(() => {});
    roomMenuDrawer.classList.add("hidden");
    showToast("Room key copied");
  });
  toggleWatchBtn.addEventListener("click", () => watchDock.classList.toggle("hidden"));

  // MESSAGES & STICKERS
  function pushMessage(msg) {
    if (!activeRoom) return;
    activeRoom.messages.push(msg);
    activeRoom.lastTime = msg.time || nowTime();
    saveRooms();
    renderMessages();
    chatFeed.scrollTop = chatFeed.scrollHeight;
  }
  function renderMessages() {
    if (!activeRoom) return;
    chatFeed.innerHTML = activeRoom.messages.map((m) => {
      if (m.type === "system") return `<div class="system-pill">${escapeHTML(m.text)}</div>`;
      const isMe = m.sender === profile.username;
      const body = m.type === "sticker"
        ? `<img src="${m.data}" class="sticker-img" alt="Sticker" />`
        : `<div>${escapeHTML(m.text)}</div>`;
      return `<div class="msg-bubble ${isMe ? "me" : ""}">${body}<span class="msg-time">${escapeHTML(m.time || "")}</span></div>`;
    }).join("");
  }
  function sendMessage() {
    const text = msgInput.value.trim();
    if (!text || !activeRoom) return;
    msgInput.value = "";
    pushMessage({ id: `m-${Date.now()}`, sender: profile.username, type: "text", text, time: nowTime() });
  }
  sendBtn.addEventListener("click", sendMessage);
  msgInput.addEventListener("keydown", (e) => { if (e.key === "Enter") sendMessage(); });

  stickerToggleBtn.addEventListener("click", () => {
    stickerDrawer.classList.toggle("hidden");
    renderStickers();
  });
  closeStickerBtn.addEventListener("click", () => stickerDrawer.classList.add("hidden"));
  stickerFileInput.addEventListener("change", (e) => readFileAsDataURL(e.target.files[0], async (d) => {
    pendingStickerData = await compressImage(d, 400, 0.8);
    showToast("Sticker image ready");
  }));
  saveCreatedStickerBtn.addEventListener("click", () => {
    const cap = stickerCaptionInput.value.trim();
    if (!pendingStickerData && !cap) return showToast("Pick an image or type a caption");
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext("2d");
    const finish = () => {
      if (cap) {
        ctx.font = "bold 28px sans-serif";
        ctx.textAlign = "center";
        ctx.lineWidth = 6;
        ctx.strokeStyle = "#000";
        ctx.strokeText(cap, 128, 224);
        ctx.fillStyle = "#fff";
        ctx.fillText(cap, 128, 224);
      }
      stickers.unshift({ id: `stk-${Date.now()}`, data: canvas.toDataURL("image/png") });
      saveStickers();
      pendingStickerData = "";
      stickerCaptionInput.value = "";
      renderStickers();
      showToast("Sticker saved");
    };
    if (pendingStickerData) {
      const img = new Image();
      img.onload = () => { ctx.drawImage(img, 0, 0, 256, 256); finish(); };
      img.src = pendingStickerData;
    } else {
      ctx.fillStyle = "#1a252c";
      ctx.fillRect(0, 0, 256, 256);
      finish();
    }
  });
  function renderStickers() {
    stickerGrid.innerHTML = stickers.length
      ? stickers.map((s) => `<div class="sticker-tile" data-send-stk="${escapeHTML(s.id)}"><img src="${s.data}" alt="Sticker" /></div>`).join("")
      : `<div class="muted small" style="grid-column:1/-1;text-align:center;padding:8px;">No stickers yet</div>`;
    stickerGrid.querySelectorAll("[data-send-stk]").forEach((tile) => tile.addEventListener("click", () => {
      const s = stickers.find((x) => x.id === tile.dataset.sendStk);
      if (!s || !activeRoom) return;
      pushMessage({ id: `sm-${Date.now()}`, sender: profile.username, type: "sticker", data: s.data, time: nowTime() });
      stickerDrawer.classList.add("hidden");
    }));
  }

  // MOMENTS CREATOR
  openStoryCreatorBtn.addEventListener("click", () => storyCreatorModal.classList.remove("hidden"));
  closeStoryCreator.addEventListener("click", () => storyCreatorModal.classList.add("hidden"));
  storyPhotoInput.addEventListener("change", (e) => readFileAsDataURL(e.target.files[0], async (d) => {
    draftStoryImg = await compressImage(d, 720, 0.72);
    storyStageImg.src = draftStoryImg;
    storyStageImg.classList.remove("hidden");
  }));
  publishStoryBtn.addEventListener("click", () => {
    const caption = storyCaptionInput.value.trim();
    if (!draftStoryImg && !caption) return showToast("Add a photo or caption");
    stories.unshift({ id: `st-${Date.now()}`, handle: profile.handle, author: profile.username, img: draftStoryImg, caption, createdAt: Date.now(), timeLabel: nowTime() });
    saveStories();
    draftStoryImg = "";
    storyStageImg.classList.add("hidden");
    storyCaptionInput.value = "";
    storyCreatorModal.classList.add("hidden");
    renderMoments();
    showToast("Moment posted");
  });

  // SETTINGS & ACCOUNT SWITCHER
  saveDisplayNameBtn.addEventListener("click", () => {
    const next = editDisplayNameInput.value.trim();
    if (!next || !profile) return;
    profile.username = next;
    accounts[profile.handle] = profile;
    saveJSON(BASE.ACCOUNTS, accounts);
    syncProfileUI();
    showToast("Name updated");
  });

  function renderSettings() {
    syncProfileUI();
    statRooms.textContent = rooms.length;
    statStickers.textContent = stickers.length;
    statMoments.textContent = stories.length;
    const list = Object.values(accounts);
    savedAccountsList.innerHTML = list.map((a) => `
      <div class="inbox-row" style="padding:10px 12px;">
        <div class="avatar-circle sm">${escapeHTML((a.username[0] || "U").toUpperCase())}</div>
        <div class="row-body">
          <div class="row-title">${escapeHTML(a.username)}</div>
          <div class="row-sub">@${escapeHTML(a.handle)}</div>
        </div>
        <button type="button" class="mini-pill" data-switch="${escapeHTML(a.handle)}" ${profile && a.handle === profile.handle ? "disabled style='opacity:0.5'" : ""}>
          ${profile && a.handle === profile.handle ? "Active" : "Switch"}
        </button>
      </div>`).join("");
    savedAccountsList.querySelectorAll("[data-switch]").forEach((btn) => btn.addEventListener("click", async () => {
      const h = btn.dataset.switch;
      if (!accounts[h]) return;
      profile = accounts[h];
      activeHandle = h;
      localStorage.setItem(BASE.ACTIVE_HANDLE, h);
      await loadAccountData(h);
      renderSettings();
      renderAllHome();
      showScreen(homeScreen);
      showToast(`Switched to @${h}`);
    }));
  }

  // WATCH DOCK — PeerJS strictly for movie playback sync
  filePicker.addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    embedFrame.classList.add("hidden");
    videoPlaceholder.classList.add("hidden");
    localVideo.src = URL.createObjectURL(file);
    localVideo.classList.remove("hidden");
    localVideo.play().catch(() => {});
  });
  loadUrlBtn.addEventListener("click", () => {
    const raw = urlInput.value.trim();
    if (!raw) return;
    const yt = raw.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
    videoPlaceholder.classList.add("hidden");
    if (yt) {
      localVideo.classList.add("hidden");
      embedFrame.src = `https://www.youtube.com/embed/${yt[1]}?autoplay=1`;
      embedFrame.classList.remove("hidden");
    } else {
      embedFrame.classList.add("hidden");
      localVideo.src = raw;
      localVideo.classList.remove("hidden");
    }
  });
  function initWatchPeer(roomId) {
    if (typeof Peer === "undefined") return;
    try {
      if (peer) peer.destroy();
      const safeId = roomId.toLowerCase().replace(/[^a-z0-9_-]/g, "-");
      peer = new Peer(isHost ? `loopy-watch-${safeId}` : undefined);
      peer.on("connection", (conn) => {
        connections.set(conn.peer, conn);
        conn.on("data", (d) => {
          if (d && d.type === "sync" && !isHost) {
            hostTime = d.time || 0;
            hostDuration = d.duration || 0;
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
  localVideo.addEventListener("timeupdate", () => {
    if (isHost) {
      connections.forEach((c) => {
        if (c.open) c.send({ type: "sync", time: localVideo.currentTime, duration: localVideo.duration || 0 });
      });
    }
  });
  syncNowBtn.addEventListener("click", () => {
    if (localVideo.classList.contains("hidden") || !hostDuration) return showToast("Load the matching video first");
    localVideo.currentTime = hostTime;
    showToast(`Synced to ${Math.floor(hostTime)}s`);
  });

  // BOOT
  (async () => {
    applyTheme();
    refreshKey();
    if (profile) {
      await loadAccountData(profile.handle);
      syncProfileUI();
      renderAllHome();
      showScreen(homeScreen);
    } else {
      showScreen(setupScreen);
    }
  })();
})();

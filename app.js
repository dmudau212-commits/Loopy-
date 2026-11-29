// State
let currentUser = "";
let currentRoom = "";
let currentGcName = "";

// Memory management trackers
let activeBlobUrl = null;
let activeMediaState = {
  type: null, // "local" | "youtube" | "url"
  src: "",
  savedTime: 0
};

const MAX_MESSAGES_PER_ROOM = 100;
const MAX_STORED_ROOMS = 5;
const ROOM_INDEX_KEY = "loopy_room_index";
const PROFILE_KEY = "loopy_last_profile";

// DOM Elements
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
const toggleWatchBtn = document.getElementById("toggle-watch-btn");
const leaveGcBtn = document.getElementById("leave-gc-btn");
const watchDock = document.getElementById("watch-dock");

const filePicker = document.getElementById("file-picker");
const urlInput = document.getElementById("url-input");
const loadUrlBtn = document.getElementById("load-url-btn");
const readyBtn = document.getElementById("ready-btn");

const localVideo = document.getElementById("local-video");
const embedFrame = document.getElementById("embed-frame");
const videoPlaceholder = document.getElementById("video-placeholder");

const chatFeed = document.getElementById("chat-feed");
const msgInput = document.getElementById("msg-input");
const sendBtn = document.getElementById("send-btn");

// --- MEMORY HELPERS ---

// Free blob URLs and stop active video/iframe decoders to release phone RAM
function releaseMediaMemory({ keepBlobRef = false } = {}) {
  try {
    if (!localVideo.paused) {
      localVideo.pause();
    }
    localVideo.removeAttribute("src");
    localVideo.load();
  } catch (_) {}

  embedFrame.src = "";
  embedFrame.classList.add("hidden");
  localVideo.classList.add("hidden");
  videoPlaceholder.classList.remove("hidden");

  if (!keepBlobRef && activeBlobUrl) {
    URL.revokeObjectURL(activeBlobUrl);
    activeBlobUrl = null;
  }

  if (!keepBlobRef) {
    activeMediaState = { type: null, src: "", savedTime: 0 };
  }
}

// Keep localStorage bounded to the 5 most recent rooms so old chats don't pile up
function registerRoomInIndex(roomCode) {
  let index = JSON.parse(localStorage.getItem(ROOM_INDEX_KEY) || "[]");
  index = index.filter((code) => code !== roomCode);
  index.unshift(roomCode);

  while (index.length > MAX_STORED_ROOMS) {
    const oldestRoom = index.pop();
    localStorage.removeItem(`loopy_chat_${oldestRoom}`);
  }

  localStorage.setItem(ROOM_INDEX_KEY, JSON.stringify(index));
}

function saveLastProfile() {
  localStorage.setItem(
    PROFILE_KEY,
    JSON.stringify({
      username: currentUser.replace(/^@+/, ""),
      gcName: currentGcName
    })
  );
}

function restoreLastProfile() {
  try {
    const saved = JSON.parse(localStorage.getItem(PROFILE_KEY) || "null");
    if (!saved) return;
    if (saved.username) usernameInput.value = saved.username;
    if (saved.gcName) gcNameInput.value = saved.gcName;
  } catch (_) {}
}

// --- ROOM & AUTH ---

function generateRoomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "LOOP-";
  for (let i = 0; i < 4; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  roomCodeInput.value = code;
}

genCodeBtn.addEventListener("click", generateRoomCode);
generateRoomCode();
restoreLastProfile();

// Log On to GC
enterGcBtn.addEventListener("click", () => {
  const rawUser = usernameInput.value.trim().replace(/^@+/, "");
  if (!rawUser) {
    usernameInput.focus();
    return;
  }

  currentUser = "@" + rawUser;
  currentGcName = gcNameInput.value.trim() || "Loopy GC";
  currentRoom = (roomCodeInput.value.trim() || "LOOP-0001").toUpperCase();

  saveLastProfile();
  registerRoomInIndex(currentRoom);

  gcTitle.textContent = currentGcName;
  gcAvatar.textContent = currentGcName.charAt(0).toUpperCase();
  gcStatus.textContent = `${currentUser} • Room: ${currentRoom}`;

  chatFeed.innerHTML =
    '<div class="system-pill">Welcome to the GC! Tap <b>🎬 Watch</b> above to open the movie player.</div>';

  authScreen.classList.remove("active");
  appScreen.classList.add("active");

  loadSavedMessages();
  addSystemMessage(`${currentUser} logged on to ${currentRoom}`);
});

// Leave GC & Free Memory
leaveGcBtn.addEventListener("click", () => {
  releaseMediaMemory({ keepBlobRef: false });
  filePicker.value = "";
  urlInput.value = "";

  // Reset watch dock & ready state
  watchDock.classList.add("hidden");
  toggleWatchBtn.classList.remove("active");
  readyBtn.setAttribute("data-ready", "false");
  readyBtn.classList.remove("is-ready");
  readyBtn.textContent = "⏳ Not Ready";

  // Clear DOM chat nodes from memory
  chatFeed.innerHTML = "";

  appScreen.classList.remove("active");
  authScreen.classList.add("active");
});

// Toggle Split-Screen Watch Dock (unloads decoder when hidden, restores when reopened)
toggleWatchBtn.addEventListener("click", () => {
  const willHide = !watchDock.classList.contains("hidden");

  if (willHide) {
    // Save playback timestamp and pause/unload heavy stream while chat-only
    if (activeMediaState.type === "local" || activeMediaState.type === "url") {
      activeMediaState.savedTime = localVideo.currentTime || 0;
      localVideo.pause();
    }
    if (activeMediaState.type === "youtube") {
      embedFrame.src = "";
    }
    watchDock.classList.add("hidden");
    toggleWatchBtn.classList.remove("active");
  } else {
    watchDock.classList.remove("hidden");
    toggleWatchBtn.classList.add("active");

    // Restore active stream if one was loaded before hiding
    if (activeMediaState.type === "youtube" && activeMediaState.src) {
      videoPlaceholder.classList.add("hidden");
      embedFrame.classList.remove("hidden");
      embedFrame.src = activeMediaState.src;
    } else if (
      (activeMediaState.type === "local" || activeMediaState.type === "url") &&
      activeMediaState.src
    ) {
      videoPlaceholder.classList.add("hidden");
      localVideo.classList.remove("hidden");
      if (localVideo.src !== activeMediaState.src) {
        localVideo.src = activeMediaState.src;
        localVideo.currentTime = activeMediaState.savedTime || 0;
      }
    }
  }
});

// --- MEDIA LOADING ---

// Load Local Phone Video File (Revokes previous file blob from RAM first)
filePicker.addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file) return;

  releaseMediaMemory({ keepBlobRef: false });

  activeBlobUrl = URL.createObjectURL(file);
  activeMediaState = {
    type: "local",
    src: activeBlobUrl,
    savedTime: 0
  };

  videoPlaceholder.classList.add("hidden");
  localVideo.classList.remove("hidden");
  localVideo.src = activeBlobUrl;
  localVideo.load();

  addSystemMessage(`${currentUser} loaded local file: ${file.name}`);
});

// Load YouTube or Direct MP4 Link
loadUrlBtn.addEventListener("click", () => {
  const url = urlInput.value.trim();
  if (!url) return;

  releaseMediaMemory({ keepBlobRef: false });
  filePicker.value = "";

  const ytMatch = url.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/
  );

  videoPlaceholder.classList.add("hidden");

  if (ytMatch) {
    const embedUrl = `https://www.youtube.com/embed/${ytMatch[1]}?playsinline=1`;
    activeMediaState = {
      type: "youtube",
      src: embedUrl,
      savedTime: 0
    };
    embedFrame.classList.remove("hidden");
    embedFrame.src = embedUrl;
    addSystemMessage(`${currentUser} queued a YouTube video`);
  } else {
    activeMediaState = {
      type: "url",
      src: url,
      savedTime: 0
    };
    localVideo.classList.remove("hidden");
    localVideo.src = url;
    localVideo.load();
    addSystemMessage(`${currentUser} queued a video link`);
  }

  urlInput.value = "";
});

// Ready / Pre-Cache Status Toggle
readyBtn.addEventListener("click", () => {
  const isReady = readyBtn.getAttribute("data-ready") === "true";
  const nextState = !isReady;

  readyBtn.setAttribute("data-ready", String(nextState));
  readyBtn.classList.toggle("is-ready", nextState);
  readyBtn.textContent = nextState ? "✅ Ready" : "⏳ Not Ready";

  addSystemMessage(
    nextState
      ? `${currentUser} is cached & READY for movie night`
      : `${currentUser} is still buffering...`
  );
});

// --- CHAT MESSAGING ---

function getTimeNow() {
  return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function addSystemMessage(text) {
  const div = document.createElement("div");
  div.className = "system-pill";
  div.textContent = text;
  chatFeed.appendChild(div);
  trimChatDomNodes();
  chatFeed.scrollTop = chatFeed.scrollHeight;
}

function renderMessage({ sender, text, time, isMe }) {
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
  timeEl.textContent = time;
  bubble.appendChild(timeEl);

  chatFeed.appendChild(bubble);
  trimChatDomNodes();
  chatFeed.scrollTop = chatFeed.scrollHeight;
}

// Keep DOM element count capped so long movie nights never slow down scrolling
function trimChatDomNodes() {
  while (chatFeed.children.length > MAX_MESSAGES_PER_ROOM) {
    chatFeed.removeChild(chatFeed.firstChild);
  }
}

function sendMessage() {
  const text = msgInput.value.trim();
  if (!text) return;

  const msgData = {
    sender: currentUser,
    text,
    time: getTimeNow()
  };

  renderMessage({ ...msgData, isMe: true });
  saveMessageLocally(msgData);
  msgInput.value = "";
}

sendBtn.addEventListener("click", sendMessage);
msgInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") sendMessage();
});

// Local Room Storage (bounded per room + bounded across rooms)
function saveMessageLocally(msg) {
  const key = `loopy_chat_${currentRoom}`;
  const existing = JSON.parse(localStorage.getItem(key) || "[]");
  existing.push(msg);
  localStorage.setItem(key, JSON.stringify(existing.slice(-MAX_MESSAGES_PER_ROOM)));
  registerRoomInIndex(currentRoom);
}

function loadSavedMessages() {
  const key = `loopy_chat_${currentRoom}`;
  const existing = JSON.parse(localStorage.getItem(key) || "[]");
  existing.forEach((msg) => {
    renderMessage({
      ...msg,
      isMe: msg.sender === currentUser
    });
  });
}

// Clean up active video blob URL if the tab/browser is closed
window.addEventListener("beforeunload", () => {
  releaseMediaMemory({ keepBlobRef: false });
});

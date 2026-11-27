// State
let currentUser = "";
let currentRoom = "";
let currentGcName = "";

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

// Generate random room code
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

  gcTitle.textContent = currentGcName;
  gcAvatar.textContent = currentGcName.charAt(0).toUpperCase();
  gcStatus.textContent = `${currentUser} • Room: ${currentRoom}`;

  authScreen.classList.remove("active");
  appScreen.classList.add("active");

  addSystemMessage(`${currentUser} logged on to ${currentRoom}`);
  loadSavedMessages();
});

// Toggle Split-Screen Watch Dock
toggleWatchBtn.addEventListener("click", () => {
  const isHidden = watchDock.classList.toggle("hidden");
  toggleWatchBtn.classList.toggle("active", !isHidden);
});

// Load Local Phone Video File (Zero Lag Offline Playback)
filePicker.addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file) return;

  const blobUrl = URL.createObjectURL(file);
  embedFrame.classList.add("hidden");
  embedFrame.src = "";
  videoPlaceholder.classList.add("hidden");

  localVideo.classList.remove("hidden");
  localVideo.src = blobUrl;
  localVideo.load();

  addSystemMessage(`${currentUser} loaded local file: ${file.name}`);
});

// Load YouTube or Direct MP4 Link
loadUrlBtn.addEventListener("click", () => {
  const url = urlInput.value.trim();
  if (!url) return;

  const ytMatch = url.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/
  );

  videoPlaceholder.classList.add("hidden");

  if (ytMatch) {
    localVideo.pause();
    localVideo.classList.add("hidden");
    embedFrame.classList.remove("hidden");
    embedFrame.src = `https://www.youtube.com/embed/${ytMatch[1]}?playsinline=1`;
    addSystemMessage(`${currentUser} queued a YouTube video`);
  } else {
    embedFrame.classList.add("hidden");
    embedFrame.src = "";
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

// Chat Messaging
function getTimeNow() {
  return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function addSystemMessage(text) {
  const div = document.createElement("div");
  div.className = "system-pill";
  div.textContent = text;
  chatFeed.appendChild(div);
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
  chatFeed.scrollTop = chatFeed.scrollHeight;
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

// Local Room Storage (so messages stay per room code on refresh)
function saveMessageLocally(msg) {
  const key = `loopy_chat_${currentRoom}`;
  const existing = JSON.parse(localStorage.getItem(key) || "[]");
  existing.push(msg);
  localStorage.setItem(key, JSON.stringify(existing.slice(-100)));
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

// State
let currentUser = "";
let currentRoom = "";
let currentGcName = "";

// PeerJS & Sync State
let peer = null;
let isRoomHost = false;
let hostConnection = null;
let guestConnections = []; // Array of DataConnection objects when hosting
let heartbeatTimer = null;
let driftCheckTimer = null;
let isApplyingRemoteSync = false;
let latestHostPlayback = null; // { action, time, sentAt, type, src, fileName }
const seenPacketIds = new Set();

// Memory management trackers
let activeBlobUrl = null;
let activeMediaState = {
  type: null, // "local" | "youtube" | "url"
  src: "",
  fileName: "",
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
const copyCodeBtn = document.getElementById("copy-code-btn");
const toggleWatchBtn = document.getElementById("toggle-watch-btn");
const leaveGcBtn = document.getElementById("leave-gc-btn");
const watchDock = document.getElementById("watch-dock");

const filePicker = document.getElementById("file-picker");
const urlInput = document.getElementById("url-input");
const loadUrlBtn = document.getElementById("load-url-btn");
const syncNowBtn = document.getElementById("sync-now-btn");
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
    localVideo.playbackRate = 1.0;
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
    activeMediaState = { type: null, src: "", fileName: "", savedTime: 0 };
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

function makePacketId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function markPacketSeen(id) {
  if (!id) return false;
  if (seenPacketIds.has(id)) return true;
  seenPacketIds.add(id);
  if (seenPacketIds.size > 400) {
    const oldest = seenPacketIds.values().next().value;
    seenPacketIds.delete(oldest);
  }
  return false;
}

// --- PEERJS ROOM & SYNC NETWORKING ---

function updateHeaderStatus() {
  const roleLabel = isRoomHost
    ? `Host (${guestConnections.length + 1} in GC)`
    : hostConnection && hostConnection.open
    ? "Synced to Host"
    : "Connecting...";
  gcStatus.textContent = `${currentUser} • ${currentRoom} • ${roleLabel}`;
  syncNowBtn.classList.toggle("hidden", isRoomHost);
}

function cleanupPeerConnection() {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
  if (driftCheckTimer) {
    clearInterval(driftCheckTimer);
    driftCheckTimer = null;
  }
  guestConnections.forEach((conn) => {
    try {
      conn.close();
    } catch (_) {}
  });
  guestConnections = [];
  if (hostConnection) {
    try {
      hostConnection.close();
    } catch (_) {}
    hostConnection = null;
  }
  if (peer) {
    try {
      peer.destroy();
    } catch (_) {}
    peer = null;
  }
  isRoomHost = false;
  latestHostPlayback = null;
  seenPacketIds.clear();
}

function broadcastPacket(packet, excludeConn = null) {
  if (typeof Peer === "undefined") return;
  if (isRoomHost) {
    guestConnections.forEach((conn) => {
      if (conn !== excludeConn && conn.open) {
        conn.send(packet);
      }
    });
  } else if (hostConnection && hostConnection.open) {
    hostConnection.send(packet);
  }
}

function attachConnectionListeners(conn, fromHostSide) {
  conn.on("open", () => {
    updateHeaderStatus();

    const joinId = makePacketId();
    markPacketSeen(joinId);
    conn.send({
      id: joinId,
      type: "join",
      sender: currentUser,
      gcName: currentGcName
    });

    // If hosting and a media stream is already loaded, share its current state with the newcomer
    if (fromHostSide && activeMediaState.type) {
      conn.send({
        id: makePacketId(),
        type: "media_state",
        mediaType: activeMediaState.type,
        src: activeMediaState.type === "local" ? "" : activeMediaState.src,
        fileName: activeMediaState.fileName || "",
        action: localVideo.paused ? "pause" : "play",
        time: localVideo.currentTime || 0,
        sentAt: Date.now()
      });
    }
  });

  conn.on("data", (data) => {
    handleIncomingPacket(data, conn);
  });

  conn.on("close", () => {
    if (fromHostSide) {
      guestConnections = guestConnections.filter((c) => c !== conn);
      updateHeaderStatus();
    } else {
      updateHeaderStatus();
      addSystemMessage("Host disconnected — video sync paused.");
    }
  });
}

function connectToRoom(roomCode) {
  cleanupPeerConnection();

  if (typeof Peer === "undefined") {
    addSystemMessage("Offline / PeerJS unavailable — running in local-only mode.");
    return;
  }

  const hostPeerId = `loopy-gc-${roomCode.replace(/[^A-Za-z0-9-]/g, "")}`;
  const candidatePeer = new Peer(hostPeerId);
  peer = candidatePeer;
  isRoomHost = true;
  updateHeaderStatus();

  candidatePeer.on("open", () => {
    isRoomHost = true;
    updateHeaderStatus();
    startHostHeartbeat();
  });

  candidatePeer.on("connection", (conn) => {
    guestConnections.push(conn);
    updateHeaderStatus();
    attachConnectionListeners(conn, true);
  });

  candidatePeer.on("error", (err) => {
    // If the room ID is already taken, join as a Guest instead
    if (err && err.type === "unavailable-id") {
      try {
        candidatePeer.destroy();
      } catch (_) {}

      isRoomHost = false;
      const guestPeer = new Peer();
      peer = guestPeer;

      guestPeer.on("open", () => {
        const conn = guestPeer.connect(hostPeerId, { reliable: true });
        hostConnection = conn;
        attachConnectionListeners(conn, false);
        startGuestDriftMonitor();
      });

      guestPeer.on("error", () => {
        updateHeaderStatus();
      });
    } else {
      updateHeaderStatus();
    }
  });
}

function handleIncomingPacket(data, senderConn) {
  if (!data || !data.type) return;
  if (data.id && markPacketSeen(data.id)) return;

  if (data.type === "join") {
    if (data.sender && data.sender !== currentUser) {
      addSystemMessage(`${data.sender} joined the GC`);
    }
    if (isRoomHost) {
      broadcastPacket(data, senderConn);
    }
    return;
  }

  if (data.type === "chat") {
    if (!data.text) return;
    const msgObj = {
      sender: data.sender || "@guest",
      text: data.text,
      time: data.time || getTimeNow()
    };
    renderMessage({ ...msgObj, isMe: false });
    saveMessageLocally(msgObj);
    if (isRoomHost) {
      broadcastPacket(data, senderConn);
    }
    return;
  }

  if (data.type === "ready") {
    if (data.text) {
      addSystemMessage(data.text);
    }
    if (isRoomHost) {
      broadcastPacket(data, senderConn);
    }
    return;
  }

  if (data.type === "media_state") {
    latestHostPlayback = data;
    if (data.mediaType === "youtube" && data.src) {
      applyRemoteEmbed(data.src);
    } else if (data.mediaType === "url" && data.src) {
      applyRemoteVideoUrl(data.src, data.action, data.time, data.sentAt);
    } else if (data.mediaType === "local" && data.fileName) {
      addSystemMessage(
        `Host loaded local file "${data.fileName}" — pick the same file via 📁 Phone File to sync.`
      );
    }
    return;
  }

  if (data.type === "playback") {
    latestHostPlayback = data;
    applyRemotePlaybackEvent(data);
  }
}

// --- PLAYBACK SYNC & 1.15x CATCH-UP ENGINE ---

function broadcastPlayback(action) {
  if (!isRoomHost || isApplyingRemoteSync) return;
  if (activeMediaState.type === "youtube") return;

  broadcastPacket({
    id: makePacketId(),
    type: "playback",
    action, // "play" | "pause" | "seek"
    time: localVideo.currentTime || 0,
    sentAt: Date.now()
  });
}

function startHostHeartbeat() {
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  heartbeatTimer = setInterval(() => {
    if (!isRoomHost) return;
    if (activeMediaState.type === "local" || activeMediaState.type === "url") {
      broadcastPacket({
        id: makePacketId(),
        type: "playback",
        action: localVideo.paused ? "pause" : "play",
        time: localVideo.currentTime || 0,
        sentAt: Date.now()
      });
    }
  }, 2000);
}

function computeExpectedHostTime(pkt) {
  if (!pkt) return 0;
  const elapsedSec =
    pkt.action === "play" ? Math.max(0, (Date.now() - (pkt.sentAt || Date.now())) / 1000) : 0;
  return (pkt.time || 0) + elapsedSec;
}

function applyRemoteEmbed(embedUrl) {
  if (!embedUrl) return;
  if (watchDock.classList.contains("hidden")) {
    watchDock.classList.remove("hidden");
    toggleWatchBtn.classList.add("active");
  }
  activeMediaState = { type: "youtube", src: embedUrl, fileName: "", savedTime: 0 };
  videoPlaceholder.classList.add("hidden");
  localVideo.classList.add("hidden");
  embedFrame.classList.remove("hidden");
  if (embedFrame.src !== embedUrl) {
    embedFrame.src = embedUrl;
  }
}

function applyRemoteVideoUrl(url, action, time, sentAt) {
  if (!url) return;
  if (watchDock.classList.contains("hidden")) {
    watchDock.classList.remove("hidden");
    toggleWatchBtn.classList.add("active");
  }
  activeMediaState = { type: "url", src: url, fileName: "", savedTime: time || 0 };
  videoPlaceholder.classList.add("hidden");
  embedFrame.classList.add("hidden");
  localVideo.classList.remove("hidden");

  isApplyingRemoteSync = true;
  if (localVideo.src !== url) {
    localVideo.src = url;
    localVideo.load();
  }
  const targetTime = computeExpectedHostTime({ action, time, sentAt });
  if (typeof targetTime === "number" && !Number.isNaN(targetTime)) {
    localVideo.currentTime = targetTime;
  }
  if (action === "play") {
    localVideo.play().catch(() => {});
  } else if (action === "pause") {
    localVideo.pause();
  }
  setTimeout(() => {
    isApplyingRemoteSync = false;
  }, 250);
}

function applyRemotePlaybackEvent(pkt, forceSnap = false) {
  if (isRoomHost) return;
  if (activeMediaState.type !== "local" && activeMediaState.type !== "url") return;
  if (!localVideo.src) return;

  const expectedTime = computeExpectedHostTime(pkt);
  const current = localVideo.currentTime || 0;
  const diff = expectedTime - current; // positive means guest is behind host

  isApplyingRemoteSync = true;

  if (pkt.action === "pause") {
    localVideo.playbackRate = 1.0;
    if (!localVideo.paused) {
      localVideo.pause();
    }
    if (forceSnap || Math.abs(diff) > 0.5) {
      localVideo.currentTime = expectedTime;
    }
  } else if (pkt.action === "play" || pkt.action === "seek") {
    if (forceSnap || Math.abs(diff) > 2.5 || pkt.action === "seek") {
      localVideo.currentTime = expectedTime;
      localVideo.playbackRate = 1.0;
    } else if (diff > 0.3) {
      // Smoothly catch up at 1.15x without jarring jumps
      localVideo.playbackRate = 1.15;
    } else if (diff < -0.5) {
      localVideo.currentTime = expectedTime;
      localVideo.playbackRate = 1.0;
    } else {
      localVideo.playbackRate = 1.0;
    }

    if (pkt.action === "play" && localVideo.paused) {
      localVideo.play().catch(() => {});
    }
  }

  setTimeout(() => {
    isApplyingRemoteSync = false;
  }, 250);
}

function startGuestDriftMonitor() {
  if (driftCheckTimer) clearInterval(driftCheckTimer);
  driftCheckTimer = setInterval(() => {
    if (isRoomHost || !latestHostPlayback) return;
    if (activeMediaState.type !== "local" && activeMediaState.type !== "url") return;
    if (!localVideo.src) return;

    const expectedTime = computeExpectedHostTime(latestHostPlayback);
    const diff = expectedTime - (localVideo.currentTime || 0);

    if (latestHostPlayback.action === "play" && !localVideo.paused) {
      if (diff > 2.5) {
        isApplyingRemoteSync = true;
        localVideo.currentTime = expectedTime;
        localVideo.playbackRate = 1.0;
        setTimeout(() => {
          isApplyingRemoteSync = false;
        }, 200);
      } else if (diff > 0.3) {
        localVideo.playbackRate = 1.15;
      } else if (localVideo.playbackRate !== 1.0) {
        localVideo.playbackRate = 1.0;
      }
    } else if (localVideo.playbackRate !== 1.0) {
      localVideo.playbackRate = 1.0;
    }
  }, 2000);
}

localVideo.addEventListener("play", () => broadcastPlayback("play"));
localVideo.addEventListener("pause", () => broadcastPlayback("pause"));
localVideo.addEventListener("seeked", () => broadcastPlayback("seek"));

syncNowBtn.addEventListener("click", () => {
  if (latestHostPlayback) {
    applyRemotePlaybackEvent(latestHostPlayback, true);
    addSystemMessage("Snapped video to host timestamp.");
  }
});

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

copyCodeBtn.addEventListener("click", () => {
  if (!currentRoom) return;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(currentRoom).catch(() => {});
  }
  addSystemMessage(`Room code ${currentRoom} ready to share with your GC.`);
});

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
  connectToRoom(currentRoom);
});

// Leave GC & Free Memory
leaveGcBtn.addEventListener("click", () => {
  cleanupPeerConnection();
  releaseMediaMemory({ keepBlobRef: false });
  filePicker.value = "";
  urlInput.value = "";

  // Reset watch dock & ready state
  watchDock.classList.add("hidden");
  toggleWatchBtn.classList.remove("active");
  syncNowBtn.classList.add("hidden");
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
      localVideo.classList.add("hidden");
      embedFrame.classList.remove("hidden");
      embedFrame.src = activeMediaState.src;
    } else if (
      (activeMediaState.type === "local" || activeMediaState.type === "url") &&
      activeMediaState.src
    ) {
      videoPlaceholder.classList.add("hidden");
      embedFrame.classList.add("hidden");
      localVideo.classList.remove("hidden");
      if (localVideo.src !== activeMediaState.src) {
        localVideo.src = activeMediaState.src;
        localVideo.currentTime = activeMediaState.savedTime || 0;
      }
      if (!isRoomHost && latestHostPlayback) {
        applyRemotePlaybackEvent(latestHostPlayback, true);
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
    fileName: file.name,
    savedTime: 0
  };

  videoPlaceholder.classList.add("hidden");
  embedFrame.classList.add("hidden");
  localVideo.classList.remove("hidden");
  localVideo.src = activeBlobUrl;
  localVideo.load();

  addSystemMessage(`${currentUser} loaded local file: ${file.name}`);

  if (isRoomHost) {
    broadcastPacket({
      id: makePacketId(),
      type: "media_state",
      mediaType: "local",
      src: "",
      fileName: file.name,
      action: "pause",
      time: 0,
      sentAt: Date.now()
    });
  } else if (latestHostPlayback) {
    applyRemotePlaybackEvent(latestHostPlayback, true);
  }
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
      fileName: "",
      savedTime: 0
    };
    localVideo.classList.add("hidden");
    embedFrame.classList.remove("hidden");
    embedFrame.src = embedUrl;
    addSystemMessage(`${currentUser} queued a YouTube video`);

    if (isRoomHost) {
      broadcastPacket({
        id: makePacketId(),
        type: "media_state",
        mediaType: "youtube",
        src: embedUrl,
        fileName: "",
        action: "play",
        time: 0,
        sentAt: Date.now()
      });
    }
  } else {
    activeMediaState = {
      type: "url",
      src: url,
      fileName: "",
      savedTime: 0
    };
    embedFrame.classList.add("hidden");
    localVideo.classList.remove("hidden");
    localVideo.src = url;
    localVideo.load();
    addSystemMessage(`${currentUser} queued a video link`);

    if (isRoomHost) {
      broadcastPacket({
        id: makePacketId(),
        type: "media_state",
        mediaType: "url",
        src: url,
        fileName: "",
        action: "pause",
        time: 0,
        sentAt: Date.now()
      });
    }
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

  const statusText = nextState
    ? `${currentUser} is cached & READY for movie night`
    : `${currentUser} is still buffering...`;

  addSystemMessage(statusText);
  broadcastPacket({
    id: makePacketId(),
    type: "ready",
    sender: currentUser,
    ready: nextState,
    text: statusText
  });
});

// --- CHAT MESSAGING ---

function getTimeNow() {
  return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function scrollChatToBottom() {
  requestAnimationFrame(() => {
    chatFeed.scrollTop = chatFeed.scrollHeight;
  });
}

function addSystemMessage(text) {
  const div = document.createElement("div");
  div.className = "system-pill";
  div.textContent = text;
  chatFeed.appendChild(div);
  trimChatDomNodes();
  scrollChatToBottom();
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
  scrollChatToBottom();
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

  const packetId = makePacketId();
  markPacketSeen(packetId);

  renderMessage({ ...msgData, isMe: true });
  saveMessageLocally(msgData);
  broadcastPacket({
    id: packetId,
    type: "chat",
    ...msgData
  });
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
  cleanupPeerConnection();
  releaseMediaMemory({ keepBlobRef: false });
});

import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect,
  getRedirectResult, onAuthStateChanged, signOut
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import {
  getFirestore, doc, getDoc, setDoc, updateDoc, deleteDoc, collection,
  query, where, orderBy, limit, getDocs, onSnapshot, runTransaction
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { firebaseConfig, OWNER_UID } from "./firebase-config.js";

const $ = (id) => document.getElementById(id);
const isConfigured = firebaseConfig.apiKey && !firebaseConfig.apiKey.includes("YOUR_")
  && firebaseConfig.projectId && !firebaseConfig.projectId.includes("YOUR_");
let app, auth, db, currentUser = null, activeRoomId = null, stopRoomListener = null;
let stopOpenRoomsListener = null, stopAnnouncementListener = null;
let activeRoom = null, toastTimer = null;

const GAME_INFO = {
  five: { name: "Cờ Ngũ Hành", maxPlayers: 2, icon: "✣" },
  memory: { name: "Lật Ô Hoa Sen", maxPlayers: 4, icon: "❀" },
  colors: { name: "Bài Sắc Màu", maxPlayers: 4, icon: "◉" }
};

function toast(message) {
  const el = $("toast");
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 3000);
}
function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, ch => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[ch]);
}
function randomCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return [...bytes].map(b => alphabet[b % alphabet.length]).join("");
}
function isOwner() {
  return !!currentUser && OWNER_UID !== "REPLACE_WITH_OWNER_UID" && currentUser.uid === OWNER_UID;
}
function setConnection(text, online = false) {
  $("connectionStatus").textContent = "● " + text;
  $("connectionStatus").classList.toggle("online", online);
}
function gameLabel(id) { return GAME_INFO[id]?.name || "Trò chơi"; }
function avatarFor(user) { return user?.photoURL || "./assets/avatar-default.svg"; }

function initApp() {
  if (!isConfigured) {
    setConnection("Chưa cấu hình Firebase");
    $("signInBtn").addEventListener("click", () => toast("Hãy điền cấu hình Firebase trong firebase-config.js trước."));
    $("openRooms").innerHTML = '<div class="empty-state">Website đã dựng xong giao diện. Cần cấu hình Firebase để bật đăng nhập và chơi online.</div>';
    return;
  }
  try {
    app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    db = getFirestore(app);
    setConnection("Đã kết nối dịch vụ", true);
  } catch (error) {
    setConnection("Lỗi khởi tạo Firebase");
    toast(error.message);
    return;
  }

  $("signInBtn").addEventListener("click", login);
  $("browseGamesBtn").addEventListener("click", () => $("gamesSection").scrollIntoView({ behavior: "smooth" }));
  $("signOutBtn").addEventListener("click", () => signOut(auth).catch(showError));
  $("joinByCodeBtn").addEventListener("click", () => joinRoom($("roomCodeInput").value));
  $("roomCodeInput").addEventListener("keydown", e => { if (e.key === "Enter") joinRoom($("roomCodeInput").value); });
  $("refreshRoomsBtn").addEventListener("click", refreshOpenRooms);
  $("adminRefreshBtn").addEventListener("click", loadAdminRooms);
  $("saveAnnouncementBtn").addEventListener("click", saveAnnouncement);
  $("clearAnnouncementBtn").addEventListener("click", () => saveAnnouncement(true));
  $("closeRoomBtn").addEventListener("click", closeRoomDialog);
  document.querySelectorAll(".create-game").forEach(button => {
    button.addEventListener("click", () => createRoom(button.dataset.game));
  });

  getRedirectResult(auth).catch(error => {
    if (error.code !== "auth/no-auth-event") showError(error);
  });
  onAuthStateChanged(auth, async user => {
    currentUser = user;
    renderAuth();
    if (user) {
      await saveProfile(user);
      startOpenRoomsListener();
      startAnnouncementListener();
      $("profileSection").classList.remove("hidden");
      $("profileName").textContent = user.displayName || "Người chơi";
      $("profileEmail").textContent = user.email || "";
      $("profileAvatar").src = avatarFor(user);
      if (isOwner()) {
        $("adminSection").classList.remove("hidden");
        loadAdminRooms();
      } else {
        $("adminSection").classList.add("hidden");
      }
    } else {
      stopOpenRooms();
      stopAnnouncement();
      $("profileSection").classList.add("hidden");
      $("adminSection").classList.add("hidden");
      $("openRooms").innerHTML = '<div class="empty-state">Đăng nhập Google để xem phòng đang mở và tham gia cùng bạn bè.</div>';
      $("announcementBar").classList.add("hidden");
      if (activeRoomId) closeRoomDialog();
    }
  });
}

async function login() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  try {
    await signInWithPopup(auth, provider);
  } catch (error) {
    if (["auth/popup-blocked", "auth/popup-closed-by-user", "auth/cancelled-popup-request"].includes(error.code)) {
      try { await signInWithRedirect(auth, provider); }
      catch (redirectError) { showError(redirectError); }
    } else showError(error);
  }
}
function renderAuth() {
  const area = $("authArea");
  if (!currentUser) {
    area.innerHTML = '<button class="btn btn-google" id="signInBtn"><span class="google-g">G</span> Đăng nhập Google</button>';
    $("signInBtn").addEventListener("click", login);
    return;
  }
  area.innerHTML = `<div class="user-chip"><img src="${escapeHTML(avatarFor(currentUser))}" alt=""><span>${escapeHTML(currentUser.displayName || "Người chơi")}</span></div>`;
}
async function saveProfile(user) {
  const ref = doc(db, "users", user.uid);
  try {
    const snap = await getDoc(ref);
    const profile = {
      displayName: user.displayName || "Người chơi",
      photoURL: user.photoURL || "",
      updatedAt: Date.now()
    };
    if (snap.exists()) await updateDoc(ref, profile);
    else await setDoc(ref, { ...profile, email: user.email || "", createdAt: Date.now() });
  } catch (error) {
    console.warn("Không lưu được hồ sơ:", error);
  }
}

async function createRoom(gameId) {
  if (!currentUser) return toast("Bạn cần đăng nhập Google trước khi tạo phòng.");
  const info = GAME_INFO[gameId];
  if (!info) return;
  const code = randomCode();
  const player = {
    uid: currentUser.uid,
    name: currentUser.displayName || "Người chơi",
    photoURL: currentUser.photoURL || "",
    symbol: gameId === "five" ? "X" : "P1"
  };
  const roomData = {
    code, gameId, ownerUid: currentUser.uid,
    playerUids: [currentUser.uid], players: [player],
    maxPlayers: info.maxPlayers, status: "waiting", state: null,
    createdAt: Date.now(), updatedAt: Date.now()
  };
  try {
    await setDoc(doc(db, "rooms", code), roomData);
    openRoom(code);
  } catch (error) { showError(error); }
}
async function joinRoom(rawCode) {
  if (!currentUser) return toast("Đăng nhập Google trước khi vào phòng.");
  const code = String(rawCode || "").trim().toUpperCase();
  if (!/^[A-HJ-NP-Z2-9]{6}$/.test(code)) return toast("Mã phòng cần gồm 6 ký tự.");
  const roomRef = doc(db, "rooms", code);
  try {
    await runTransaction(db, async transaction => {
      const snap = await transaction.get(roomRef);
      if (!snap.exists()) throw new Error("Không tìm thấy phòng này.");
      const room = snap.data();
      if (room.playerUids.includes(currentUser.uid)) return;
      if (room.status !== "waiting") throw new Error("Phòng đã bắt đầu hoặc đã kết thúc.");
      if (room.playerUids.length >= room.maxPlayers) throw new Error("Phòng đã đủ người.");
      const playerIndex = room.players.length + 1;
      const symbols = ["X", "O", "△", "◇"];
      const newPlayer = {
        uid: currentUser.uid,
        name: currentUser.displayName || "Người chơi",
        photoURL: currentUser.photoURL || "",
        symbol: room.gameId === "five" ? symbols[room.players.length] : "P" + playerIndex
      };
      transaction.update(roomRef, {
        players: [...room.players, newPlayer],
        playerUids: [...room.playerUids, currentUser.uid],
        updatedAt: Date.now()
      });
    });
    $("roomCodeInput").value = "";
    openRoom(code);
  } catch (error) { showError(error); }
}
function createInitialState(room) {
  const count = room.players.length;
  if (room.gameId === "five") {
    return { board: Array(81).fill(""), turn: 0, finished: false, winner: null };
  }
  if (room.gameId === "memory") {
    const deck = Array.from({ length: 8 }, (_, i) => i).concat(Array.from({ length: 8 }, (_, i) => i));
    shuffle(deck);
    return { deck, flipped: [], matched: [], scores: Array(count).fill(0), turn: 0, awaitingNext: false, finished: false, winner: null };
  }
  const deck = [];
  ["red", "blue", "green", "yellow"].forEach(color => {
    for (let value = 0; value <= 9; value++) deck.push({ color, value });
  });
  shuffle(deck);
  const hands = room.players.map(() => deck.splice(0, 7));
  const top = deck.pop();
  return { hands, deck, discard: [top], turn: 0, finished: false, winner: null };
}
function shuffle(array) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}
async function startGame() {
  if (!activeRoom || activeRoom.ownerUid !== currentUser.uid) return;
  if (activeRoom.players.length < 2) return toast("Cần ít nhất 2 người trong phòng.");
  if (activeRoom.status !== "waiting") return;
  try {
    const state = createInitialState(activeRoom);
    await updateDoc(doc(db, "rooms", activeRoomId), { status: "playing", state, updatedAt: Date.now() });
  } catch (error) { showError(error); }
}

function openRoom(code) {
  if (stopRoomListener) stopRoomListener();
  activeRoomId = code;
  $("dialogTitle").textContent = "Phòng " + code;
  $("roomDialog").showModal();
  $("dialogBody").innerHTML = '<div class="empty-state">Đang tải dữ liệu phòng...</div>';
  stopRoomListener = onSnapshot(doc(db, "rooms", code), snap => {
    if (!snap.exists()) {
      toast("Phòng đã bị đóng.");
      closeRoomDialog();
      return;
    }
    activeRoom = { id: snap.id, ...snap.data() };
    renderRoom();
  }, error => showError(error));
}
function closeRoomDialog() {
  if (stopRoomListener) stopRoomListener();
  stopRoomListener = null;
  activeRoomId = null;
  activeRoom = null;
  if ($("roomDialog").open) $("roomDialog").close();
}
function renderRoom() {
  if (!activeRoom) return;
  const room = activeRoom;
  const isHost = room.ownerUid === currentUser?.uid;
  const myIndex = room.playerUids.indexOf(currentUser?.uid);
  const playerHTML = room.players.map((p, i) =>
    `<span class="room-player ${room.state && room.state.turn === i && room.status === "playing" ? "current" : ""}">${escapeHTML(p.symbol || ("P" + (i + 1)))} · ${escapeHTML(p.name)} ${p.uid === room.ownerUid ? "♛" : ""}</span>`
  ).join("");
  let html = `<div class="dialog-body">
    <div class="room-code-card"><div><small class="muted">MÃ MỜI BẠN BÈ</small><br><strong>${room.code}</strong></div><button class="btn btn-outline" id="copyRoomCode">Sao chép</button></div>
    <div class="room-player-list">${playerHTML}</div>
    <div class="game-status" id="gameStatus">${escapeHTML(roomStatusText(room, myIndex))}</div>`;
  if (room.status === "waiting") {
    html += `<p class="muted">Trò chơi: <b>${escapeHTML(gameLabel(room.gameId))}</b> · ${room.players.length}/${room.maxPlayers} người.</p>`;
    if (isHost) {
      html += `<button class="btn btn-red" id="startGameBtn" ${room.players.length < 2 ? "disabled" : ""}>Bắt đầu ván chơi →</button>
      <button class="btn btn-outline" id="closeWaitingRoomBtn">Đóng phòng</button>`;
    } else html += `<p class="muted">Đang chờ chủ phòng bắt đầu ván chơi.</p>`;
  } else if (room.status === "playing" && room.state) {
    html += renderGameBoard(room, myIndex);
  } else {
    html += renderFinished(room);
    html += `<button class="btn btn-outline" id="leaveFinishedBtn">Rời phòng</button>`;
  }
  html += `</div>`;
  $("dialogBody").innerHTML = html;
  $("copyRoomCode")?.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(room.code); toast("Đã sao chép mã phòng."); }
    catch { toast("Mã phòng: " + room.code); }
  });
  $("startGameBtn")?.addEventListener("click", startGame);
  $("closeWaitingRoomBtn")?.addEventListener("click", closeWaitingRoom);
  $("leaveFinishedBtn")?.addEventListener("click", closeRoomDialog);
  bindGameEvents(room, myIndex);
}
function roomStatusText(room, myIndex) {
  if (room.status === "waiting") return room.players.length < 2 ? "Đã tạo phòng. Hãy mời bạn bè bằng mã phòng ở trên." : "Đã đủ người tham gia. Chủ phòng có thể bắt đầu.";
  if (room.status === "finished") {
    if (room.state?.winner === "draw") return "Ván chơi hòa!";
    const winner = room.players.find(p => p.uid === room.state?.winner);
    return winner ? winner.name + " đã chiến thắng!" : "Ván chơi đã kết thúc.";
  }
  if (room.state?.finished) return "Ván chơi đã kết thúc.";
  const whose = room.players[room.state?.turn];
  if (room.gameId === "memory" && room.state?.awaitingNext) {
    const next = room.players[(room.state.turn + 1) % room.players.length];
    return next?.uid === currentUser?.uid ? "Đến lượt bạn. Chọn một ô để tiếp tục." : "Đang chờ " + next?.name + " chọn ô.";
  }
  return whose?.uid === currentUser?.uid ? "Đến lượt bạn!" : "Đang chờ " + (whose?.name || "người chơi") + " đi...";
}
function renderGameBoard(room, myIndex) {
  const state = room.state;
  const canPlay = myIndex >= 0 && room.players[state.turn]?.uid === currentUser.uid && !state.finished;
  if (room.gameId === "five") {
    return `<div class="game-board"><p class="muted">Nối 5 quân theo hàng ngang, dọc hoặc chéo. Bạn là ${escapeHTML(room.players[myIndex]?.symbol || "?")}.</p>
      <div class="board-five">${state.board.map((v, i) => `<button data-move="${i}" class="${v === "O" ? "mark-o" : ""}" ${!canPlay || v ? "disabled" : ""}>${v === "X" ? "●" : v === "O" ? "◆" : ""}</button>`).join("")}</div></div>`;
  }
  if (room.gameId === "memory") {
    const symbols = ["🐓", "🐟", "🌸", "🕊️", "🌾", "☀️", "🐢", "🌳"];
    const allowed = myIndex >= 0 && (
      state.awaitingNext ? myIndex === (state.turn + 1) % room.players.length : myIndex === state.turn
    );
    const scoreLine = room.players.map((p, i) => `${escapeHTML(p.name)}: ${state.scores[i] || 0}`).join(" · ");
    return `<div class="game-board"><p class="muted">Điểm: ${scoreLine}</p><div class="memory-board">${state.deck.map((v, i) => {
      const visible = state.flipped.includes(i) || state.matched.includes(i);
      return `<button class="memory-tile ${state.matched.includes(i) ? "matched" : visible ? "open" : ""}" data-flip="${i}" ${!allowed || visible ? "disabled" : ""}>${visible ? symbols[v] : "?"}</button>`;
    }).join("")}</div><p class="muted">Mỗi lượt lật hai ô. Ghép đúng được thêm điểm và chơi tiếp.</p></div>`;
  }
  if (room.gameId === "colors") {
    const top = state.discard[state.discard.length - 1];
    const hand = state.hands[myIndex] || [];
    const playable = (card) => card.color === top.color || card.value === top.value;
    return `<div class="game-board"><p class="muted">Lá trên bàn</p><button class="color-card color-${top.color}" disabled>${top.value}</button>
      <p class="muted">Bài của bạn (${hand.length} lá)</p><div class="card-hand">${hand.map((card, i) => `<button class="color-card color-${card.color}" data-card="${i}" ${!canPlay || !playable(card) ? "disabled" : ""}>${card.value}</button>`).join("")}</div>
      <button class="btn btn-outline" id="drawCardBtn" ${!canPlay ? "disabled" : ""}>Rút một lá</button>
      <p class="muted">Đánh lá cùng màu hoặc cùng số. Nếu không có lá phù hợp, rút một lá và kết thúc lượt.</p></div>`;
  }
  return "";
}
function renderFinished(room) {
  const state = room.state || {};
  if (state.winner === "draw") return '<div class="game-status">Hai bên hòa nhau!</div>';
  const winner = room.players.find(p => p.uid === state.winner);
  return `<div class="game-status">🏆 ${escapeHTML(winner?.name || "Người chơi")} giành chiến thắng!</div>`;
}
function bindGameEvents(room, myIndex) {
  $("dialogBody").querySelectorAll("[data-move]").forEach(button => button.addEventListener("click", () => makeFiveMove(Number(button.dataset.move))));
  $("dialogBody").querySelectorAll("[data-flip]").forEach(button => button.addEventListener("click", () => flipMemory(Number(button.dataset.flip))));
  $("dialogBody").querySelectorAll("[data-card]").forEach(button => button.addEventListener("click", () => playColorCard(Number(button.dataset.card))));
  $("drawCardBtn")?.addEventListener("click", drawColorCard);
}

async function updateRoomState(mutator) {
  if (!activeRoomId || !currentUser) return;
  const roomRef = doc(db, "rooms", activeRoomId);
  try {
    await runTransaction(db, async tx => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) throw new Error("Phòng không còn tồn tại.");
      const room = snap.data();
      if (!room.playerUids.includes(currentUser.uid)) throw new Error("Bạn không thuộc phòng này.");
      if (room.status !== "playing" || !room.state || room.state.finished) throw new Error("Ván chơi không còn hoạt động.");
      const result = mutator(room);
      if (!result) return;
      tx.update(roomRef, {
        state: result.state,
        status: result.status || room.status,
        updatedAt: Date.now()
      });
    });
  } catch (error) { showError(error); }
}
function findFiveWinner(board, pos, mark) {
  const row = Math.floor(pos / 9), col = pos % 9;
  for (const [dr, dc] of [[1,0],[0,1],[1,1],[1,-1]]) {
    let count = 1;
    for (const sign of [-1, 1]) {
      let r = row + dr * sign, c = col + dc * sign;
      while (r >= 0 && r < 9 && c >= 0 && c < 9 && board[r * 9 + c] === mark) {
        count++; r += dr * sign; c += dc * sign;
      }
    }
    if (count >= 5) return true;
  }
  return false;
}
async function makeFiveMove(position) {
  await updateRoomState(room => {
    const index = room.playerUids.indexOf(currentUser.uid), s = room.state;
    if (room.gameId !== "five" || index !== s.turn || s.board[position]) return null;
    const board = [...s.board], mark = room.players[index].symbol;
    board[position] = mark;
    const won = findFiveWinner(board, position, mark);
    const draw = !won && board.every(Boolean);
    const state = { ...s, board, finished: won || draw, winner: won ? currentUser.uid : draw ? "draw" : null, turn: (s.turn + 1) % room.players.length };
    return { state, status: state.finished ? "finished" : "playing" };
  });
}
async function flipMemory(position) {
  await updateRoomState(room => {
    if (room.gameId !== "memory") return null;
    const s = structuredClone(room.state);
    const actor = room.playerUids.indexOf(currentUser.uid);
    if (s.matched.includes(position) || s.flipped.includes(position)) return null;
    if (s.awaitingNext) {
      const nextTurn = (s.turn + 1) % room.players.length;
      if (actor !== nextTurn) return null;
      s.turn = nextTurn;
      s.flipped = [];
      s.awaitingNext = false;
    } else if (actor !== s.turn) return null;
    s.flipped.push(position);
    if (s.flipped.length === 2) {
      const [a, b] = s.flipped;
      if (s.deck[a] === s.deck[b]) {
        s.matched.push(a, b);
        s.scores[s.turn] = (s.scores[s.turn] || 0) + 1;
        s.flipped = [];
        if (s.matched.length === s.deck.length) {
          s.finished = true;
          const best = Math.max(...s.scores);
          const winners = s.scores.map((score, i) => score === best ? i : -1).filter(i => i >= 0);
          s.winner = winners.length === 1 ? room.playerUids[winners[0]] : "draw";
        }
      } else {
        s.awaitingNext = true;
      }
    }
    return { state: s, status: s.finished ? "finished" : "playing" };
  });
}
function reshuffleDiscard(state) {
  const top = state.discard[state.discard.length - 1];
  const rest = state.discard.slice(0, -1);
  shuffle(rest);
  state.deck = rest;
  state.discard = [top];
}
async function playColorCard(cardIndex) {
  await updateRoomState(room => {
    if (room.gameId !== "colors") return null;
    const s = structuredClone(room.state), p = room.playerUids.indexOf(currentUser.uid);
    if (p !== s.turn) return null;
    const card = s.hands[p][cardIndex], top = s.discard[s.discard.length - 1];
    if (!card || (card.color !== top.color && card.value !== top.value)) return null;
    s.hands[p].splice(cardIndex, 1);
    s.discard.push(card);
    if (s.hands[p].length === 0) {
      s.finished = true; s.winner = currentUser.uid;
    } else s.turn = (s.turn + 1) % room.players.length;
    return { state: s, status: s.finished ? "finished" : "playing" };
  });
}
async function drawColorCard() {
  await updateRoomState(room => {
    if (room.gameId !== "colors") return null;
    const s = structuredClone(room.state), p = room.playerUids.indexOf(currentUser.uid);
    if (p !== s.turn) return null;
    if (s.deck.length === 0) reshuffleDiscard(s);
    if (s.deck.length > 0) s.hands[p].push(s.deck.pop());
    s.turn = (s.turn + 1) % room.players.length;
    return { state: s };
  });
}
async function closeWaitingRoom() {
  if (!activeRoom || activeRoom.ownerUid !== currentUser.uid || activeRoom.status !== "waiting") return;
  try {
    await deleteDoc(doc(db, "rooms", activeRoomId));
    closeRoomDialog();
    toast("Đã đóng phòng.");
  } catch (error) { showError(error); }
}

function startOpenRoomsListener() {
  stopOpenRooms();
  const q = query(collection(db, "rooms"), where("status", "==", "waiting"), limit(20));
  stopOpenRoomsListener = onSnapshot(q, snap => {
    const rooms = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(r => r.playerUids.length < r.maxPlayers);
    $("openRooms").innerHTML = rooms.length ? rooms.map(room => `
      <div class="room-listing"><div><strong>${escapeHTML(gameLabel(room.gameId))} · ${room.code}</strong><small>${room.players.length}/${room.maxPlayers} người · Chủ phòng: ${escapeHTML(room.players[0]?.name || "Ẩn danh")}</small></div>
      <button class="btn btn-outline btn-small" data-join="${room.code}">Tham gia</button></div>`).join("") : '<div class="empty-state">Chưa có phòng trống. Hãy tạo phòng và mời bạn bè!</div>';
    $("openRooms").querySelectorAll("[data-join]").forEach(button => button.addEventListener("click", () => joinRoom(button.dataset.join)));
  }, error => {
    $("openRooms").innerHTML = '<div class="empty-state">Không tải được phòng: ' + escapeHTML(error.message) + '</div>';
  });
}
function stopOpenRooms() {
  if (stopOpenRoomsListener) stopOpenRoomsListener();
  stopOpenRoomsListener = null;
}
function refreshOpenRooms() {
  if (!currentUser) return toast("Đăng nhập trước để tải phòng.");
  toast("Danh sách phòng đang được cập nhật.");
}
function startAnnouncementListener() {
  stopAnnouncement();
  stopAnnouncementListener = onSnapshot(doc(db, "siteConfig", "public"), snap => {
    const data = snap.exists() ? snap.data() : {};
    if (data.announcement) {
      $("announcementText").textContent = data.announcement;
      $("announcementBar").classList.remove("hidden");
      if (isOwner()) $("adminAnnouncement").value = data.announcement;
    } else $("announcementBar").classList.add("hidden");
  });
}
function stopAnnouncement() {
  if (stopAnnouncementListener) stopAnnouncementListener();
  stopAnnouncementListener = null;
}
async function saveAnnouncement(clear = false) {
  if (!isOwner()) return toast("Bạn không có quyền quản trị.");
  const announcement = clear ? "" : $("adminAnnouncement").value.trim();
  try {
    await setDoc(doc(db, "siteConfig", "public"), { announcement, updatedAt: Date.now() }, { merge: true });
    $("adminAnnouncement").value = announcement;
    toast(clear ? "Đã gỡ thông báo." : "Đã cập nhật thông báo.");
  } catch (error) { showError(error); }
}
async function loadAdminRooms() {
  if (!isOwner()) return;
  try {
    const q = query(collection(db, "rooms"), orderBy("createdAt", "desc"), limit(40));
    const snap = await getDocs(q);
    const rooms = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    $("adminRoomCount").textContent = String(rooms.length);
    $("adminWaitingCount").textContent = String(rooms.filter(r => r.status === "waiting").length);
    $("adminPlayingCount").textContent = String(rooms.filter(r => r.status === "playing").length);
    $("adminRooms").innerHTML = rooms.length ? rooms.map(room => `
      <div class="admin-room-row"><span><b>${escapeHTML(room.code)}</b> · ${escapeHTML(gameLabel(room.gameId))}<br><span class="muted">${escapeHTML(room.status)} · ${room.players?.length || 0} người</span></span>
      <button class="btn btn-outline btn-small" data-delete-room="${room.id}">Đóng phòng</button></div>`).join("") : '<p class="muted">Chưa có phòng nào.</p>';
    $("adminRooms").querySelectorAll("[data-delete-room]").forEach(button => button.addEventListener("click", () => adminDeleteRoom(button.dataset.deleteRoom)));
  } catch (error) {
    $("adminRooms").innerHTML = '<p class="muted">Không tải được danh sách: ' + escapeHTML(error.message) + '</p>';
    showError(error);
  }
}
async function adminDeleteRoom(roomId) {
  if (!isOwner()) return toast("Bạn không có quyền quản trị.");
  if (!confirm("Đóng và xóa phòng " + roomId + "?")) return;
  try {
    await deleteDoc(doc(db, "rooms", roomId));
    toast("Đã đóng phòng.");
    loadAdminRooms();
  } catch (error) { showError(error); }
}
function showError(error) {
  console.error(error);
  const messages = {
    "auth/unauthorized-domain": "Domain này chưa được thêm vào Firebase Authentication > Authorized domains.",
    "permission-denied": "Firestore từ chối thao tác. Hãy kiểm tra firestore.rules và UID chủ website.",
    "auth/operation-not-allowed": "Hãy bật Google trong Firebase Authentication > Sign-in method."
  };
  toast(messages[error.code] || error.message || "Đã xảy ra lỗi.");
}

initApp();

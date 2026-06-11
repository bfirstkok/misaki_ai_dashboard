const messagesEl = document.getElementById("messages");
const form = document.getElementById("chatForm");
const input = document.getElementById("messageInput");
const sendButton = document.getElementById("sendButton");
const saveStatusEl = document.getElementById("saveStatus");
const conversationListEl = document.getElementById("conversationList");
const newChatButton = document.getElementById("newChatButton");
const clearChatButton = document.getElementById("clearChatButton");
const renameChatButton = document.getElementById("renameChatButton");
const deleteChatButton = document.getElementById("deleteChatButton");
const pinChatButton = document.getElementById("pinChatButton");
const chatSearch = document.getElementById("chatSearch");
const activeChatTitle = document.getElementById("activeChatTitle");
const activeChatMeta = document.getElementById("activeChatMeta");
const ollamaStatus = document.getElementById("ollamaStatus");
const obsidianStatus = document.getElementById("obsidianStatus");
const modelName = document.getElementById("modelName");
const vaultName = document.getElementById("vaultName");
const retryButton = document.getElementById("retryButton");
const settingsButton = document.getElementById("settingsButton");
const settingsDialog = document.getElementById("settingsDialog");
const rememberButton = document.getElementById("rememberButton");
const todoButton = document.getElementById("todoButton");
const memoryList = document.getElementById("memoryList");
const relevantNotes = document.getElementById("relevantNotes");
const ragBadge = document.getElementById("ragBadge");
const settingRagEnabled = document.getElementById("settingRagEnabled");

const NEW_CHAT_TITLE = "แชตใหม่";
const RAG_STORAGE_KEY = "misaki-rag-enabled";

const state = {
  chats: [],
  activeChatId: null,
  memory: [],
  todos: [],
  notes: [],
  ragEnabled: localStorage.getItem(RAG_STORAGE_KEY) !== "false"
};

settingRagEnabled.checked = state.ragEnabled;

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {})
    },
    ...options
  });
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || `Request failed with HTTP ${response.status}`);
  }

  return data;
}

function todayLabel(date = new Date()) {
  return new Intl.DateTimeFormat("th-TH", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  }).format(new Date(date));
}

function getActiveChat() {
  return state.chats.find((chat) => chat.id === state.activeChatId);
}

function setSaveStatus(text, type = "") {
  saveStatusEl.textContent = text;
  saveStatusEl.classList.remove("ok", "error");

  if (type) {
    saveStatusEl.classList.add(type);
  }
}

function setStatusItem(element, label, online) {
  element.classList.toggle("online", online);
  element.classList.toggle("offline", !online);
  element.innerHTML = `<span class="status-dot"></span>${label}`;
}

function renderConversations() {
  const query = chatSearch.value.trim().toLowerCase();
  const chats = [...state.chats]
    .filter((chat) => chat.title.toLowerCase().includes(query))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || new Date(b.updatedAt) - new Date(a.updatedAt));

  conversationListEl.innerHTML = "";

  const group = document.createElement("div");
  group.className = "group-label";
  group.textContent = "วันนี้";
  conversationListEl.appendChild(group);

  if (!chats.length) {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.textContent = "ยังไม่มีแชต";
    conversationListEl.appendChild(empty);
    return;
  }

  chats.forEach((chat) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `conversation-item${chat.id === state.activeChatId ? " active" : ""}`;
    button.addEventListener("click", () => {
      state.activeChatId = chat.id;
      renderAll();
      input.focus();
    });

    const text = document.createElement("span");
    const title = document.createElement("span");
    title.className = "conversation-title";
    title.textContent = chat.title;

    const meta = document.createElement("span");
    meta.className = "conversation-meta";
    meta.textContent = chat.messages.length ? `${chat.messages.length} messages` : "ready";

    text.append(title, meta);
    button.appendChild(text);

    if (chat.pinned) {
      const pin = document.createElement("span");
      pin.className = "pin";
      pin.textContent = "PIN";
      button.appendChild(pin);
    }

    conversationListEl.appendChild(button);
  });
}

function renderMessages() {
  const chat = getActiveChat();
  messagesEl.innerHTML = "";

  if (!chat || !chat.messages.length) {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.textContent = "เริ่มคุยกับ Misaki ได้เลย แชตนี้จะอยู่ในเครื่องและบันทึกลง Obsidian เมื่อโมเดลตอบสำเร็จ";
    messagesEl.appendChild(empty);
    return;
  }

  chat.messages.forEach((message) => {
    const wrapper = document.createElement("article");
    wrapper.className = `message ${message.error ? "error" : message.role}`;

    const content = document.createElement("div");

    const label = document.createElement("div");
    label.className = "role";
    label.textContent = message.error ? "Error" : message.role === "user" ? "First" : "Misaki";

    const bubble = document.createElement("div");
    bubble.className = "bubble";
    bubble.textContent = message.content;

    content.append(label, bubble);
    wrapper.appendChild(content);
    messagesEl.appendChild(wrapper);
  });

  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function renderHeader() {
  const chat = getActiveChat();
  activeChatTitle.textContent = chat ? chat.title : NEW_CHAT_TITLE;
  activeChatMeta.textContent = chat ? todayLabel(chat.createdAt) : "Today";
}

function renderMemory() {
  memoryList.innerHTML = "";

  if (!state.memory.length) {
    const item = document.createElement("li");
    item.textContent = "ยังไม่มี memory";
    memoryList.appendChild(item);
    return;
  }

  state.memory.slice(0, 8).forEach((memory) => {
    const item = document.createElement("li");
    item.textContent = memory.content;
    memoryList.appendChild(item);
  });
}

function renderNotes() {
  relevantNotes.innerHTML = "";
  ragBadge.textContent = state.ragEnabled ? "RAG On" : "RAG Off";

  if (!state.ragEnabled) {
    const empty = document.createElement("div");
    empty.className = "rag-empty";
    empty.textContent = "RAG is disabled in Settings.";
    relevantNotes.appendChild(empty);
    return;
  }

  const chat = getActiveChat();
  const latestAssistant = chat && [...chat.messages]
    .reverse()
    .find((message) => message.role === "assistant" && Array.isArray(message.retrievedNotes));
  const notes = latestAssistant && latestAssistant.retrievedNotes.length
    ? latestAssistant.retrievedNotes
    : state.notes;

  if (!notes.length) {
    const empty = document.createElement("div");
    empty.className = "rag-empty";
    empty.textContent = "No relevant notes found yet.";
    relevantNotes.appendChild(empty);
    return;
  }

  notes.slice(0, 5).forEach((note) => {
    const card = document.createElement("article");
    card.className = "rag-note";

    const title = document.createElement("div");
    title.className = "rag-note-title";
    title.textContent = note.fileName || note.title || "Markdown note";

    const meta = document.createElement("div");
    meta.className = "rag-note-meta";
    meta.textContent = `${note.relativePath || note.path || ""} · score ${note.score || 0}`;

    const excerpt = document.createElement("p");
    excerpt.textContent = note.excerpt || "";

    const open = document.createElement("a");
    open.href = note.openUrl || "#";
    open.textContent = "Open in Obsidian";

    card.append(title, meta, excerpt, open);
    relevantNotes.appendChild(card);
  });
}

function renderTodosInPanel() {
  document.querySelectorAll(".todo-item[data-dynamic='true']").forEach((item) => item.remove());

  const todoSection = document.querySelector(".insight-card:last-child");
  state.todos.slice(0, 6).forEach((todo) => {
    const label = document.createElement("label");
    label.className = "todo-item";
    label.dataset.dynamic = "true";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = Boolean(todo.done);
    checkbox.addEventListener("change", async () => {
      try {
        const data = await api(`/api/todos/${todo.id}`, {
          method: "PATCH",
          body: JSON.stringify({ done: checkbox.checked })
        });
        state.todos = data.todos;
        renderTodosInPanel();
      } catch (error) {
        setSaveStatus(error.message, "error");
      }
    });

    label.append(checkbox, document.createTextNode(` ${todo.content}`));
    todoSection.appendChild(label);
  });
}

function renderAll() {
  renderHeader();
  renderConversations();
  renderMessages();
  renderMemory();
  renderNotes();
  renderTodosInPanel();
}

function autoResizeInput() {
  input.style.height = "auto";
  input.style.height = `${Math.min(input.scrollHeight, 152)}px`;
}

async function loadConversations() {
  const data = await api("/api/conversations");
  state.chats = data.conversations;

  if (!state.chats.length) {
    const created = await api("/api/conversations", {
      method: "POST",
      body: JSON.stringify({ title: "ทำ Dashboard ต่อ" })
    });
    state.chats = [created.chat];
  }

  if (!state.activeChatId || !state.chats.some((chat) => chat.id === state.activeChatId)) {
    state.activeChatId = state.chats[0].id;
  }
}

async function loadSideData() {
  const [memory, todos, notes] = await Promise.all([
    api("/api/memory").catch(() => ({ memory: [] })),
    api("/api/todos").catch(() => ({ todos: [] })),
    api("/api/notes/recent").catch(() => ({ notes: [] }))
  ]);

  state.memory = memory.memory || [];
  state.todos = todos.todos || [];
  state.notes = notes.notes || [];
}

async function refreshStatus() {
  try {
    const response = await fetch("/api/status");
    const status = await response.json();

    modelName.textContent = status.model || "misaki-ai";
    vaultName.textContent = status.obsidianVault ? status.obsidianVault.split("\\").pop() : "Misaki Brain";
    setStatusItem(
      ollamaStatus,
      status.ollamaOnline ? "Ollama Online" : "Ollama Offline",
      Boolean(status.ollamaOnline)
    );
    setStatusItem(
      obsidianStatus,
      status.obsidianConnected ? "Obsidian Connected" : "Obsidian Offline",
      Boolean(status.obsidianConnected)
    );

    document.getElementById("settingModel").value = status.model || "misaki-ai";
    document.getElementById("settingOllamaUrl").value = status.ollamaUrl || "http://localhost:11434";
    document.getElementById("settingVault").value = status.obsidianVault || "";
    document.getElementById("settingDailyNotes").value = status.dailyNotesFolder || "04 Daily Notes";
    document.getElementById("settingMemoryFile").value = status.memoryFile || "02 Knowledge\\Misaki Memory.md";
    if (localStorage.getItem(RAG_STORAGE_KEY) === null) {
      state.ragEnabled = status.ragEnabledDefault !== false;
      settingRagEnabled.checked = state.ragEnabled;
      localStorage.setItem(RAG_STORAGE_KEY, String(state.ragEnabled));
    }
  } catch {
    setStatusItem(ollamaStatus, "Ollama Offline", false);
    setStatusItem(obsidianStatus, "Obsidian Offline", false);
  }
}

async function sendMessage() {
  const chat = getActiveChat();
  const content = input.value.trim();

  if (!chat || !content || sendButton.disabled) {
    return;
  }

  input.value = "";
  autoResizeInput();
  sendButton.disabled = true;

  chat.messages.push({
    role: "user",
    content,
    createdAt: new Date().toISOString()
  });
  setSaveStatus("Misaki กำลังตอบ...");
  renderAll();

  try {
    const data = await api(`/api/conversations/${chat.id}/chat`, {
      method: "POST",
      body: JSON.stringify({ content, ragEnabled: state.ragEnabled })
    });

    const index = state.chats.findIndex((item) => item.id === data.chat.id);
    if (index >= 0) {
      state.chats[index] = data.chat;
    }

    if (data.noteError) {
      setSaveStatus(`ตอบแล้ว แต่บันทึก Obsidian ไม่สำเร็จ: ${data.noteError}`, "error");
    } else if (data.notePath) {
      setSaveStatus(`Saved to ${data.notePath}`, "ok");
      await loadSideData();
    } else {
      setSaveStatus("ตอบแล้ว", "ok");
    }
  } catch (error) {
    await loadConversations().catch(() => {});
    setSaveStatus(error.message, "error");
    refreshStatus();
  } finally {
    sendButton.disabled = false;
    renderAll();
    input.focus();
  }
}

async function createChat() {
  const data = await api("/api/conversations", {
    method: "POST",
    body: JSON.stringify({ title: NEW_CHAT_TITLE })
  });
  state.chats.unshift(data.chat);
  state.activeChatId = data.chat.id;
  setSaveStatus("สร้างแชตใหม่แล้ว");
  renderAll();
  input.focus();
}

async function updateActiveChat(patch) {
  const chat = getActiveChat();
  if (!chat) {
    return;
  }

  const data = await api(`/api/conversations/${chat.id}`, {
    method: "PATCH",
    body: JSON.stringify(patch)
  });
  const index = state.chats.findIndex((item) => item.id === chat.id);
  state.chats[index] = data.chat;
  renderAll();
}

newChatButton.addEventListener("click", () => {
  createChat().catch((error) => setSaveStatus(error.message, "error"));
});

clearChatButton.addEventListener("click", () => {
  updateActiveChat({ clearMessages: true })
    .then(() => setSaveStatus("ล้างแชตแล้ว"))
    .catch((error) => setSaveStatus(error.message, "error"));
});

renameChatButton.addEventListener("click", () => {
  const chat = getActiveChat();
  if (!chat) {
    return;
  }

  const nextTitle = prompt("ตั้งชื่อแชตใหม่", chat.title);
  if (nextTitle && nextTitle.trim()) {
    updateActiveChat({ title: nextTitle.trim() }).catch((error) => setSaveStatus(error.message, "error"));
  }
});

deleteChatButton.addEventListener("click", async () => {
  const chat = getActiveChat();
  if (!chat) {
    return;
  }

  try {
    await api(`/api/conversations/${chat.id}`, { method: "DELETE" });
    state.chats = state.chats.filter((item) => item.id !== chat.id);

    if (!state.chats.length) {
      await createChat();
      return;
    }

    state.activeChatId = state.chats[0].id;
    setSaveStatus("ลบแชตแล้ว");
    renderAll();
  } catch (error) {
    setSaveStatus(error.message, "error");
  }
});

pinChatButton.addEventListener("click", () => {
  const chat = getActiveChat();
  if (!chat) {
    return;
  }

  updateActiveChat({ pinned: !chat.pinned }).catch((error) => setSaveStatus(error.message, "error"));
});

rememberButton.addEventListener("click", async () => {
  const chat = getActiveChat();
  const lastAssistant = chat && [...chat.messages].reverse().find((message) => message.role === "assistant" && !message.error);
  const fallback = lastAssistant ? lastAssistant.content.slice(0, 240) : "";
  const content = prompt("บันทึก Memory", fallback);

  if (!content || !content.trim()) {
    return;
  }

  try {
    const data = await api("/api/memory", {
      method: "POST",
      body: JSON.stringify({ content: content.trim() })
    });
    state.memory = data.memory;
    setSaveStatus(data.noteError || "บันทึก Memory แล้ว", data.noteError ? "error" : "ok");
    renderMemory();
  } catch (error) {
    setSaveStatus(error.message, "error");
  }
});

todoButton.addEventListener("click", async () => {
  const content = prompt("เพิ่ม Todo");

  if (!content || !content.trim()) {
    return;
  }

  try {
    const data = await api("/api/todos", {
      method: "POST",
      body: JSON.stringify({ content: content.trim() })
    });
    state.todos = data.todos;
    setSaveStatus(data.noteError || "เพิ่ม Todo แล้ว", data.noteError ? "error" : "ok");
    renderTodosInPanel();
  } catch (error) {
    setSaveStatus(error.message, "error");
  }
});

chatSearch.addEventListener("input", renderConversations);
retryButton.addEventListener("click", refreshStatus);

settingsButton.addEventListener("click", () => {
  if (settingsDialog.showModal) {
    settingsDialog.showModal();
  }
});

settingRagEnabled.addEventListener("change", () => {
  state.ragEnabled = settingRagEnabled.checked;
  localStorage.setItem(RAG_STORAGE_KEY, String(state.ragEnabled));
  renderNotes();
  setSaveStatus(state.ragEnabled ? "RAG enabled" : "RAG disabled");
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  sendMessage();
});

input.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    sendMessage();
  }
});

input.addEventListener("input", autoResizeInput);

async function boot() {
  setSaveStatus("กำลังโหลด dashboard...");
  await Promise.all([loadConversations(), loadSideData(), refreshStatus()]);
  setSaveStatus("พร้อมใช้งาน");
  renderAll();
  input.focus();
}

boot().catch((error) => {
  setSaveStatus(error.message, "error");
  renderAll();
});

setInterval(refreshStatus, 30000);

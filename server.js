const express = require("express");
const fs = require("fs/promises");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;
const OLLAMA_URL = process.env.OLLAMA_URL || "http://localhost:11434";
const OLLAMA_CHAT_URL = `${OLLAMA_URL}/api/chat`;
const MODEL = process.env.OLLAMA_MODEL || "misaki-ai";
const OBSIDIAN_VAULT = process.env.OBSIDIAN_VAULT || "D:\\code\\AI\\misaki-ai\\Misaki Brain";
const DAILY_NOTES_FOLDER = process.env.DAILY_NOTES_FOLDER || "04 Daily Notes";
const MEMORY_FILE = process.env.MEMORY_FILE || "02 Knowledge\\Misaki Memory.md";
const TODO_FILE = process.env.TODO_FILE || "02 Knowledge\\Misaki Todo.md";
const VAULT_NAME = process.env.OBSIDIAN_VAULT_NAME || "Misaki Brain";
const RAG_ENABLED_DEFAULT = process.env.RAG_ENABLED !== "false";
const RAG_MAX_NOTES = 5;
const RAG_MAX_EXCERPT_LENGTH = 520;
const RAG_MAX_CONTEXT_LENGTH = 3600;
const DATA_DIR = path.join(__dirname, "data");
const CONVERSATIONS_FILE = path.join(DATA_DIR, "conversations.json");
const LOCAL_MEMORY_FILE = path.join(DATA_DIR, "memory.json");
const LOCAL_TODOS_FILE = path.join(DATA_DIR, "todos.json");

app.use(express.json({ limit: "5mb" }));
app.use(express.static(path.join(__dirname, "public")));

function nowIso() {
  return new Date().toISOString();
}

function getToday() {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function createId() {
  if (crypto && crypto.randomUUID) {
    return crypto.randomUUID();
  }

  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function sanitizeFileName(value) {
  const clean = String(value || "New Chat")
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "")
    .replace(/\s+/g, " ")
    .trim();

  return (clean || "New Chat").slice(0, 72);
}

function titleFromMessage(value) {
  const clean = String(value || "New Chat").replace(/\s+/g, " ").trim();
  return sanitizeFileName(clean.slice(0, 48));
}

function obsidianPath(relativePath) {
  return path.join(OBSIDIAN_VAULT, relativePath);
}

function safeRelativePath(filePath) {
  const vaultRoot = path.resolve(OBSIDIAN_VAULT);
  const resolved = path.resolve(filePath);

  if (resolved !== vaultRoot && !resolved.startsWith(`${vaultRoot}${path.sep}`)) {
    return null;
  }

  return path.relative(vaultRoot, resolved).replace(/\\/g, "/");
}

function dailyNotePath(title) {
  const fileName = `${getToday()} - ${sanitizeFileName(title)}.md`;
  return path.join(OBSIDIAN_VAULT, DAILY_NOTES_FOLDER, fileName);
}

function formatMarkdownMessage(role, content) {
  const label = role === "assistant" ? "Misaki" : "First";
  return `\n\n### ${label}\n\n${String(content || "").trim()}\n`;
}

async function ensureDataDir() {
  await fs.mkdir(DATA_DIR, { recursive: true });
}

async function readJson(filePath, fallback) {
  try {
    const content = await fs.readFile(filePath, "utf8");
    return JSON.parse(content);
  } catch {
    return fallback;
  }
}

async function writeJson(filePath, value) {
  await ensureDataDir();
  await fs.writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

async function readConversations() {
  const conversations = await readJson(CONVERSATIONS_FILE, []);
  return Array.isArray(conversations) ? conversations : [];
}

async function writeConversations(conversations) {
  await writeJson(CONVERSATIONS_FILE, conversations);
}

async function appendMarkdown(filePath, header, entry) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });

  try {
    await fs.access(filePath);
  } catch {
    await fs.writeFile(filePath, header, "utf8");
  }

  await fs.appendFile(filePath, entry, "utf8");
  return filePath;
}

async function appendChatToObsidian({ title, userMessage, assistantMessage }) {
  const notePath = dailyNotePath(title);
  const header = `# ${getToday()} - ${sanitizeFileName(title)}\n\n- Model: ${MODEL}\n- Ollama URL: ${OLLAMA_URL}\n- Created by: Misaki Dashboard\n`;
  const entry = [
    formatMarkdownMessage("user", userMessage),
    formatMarkdownMessage("assistant", assistantMessage)
  ].join("");

  return appendMarkdown(notePath, header, entry);
}

async function appendMemoryToObsidian(content) {
  const filePath = obsidianPath(MEMORY_FILE);
  const header = "# Misaki Memory\n\n";
  const entry = `\n- ${String(content).trim()}\n`;
  return appendMarkdown(filePath, header, entry);
}

async function appendTodoToObsidian(content) {
  const filePath = obsidianPath(TODO_FILE);
  const header = "# Misaki Todo\n\n";
  const entry = `\n- [ ] ${String(content).trim()}\n`;
  return appendMarkdown(filePath, header, entry);
}

async function getRecentNotes() {
  const notesDir = path.join(OBSIDIAN_VAULT, DAILY_NOTES_FOLDER);

  try {
    const files = await fs.readdir(notesDir, { withFileTypes: true });
    return files
      .filter((file) => file.isFile() && file.name.toLowerCase().endsWith(".md"))
      .map((file) => ({
        title: file.name.replace(/\.md$/i, ""),
        path: path.join(notesDir, file.name)
      }))
      .slice(-8)
      .reverse();
  } catch {
    return [];
  }
}

function sanitizeMessages(messages) {
  return messages
    .filter((message) => message && (message.role === "user" || message.role === "assistant"))
    .map((message) => ({
      role: message.role,
      content: String(message.content || "")
    }))
    .filter((message) => message.content.trim());
}

function extractKeywords(message) {
  const raw = String(message || "").toLowerCase();
  const stopwords = new Set([
    "the", "and", "for", "with", "that", "this", "from", "into", "คือ", "อะไร",
    "ช่วย", "หน่อย", "ครับ", "ค่ะ", "คะ", "ได้", "ให้", "ของ", "ใน", "ที่", "และ"
  ]);
  const words = raw.match(/[\p{L}\p{N}_-]+/gu) || [];
  const keywords = words
    .map((word) => word.trim())
    .filter((word) => word.length >= 2 && !stopwords.has(word));

  return [...new Set(keywords)].slice(0, 24);
}

function shouldIgnoreVaultPath(fullPath) {
  const relative = safeRelativePath(fullPath);

  if (!relative) {
    return true;
  }

  const parts = relative.split("/");
  return parts.includes(".obsidian") || parts.includes("99 Templates");
}

async function collectMarkdownFiles(dirPath, output = []) {
  const vaultRoot = path.resolve(OBSIDIAN_VAULT);
  const resolvedDir = path.resolve(dirPath);

  if (resolvedDir !== vaultRoot && !resolvedDir.startsWith(`${vaultRoot}${path.sep}`)) {
    return output;
  }

  let entries = [];

  try {
    entries = await fs.readdir(resolvedDir, { withFileTypes: true });
  } catch {
    return output;
  }

  for (const entry of entries) {
    const fullPath = path.join(resolvedDir, entry.name);

    if (shouldIgnoreVaultPath(fullPath)) {
      continue;
    }

    if (entry.isDirectory()) {
      await collectMarkdownFiles(fullPath, output);
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith(".md")) {
      output.push(fullPath);
    }
  }

  return output;
}

function countMatches(text, keyword) {
  if (!keyword) {
    return 0;
  }

  let count = 0;
  let index = 0;

  while ((index = text.indexOf(keyword, index)) !== -1) {
    count += 1;
    index += keyword.length;
  }

  return count;
}

function makeExcerpt(content, keywords) {
  const compact = String(content || "").replace(/\s+/g, " ").trim();

  if (!compact) {
    return "";
  }

  const lower = compact.toLowerCase();
  const positions = keywords
    .map((keyword) => lower.indexOf(keyword.toLowerCase()))
    .filter((index) => index >= 0);
  const center = positions.length ? Math.min(...positions) : 0;
  const start = Math.max(0, center - 170);
  const excerpt = compact.slice(start, start + RAG_MAX_EXCERPT_LENGTH);

  return `${start > 0 ? "... " : ""}${excerpt}${start + RAG_MAX_EXCERPT_LENGTH < compact.length ? " ..." : ""}`;
}

function scoreNote({ content, fileName, relativePath }, keywords) {
  const lowerContent = content.toLowerCase();
  const lowerFile = fileName.toLowerCase();
  const lowerPath = relativePath.toLowerCase();
  let score = 0;

  for (const keyword of keywords) {
    const lowerKeyword = keyword.toLowerCase();
    score += countMatches(lowerContent, lowerKeyword);
    score += countMatches(lowerFile, lowerKeyword) * 4;
    score += countMatches(lowerPath, lowerKeyword) * 2;
  }

  return score;
}

function obsidianOpenUrl(relativePath) {
  const file = relativePath.replace(/\\/g, "/");
  return `obsidian://open?vault=${encodeURIComponent(VAULT_NAME)}&file=${encodeURIComponent(file)}`;
}

async function searchVaultNotes(query) {
  const keywords = extractKeywords(query);

  if (!keywords.length) {
    return [];
  }

  try {
    const stat = await fs.stat(OBSIDIAN_VAULT);

    if (!stat.isDirectory()) {
      return [];
    }
  } catch {
    return [];
  }

  const files = await collectMarkdownFiles(OBSIDIAN_VAULT);
  const results = [];

  for (const filePath of files) {
    const relativePath = safeRelativePath(filePath);

    if (!relativePath || relativePath.includes("../")) {
      continue;
    }

    let content = "";

    try {
      content = await fs.readFile(filePath, "utf8");
    } catch {
      continue;
    }

    const safeContent = content.slice(0, 120000);
    const fileName = path.basename(filePath);
    const score = scoreNote({ content: safeContent, fileName, relativePath }, keywords);

    if (score <= 0) {
      continue;
    }

    results.push({
      fileName,
      relativePath,
      score,
      excerpt: makeExcerpt(safeContent, keywords),
      openUrl: obsidianOpenUrl(relativePath)
    });
  }

  return results
    .sort((a, b) => b.score - a.score || a.relativePath.localeCompare(b.relativePath))
    .slice(0, RAG_MAX_NOTES);
}

function buildRagContext(notes) {
  if (!notes.length) {
    return null;
  }

  let context = "Relevant Obsidian notes. Use only if helpful. If they are not relevant, answer normally.\n";

  for (const note of notes) {
    const block = `\n[${note.fileName} | ${note.relativePath} | score ${note.score}]\n${note.excerpt}\n`;

    if ((context + block).length > RAG_MAX_CONTEXT_LENGTH) {
      break;
    }

    context += block;
  }

  return {
    role: "system",
    content: context
  };
}

async function callOllama(messages, contextMessage = null) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 120000);

  try {
    const response = await fetch(OLLAMA_CHAT_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: MODEL,
        messages: contextMessage ? [contextMessage, ...messages] : messages,
        stream: false,
        think: false
      }),
      signal: controller.signal
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(body || `Ollama returned HTTP ${response.status}.`);
    }

    const data = await response.json();
    return data && data.message && typeof data.message.content === "string"
      ? data.message.content
      : "";
  } finally {
    clearTimeout(timeout);
  }
}

app.get("/api/settings", (req, res) => {
  res.json({
    model: MODEL,
    ollamaUrl: OLLAMA_URL,
    obsidianVault: OBSIDIAN_VAULT,
    dailyNotesFolder: DAILY_NOTES_FOLDER,
    memoryFile: MEMORY_FILE,
    todoFile: TODO_FILE,
    ragEnabledDefault: RAG_ENABLED_DEFAULT,
    vaultName: VAULT_NAME
  });
});

app.get("/api/status", async (req, res) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3000);
  let ollamaOnline = false;
  let obsidianConnected = false;

  try {
    const response = await fetch(`${OLLAMA_URL}/api/tags`, {
      method: "GET",
      signal: controller.signal
    });
    ollamaOnline = response.ok;
  } catch {
    ollamaOnline = false;
  } finally {
    clearTimeout(timeout);
  }

  try {
    await fs.mkdir(path.join(OBSIDIAN_VAULT, DAILY_NOTES_FOLDER), { recursive: true });
    obsidianConnected = true;
  } catch {
    obsidianConnected = false;
  }

  res.json({
    model: MODEL,
    ollamaUrl: OLLAMA_URL,
    ollamaOnline,
    obsidianConnected,
    obsidianVault: OBSIDIAN_VAULT,
    dailyNotesFolder: DAILY_NOTES_FOLDER,
    memoryFile: MEMORY_FILE,
    todoFile: TODO_FILE,
    ragEnabledDefault: RAG_ENABLED_DEFAULT,
    vaultName: VAULT_NAME
  });
});

app.get("/api/conversations", async (req, res) => {
  const conversations = await readConversations();
  res.json({ conversations });
});

app.post("/api/conversations", async (req, res) => {
  const conversations = await readConversations();
  const chat = {
    id: createId(),
    title: sanitizeFileName(req.body.title || "แชตใหม่"),
    createdAt: nowIso(),
    updatedAt: nowIso(),
    pinned: false,
    messages: [],
    notePath: null
  };

  conversations.unshift(chat);
  await writeConversations(conversations);
  res.status(201).json({ chat });
});

app.patch("/api/conversations/:id", async (req, res) => {
  const conversations = await readConversations();
  const chat = conversations.find((item) => item.id === req.params.id);

  if (!chat) {
    return res.status(404).json({ error: "Conversation not found." });
  }

  if (typeof req.body.title === "string" && req.body.title.trim()) {
    chat.title = sanitizeFileName(req.body.title);
  }

  if (typeof req.body.pinned === "boolean") {
    chat.pinned = req.body.pinned;
  }

  if (req.body.clearMessages === true) {
    chat.messages = [];
  }

  chat.updatedAt = nowIso();
  await writeConversations(conversations);
  res.json({ chat });
});

app.delete("/api/conversations/:id", async (req, res) => {
  const conversations = await readConversations();
  const next = conversations.filter((item) => item.id !== req.params.id);
  await writeConversations(next);
  res.json({ ok: true });
});

app.post("/api/conversations/:id/chat", async (req, res) => {
  const conversations = await readConversations();
  const chat = conversations.find((item) => item.id === req.params.id);
  const userContent = String(req.body.content || "").trim();
  const ragEnabled = req.body.ragEnabled !== false;

  if (!chat) {
    return res.status(404).json({ error: "Conversation not found." });
  }

  if (!userContent) {
    return res.status(400).json({ error: "Message is required." });
  }

  if (!chat.messages.length && chat.title === "แชตใหม่") {
    chat.title = titleFromMessage(userContent);
  }

  const userMessage = {
    id: createId(),
    role: "user",
    content: userContent,
    createdAt: nowIso()
  };
  chat.messages.push(userMessage);
  chat.updatedAt = nowIso();
  await writeConversations(conversations);

  try {
    const retrievedNotes = ragEnabled ? await searchVaultNotes(userContent) : [];
    const contextMessage = buildRagContext(retrievedNotes);
    const ollamaMessages = sanitizeMessages(chat.messages);
    const assistantContent = await callOllama(ollamaMessages, contextMessage);
    const assistantMessage = {
      id: createId(),
      role: "assistant",
      content: assistantContent || "(No response content)",
      retrievedNotes,
      createdAt: nowIso()
    };
    chat.messages.push(assistantMessage);
    chat.updatedAt = nowIso();

    let notePath = null;
    let noteError = null;

    try {
      notePath = await appendChatToObsidian({
        title: chat.title,
        userMessage: userContent,
        assistantMessage: assistantMessage.content
      });
      chat.notePath = notePath;
    } catch (error) {
      noteError = error && error.message ? error.message : "Unable to save chat to Obsidian.";
    }

    await writeConversations(conversations);
    res.json({ chat, assistantMessage, notePath, noteError, retrievedNotes });
  } catch (error) {
    const errorMessage = error.name === "AbortError"
      ? "Ollama took too long to respond. Try again after the model finishes loading."
      : error.message || "Unable to contact Ollama. Check that Ollama is running and try again.";
    const assistantError = {
      id: createId(),
      role: "assistant",
      content: errorMessage,
      error: true,
      createdAt: nowIso()
    };

    chat.messages.push(assistantError);
    chat.updatedAt = nowIso();
    await writeConversations(conversations);
    res.status(503).json({ error: errorMessage, chat });
  }
});

app.get("/api/memory", async (req, res) => {
  const memory = await readJson(LOCAL_MEMORY_FILE, []);
  res.json({ memory: Array.isArray(memory) ? memory : [] });
});

app.post("/api/memory", async (req, res) => {
  const content = String(req.body.content || "").trim();

  if (!content) {
    return res.status(400).json({ error: "Memory content is required." });
  }

  const memory = await readJson(LOCAL_MEMORY_FILE, []);
  const item = { id: createId(), content, createdAt: nowIso() };
  const next = Array.isArray(memory) ? [item, ...memory] : [item];
  let notePath = null;
  let noteError = null;

  try {
    notePath = await appendMemoryToObsidian(content);
  } catch (error) {
    noteError = error && error.message ? error.message : "Unable to write memory file.";
  }

  await writeJson(LOCAL_MEMORY_FILE, next);
  res.status(201).json({ item, memory: next, notePath, noteError });
});

app.get("/api/todos", async (req, res) => {
  const todos = await readJson(LOCAL_TODOS_FILE, []);
  res.json({ todos: Array.isArray(todos) ? todos : [] });
});

app.post("/api/todos", async (req, res) => {
  const content = String(req.body.content || "").trim();

  if (!content) {
    return res.status(400).json({ error: "Todo content is required." });
  }

  const todos = await readJson(LOCAL_TODOS_FILE, []);
  const item = { id: createId(), content, done: false, createdAt: nowIso() };
  const next = Array.isArray(todos) ? [item, ...todos] : [item];
  let notePath = null;
  let noteError = null;

  try {
    notePath = await appendTodoToObsidian(content);
  } catch (error) {
    noteError = error && error.message ? error.message : "Unable to write todo file.";
  }

  await writeJson(LOCAL_TODOS_FILE, next);
  res.status(201).json({ item, todos: next, notePath, noteError });
});

app.patch("/api/todos/:id", async (req, res) => {
  const todos = await readJson(LOCAL_TODOS_FILE, []);
  const todo = Array.isArray(todos) ? todos.find((item) => item.id === req.params.id) : null;

  if (!todo) {
    return res.status(404).json({ error: "Todo not found." });
  }

  if (typeof req.body.done === "boolean") {
    todo.done = req.body.done;
  }

  todo.updatedAt = nowIso();
  await writeJson(LOCAL_TODOS_FILE, todos);
  res.json({ todo, todos });
});

app.get("/api/notes/recent", async (req, res) => {
  const notes = await getRecentNotes();
  res.json({ notes });
});

app.listen(PORT, () => {
  console.log(`Misaki dashboard running at http://localhost:${PORT}`);
});

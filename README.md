# Misaki Dashboard

A local desktop-style AI dashboard for the `misaki-ai` Ollama model, with browser-session conversations and automatic Obsidian Daily Notes logging.

## Requirements

- Node.js 18 or newer
- Ollama running locally
- The `misaki-ai` model available in Ollama

## Install and Run

Open PowerShell in this project folder and run:

```powershell
npm install
npm start
```

Then open:

```powershell
http://localhost:3000
```

## Default Settings

The app uses these defaults:

```powershell
Model: misaki-ai
Ollama URL: http://localhost:11434
Obsidian Vault Path: D:\code\AI\misaki-ai\Misaki Brain
Daily Notes Folder: 04 Daily Notes
Memory File: 02 Knowledge\Misaki Memory.md
Todo File: 02 Knowledge\Misaki Todo.md
```

To override them in PowerShell:

```powershell
$env:OLLAMA_MODEL="misaki-ai"
$env:OLLAMA_URL="http://localhost:11434"
$env:OBSIDIAN_VAULT="D:\code\AI\misaki-ai\Misaki Brain"
$env:DAILY_NOTES_FOLDER="04 Daily Notes"
$env:MEMORY_FILE="02 Knowledge\Misaki Memory.md"
npm start
```

## Ollama

Start Ollama before chatting:

```powershell
ollama serve
```

If the model is not installed yet, install or create the `misaki-ai` model according to your local Ollama setup. The app sends chat requests to:

```powershell
http://localhost:11434/api/chat
```

Every request uses:

```json
{
  "model": "misaki-ai",
  "stream": false,
  "think": false
}
```

## What Works Now

- Conversations persist locally in `data\conversations.json`
- New Chat, Rename, Pin, Delete, and Clear Chat use backend APIs
- Successful chat replies are appended to Obsidian Daily Notes
- Memory entries are saved locally in `data\memory.json` and appended to the Obsidian memory file
- Todo entries are saved locally in `data\todos.json` and appended to the Obsidian todo file
- Recent Daily Notes appear in the right panel when available
- Keyword-based RAG reads Markdown notes from the Obsidian vault before sending chat to Ollama
- RAG ignores `.obsidian` and `99 Templates`
- The right panel shows the top 5 relevant notes with score, excerpt, relative path, and an Obsidian open link
- RAG can be turned on or off from Settings and is enabled by default
- File attachment is intentionally disabled until the core workflow is stable

No authentication is included yet.

Each successful chat exchange is appended to a Markdown file such as:

```powershell
D:\code\AI\misaki-ai\Misaki Brain\04 Daily Notes\2026-06-11 - ทำ Dashboard ต่อ.md
```

## Test RAG

1. Make sure Ollama is running:

```powershell
ollama list
```

2. Start the dashboard:

```powershell
npm start
```

3. Open:

```powershell
http://localhost:3000
```

4. Ask about something that exists in the vault, such as:

```powershell
Misaki AI dashboard
```

5. Check the right panel. It should show up to 5 relevant notes with an `Open in Obsidian` link.

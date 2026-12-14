(() => {
  "use strict";

  const SESSIONS_KEY = "pdf_rag_sessions_v1";
  const MAX_TEXTAREA_HEIGHT = 160;
  const TITLE_MAX_LEN = 45;
  const DESKTOP_DOCK_BREAKPOINT = 1024;

  const workspace = document.getElementById("workspace");
  const sidebarToggle = document.getElementById("sidebar-toggle");
  const sidebarList = document.getElementById("sidebar-list");
  const sidebarFooter = document.getElementById("sidebar-footer");
  const clearHistoryBtn = document.getElementById("clear-history-btn");
  const sidebarBackdrop = document.getElementById("sidebar-backdrop");
  const newChatBtn = document.getElementById("new-chat-btn");
  const sidebarNewChatBtn = document.getElementById("sidebar-new-chat-btn");

  const chatViewport = document.getElementById("chat-viewport");
  const chatFeed = document.getElementById("chat-feed");
  const emptyStateTemplate = document.getElementById("empty-state").cloneNode(true);
  const chatForm = document.getElementById("chat-form");
  const messageInput = document.getElementById("message-input");
  const sendBtn = document.getElementById("send-btn");
  const statusPill = document.getElementById("status-pill");
  const statusText = document.getElementById("status-text");
  const errorBanner = document.getElementById("error-banner");
  const errorMessage = document.getElementById("error-message");
  const errorDismiss = document.getElementById("error-dismiss");

  let sessions = [];
  let sessionId = createSessionId();
  let messages = [];
  let isLoading = false;
  let activeController = null;

  function createSessionId() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    return "session-" + Date.now() + "-" + Math.random().toString(16).slice(2, 10);
  }

  function formatTimestamp(date) {
    return date.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    });
  }

  function formatRelativeTime(epochMs) {
    if (typeof epochMs !== "number" || Number.isNaN(epochMs)) {
      return "";
    }
    const diffSec = Math.max(0, Math.floor((Date.now() - epochMs) / 1000));
    if (diffSec < 60) {
      return "Just now";
    }
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) {
      return diffMin + "m ago";
    }
    const diffHours = Math.floor(diffMin / 60);
    if (diffHours < 24) {
      return diffHours + "h ago";
    }
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays === 1) {
      return "Yesterday";
    }
    if (diffDays < 7) {
      return diffDays + "d ago";
    }
    return new Date(epochMs).toLocaleDateString([], {
      month: "short",
      day: "numeric",
    });
  }

  function generateChatTitle(firstMessage) {
    const clean = String(firstMessage ?? "").replace(/\s+/g, " ").trim();
    if (!clean) {
      return "New Conversation";
    }
    if (clean.length <= TITLE_MAX_LEN) {
      return clean;
    }
    return clean.slice(0, TITLE_MAX_LEN).trimEnd() + "…";
  }

  function loadSessionsFromStorage() {
    try {
      const raw = sessionStorage.getItem(SESSIONS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.filter(
            (s) =>
              s &&
              typeof s.id === "string" &&
              typeof s.title === "string" &&
              Array.isArray(s.messages)
          );
        }
      }
    } catch (_) {
      // Ignore storage or parse errors.
    }
    return [];
  }

  function persistSessions() {
    try {
      sessionStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions));
    } catch (_) {
      // Ignore storage quota or privacy mode errors.
    }
  }

  function upsertCurrentSession() {
    if (messages.length === 0) {
      return;
    }

    const firstUserMsg = messages.find((m) => m && m.role === "user");
    const existingIndex = sessions.findIndex((s) => s.id === sessionId);
    const title =
      existingIndex >= 0
        ? sessions[existingIndex].title
        : generateChatTitle(firstUserMsg ? firstUserMsg.text : "New Conversation");
    const updatedSession = {
      id: sessionId,
      title,
      timestamp: Date.now(),
      messages: messages.slice(),
    };

    if (existingIndex >= 0) {
      sessions[existingIndex] = updatedSession;
    } else {
      sessions.unshift(updatedSession);
    }

    sessions.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    persistSessions();
    renderSidebar();
  }

  function createPencilIcon() {
    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "13");
    svg.setAttribute("height", "13");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");

    const path1 = document.createElementNS(svgNS, "path");
    path1.setAttribute("d", "M12 20h9");
    const path2 = document.createElementNS(svgNS, "path");
    path2.setAttribute("d", "M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z");

    svg.appendChild(path1);
    svg.appendChild(path2);
    return svg;
  }

  function renderSidebar() {
    sidebarList.replaceChildren();

    const ordered = [...sessions].sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    sidebarFooter.hidden = ordered.length === 0;

    if (ordered.length === 0) {
      const emptyNote = document.createElement("div");
      emptyNote.className = "sidebar-empty";
      emptyNote.textContent = "No recent chats yet.";
      sidebarList.appendChild(emptyNote);
      return;
    }

    ordered.forEach((session) => {
      const item = document.createElement("div");
      item.className = "chat-item";
      item.setAttribute("role", "listitem");
      if (session.id === sessionId && messages.length > 0) {
        item.classList.add("is-active");
      }

      const selectBtn = document.createElement("button");
      selectBtn.type = "button";
      selectBtn.className = "chat-item-select";
      selectBtn.dataset.sessionId = session.id;

      const titleEl = document.createElement("span");
      titleEl.className = "chat-item-title";
      titleEl.textContent = session.title;

      const timeEl = document.createElement("span");
      timeEl.className = "chat-item-time";
      timeEl.textContent = formatRelativeTime(session.timestamp);

      selectBtn.appendChild(titleEl);
      selectBtn.appendChild(timeEl);

      const actions = document.createElement("div");
      actions.className = "chat-item-actions";

      const renameBtn = document.createElement("button");
      renameBtn.type = "button";
      renameBtn.className = "chat-item-rename";
      renameBtn.dataset.renameId = session.id;
      renameBtn.setAttribute("aria-label", "Rename chat: " + session.title);
      renameBtn.title = "Rename chat";
      renameBtn.appendChild(createPencilIcon());

      const deleteBtn = document.createElement("button");
      deleteBtn.type = "button";
      deleteBtn.className = "chat-item-delete";
      deleteBtn.dataset.deleteId = session.id;
      deleteBtn.setAttribute("aria-label", "Delete chat: " + session.title);
      deleteBtn.title = "Delete chat";
      deleteBtn.textContent = "×";

      actions.appendChild(renameBtn);
      actions.appendChild(deleteBtn);

      item.appendChild(selectBtn);
      item.appendChild(actions);
      sidebarList.appendChild(item);
    });
  }

  function startInlineRename(itemEl, targetId) {
    const targetSession = sessions.find((s) => s.id === targetId);
    if (!targetSession) {
      return;
    }

    const wrap = document.createElement("div");
    wrap.className = "chat-item-rename-wrap";

    const input = document.createElement("input");
    input.type = "text";
    input.className = "chat-item-rename-input";
    input.value = targetSession.title;
    input.maxLength = 80;
    input.setAttribute("aria-label", "Edit chat title");

    wrap.appendChild(input);
    itemEl.replaceChildren(wrap);
    input.focus();
    input.select();

    let finished = false;

    function commitRename() {
      if (finished) {
        return;
      }
      finished = true;
      const nextTitle = input.value.trim();
      if (nextTitle && nextTitle !== targetSession.title) {
        targetSession.title = nextTitle;
        persistSessions();
      }
      renderSidebar();
    }

    function cancelRename() {
      if (finished) {
        return;
      }
      finished = true;
      renderSidebar();
    }

    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        commitRename();
      } else if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        cancelRename();
      }
    });

    input.addEventListener("blur", commitRename);
  }

  function isOverlayMode() {
    return window.innerWidth < DESKTOP_DOCK_BREAKPOINT;
  }

  function setSidebarOpen(open) {
    workspace.classList.toggle("sidebar-open", open);
    sidebarToggle.setAttribute("aria-expanded", open ? "true" : "false");
    sidebarBackdrop.hidden = !(open && isOverlayMode());
    if (open) {
      renderSidebar();
    }
  }

  function scrollToBottom(instant) {
    chatViewport.scrollTo({
      top: chatViewport.scrollHeight,
      behavior: instant ? "auto" : "smooth",
    });
  }

  function autoResizeInput() {
    messageInput.style.height = "auto";
    const nextHeight = Math.min(messageInput.scrollHeight, MAX_TEXTAREA_HEIGHT);
    messageInput.style.height = nextHeight + "px";
  }

  function setLoadingState(loading) {
    isLoading = loading;
    sendBtn.disabled = loading;
    statusPill.classList.toggle("is-querying", loading);
    statusText.textContent = loading ? "PDF RAG // QUERYING" : "PDF RAG // ONLINE";
  }

  function showError(message) {
    errorMessage.textContent = message;
    errorBanner.hidden = false;
  }

  function hideError() {
    errorBanner.hidden = true;
    errorMessage.textContent = "";
  }

  function removeEmptyState() {
    const emptyEl = document.getElementById("empty-state");
    if (emptyEl) {
      emptyEl.remove();
    }
  }

  function createBotAvatar() {
    const badge = document.createElement("div");
    badge.className = "bot-avatar";
    badge.setAttribute("aria-hidden", "true");

    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "16");
    svg.setAttribute("height", "16");
    svg.setAttribute("fill", "none");

    const path = document.createElementNS(svgNS, "path");
    path.setAttribute("d", "M12 3L14.5 9.5L21 12L14.5 14.5L12 21L9.5 14.5L3 12L9.5 9.5L12 3Z");
    path.setAttribute("fill", "currentColor");

    svg.appendChild(path);
    badge.appendChild(svg);
    return badge;
  }

  function appendInlineFormatted(parent, text) {
    const tokenRegex = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*\n]+\*|\[[^\]]+\]\(https?:\/\/[^\s)]+\))/g;
    let lastIndex = 0;
    let match;

    while ((match = tokenRegex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        parent.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
      }

      const token = match[0];
      if (token.startsWith("`") && token.endsWith("`")) {
        const code = document.createElement("code");
        code.textContent = token.slice(1, -1);
        parent.appendChild(code);
      } else if (token.startsWith("**") && token.endsWith("**")) {
        const strong = document.createElement("strong");
        strong.textContent = token.slice(2, -2);
        parent.appendChild(strong);
      } else if (token.startsWith("*") && token.endsWith("*")) {
        const em = document.createElement("em");
        em.textContent = token.slice(1, -1);
        parent.appendChild(em);
      } else if (token.startsWith("[")) {
        const linkMatch = /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(token);
        if (linkMatch) {
          const anchor = document.createElement("a");
          anchor.textContent = linkMatch[1];
          anchor.href = linkMatch[2];
          anchor.target = "_blank";
          anchor.rel = "noopener noreferrer";
          parent.appendChild(anchor);
        } else {
          parent.appendChild(document.createTextNode(token));
        }
      }

      lastIndex = tokenRegex.lastIndex;
    }

    if (lastIndex < text.length) {
      parent.appendChild(document.createTextNode(text.slice(lastIndex)));
    }
  }

  function appendLinesWithBreaks(parent, lines) {
    lines.forEach((line, index) => {
      if (index > 0) {
        parent.appendChild(document.createElement("br"));
      }
      appendInlineFormatted(parent, line);
    });
  }

  function renderMarkdownBlocks(container, markdownText) {
    const lines = markdownText.replace(/\r\n/g, "\n").split("\n");
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();

      if (!trimmed) {
        i += 1;
        continue;
      }

      const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
      if (headingMatch) {
        const level = headingMatch[1].length;
        const heading = document.createElement("h" + level);
        appendInlineFormatted(heading, headingMatch[2]);
        container.appendChild(heading);
        i += 1;
        continue;
      }

      if (trimmed.startsWith(">")) {
        const quoteLines = [];
        while (i < lines.length && lines[i].trim().startsWith(">")) {
          quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
          i += 1;
        }
        const blockquote = document.createElement("blockquote");
        appendLinesWithBreaks(blockquote, quoteLines);
        container.appendChild(blockquote);
        continue;
      }

      if (/^[-*]\s+/.test(trimmed)) {
        const ul = document.createElement("ul");
        while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
          const li = document.createElement("li");
          appendInlineFormatted(li, lines[i].trim().replace(/^[-*]\s+/, ""));
          ul.appendChild(li);
          i += 1;
        }
        container.appendChild(ul);
        continue;
      }

      if (/^\d+\.\s+/.test(trimmed)) {
        const ol = document.createElement("ol");
        while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
          const li = document.createElement("li");
          appendInlineFormatted(li, lines[i].trim().replace(/^\d+\.\s+/, ""));
          ol.appendChild(li);
          i += 1;
        }
        container.appendChild(ol);
        continue;
      }

      const paraLines = [];
      while (i < lines.length) {
        const currentTrimmed = lines[i].trim();
        if (
          !currentTrimmed ||
          /^(#{1,4})\s+/.test(currentTrimmed) ||
          currentTrimmed.startsWith(">") ||
          /^[-*]\s+/.test(currentTrimmed) ||
          /^\d+\.\s+/.test(currentTrimmed)
        ) {
          break;
        }
        paraLines.push(lines[i]);
        i += 1;
      }
      const p = document.createElement("p");
      appendLinesWithBreaks(p, paraLines);
      container.appendChild(p);
    }
  }

  function renderMarkdown(text) {
    const wrapper = document.createElement("div");
    wrapper.className = "message-content";

    const normalized = String(text ?? "").replace(/\r\n/g, "\n");
    const fenceRegex = /```([a-zA-Z0-9_-]*)[ \t]*\n([\s\S]*?)```/g;
    let lastIndex = 0;
    let match;

    while ((match = fenceRegex.exec(normalized)) !== null) {
      const before = normalized.slice(lastIndex, match.index);
      if (before.trim()) {
        renderMarkdownBlocks(wrapper, before);
      }

      const codeBlock = document.createElement("div");
      codeBlock.className = "code-block";

      const header = document.createElement("div");
      header.className = "code-block-header";
      header.textContent = match[1] ? match[1] : "code";

      const pre = document.createElement("pre");
      const code = document.createElement("code");
      code.textContent = match[2].replace(/\n$/, "");
      pre.appendChild(code);

      codeBlock.appendChild(header);
      codeBlock.appendChild(pre);
      wrapper.appendChild(codeBlock);

      lastIndex = fenceRegex.lastIndex;
    }

    const remaining = normalized.slice(lastIndex);
    if (remaining.trim()) {
      renderMarkdownBlocks(wrapper, remaining);
    }

    if (!wrapper.hasChildNodes()) {
      const p = document.createElement("p");
      p.textContent = normalized;
      wrapper.appendChild(p);
    }

    return wrapper;
  }

  function formatSourceEntry(entry) {
    if (typeof entry === "string" || typeof entry === "number") {
      return String(entry);
    }
    if (entry && typeof entry === "object") {
      const name = entry.source || entry.title || entry.file || entry.document || "";
      const page = entry.page ?? entry.page_number ?? entry.pageNumber;
      if (name && page !== undefined && page !== null) {
        return name + " · p." + page;
      }
      if (page !== undefined && page !== null) {
        return "Page " + page;
      }
      if (name) {
        return String(name);
      }
    }
    return "";
  }

  function createSourcesElement(data) {
    const rawSources = data.sources ?? data.citations ?? data.pages;
    if (!Array.isArray(rawSources) || rawSources.length === 0) {
      return null;
    }

    const formatted = rawSources.map(formatSourceEntry).filter(Boolean);
    if (formatted.length === 0) {
      return null;
    }

    const container = document.createElement("div");
    container.className = "message-sources";

    const label = document.createElement("span");
    label.className = "sources-label";
    label.textContent = "SOURCES //";
    container.appendChild(label);

    formatted.forEach((labelText) => {
      const chip = document.createElement("span");
      chip.className = "source-chip";
      chip.textContent = labelText;
      container.appendChild(chip);
    });

    return container;
  }

  async function copyTextToClipboard(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      await navigator.clipboard.writeText(text);
      return;
    }
    const helper = document.createElement("textarea");
    helper.value = text;
    helper.setAttribute("readonly", "");
    helper.className = "sr-only";
    document.body.appendChild(helper);
    helper.select();
    const ok = document.execCommand("copy");
    helper.remove();
    if (!ok) {
      throw new Error("Clipboard copy failed.");
    }
  }

  function createBotHeader(rawText) {
    const header = document.createElement("div");
    header.className = "bot-header";

    const label = document.createElement("span");
    label.className = "bot-label";
    label.textContent = "ASSISTANT";

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "copy-btn";
    copyBtn.textContent = "COPY";
    copyBtn.setAttribute("aria-label", "Copy response to clipboard");

    let resetTimer = null;
    copyBtn.addEventListener("click", async () => {
      try {
        await copyTextToClipboard(rawText);
        copyBtn.textContent = "COPIED";
        copyBtn.classList.add("is-copied");
        if (resetTimer) {
          clearTimeout(resetTimer);
        }
        resetTimer = setTimeout(() => {
          copyBtn.textContent = "COPY";
          copyBtn.classList.remove("is-copied");
          resetTimer = null;
        }, 1500);
      } catch (_) {
        showError("Unable to copy response to clipboard.");
      }
    });

    header.appendChild(label);
    header.appendChild(copyBtn);
    return header;
  }

  function renderUserMessage(text, timestamp) {
    removeEmptyState();

    const row = document.createElement("article");
    row.className = "message-row user";

    const bubble = document.createElement("div");
    bubble.className = "user-bubble";
    bubble.textContent = text;

    const meta = document.createElement("time");
    meta.className = "message-meta";
    meta.textContent = timestamp;

    row.appendChild(bubble);
    row.appendChild(meta);
    chatFeed.appendChild(row);
  }

  function renderBotMessage(data, timestamp) {
    removeEmptyState();

    const row = document.createElement("article");
    row.className = "message-row bot";

    const layout = document.createElement("div");
    layout.className = "bot-layout";
    layout.appendChild(createBotAvatar());

    const body = document.createElement("div");
    body.className = "bot-body";
    body.appendChild(createBotHeader(data.answer));
    body.appendChild(renderMarkdown(data.answer));

    const sourcesEl = createSourcesElement(data);
    if (sourcesEl) {
      body.appendChild(sourcesEl);
    }

    layout.appendChild(body);

    const meta = document.createElement("time");
    meta.className = "message-meta";
    meta.textContent = timestamp;

    row.appendChild(layout);
    row.appendChild(meta);
    chatFeed.appendChild(row);
  }

  function appendTypingIndicator() {
    const row = document.createElement("article");
    row.className = "message-row bot";
    row.setAttribute("aria-label", "Assistant is generating a response");

    const layout = document.createElement("div");
    layout.className = "bot-layout";
    layout.appendChild(createBotAvatar());

    const body = document.createElement("div");
    body.className = "bot-body";

    const indicator = document.createElement("div");
    indicator.className = "typing-indicator";

    const dots = document.createElement("span");
    dots.className = "typing-dots";
    dots.setAttribute("aria-hidden", "true");
    dots.appendChild(document.createElement("span"));
    dots.appendChild(document.createElement("span"));
    dots.appendChild(document.createElement("span"));

    const label = document.createElement("span");
    label.textContent = "RETRIEVING // SYNTHESIZING";

    indicator.appendChild(dots);
    indicator.appendChild(label);
    body.appendChild(indicator);
    layout.appendChild(body);
    row.appendChild(layout);
    chatFeed.appendChild(row);
    scrollToBottom(false);

    return row;
  }

  function renderMessagesList(list) {
    chatFeed.replaceChildren();
    if (!list || list.length === 0) {
      chatFeed.appendChild(emptyStateTemplate.cloneNode(true));
      return;
    }

    list.forEach((entry) => {
      if (!entry || typeof entry.role !== "string") {
        return;
      }
      const ts = typeof entry.timestamp === "string" ? entry.timestamp : formatTimestamp(new Date());
      if (entry.role === "user" && typeof entry.text === "string") {
        renderUserMessage(entry.text, ts);
      } else if (entry.role === "bot" && typeof entry.answer === "string") {
        renderBotMessage(
          {
            answer: entry.answer,
            sources: entry.sources,
            citations: entry.citations,
            pages: entry.pages,
          },
          ts
        );
      }
    });

    scrollToBottom(true);
  }

  function startNewChat() {
    if (activeController) {
      activeController.abort();
      activeController = null;
    }

    // Save current conversation if it has messages before starting fresh.
    if (messages.length > 0) {
      upsertCurrentSession();
    }

    messages = [];
    sessionId = createSessionId();
    hideError();
    setLoadingState(false);
    renderMessagesList([]);
    renderSidebar();

    if (isOverlayMode()) {
      setSidebarOpen(false);
    }

    messageInput.focus();
  }

  function selectSession(targetId) {
    const target = sessions.find((s) => s.id === targetId);
    if (!target) {
      return;
    }

    if (activeController) {
      activeController.abort();
      activeController = null;
    }

    sessionId = target.id;
    messages = target.messages.slice();
    hideError();
    setLoadingState(false);
    renderMessagesList(messages);
    renderSidebar();

    if (isOverlayMode()) {
      setSidebarOpen(false);
    }

    messageInput.focus();
  }

  function deleteSession(targetId) {
    sessions = sessions.filter((s) => s.id !== targetId);
    persistSessions();

    if (targetId === sessionId) {
      if (activeController) {
        activeController.abort();
        activeController = null;
      }
      messages = [];
      sessionId = createSessionId();
      hideError();
      setLoadingState(false);
      renderMessagesList([]);
    }

    renderSidebar();
  }

  function clearAllHistory() {
    if (activeController) {
      activeController.abort();
      activeController = null;
    }

    sessions = [];
    try {
      sessionStorage.removeItem(SESSIONS_KEY);
    } catch (_) {
      // Ignore storage errors.
    }

    messages = [];
    sessionId = createSessionId();
    hideError();
    setLoadingState(false);
    renderMessagesList([]);
    renderSidebar();

    if (isOverlayMode()) {
      setSidebarOpen(false);
    }

    messageInput.focus();
  }

  function initializeApp() {
    sessions = loadSessionsFromStorage();
    sessionId = createSessionId();
    messages = [];
    renderMessagesList([]);
    renderSidebar();
    messageInput.focus();
  }

  async function sendMessage() {
    const text = messageInput.value.trim();
    if (!text || isLoading) {
      return;
    }

    hideError();

    const userTimestamp = formatTimestamp(new Date());
    renderUserMessage(text, userTimestamp);
    messages.push({ role: "user", text, timestamp: userTimestamp });
    upsertCurrentSession();
    scrollToBottom(false);

    messageInput.value = "";
    autoResizeInput();
    setLoadingState(true);

    const typingRow = appendTypingIndicator();
    activeController = new AbortController();

    try {
      const response = await fetch("/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
          session_id: sessionId,
        }),
        signal: activeController.signal,
      });

      if (!response.ok) {
        let detail = "Server returned status " + response.status;
        try {
          const errPayload = await response.json();
          if (errPayload && errPayload.detail) {
            detail = String(errPayload.detail);
          }
        } catch (_) {
          // Ignore JSON parse failure on non-JSON error responses.
        }
        throw new Error(detail);
      }

      const data = await response.json();
      if (!data || typeof data.answer !== "string") {
        throw new Error("Invalid response payload from server.");
      }

      typingRow.remove();

      const botTimestamp = formatTimestamp(new Date());
      renderBotMessage(data, botTimestamp);
      messages.push({
        role: "bot",
        answer: data.answer,
        sources: data.sources ?? data.citations ?? data.pages ?? null,
        timestamp: botTimestamp,
      });
      upsertCurrentSession();
      scrollToBottom(false);
    } catch (error) {
      typingRow.remove();
      if (error && error.name === "AbortError") {
        return;
      }
      const msg = error instanceof Error ? error.message : "Unable to reach the backend.";
      showError(msg);
    } finally {
      activeController = null;
      setLoadingState(false);
      messageInput.focus();
    }
  }

  chatForm.addEventListener("submit", (event) => {
    event.preventDefault();
    sendMessage();
  });

  messageInput.addEventListener("input", autoResizeInput);

  messageInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      sendMessage();
    }
  });

  sidebarToggle.addEventListener("click", () => {
    const isOpen = workspace.classList.contains("sidebar-open");
    setSidebarOpen(!isOpen);
  });

  sidebarBackdrop.addEventListener("click", () => {
    setSidebarOpen(false);
  });

  newChatBtn.addEventListener("click", startNewChat);
  sidebarNewChatBtn.addEventListener("click", startNewChat);
  clearHistoryBtn.addEventListener("click", clearAllHistory);
  errorDismiss.addEventListener("click", hideError);

  sidebarList.addEventListener("click", (event) => {
    const renameBtn = event.target.closest(".chat-item-rename");
    if (renameBtn) {
      event.stopPropagation();
      const renameId = renameBtn.dataset.renameId;
      const itemEl = renameBtn.closest(".chat-item");
      if (renameId && itemEl) {
        startInlineRename(itemEl, renameId);
      }
      return;
    }

    const deleteBtn = event.target.closest(".chat-item-delete");
    if (deleteBtn) {
      event.stopPropagation();
      const deleteId = deleteBtn.dataset.deleteId;
      if (deleteId) {
        deleteSession(deleteId);
      }
      return;
    }

    const selectBtn = event.target.closest(".chat-item-select");
    if (selectBtn) {
      const targetId = selectBtn.dataset.sessionId;
      if (targetId) {
        selectSession(targetId);
      }
    }
  });

  chatFeed.addEventListener("click", (event) => {
    const chip = event.target.closest(".starter-chip");
    if (!chip || isLoading) {
      return;
    }
    const promptText = chip.textContent.trim();
    if (!promptText) {
      return;
    }
    messageInput.value = promptText;
    autoResizeInput();
    sendMessage();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && workspace.classList.contains("sidebar-open")) {
      setSidebarOpen(false);
    }
  });

  window.addEventListener("resize", () => {
    const isOpen = workspace.classList.contains("sidebar-open");
    sidebarBackdrop.hidden = !(isOpen && isOverlayMode());
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializeApp);
  } else {
    initializeApp();
  }
})();

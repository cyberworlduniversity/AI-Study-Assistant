"use strict";

const $ = (id) => document.getElementById(id);
const STORAGE = "studyai_conversations_v2";
const PROFILE = "studyai_profile_v1";
const BOOKMARKS = "studyai_bookmarks_v1";
const MAX_SESSIONS = 60;
const MAX_MESSAGES_PER_SESSION = 200;
const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
const ALLOWED_TAGS = new Set(["B", "STRONG", "P", "EM", "I", "UL", "OL", "LI", "PRE", "CODE", "DIV", "SECTION", "SPAN", "BR", "A", "H3", "BUTTON", "DETAILS", "SUMMARY"]);
const ALLOWED_CLASSES = new Set(["message-note", "answer-title", "answer-section", "answer-block", "block-label", "example-card", "flow-card", "flow-step", "flow-arrow", "code-card", "code-wrap", "answer-points", "answer-actions", "topic-actions", "practice-answer", "source-note", "copy-answer", "code-copy", "bookmark-topic"]);
const STOP_WORDS = new Set(["what", "is", "the", "a", "an", "in", "on", "of", "for", "to", "about", "please", "explain", "show", "give", "me", "tell", "with", "and", "or", "மற்றும்", "ஒரு"]);

let library = [];
let allTopics = [];
let sessions = [];
let activeId = null;
let busy = false;
let requestNumber = 0;
let pinnedOnly = false;
let profile = {};
const messages = $("messages");
const query = $("query");
const thinking = $("thinking");

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
}

function safeMarkup(markup) {
  const parsed = new DOMParser().parseFromString(String(markup ?? ""), "text/html");
  const forbidden = new Set(["SCRIPT", "STYLE", "IFRAME", "OBJECT", "EMBED", "SVG", "MATH", "FORM", "INPUT", "VIDEO", "AUDIO"]);
  function clean(node) {
    if (node.nodeType === Node.TEXT_NODE) return esc(node.textContent);
    if (node.nodeType !== Node.ELEMENT_NODE) return "";
    const tag = node.tagName;
    if (forbidden.has(tag)) return "";
    const children = Array.from(node.childNodes).map(clean).join("");
    if (!ALLOWED_TAGS.has(tag)) return children;
    const classes = String(node.getAttribute("class") || "").split(/\s+/).filter((name) => ALLOWED_CLASSES.has(name));
    let attrs = classes.length ? ` class="${esc(classes.join(" "))}"` : "";
    if (tag === "BUTTON" && node.classList.contains("bookmark-topic")) {
      const recordId = node.getAttribute("data-record-id") || "";
      if (/^[A-Za-z0-9._/-]{2,180}$/.test(recordId)) attrs += ` data-record-id="${esc(recordId)}"`;
    }
    if (tag === "BUTTON") attrs += ' type="button"';
    if (tag === "A") {
      let url;
      try { url = new URL(node.getAttribute("href") || ""); } catch (_) { url = null; }
      if (url?.protocol === "https:") attrs += ` href="${esc(url.href)}" target="_blank" rel="noopener noreferrer"`;
      else return children;
    }
    return tag === "BR" ? "<br>" : `<${tag.toLowerCase()}${attrs}>${children}</${tag.toLowerCase()}>`;
  }
  return Array.from(parsed.body.childNodes).map(clean).join("");
}

function plainText(markup) {
  return new DOMParser().parseFromString(String(markup ?? ""), "text/html").body.textContent || "";
}

function newId() { return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`; }
function parseArray(key) {
  try { const value = JSON.parse(localStorage.getItem(key) || "[]"); return Array.isArray(value) ? value : []; }
  catch (_) { return []; }
}
function saveSessions() {
  try { localStorage.setItem(STORAGE, JSON.stringify(sessions.slice(0, MAX_SESSIONS))); }
  catch (error) { console.warn("Could not save local conversations", error); }
}
function formatTime(timestamp) {
  const date = new Date(timestamp || Date.now());
  return Number.isNaN(date.getTime()) ? new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}
function welcomeMarkup() {
  const name = String(profile.name || "").trim();
  return `<b>Welcome${name ? `, ${esc(name)}` : ""} to Study AI.</b><p>Ask in your own words. I’ll search the local study notes and show what they contain.</p><span class="message-note">This is a local search assistant, not a general-purpose AI model. Its answers are limited to the notes shown below.</span>`;
}
function addMessage(role, markup, options = {}) {
  const proposedTime = Number(options.timestamp);
  const timestamp = Number.isFinite(proposedTime) && Math.abs(proposedTime) <= 8.64e15 ? (proposedTime || Date.now()) : Date.now();
  const row = document.createElement("div");
  row.className = `message ${role === "user" ? "user" : "assistant"}`;
  const avatar = role === "user" ? "YOU" : "✳";
  row.innerHTML = `<div class="avatar" aria-hidden="true">${avatar}</div><div class="bubble">${safeMarkup(markup)}<time class="message-time" datetime="${new Date(timestamp).toISOString()}">${formatTime(timestamp)}</time></div>`;
  messages.append(row);
  messages.scrollTop = messages.scrollHeight;
  if (options.save !== false && activeId) {
    const session = sessions.find((item) => item.id === activeId);
    if (session) {
      session.messages.push({ role: role === "user" ? "user" : "assistant", html: safeMarkup(markup), timestamp });
      if (role === "user" && session.messages.filter((item) => item.role === "user").length === 1) {
        session.title = plainText(markup).trim().slice(0, 42) || "New chat";
      }
      session.updated = timestamp;
      saveSessions();
      renderHistory();
      $("chatTitle").textContent = session.title || "Study conversation";
    }
  }
  if (options.save === false && role === "assistant") attachAnswerActions(row);
  return row;
}
function tokens(text) {
  return String(text || "").toLocaleLowerCase().normalize("NFKC").split(/[^\p{L}\p{N}+#.]+/u).filter((word) => word.length > 1 && !STOP_WORDS.has(word));
}
function flowMarkup(flow) {
  const steps = String(flow || "").split(/\s*(?:→|->|➜)\s*/).filter(Boolean);
  return steps.map((step, index) => `${index ? '<span class="flow-arrow" aria-hidden="true">→</span>' : ""}<span class="flow-step">${esc(step)}</span>`).join("");
}
function scoreTopic(topic, subject, terms) {
  const values = [topic.title, topic.topic, subject, ...(topic.keywords || []), topic.summary, topic.points, topic.example, topic.flow].map((x) => String(x || "").toLocaleLowerCase());
  let score = 0;
  for (const term of terms) {
    if (values[0].includes(term) || String(topic.topic || "").toLocaleLowerCase().includes(term)) score += 12;
    if ((topic.keywords || []).join(" ").toLocaleLowerCase().includes(term)) score += 8;
    if (values[2].includes(term)) score += 5;
    if (values.slice(3).some((value) => value.includes(term))) score += 2;
  }
  return score;
}
function intentOf(text) {
  const value = String(text || "").toLocaleLowerCase();
  if (/\b(hi|hello|hey|vanakkam)\b|வணக்கம்/u.test(value)) return "greeting";
  if (/\b(compare|difference|different|vs\.?|versus)\b|வேறுபாடு|ஒப்பிடு/u.test(value)) return "compare";
  if (/\b(program|code|coding|write|implement|syntax|function code)\b|நிரல்/u.test(value)) return "code";
  if (/\b(example|sample)\b|உதாரணம்/u.test(value)) return "example";
  if (/\b(flow ?chart|diagram|flow diagram)\b|வரைபடம்/u.test(value)) return "flow";
  if (/\b(steps|step by step|how to|procedure|process)\b|எப்படி|வழிமுறை/u.test(value)) return "steps";
  if (/\b(quiz|practice questions|test me|mcq|questions on)\b|வினா/u.test(value)) return "quiz";
  if (/\b(definition|define|meaning|what is|who is)\b|என்றால் என்ன|வரையறு/u.test(value)) return "definition";
  return "direct";
}
function section(label, content) { return `<div class="answer-block"><div class="block-label">${esc(label)}</div>${content}</div>`; }
function renderTopic(topic, subject, intent) {
  let html = `<section class="answer-section"><div class="block-label">${esc(subject.toUpperCase())}</div><b>${esc(topic.title)}</b>`;
  const summary = topic.definition || topic.summary || "No explanation is available in this record.";
  if (intent === "definition") html += `<p>${esc(summary)}</p>`;
  else if (intent === "code") {
    html += `<p>${esc(summary)}</p>`;
    const code = topic.codeExamples?.[0] || topic.code;
    html += code ? section("CODE EXAMPLE", `<div class="code-wrap"><button class="code-copy" type="button">Copy code</button><pre class="code-card"><code>${esc(code)}</code></pre></div>`) : section("CODE", "<p>No code sample is available for this record.</p>");
  } else if (intent === "example") {
    html += `<p>${esc(summary)}</p>`;
    const example = topic.examples?.[0] || topic.example;
    if (example) html += section("EXAMPLE", `<div class="example-card">${esc(example)}</div>`);
    const code = topic.codeExamples?.[0] || topic.code;
    if (code) html += section("RELATED CODE", `<div class="code-wrap"><button class="code-copy" type="button">Copy code</button><pre class="code-card"><code>${esc(code)}</code></pre></div>`);
  } else if (intent === "flow") {
    html += `<p>${esc(summary)}</p>`;
    const flow = topic.flowDiagram || topic.flow;
    if (flow) html += section("FLOW", `<div class="flow-card" role="list">${flowMarkup(flow)}</div>`);
  } else if (intent === "steps") {
    html += `<p>${esc(summary)}</p>`;
    const points = topic.keyPoints?.length ? topic.keyPoints : (topic.points ? [topic.points] : []);
    if (points.length) html += section("IMPORTANT STEPS / POINTS", `<ul class="answer-points">${points.map((point) => `<li>${esc(point)}</li>`).join("")}</ul>`);
    const flow = topic.flowDiagram || topic.flow;
    if (flow) html += section("PROCESS FLOW", `<div class="flow-card">${flowMarkup(flow)}</div>`);
  } else if (intent === "quiz") {
    html += section("PRACTICE QUESTION", `<div class="example-card">What is ${esc(topic.title)}? Explain it in your own words.</div><details class="practice-answer"><summary>Show answer from this record</summary><p>${esc(summary)}</p></details>`);
    const questions = topic.questions || [];
    const answers = topic.answers || [];
    questions.slice(0, 3).forEach((question, index) => {
      html += `<details class="practice-answer"><summary>${esc(question)}</summary><p>${esc(answers[index] || "No answer is available in this record.")}</p></details>`;
    });
  } else if (intent === "compare") {
    html += `<p>${esc(summary)}</p>`;
    const points = topic.keyPoints?.length ? topic.keyPoints : (topic.points ? [topic.points] : []);
    if (points.length) html += section("KEY FEATURES", `<ul class="answer-points">${points.map((point) => `<li>${esc(point)}</li>`).join("")}</ul>`);
  } else {
    html += `<p>${esc(summary)}</p>`;
    const points = topic.keyPoints?.length ? topic.keyPoints : (topic.points ? [topic.points] : []);
    if (points.length) html += section("KEY IDEAS", `<ul class="answer-points">${points.map((point) => `<li>${esc(point)}</li>`).join("")}</ul>`);
    const example = topic.examples?.[0] || topic.example;
    if (example) html += section("EXAMPLE", `<div class="example-card">${esc(example)}</div>`);
  }
  const sourceUrl = topic.source?.url;
  if (typeof sourceUrl === "string" && /^https:\/\//i.test(sourceUrl)) {
    html += `<span class="source-note">Source: <a href="${esc(sourceUrl)}" target="_blank" rel="noopener noreferrer">${esc(topic.source.title || sourceUrl)}</a> · License: ${esc(topic.license?.id || "not stated")}</span>`;
  }
  html += `<div class="topic-actions"><button type="button" class="bookmark-topic" data-record-id="${esc(topic.id || topic.title)}">Save bookmark</button></div></section>`;
  return html;
}
function makeAnswer(matches, text) {
  const intent = intentOf(text);
  if (intent === "greeting") return "<b>Hello. What subject are you studying?</b><p>Ask a question or browse the available subjects.</p>";
  if (!matches.length) return '<b class="answer-title">I could not find enough information in the local library.</b><p>Try a subject or topic name, or browse the available subjects. I will not invent an answer when the notes do not contain one.</p><span class="message-note">The actual bundled library contains 29 records across 9 subject areas; none currently has verified source and license metadata.</span>';
  const chosen = matches.slice(0, intent === "compare" ? 4 : 2);
  let html = `<b class="answer-title">${intent === "compare" ? "Relevant comparison notes" : intent === "code" ? "Code-focused answer" : intent === "definition" ? "Definition from local notes" : intent === "quiz" ? "Practice from available records" : "Here’s what I found"}</b>`;
  if (intent === "compare" && chosen.length < 2) html += "<p>I found one relevant concept. Add the second concept name to compare them accurately.</p>";
  chosen.forEach((item) => { html += renderTopic(item.topic, item.subject, intent); });
  if ((/\b(tamil|தமிழ்)\b/u.test(text) || $("languagePreference").value === "ta") && chosen.every((item) => (item.topic.language || "en") !== "ta")) {
    html += '<p class="message-note">No Tamil-language record matched. The local app has no translation model, so these English notes have not been translated.</p>';
  }
  if (matches.length > chosen.length) html += `<p class="message-note">${matches.length} local records matched. This is keyword retrieval, not generative AI.</p>`;
  html += '<div class="answer-actions"><button type="button" class="copy-answer">Copy answer</button></div><span class="message-note">Retrieved from local study records. No new facts were generated.</span>';
  return html;
}
function attachAnswerActions(row) {
  row.querySelectorAll(".copy-answer").forEach((button) => button.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(row.querySelector(".bubble").innerText); button.textContent = "Copied"; }
    catch (_) { button.textContent = "Copy unavailable"; }
  }));
  row.querySelectorAll(".code-copy").forEach((button) => button.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(button.parentElement.querySelector("code").innerText); button.textContent = "Copied"; }
    catch (_) { button.textContent = "Select code to copy"; }
  }));
  row.querySelectorAll(".bookmark-topic").forEach((button) => button.addEventListener("click", () => {
    const id = button.dataset.recordId;
    const items = parseArray(BOOKMARKS);
    const existing = items.findIndex((item) => item.id === id);
    if (existing >= 0) { items.splice(existing, 1); button.textContent = "Save bookmark"; }
    else {
      const title = button.closest(".answer-section")?.querySelector("b")?.textContent || id;
      const summary = button.closest(".answer-section")?.querySelector("p")?.textContent || "";
      items.unshift({ id, title, summary, savedAt: Date.now() });
      button.textContent = "Bookmarked";
    }
    try { localStorage.setItem(BOOKMARKS, JSON.stringify(items.slice(0, 500))); } catch (error) { console.warn("Could not save bookmark", error); }
  }));
}
function renderHistory() {
  const box = $("historyList");
  box.replaceChildren();
  const search = String($("historySearch").value || "").trim().toLocaleLowerCase();
  const filtered = sessions.filter((session) => {
    if (pinnedOnly && !session.pinned) return false;
    if (!search) return true;
    const body = [session.title, ...session.messages.map((message) => plainText(message.html))].join(" ").toLocaleLowerCase();
    return body.includes(search);
  }).sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || (b.updated || 0) - (a.updated || 0));
  if (!filtered.length) {
    const empty = document.createElement("div"); empty.className = "history-empty";
    empty.textContent = sessions.length ? "No chats match this filter." : "Your conversations will appear here.";
    box.append(empty); return;
  }
  filtered.forEach((session) => {
    const item = document.createElement("div");
    item.className = `history-item${session.id === activeId ? " active" : ""}`;
    item.innerHTML = `<button class="history-pin" type="button" title="${session.pinned ? "Unpin" : "Pin"} chat" aria-label="${session.pinned ? "Unpin" : "Pin"} chat">${session.pinned ? "◆" : "◇"}</button><button class="history-name" type="button">${esc(session.title || "New chat")}</button><button class="history-rename" type="button" title="Rename chat" aria-label="Rename chat">✎</button><button class="history-delete" type="button" title="Delete chat" aria-label="Delete chat">×</button>`;
    item.querySelector(".history-pin").addEventListener("click", (event) => { event.stopPropagation(); session.pinned = !session.pinned; saveSessions(); renderHistory(); });
    item.querySelector(".history-name").addEventListener("click", () => openSession(session.id));
    item.querySelector(".history-rename").addEventListener("click", (event) => {
      event.stopPropagation();
      const value = window.prompt("Rename this conversation", session.title || "New chat");
      if (value === null) return;
      const title = value.trim().slice(0, 80);
      if (!title) return;
      session.title = title; session.updated = Date.now(); saveSessions(); renderHistory();
      if (session.id === activeId) $("chatTitle").textContent = title;
    });
    item.querySelector(".history-delete").addEventListener("click", (event) => {
      event.stopPropagation(); sessions = sessions.filter((entry) => entry.id !== session.id);
      if (activeId === session.id) startNewChat(); else { saveSessions(); renderHistory(); }
    });
    item.addEventListener("click", (event) => { if (!event.target.closest("button")) openSession(session.id); });
    box.append(item);
  });
}
function cancelPending() {
  requestNumber += 1; busy = false;
  thinking.classList.add("hidden");
  $("stopGeneration").classList.add("hidden");
}
function openSession(id) {
  cancelPending();
  const session = sessions.find((item) => item.id === id);
  if (!session) return;
  activeId = id;
  messages.replaceChildren();
  session.messages.forEach((message) => addMessage(message.role, message.html, { save: false, timestamp: message.timestamp }));
  $("chatTitle").textContent = session.title || "Study conversation";
  $("suggestions").classList.toggle("hidden", session.messages.length > 1);
  renderHistory(); closeSidebar();
}
function startNewChat() {
  cancelPending();
  activeId = newId();
  sessions.unshift({ id: activeId, title: "New chat", updated: Date.now(), pinned: false, messages: [] });
  sessions = sessions.slice(0, MAX_SESSIONS);
  saveSessions(); messages.replaceChildren();
  addMessage("assistant", welcomeMarkup(), { save: false });
  $("chatTitle").textContent = "New conversation";
  $("suggestions").classList.remove("hidden");
  $("subjectDrawer").classList.add("hidden");
  renderHistory(); query.value = ""; closeSidebar();
}
function closeSidebar() { $("sidebar").classList.remove("open"); $("sidebarScrim").classList.add("hidden"); }
function openSidebar() { $("sidebar").classList.add("open"); $("sidebarScrim").classList.remove("hidden"); }
function matchTopics(text) {
  return StudySearch.search(allTopics, text, { limit: 40 });
}
async function submitQuestion(value) {
  const text = String(value || "").trim();
  if (!text || busy) return;
  if (!activeId) startNewChat();
  const targetSession = activeId;
  busy = true;
  const thisRequest = ++requestNumber;
  $("suggestions").classList.add("hidden");
  addMessage("user", esc(text)); query.value = "";
  thinking.classList.remove("hidden"); $("stopGeneration").classList.remove("hidden");
  await new Promise((resolve) => window.setTimeout(resolve, 250));
  if (thisRequest !== requestNumber || targetSession !== activeId) return;
  const ranked = matchTopics(text);
  thinking.classList.add("hidden"); $("stopGeneration").classList.add("hidden"); busy = false;
  const row = addMessage("assistant", makeAnswer(ranked, text)); attachAnswerActions(row);
  query.focus();
}
function renderSubjects() {
  const box = $("subjectChips"); box.replaceChildren();
  library.forEach((subject) => {
    const button = document.createElement("button");
    button.className = "subject-chip"; button.type = "button";
    button.textContent = `${subject.name} · ${subject.topics.length}`;
    button.addEventListener("click", () => {
      query.value = `Give me an overview of ${subject.name}`;
      $("subjectDrawer").classList.add("hidden"); submitQuestion(query.value);
    });
    box.append(button);
  });
}
function cleanImportedSession(input) {
  if (!input || typeof input !== "object" || !Array.isArray(input.messages)) return null;
  if (input.messages.length > MAX_MESSAGES_PER_SESSION) return null;
  const items = [];
  for (const message of input.messages) {
    if (!message || !["user", "assistant"].includes(message.role) || typeof message.html !== "string" || message.html.length > 100000) return null;
    items.push({ role: message.role, html: safeMarkup(message.html), timestamp: Number(message.timestamp) || Date.now() });
  }
  const proposedUpdated = Number(input.updated);
  const updated = Number.isFinite(proposedUpdated) && Math.abs(proposedUpdated) <= 8.64e15 ? (proposedUpdated || Date.now()) : Date.now();
  return { id: newId(), title: String(input.title || "Imported chat").slice(0, 80), updated, pinned: Boolean(input.pinned), messages: items };
}
async function importChats(file) {
  if (!file || file.size > MAX_IMPORT_BYTES) throw new Error("Choose a JSON file smaller than 5 MB.");
  const data = JSON.parse(await file.text());
  const incoming = Array.isArray(data) ? data : data?.conversations;
  if (!Array.isArray(incoming) || incoming.length > MAX_SESSIONS) throw new Error("The file must contain up to 60 conversations.");
  const imported = incoming.map(cleanImportedSession);
  if (!imported.length || imported.some((item) => !item)) throw new Error("The file contains an invalid conversation or message.");
  sessions = [...imported, ...sessions].slice(0, MAX_SESSIONS); saveSessions(); renderHistory();
}
function loadProfile() {
  try { profile = JSON.parse(localStorage.getItem(PROFILE) || "{}"); if (!profile || typeof profile !== "object" || Array.isArray(profile)) profile = {}; }
  catch (_) { profile = {}; }
  $("profileName").value = String(profile.name || "").slice(0, 40);
  $("themePreference").value = ["light", "dark", "system"].includes(profile.theme) ? profile.theme : "light";
  $("languagePreference").value = ["en", "ta"].includes(profile.language) ? profile.language : "en";
  $("fontSizePreference").value = String([90, 95, 100, 105, 110, 115, 120].includes(Number(profile.fontSize)) ? Number(profile.fontSize) : 100);
  $("reducedMotionPreference").checked = Boolean(profile.reducedMotion);
  applyPreferences();
}
function applyPreferences() {
  const theme = $("themePreference").value;
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.setProperty("--font-scale", `${$("fontSizePreference").value}%`);
  const reduced = $("reducedMotionPreference").checked;
  document.documentElement.classList.toggle("reduce-motion", reduced);
  $("fontSizeValue").textContent = `${$("fontSizePreference").value}%`;
}
function updateStorageInfo() {
  let bytes = 0;
  try { bytes = new Blob([localStorage.getItem(STORAGE) || "", localStorage.getItem(PROFILE) || "", localStorage.getItem(BOOKMARKS) || ""]).size; } catch (_) { bytes = 0; }
  $("storageInformation").replaceChildren();
  const heading = document.createElement("b"); heading.textContent = "Local storage";
  const detail = document.createElement("p"); detail.textContent = `Approx. ${Math.max(1, Math.round(bytes / 1024))} KB of this app’s local data, stored in this browser only.`;
  $("storageInformation").append(heading, detail);
}
function updateDatasetInfo() {
  const verified = allTopics.filter((item) => /^https:\/\//i.test(item.topic.source?.url || "") && item.topic.source?.title && item.topic.source?.attribution && item.topic.source?.retrievedOn && /^https:\/\//i.test(item.topic.license?.url || "") && item.topic.license?.id && !["UNDECLARED", "UNKNOWN", "NOT RECORDED", "UNSPECIFIED"].includes(String(item.topic.license.id).toUpperCase())).length;
  $("datasetInformation").innerHTML = `<b>Dataset information</b><p>${allTopics.length} topic records across ${library.length} subject areas. ${verified} records currently have source and license metadata verified; the legacy notes have unresolved provenance.</p><p>No external AI service or general-purpose model is connected.</p>`;
  $("libraryState").textContent = `${library.length} subject areas`;
  $("dataStatus").textContent = `${allTopics.length} local notes · ${library.length} subject areas · provenance unverified`;
}
function exportChats() {
  const blob = new Blob([JSON.stringify({ schemaVersion: 1, exportedAt: new Date().toISOString(), conversations: sessions }, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob); const anchor = document.createElement("a");
  anchor.href = url; anchor.download = "studyai-chat-history.json"; anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function init() {
  try {
    const response = await fetch("data/subjects/index.json");
    if (!response.ok) throw new Error("Could not load subject index");
    const manifest = await response.json();
    if (!Array.isArray(manifest)) throw new Error("Invalid subject index");
    library = await Promise.all(manifest.map(async (item) => {
      const result = await fetch(item.file);
      if (!result.ok) throw new Error(`Could not load ${item.name}`);
      return result.json();
    }));
    allTopics = library.flatMap((subject) => Array.isArray(subject.topics) ? subject.topics.map((topic) => ({ topic, subject: subject.name })) : []);
    renderSubjects(); updateDatasetInfo();
  } catch (error) {
    $("libraryState").textContent = "Library unavailable";
    $("dataStatus").textContent = "Could not load local dataset";
    console.error(error);
  }
  sessions = parseArray(STORAGE).filter((session) => session && typeof session.id === "string" && Array.isArray(session.messages)).slice(0, MAX_SESSIONS).map((session) => ({
    id: session.id, title: String(session.title || "New chat").slice(0, 80), updated: Number(session.updated) || Date.now(), pinned: Boolean(session.pinned),
    messages: session.messages.slice(0, MAX_MESSAGES_PER_SESSION).filter((message) => message && ["user", "assistant"].includes(message.role) && typeof message.html === "string").map((message) => ({ role: message.role, html: safeMarkup(message.html), timestamp: Number(message.timestamp) || Date.now() }))
  }));
  loadProfile(); startNewChat(); renderHistory(); updateStorageInfo();
}

$("chatForm").addEventListener("submit", (event) => { event.preventDefault(); submitQuestion(query.value); });
$("suggestions").addEventListener("click", (event) => { const button = event.target.closest("[data-prompt]"); if (button) submitQuestion(button.dataset.prompt); });
$("newChat").addEventListener("click", startNewChat); $("newChatTop").addEventListener("click", startNewChat);
$("clearHistory").addEventListener("click", () => {
  if (!window.confirm("Delete all saved conversations on this device?")) return;
  sessions = []; localStorage.removeItem(STORAGE); startNewChat();
});
$("menuToggle").addEventListener("click", openSidebar); $("sidebarScrim").addEventListener("click", closeSidebar);
$("subjectToggle").addEventListener("click", () => $("subjectDrawer").classList.toggle("hidden"));
$("subjectToggleMobile").addEventListener("click", () => $("subjectDrawer").classList.toggle("hidden"));
$("closeSubjects").addEventListener("click", () => $("subjectDrawer").classList.add("hidden"));
$("historySearch").addEventListener("input", renderHistory);
$("pinnedFilter").addEventListener("click", (event) => {
  pinnedOnly = !pinnedOnly; event.currentTarget.setAttribute("aria-pressed", String(pinnedOnly));
  event.currentTarget.textContent = pinnedOnly ? "◆ Showing pinned chats" : "◇ Show pinned chats"; renderHistory();
});
$("stopGeneration").addEventListener("click", cancelPending);
$("showBookmarks").addEventListener("click", () => {
  const box = $("subjectChips"); box.replaceChildren();
  const heading = $("subjectDrawer").querySelector(".drawer-title"); heading.firstChild.textContent = "Bookmarked topics ";
  const saved = parseArray(BOOKMARKS);
  if (!saved.length) { const empty = document.createElement("span"); empty.className = "history-empty"; empty.textContent = "No bookmarks saved on this device."; box.append(empty); }
  saved.forEach((item) => { const button = document.createElement("button"); button.className = "subject-chip"; button.type = "button"; button.textContent = item.title || "Saved topic"; button.addEventListener("click", () => { query.value = item.title || ""; submitQuestion(query.value); }); box.append(button); });
  $("subjectDrawer").classList.remove("hidden"); closeSidebar();
});
$("practiceQuestions").addEventListener("click", () => { query.value = "Give me practice questions about Python programming"; submitQuestion(query.value); closeSidebar(); });
$("settingsOpen").addEventListener("click", () => { $("settingsBackdrop").classList.remove("hidden"); loadProfile(); updateDatasetInfo(); updateStorageInfo(); });
$("settingsClose").addEventListener("click", () => $("settingsBackdrop").classList.add("hidden"));
$("settingsBackdrop").addEventListener("click", (event) => { if (event.target === $("settingsBackdrop")) $("settingsBackdrop").classList.add("hidden"); });
$("themePreference").addEventListener("change", applyPreferences);
$("fontSizePreference").addEventListener("input", applyPreferences);
$("reducedMotionPreference").addEventListener("change", applyPreferences);
$("settingsSave").addEventListener("click", () => {
  profile = { name: $("profileName").value.trim().slice(0, 40), theme: $("themePreference").value, language: $("languagePreference").value, fontSize: Number($("fontSizePreference").value), reducedMotion: $("reducedMotionPreference").checked };
  try { localStorage.setItem(PROFILE, JSON.stringify(profile)); } catch (error) { console.warn("Could not save preferences", error); }
  $("settingsBackdrop").classList.add("hidden");
});
$("exportChats").addEventListener("click", exportChats);
$("importChats").addEventListener("change", async (event) => {
  try { await importChats(event.target.files?.[0]); window.alert("Conversations imported on this device."); }
  catch (error) { window.alert(error.message || "Could not import this file."); }
  event.target.value = "";
});
$("clearChatsSettings").addEventListener("click", () => {
  if (!window.confirm("Delete all saved conversations on this device? This cannot be undone.")) return;
  sessions = []; localStorage.removeItem(STORAGE); startNewChat(); renderHistory(); updateStorageInfo();
});
$("clearLocalData").addEventListener("click", () => {
  if (!window.confirm("Clear all chats, bookmarks and profile preferences stored by Study AI in this browser? This cannot be undone.")) return;
  localStorage.removeItem(STORAGE); localStorage.removeItem(BOOKMARKS); localStorage.removeItem(PROFILE);
  sessions = []; profile = {}; loadProfile(); startNewChat(); updateStorageInfo();
});

init();

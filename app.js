const state = {
  readings: [],
  readingByDate: new Map(),
  active: null,
};

const appBaseUrl = new URL("./", document.currentScript.src);

const speechState = {
  utterance: null,
  speaking: false,
  paused: false,
  chunks: [],
  chunkIndex: 0,
  voice: null,
  nextTimer: null,
  startTimer: null,
};

const els = {
  title: document.querySelector("#pageTitle"),
  dayLabel: document.querySelector("#dayLabel"),
  summary: document.querySelector("#summaryText"),
  startButton: document.querySelector("#startButton"),
  reflectionIntro: document.querySelector(".reflection-intro"),
  readingMain: document.querySelector(".reading-main"),
  completionPanel: document.querySelector(".completion-panel"),
  oldBlock: document.querySelector("#oldTestamentBlock"),
  wisdomBlock: document.querySelector("#wisdomBlock"),
  newBlock: document.querySelector("#newTestamentBlock"),
  oldReference: document.querySelector("#oldReference"),
  wisdomReference: document.querySelector("#wisdomReference"),
  newReference: document.querySelector("#newReference"),
  oldText: document.querySelector("#oldText"),
  wisdomText: document.querySelector("#wisdomText"),
  newText: document.querySelector("#newText"),
  reflection: document.querySelector("#reflectionText"),
  doneButton: document.querySelector("#doneButton"),
  doneNote: document.querySelector("#doneNote"),
  previousLink: document.querySelector("#previousLink"),
  nextLink: document.querySelector("#nextLink"),
  homeLink: document.querySelector("#homeLink"),
  todayButton: document.querySelector("#todayButton"),
  themeButton: document.querySelector("#themeButton"),
  shareButton: document.querySelector("#shareButton"),
  listenButton: document.querySelector("#listenButton"),
  audioStatus: document.querySelector("#audioStatus"),
  readingDatePicker: document.querySelector("#readingDatePicker"),
  decreaseFontButton: document.querySelector("#decreaseFontButton"),
  increaseFontButton: document.querySelector("#increaseFontButton"),
  fontSizeLabel: document.querySelector("#fontSizeLabel"),
};

init();

async function init() {
  applySavedTheme();
  applySavedFontScale();
  bindActions();

  state.readings = await loadReadings();
  state.readingByDate = new Map(state.readings.map((reading) => [reading.date, reading]));

  const date = getDateFromPath() || todayIso();
  const reading = resolveAllowedReading(date);
  renderReading(reading);
}

async function loadReadings() {
  if (Array.isArray(window.LEITURAS_DATA)) {
    return window.LEITURAS_DATA;
  }

  const response = await fetch(new URL("data/leituras.json", appBaseUrl));
  return response.json();
}

function readingReferenceFor(reading) {
  return reading.reading || [reading.oldTestament, reading.wisdom, reading.newTestament].filter(Boolean).join(" + ");
}

function renderReading(reading) {
  stopSpeech();
  state.active = reading;
  const formattedDate = formatDate(reading.date);
  const readingReference = readingReferenceFor(reading);
  const hasReading = Boolean(readingReference);
  const references = readingReference ? [readingReference] : [];

  document.title = `Clube de Leitura da Biblia PIBA - ${formattedDate}`;
  els.dayLabel.textContent = `Leitura para hoje: ${formattedDate}`;
  els.dayLabel.href = urlForDate(todayIso());
  els.title.textContent = hasReading ? references.join(" e ") : "Plano de Leitura Cronológica da Bíblia";
  els.summary.textContent = reading.notice || (reading.chronology
    ? `Contexto histórico aproximado: ${reading.chronology}`
    : `Leia o texto bíblico na própria página, acompanhe a reflexão e marque a leitura como concluída ao terminar.`);
  els.startButton.hidden = !hasReading;
  els.shareButton.hidden = !hasReading;
  els.listenButton.hidden = !hasReading;
  els.reflectionIntro.hidden = !hasReading;
  els.readingMain.hidden = !hasReading;
  els.completionPanel.hidden = !hasReading;

  renderSection(els.oldBlock, els.oldReference, els.oldText, readingReference, reading.oldText);
  renderSection(els.wisdomBlock, els.wisdomReference, els.wisdomText, reading.wisdom, reading.wisdomText);
  renderSection(els.newBlock, els.newReference, els.newText, reading.newTestament, reading.newText);

  els.reflection.textContent = reading.message || "Senhor, guia nossa mente e nosso coracao pela tua Palavra hoje.";

  const currentIndex = state.readings.findIndex((item) => item.date === reading.date);
  setNavLink(els.previousLink, hasReading ? state.readings[currentIndex - 1] : null);
  setNavLink(els.nextLink, hasReading ? state.readings[currentIndex + 1] : null);
  els.homeLink.href = urlForDate(todayIso());
  updateDatePicker(reading);

  updateDoneState();
}

function renderSection(block, referenceEl, textEl, reference, scriptureText) {
  block.hidden = !reference;
  if (!reference) return;

  referenceEl.textContent = humanizeReference(reference);
  renderScriptureText(textEl, scriptureText, reference);
}

function renderScriptureText(container, value, reference) {
  container.replaceChildren();
  const textValue = value || scriptureFromBible(reference);

  if (!textValue) {
    const note = document.createElement("p");
    note.className = "scripture-empty";
    note.textContent = "Texto ainda nao encontrado na base local da Biblia.";
    container.append(note);
    return;
  }

  const blocks = Array.isArray(textValue) ? textValue : String(textValue).split(/\n{2,}/);
  for (const block of blocks) {
    if (block && typeof block === "object" && block.title && Array.isArray(block.verses)) {
      container.append(createChapterText(block));
    } else {
      const paragraph = document.createElement("p");
      paragraph.textContent = String(block).trim();
      container.append(paragraph);
    }
  }
}

function scriptureFromBible(reference) {
  if (!window.BIBLIA_NVI) return "";
  return chaptersFromReference(reference).map((segment) => {
    const key = `${segment.book} ${segment.chapter}`;
    const verses = window.BIBLIA_NVI[key] || [];
    return {
      title: titleForSegment(key, segment),
      verses: filterVerses(verses, segment),
    };
  }).filter((segment) => segment.verses.length > 0);
}

function titleForSegment(key, segment) {
  if (!segment.startVerse && !segment.endVerse) return key;
  if (segment.startVerse && segment.endVerse) return `${key}:${segment.startVerse}-${segment.endVerse}`;
  if (segment.startVerse) return `${key}:${segment.startVerse}-`;
  return `${key}:1-${segment.endVerse}`;
}

function filterVerses(verses, segment) {
  const startVerse = segment.startVerse || 1;
  const endVerse = segment.endVerse || Infinity;
  return verses.filter((verse) => verse.v >= startVerse && verse.v <= endVerse);
}

function createChapterText(chapter) {
  const wrapper = document.createElement("article");
  wrapper.className = "scripture-chapter";

  const heading = document.createElement("h3");
  heading.textContent = chapter.title;
  wrapper.append(heading);

  for (const verse of chapter.verses) {
    const paragraph = document.createElement("p");
    const number = document.createElement("sup");
    number.textContent = verse.v;
    paragraph.append(number, " ", verse.t);
    wrapper.append(paragraph);
  }

  return wrapper;
}

function chaptersFromReference(reference) {
  const parts = normalizeText(reference)
    .replace(/\s+/g, " ")
    .split(/\s*(?:\+|\u00b7)\s*/)
    .map((part) => part.trim())
    .filter(Boolean);
  const chapters = [];
  let lastBook = "";

  for (const part of parts) {
    const parsed = parseReferencePart(part, lastBook);
    if (!parsed) continue;
    lastBook = parsed.book;
    for (let chapter = parsed.start; chapter <= parsed.end; chapter += 1) {
      chapters.push({
        book: parsed.book,
        chapter,
        startVerse: chapter === parsed.start ? parsed.startVerse : null,
        endVerse: chapter === parsed.end ? parsed.endVerse : null,
      });
    }
  }

  return chapters;
}

function parseReferencePart(part, fallbackBook) {
  const match = part.match(/^(.+?)\s+(\d+)(?::(\d+))?(?:\s*[–-]\s*(?:(\d+):)?(\d+))?$/);
  if (match) {
    const book = canonicalBookName(match[1].trim());
    const startChapter = Number(match[2]);
    const startVerse = match[3] ? Number(match[3]) : null;
    const endChapter = match[4] ? Number(match[4]) : (startVerse && match[5] ? startChapter : Number(match[5] || match[2]));
    const endVerse = startVerse && match[5] ? Number(match[5]) : null;
    return {
      book,
      start: startChapter,
      end: endChapter,
      startVerse,
      endVerse,
    };
  }

  const continuation = part.match(/^(\d+)(?::(\d+))?(?:\s*[–-]\s*(?:(\d+):)?(\d+))?$/);
  if (continuation && fallbackBook) {
    const startChapter = Number(continuation[1]);
    const startVerse = continuation[2] ? Number(continuation[2]) : null;
    const endChapter = continuation[3] ? Number(continuation[3]) : (startVerse && continuation[4] ? startChapter : Number(continuation[4] || continuation[1]));
    const endVerse = startVerse && continuation[4] ? Number(continuation[4]) : null;
    return {
      book: fallbackBook,
      start: startChapter,
      end: endChapter,
      startVerse,
      endVerse,
    };
  }

  return null;
}

function canonicalBookName(book) {
  const aliases = {
    "1 Joao": "1 Joao",
    "2 Joao": "2 Joao",
    "3 Joao": "3 Joao",
    Salmo: "Salmos",
    Proverbio: "Proverbios",
  };
  return aliases[book] || book;
}

function humanizeReference(value) {
  return value.replace(/[–-]/g, " a ");
}

function normalizeText(value) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\u00ba/g, "")
    .replace(/\u00aa/g, "");
}

function bindActions() {
  els.doneButton.addEventListener("click", toggleDone);
  els.todayButton.addEventListener("click", () => navigateToDate(todayIso()));
  els.shareButton.addEventListener("click", shareReading);
  if (els.listenButton) {
    els.listenButton.addEventListener("click", toggleSpeech);
    primeSpeechVoices();
    updateSpeechButton();
  }
  els.readingDatePicker.addEventListener("change", openSelectedDate);
  els.readingDatePicker.addEventListener("input", openSelectedDate);
  els.themeButton.addEventListener("click", toggleTheme);
  els.decreaseFontButton.addEventListener("click", () => changeFontScale(-1));
  els.increaseFontButton.addEventListener("click", () => changeFontScale(1));
  window.addEventListener("popstate", () => {
    const date = getDateFromPath() || todayIso();
    renderReading(resolveAllowedReading(date));
  });
}

function updateDatePicker(reading) {
  els.readingDatePicker.min = planStartDate();
  els.readingDatePicker.max = planEndDate();
  els.readingDatePicker.value = reading.date;
}

function openSelectedDate() {
  const selectedDate = normalizeDateInput(els.readingDatePicker.value);
  if (!selectedDate) return;
  navigateToDate(selectedDate);
}

function normalizeDateInput(value) {
  if (!value) return "";
  const cleanValue = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleanValue)) return cleanValue;

  const brazilianDate = cleanValue.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (brazilianDate) {
    return `${brazilianDate[3]}-${brazilianDate[2]}-${brazilianDate[1]}`;
  }

  return cleanValue;
}

function planStartDate() {
  return state.readings[0]?.date || todayIso();
}

function planEndDate() {
  return state.readings[state.readings.length - 1]?.date || todayIso();
}


function toggleSpeech() {
  if (!supportsSpeechSynthesis()) {
    showSpeechStatus("Este navegador não oferece áudio. Se abriu pelo WhatsApp, use o menu ⋮ > Abrir no navegador e escolha o Chrome.");
    return;
  }

  if (speechState.speaking && !speechState.paused) {
    // Android treats native pause() as cancel(); keep our place and replay
    // only the short current chunk when the user continues.
    speechState.paused = true;
    clearSpeechTimers();
    speechState.utterance = null;
    window.speechSynthesis.cancel();
    showSpeechStatus("Leitura pausada. Ao continuar, o início do trecho atual será repetido.");
    updateSpeechButton();
    return;
  }

  if (speechState.speaking && speechState.paused) {
    speechState.paused = false;
    showSpeechStatus("");
    updateSpeechButton();
    speakNextChunk();
    return;
  }

  speakCurrentReading();
}

function speakCurrentReading() {
  stopSpeech();
  const text = speechTextForReading(state.active);
  const chunks = splitSpeechText(text);
  if (!chunks.length) return;

  speechState.chunks = chunks;
  speechState.chunkIndex = 0;
  speechState.voice = preferredPortugueseVoice();
  speechState.speaking = true;
  speechState.paused = false;
  showSpeechStatus("");
  updateSpeechButton();
  speakNextChunk();
}

function speakNextChunk(useDefaultVoice = false) {
  if (!speechState.speaking || speechState.paused) return;
  if (speechState.chunkIndex >= speechState.chunks.length) {
    resetSpeechState();
    return;
  }

  const utterance = new SpeechSynthesisUtterance(speechState.chunks[speechState.chunkIndex]);
  utterance.lang = "pt-BR";
  utterance.rate = 0.92;
  utterance.pitch = 1;
  if (speechState.voice && !useDefaultVoice) {
    utterance.voice = speechState.voice;
  }

  const isCurrent = () => speechState.utterance === utterance && speechState.speaking && !speechState.paused;
  utterance.onstart = () => {
    if (!isCurrent()) return;
    window.clearTimeout(speechState.startTimer);
    speechState.startTimer = null;
  };

  utterance.onend = () => {
    if (!isCurrent()) return;
    clearSpeechTimers();
    speechState.utterance = null;
    speechState.chunkIndex += 1;
    speechState.nextTimer = window.setTimeout(() => speakNextChunk(useDefaultVoice), 60);
  };

  utterance.onerror = (event) => {
    if (!isCurrent()) return;
    clearSpeechTimers();
    speechState.utterance = null;
    // Some Android engines reject an explicitly selected voice even though
    // their default Portuguese voice works. Retry the same text only once.
    if (!useDefaultVoice && utterance.voice && ["voice-unavailable", "language-unavailable", "synthesis-failed"].includes(event.error)) {
      speechState.nextTimer = window.setTimeout(() => speakNextChunk(true), 60);
      return;
    }
    failSpeech(event.error);
  };

  speechState.utterance = utterance;
  speechState.startTimer = window.setTimeout(() => {
    if (isCurrent()) failSpeech("start-timeout");
  }, 10000);
  try {
    // Keep the first speak() synchronous with the tap: mobile browsers
    // require user activation, even when getVoices() is still empty.
    if (window.speechSynthesis.paused) window.speechSynthesis.resume();
    window.speechSynthesis.speak(utterance);
  } catch {
    failSpeech("synthesis-unavailable");
  }
}

function stopSpeech() {
  // Invalidate callbacks before cancel(), which can dispatch late events.
  resetSpeechState();
  if (supportsSpeechSynthesis()) {
    window.speechSynthesis.cancel();
    showSpeechStatus("");
  }
}

function clearSpeechTimers() {
  window.clearTimeout(speechState.nextTimer);
  window.clearTimeout(speechState.startTimer);
  speechState.nextTimer = null;
  speechState.startTimer = null;
}

function resetSpeechState() {
  clearSpeechTimers();
  speechState.utterance = null;
  speechState.speaking = false;
  speechState.paused = false;
  speechState.chunks = [];
  speechState.chunkIndex = 0;
  updateSpeechButton();
}

function showSpeechStatus(message) {
  if (els.audioStatus) els.audioStatus.textContent = message;
}

function failSpeech(error) {
  stopSpeech();
  const message = error === "not-allowed"
    ? "Toque novamente em Ouvir leitura para liberar o áudio. Se abriu pelo WhatsApp, use o menu ⋮ > Abrir no navegador e escolha o Chrome."
    : "Não foi possível reproduzir o áudio. No Android, abra esta página no Chrome e confira se há uma voz em português ativada em Configurações > Texto para voz. Depois, toque em Ouvir leitura.";
  showSpeechStatus(message);
}

function updateSpeechButton() {
  if (!els.listenButton) return;
  const supported = supportsSpeechSynthesis();
  els.listenButton.disabled = !supported;
  els.listenButton.classList.toggle("is-speaking", speechState.speaking && !speechState.paused);
  els.listenButton.setAttribute("aria-pressed", speechState.speaking && !speechState.paused ? "true" : "false");
  if (!supported) {
    els.listenButton.textContent = "Áudio indisponível";
    showSpeechStatus("Este navegador não oferece áudio. Se abriu pelo WhatsApp, use o menu ⋮ > Abrir no navegador e escolha o Chrome.");
  } else if (speechState.speaking && speechState.paused) {
    els.listenButton.textContent = "▶ Continuar leitura";
  } else if (speechState.speaking) {
    els.listenButton.textContent = "⏸ Pausar leitura";
  } else {
    els.listenButton.textContent = "▶ Ouvir leitura";
  }
}

function supportsSpeechSynthesis() {
  return Boolean(window.speechSynthesis) &&
    typeof window.speechSynthesis.speak === "function" &&
    typeof window.speechSynthesis.cancel === "function" &&
    typeof window.speechSynthesis.getVoices === "function" &&
    typeof SpeechSynthesisUtterance !== "undefined";
}

function primeSpeechVoices() {
  if (!supportsSpeechSynthesis()) return;
  speechState.voice = preferredPortugueseVoice();

  const updateVoice = () => {
    speechState.voice = preferredPortugueseVoice();
  };

  if (typeof window.speechSynthesis.addEventListener === "function") {
    window.speechSynthesis.addEventListener("voiceschanged", updateVoice);
  } else {
    window.speechSynthesis.onvoiceschanged = updateVoice;
  }
}

function preferredPortugueseVoice() {
  if (!supportsSpeechSynthesis()) return null;
  const voices = window.speechSynthesis.getVoices();
  const portugueseVoices = voices.filter((voice) => /^pt([-_]|$)/i.test(voice.lang || ""));
  return (
    portugueseVoices.find((voice) => /^pt[-_]BR$/i.test(voice.lang || "") && voice.localService) ||
    portugueseVoices.find((voice) => /br/i.test(voice.lang || "")) ||
    portugueseVoices[0] ||
    null
  );
}

function splitSpeechText(text) {
  const maxChunkLength = 180;
  const chunks = [];
  const sentences = String(text || "")
    .replace(/\s+/g, " ")
    .match(/[^.!?;:]+[.!?;:]?|\S+/g) || [];
  let current = "";

  for (const sentence of sentences.map((item) => item.trim()).filter(Boolean)) {
    if (sentence.length > maxChunkLength) {
      if (current) {
        chunks.push(current);
        current = "";
      }
      chunks.push(...splitLongSpeechChunk(sentence, maxChunkLength));
      continue;
    }

    const next = `${current} ${sentence}`.trim();
    if (next.length <= maxChunkLength) {
      current = next;
    } else {
      if (current) chunks.push(current);
      current = sentence;
    }
  }

  if (current) chunks.push(current);
  return chunks;
}

function splitLongSpeechChunk(text, maxChunkLength) {
  const pieces = [];
  let current = "";

  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (word.length > maxChunkLength) {
      if (current) {
        pieces.push(current);
        current = "";
      }
      for (let index = 0; index < word.length; index += maxChunkLength) {
        pieces.push(word.slice(index, index + maxChunkLength));
      }
      continue;
    }

    const next = `${current} ${word}`.trim();
    if (next.length <= maxChunkLength) {
      current = next;
    } else {
      if (current) pieces.push(current);
      current = word;
    }
  }

  if (current) pieces.push(current);
  return pieces;
}
function speechTextForReading(reading) {
  if (!reading) return "";
  const parts = [];
  parts.push(`Leitura para hoje: ${formatDate(reading.date)}.`);
  if (reading.message) {
    parts.push(`Reflexao antes da leitura. ${reading.message}`);
  }
  if (reading.reading) {
    if (reading.chronology) parts.push(`Contexto histórico aproximado: ${reading.chronology}`);
    addSpeechSection(parts, "Leitura bíblica", readingReferenceFor(reading), els.oldText);
  } else {
    addSpeechSection(parts, "Antigo Testamento", reading.oldTestament, els.oldText);
    addSpeechSection(parts, "Salmos e Proverbios", reading.wisdom, els.wisdomText);
    addSpeechSection(parts, "Novo Testamento", reading.newTestament, els.newText);
  }
  return parts.join("\n\n");
}

function addSpeechSection(parts, label, reference, container) {
  if (!reference || !container) return;
  const text = container.innerText.trim();
  if (!text) return;
  parts.push(`${label}: ${humanizeReference(reference)}.`);
  parts.push(text);
}

function toggleDone() {
  const completed = getCompleted();
  let markedAsDone = false;
  if (completed.has(state.active.date)) {
    completed.delete(state.active.date);
  } else {
    completed.add(state.active.date);
    markedAsDone = true;
  }
  localStorage.setItem("piba.completedReadings", JSON.stringify([...completed]));
  updateDoneState();
  if (markedAsDone) {
    openCompletionMessage();
  }
}

function updateDoneState() {
  const completed = getCompleted();
  const isDone = completed.has(state.active.date);
  els.doneButton.classList.toggle("is-done", isDone);
  els.doneButton.textContent = isDone ? "Leitura concluida" : "Conclui minha leitura";
  els.doneNote.textContent = isDone ? "Parabens! Sua leitura de hoje ficou registrada neste aparelho." : "";
}

function getCompleted() {
  try {
    return new Set(JSON.parse(localStorage.getItem("piba.completedReadings") || "[]"));
  } catch {
    return new Set();
  }
}

function setNavLink(link, reading) {
  link.hidden = !reading;
  if (!reading) return;
  link.href = urlForDate(reading.date);
  link.onclick = (event) => {
    event.preventDefault();
    navigateToDate(reading.date);
  };
}

function navigateToDate(date) {
  const reading = readingForSelectedDate(normalizeDateInput(date));
  if (!reading) return;
  renderReading(reading);
  pushUrlForDate(reading.date);
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function readingForSelectedDate(date) {
  return state.readingByDate.get(date) || resolveAllowedReading(date);
}

function resolveAllowedReading(date) {
  const scheduledReading = state.readingByDate.get(date);
  if (scheduledReading) return scheduledReading;

  return {
    date,
    notice: date < planStartDate()
      ? "Iniciaremos o Plano de Leitura Cronológica da Bíblia no dia 1 de Janeiro de 2027. AGUARDE!"
      : "Não há leitura programada para esta data.",
    reading: "",
    message: "",
  };
}

async function shareReading() {
  const text = whatsappText(state.active);
  if (navigator.share) {
    await navigator.share({ text });
    return;
  }
  const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
  window.open(url, "_blank", "noopener,noreferrer");
}

function openCompletionMessage() {
  const text = "Amém 🙏 Concluí minha leitura de hoje!";
  const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
  window.open(url, "_blank", "noopener,noreferrer");
}

function whatsappText(reading) {
  const formattedDate = formatDate(reading.date);
  const lines = [
    `📖 Leitura para hoje: ${formattedDate}`,
    "Bom dia! ☀️",
    "",
    reading.reading
      ? `📘 ${humanizeReference(readingReferenceFor(reading))}`
      : reading.oldTestament ? `📘 ${humanizeReference(reading.oldTestament)}` : "",
    reading.wisdom ? `📙 ${humanizeReference(reading.wisdom)}` : "",
    reading.newTestament ? `📗 ${humanizeReference(reading.newTestament)}` : "",
    reading.chronology ? `🗓️ Contexto histórico aproximado: ${reading.chronology}` : "",
    "",
    `🔗 Acesse a leitura de hoje:`,
    absoluteUrlForDate(reading.date),
    "",
    reading.message ? `🌱📖 ${reading.message}` : "",
    "",
    "Leu tudinho? Deixe o seu amem 🙌🙏",
  ];
  return lines.filter((line) => line !== "").join("\n");
}

function getDateFromPath() {
  const hashMatch = window.location.hash.match(/^#(\d{4}-\d{2}-\d{2})$/);
  if (hashMatch) return hashMatch[1];

  const match = window.location.pathname.match(/(\d{4})\/(\d{2})\/(\d{2})\/?$/);
  return match ? `${match[1]}-${match[2]}-${match[3]}` : null;
}

function urlForDate(date) {
  const [year, month, day] = date.split("-");
  return new URL(`${year}/${month}/${day}/`, appBaseUrl).pathname;
}

function pushUrlForDate(date) {
  updateUrlForDate(date, "pushState");
}

function replaceUrlForDate(date) {
  updateUrlForDate(date, "replaceState");
}

function updateUrlForDate(date, method) {
  try {
    if (window.location.protocol === "file:") {
      history[method]({}, "", `#${date}`);
      return;
    }
    history[method]({}, "", urlForDate(date));
  } catch {
    window.location.hash = date;
  }
}

function absoluteUrlForDate(date) {
  return new URL(urlForDate(date), window.location.origin).href;
}

function todayIso() {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(new Date());
}

function formatDate(date) {
  const [year, month, day] = date.split("-").map(Number);
  return new Intl.DateTimeFormat("pt-BR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "America/Sao_Paulo",
  }).format(new Date(Date.UTC(year, month - 1, day, 12)));
}

function applySavedTheme() {
  const theme = readPreference("piba.theme", "light");
  document.documentElement.dataset.theme = theme;
  els.themeButton.textContent = theme === "dark" ? "Sol" : "Lua";
}

function toggleTheme() {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  writePreference("piba.theme", next);
  els.themeButton.textContent = next === "dark" ? "Sol" : "Lua";
}

function applySavedFontScale() {
  const saved = Number(readPreference("piba.fontScale", "100"));
  setFontScale(Number.isFinite(saved) ? saved : 100);
}

function changeFontScale(step) {
  const current = Number(readPreference("piba.fontScale", "100"));
  setFontScale(current + (step * 10));
}

function setFontScale(value) {
  const scale = Math.min(150, Math.max(90, value));
  document.documentElement.style.setProperty("--reader-scale", scale / 100);
  document.documentElement.dataset.fontScale = String(scale);
  writePreference("piba.fontScale", String(scale));
  els.fontSizeLabel.textContent = `${scale}%`;
  els.decreaseFontButton.disabled = scale <= 90;
  els.increaseFontButton.disabled = scale >= 150;
}

function readPreference(key, fallback) {
  try {
    return localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}

function writePreference(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Keep controls working even when browser storage is unavailable.
  }
}


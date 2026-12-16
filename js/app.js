const STORAGE_KEY = "application_deck_data";
const LAST_EXPORT_KEY = "application_last_export_time";
const SYNC_CHANNEL_NAME = "cram_sync";
const DECKS_LOCK_NAME = "cram_decks_lock";
const MAX_TIMER_DELAY_MS = 2147483647;
const MS_PER_MINUTE = 60000;
const MS_PER_HOUR = 3600000;
const MS_PER_DAY = 24 * MS_PER_HOUR;
const BACKUP_REMINDER_MS = 7 * MS_PER_DAY;
const DEFAULT_MAX_INTERVAL_MS = 1536 * MS_PER_HOUR;
const INITIAL_INTERVAL_DIVISOR = 64;
const DECKS_PAGE_URL = "decks.html";
const DEMO_DECK_URL = "../deck_demo.json";
const TAB_SYNC_ID =
  typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);

export { MAX_TIMER_DELAY_MS };

const MATH_RENDER_OPTIONS = {
  delimiters: [
    { left: "$$", right: "$$", display: true },
    { left: "$", right: "$", display: false },
  ],
  throwOnError: false,
};

export function loadDecks() {
  const rawData = localStorage.getItem(STORAGE_KEY);
  if (!rawData) {
    return [];
  }
  try {
    const parsed = JSON.parse(rawData);
    return Array.isArray(parsed?.stored_deck_list) ? parsed.stored_deck_list : [];
  } catch {
    return [];
  }
}

function postSyncMessage(type) {
  if (typeof BroadcastChannel !== "function") {
    return;
  }
  try {
    const channel = new BroadcastChannel(SYNC_CHANNEL_NAME);
    channel.postMessage({ type, timestamp: Date.now(), senderId: TAB_SYNC_ID });
    channel.close();
  } catch {
    // Ignore environments where BroadcastChannel is restricted.
  }
}

export function saveDecks(decks) {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({ stored_deck_list: decks }),
  );
  postSyncMessage("decks-updated");
}

export async function withDecksLock(mutator) {
  async function runMutation() {
    const decks = loadDecks();
    const result = await mutator(decks);
    if (result !== false) {
      saveDecks(decks);
    }
    return result;
  }

  if (typeof navigator !== "undefined" && navigator.locks && typeof navigator.locks.request === "function") {
    return navigator.locks.request(DECKS_LOCK_NAME, runMutation);
  }
  return runMutation();
}

export function clampTimerDelay(delayMs) {
  if (!Number.isFinite(delayMs) || delayMs <= 0) {
    return 0;
  }
  return Math.min(delayMs, MAX_TIMER_DELAY_MS);
}

export function getEarliestTimestamp(timestamps, now) {
  let earliest = null;
  for (const ts of timestamps) {
    if (typeof ts === "number" && Number.isFinite(ts) && ts > now) {
      if (earliest === null || ts < earliest) {
        earliest = ts;
      }
    }
  }
  return earliest;
}

export function getNextDeckRefreshTime(decks, now, options = {}) {
  const candidates = [];
  let hasActiveDeadline = false;
  let hasSubMinuteDeadline = false;

  for (const deck of decks) {
    for (const card of deck.deck_card_list) {
      if (card.next_study_time && card.next_study_time > now) {
        candidates.push(card.next_study_time);
      }
    }
    if (deck.deck_deadline_time && deck.deck_deadline_time > now) {
      hasActiveDeadline = true;
      candidates.push(deck.deck_deadline_time);
      candidates.push(deck.deck_deadline_time - 48 * MS_PER_HOUR);
      if (deck.deck_deadline_time - now < MS_PER_MINUTE) {
        hasSubMinuteDeadline = true;
      }
    }
  }

  if (options.includeMinuteTick && (hasActiveDeadline || options.hasBackupReminder)) {
    if (hasSubMinuteDeadline) {
      candidates.push(now + 1000);
    } else {
      candidates.push(now + (MS_PER_MINUTE - (now % MS_PER_MINUTE)));
    }
  }

  return getEarliestTimestamp(candidates, now);
}

export function subscribeToRefresh({
  onRefresh,
  getNextTriggerTime,
  nowFn = Date.now,
  setTimeoutFn = setTimeout,
  clearTimeoutFn = clearTimeout,
}) {
  let timerId = null;
  let channel = null;

  function clearScheduled() {
    if (timerId !== null) {
      clearTimeoutFn(timerId);
      timerId = null;
    }
  }

  function scheduleNext() {
    clearScheduled();
    if (typeof document !== "undefined" && document.hidden) {
      return;
    }
    if (!getNextTriggerTime) {
      return;
    }
    const now = nowFn();
    const targetMs = getNextTriggerTime(now);
    if (typeof targetMs !== "number" || !Number.isFinite(targetMs) || targetMs <= now) {
      return;
    }
    const delayMs = clampTimerDelay(targetMs - now);
    timerId = setTimeoutFn(function () {
      timerId = null;
      trigger("timer");
    }, delayMs);
  }

  function trigger(reason) {
    onRefresh(reason);
    scheduleNext();
  }

  function onVisibilityChange() {
    if (document.visibilityState === "visible" || !document.hidden) {
      trigger("visibility");
    } else {
      clearScheduled();
    }
  }

  function onPageShow(event) {
    if (event.persisted) {
      trigger("pageshow");
    }
  }

  function onFocus() {
    trigger("focus");
  }

  function onResume() {
    trigger("resume");
  }

  function onStorage(event) {
    if (event.key === STORAGE_KEY || event.key === LAST_EXPORT_KEY || event.key === null) {
      trigger("storage");
    }
  }

  function onChannelMessage(event) {
    if (event.data?.senderId === TAB_SYNC_ID) {
      return;
    }
    if (event.data?.type === "decks-updated" || event.data?.type === "export-updated") {
      trigger("broadcast");
    }
  }

  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", onVisibilityChange);
    document.addEventListener("resume", onResume);
  }
  if (typeof window !== "undefined") {
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("focus", onFocus);
    window.addEventListener("storage", onStorage);
  }
  if (typeof BroadcastChannel === "function") {
    try {
      channel = new BroadcastChannel(SYNC_CHANNEL_NAME);
      channel.addEventListener("message", onChannelMessage);
    } catch {
      channel = null;
    }
  }

  scheduleNext();

  return function unsubscribe() {
    clearScheduled();
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      document.removeEventListener("resume", onResume);
    }
    if (typeof window !== "undefined") {
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("storage", onStorage);
    }
    if (channel) {
      channel.removeEventListener("message", onChannelMessage);
      channel.close();
      channel = null;
    }
  };
}

export function getMaxIntervalMs(deck, now) {
  if (deck.deck_deadline_time && now < deck.deck_deadline_time) {
    return deck.deck_deadline_time - now;
  }
  return DEFAULT_MAX_INTERVAL_MS;
}

export function computeNextIntervalMs(card, deck, now) {
  const maxIntervalMs = getMaxIntervalMs(deck, now);
  if (card.card_interval_duration) {
    return Math.min(card.card_interval_duration * 2, maxIntervalMs);
  }
  return maxIntervalMs / INITIAL_INTERVAL_DIVISOR;
}

function compareByNextStudyTime(cardA, cardB) {
  return cardA.next_study_time - cardB.next_study_time;
}

export function partitionDeckCards(cards, now) {
  const dueCards = [];
  const newCards = [];
  const futureCards = [];

  for (const card of cards) {
    if (!card.next_study_time) {
      newCards.push(card);
    } else if (now < card.next_study_time) {
      futureCards.push(card);
    } else {
      dueCards.push(card);
    }
  }

  dueCards.sort(compareByNextStudyTime);
  futureCards.sort(compareByNextStudyTime);

  return { dueCards, newCards, futureCards };
}

export function formatDuration(ms) {
  if (ms < MS_PER_MINUTE) {
    return Math.max(1, Math.round(ms / 1000)) + "s";
  }
  if (ms < MS_PER_HOUR) {
    return Math.round(ms / MS_PER_MINUTE) + "m";
  }
  if (ms < 48 * MS_PER_HOUR) {
    const hours = ms / MS_PER_HOUR;
    const rounded = hours < 10 ? Number(hours.toFixed(1)) : Math.round(hours);
    return rounded + "h";
  }
  const days = ms / MS_PER_DAY;
  const rounded = days < 10 ? Number(days.toFixed(1)) : Math.round(days);
  return rounded + "d";
}

function formatShortDateTime(timestampMs) {
  return new Date(timestampMs).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatDateTimeLocal(timestampMs) {
  const date = new Date(timestampMs);
  const pad = (value) => String(value).padStart(2, "0");
  return (
    date.getFullYear() +
    "-" +
    pad(date.getMonth() + 1) +
    "-" +
    pad(date.getDate()) +
    "T" +
    pad(date.getHours()) +
    ":" +
    pad(date.getMinutes())
  );
}

export function parseDateTimeLocal(value) {
  if (!value) {
    return null;
  }
  const timestampMs = new Date(value).getTime();
  return Number.isFinite(timestampMs) ? timestampMs : null;
}

function isNullableFiniteNumber(value, allowZero) {
  if (value === null || value === undefined) {
    return true;
  }
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return false;
  }
  return allowZero ? value >= 0 : value > 0;
}

export function parseAndValidateDeckFile(fileText) {
  let parsed;
  try {
    parsed = JSON.parse(fileText);
  } catch {
    return { ok: false, error: "This file is not valid JSON." };
  }

  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.stored_deck_list)) {
    return { ok: false, error: "Invalid deck format. The file needs a stored_deck_list array." };
  }

  if (parsed.stored_deck_list.length === 0) {
    return { ok: false, error: "This file contains 0 decks." };
  }

  const normalizedDecks = [];
  for (let i = 0; i < parsed.stored_deck_list.length; i += 1) {
    const deck = parsed.stored_deck_list[i];
    if (!deck || typeof deck !== "object") {
      return { ok: false, error: "Deck " + (i + 1) + " must be an object." };
    }
    if (typeof deck.deck_title_name !== "string" || deck.deck_title_name.trim().length === 0) {
      return { ok: false, error: "Deck " + (i + 1) + " is missing a valid deck_title_name." };
    }
    const title = deck.deck_title_name.trim();
    if (!isNullableFiniteNumber(deck.deck_deadline_time, true)) {
      return { ok: false, error: 'Deck "' + title + '" has an invalid deck_deadline_time.' };
    }
    if (!Array.isArray(deck.deck_card_list)) {
      return { ok: false, error: 'Deck "' + title + '" is missing deck_card_list.' };
    }

    const normalizedCards = [];
    for (let j = 0; j < deck.deck_card_list.length; j += 1) {
      const card = deck.deck_card_list[j];
      if (!card || typeof card !== "object") {
        return { ok: false, error: 'Card ' + (j + 1) + ' in "' + title + '" must be an object.' };
      }
      if (typeof card.card_question_text !== "string" || typeof card.card_answer_text !== "string") {
        return { ok: false, error: 'Card ' + (j + 1) + ' in "' + title + '" needs question and answer strings.' };
      }
      if (!isNullableFiniteNumber(card.card_interval_duration, true)) {
        return { ok: false, error: 'Card ' + (j + 1) + ' in "' + title + '" has an invalid card_interval_duration.' };
      }
      if (!isNullableFiniteNumber(card.next_study_time, true)) {
        return { ok: false, error: 'Card ' + (j + 1) + ' in "' + title + '" has an invalid next_study_time.' };
      }
      normalizedCards.push({
        card_question_text: card.card_question_text,
        card_answer_text: card.card_answer_text,
        card_interval_duration: card.card_interval_duration ?? null,
        next_study_time: card.next_study_time ?? null,
      });
    }

    normalizedDecks.push({
      deck_title_name: title,
      deck_deadline_time: deck.deck_deadline_time ?? null,
      deck_card_list: normalizedCards,
    });
  }

  return { ok: true, decks: normalizedDecks };
}

function makeUniqueDeckTitle(baseTitle, usedTitles) {
  let candidate = baseTitle;
  let suffix = 2;
  while (usedTitles.has(candidate)) {
    candidate = baseTitle + " (" + suffix + ")";
    suffix += 1;
  }
  usedTitles.add(candidate);
  return candidate;
}

export function mergeDeckLists(existingDecks, importedDecks) {
  const usedTitles = new Set(existingDecks.map((deck) => deck.deck_title_name));
  let renamedCount = 0;

  const addedDecks = importedDecks.map((deck) => {
    const uniqueTitle = makeUniqueDeckTitle(deck.deck_title_name, usedTitles);
    if (uniqueTitle !== deck.deck_title_name) {
      renamedCount += 1;
    }
    return {
      deck_title_name: uniqueTitle,
      deck_deadline_time: deck.deck_deadline_time ?? null,
      deck_card_list: deck.deck_card_list,
    };
  });

  return {
    decks: existingDecks.concat(addedDecks),
    addedCount: addedDecks.length,
    renamedCount,
  };
}

export function dedupeDeckTitles(decks) {
  const result = mergeDeckLists([], decks);
  return {
    decks: result.decks,
    importedCount: result.addedCount,
    renamedCount: result.renamedCount,
  };
}

function formatDeckStatus(deck, now) {
  const { dueCards, newCards, futureCards } = partitionDeckCards(deck.deck_card_list, now);
  const totalCount = deck.deck_card_list.length;
  const readyCount = dueCards.length + newCards.length;

  if (totalCount === 0) {
    return "No cards";
  }
  if (readyCount > 0) {
    return readyCount + " ready (" + totalCount + " total)";
  }
  return "Next · " + formatShortDateTime(futureCards[0].next_study_time);
}

function formatDeadlineLabel(deck, now) {
  if (!deck.deck_deadline_time) {
    return "No deadline (64d)";
  }
  if (now < deck.deck_deadline_time) {
    return "In " + formatDuration(deck.deck_deadline_time - now) + " (" + formatShortDateTime(deck.deck_deadline_time) + ")";
  }
  return "Past (" + formatShortDateTime(deck.deck_deadline_time) + ")";
}

function formatImportSummary(count, renamedCount, wasMerged) {
  const verb = wasMerged ? "Merged " : "Imported ";
  const unit = count === 1 ? " deck" : " decks";
  const renameNote = renamedCount > 0 ? " (" + renamedCount + " renamed to avoid duplicates)" : "";
  return verb + count + unit + renameNote + ".";
}

function buildDeckUrl(pageName, deckTitle) {
  return pageName + "?selected_deck_name=" + encodeURIComponent(deckTitle);
}

function renderCardText(element, text) {
  element.textContent = text;
  if (typeof renderMathInElement === "function") {
    renderMathInElement(element, MATH_RENDER_OPTIONS);
  }
}

function formatCardSchedule(card, now) {
  if (!card.next_study_time) {
    return "New card";
  }
  if (now >= card.next_study_time) {
    return "Ready for review";
  }
  const intervalPart = card.card_interval_duration
    ? " · Interval " + formatDuration(card.card_interval_duration)
    : "";
  return "Next review: " + formatShortDateTime(card.next_study_time) + intervalPart;
}

function formatCardCountLabel(cardCount) {
  return cardCount === 1 ? "1 card" : cardCount + " cards";
}

function loadLastExportTime() {
  const rawValue = localStorage.getItem(LAST_EXPORT_KEY);
  if (!rawValue) {
    return null;
  }
  const timestampMs = Number(rawValue);
  return Number.isFinite(timestampMs) && timestampMs > 0 ? timestampMs : null;
}

export function formatIdleBackupMessage(deckCount, now) {
  if (deckCount === 0) {
    return "Cram saves decks in browser storage.";
  }
  const lastExportTime = loadLastExportTime();
  if (!lastExportTime) {
    return "Cram saves decks in browser storage. Export a deck.json backup.";
  }
  const elapsedMs = Math.max(0, now - lastExportTime);
  if (elapsedMs >= BACKUP_REMINDER_MS) {
    return "Last exported " + formatDuration(elapsedMs) + " ago. Export a deck.json backup.";
  }
  return "Cram saves decks in browser storage. Last exported: " + formatShortDateTime(lastExportTime) + ".";
}

function wireDialogDismiss(dialog, onClose) {
  function onCancel(event) {
    event.preventDefault();
    onClose();
  }
  function onBackdropClick(event) {
    if (event.target === dialog) {
      onClose();
    }
  }
  dialog.addEventListener("cancel", onCancel);
  dialog.addEventListener("click", onBackdropClick);
  return function () {
    dialog.removeEventListener("cancel", onCancel);
    dialog.removeEventListener("click", onBackdropClick);
  };
}

function confirmAction({ title, message, acceptLabel }) {
  const dialog = document.getElementById("confirm-dialog");
  const titleEl = document.getElementById("confirm-dialog-title");
  const messageEl = document.getElementById("confirm-dialog-message");
  const acceptButton = document.getElementById("confirm-accept-button");
  const cancelButton = document.getElementById("confirm-cancel-button");

  if (!dialog || dialog.open) {
    return Promise.resolve(false);
  }

  titleEl.textContent = title;
  messageEl.textContent = message;
  acceptButton.textContent = acceptLabel;

  return new Promise(function (resolve) {
    let cleanupDismiss = function () {};
    function finish(accepted) {
      acceptButton.onclick = null;
      cancelButton.onclick = null;
      cleanupDismiss();
      if (dialog.open) {
        dialog.close();
      }
      resolve(accepted);
    }

    acceptButton.onclick = function () { finish(true); };
    cancelButton.onclick = function () { finish(false); };
    cleanupDismiss = wireDialogDismiss(dialog, function () { finish(false); });
    dialog.showModal();
    cancelButton.focus();
  });
}

function showDeckPage() {
  const statusBanner = document.getElementById("deck-status-banner");
  const statusText = document.getElementById("deck-status-text");
  const dismissStatusButton = document.getElementById("dismiss-status-button");
  const summaryText = document.getElementById("decks-summary-text");
  const emptyState = document.getElementById("empty-decks-state");
  const tableContainer = document.getElementById("deck-table-container");
  const tableBody = document.getElementById("deck-table-body");
  const rowTemplate = document.getElementById("deck-row-template");
  const fileInput = document.getElementById("deck-file-input");
  const createDeckForm = document.getElementById("create-deck-form");
  const newDeckNameInput = document.getElementById("new-deck-name");
  const newDeckDeadlineInput = document.getElementById("new-deck-deadline");
  const choiceDialog = document.getElementById("import-choice-dialog");
  const choiceMessage = document.getElementById("import-choice-message");

  let pendingImportDecks = null;

  function resetStatus() {
    statusBanner.dataset.state = "idle";
    statusText.textContent = formatIdleBackupMessage(loadDecks().length, Date.now());
    dismissStatusButton.hidden = true;
  }

  function showStatus(message, isError = false) {
    statusBanner.dataset.state = isError ? "error" : "info";
    statusText.textContent = message;
    dismissStatusButton.hidden = false;
  }

  function getUrgencyRank(entry, now) {
    const hasReady = entry.readyCount > 0;
    const deadline = entry.deck.deck_deadline_time;
    const isFutureDeadline = Boolean(deadline && now < deadline);
    return {
      tier: hasReady && isFutureDeadline ? 0 : (hasReady ? 1 : (isFutureDeadline ? 2 : 3)),
      deadline: isFutureDeadline ? deadline : Number.MAX_SAFE_INTEGER,
    };
  }

  function renderDeckTable() {
    const decks = loadDecks();
    const now = Date.now();

    if (decks.length === 0) {
      summaryText.textContent = "0 decks · 0 ready";
      emptyState.hidden = false;
      tableContainer.hidden = true;
      tableBody.replaceChildren();
      if (statusBanner.dataset.state === "idle") {
        statusText.textContent = formatIdleBackupMessage(0, now);
      }
      return;
    }

    let totalReady = 0;
    let nearestDeadline = null;
    emptyState.hidden = true;
    tableContainer.hidden = false;

    const entries = decks.map(function (deck, index) {
      const { dueCards, newCards } = partitionDeckCards(deck.deck_card_list, now);
      const readyCount = dueCards.length + newCards.length;
      totalReady += readyCount;
      if (deck.deck_deadline_time && now < deck.deck_deadline_time) {
        if (nearestDeadline === null || deck.deck_deadline_time < nearestDeadline) {
          nearestDeadline = deck.deck_deadline_time;
        }
      }
      return { deck, index, readyCount, totalCount: deck.deck_card_list.length };
    });

    entries.sort(function (entryA, entryB) {
      const rankA = getUrgencyRank(entryA, now);
      const rankB = getUrgencyRank(entryB, now);
      if (rankA.tier !== rankB.tier) {
        return rankA.tier - rankB.tier;
      }
      if (rankA.deadline !== rankB.deadline) {
        return rankA.deadline - rankB.deadline;
      }
      return entryA.index - entryB.index;
    });

    const rows = entries.map(function (entry) {
      const { deck, index, readyCount, totalCount } = entry;
      const studyUrl = buildDeckUrl("study.html", deck.deck_title_name);
      const editUrl = buildDeckUrl("deck.html", deck.deck_title_name);

      const row = rowTemplate.content.firstElementChild.cloneNode(true);
      const nameCell = row.querySelector("[data-cell-field=deck-name-cell]");
      const statusCell = row.querySelector("[data-cell-field=next-study-cell]");
      const deadlineCell = row.querySelector("[data-cell-field=time-limit-cell]");
      const studyLink = row.querySelector("[data-cell-field=study-link]");
      const editLink = row.querySelector("[data-cell-field=edit-link]");
      const deleteButton = row.querySelector("[data-cell-field=delete-button]");

      nameCell.textContent = deck.deck_title_name;
      nameCell.href = readyCount > 0 ? studyUrl : editUrl;
      statusCell.textContent = formatDeckStatus(deck, now);
      statusCell.dataset.state = readyCount > 0 ? "ready" : (totalCount > 0 ? "caught-up" : "empty");
      deadlineCell.textContent = formatDeadlineLabel(deck, now);
      deadlineCell.dataset.state = !deck.deck_deadline_time
        ? "none"
        : (now >= deck.deck_deadline_time
            ? "passed"
            : (deck.deck_deadline_time - now <= 48 * MS_PER_HOUR ? "urgent" : "scheduled"));

      studyLink.href = studyUrl;
      studyLink.hidden = readyCount === 0;
      editLink.href = editUrl;

      deleteButton.onclick = async function () {
        const cardLabel = formatCardCountLabel(deck.deck_card_list.length);
        const confirmed = await confirmAction({
          title: "Delete deck",
          message: 'Delete "' + deck.deck_title_name + '" (' + cardLabel + ")? This removes the deck from browser storage.",
          acceptLabel: "Delete deck",
        });
        if (!confirmed) {
          return;
        }
        const targetTitle = deck.deck_title_name;
        let deleted = false;
        await withDecksLock((currentDecks) => {
          const targetIndex = currentDecks.findIndex((item) => item.deck_title_name === targetTitle);
          if (targetIndex === -1) {
            return false;
          }
          currentDecks.splice(targetIndex, 1);
          deleted = true;
        });
        renderDeckTable();
        if (deleted) {
          showStatus('Deleted deck "' + targetTitle + '".');
        }
      };

      return row;
    });

    const nearestPart = nearestDeadline !== null
      ? " · Nearest: " + formatDuration(nearestDeadline - now)
      : "";
    summaryText.textContent =
      decks.length +
      (decks.length === 1 ? " deck" : " decks") +
      " · " +
      totalReady +
      " ready" +
      nearestPart;
    tableBody.replaceChildren(...rows);
    if (statusBanner.dataset.state === "idle") {
      statusText.textContent = formatIdleBackupMessage(decks.length, now);
    }
  }

  function triggerImportPicker(event) {
    event.preventDefault();
    fileInput.click();
  }

  function handleExportClick(event) {
    event.preventDefault();
    const decks = loadDecks();
    if (decks.length === 0) {
      showStatus("Export failed. Create or import a deck first.", true);
      return;
    }

    const json = JSON.stringify({ stored_deck_list: decks }, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const objectUrl = URL.createObjectURL(blob);
    const exportLink = document.getElementById("deck-export-link");

    exportLink.href = objectUrl;
    exportLink.download = "deck.json";
    exportLink.click();
    localStorage.setItem(LAST_EXPORT_KEY, String(Date.now()));
    postSyncMessage("export-updated");
    setTimeout(function () {
      URL.revokeObjectURL(objectUrl);
    }, 1000);
    showStatus("Exported " + decks.length + (decks.length === 1 ? " deck" : " decks") + " to deck.json.");
  }

  async function handleFileSelected(event) {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file) {
      return;
    }

    const fileText = await file.text();
    const validation = parseAndValidateDeckFile(fileText);
    if (!validation.ok) {
      showStatus(validation.error, true);
      return;
    }

    let importedDirectly = false;
    let directResult = null;
    await withDecksLock((existingDecks) => {
      if (existingDecks.length === 0) {
        directResult = dedupeDeckTitles(validation.decks);
        existingDecks.push(...directResult.decks);
        importedDirectly = true;
        return;
      }
      return false;
    });
    if (importedDirectly) {
      renderDeckTable();
      showStatus(formatImportSummary(directResult.importedCount, directResult.renamedCount, false));
      return;
    }

    const existingDecks = loadDecks();

    pendingImportDecks = validation.decks;
    choiceMessage.textContent =
      "This browser has " +
      existingDecks.length +
      " deck(s). This file has " +
      validation.decks.length +
      " deck(s). Select Merge decks or Replace all decks.";
    choiceDialog.showModal();
  }

  async function handleLoadDemoClick() {
    try {
      const response = await fetch(DEMO_DECK_URL);
      if (!response.ok) {
        showStatus("Could not load the demo deck.", true);
        return;
      }
      const validation = parseAndValidateDeckFile(await response.text());
      if (!validation.ok) {
        showStatus(validation.error, true);
        return;
      }
      await withDecksLock((currentDecks) => {
        const merged = mergeDeckLists(currentDecks, validation.decks);
        currentDecks.splice(0, currentDecks.length, ...merged.decks);
      });
      renderDeckTable();
      showStatus("Loaded demo deck.");
    } catch {
      showStatus("Could not load the demo deck.", true);
    }
  }

  dismissStatusButton.onclick = resetStatus;
  document.getElementById("deck-import-button").onclick = triggerImportPicker;
  document.getElementById("empty-import-button").onclick = triggerImportPicker;
  document.getElementById("deck-export-button").onclick = handleExportClick;
  document.getElementById("load-demo-button").onclick = handleLoadDemoClick;
  fileInput.onchange = handleFileSelected;

  document.getElementById("import-merge-button").onclick = async function () {
    if (!pendingImportDecks) {
      choiceDialog.close();
      return;
    }
    const toImport = pendingImportDecks;
    pendingImportDecks = null;
    choiceDialog.close();
    let result = null;
    await withDecksLock((currentDecks) => {
      result = mergeDeckLists(currentDecks, toImport);
      currentDecks.splice(0, currentDecks.length, ...result.decks);
    });
    renderDeckTable();
    showStatus(formatImportSummary(result.addedCount, result.renamedCount, true));
  };

  document.getElementById("import-replace-button").onclick = async function () {
    if (!pendingImportDecks) {
      choiceDialog.close();
      return;
    }
    const toImport = pendingImportDecks;
    pendingImportDecks = null;
    choiceDialog.close();
    let result = null;
    await withDecksLock((currentDecks) => {
      result = dedupeDeckTitles(toImport);
      currentDecks.splice(0, currentDecks.length, ...result.decks);
    });
    renderDeckTable();
    showStatus(formatImportSummary(result.importedCount, result.renamedCount, false));
  };

  function cancelImportChoice() {
    pendingImportDecks = null;
    if (choiceDialog.open) {
      choiceDialog.close();
    }
  }

  document.getElementById("import-cancel-button").onclick = cancelImportChoice;
  wireDialogDismiss(choiceDialog, cancelImportChoice);

  createDeckForm.onsubmit = async function (event) {
    event.preventDefault();
    const title = newDeckNameInput.value.trim();
    if (!title) {
      showStatus("Enter a deck name.", true);
      return;
    }

    let created = false;
    await withDecksLock((decks) => {
      const alreadyExists = decks.some((deck) => deck.deck_title_name === title);
      if (alreadyExists) {
        return false;
      }
      decks.push({
        deck_title_name: title,
        deck_deadline_time: parseDateTimeLocal(newDeckDeadlineInput.value),
        deck_card_list: [],
      });
      created = true;
    });
    if (!created) {
      showStatus('A deck named "' + title + '" already exists. Enter a different name.', true);
      return;
    }
    window.location.href = buildDeckUrl("deck.html", title);
  };

  renderDeckTable();
  subscribeToRefresh({
    onRefresh: renderDeckTable,
    getNextTriggerTime: function (now) {
      const decks = loadDecks();
      const lastExportTime = loadLastExportTime();
      const hasBackupReminder = Boolean(
        decks.length > 0 && lastExportTime && now - lastExportTime >= BACKUP_REMINDER_MS,
      );
      const nextDeckTime = getNextDeckRefreshTime(decks, now, {
        includeMinuteTick: true,
        hasBackupReminder,
      });
      if (lastExportTime && now - lastExportTime < BACKUP_REMINDER_MS) {
        return getEarliestTimestamp([nextDeckTime, lastExportTime + BACKUP_REMINDER_MS], now);
      }
      return nextDeckTime;
    },
  });
}

function runDeckEditorPage() {
  let decks = loadDecks();
  let selectedDeckName = new URLSearchParams(location.search).get("selected_deck_name");
  let deckIndex = decks.findIndex((deck) => deck.deck_title_name === selectedDeckName);

  if (deckIndex === -1) {
    window.location.href = DECKS_PAGE_URL;
    return;
  }

  let deck = decks[deckIndex];
  const heading = document.getElementById("edit-deck-heading");
  const summary = document.getElementById("edit-deck-summary");
  const statusBox = document.getElementById("deck-edit-status");
  const statusText = document.getElementById("deck-edit-status-text");
  const dismissEditStatusButton = document.getElementById("dismiss-edit-status-button");
  const navStudyItem = document.getElementById("deck-nav-study-item");
  const navStudyLink = document.getElementById("deck-nav-study-link");
  const studyButton = document.getElementById("deck-study-button");
  const titleInput = document.getElementById("edit-deck-title");
  const deadlineInput = document.getElementById("edit-deck-deadline");
  const cardFormHeading = document.getElementById("card-form-heading");
  const questionInput = document.getElementById("card-question-input");
  const answerInput = document.getElementById("card-answer-input");
  const cardSubmitButton = document.getElementById("card-form-submit");
  const cardCancelButton = document.getElementById("card-form-cancel");
  const resetProgressButton = document.getElementById("reset-progress-button");
  const emptyCardsMessage = document.getElementById("empty-cards-message");
  const cardList = document.getElementById("deck-card-list");
  const cardTemplate = document.getElementById("card-item-template");

  let editingCardIndex = null;

  function resetEditorStatus() {
    statusBox.dataset.state = "idle";
    statusText.textContent = "Cram saves decks in browser storage.";
    dismissEditStatusButton.hidden = true;
  }

  function showEditorStatus(message, isError = false) {
    statusBox.dataset.state = isError ? "error" : "info";
    statusText.textContent = message;
    dismissEditStatusButton.hidden = false;
  }

  dismissEditStatusButton.onclick = resetEditorStatus;

  function resetCardForm() {
    editingCardIndex = null;
    cardFormHeading.textContent = "Add card";
    cardSubmitButton.textContent = "Add card";
    cardCancelButton.hidden = true;
    questionInput.value = "";
    answerInput.value = "";
  }

  function syncDeckHeader() {
    const now = Date.now();
    const { dueCards, newCards } = partitionDeckCards(deck.deck_card_list, now);
    const totalCount = deck.deck_card_list.length;
    const readyCount = dueCards.length + newCards.length;
    const studyUrl = buildDeckUrl("study.html", deck.deck_title_name);

    document.title = deck.deck_title_name + " — Edit deck — Cram";
    heading.textContent = deck.deck_title_name;
    summary.textContent =
      totalCount +
      (totalCount === 1 ? " card" : " cards") +
      " · " +
      readyCount +
      " ready · Deadline: " +
      formatDeadlineLabel(deck, now);

    navStudyLink.href = studyUrl;
    navStudyItem.hidden = readyCount === 0;
    studyButton.href = studyUrl;
    studyButton.hidden = readyCount === 0;
    const hasProgress = deck.deck_card_list.some((card) => Boolean(card.next_study_time || card.card_interval_duration));
    resetProgressButton.disabled = !hasProgress;
  }

  function renderCardList() {
    if (deck.deck_card_list.length === 0) {
      emptyCardsMessage.hidden = false;
      cardList.replaceChildren();
      return;
    }

    emptyCardsMessage.hidden = true;
    const now = Date.now();

    const items = deck.deck_card_list.map(function (card, index) {
      const item = cardTemplate.content.firstElementChild.cloneNode(true);
      renderCardText(item.querySelector("[data-card-field=question]"), card.card_question_text);
      renderCardText(item.querySelector("[data-card-field=answer]"), card.card_answer_text);
      item.querySelector("[data-card-field=schedule]").textContent = formatCardSchedule(card, now);

      item.querySelector("[data-card-field=edit-button]").onclick = function () {
        editingCardIndex = index;
        cardFormHeading.textContent = "Edit card";
        cardSubmitButton.textContent = "Save card";
        cardCancelButton.hidden = false;
        questionInput.value = card.card_question_text;
        answerInput.value = card.card_answer_text;
        questionInput.focus();
        questionInput.scrollIntoView({ behavior: "smooth", block: "center" });
      };

      item.querySelector("[data-card-field=delete-button]").onclick = async function () {
        const confirmed = await confirmAction({
          title: "Delete card",
          message: 'Delete this card from "' + deck.deck_title_name + '"? This removes the card from browser storage.',
          acceptLabel: "Delete card",
        });
        if (!confirmed) {
          return;
        }
        const targetQuestion = card.card_question_text;
        const targetAnswer = card.card_answer_text;
        let deletedIndex = -1;
        await withDecksLock((latestDecks) => {
          const currentIndex = latestDecks.findIndex((item) => item.deck_title_name === selectedDeckName);
          if (currentIndex === -1) {
            return false;
          }
          const cardListData = latestDecks[currentIndex].deck_card_list;
          const matchIndex = cardListData.findIndex(
            (item) => item.card_question_text === targetQuestion && item.card_answer_text === targetAnswer,
          );
          if (matchIndex === -1) {
            return false;
          }
          cardListData.splice(matchIndex, 1);
          deletedIndex = matchIndex;
          decks = latestDecks;
          deckIndex = currentIndex;
          deck = latestDecks[currentIndex];
        });
        if (deletedIndex === -1) {
          syncDeckHeader();
          renderCardList();
          return;
        }
        if (editingCardIndex === deletedIndex) {
          resetCardForm();
        } else if (editingCardIndex !== null && editingCardIndex > deletedIndex) {
          editingCardIndex -= 1;
        }
        syncDeckHeader();
        renderCardList();
        showEditorStatus("Deleted card.");
      };

      return item;
    });

    cardList.replaceChildren(...items);
  }

  titleInput.value = deck.deck_title_name;
  deadlineInput.value = deck.deck_deadline_time ? formatDateTimeLocal(deck.deck_deadline_time) : "";

  document.getElementById("edit-deck-form").onsubmit = async function (event) {
    event.preventDefault();
    const nextTitle = titleInput.value.trim();
    if (!nextTitle) {
      showEditorStatus("Deck name cannot be empty.", true);
      return;
    }

    let duplicate = false;
    let missing = false;
    await withDecksLock((latestDecks) => {
      const currentIndex = latestDecks.findIndex((item) => item.deck_title_name === selectedDeckName);
      if (currentIndex === -1) {
        missing = true;
        return false;
      }
      if (latestDecks.some((other, index) => index !== currentIndex && other.deck_title_name === nextTitle)) {
        duplicate = true;
        return false;
      }
      latestDecks[currentIndex].deck_title_name = nextTitle;
      latestDecks[currentIndex].deck_deadline_time = parseDateTimeLocal(deadlineInput.value);
      decks = latestDecks;
      deckIndex = currentIndex;
      deck = latestDecks[currentIndex];
      selectedDeckName = nextTitle;
    });
    if (missing) {
      window.location.href = DECKS_PAGE_URL;
      return;
    }
    if (duplicate) {
      showEditorStatus('Another deck is already named "' + nextTitle + '".', true);
      return;
    }
    history.replaceState(null, "", buildDeckUrl("deck.html", nextTitle));
    syncDeckHeader();
    showEditorStatus("Saved deck settings.");
  };

  document.getElementById("clear-deadline-button").onclick = async function () {
    deadlineInput.value = "";
    await withDecksLock((latestDecks) => {
      const currentIndex = latestDecks.findIndex((item) => item.deck_title_name === selectedDeckName);
      if (currentIndex === -1) {
        return false;
      }
      latestDecks[currentIndex].deck_deadline_time = null;
      decks = latestDecks;
      deckIndex = currentIndex;
      deck = latestDecks[currentIndex];
    });
    syncDeckHeader();
    showEditorStatus("Cleared deadline.");
  };

  resetProgressButton.onclick = async function () {
    const cardLabel = formatCardCountLabel(deck.deck_card_list.length);
    const confirmed = await confirmAction({
      title: "Reset deck progress",
      message: 'Reset study progress for "' + deck.deck_title_name + '" (' + cardLabel + ")? All cards become new cards.",
      acceptLabel: "Reset progress",
    });
    if (!confirmed) {
      return;
    }
    await withDecksLock((latestDecks) => {
      const currentIndex = latestDecks.findIndex((item) => item.deck_title_name === selectedDeckName);
      if (currentIndex === -1) {
        return false;
      }
      latestDecks[currentIndex].deck_card_list = latestDecks[currentIndex].deck_card_list.map((card) => ({
        card_question_text: card.card_question_text,
        card_answer_text: card.card_answer_text,
        card_interval_duration: null,
        next_study_time: null,
      }));
      decks = latestDecks;
      deckIndex = currentIndex;
      deck = latestDecks[currentIndex];
    });
    syncDeckHeader();
    renderCardList();
    showEditorStatus("Reset progress for " + cardLabel + ".");
  };

  document.getElementById("delete-this-deck-button").onclick = async function () {
    const cardLabel = formatCardCountLabel(deck.deck_card_list.length);
    const confirmed = await confirmAction({
      title: "Delete deck",
      message: 'Delete "' + deck.deck_title_name + '" (' + cardLabel + ")? This removes the deck from browser storage.",
      acceptLabel: "Delete deck",
    });
    if (!confirmed) {
      return;
    }
    await withDecksLock((latestDecks) => {
      const currentIndex = latestDecks.findIndex((item) => item.deck_title_name === selectedDeckName);
      if (currentIndex === -1) {
        return false;
      }
      latestDecks.splice(currentIndex, 1);
    });
    window.location.href = DECKS_PAGE_URL;
  };

  document.getElementById("card-form").onsubmit = async function (event) {
    event.preventDefault();
    const question = questionInput.value.trim();
    const answer = answerInput.value.trim();
    if (!question || !answer) {
      showEditorStatus("Enter both a question and an answer.", true);
      return;
    }

    const wasEditing = editingCardIndex !== null;
    await withDecksLock((latestDecks) => {
      const currentIndex = latestDecks.findIndex((item) => item.deck_title_name === selectedDeckName);
      if (currentIndex === -1) {
        return false;
      }
      const targetDeck = latestDecks[currentIndex];
      if (editingCardIndex === null || !targetDeck.deck_card_list[editingCardIndex]) {
        targetDeck.deck_card_list.push({
          card_question_text: question,
          card_answer_text: answer,
          card_interval_duration: null,
          next_study_time: null,
        });
      } else {
        targetDeck.deck_card_list[editingCardIndex].card_question_text = question;
        targetDeck.deck_card_list[editingCardIndex].card_answer_text = answer;
      }
      decks = latestDecks;
      deckIndex = currentIndex;
      deck = targetDeck;
    });
    showEditorStatus(wasEditing ? "Saved card." : "Added card.");
    resetCardForm();
    syncDeckHeader();
    renderCardList();
    questionInput.focus();
  };

  cardCancelButton.onclick = function () {
    resetCardForm();
  };

  function updateCardSchedules(now) {
    const items = cardList.children;
    for (let i = 0; i < deck.deck_card_list.length && i < items.length; i += 1) {
      const scheduleEl = items[i].querySelector("[data-card-field=schedule]");
      if (scheduleEl) {
        scheduleEl.textContent = formatCardSchedule(deck.deck_card_list[i], now);
      }
    }
  }

  function refreshEditorPage(reason) {
    if (reason !== "timer") {
      const latestDecks = loadDecks();
      const latestIndex = latestDecks.findIndex((item) => item.deck_title_name === selectedDeckName);
      if (latestIndex === -1) {
        window.location.href = DECKS_PAGE_URL;
        return;
      }
      const latestDeck = latestDecks[latestIndex];
      const cardsChanged = JSON.stringify(latestDeck.deck_card_list) !== JSON.stringify(deck.deck_card_list);
      decks = latestDecks;
      deckIndex = latestIndex;
      deck = latestDeck;
      if (document.activeElement !== titleInput) {
        titleInput.value = deck.deck_title_name;
      }
      if (document.activeElement !== deadlineInput) {
        deadlineInput.value = deck.deck_deadline_time ? formatDateTimeLocal(deck.deck_deadline_time) : "";
      }
      syncDeckHeader();
      if (cardsChanged && editingCardIndex === null) {
        renderCardList();
      } else {
        updateCardSchedules(Date.now());
      }
      return;
    }
    syncDeckHeader();
    updateCardSchedules(Date.now());
  }

  syncDeckHeader();
  renderCardList();
  subscribeToRefresh({
    onRefresh: refreshEditorPage,
    getNextTriggerTime: function (now) {
      return getNextDeckRefreshTime([deck], now, { includeMinuteTick: true });
    },
  });
}

function runStudyPage() {
  let decks = loadDecks();
  const selectedDeckName = new URLSearchParams(location.search).get("selected_deck_name");
  let selectedDeck = decks.find((deck) => deck.deck_title_name === selectedDeckName);

  if (!selectedDeck) {
    window.location.href = DECKS_PAGE_URL;
    return;
  }

  const editDeckUrl = buildDeckUrl("deck.html", selectedDeck.deck_title_name);
  document.getElementById("study-edit-deck-link").href = editDeckUrl;
  document.getElementById("complete-edit-deck-link").href = editDeckUrl;

  const activeDeckHeading = document.getElementById("active-deck-name");
  const cardSection = document.getElementById("study-card-section");
  const cardStage = document.getElementById("study-card-stage");
  const completeSection = document.getElementById("study-complete-section");
  const completeHeading = document.getElementById("study-complete-heading");
  const completeSummary = document.getElementById("study-complete-summary");
  const progressText = document.getElementById("study-progress-text");
  const editCardButton = document.getElementById("study-edit-card-button");
  const editCardDialog = document.getElementById("study-edit-card-dialog");
  const editCardForm = document.getElementById("study-edit-card-form");
  const editQuestionInput = document.getElementById("study-edit-question");
  const editAnswerInput = document.getElementById("study-edit-answer");
  const editErrorText = document.getElementById("study-edit-error");
  const editDeleteButton = document.getElementById("study-edit-delete");
  const editCancelButton = document.getElementById("study-edit-cancel");
  const questionText = document.getElementById("card-question-text");
  const answerText = document.getElementById("card-answer-text");
  const answerPanel = document.getElementById("card-answer-panel");
  const answerSummary = document.getElementById("card-answer-summary");
  const showAnswerButton = document.getElementById("show-answer-button");
  const gradeControls = document.getElementById("study-grade-controls");
  const wrongButton = document.getElementById("wrong-answer-button");
  const correctButton = document.getElementById("correct-answer-button");
  const shortcutHint = document.getElementById("study-shortcut-hint");

  document.title = selectedDeck.deck_title_name + " — Study — Cram";
  activeDeckHeading.textContent = selectedDeck.deck_title_name;

  const now = Date.now();
  const { dueCards, newCards } = partitionDeckCards(selectedDeck.deck_card_list, now);
  const studyQueue = dueCards.concat(newCards);

  let reviewedCount = 0;
  let isFinished = false;
  let isGrading = false;

  function showCompleteScreen() {
    isFinished = true;
    cardSection.hidden = true;
    completeSection.hidden = false;

    const { futureCards } = partitionDeckCards(selectedDeck.deck_card_list, Date.now());
    if (selectedDeck.deck_card_list.length === 0) {
      completeHeading.textContent = "No cards in deck";
      completeSummary.textContent = "This deck has no cards. Add cards in Edit deck.";
      return;
    }

    const nextPart = futureCards.length > 0
      ? " Next review: " + formatShortDateTime(futureCards[0].next_study_time) + "."
      : "";

    if (reviewedCount === 0) {
      completeHeading.textContent = "All cards studied";
      completeSummary.textContent = "No cards are ready now." + nextPart;
      return;
    }

    completeHeading.textContent = "Session complete";
    completeSummary.textContent =
      "You completed " +
      reviewedCount +
      (reviewedCount === 1 ? " review" : " reviews") +
      " in " +
      selectedDeck.deck_title_name +
      "." +
      nextPart;
  }

  if (studyQueue.length === 0) {
    showCompleteScreen();
  }

  const FOCUS_GROUP_SIZE = 3;
  const activeGroup = studyQueue.splice(0, FOCUS_GROUP_SIZE);
  const waitingQueue = studyQueue;

  function isSameCard(cardA, cardB) {
    return (
      cardA === cardB ||
      (cardA.card_question_text === cardB.card_question_text &&
        cardA.card_answer_text === cardB.card_answer_text)
    );
  }

  function findCardIndex(cardList, targetCard) {
    const refIndex = cardList.indexOf(targetCard);
    if (refIndex !== -1) {
      return refIndex;
    }
    return cardList.findIndex((card) => isSameCard(card, targetCard));
  }

  function updateStudyProgressAndPreview(now) {
    if (isFinished || activeGroup.length === 0) {
      return;
    }
    const activeCard = activeGroup[0];
    const previewIntervalMs = computeNextIntervalMs(activeCard, selectedDeck, now);
    progressText.textContent = activeGroup.length + " active · " + waitingQueue.length + " waiting";
    correctButton.textContent = "Pass · " + formatDuration(previewIntervalMs) + " (2)";
  }

  function syncAnswerControls() {
    const isOpen = answerPanel.open;
    answerSummary.textContent = isOpen ? "Answer" : "Show answer";
    showAnswerButton.hidden = isOpen;
    gradeControls.hidden = !isOpen;
    shortcutHint.textContent = isOpen
      ? "Press 1 to fail, 2 to pass, or E to edit."
      : "Press Space to show answer, or E to edit.";
  }

  function closeEditCardDialog() {
    editErrorText.hidden = true;
    editErrorText.textContent = "";
    if (editCardDialog.open) {
      editCardDialog.close();
    }
  }

  function openEditCardDialog() {
    if (isFinished || activeGroup.length === 0 || editCardDialog.open) {
      return;
    }
    const activeCard = activeGroup[0];
    editQuestionInput.value = activeCard.card_question_text;
    editAnswerInput.value = activeCard.card_answer_text;
    editErrorText.hidden = true;
    editErrorText.textContent = "";
    editCardDialog.showModal();
    editQuestionInput.focus();
  }

  function renderCurrentCard() {
    const activeCard = activeGroup[0];
    const previewIntervalMs = computeNextIntervalMs(activeCard, selectedDeck, Date.now());

    progressText.textContent = activeGroup.length + " active · " + waitingQueue.length + " waiting";
    renderCardText(questionText, activeCard.card_question_text);
    renderCardText(answerText, activeCard.card_answer_text);
    wrongButton.textContent = "Fail · Again (1)";
    correctButton.textContent = "Pass · " + formatDuration(previewIntervalMs) + " (2)";
    answerPanel.open = false;
    cardStage.scrollTop = 0;
    syncAnswerControls();
  }

  function advanceQueue() {
    if (activeGroup.length > 0) {
      renderCurrentCard();
    } else {
      showCompleteScreen();
    }
  }

  function removeActiveAndAdvance() {
    activeGroup.shift();
    if (waitingQueue.length > 0) {
      activeGroup.push(waitingQueue.shift());
    }
    advanceQueue();
  }

  async function updateCurrentCard(updatedCard) {
    const activeCard = activeGroup[0];
    await withDecksLock((latestDecks) => {
      const targetDeck = latestDecks.find((deck) => deck.deck_title_name === selectedDeckName);
      if (!targetDeck) {
        return false;
      }
      const cardIndex = findCardIndex(targetDeck.deck_card_list, activeCard);
      if (cardIndex !== -1) {
        targetDeck.deck_card_list[cardIndex] = updatedCard;
      }
      decks = latestDecks;
      selectedDeck = targetDeck;
    });
  }

  async function handleCorrectAnswer() {
    if (isFinished || isGrading || !answerPanel.open) {
      return;
    }
    const activeCard = activeGroup[0];
    const answerTime = Date.now();
    const nextIntervalMs = computeNextIntervalMs(activeCard, selectedDeck, answerTime);

    isGrading = true;
    try {
      await updateCurrentCard({
        card_question_text: activeCard.card_question_text,
        card_answer_text: activeCard.card_answer_text,
        card_interval_duration: nextIntervalMs,
        next_study_time: answerTime + nextIntervalMs,
      });
    } finally {
      isGrading = false;
    }
    reviewedCount += 1;
    removeActiveAndAdvance();
  }

  async function handleWrongAnswer() {
    if (isFinished || isGrading || !answerPanel.open) {
      return;
    }
    const activeCard = activeGroup[0];
    const resetCard = {
      card_question_text: activeCard.card_question_text,
      card_answer_text: activeCard.card_answer_text,
      card_interval_duration: null,
      next_study_time: null,
    };

    isGrading = true;
    try {
      await updateCurrentCard(resetCard);
    } finally {
      isGrading = false;
    }
    reviewedCount += 1;
    activeGroup.shift();
    activeGroup.push(resetCard);
    advanceQueue();
  }

  answerPanel.addEventListener("toggle", syncAnswerControls);
  editCardButton.onclick = openEditCardDialog;
  editCancelButton.onclick = closeEditCardDialog;
  editDeleteButton.onclick = async function () {
    const confirmed = await confirmAction({
      title: "Delete card",
      message: 'Delete this card from "' + selectedDeck.deck_title_name + '"? This removes the card from browser storage.',
      acceptLabel: "Delete card",
    });
    if (!confirmed) {
      return;
    }
    const activeCard = activeGroup[0];
    await withDecksLock((latestDecks) => {
      const targetDeck = latestDecks.find((deck) => deck.deck_title_name === selectedDeckName);
      if (!targetDeck) {
        return false;
      }
      const cardIndex = findCardIndex(targetDeck.deck_card_list, activeCard);
      if (cardIndex !== -1) {
        targetDeck.deck_card_list.splice(cardIndex, 1);
      }
      decks = latestDecks;
      selectedDeck = targetDeck;
    });
    closeEditCardDialog();
    removeActiveAndAdvance();
  };
  wireDialogDismiss(editCardDialog, closeEditCardDialog);
  editCardForm.onsubmit = async function (event) {
    event.preventDefault();
    const nextQuestion = editQuestionInput.value.trim();
    const nextAnswer = editAnswerInput.value.trim();
    if (!nextQuestion || !nextAnswer) {
      editErrorText.textContent = "Enter both a question and an answer.";
      editErrorText.hidden = false;
      return;
    }
    const activeCard = activeGroup[0];
    const previousCard = {
      card_question_text: activeCard.card_question_text,
      card_answer_text: activeCard.card_answer_text,
    };
    activeCard.card_question_text = nextQuestion;
    activeCard.card_answer_text = nextAnswer;
    await withDecksLock((latestDecks) => {
      const targetDeck = latestDecks.find((deck) => deck.deck_title_name === selectedDeckName);
      if (!targetDeck) {
        return false;
      }
      const cardIndex = findCardIndex(targetDeck.deck_card_list, previousCard);
      if (cardIndex !== -1) {
        targetDeck.deck_card_list[cardIndex].card_question_text = nextQuestion;
        targetDeck.deck_card_list[cardIndex].card_answer_text = nextAnswer;
      }
      decks = latestDecks;
      selectedDeck = targetDeck;
    });
    renderCardText(questionText, nextQuestion);
    renderCardText(answerText, nextAnswer);
    closeEditCardDialog();
  };
  showAnswerButton.onclick = function () {
    answerPanel.open = true;
    syncAnswerControls();
  };
  wrongButton.onclick = handleWrongAnswer;
  correctButton.onclick = handleCorrectAnswer;

  document.addEventListener("keydown", function (event) {
    const confirmDialog = document.getElementById("confirm-dialog");
    if (
      isFinished ||
      editCardDialog.open ||
      confirmDialog?.open ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      event.repeat
    ) {
      return;
    }
    if (event.target instanceof Element && event.target.closest("input, textarea, select, button, a")) {
      return;
    }
    if (event.key === "e" || event.key === "E") {
      event.preventDefault();
      openEditCardDialog();
      return;
    }
    if (!answerPanel.open && (event.key === " " || event.key === "Enter")) {
      if (event.target instanceof Element && event.target.closest("summary")) {
        return;
      }
      event.preventDefault();
      answerPanel.open = true;
      syncAnswerControls();
      return;
    }
    if (answerPanel.open) {
      if (event.key === "1" || event.key === "f" || event.key === "F") {
        event.preventDefault();
        handleWrongAnswer();
      } else if (event.key === "2" || event.key === "p" || event.key === "P") {
        event.preventDefault();
        handleCorrectAnswer();
      }
    }
  });

  function refreshStudyPage(reason) {
    const latestDecks = loadDecks();
    const latestDeck = latestDecks.find((deck) => deck.deck_title_name === selectedDeckName);
    if (!latestDeck) {
      window.location.href = DECKS_PAGE_URL;
      return;
    }
    decks = latestDecks;
    selectedDeck = latestDeck;

    const currentTime = Date.now();
    const { dueCards: latestDue, newCards: latestNew } = partitionDeckCards(
      selectedDeck.deck_card_list,
      currentTime,
    );
    const readyCards = latestDue.concat(latestNew);

    if (isFinished) {
      if (readyCards.length > 0) {
        isFinished = false;
        completeSection.hidden = true;
        cardSection.hidden = false;
        activeGroup.push(...readyCards.splice(0, FOCUS_GROUP_SIZE));
        waitingQueue.push(...readyCards);
        renderCurrentCard();
      } else {
        showCompleteScreen();
      }
      return;
    }

    const previousActive = activeGroup[0];
    const filterReady = (list) =>
      list
        .map((item) => readyCards.find((candidate) => isSameCard(candidate, item)))
        .filter(Boolean);
    const nextActive = filterReady(activeGroup);
    const nextWaiting = filterReady(waitingQueue);
    activeGroup.splice(0, activeGroup.length, ...nextActive);
    waitingQueue.splice(0, waitingQueue.length, ...nextWaiting);

    for (const card of readyCards) {
      if (
        !activeGroup.some((item) => isSameCard(item, card)) &&
        !waitingQueue.some((item) => isSameCard(item, card))
      ) {
        waitingQueue.push(card);
      }
    }
    while (activeGroup.length < FOCUS_GROUP_SIZE && waitingQueue.length > 0) {
      activeGroup.push(waitingQueue.shift());
    }

    if (activeGroup.length === 0) {
      closeEditCardDialog();
      showCompleteScreen();
      return;
    }
    if (!previousActive || !isSameCard(previousActive, activeGroup[0])) {
      closeEditCardDialog();
      renderCurrentCard();
      return;
    }

    updateStudyProgressAndPreview(currentTime);
  }

  if (!isFinished) {
    renderCurrentCard();
  }
  subscribeToRefresh({
    onRefresh: refreshStudyPage,
    getNextTriggerTime: function (currentTime) {
      return getNextDeckRefreshTime([selectedDeck], currentTime, {
        includeMinuteTick: !isFinished,
      });
    },
  });
}

if (typeof document !== "undefined") {
  if (document.getElementById("deck-table-container")) {
    showDeckPage();
  }
  if (document.getElementById("edit-deck-heading")) {
    runDeckEditorPage();
  }
  if (document.getElementById("active-deck-name")) {
    runStudyPage();
  }
}

const STORAGE_KEY = "application_deck_data";
const MS_PER_MINUTE = 60000;
const MS_PER_HOUR = 3600000;
const MS_PER_DAY = 24 * MS_PER_HOUR;
const DEFAULT_MAX_INTERVAL_MS = 1536 * MS_PER_HOUR;
const INITIAL_INTERVAL_DIVISOR = 64;
const DECKS_PAGE_URL = "decks.html";
const DEMO_DECK_URL = "../deck_demo.json";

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

export function saveDecks(decks) {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({ stored_deck_list: decks }),
  );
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
    return { ok: false, error: "File is not valid JSON." };
  }

  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.stored_deck_list)) {
    return { ok: false, error: "Invalid deck format: expected a stored_deck_list array." };
  }

  if (parsed.stored_deck_list.length === 0) {
    return { ok: false, error: "The selected file contains 0 decks." };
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
    return "No cards yet";
  }
  if (readyCount > 0) {
    return readyCount + " ready (" + totalCount + " total)";
  }
  return "Caught up · " + formatShortDateTime(futureCards[0].next_study_time);
}

function formatDeadlineLabel(deck, now) {
  if (!deck.deck_deadline_time) {
    return "None (64d max)";
  }
  if (now < deck.deck_deadline_time) {
    return "In " + formatDuration(deck.deck_deadline_time - now) + " (" + formatShortDateTime(deck.deck_deadline_time) + ")";
  }
  return "Passed (" + formatShortDateTime(deck.deck_deadline_time) + ")";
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
    return "New (not studied yet)";
  }
  if (now >= card.next_study_time) {
    return "Ready for review now";
  }
  const intervalPart = card.card_interval_duration
    ? " · Interval " + formatDuration(card.card_interval_duration)
    : "";
  return "Next review: " + formatShortDateTime(card.next_study_time) + intervalPart;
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
    statusText.textContent = "Saved in browser storage.";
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

      deleteButton.onclick = function () {
        const cardCount = deck.deck_card_list.length;
        const cardLabel = cardCount === 1 ? "1 card" : cardCount + " cards";
        if (!window.confirm('Delete deck "' + deck.deck_title_name + '" (' + cardLabel + ")?")) {
          return;
        }
        const currentDecks = loadDecks();
        currentDecks.splice(index, 1);
        saveDecks(currentDecks);
        renderDeckTable();
        showStatus('Deleted deck "' + deck.deck_title_name + '".');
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
  }

  function triggerImportPicker(event) {
    event.preventDefault();
    fileInput.click();
  }

  function handleExportClick(event) {
    event.preventDefault();
    const decks = loadDecks();
    if (decks.length === 0) {
      showStatus("Nothing to export yet. Create or import a deck first.", true);
      return;
    }

    const json = JSON.stringify({ stored_deck_list: decks }, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const objectUrl = URL.createObjectURL(blob);
    const exportLink = document.getElementById("deck-export-link");

    exportLink.href = objectUrl;
    exportLink.download = "deck.json";
    exportLink.click();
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

    const existingDecks = loadDecks();
    if (existingDecks.length === 0) {
      const result = dedupeDeckTitles(validation.decks);
      saveDecks(result.decks);
      renderDeckTable();
      showStatus(formatImportSummary(result.importedCount, result.renamedCount, false));
      return;
    }

    pendingImportDecks = validation.decks;
    choiceMessage.textContent =
      "You have " +
      existingDecks.length +
      " existing deck(s), and this file has " +
      validation.decks.length +
      " deck(s). Do you want to merge them or replace all existing decks?";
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
      const merged = mergeDeckLists(loadDecks(), validation.decks);
      saveDecks(merged.decks);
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

  document.getElementById("import-merge-button").onclick = function () {
    if (!pendingImportDecks) {
      choiceDialog.close();
      return;
    }
    const result = mergeDeckLists(loadDecks(), pendingImportDecks);
    saveDecks(result.decks);
    pendingImportDecks = null;
    choiceDialog.close();
    renderDeckTable();
    showStatus(formatImportSummary(result.addedCount, result.renamedCount, true));
  };

  document.getElementById("import-replace-button").onclick = function () {
    if (!pendingImportDecks) {
      choiceDialog.close();
      return;
    }
    const result = dedupeDeckTitles(pendingImportDecks);
    saveDecks(result.decks);
    pendingImportDecks = null;
    choiceDialog.close();
    renderDeckTable();
    showStatus(formatImportSummary(result.importedCount, result.renamedCount, false));
  };

  document.getElementById("import-cancel-button").onclick = function () {
    pendingImportDecks = null;
    choiceDialog.close();
  };

  createDeckForm.onsubmit = function (event) {
    event.preventDefault();
    const title = newDeckNameInput.value.trim();
    if (!title) {
      showStatus("Enter a deck name.", true);
      return;
    }

    const decks = loadDecks();
    const alreadyExists = decks.some((deck) => deck.deck_title_name === title);
    if (alreadyExists) {
      showStatus('A deck named "' + title + '" already exists.', true);
      return;
    }

    decks.push({
      deck_title_name: title,
      deck_deadline_time: parseDateTimeLocal(newDeckDeadlineInput.value),
      deck_card_list: [],
    });
    saveDecks(decks);
    window.location.href = buildDeckUrl("deck.html", title);
  };

  renderDeckTable();
}

function runDeckEditorPage() {
  const decks = loadDecks();
  const selectedDeckName = new URLSearchParams(location.search).get("selected_deck_name");
  const deckIndex = decks.findIndex((deck) => deck.deck_title_name === selectedDeckName);

  if (deckIndex === -1) {
    window.location.href = DECKS_PAGE_URL;
    return;
  }

  const deck = decks[deckIndex];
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
  const emptyCardsMessage = document.getElementById("empty-cards-message");
  const cardList = document.getElementById("deck-card-list");
  const cardTemplate = document.getElementById("card-item-template");

  let editingCardIndex = null;

  function resetEditorStatus() {
    statusBox.dataset.state = "idle";
    statusText.textContent = "Saved in browser storage.";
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

    document.title = deck.deck_title_name + " — Edit Deck";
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

      item.querySelector("[data-card-field=delete-button]").onclick = function () {
        if (!window.confirm("Delete this card?")) {
          return;
        }
        deck.deck_card_list.splice(index, 1);
        if (editingCardIndex === index) {
          resetCardForm();
        } else if (editingCardIndex !== null && editingCardIndex > index) {
          editingCardIndex -= 1;
        }
        saveDecks(decks);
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

  document.getElementById("edit-deck-form").onsubmit = function (event) {
    event.preventDefault();
    const nextTitle = titleInput.value.trim();
    if (!nextTitle) {
      showEditorStatus("Deck name cannot be empty.", true);
      return;
    }
    const duplicate = decks.some((other, index) => index !== deckIndex && other.deck_title_name === nextTitle);
    if (duplicate) {
      showEditorStatus('Another deck is already named "' + nextTitle + '".', true);
      return;
    }

    deck.deck_title_name = nextTitle;
    deck.deck_deadline_time = parseDateTimeLocal(deadlineInput.value);
    saveDecks(decks);
    history.replaceState(null, "", buildDeckUrl("deck.html", nextTitle));
    syncDeckHeader();
    showEditorStatus("Saved deck settings.");
  };

  document.getElementById("clear-deadline-button").onclick = function () {
    deadlineInput.value = "";
    deck.deck_deadline_time = null;
    saveDecks(decks);
    syncDeckHeader();
    showEditorStatus("Cleared deadline.");
  };

  document.getElementById("delete-this-deck-button").onclick = function () {
    if (!window.confirm('Delete deck "' + deck.deck_title_name + '"?')) {
      return;
    }
    decks.splice(deckIndex, 1);
    saveDecks(decks);
    window.location.href = DECKS_PAGE_URL;
  };

  document.getElementById("card-form").onsubmit = function (event) {
    event.preventDefault();
    const question = questionInput.value.trim();
    const answer = answerInput.value.trim();
    if (!question || !answer) {
      showEditorStatus("Enter both a question and an answer.", true);
      return;
    }

    if (editingCardIndex === null) {
      deck.deck_card_list.push({
        card_question_text: question,
        card_answer_text: answer,
        card_interval_duration: null,
        next_study_time: null,
      });
      showEditorStatus("Added card.");
    } else {
      deck.deck_card_list[editingCardIndex].card_question_text = question;
      deck.deck_card_list[editingCardIndex].card_answer_text = answer;
      showEditorStatus("Saved card.");
    }

    saveDecks(decks);
    resetCardForm();
    syncDeckHeader();
    renderCardList();
    questionInput.focus();
  };

  cardCancelButton.onclick = function () {
    resetCardForm();
  };

  syncDeckHeader();
  renderCardList();
}

function runStudyPage() {
  const decks = loadDecks();
  const selectedDeckName = new URLSearchParams(location.search).get("selected_deck_name");
  const selectedDeck = decks.find((deck) => deck.deck_title_name === selectedDeckName);

  if (!selectedDeck) {
    window.location.href = DECKS_PAGE_URL;
    return;
  }

  const editDeckUrl = buildDeckUrl("deck.html", selectedDeck.deck_title_name);
  document.getElementById("study-edit-deck-link").href = editDeckUrl;
  document.getElementById("complete-edit-deck-link").href = editDeckUrl;

  const activeDeckHeading = document.getElementById("active-deck-name");
  const cardSection = document.getElementById("study-card-section");
  const completeSection = document.getElementById("study-complete-section");
  const completeHeading = document.getElementById("study-complete-heading");
  const completeSummary = document.getElementById("study-complete-summary");
  const progressText = document.getElementById("study-progress-text");
  const questionText = document.getElementById("card-question-text");
  const answerText = document.getElementById("card-answer-text");
  const answerPanel = document.getElementById("card-answer-panel");
  const answerSummary = document.getElementById("card-answer-summary");
  const gradeControls = document.getElementById("study-grade-controls");
  const wrongButton = document.getElementById("wrong-answer-button");
  const correctButton = document.getElementById("correct-answer-button");
  const shortcutHint = document.getElementById("study-shortcut-hint");

  document.title = selectedDeck.deck_title_name + " — Study";
  activeDeckHeading.textContent = selectedDeck.deck_title_name;

  const now = Date.now();
  const { dueCards, newCards } = partitionDeckCards(selectedDeck.deck_card_list, now);
  const studyQueue = dueCards.concat(newCards);

  let queueIndex = 0;
  let reviewedCount = 0;
  let isFinished = false;

  function showCompleteScreen() {
    isFinished = true;
    cardSection.hidden = true;
    completeSection.hidden = false;

    const { futureCards } = partitionDeckCards(selectedDeck.deck_card_list, Date.now());
    if (selectedDeck.deck_card_list.length === 0) {
      completeHeading.textContent = "No cards yet";
      completeSummary.textContent = "This deck has no cards. Add cards in Edit deck to start studying.";
      return;
    }

    const nextPart = futureCards.length > 0
      ? " Next review: " + formatShortDateTime(futureCards[0].next_study_time) + "."
      : "";

    if (reviewedCount === 0) {
      completeHeading.textContent = "All caught up!";
      completeSummary.textContent = "No cards are ready right now." + nextPart;
      return;
    }

    completeHeading.textContent = "Session complete!";
    completeSummary.textContent =
      "Completed " +
      reviewedCount +
      (reviewedCount === 1 ? " review" : " reviews") +
      " in " +
      selectedDeck.deck_title_name +
      "." +
      nextPart;
  }

  if (studyQueue.length === 0) {
    showCompleteScreen();
    return;
  }

  function syncAnswerControls() {
    const isOpen = answerPanel.open;
    answerSummary.textContent = isOpen ? "Answer" : "Show answer (Space)";
    gradeControls.hidden = !isOpen;
    shortcutHint.textContent = isOpen
      ? "Shortcuts: 1 to Fail, 2 to Pass"
      : "Press Space to show answer";
  }

  function renderCurrentCard() {
    const activeCard = studyQueue[queueIndex];
    const previewIntervalMs = computeNextIntervalMs(activeCard, selectedDeck, Date.now());

    progressText.textContent = "Card " + (queueIndex + 1) + " of " + studyQueue.length;
    renderCardText(questionText, activeCard.card_question_text);
    renderCardText(answerText, activeCard.card_answer_text);
    wrongButton.textContent = "Fail · Study again (1)";
    correctButton.textContent = "Pass · Next in " + formatDuration(previewIntervalMs) + " (2)";
    answerPanel.open = false;
    syncAnswerControls();
  }

  function advanceQueue() {
    queueIndex += 1;
    if (queueIndex < studyQueue.length) {
      renderCurrentCard();
    } else {
      showCompleteScreen();
    }
  }

  function updateCurrentCard(updatedCard) {
    const activeCard = studyQueue[queueIndex];
    const cardIndex = selectedDeck.deck_card_list.indexOf(activeCard);
    if (cardIndex !== -1) {
      selectedDeck.deck_card_list[cardIndex] = updatedCard;
    }
    saveDecks(decks);
  }

  function handleCorrectAnswer() {
    if (isFinished || !answerPanel.open) {
      return;
    }
    const activeCard = studyQueue[queueIndex];
    const answerTime = Date.now();
    const nextIntervalMs = computeNextIntervalMs(activeCard, selectedDeck, answerTime);

    reviewedCount += 1;
    updateCurrentCard({
      card_question_text: activeCard.card_question_text,
      card_answer_text: activeCard.card_answer_text,
      card_interval_duration: nextIntervalMs,
      next_study_time: answerTime + nextIntervalMs,
    });
    advanceQueue();
  }

  function handleWrongAnswer() {
    if (isFinished || !answerPanel.open) {
      return;
    }
    const activeCard = studyQueue[queueIndex];
    const resetCard = {
      card_question_text: activeCard.card_question_text,
      card_answer_text: activeCard.card_answer_text,
      card_interval_duration: null,
      next_study_time: null,
    };

    reviewedCount += 1;
    updateCurrentCard(resetCard);
    studyQueue.push(resetCard);
    advanceQueue();
  }

  answerPanel.addEventListener("toggle", syncAnswerControls);
  wrongButton.onclick = handleWrongAnswer;
  correctButton.onclick = handleCorrectAnswer;

  document.addEventListener("keydown", function (event) {
    if (isFinished || event.ctrlKey || event.metaKey || event.altKey || event.repeat) {
      return;
    }
    if (event.target instanceof Element && event.target.closest("input, textarea, select, button, a")) {
      return;
    }
    if (!answerPanel.open && (event.key === " " || event.key === "Enter")) {
      if (event.target instanceof Element && event.target.closest("summary")) {
        return;
      }
      event.preventDefault();
      answerPanel.open = true;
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

  renderCurrentCard();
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

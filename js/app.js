const STORAGE_KEY = "application_deck_data";
const MS_PER_HOUR = 3600000;
const DEFAULT_MAX_INTERVAL_MS = 1536 * MS_PER_HOUR;
const INITIAL_INTERVAL_DIVISOR = 64;
const DECKS_PAGE_URL = "decks.html";

const MATH_RENDER_OPTIONS = {
  delimiters: [
    { left: "$$", right: "$$", display: true },
    { left: "$", right: "$", display: false },
  ],
  throwOnError: false,
};

function loadDecks() {
  const rawData = localStorage.getItem(STORAGE_KEY);
  if (!rawData) {
    return [];
  }
  return JSON.parse(rawData).stored_deck_list;
}

function saveDecks(decks) {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({ stored_deck_list: decks }),
  );
}

function getMaxIntervalMs(deck, now) {
  if (deck.deck_deadline_time && now < deck.deck_deadline_time) {
    return deck.deck_deadline_time - now;
  }
  return DEFAULT_MAX_INTERVAL_MS;
}

function compareByNextStudyTime(cardA, cardB) {
  return cardA.next_study_time - cardB.next_study_time;
}

function partitionDeckCards(cards, now) {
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

function handleDeckImportClick() {
  document.getElementById("deck-file-input").click();
}

function handleDeckFileSelected(event) {
  const file = event.target.files[0];
  if (!file) {
    return;
  }

  file.text().then(function (fileText) {
    const parsed = JSON.parse(fileText);
    saveDecks(parsed.stored_deck_list);
    window.location.reload();
  });
}

function exportDeckFile() {
  const json = JSON.stringify({ stored_deck_list: loadDecks() }, null, 2);
  const blob = new Blob([json], { type: "application/json" });
  const exportLink = document.getElementById("deck-export-link");

  exportLink.href = URL.createObjectURL(blob);
  exportLink.download = "deck.json";
  exportLink.click();
}

function buildDeckRow(deck, now) {
  const { dueCards, newCards, futureCards } = partitionDeckCards(deck.deck_card_list, now);
  const maxIntervalMs = getMaxIntervalMs(deck, now);
  const studyQueue = dueCards.concat(newCards);

  const template = document.getElementById("deck-row-template");
  const row = template.content.firstElementChild.cloneNode(true);
  const nameCell = row.querySelector("[data-cell-field=deck-name-cell]");
  const nextStudyCell = row.querySelector("[data-cell-field=next-study-cell]");
  const timeLimitCell = row.querySelector("[data-cell-field=time-limit-cell]");

  nameCell.textContent = deck.deck_title_name;

  if (studyQueue.length > 0) {
    nameCell.href = "study.html?selected_deck_name=" + encodeURIComponent(deck.deck_title_name);
    nextStudyCell.textContent = "now";
  } else if (futureCards.length > 0) {
    nextStudyCell.textContent = new Date(futureCards[0].next_study_time).toLocaleString();
  }

  timeLimitCell.textContent = Math.round(maxIntervalMs / MS_PER_HOUR) + "h";
  return row;
}

function showDeckPage() {
  document.getElementById("deck-import-button").onclick = handleDeckImportClick;
  document.getElementById("deck-file-input").onchange = handleDeckFileSelected;
  document.getElementById("deck-export-button").onclick = exportDeckFile;

  const decks = loadDecks();
  const now = Date.now();
  const rows = decks.map(function (deck) {
    return buildDeckRow(deck, now);
  });

  document.getElementById("deck-table-body").replaceChildren(...rows);
}

function renderCardFace(elementId, text) {
  const element = document.getElementById(elementId);
  element.textContent = text;
  renderMathInElement(element, MATH_RENDER_OPTIONS);
}

function renderStudyCard(card) {
  renderCardFace("card-question-text", card.card_question_text);
  renderCardFace("card-answer-text", card.card_answer_text);
  document.getElementById("card-answer-panel").open = false;
}

function runStudyPage() {
  const decks = loadDecks();
  const selectedDeckName = new URLSearchParams(location.search).get("selected_deck_name");
  const selectedDeck = decks.find(function (deck) {
    return deck.deck_title_name === selectedDeckName;
  });

  if (!selectedDeck) {
    window.location.href = DECKS_PAGE_URL;
    return;
  }

  const now = Date.now();
  const maxIntervalMs = getMaxIntervalMs(selectedDeck, now);
  const { dueCards, newCards } = partitionDeckCards(selectedDeck.deck_card_list, now);
  const studyQueue = dueCards.concat(newCards);

  if (studyQueue.length === 0) {
    window.location.href = DECKS_PAGE_URL;
    return;
  }

  let queueIndex = 0;

  function advanceQueue() {
    queueIndex += 1;
    if (queueIndex < studyQueue.length) {
      renderStudyCard(studyQueue[queueIndex]);
    } else {
      window.location.href = DECKS_PAGE_URL;
    }
  }

  function updateCurrentCard(updatedCard) {
    const activeCard = studyQueue[queueIndex];
    const cardIndex = selectedDeck.deck_card_list.indexOf(activeCard);
    selectedDeck.deck_card_list[cardIndex] = updatedCard;
    saveDecks(decks);
  }

  function handleCorrectAnswer() {
    const activeCard = studyQueue[queueIndex];
    const answerTime = Date.now();
    let nextIntervalMs;

    if (activeCard.card_interval_duration) {
      nextIntervalMs = Math.min(activeCard.card_interval_duration * 2, maxIntervalMs);
    } else {
      nextIntervalMs = maxIntervalMs / INITIAL_INTERVAL_DIVISOR;
    }

    updateCurrentCard({
      card_question_text: activeCard.card_question_text,
      card_answer_text: activeCard.card_answer_text,
      card_interval_duration: nextIntervalMs,
      next_study_time: answerTime + nextIntervalMs,
    });
    advanceQueue();
  }

  function handleWrongAnswer() {
    const activeCard = studyQueue[queueIndex];
    const resetCard = {
      card_question_text: activeCard.card_question_text,
      card_answer_text: activeCard.card_answer_text,
      card_interval_duration: null,
      next_study_time: null,
    };

    updateCurrentCard(resetCard);
    studyQueue.push(resetCard);
    advanceQueue();
  }

  document.getElementById("active-deck-name").textContent = selectedDeck.deck_title_name;
  document.getElementById("wrong-answer-button").onclick = handleWrongAnswer;
  document.getElementById("correct-answer-button").onclick = handleCorrectAnswer;

  renderStudyCard(studyQueue[queueIndex]);
}

if (document.getElementById("deck-table-container")) {
  showDeckPage();
}

if (document.getElementById("active-deck-name")) {
  runStudyPage();
}

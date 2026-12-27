let STORAGE_KEY = "application_deck_data";
let MS_PER_MINUTE = 60000;
let MS_PER_HOUR = 3600000;
let MS_PER_DAY = 24 * MS_PER_HOUR;
let DEFAULT_MAX_INTERVAL_MS = 1536 * MS_PER_HOUR;
let INITIAL_INTERVAL_DIVISOR = 64;
let FOCUS_GROUP_SIZE = 3;
let MATH_RENDER_OPTIONS = {
  delimiters: [
    { left: "$$", right: "$$", display: true },
    { left: "$", right: "$", display: false },
  ],
  throwOnError: false,
};

let decksView = document.getElementById("decks-view");
let studyView = document.getElementById("study-view");
let navDecks = document.getElementById("nav-decks");
let summaryText = document.getElementById("decks-summary-text");
let emptyState = document.getElementById("empty-decks-state");
let tableContainer = document.getElementById("deck-table-container");
let tableBody = document.getElementById("deck-table-body");
let rowTemplate = document.getElementById("deck-row-template");
let fileInput = document.getElementById("deck-file-input");

let cardSection = document.getElementById("study-card-section");
let cardStage = document.getElementById("study-card-stage");
let completeSection = document.getElementById("study-complete-section");
let completeHeading = document.getElementById("study-complete-heading");
let completeSummary = document.getElementById("study-complete-summary");
let activeDeckNameEl = document.getElementById("active-deck-name");
let progressText = document.getElementById("study-progress-text");
let progressBar = document.getElementById("study-progress-bar");
let questionText = document.getElementById("card-question-text");
let answerText = document.getElementById("card-answer-text");
let answerPanel = document.getElementById("card-answer-panel");
let answerCollapse = bootstrap.Collapse.getOrCreateInstance(answerPanel, { toggle: false });
let showAnswerButton = document.getElementById("show-answer-button");
let gradeControls = document.getElementById("study-grade-controls");
let wrongButton = document.getElementById("wrong-answer-button");
let correctButton = document.getElementById("correct-answer-button");

let decks = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{"stored_deck_list":[]}').stored_deck_list;
let selectedDeck = null;
let activeGroup = [];
let waitingQueue = [];
let reviewedCount = 0;
let passedCount = 0;

let renderStep = () => {
  if (activeGroup.length === 0) {
    cardSection.hidden = true;
    completeSection.hidden = false;
    completeHeading.textContent = reviewedCount === 0 ? "All cards studied" : "Session complete";
    completeSummary.textContent =
      "Passed " + passedCount + " · " + reviewedCount + " reviews in " + selectedDeck.deck_title_name + ".";
    return;
  }
  let activeCard = activeGroup[0];
  let now = Date.now();
  let maxIntervalMs = selectedDeck.deck_deadline_time && now < selectedDeck.deck_deadline_time
    ? selectedDeck.deck_deadline_time - now
    : DEFAULT_MAX_INTERVAL_MS;
  let ms = activeCard.card_interval_duration
    ? Math.min(activeCard.card_interval_duration * 2, maxIntervalMs)
    : maxIntervalMs / INITIAL_INTERVAL_DIVISOR;
  let dur = ms < MS_PER_MINUTE
    ? Math.max(1, Math.round(ms / 1000)) + "s"
    : ms < MS_PER_HOUR
      ? Math.round(ms / MS_PER_MINUTE) + "m"
      : ms < 48 * MS_PER_HOUR
        ? ((ms / MS_PER_HOUR) < 10 ? Number((ms / MS_PER_HOUR).toFixed(1)) : Math.round(ms / MS_PER_HOUR)) + "h"
        : ((ms / MS_PER_DAY) < 10 ? Number((ms / MS_PER_DAY).toFixed(1)) : Math.round(ms / MS_PER_DAY)) + "d";
  progressText.textContent =
    passedCount + " passed · " + activeGroup.length + " active · " + waitingQueue.length + " waiting";
  progressBar.max = Math.max(1, passedCount + activeGroup.length + waitingQueue.length);
  progressBar.value = passedCount;
  questionText.textContent = activeCard.card_question_text;
  renderMathInElement(questionText, MATH_RENDER_OPTIONS);
  answerText.textContent = activeCard.card_answer_text;
  renderMathInElement(answerText, MATH_RENDER_OPTIONS);
  wrongButton.textContent = "Fail · Again";
  correctButton.textContent = "Pass · " + dur;
  answerCollapse.hide();
  cardStage.scrollTop = 0;
  showAnswerButton.hidden = false;
  gradeControls.hidden = true;
};

let startStudy = (deck) => {
  selectedDeck = deck;
  decksView.hidden = true;
  studyView.hidden = false;
  cardSection.hidden = false;
  completeSection.hidden = true;
  navDecks.classList.remove("active");
  activeDeckNameEl.textContent = selectedDeck.deck_title_name;
  let nowInit = Date.now();
  let dueCards = [];
  let newCards = [];
  for (let card of selectedDeck.deck_card_list) {
    if (!card.next_study_time) {
      newCards.push(card);
    } else if (nowInit >= card.next_study_time) {
      dueCards.push(card);
    }
  }
  dueCards.sort((a, b) => a.next_study_time - b.next_study_time);
  let studyQueue = dueCards.concat(newCards);
  activeGroup = studyQueue.splice(0, FOCUS_GROUP_SIZE);
  waitingQueue = studyQueue;
  reviewedCount = 0;
  passedCount = 0;
  renderStep();
};

let renderDecks = () => {
  let now = Date.now();
  emptyState.hidden = decks.length > 0;
  tableContainer.hidden = decks.length === 0;
  let totalReady = 0;

  let rows = decks.map((deck) => {
    let dueCards = [];
    let newCards = [];
    let futureCards = [];
    for (let card of deck.deck_card_list) {
      if (!card.next_study_time) {
        newCards.push(card);
      } else if (now < card.next_study_time) {
        futureCards.push(card);
      } else {
        dueCards.push(card);
      }
    }
    futureCards.sort((a, b) => a.next_study_time - b.next_study_time);
    let readyCount = dueCards.length + newCards.length;
    totalReady += readyCount;
    let row = rowTemplate.content.firstElementChild.cloneNode(true);
    let nameCell = row.querySelector("[data-cell-field=deck-name-cell]");
    let studyLink = row.querySelector("[data-cell-field=study-link]");
    nameCell.textContent = deck.deck_title_name;
    let statusLabel = "No cards";
    if (readyCount > 0) {
      statusLabel = readyCount + " ready (" + deck.deck_card_list.length + " total)";
    } else if (deck.deck_card_list.length > 0) {
      statusLabel = "Next · " + new Date(futureCards[0].next_study_time).toLocaleString([], {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });
    }
    row.querySelector("[data-cell-field=next-study-cell]").textContent = statusLabel;
    let deadlineLabel = "No deadline (64d)";
    if (deck.deck_deadline_time) {
      let shortDate = new Date(deck.deck_deadline_time).toLocaleString([], {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });
      if (now < deck.deck_deadline_time) {
        let ms = deck.deck_deadline_time - now;
        let dur = ms < MS_PER_MINUTE
          ? Math.max(1, Math.round(ms / 1000)) + "s"
          : ms < MS_PER_HOUR
            ? Math.round(ms / MS_PER_MINUTE) + "m"
            : ms < 48 * MS_PER_HOUR
              ? ((ms / MS_PER_HOUR) < 10 ? Number((ms / MS_PER_HOUR).toFixed(1)) : Math.round(ms / MS_PER_HOUR)) + "h"
              : ((ms / MS_PER_DAY) < 10 ? Number((ms / MS_PER_DAY).toFixed(1)) : Math.round(ms / MS_PER_DAY)) + "d";
        deadlineLabel = "In " + dur + " (" + shortDate + ")";
      } else {
        deadlineLabel = "Past (" + shortDate + ")";
      }
    }
    row.querySelector("[data-cell-field=time-limit-cell]").textContent = deadlineLabel;
    studyLink.onclick = () => startStudy(deck);
    studyLink.hidden = readyCount === 0;
    return row;
  });

  summaryText.textContent = decks.length + " decks · " + totalReady + " ready";
  tableBody.replaceChildren(...rows);
};

let showDecks = () => {
  studyView.hidden = true;
  decksView.hidden = false;
  navDecks.classList.add("active");
  renderDecks();
};

let gradeStep = (passed) => {
  let activeCard = activeGroup[0];
  let now = Date.now();
  let cardIndex = selectedDeck.deck_card_list.indexOf(activeCard);
  if (passed) {
    let maxIntervalMs = selectedDeck.deck_deadline_time && now < selectedDeck.deck_deadline_time
      ? selectedDeck.deck_deadline_time - now
      : DEFAULT_MAX_INTERVAL_MS;
    let ms = activeCard.card_interval_duration
      ? Math.min(activeCard.card_interval_duration * 2, maxIntervalMs)
      : maxIntervalMs / INITIAL_INTERVAL_DIVISOR;
    selectedDeck.deck_card_list[cardIndex] = { ...activeCard, card_interval_duration: ms, next_study_time: now + ms };
    passedCount += 1;
    activeGroup.shift();
    if (waitingQueue.length > 0) {
      activeGroup.push(waitingQueue.shift());
    }
  } else {
    let resetCard = { ...activeCard, card_interval_duration: null, next_study_time: null };
    selectedDeck.deck_card_list[cardIndex] = resetCard;
    activeGroup.shift();
    activeGroup.push(resetCard);
  }
  reviewedCount += 1;
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ stored_deck_list: decks }));
  renderStep();
};

navDecks.onclick = showDecks;
document.getElementById("study-complete-back").onclick = showDecks;
document.getElementById("deck-import-button").onclick = () => fileInput.click();
document.getElementById("deck-export-button").onclick = () => {
  let objectUrl = URL.createObjectURL(
    new Blob([JSON.stringify({ stored_deck_list: decks }, null, 2)], { type: "application/json" }),
  );
  let link = document.getElementById("deck-export-link");
  link.href = objectUrl;
  link.download = "deck.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
};
fileInput.onchange = async (event) => {
  let file = event.target.files[0];
  event.target.value = "";
  decks = JSON.parse(await file.text()).stored_deck_list;
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ stored_deck_list: decks }));
  showDecks();
};
answerPanel.addEventListener("shown.bs.collapse", () => {
  showAnswerButton.hidden = true;
  gradeControls.hidden = false;
});
answerPanel.addEventListener("hidden.bs.collapse", () => {
  showAnswerButton.hidden = false;
  gradeControls.hidden = true;
});
wrongButton.onclick = () => gradeStep(false);
correctButton.onclick = () => gradeStep(true);

showDecks();

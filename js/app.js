let ONE_MINUTE_TIME = 60000;
let ONE_HOUR_TIME = 3600000;
let ONE_DAY_TIME = 24 * ONE_HOUR_TIME;
let MAX_WAIT_TIME = 1536 * ONE_HOUR_TIME;
let FIRST_TIME_SPLIT = 64;
let ACTIVE_CARD_LIMIT = 3;

let DECK_STORE_KEY = "saved_deck_list";
let THEME_STORE_KEY = "saved_theme_mode";
let DATE_TEXT_RULES = {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
};
let MATH_DRAW_RULES = {
  delimiters: [
    { left: "$$", right: "$$", display: true },
    { left: "$", right: "$", display: false },
  ],
  throwOnError: false,
};

let deckListPage = document.getElementById("deck-list-page");
let studyCardPage = document.getElementById("study-card-page");
let deckListLink = document.getElementById("deck-list-link");
let importDeckButton = document.getElementById("import-deck-button");
let exportDeckButton = document.getElementById("export-deck-button");
let changeThemeButton = document.getElementById("change-theme-button");
let deckTableRows = document.getElementById("deck-table-rows");
let deckRowCopy = document.getElementById("deck-row-copy");
let emptyDeckRowCopy = document.getElementById("empty-deck-row-copy");
let importFileInput = document.getElementById("import-file-input");
let exportFileLink = document.getElementById("export-file-link");

let currentDeckTitle = document.getElementById("current-deck-title");
let studyCountText = document.getElementById("study-count-text");
let cardFrontText = document.getElementById("card-front-text");
let cardBackText = document.getElementById("card-back-text");
let cardBackBox = document.getElementById("card-back-box");
let showBackButton = document.getElementById("show-back-button");
let cardAnswerButtons = document.getElementById("card-answer-buttons");
let failCardButton = document.getElementById("fail-card-button");
let passCardButton = document.getElementById("pass-card-button");

function splitCardGroups(deckCardList, currentTimeNow) {
  let dueCardList = [];
  let newCardList = [];
  let laterCardList = [];
  let mainLoopIndex = 0;
  while (mainLoopIndex < deckCardList.length) {
    let loopCardData = deckCardList[mainLoopIndex];
    if (loopCardData.card_next_time !== null) {
      if (currentTimeNow < loopCardData.card_next_time) {
        laterCardList.push(loopCardData);
      } else {
        dueCardList.push(loopCardData);
      }
    } else {
      newCardList.push(loopCardData);
    }
    mainLoopIndex = mainLoopIndex + 1;
  }
  function sortNextTime(firstSortCard, secondSortCard) {
    return firstSortCard.card_next_time - secondSortCard.card_next_time;
  }
  dueCardList.sort(sortNextTime);
  laterCardList.sort(sortNextTime);
  return { dueCardList: dueCardList, newCardList: newCardList, laterCardList: laterCardList };
}

function findWaitTime(targetDeckData, targetCardData, currentTimeNow) {
  let maxWaitTime = MAX_WAIT_TIME;
  if (targetDeckData.deck_end_time !== null && currentTimeNow < targetDeckData.deck_end_time) {
    maxWaitTime = targetDeckData.deck_end_time - currentTimeNow;
  }
  if (targetCardData.card_wait_time !== null && targetCardData.card_wait_time > 0) {
    return Math.min(targetCardData.card_wait_time * 2, maxWaitTime);
  }
  return maxWaitTime / FIRST_TIME_SPLIT;
}

function makeUnitText(rawNumberValue, shortUnitText) {
  let shortNumberValue;
  if (rawNumberValue < 10) {
    shortNumberValue = Number(rawNumberValue.toFixed(1));
  } else {
    shortNumberValue = Math.round(rawNumberValue);
  }
  return shortNumberValue + shortUnitText;
}

function makeTimeText(timeValue, allowZero) {
  let safeTime = Math.max(0, timeValue);
  let totalSeconds = Math.round(safeTime / 1000);
  if (safeTime < ONE_MINUTE_TIME && totalSeconds < 60) {
    if (!allowZero && totalSeconds === 0) {
      return "1s";
    }
    return totalSeconds + "s";
  }
  let totalMinutes = Math.round(safeTime / ONE_MINUTE_TIME);
  if (safeTime < ONE_HOUR_TIME && totalMinutes < 60) {
    return totalMinutes + "m";
  }
  if (safeTime < 48 * ONE_HOUR_TIME) {
    return makeUnitText(safeTime / ONE_HOUR_TIME, "h");
  }
  return makeUnitText(safeTime / ONE_DAY_TIME, "d");
}

function readStoredValue(storeKey) {
  try {
    return localStorage.getItem(storeKey);
  } catch (storageError) {
    return null;
  }
}

function writeStoredValue(storeKey, storeValue) {
  try {
    localStorage.setItem(storeKey, storeValue);
    return true;
  } catch (storageError) {
    if (!hasWarnedStorage) {
      hasWarnedStorage = true;
      alert("Could not save changes to browser storage.");
    }
    return false;
  }
}

function hideCardBack() {
  cardBackText.textContent = "";
  if (typeof bootstrap !== "undefined") {
    bootstrap.Collapse.getOrCreateInstance(cardBackBox, { toggle: false }).hide();
  }
}

function applyOutlineTheme(targetElement) {
  if (document.documentElement.dataset.bsTheme === "dark") {
    targetElement.classList.remove("btn-outline-dark");
    targetElement.classList.add("btn-outline-light");
  } else {
    targetElement.classList.remove("btn-outline-light");
    targetElement.classList.add("btn-outline-dark");
  }
}

function saveDeckList() {
  writeStoredValue(DECK_STORE_KEY, JSON.stringify({ saved_deck_list: allDeckList }));
}

function setBackState(isBackNowOpen) {
  failCardButton.disabled = !isBackNowOpen;
  passCardButton.disabled = !isBackNowOpen;
  cardAnswerButtons.hidden = !isBackNowOpen;
  if (isBackNowOpen) {
    showBackButton.classList.remove("btn-primary");
    applyOutlineTheme(showBackButton);
    showBackButton.textContent = "Hide answer";
  } else {
    showBackButton.classList.remove("btn-outline-dark");
    showBackButton.classList.remove("btn-outline-light");
    showBackButton.classList.add("btn-primary");
    showBackButton.textContent = "Show answer";
  }
}

function setThemeMode(shouldSwitchTheme) {
  let nextThemeMode;
  if (shouldSwitchTheme) {
    if (document.documentElement.dataset.bsTheme === "dark") {
      nextThemeMode = "light";
    } else {
      nextThemeMode = "dark";
    }
    writeStoredValue(THEME_STORE_KEY, nextThemeMode);
  } else {
    if (readStoredValue(THEME_STORE_KEY) === "dark") {
      nextThemeMode = "dark";
    } else {
      nextThemeMode = "light";
    }
  }
  document.documentElement.dataset.bsTheme = nextThemeMode;
  let themeColorMeta = document.querySelector("meta[name=theme-color]");
  if (nextThemeMode === "dark") {
    changeThemeButton.textContent = "Light";
    changeThemeButton.setAttribute("aria-label", "Switch to light theme");
    if (themeColorMeta) {
      themeColorMeta.setAttribute("content", themeColorMeta.dataset.darkColor);
    }
  } else {
    changeThemeButton.textContent = "Dark";
    changeThemeButton.setAttribute("aria-label", "Switch to dark theme");
    if (themeColorMeta) {
      themeColorMeta.setAttribute("content", themeColorMeta.dataset.lightColor);
    }
  }
  applyOutlineTheme(importDeckButton);
  applyOutlineTheme(exportDeckButton);
  applyOutlineTheme(changeThemeButton);
  if (!cardAnswerButtons.hidden) {
    applyOutlineTheme(showBackButton);
  }
  if (!studyCardPage.hidden) {
    applyOutlineTheme(deckListLink);
  }
}

function showCurrentCard() {
  if (activeCardList.length === 0) {
    showDeckList();
    return;
  }
  let currentCardData = activeCardList[0];
  let waitTimeText = makeTimeText(findWaitTime(currentDeckData, currentCardData, Date.now()), false);
  hideCardBack();
  setBackState(false);
  studyCountText.textContent =
    passedCardCount + " done, " + activeCardList.length + " active, and " + nextCardList.length + " left";
  cardFrontText.textContent = currentCardData.card_front_text;
  if (typeof renderMathInElement === "function") {
    renderMathInElement(cardFrontText, MATH_DRAW_RULES);
  }
  failCardButton.textContent = "Fail";
  passCardButton.textContent = "Pass " + waitTimeText;
  window.scrollTo(0, 0);
}

function showDeckList() {
  let wasStudying = !studyCardPage.hidden;
  studyCardPage.hidden = true;
  deckListPage.hidden = false;
  hideCardBack();
  setBackState(false);
  currentDeckData = null;
  activeCardList = [];
  nextCardList = [];
  passedCardCount = 0;
  deckListLink.classList.remove("btn-outline-dark");
  deckListLink.classList.remove("btn-outline-light");
  deckListLink.classList.add("btn-primary");
  deckListLink.setAttribute("aria-current", "page");
  let currentTimeNow = Date.now();
  exportDeckButton.disabled = allDeckList.length === 0;
  deckTableRows.replaceChildren();
  if (allDeckList.length === 0) {
    deckTableRows.appendChild(emptyDeckRowCopy.content.firstElementChild.cloneNode(true));
  }
  let mainLoopIndex = 0;
  while (mainLoopIndex < allDeckList.length) {
    let loopDeckData = allDeckList[mainLoopIndex];
    let deckNameText = loopDeckData.deck_name_text;
    let allCardCount = loopDeckData.deck_card_list.length;
    let splitCardLists = splitCardGroups(loopDeckData.deck_card_list, currentTimeNow);
    let readyCardCount = splitCardLists.dueCardList.length + splitCardLists.newCardList.length;
    let deckStatusText = "No cards";
    if (0 < readyCardCount) {
      deckStatusText = readyCardCount + " ready of " + allCardCount;
    } else if (0 < allCardCount) {
      deckStatusText =
        "Next " + new Date(splitCardLists.laterCardList[0].card_next_time).toLocaleString([], DATE_TEXT_RULES);
    }
    let deckLimitText = "None";
    if (loopDeckData.deck_end_time !== null) {
      if (currentTimeNow < loopDeckData.deck_end_time) {
        deckLimitText = makeTimeText(loopDeckData.deck_end_time - currentTimeNow, false) + " left";
      } else {
        deckLimitText = "Past (" + makeTimeText(currentTimeNow - loopDeckData.deck_end_time, true) + ")";
      }
    }
    let deckTableRow = deckRowCopy.content.firstElementChild.cloneNode(true);
    let openDeckButton = deckTableRow.querySelector("[data-cell-name=open-deck-button]");
    let deckLimitMobile = deckTableRow.querySelector("[data-cell-name=deck-limit-mobile]");
    deckTableRow.querySelector("[data-cell-name=deck-title-text]").textContent = deckNameText;
    deckTableRow.querySelector("[data-cell-name=deck-status-mobile]").textContent = deckStatusText;
    if (deckLimitText === "None") {
      deckLimitMobile.hidden = true;
      deckLimitMobile.textContent = "";
    } else if (deckLimitText.indexOf("Past ") === 0) {
      deckLimitMobile.hidden = false;
      deckLimitMobile.textContent = deckLimitText;
    } else {
      deckLimitMobile.hidden = false;
      deckLimitMobile.textContent = "End date " + deckLimitText;
    }
    deckTableRow.querySelector("[data-cell-name=deck-status-cell]").textContent = deckStatusText;
    deckTableRow.querySelector("[data-cell-name=deck-limit-cell]").textContent = deckLimitText;
    openDeckButton.setAttribute("aria-label", "Study " + deckNameText);
    openDeckButton.onclick = function() {
      currentDeckData = loopDeckData;
      deckListPage.hidden = true;
      studyCardPage.hidden = false;
      deckListLink.classList.remove("btn-primary");
      applyOutlineTheme(deckListLink);
      deckListLink.removeAttribute("aria-current");
      currentDeckTitle.textContent = deckNameText;
      let studyCardLists = splitCardGroups(currentDeckData.deck_card_list, Date.now());
      let readyCardList = studyCardLists.dueCardList.concat(studyCardLists.newCardList);
      activeCardList = readyCardList.splice(0, ACTIVE_CARD_LIMIT);
      nextCardList = readyCardList;
      passedCardCount = 0;
      showCurrentCard();
      currentDeckTitle.focus();
    };
    openDeckButton.hidden = readyCardCount === 0;
    deckTableRows.appendChild(deckTableRow);
    mainLoopIndex = mainLoopIndex + 1;
  }
  if (wasStudying) {
    deckListLink.focus();
  }
}

function markCardResult(isCardPassed) {
  let currentCardData = activeCardList[0];
  let currentTimeNow = Date.now();
  activeCardList.shift();
  if (isCardPassed) {
    let nextWaitTime = findWaitTime(currentDeckData, currentCardData, currentTimeNow);
    currentCardData.card_wait_time = nextWaitTime;
    currentCardData.card_next_time = currentTimeNow + nextWaitTime;
    passedCardCount = passedCardCount + 1;
    if (0 < nextCardList.length) {
      activeCardList.push(nextCardList.shift());
    }
  } else {
    currentCardData.card_wait_time = null;
    currentCardData.card_next_time = null;
    activeCardList.push(currentCardData);
  }
  saveDeckList();
  showCurrentCard();
  if (activeCardList.length > 0) {
    showBackButton.focus();
  }
}

let allDeckList = [];
let savedDeckText = readStoredValue(DECK_STORE_KEY);
if (savedDeckText) {
  allDeckList = JSON.parse(savedDeckText).saved_deck_list;
}
let currentDeckData = null;
let activeCardList = [];
let nextCardList = [];
let passedCardCount = 0;
let hasWarnedStorage = false;

setThemeMode(false);

deckListLink.onclick = showDeckList;
importDeckButton.onclick = function() {
  importFileInput.click();
};
exportDeckButton.onclick = function() {
  let blobFileUrl = URL.createObjectURL(
    new Blob([JSON.stringify({ saved_deck_list: allDeckList }, null, 2)], { type: "application/json" })
  );
  exportFileLink.href = blobFileUrl;
  exportFileLink.click();
  setTimeout(function() {
    URL.revokeObjectURL(blobFileUrl);
  }, 10000);
};
changeThemeButton.onclick = function() {
  setThemeMode(true);
};
importFileInput.onchange = function(filePickEvent) {
  let pickedDeckFile = filePickEvent.target.files[0];
  filePickEvent.target.value = "";
  if (!pickedDeckFile) {
    return;
  }
  pickedDeckFile.text().then(function(loadedFileText) {
    allDeckList = JSON.parse(loadedFileText).saved_deck_list;
    saveDeckList();
    showDeckList();
  }).catch(function() {
    alert("Could not read the selected file.");
  });
};
cardBackBox.addEventListener("show.bs.collapse", function(collapseEvent) {
  if (!studyCardPage.hidden && 0 < activeCardList.length) {
    cardBackText.textContent = activeCardList[0].card_back_text;
    if (typeof renderMathInElement === "function") {
      renderMathInElement(cardBackText, MATH_DRAW_RULES);
    }
    setBackState(true);
    return;
  }
  collapseEvent.preventDefault();
});
cardBackBox.addEventListener("shown.bs.collapse", function() {
  if (cardAnswerButtons.hidden) {
    hideCardBack();
  }
});
cardBackBox.addEventListener("hide.bs.collapse", function() {
  setBackState(false);
});
cardBackBox.addEventListener("hidden.bs.collapse", function() {
  cardBackText.textContent = "";
});
failCardButton.onclick = function() {
  markCardResult(false);
};
passCardButton.onclick = function() {
  markCardResult(true);
};

showDeckList();

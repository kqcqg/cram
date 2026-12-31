function hideCardBack() {
  cardBackText.textContent = "";
  if (typeof bootstrap !== "undefined") {
    bootstrap.Collapse.getOrCreateInstance(cardBackBox, { toggle: false }).hide();
    bootstrap.Collapse.getOrCreateInstance(cardAnswerButtons, { toggle: false }).hide();
  }
}

function setBackState(isBackOpen) {
  failCardButton.disabled = !isBackOpen;
  passCardButton.disabled = !isBackOpen;
  if (isBackOpen) {
    showBackButton.classList.remove("btn-primary");
    showBackButton.classList.remove("fw-semibold");
    showBackButton.classList.add("btn-outline-secondary");
    showBackButton.textContent = "Hide answer";
  } else {
    showBackButton.classList.remove("btn-outline-secondary");
    showBackButton.classList.add("btn-primary");
    showBackButton.classList.add("fw-semibold");
    showBackButton.textContent = "Show answer";
  }
}

function renderCardText(cardTextBox, cardRawText) {
  cardTextBox.textContent = cardRawText;
  if (typeof renderMathInElement === "function") {
    renderMathInElement(cardTextBox, MATH_DRAW_RULES);
  }
}

function startStudySession(targetDeckData) {
  activeStudyState = createStudySession(targetDeckData, Date.now());
  if (typeof bootstrap !== "undefined") {
    bootstrap.Tab.getOrCreateInstance(studyTabTrigger).show();
  }
  currentDeckTitle.textContent = targetDeckData.deck_name_text;
  showCurrentCard();
  currentDeckTitle.focus();
}

function showCurrentCard() {
  if (!activeStudyState || activeStudyState.activeCardList.length === 0) {
    showDeckList();
    return;
  }
  let currentCardData = activeStudyState.activeCardList[0];
  let waitTimeText = makeTimeText(findWaitTime(activeStudyState.currentDeckData, currentCardData, Date.now()), false);
  hideCardBack();
  setBackState(false);
  studyCountText.textContent = makeCountText(
    activeStudyState.passedCardCount,
    activeStudyState.activeCardList.length,
    activeStudyState.nextCardList.length
  );
  renderCardText(cardFrontText, currentCardData.card_front_text);
  failCardButton.textContent = "Fail";
  passCardButton.textContent = "Pass " + waitTimeText;
  window.scrollTo(0, 0);
}

function markCardResult(isCardPassed) {
  applyCardResult(activeStudyState, isCardPassed, Date.now());
  saveDeckList(allDeckList);
  showCurrentCard();
  if (activeStudyState && activeStudyState.activeCardList.length > 0) {
    showBackButton.focus();
  }
}

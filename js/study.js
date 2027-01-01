function hideCardBack() {
  cardBackText.textContent = "";
  if (typeof bootstrap !== "undefined") {
    bootstrap.Collapse.getOrCreateInstance(cardBackBox, { toggle: false }).hide();
  }
}

function setBackState(isBackOpen) {
  failCardButton.disabled = !isBackOpen;
  passCardButton.disabled = !isBackOpen;
  if (typeof bootstrap !== "undefined") {
    let answerCollapseBox = bootstrap.Collapse.getOrCreateInstance(cardAnswerButtons, { toggle: false });
    if (isBackOpen) {
      answerCollapseBox.show();
    } else {
      answerCollapseBox.hide();
    }
  }
  if (isBackOpen) {
    showBackButton.classList.remove("btn-primary");
    showBackButton.classList.add("btn-outline-secondary");
    showBackButton.textContent = "Hide answer";
  } else {
    showBackButton.classList.remove("btn-outline-secondary");
    showBackButton.classList.add("btn-primary");
    showBackButton.textContent = "Show answer";
  }
}

function renderCardText(cardTextBox, cardRawText) {
  cardTextBox.textContent = cardRawText;
  if (typeof renderMathInElement === "function") {
    renderMathInElement(cardTextBox, MATH_DRAW_RULES);
  }
  let cardNodeList = Array.from(cardTextBox.childNodes);
  for (let nodeIndexNumber = 0; nodeIndexNumber < cardNodeList.length; nodeIndexNumber++) {
    let cardChildNode = cardNodeList[nodeIndexNumber];
    if (cardChildNode.nodeType !== Node.TEXT_NODE || !cardChildNode.nodeValue.includes("\n")) {
      continue;
    }
    let nodeLineList = cardChildNode.nodeValue.split("\n");
    let linePartGroup = document.createDocumentFragment();
    for (let lineIndexNumber = 0; lineIndexNumber < nodeLineList.length; lineIndexNumber++) {
      if (lineIndexNumber > 0) {
        linePartGroup.appendChild(document.createElement("br"));
      }
      linePartGroup.appendChild(document.createTextNode(nodeLineList[lineIndexNumber]));
    }
    cardTextBox.replaceChild(linePartGroup, cardChildNode);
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
  let currentTimeNow = Date.now();
  let currentCardData = activeStudyState.activeCardList[0];
  let waitTimeText = makeTimeText(findWaitTime(activeStudyState.currentDeckData, currentCardData, currentTimeNow), false);
  let deckLimitText = makeLimitText(activeStudyState.currentDeckData, currentTimeNow);
  let limitLineText = deckLimitText === "None" ? "No end date" : "End date " + deckLimitText;
  hideCardBack();
  setBackState(false);
  studyCountText.textContent = makeCountText(
    activeStudyState.passedCardCount,
    activeStudyState.activeCardList.length,
    activeStudyState.nextCardList.length
  );
  studyLimitText.textContent = limitLineText;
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

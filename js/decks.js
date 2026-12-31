function showDeckList() {
  let wasInStudy = studyCardPage.classList.contains("active");
  if (typeof bootstrap !== "undefined") {
    bootstrap.Tab.getOrCreateInstance(deckListLink).show();
  }
  hideCardBack();
  setBackState(false);
  activeStudyState = null;
  let currentTimeNow = Date.now();
  exportDeckButton.disabled = allDeckList.length === 0;
  deckTableRows.replaceChildren();
  if (allDeckList.length === 0) {
    deckTableRows.appendChild(emptyRowCopy.content.firstElementChild.cloneNode(true));
  }
  let mainLoopIndex = 0;
  while (mainLoopIndex < allDeckList.length) {
    let loopDeckData = allDeckList[mainLoopIndex];
    let deckNameText = loopDeckData.deck_name_text;
    let splitCardLists = splitCardGroups(loopDeckData.deck_card_list, currentTimeNow);
    let readyCardCount = splitCardLists.dueCardList.length + splitCardLists.newCardList.length;
    let deckStatusText = makeStatusText(loopDeckData, splitCardLists);
    let deckLimitText = makeLimitText(loopDeckData, currentTimeNow);
    let mobileLimitText = makePhoneLimit(deckLimitText);
    let deckTableRow = deckRowCopy.content.firstElementChild.cloneNode(true);
    let openDeckButton = deckTableRow.querySelector("[data-cell-name=open-deck-button]");
    let deckLimitMobile = deckTableRow.querySelector("[data-cell-name=phone-limit-text]");
    deckTableRow.querySelector("[data-cell-name=deck-title-text]").textContent = deckNameText;
    deckTableRow.querySelector("[data-cell-name=phone-status-text]").textContent = deckStatusText;
    deckLimitMobile.hidden = mobileLimitText === "";
    deckLimitMobile.textContent = mobileLimitText;
    deckTableRow.querySelector("[data-cell-name=deck-status-cell]").textContent = deckStatusText;
    deckTableRow.querySelector("[data-cell-name=deck-limit-cell]").textContent = deckLimitText;
    openDeckButton.setAttribute("aria-label", "Study " + deckNameText);
    openDeckButton.onclick = function() {
      startStudySession(loopDeckData);
    };
    openDeckButton.hidden = readyCardCount === 0;
    deckTableRows.appendChild(deckTableRow);
    mainLoopIndex = mainLoopIndex + 1;
  }
  if (wasInStudy) {
    deckListLink.focus();
  }
}

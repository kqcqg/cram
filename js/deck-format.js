function makeStatusText(targetDeckData, splitCardLists) {
  let allCardCount = targetDeckData.deck_card_list.length;
  let readyCardCount = splitCardLists.dueCardList.length + splitCardLists.newCardList.length;
  if (0 < readyCardCount) {
    return readyCardCount + " ready of " + allCardCount;
  }
  if (0 < allCardCount) {
    return "Next " + new Date(splitCardLists.laterCardList[0].card_next_time).toLocaleString([], DATE_TEXT_RULES);
  }
  return "No cards";
}

function makeLimitText(targetDeckData, currentTimeNow) {
  if (targetDeckData.deck_end_time === null) {
    return "None";
  }
  if (currentTimeNow < targetDeckData.deck_end_time) {
    return makeTimeText(targetDeckData.deck_end_time - currentTimeNow, false) + " left";
  }
  return "Past " + makeTimeText(currentTimeNow - targetDeckData.deck_end_time, true);
}

function makePhoneLimit(deckLimitText) {
  if (deckLimitText === "None") {
    return "";
  }
  if (deckLimitText.indexOf("Past ") === 0) {
    return deckLimitText;
  }
  return "End date " + deckLimitText;
}

function makeCountText(passedCardCount, activeCardCount, nextCardCount) {
  return passedCardCount + " done and " + activeCardCount + " now and " + nextCardCount + " left";
}

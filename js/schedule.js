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

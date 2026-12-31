function createStudySession(targetDeckData, currentTimeNow) {
  let studyCardLists = splitCardGroups(targetDeckData.deck_card_list, currentTimeNow);
  let readyCardList = studyCardLists.dueCardList.concat(studyCardLists.newCardList);
  return {
    currentDeckData: targetDeckData,
    activeCardList: readyCardList.splice(0, ACTIVE_CARD_LIMIT),
    nextCardList: readyCardList,
    passedCardCount: 0,
  };
}

function applyCardResult(studySessionState, isCardPassed, currentTimeNow) {
  let currentCardData = studySessionState.activeCardList[0];
  studySessionState.activeCardList.shift();
  if (isCardPassed) {
    let nextWaitTime = findWaitTime(studySessionState.currentDeckData, currentCardData, currentTimeNow);
    currentCardData.card_wait_time = nextWaitTime;
    currentCardData.card_next_time = currentTimeNow + nextWaitTime;
    studySessionState.passedCardCount = studySessionState.passedCardCount + 1;
    if (0 < studySessionState.nextCardList.length) {
      studySessionState.activeCardList.push(studySessionState.nextCardList.shift());
    }
  } else {
    currentCardData.card_wait_time = null;
    currentCardData.card_next_time = null;
    studySessionState.activeCardList.push(currentCardData);
  }
  return studySessionState;
}

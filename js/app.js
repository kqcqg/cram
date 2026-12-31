let studyCardPage = document.getElementById("study-card-page");
let deckListLink = document.getElementById("show-deck-list");
let studyTabTrigger = document.getElementById("open-study-page");
let importDeckButton = document.getElementById("import-deck-button");
let exportDeckButton = document.getElementById("export-deck-button");
let changeThemeButton = document.getElementById("change-theme-button");
let deckTableRows = document.getElementById("deck-table-rows");
let deckRowCopy = document.getElementById("deck-row-copy");
let emptyRowCopy = document.getElementById("empty-row-copy");
let importFileInput = document.getElementById("import-file-input");
let exportFileLink = document.getElementById("export-file-link");
let errorToastBox = document.getElementById("error-toast-box");
let errorToastText = document.getElementById("error-toast-text");
let cloudSyncModal = document.getElementById("cloud-sync-modal");
let syncClashModal = document.getElementById("sync-clash-modal");
let signInBox = document.getElementById("sign-in-box");
let cloudSyncBox = document.getElementById("cloud-sync-box");
let userEmailInput = document.getElementById("user-email-input");
let userSecretInput = document.getElementById("user-secret-input");
let signInButton = document.getElementById("sign-in-button");
let signUpButton = document.getElementById("sign-up-button");
let userEmailText = document.getElementById("user-email-text");
let keepLocalButton = document.getElementById("keep-local-button");
let keepCloudButton = document.getElementById("keep-cloud-button");
let signOutButton = document.getElementById("sign-out-button");
let syncStatusText = document.getElementById("sync-status-text");

let currentDeckTitle = document.getElementById("current-deck-title");
let studyCountText = document.getElementById("study-count-text");
let studyLimitText = document.getElementById("study-limit-text");
let cardFrontText = document.getElementById("card-front-text");
let cardBackText = document.getElementById("card-back-text");
let cardBackBox = document.getElementById("card-back-box");
let cardAnswerButtons = document.getElementById("card-answer-buttons");
let showBackButton = document.getElementById("show-back-button");
let failCardButton = document.getElementById("fail-card-button");
let passCardButton = document.getElementById("pass-card-button");

let allDeckList = loadDeckList();
let activeStudyState = null;

function exportDeckList() {
  let blobFileUrl = URL.createObjectURL(
    new Blob([JSON.stringify({ saved_deck_list: allDeckList }, null, 2)], { type: "application/json" })
  );
  exportFileLink.href = blobFileUrl;
  exportFileLink.click();
  setTimeout(function() {
    URL.revokeObjectURL(blobFileUrl);
  }, 10000);
}

function importDeckFile(filePickEvent) {
  let pickedDeckFile = filePickEvent.target.files[0];
  filePickEvent.target.value = "";
  if (!pickedDeckFile) {
    return;
  }
  pickedDeckFile.text().catch(function() {
    showErrorToast("Cannot read file");
    return null;
  }).then(function(loadedFileText) {
    if (loadedFileText === null) {
      return;
    }
    allDeckList = JSON.parse(loadedFileText).saved_deck_list;
    saveDeckList(allDeckList);
    showDeckList();
  });
}

setThemeMode(false);

deckListLink.addEventListener("shown.bs.tab", showDeckList);
importDeckButton.onclick = function() {
  importFileInput.click();
};
exportDeckButton.onclick = exportDeckList;
changeThemeButton.onclick = function() {
  setThemeMode(true);
};
importFileInput.onchange = importDeckFile;
cardBackBox.addEventListener("show.bs.collapse", function(collapseEvent) {
  if (studyCardPage.classList.contains("active") && activeStudyState && 0 < activeStudyState.activeCardList.length) {
    renderCardText(cardBackText, activeStudyState.activeCardList[0].card_back_text);
    setBackState(true);
    return;
  }
  collapseEvent.preventDefault();
});
cardBackBox.addEventListener("shown.bs.collapse", function() {
  if (failCardButton.disabled) {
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
signInButton.onclick = signInUser;
signUpButton.onclick = signUpUser;
keepLocalButton.onclick = keepLocalData;
keepCloudButton.onclick = keepCloudData;
signOutButton.onclick = signOutUser;

showDeckList();
startCloudSync();

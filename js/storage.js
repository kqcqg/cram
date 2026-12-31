let hasWarnedStorage = false;

function showErrorToast(errorToastMessage) {
  if (typeof errorToastBox !== "undefined" && typeof errorToastText !== "undefined" && typeof bootstrap !== "undefined") {
    errorToastText.textContent = errorToastMessage;
    bootstrap.Toast.getOrCreateInstance(errorToastBox).show();
  }
}

function readStoredValue(storeItemKey) {
  try {
    return localStorage.getItem(storeItemKey);
  } catch (storeWriteError) {
    return null;
  }
}

function writeStoredValue(storeItemKey, storeItemValue) {
  try {
    localStorage.setItem(storeItemKey, storeItemValue);
    return true;
  } catch (storeWriteError) {
    if (!hasWarnedStorage) {
      hasWarnedStorage = true;
      showErrorToast("Cannot save data");
    }
    return false;
  }
}

function loadDeckList() {
  let savedDeckText = readStoredValue(DECK_STORE_KEY);
  if (savedDeckText) {
    return JSON.parse(savedDeckText).saved_deck_list;
  }
  return [];
}

function readDeckTime() {
  let savedTimeText = readStoredValue(DECK_TIME_KEY);
  if (savedTimeText) {
    return Number(savedTimeText);
  }
  return 0;
}

function saveDeckTime(nextDeckTime) {
  return writeStoredValue(DECK_TIME_KEY, String(nextDeckTime));
}

function readSyncTime() {
  let savedTimeText = readStoredValue(SYNC_TIME_KEY);
  if (savedTimeText) {
    return Number(savedTimeText);
  }
  return 0;
}

function saveSyncTime(nextSyncTime) {
  return writeStoredValue(SYNC_TIME_KEY, String(nextSyncTime));
}

function saveDeckList(allDeckItems, skipCloudPush) {
  let didSaveNow = writeStoredValue(DECK_STORE_KEY, JSON.stringify({ saved_deck_list: allDeckItems }));
  if (didSaveNow && !skipCloudPush) {
    saveDeckTime(Date.now());
    if (typeof queueCloudPush === "function") {
      queueCloudPush();
    }
  }
  return didSaveNow;
}

function readThemeMode() {
  if (readStoredValue(THEME_STORE_KEY) === "dark") {
    return "dark";
  }
  return "light";
}

function saveThemeMode(nextThemeName) {
  return writeStoredValue(THEME_STORE_KEY, nextThemeName);
}

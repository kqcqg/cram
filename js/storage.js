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

function saveDeckList(allDeckItems) {
  return writeStoredValue(DECK_STORE_KEY, JSON.stringify({ saved_deck_list: allDeckItems }));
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

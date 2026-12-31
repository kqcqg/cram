let cloudDataClient = null;
let cloudUserData = null;
let cloudTimerId = null;
let cloudRowData = null;
let hasSyncClash = false;

function openCloudClient() {
  if (!cloudDataClient && typeof supabase !== "undefined") {
    cloudDataClient = supabase.createClient(CLOUD_SITE_URL, CLOUD_SITE_KEY);
  }
  return cloudDataClient;
}

function setSyncStatus(nextStatusText) {
  if (typeof syncStatusText !== "undefined") {
    syncStatusText.textContent = nextStatusText;
  }
}

function showClashModal() {
  if (typeof cloudSyncModal !== "undefined" && typeof bootstrap !== "undefined") {
    bootstrap.Modal.getOrCreateInstance(cloudSyncModal).hide();
  }
  if (typeof syncClashModal !== "undefined" && typeof bootstrap !== "undefined") {
    bootstrap.Modal.getOrCreateInstance(syncClashModal).show();
  }
}

function hideClashModal() {
  if (typeof syncClashModal !== "undefined" && typeof bootstrap !== "undefined") {
    bootstrap.Modal.getOrCreateInstance(syncClashModal).hide();
  }
}

function updateCloudView() {
  let hasUserNow = cloudUserData !== null;
  signInBox.hidden = hasUserNow;
  cloudSyncBox.hidden = !hasUserNow;
  if (hasUserNow) {
    userEmailText.textContent = cloudUserData.email;
  } else {
    userEmailText.textContent = "";
  }
}

function applyCloudData(nextDeckList, nextCloudTime) {
  allDeckList = nextDeckList;
  saveDeckList(allDeckList, true);
  saveDeckTime(nextCloudTime);
  saveSyncTime(nextCloudTime);
  cloudRowData = null;
  hasSyncClash = false;
  showDeckList();
  updateCloudView();
  hideClashModal();
  setSyncStatus("Synced");
}

function queueCloudPush() {
  if (!cloudUserData || hasSyncClash) {
    return;
  }
  if (cloudTimerId !== null) {
    clearTimeout(cloudTimerId);
  }
  cloudTimerId = setTimeout(function() {
    cloudTimerId = null;
    pushCloudData();
  }, 1000);
}

async function startCloudSync() {
  let activeCloudClient = openCloudClient();
  if (!activeCloudClient) {
    return;
  }
  let sessionReplyData = await activeCloudClient.auth.getSession();
  if (sessionReplyData.data && sessionReplyData.data.session) {
    cloudUserData = sessionReplyData.data.session.user;
  } else {
    cloudUserData = null;
  }
  updateCloudView();
  if (cloudUserData) {
    await checkCloudSync();
  }
}

async function signInUser() {
  let activeCloudClient = openCloudClient();
  if (!activeCloudClient) {
    showErrorToast("Sync not ready");
    return;
  }
  let userEmailValue = userEmailInput.value.trim();
  let userSecretValue = userSecretInput.value;
  if (!userEmailValue || !userSecretValue) {
    setSyncStatus("Enter both fields");
    return;
  }
  setSyncStatus("Signing in");
  let loginReplyData = await activeCloudClient.auth.signInWithPassword({
    email: userEmailValue,
    password: userSecretValue,
  });
  if (loginReplyData.error) {
    setSyncStatus("Sign in failed");
    return;
  }
  cloudUserData = loginReplyData.data.user;
  userSecretInput.value = "";
  updateCloudView();
  await checkCloudSync();
}

async function signUpUser() {
  let activeCloudClient = openCloudClient();
  if (!activeCloudClient) {
    showErrorToast("Sync not ready");
    return;
  }
  let userEmailValue = userEmailInput.value.trim();
  let userSecretValue = userSecretInput.value;
  if (!userEmailValue || !userSecretValue) {
    setSyncStatus("Enter both fields");
    return;
  }
  setSyncStatus("Signing up");
  let loginReplyData = await activeCloudClient.auth.signUp({
    email: userEmailValue,
    password: userSecretValue,
    options: {
      emailRedirectTo: window.location.href.split("#")[0],
    },
  });
  if (loginReplyData.error) {
    setSyncStatus("Sign up failed");
    return;
  }
  if (loginReplyData.data.session) {
    cloudUserData = loginReplyData.data.user;
    userSecretInput.value = "";
    updateCloudView();
    await checkCloudSync();
    return;
  }
  setSyncStatus("Check email link");
}

async function signOutUser() {
  let activeCloudClient = openCloudClient();
  if (!activeCloudClient) {
    return;
  }
  if (cloudTimerId !== null) {
    clearTimeout(cloudTimerId);
    cloudTimerId = null;
  }
  await activeCloudClient.auth.signOut();
  cloudUserData = null;
  cloudRowData = null;
  hasSyncClash = false;
  hideClashModal();
  setSyncStatus("Signed out");
  updateCloudView();
}

async function writeCloudData() {
  let activeCloudClient = openCloudClient();
  if (!activeCloudClient || !cloudUserData) {
    return;
  }
  setSyncStatus("Saving cloud");
  let nextSaveTime = Date.now();
  let saveReplyData = await activeCloudClient.from(CLOUD_TABLE_NAME).upsert({
    user_id: cloudUserData.id,
    saved_deck_list: allDeckList,
    updated_at: new Date(nextSaveTime).toISOString(),
  });
  if (saveReplyData.error) {
    setSyncStatus("Save failed");
    return;
  }
  saveDeckTime(nextSaveTime);
  saveSyncTime(nextSaveTime);
  cloudRowData = null;
  hasSyncClash = false;
  updateCloudView();
  hideClashModal();
  setSyncStatus("Synced");
}

async function pushCloudData() {
  let activeCloudClient = openCloudClient();
  if (!activeCloudClient || !cloudUserData || hasSyncClash) {
    return;
  }
  let loadReplyData = await activeCloudClient
    .from(CLOUD_TABLE_NAME)
    .select("saved_deck_list, updated_at")
    .eq("user_id", cloudUserData.id)
    .maybeSingle();
  if (loadReplyData.error) {
    setSyncStatus("Sync failed");
    return;
  }
  let lastSyncTime = readSyncTime();
  if (loadReplyData.data && Date.parse(loadReplyData.data.updated_at) > lastSyncTime) {
    cloudRowData = loadReplyData.data;
    hasSyncClash = true;
    setSyncStatus("Sync conflict");
    showClashModal();
    return;
  }
  await writeCloudData();
}

async function checkCloudSync() {
  let activeCloudClient = openCloudClient();
  if (!activeCloudClient || !cloudUserData) {
    return;
  }
  setSyncStatus("Checking cloud");
  let loadReplyData = await activeCloudClient
    .from(CLOUD_TABLE_NAME)
    .select("saved_deck_list, updated_at")
    .eq("user_id", cloudUserData.id)
    .maybeSingle();
  if (loadReplyData.error) {
    setSyncStatus("Sync failed");
    return;
  }
  let localEditTime = readDeckTime();
  let lastSyncTime = readSyncTime();
  if (!loadReplyData.data) {
    if (0 < allDeckList.length) {
      await writeCloudData();
      return;
    }
    setSyncStatus("Synced");
    return;
  }
  let cloudEditTime = Date.parse(loadReplyData.data.updated_at);
  let hasLocalEdit = localEditTime > lastSyncTime && 0 < allDeckList.length;
  let hasCloudEdit = cloudEditTime > lastSyncTime;
  if (hasLocalEdit && hasCloudEdit) {
    cloudRowData = loadReplyData.data;
    hasSyncClash = true;
    setSyncStatus("Sync conflict");
    showClashModal();
    return;
  }
  if (hasCloudEdit) {
    applyCloudData(loadReplyData.data.saved_deck_list, cloudEditTime);
    return;
  }
  if (hasLocalEdit) {
    await writeCloudData();
    return;
  }
  setSyncStatus("Synced");
}

async function keepLocalData() {
  await writeCloudData();
}

function keepCloudData() {
  if (!cloudRowData) {
    return;
  }
  let cloudEditTime = Date.parse(cloudRowData.updated_at);
  applyCloudData(cloudRowData.saved_deck_list, cloudEditTime);
}

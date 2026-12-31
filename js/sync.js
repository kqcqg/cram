let cloudDataClient = null;
let cloudUserData = null;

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
  setSyncStatus("Signed in");
  updateCloudView();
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
  });
  if (loginReplyData.error) {
    setSyncStatus("Sign up failed");
    return;
  }
  if (loginReplyData.data.session) {
    cloudUserData = loginReplyData.data.user;
    userSecretInput.value = "";
    setSyncStatus("Signed up");
    updateCloudView();
    return;
  }
  setSyncStatus("Check email link");
}

async function signOutUser() {
  let activeCloudClient = openCloudClient();
  if (!activeCloudClient) {
    return;
  }
  await activeCloudClient.auth.signOut();
  cloudUserData = null;
  setSyncStatus("Signed out");
  updateCloudView();
}

async function pushCloudData() {
  let activeCloudClient = openCloudClient();
  if (!activeCloudClient || !cloudUserData) {
    setSyncStatus("Sign in first");
    return;
  }
  setSyncStatus("Saving cloud");
  let saveReplyData = await activeCloudClient.from(CLOUD_TABLE_NAME).upsert({
    user_id: cloudUserData.id,
    saved_deck_list: allDeckList,
    updated_at: new Date().toISOString(),
  });
  if (saveReplyData.error) {
    setSyncStatus("Save failed");
    return;
  }
  setSyncStatus("Saved to cloud");
}

async function pullCloudData() {
  let activeCloudClient = openCloudClient();
  if (!activeCloudClient || !cloudUserData) {
    setSyncStatus("Sign in first");
    return;
  }
  setSyncStatus("Loading cloud");
  let loadReplyData = await activeCloudClient
    .from(CLOUD_TABLE_NAME)
    .select("saved_deck_list")
    .eq("user_id", cloudUserData.id)
    .maybeSingle();
  if (loadReplyData.error) {
    setSyncStatus("Load failed");
    return;
  }
  if (!loadReplyData.data) {
    setSyncStatus("No cloud data");
    return;
  }
  allDeckList = loadReplyData.data.saved_deck_list;
  saveDeckList(allDeckList);
  showDeckList();
  setSyncStatus("Loaded from cloud");
}

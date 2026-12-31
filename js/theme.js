function pickThemeMode(currentThemeMode, shouldSwitchTheme, storedThemeMode) {
  if (shouldSwitchTheme) {
    if (currentThemeMode === "dark") {
      return "light";
    }
    return "dark";
  }
  if (storedThemeMode === "dark") {
    return "dark";
  }
  return "light";
}

function setThemeMode(shouldSwitchTheme) {
  let nextThemeMode = pickThemeMode(
    document.documentElement.dataset.bsTheme,
    shouldSwitchTheme,
    readThemeMode()
  );
  if (shouldSwitchTheme) {
    saveThemeMode(nextThemeMode);
  }
  document.documentElement.dataset.bsTheme = nextThemeMode;
  let themeColorTag = document.querySelector("meta[name=theme-color]");
  if (nextThemeMode === "dark") {
    changeThemeButton.textContent = "Light";
    changeThemeButton.setAttribute("aria-label", "Use light mode");
    if (themeColorTag) {
      themeColorTag.setAttribute("content", themeColorTag.dataset.darkColor);
    }
  } else {
    changeThemeButton.textContent = "Dark";
    changeThemeButton.setAttribute("aria-label", "Use dark mode");
    if (themeColorTag) {
      themeColorTag.setAttribute("content", themeColorTag.dataset.lightColor);
    }
  }
}

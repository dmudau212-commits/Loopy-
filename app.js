(() => {
  const TWO_HOURS_MS = 2 * 60 * 60 * 1000;
  const STORY_TTL_MS = 24 * 60 * 60 * 1000;
  const PROFILE_KEY = "loopy_profile_v2";
  const ROOMS_INDEX_KEY = "loopy_rooms_index_v2";
  const STATUS_KEY = "loopy_status_v2";
  const FRIENDS_KEY = "loopy_friends_v1";
  const BLOCKED_KEY = "loopy_blocked_v1";
  const THEME_KEY = "loopy_theme_v1";

  function loadThemePrefs() {
    try {
      const parsed = JSON.parse(localStorage.getItem(THEME_KEY) || "null");
      if (parsed && parsed.mode && parsed.accent) return parsed;
    } catch {}
    return { mode: "system", accent: "emerald" };
  }

  function applyThemePrefs(prefs) {
    const mode = prefs?.mode || "system";
    const accent = prefs?.accent || "emerald";
    document.body.classList.

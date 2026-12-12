export const THEME_STORAGE_KEY = "ije-appearance";
export const THEME_CHANGED_EVENT = "ije-appearance-change";
const DARK_MEDIA = "(prefers-color-scheme: dark)";

export function readThemePreference() {
  const preference = document.documentElement.getAttribute("data-theme");
  return preference === "dark" || preference === "light"
    ? preference
    : window.matchMedia?.(DARK_MEDIA).matches ? "dark" : "light";
}

export function setThemePreference(preference) {
  if (preference !== "light" && preference !== "dark") return;
  const root = document.documentElement;
  root.setAttribute("data-theme", preference);
  try {
    localStorage.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    // The selected appearance still applies when browser storage is unavailable.
  }
  window.dispatchEvent(new Event(THEME_CHANGED_EVENT));
}

export function subscribeToThemePreference(notify) {
  function storageChanged(event) {
    if (event.key !== THEME_STORAGE_KEY && event.key !== null) return;
    const root = document.documentElement;
    if (event.newValue === "light" || event.newValue === "dark") {
      root.setAttribute("data-theme", event.newValue);
    } else {
      root.removeAttribute("data-theme");
    }
    notify();
  }
  const media = window.matchMedia?.(DARK_MEDIA);
  media?.addEventListener?.("change", notify);
  window.addEventListener("storage", storageChanged);
  window.addEventListener(THEME_CHANGED_EVENT, notify);
  return () => {
    media?.removeEventListener?.("change", notify);
    window.removeEventListener("storage", storageChanged);
    window.removeEventListener(THEME_CHANGED_EVENT, notify);
  };
}

// Runs in <head> before paint. CSS follows the OS when no explicit mode is stored.
export const themeBootstrap = `try{var t=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});if(t==="light"||t==="dark"){document.documentElement.setAttribute("data-theme",t);}}catch{}`;

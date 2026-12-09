export const THEME_STORAGE_KEY = "ije-appearance";
export const THEME_CHANGED_EVENT = "ije-appearance-change";

export function readThemePreference() {
  const preference = document.documentElement.getAttribute("data-theme");
  return preference === "dark" || preference === "light" ? preference : "system";
}

export function setThemePreference(preference) {
  if (!["system", "light", "dark"].includes(preference)) return;
  const root = document.documentElement;
  if (preference === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", preference);
  try {
    if (preference === "system") localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, preference);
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
  window.addEventListener("storage", storageChanged);
  window.addEventListener(THEME_CHANGED_EVENT, notify);
  return () => {
    window.removeEventListener("storage", storageChanged);
    window.removeEventListener(THEME_CHANGED_EVENT, notify);
  };
}

// Runs in <head> before paint. CSS follows the OS when no explicit mode is stored.
export const themeBootstrap = `try{var t=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});if(t==="light"||t==="dark"){document.documentElement.setAttribute("data-theme",t);}}catch{}`;

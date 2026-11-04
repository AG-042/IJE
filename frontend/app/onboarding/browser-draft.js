const STORAGE_KEY = "ije:onboarding-draft:v1";

function storageAvailable() {
  return typeof window !== "undefined" && window.sessionStorage;
}

export function loadBrowserDraft() {
  if (!storageAvailable()) return null;
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY));
    if (
      !saved
      || typeof saved.clientDraftId !== "string"
      || typeof saved.goal !== "string"
      || !Array.isArray(saved.responses)
      || !saved.interpretation
      || !["awaiting", "complete"].includes(saved.state)
    ) return null;
    return saved;
  } catch {
    return null;
  }
}

export function saveBrowserDraft(snapshot) {
  if (!storageAvailable() || !snapshot?.interpretation) return;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // A browser may block storage; the live in-memory conversation still works.
  }
}

export function clearBrowserDraft() {
  if (!storageAvailable()) return;
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing else is required when storage is unavailable.
  }
}

export { STORAGE_KEY };

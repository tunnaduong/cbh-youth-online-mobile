import { Platform } from "react-native";
import NativeModule from "../../../modules/hmy-bubble";
import { storage } from "../../global/storage";
import { isBetaFeatureEnabled } from "../../config/betaFeatures";

/**
 * Android chat bubbles (modules/hmy-bubble): a new chat message becomes a system
 * bubble (Android 11+) that opens the app's own chat screen in a floating
 * window. Every function is a safe no-op on iOS, on Android below 11 and on a
 * binary built before the module existed.
 */
const Native = Platform.OS === "android" ? NativeModule : null;

export const BUBBLE_ENABLED_KEY = "bubbleChatEnabled";

const safe = (fn, fallback = undefined) => {
  try {
    return fn();
  } catch (e) {
    console.warn("[nativeBubble]", e?.message);
    return fallback;
  }
};

const nativeBubbleSupported =
  !!Native && Platform.OS === "android" && Number(Platform.Version) >= 30;

/** Bubbles exist from Android 11 (API 30) and are gated behind BETA_FEATURES.bubbleChat. */
export const bubbleChatAvailable =
  isBetaFeatureEnabled("bubbleChat") && nativeBubbleSupported;

export function isBubbleChatEnabled() {
  if (!isBetaFeatureEnabled("bubbleChat")) return false;
  try {
    return storage.getBoolean(BUBBLE_ENABLED_KEY) ?? false;
  } catch {
    return false;
  }
}

export function setBubbleChatEnabled(enabled) {
  try {
    storage.set(BUBBLE_ENABLED_KEY, !!enabled);
  } catch {}
  if (bubbleChatAvailable) safe(() => Native.setEnabled(!!enabled));
}

/** The system lets this app bubble (app-wide switch in system settings). */
export function bubblesAllowedBySystem() {
  return bubbleChatAvailable ? safe(() => Native.areBubblesAllowed(), false) : false;
}

/** 0 none, 1 all conversations may bubble, 2 only selected ones; -1 unknown (old build). */
export function bubblePreferenceBySystem() {
  return bubbleChatAvailable ? safe(() => (Native.bubblePreference ? Native.bubblePreference() : -1), -1) : -1;
}

export function openBubbleSystemSettings() {
  if (bubbleChatAvailable) safe(() => Native.openBubbleSettings());
}

export function setNativeBubbleSession(apiBase, token) {
  if (!bubbleChatAvailable || !apiBase || !token) return;
  safe(() => Native.setSession(String(apiBase), String(token)));
}

export function clearNativeBubbleSession() {
  if (nativeBubbleSupported) safe(() => Native.clearSession());
}

/** Re-applies the saved preference to the native side (app start). */
export function syncBubbleChatEnabled() {
  if (!nativeBubbleSupported) return;
  safe(() =>
    Native.setEnabled(isBetaFeatureEnabled("bubbleChat") && isBubbleChatEnabled())
  );
}

/** The user is reading this conversation in the app: drop its bubble. */
export function dismissBubble(conversationId) {
  if (nativeBubbleSupported && conversationId != null) {
    safe(() => Native.dismiss(String(conversationId)));
  }
}

/** Inside the bubble window: fold the bubble back. */
export function collapseBubble() {
  if (nativeBubbleSupported) safe(() => Native.collapse());
}

/**
 * Inside the bubble window: open the main app on a conversation. `call` ("audio"
 * or "video") makes the app start that call as soon as the chat is open - the
 * call itself runs in the main app.
 */
export function openAppAt(conversationId, call) {
  if (nativeBubbleSupported) safe(() => Native.openApp(String(conversationId), call || null));
}

/** Opens this conversation as an expanded bubble (the "Open in bubble" menu item). */
export async function openChatInBubble(conversationId, title, avatarUrl) {
  if (!bubbleChatAvailable || conversationId == null) return false;
  try {
    return !!(await Native.openBubble(String(conversationId), String(title || ""), avatarUrl || null));
  } catch (e) {
    console.warn("[nativeBubble]", e?.message);
    return false;
  }
}

/** The menu item shows only when the feature can work: Android 11+, switched on. */
export function canOfferOpenInBubble() {
  return bubbleChatAvailable && isBubbleChatEnabled();
}

/** Battery-optimisation helpers (same native module); null when unavailable. */
export function batteryOptimizationApi() {
  if (!Native || typeof Native.requestIgnoreBatteryOptimizations !== "function") return null;
  return {
    isIgnoring: () => safe(() => Native.isIgnoringBatteryOptimizations(), true),
    request: () => safe(() => Native.requestIgnoreBatteryOptimizations()),
  };
}

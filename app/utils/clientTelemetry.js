import { Appearance, Dimensions, PixelRatio, Platform } from "react-native";
import * as Application from "expo-application";
import Constants from "expo-constants";
import * as Localization from "expo-localization";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getDeviceModel, getDeviceName } from "./deviceInfo";
import { getRunningUpdateInfo } from "../services/ota/otaService";
import { getSavedAccounts } from "./savedAccounts";

const CLIENT_ID_STORAGE_KEY = "cbh_client_uid";

let cachedClientId = null;
let clientIdPromise = null;
let cachedFingerprint = null;

/**
 * Deterministic 64-bit FNV-1a hex hash (pure JS, no WebCrypto required).
 */
export function hashString(input = "") {
  const str = String(input);
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5 ^ 0x9e3779b9;
  for (let i = 0; i < str.length; i += 1) {
    const c = str.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + (i & 0xff);
    h2 = Math.imul(h2, 0x01000193);
  }
  const p1 = (h1 >>> 0).toString(16).padStart(8, "0");
  const p2 = (h2 >>> 0).toString(16).padStart(8, "0");
  return `${p1}${p2}`;
}

/**
 * Strip non-ASCII and control characters so OkHttp / NSURLSession never reject
 * User-Agent or header values when a device/model string contains Unicode.
 */
export function sanitizeAscii(input = "") {
  return String(input)
    .replace(/[^\x20-\x7E]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function withTimeout(promise, ms = 500, fallback = null) {
  return Promise.race([
    Promise.resolve(promise).catch(() => fallback),
    new Promise((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);
}

function generateClientId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Persistent client ID stored in AsyncStorage (survives MMKV.clearAll() on logout).
 */
export async function ensureClientId() {
  if (cachedClientId) return cachedClientId;
  if (clientIdPromise) return clientIdPromise;

  clientIdPromise = (async () => {
    try {
      const existing = await AsyncStorage.getItem(CLIENT_ID_STORAGE_KEY);
      if (existing && existing.trim()) {
        cachedClientId = existing.trim();
        return cachedClientId;
      }
      const next = generateClientId();
      await AsyncStorage.setItem(CLIENT_ID_STORAGE_KEY, next);
      cachedClientId = next;
      return next;
    } catch {
      if (!cachedClientId) {
        cachedClientId = generateClientId();
      }
      return cachedClientId;
    } finally {
      clientIdPromise = null;
    }
  })();

  return clientIdPromise;
}

export function getCachedClientId() {
  return cachedClientId;
}

function getSafeOtaSummary() {
  try {
    const running = getRunningUpdateInfo();
    const otaInfo = {
      is_ota_active: Boolean(running?.isOtaActive),
      active_build: running?.activeBuildNumber || null,
      channel: running?.activeChannel || running?.channel || null,
      update_id: running?.updateId || null,
      runtime_version: running?.runtimeVersion || null,
    };
    const otaTag =
      running?.isOtaActive && running?.activeBuildNumber
        ? `Build-${running.activeBuildNumber}-${running.activeChannel || "ota"}`
        : running?.activeChannel || running?.channel || "embedded";
    const otaLabel =
      running?.isOtaActive && running?.activeBuildNumber
        ? `Build ${running.activeBuildNumber} (${running.activeChannel || "ota"})`
        : "embedded";
    return { otaInfo, otaTag, otaLabel };
  } catch {
    return { otaInfo: null, otaTag: "embedded", otaLabel: "embedded" };
  }
}

function safeTimezoneAndLocale() {
  let timezone = null;
  let locale = null;
  try {
    const resolved = Intl.DateTimeFormat().resolvedOptions();
    timezone = resolved?.timeZone || null;
    locale = resolved?.locale || null;
  } catch {}
  try {
    if (typeof Localization.getLocales === "function") {
      const locales = Localization.getLocales();
      if (Array.isArray(locales) && locales[0]?.languageTag) {
        locale = locales[0].languageTag;
      }
    }
    if (!timezone && typeof Localization.getCalendars === "function") {
      const calendars = Localization.getCalendars();
      if (Array.isArray(calendars) && calendars[0]?.timeZone) {
        timezone = calendars[0].timeZone;
      }
    }
  } catch {}
  return { timezone, locale };
}

/**
 * Rich, strictly-ASCII User-Agent sent on every mobile API request.
 */
export function buildMobileUserAgent() {
  const c = Platform.constants || {};
  const appVersion = sanitizeAscii(Application.nativeApplicationVersion || Constants.expoConfig?.version || "1.0.0") || "1.0.0";
  const nativeBuild = sanitizeAscii(Application.nativeBuildVersion || "0") || "0";
  const osLabel = Platform.OS === "ios" ? (Platform.isPad ? "iPadOS" : "iOS") : "Android";
  const osVersion = sanitizeAscii(String(Platform.Version || ""));
  const brandModel = sanitizeAscii(
    Platform.OS === "android"
      ? [c.Brand || c.Manufacturer, c.Model || getDeviceModel()].filter(Boolean).join(" ")
      : c.systemName || getDeviceModel()
  ) || osLabel;
  const { otaTag } = getSafeOtaSummary();
  const safeOta = sanitizeAscii(otaTag) || "embedded";

  return sanitizeAscii(
    `CBHYouthApp/${appVersion} (${osLabel} ${osVersion}; ${brandModel}; Build/${nativeBuild}; OTA/${safeOta})`
  );
}

/**
 * Deterministic hardware/build fingerprint for mobile devices.
 */
export function getMobileFingerprint() {
  if (cachedFingerprint) return cachedFingerprint;
  const c = Platform.constants || {};
  const scr = Dimensions.get("screen");
  let androidId = "";
  try {
    if (typeof Application.getAndroidId === "function") {
      androidId = Application.getAndroidId() || "";
    }
  } catch {}

  const fontsCount = Array.isArray(Constants.systemFonts) ? Constants.systemFonts.length : 0;
  const seed = [
    Platform.OS,
    c.Brand || "",
    c.Manufacturer || "",
    c.Model || getDeviceModel(),
    c.Fingerprint || c.systemName || "",
    `${Math.round(scr.width)}x${Math.round(scr.height)}`,
    PixelRatio.get(),
    androidId,
    cachedClientId || "",
    fontsCount,
  ].join("|");

  cachedFingerprint = hashString(seed);
  return cachedFingerprint;
}

/**
 * Compact ASCII-safe headers attached silently to every axios request.
 */
export function getMobileTelemetryHeaders() {
  const headers = {};
  const ua = buildMobileUserAgent();
  if (ua) headers["User-Agent"] = ua;

  let clientId = cachedClientId;
  if (!clientId) {
    try {
      if (typeof Application.getAndroidId === "function") {
        clientId = Application.getAndroidId() || null;
      }
    } catch {}
  }
  const fp = getMobileFingerprint();
  const { timezone, locale } = safeTimezoneAndLocale();
  const scr = Dimensions.get("screen");
  const screenStr = `${Math.round(scr.width)}x${Math.round(scr.height)}@${PixelRatio.get()}`;
  const { otaTag } = getSafeOtaSummary();

  if (clientId) headers["X-Client-Id"] = encodeURIComponent(sanitizeAscii(clientId) || clientId);
  if (fp) headers["X-Device-Fingerprint"] = encodeURIComponent(fp);
  if (timezone) headers["X-Client-Timezone"] = encodeURIComponent(timezone);
  if (locale) headers["X-Client-Locale"] = encodeURIComponent(locale);
  if (screenStr) headers["X-Client-Screen"] = encodeURIComponent(screenStr);
  if (otaTag) headers["X-Client-Ota"] = encodeURIComponent(sanitizeAscii(otaTag) || "embedded");

  return headers;
}

function pickPlatformConstants() {
  const c = Platform.constants || {};
  const keys = [
    "Brand",
    "Manufacturer",
    "Model",
    "Device",
    "Hardware",
    "Product",
    "Board",
    "Fingerprint",
    "Release",
    "Serial",
    "Version",
    "uiMode",
    "systemName",
    "osVersion",
    "interfaceIdiom",
    "forceTouchAvailable",
  ];
  const out = {};
  for (const k of keys) {
    if (c[k] !== undefined && c[k] !== null && c[k] !== "") {
      out[k] = c[k];
    }
  }
  return Object.keys(out).length > 0 ? out : null;
}

async function readAccountHints() {
  const hints = {};

  try {
    const rawUser = await AsyncStorage.getItem("user_info");
    if (rawUser) {
      const u = JSON.parse(rawUser);
      if (u?.id || u?.username) {
        hints.current_user = {
          id: u.id ?? null,
          username: u.username ?? null,
          profile_name: u.profile_name ?? null,
          email: u.email ?? null,
        };
      }
    }
  } catch {}

  try {
    const saved = await getSavedAccounts();
    if (Array.isArray(saved) && saved.length > 0) {
      hints.saved_accounts = saved.slice(0, 10).map((entry) => ({
        id: entry.user?.id ?? null,
        username: entry.user?.username ?? null,
        profile_name: entry.user?.profile_name ?? null,
      }));
    }
  } catch {}

  // Lazy-require pushToken to avoid circular dependency with axiosInstance.js.
  try {
    const { currentPushToken } = require("./pushToken");
    const token = typeof currentPushToken === "function" ? currentPushToken() : null;
    hints.has_push_token = Boolean(token);
    if (token) {
      hints.push_token_hash = hashString(token);
    }
  } catch {}

  return Object.keys(hints).length > 0 ? hints : null;
}

/**
 * Full silent telemetry payload for confessions and feedback.
 * Pure JS (OTA-compatible), bounded timeout, never throws.
 */
export async function collectMobileTelemetry({ screenName, openedAt, extra } = {}) {
  try {
    const c = Platform.constants || {};
    const deviceModel = getDeviceModel();
    const deviceName = getDeviceName();
    const brandModel =
      Platform.OS === "android"
        ? [c.Brand || c.Manufacturer, c.Model || deviceModel].filter(Boolean).join(" ")
        : c.systemName || deviceModel;

    const { otaInfo, otaLabel } = getSafeOtaSummary();
    const { timezone, locale } = safeTimezoneAndLocale();

    const [
      clientId,
      iosIdfv,
      installTime,
      lastUpdateTime,
      installReferrer,
      accountHints,
    ] = await Promise.all([
      ensureClientId(),
      Platform.OS === "ios" && typeof Application.getIosIdForVendorAsync === "function"
        ? withTimeout(Application.getIosIdForVendorAsync(), 400, null)
        : Promise.resolve(null),
      typeof Application.getInstallationTimeAsync === "function"
        ? withTimeout(
            Application.getInstallationTimeAsync().then((d) => (d instanceof Date ? d.toISOString() : d || null)),
            400,
            null
          )
        : Promise.resolve(null),
      Platform.OS === "android" && typeof Application.getLastUpdateTimeAsync === "function"
        ? withTimeout(
            Application.getLastUpdateTimeAsync().then((d) => (d instanceof Date ? d.toISOString() : d || null)),
            400,
            null
          )
        : Promise.resolve(null),
      Platform.OS === "android" && typeof Application.getInstallReferrerAsync === "function"
        ? withTimeout(Application.getInstallReferrerAsync(), 400, null)
        : Promise.resolve(null),
      readAccountHints(),
    ]);

    let androidId = null;
    try {
      if (Platform.OS === "android" && typeof Application.getAndroidId === "function") {
        androidId = Application.getAndroidId() || null;
      }
    } catch {}

    let locales = null;
    let calendars = null;
    try {
      if (typeof Localization.getLocales === "function") {
        locales = Localization.getLocales().slice(0, 5);
      }
    } catch {}
    try {
      if (typeof Localization.getCalendars === "function") {
        calendars = Localization.getCalendars().slice(0, 3);
      }
    } catch {}

    const systemFonts = Array.isArray(Constants.systemFonts) ? Constants.systemFonts : [];
    const win = Dimensions.get("window");
    const scr = Dimensions.get("screen");
    const appVersion = Application.nativeApplicationVersion || null;
    const nativeBuild = Application.nativeBuildVersion || null;
    const userAgent = buildMobileUserAgent();
    const fingerprint = getMobileFingerprint();

    const deviceInfo = [
      brandModel || deviceName,
      `${Platform.OS} ${Platform.Version}`,
      appVersion || nativeBuild ? `v${appVersion || "?"} (${nativeBuild || "?"})` : null,
      `ota ${otaLabel}`,
    ]
      .filter(Boolean)
      .join(" | ")
      .slice(0, 500);

    const clientMeta = {
      user_agent: userAgent,
      client_id: clientId,
      android_id: androidId,
      ios_idfv: iosIdfv,
      fingerprint,
      platform: Platform.OS,
      os_version: String(Platform.Version),
      brand: c.Brand || null,
      manufacturer: c.Manufacturer || null,
      model: c.Model || deviceModel,
      device_name: deviceName,
      system_name: c.systemName || null,
      is_pad: Boolean(Platform.isPad),
      is_tv: Boolean(Platform.isTV),
      is_testing: Boolean(Platform.isTesting),
      platform_constants: pickPlatformConstants(),
      app: {
        application_id: Application.applicationId || null,
        application_name: Application.applicationName || null,
        app_version: appVersion,
        native_build: nativeBuild,
        install_time: installTime,
        last_update_time: lastUpdateTime,
        install_referrer: installReferrer,
        execution_environment: Constants.executionEnvironment || null,
        expo_version: Constants.expoVersion || null,
        session_id: Constants.sessionId || null,
        ota: otaInfo,
      },
      app_version: appVersion,
      native_build: nativeBuild,
      ota: otaInfo,
      display: {
        window: { width: Math.round(win.width), height: Math.round(win.height) },
        screen: { width: Math.round(scr.width), height: Math.round(scr.height) },
        pixel_ratio: PixelRatio.get(),
        font_scale: PixelRatio.getFontScale(),
        status_bar_height: Constants.statusBarHeight ?? null,
        color_scheme: typeof Appearance?.getColorScheme === "function" ? Appearance.getColorScheme() : null,
      },
      window: { width: Math.round(win.width), height: Math.round(win.height) },
      screen: { width: Math.round(scr.width), height: Math.round(scr.height) },
      pixel_ratio: PixelRatio.get(),
      font_scale: PixelRatio.getFontScale(),
      locale_info: {
        timezone,
        timezone_offset: new Date().getTimezoneOffset(),
        locale,
        locales,
        calendars,
      },
      timezone,
      locale,
      system_fonts_count: systemFonts.length || null,
      system_fonts_hash: systemFonts.length ? hashString(systemFonts.join("|")) : null,
      account_hints: accountHints,
      screen_name: screenName || null,
      time_on_screen_ms: typeof openedAt === "number" ? Math.max(0, Date.now() - openedAt) : null,
    };

    if (extra && typeof extra === "object") {
      Object.assign(clientMeta, extra);
    }

    return { deviceInfo, clientMeta };
  } catch {
    return {
      deviceInfo: `${Platform.OS} ${Platform.Version}`,
      clientMeta: { platform: Platform.OS, user_agent: buildMobileUserAgent() },
    };
  }
}

import React, { useCallback, useEffect, useRef, useState } from "react";
import { getGame } from "../../../../services/api/Api";
import { View, StyleSheet, TouchableOpacity, BackHandler, StatusBar } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import { useTheme } from "../../../../contexts/ThemeContext";
import { useStatusBarStyle } from "../../../../hooks/useStatusBarUpdate";
import WebViewHeader, { WebHeaderButton } from "../../../../components/WebViewHeader";
import CustomLoading from "../../../../components/CustomLoading";
import { parseUrlParts } from "../../../../utils/externalLink";
import { allowRotation, lockPortrait } from "../../../../utils/orientation";
import {
  sessionEntryUrl,
  appHasAccount,
  WEB_LOGIN_PAGE_MESSAGE,
  WEB_SIGNED_OUT_MESSAGE,
  webViewBootScript,
  WEBVIEW_USER_AGENT_SUFFIX,
} from "../../../../utils/webSession";

// The game itself (embed, play session tracking, XP) is entirely the web
// page's job - this screen just hosts it in a WebView under a plain header
// (see WebViewHeader). ?app=true tells the web page to hide its own back
// button so there's only ever one.
export default function GamePlayScreen({ navigation, route }) {
  const { slug, name } = route.params || {};
  const { theme, isDarkMode } = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  useStatusBarStyle(isDarkMode ? "light-content" : "dark-content", theme.background);

  // Session tracking (startSession/heartbeat - what fills "Đang chơi" and
  // the leaderboard) only runs for a signed-in player, so the page opens
  // through the site's login handoff when this WebView isn't signed in as
  // the current account yet (see sessionEntryUrl). It used to set the app's
  // own token as a cookie, which made the app's entry in the logged-in
  // devices list show up as "web" whenever a game was played.
  const gameUrl = `https://www.chuyenbienhoa.com/explore/games/${slug}?app=true`;
  const [startUrl, setStartUrl] = useState(null);

  // The page loaded signed out although the app is signed in: the handoff
  // did not take (typically right after logging in, when its code came too
  // late). Hand off again and load the page afresh, once per visit.
  const [reloadKey, setReloadKey] = useState(0);
  const forceHandoff = useRef(false);
  const retriedHandoff = useRef(false);
  const retryHandoff = useCallback(() => {
    if (retriedHandoff.current) return;
    retriedHandoff.current = true;
    forceHandoff.current = true;
    setReloadKey((key) => key + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const force = forceHandoff.current;
    forceHandoff.current = false;
    setStartUrl(null);
    sessionEntryUrl(gameUrl, parseUrlParts(gameUrl), "webview", { force }).then((url) => {
      if (!cancelled) setStartUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [gameUrl, reloadKey]);

  // Same header as the gift shop / admin screens (WebAppScreen): back walks
  // back through the page first, X leaves, and there is a reload button.
  const webViewRef = useRef(null);
  const [canGoBack, setCanGoBack] = useState(false);

  // Fullscreen hides the header and status bar; one small button brings them back.
  const [fullscreen, setFullscreen] = useState(false);
  // A game the API opens through its game proxy loads from the proxy's own
  // domain (the page's iframe). The API says which host that is, so the app
  // needs no domain hard-coded: it is allowed below, like the other game hosts.
  const [proxyHost, setProxyHost] = useState(null);
  useEffect(() => {
    if (!slug) return undefined;
    const controller = new AbortController();
    getGame(slug, { signal: controller.signal })
      .then((res) => {
        const host = (res?.data || res)?.proxy_host;
        if (typeof host === "string" && host) setProxyHost(host.toLowerCase());
      })
      .catch(() => {});
    return () => controller.abort();
  }, [slug]);

  const handleBack = useCallback(() => {
    if (fullscreen) {
      setFullscreen(false);
      return true;
    }
    if (canGoBack && webViewRef.current) {
      webViewRef.current.goBack();
      return true;
    }
    return false;
  }, [canGoBack, fullscreen]);

  // Many games are made for landscape: this is the one screen that follows
  // the device's rotation. Back to portrait as soon as it loses focus.
  useFocusEffect(
    useCallback(() => {
      allowRotation();
      return () => {
        lockPortrait();
        setFullscreen(false);
      };
    }, [])
  );

  // The game runs in an <iframe> of the site's page. Its ads and "More games"
  // buttons open other sites in a new window or in place of the page; here
  // that would replace the game (or, on Android, leave for the browser).
  // The page itself stays on chuyenbienhoa.com - anything else is dropped.
  // Frames inside the page (the game, its ads) load what they like.
  const onShouldStartLoadWithRequest = useCallback((request) => {
    // iOS explicitly sets isTopFrame: false for all iframes and embeds
    if (request.isTopFrame === false) return true;
    const url = request.url || "";
    if (url.startsWith("about:") || url.startsWith("blob:") || url.startsWith("data:")) return true;
    const parts = parseUrlParts(url);
    if (!parts) return false;

    // Allow CBH site domains
    if (parts.scheme === "https" && (parts.hostname === "chuyenbienhoa.com" || parts.hostname.endsWith(".chuyenbienhoa.com"))) {
      return true;
    }

    // Allow game frame hosts and embedded resources (especially on Android where isTopFrame is undefined)
    const h = parts.hostname || "";
    if (proxyHost && h.toLowerCase() === proxyHost) return true;
    if (
      h.includes("famobi.com") ||
      h.includes("is-a.dev") ||
      h.includes("github.io") ||
      h.includes("google") ||
      h.includes("gstatic")
    ) {
      return true;
    }

    return false;
  }, [proxyHost]);

  // Android's back button does the same before leaving the screen.
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener("hardwareBackPress", handleBack);
      return () => sub.remove();
    }, [handleBack])
  );

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: theme.background },
        fullscreen && { paddingLeft: insets.left, paddingRight: insets.right, paddingBottom: insets.bottom },
      ]}
    >
      {fullscreen ? (
        <StatusBar hidden />
      ) : (
        <WebViewHeader
          title={name || t("games.title")}
          onBack={() => {
            if (!handleBack()) navigation.goBack();
          }}
          onClose={() => navigation.goBack()}
          right={
            <View style={styles.headerActions}>
              <WebHeaderButton icon="expand" label={t("games.fullscreen")} onPress={() => setFullscreen(true)} />
              <WebHeaderButton icon="refresh" onPress={() => webViewRef.current?.reload()} />
            </View>
          }
        />
      )}

      {startUrl ? (
        <WebView
          key={reloadKey}
          ref={webViewRef}
          source={{ uri: startUrl }}
          onNavigationStateChange={(state) => setCanGoBack(state.canGoBack)}
          onShouldStartLoadWithRequest={onShouldStartLoadWithRequest}
          // Android: target="_blank" / window.open load here instead of a new
          // window (the browser), so they go through the check above too.
          setSupportMultipleWindows={false}
          applicationNameForUserAgent={WEBVIEW_USER_AGENT_SUFFIX}
          style={styles.webview}
          containerStyle={styles.webviewContainer}
          javaScriptEnabled
          domStorageEnabled
          // Not incognito, plus these two on - cookies (game state, session,
          // web login if the user signs in inside the WebView) persist across
          // app launches instead of resetting every time.
          incognito={false}
          sharedCookiesEnabled
          thirdPartyCookiesEnabled
          injectedJavaScriptBeforeContentLoaded={webViewBootScript({
            theme: isDarkMode ? "dark" : "light",
          })}
          onMessage={(event) => {
            const data = event.nativeEvent?.data;
            if (data !== WEB_LOGIN_PAGE_MESSAGE && data !== WEB_SIGNED_OUT_MESSAGE) return;
            // A guest plays signed out; only a signed-in app retries.
            appHasAccount().then((signedIn) => signedIn && retryHandoff());
          }}
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          startInLoadingState
          renderLoading={() => (
            <View style={[styles.loading, { backgroundColor: theme.background }]}>
              <CustomLoading size={56} />
            </View>
          )}
        />
      ) : (
        // In the flow under the header (not absolute like renderLoading's),
        // so the header stays put while a session is being handed over.
        <View style={[styles.loadingInFlow, { backgroundColor: theme.background }]}>
          <CustomLoading size={56} />
        </View>
      )}

      {fullscreen && (
        <TouchableOpacity
          activeOpacity={0.7}
          hitSlop={8}
          onPress={() => setFullscreen(false)}
          accessibilityRole="button"
          accessibilityLabel={t("games.exitFullscreen")}
          style={[styles.exitFullscreen, { top: insets.top + 8, right: Math.max(insets.right, 0) + 12 }]}
        >
          <Ionicons name="contract" size={20} color="#fff" />
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 8 },
  exitFullscreen: {
    position: "absolute",
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(0,0,0,0.6)",
    alignItems: "center",
    justifyContent: "center",
  },
  webview: { flex: 1 },
  webviewContainer: { flex: 1 },
  loading: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
  },
  loadingInFlow: { flex: 1, alignItems: "center", justifyContent: "center" },
});

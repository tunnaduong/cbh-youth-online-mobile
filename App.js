import React, { useCallback, useContext, useState, useEffect, useRef } from "react";
import { NavigationContainer, DarkTheme, DefaultTheme } from "@react-navigation/native";
import { createStackNavigator } from "@react-navigation/stack";
// react-native-screens' enableFreeze(true) used to be on here - it pauses a
// backgrounded screen's whole React tree (via react-freeze/Suspense) so it
// stops costing anything while another screen is on top. Reverted: if a
// screen's data-fetch resolves while it's frozen (e.g. navigating away right
// as it started loading), the resulting setState can get dropped since the
// fiber is suspended - leaving that screen stuck on its loading state
// forever, only fixed by a full app restart. Intermittent and timing-
// dependent, which matches "sometimes, not always" freeze-on-entry reports.
// Screens still get their native view detached when backgrounded (that part
// is automatic, not from this call) - just not their React tree frozen too.
import { View, Text, Platform, Alert, StatusBar, Linking, DeviceEventEmitter, Dimensions } from "react-native";
import { CustomAlert, CustomAlertProvider } from "./app/components/CustomAlert";
import { AuthContext } from "./app/contexts/AuthContext";
import { SessionResetContext } from "./app/contexts/SessionContext";
import i18n, { hasChosenLanguage } from "./app/i18n";
import { onboardingSettingsPending } from "./app/utils/onboarding";
import { getSavedAccounts } from "./app/utils/savedAccounts";

if (Platform.OS === "android") {
  Alert.alert = CustomAlert.alert;
}
import { useStatusBar } from "./app/contexts/StatusBarContext";
import LanguageSelectScreen from "./app/screens/LanguageSelectScreen";
import FirstLaunchSettingsScreen from "./app/screens/FirstLaunchSettingsScreen";
import LoginScreen from "./app/screens/LoginScreen";
import SignupScreen from "./app/screens/SignupScreen";
import ForgotPasswordScreen from "./app/screens/ForgotPasswordScreen";
import MainScreens from "./app/screens/MainScreens";
import { TailwindProvider } from "tailwindcss-react-native";
import SearchScreen from "./app/screens/MainScreens/SearchScreen";
import WelcomeScreen from "./app/screens/WelcomeScreen";
import PostScreen from "./app/screens/MainScreens/PostScreen";
import MultiContextProvider from "./app/contexts";
import ProfileScreen from "./app/screens/MainScreens/ProfileScreen";
import LottieView from "lottie-react-native";
import SplashScreen from "./app/components/SplashScreen";
import LiquidHeaderBackground from "./app/components/LiquidHeaderBackground";
import LiquidButton from "./app/components/LiquidButton";
import Ionicons from "react-native-vector-icons/Ionicons";

import {
  SafeAreaProvider,
  SafeAreaInsetsContext,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { isIosSheet } from "./app/utils/modalSheet";
import CreatePostScreen from "./app/screens/MainScreens/CreatePostScreen";
import PostEditScreen from "./app/screens/MainScreens/PostEditScreen";
import Toast from "react-native-toast-message";
import AppToast from "./app/components/AppToast";
import UploadStatusBar from "./app/components/UploadStatusBar";
import LoginApprovalPrompt from "./app/components/LoginApprovalPrompt";
import { cancelAllUploads } from "./app/services/uploadQueue";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { joinGroupViaInvite } from "./app/services/api/Api";
import EditProfileScreen from "./app/screens/MainScreens/EditProfileScreen";
import { KeyboardProvider } from "react-native-keyboard-controller";
import ProfileDetailScreen from "./app/screens/MainScreens/ProfileDetailScreen";
import ReportNavigator from "./app/screens/MainScreens/ReportScreen/ReportNavigator";
import FeedbackScreen from "./app/screens/MainScreens/FeedbackScreen";
import ConfessionScreen from "./app/screens/MainScreens/ConfessionScreen";
import WrappedScreen from "./app/screens/MainScreens/WrappedScreen";
import SettingsScreen from "./app/screens/MainScreens/SettingsScreen";
import AppUpdatesScreen from "./app/screens/MainScreens/SettingsScreen/AppUpdatesScreen";
import AboutScreen from "./app/screens/MainScreens/SettingsScreen/AboutScreen";
import EasterEggScreen from "./app/screens/MainScreens/SettingsScreen/EasterEggScreen";
import TermsOfServiceScreen from "./app/screens/MainScreens/SettingsScreen/TermsOfServiceScreen";
import PrivacyPolicyScreen from "./app/screens/MainScreens/SettingsScreen/PrivacyPolicyScreen";
import LinkSafetyScreen from "./app/screens/MainScreens/LinkSafetyScreen";
import SavedPostsScreen from "./app/screens/MainScreens/SavedPostsScreen";
import ActivityScreen from "./app/screens/MainScreens/ActivityScreen";
import LikedPostsScreen from "./app/screens/MainScreens/LikedPostsScreen";
import CreateStoryScreen from "./app/screens/MainScreens/CreateStoryScreen";
import ForumScreen from "./app/screens/MainScreens/ForumScreen";
import CategoryScreen from "./app/screens/MainScreens/ForumScreen/CategoryScreen";
import ConversationScreen from "./app/screens/MainScreens/ChatScreen/ConversationScreen";
import NewConversationScreen from "./app/screens/MainScreens/ChatScreen/NewConversationScreen";
import CreateGroupScreen from "./app/screens/MainScreens/ChatScreen/CreateGroupScreen";
import GroupInfoScreen from "./app/screens/MainScreens/ChatScreen/GroupInfoScreen";
import MediaGalleryScreen from "./app/screens/MainScreens/ChatScreen/MediaGalleryScreen";
import AddGroupMembersScreen from "./app/screens/MainScreens/ChatScreen/AddGroupMembersScreen";
import ExploreScreen from "./app/screens/MainScreens/ExploreScreen";
import StudyMaterialScreen from "./app/screens/MainScreens/ExploreScreen/StudyMaterialScreen";
import StudyMaterialDetailScreen from "./app/screens/MainScreens/ExploreScreen/StudyMaterialDetailScreen";
import UploadStudyMaterialScreen from "./app/screens/MainScreens/ExploreScreen/UploadStudyMaterialScreen";
import GamesScreen from "./app/screens/MainScreens/ExploreScreen/GamesScreen";
import GamePlayScreen from "./app/screens/MainScreens/ExploreScreen/GamesScreen/GamePlayScreen";
import QuizScreen from "./app/screens/MainScreens/ExploreScreen/QuizScreen";
import UniversityScreen from "./app/screens/MainScreens/ExploreScreen/UniversityScreen";
import ScoreLookupScreen from "./app/screens/MainScreens/ExploreScreen/ScoreLookupScreen";
import ScoreLookupThptScreen from "./app/screens/MainScreens/ExploreScreen/ScoreLookupScreen/ThptScreen";
import ScoreLookupGrade10Screen from "./app/screens/MainScreens/ExploreScreen/ScoreLookupScreen/Grade10Screen";
import TimetableScreen from "./app/screens/MainScreens/TimetableScreen";
import TimetableEditScreen from "./app/screens/MainScreens/TimetableScreen/TimetableEditScreen";
import CustomQuizCreateScreen from "./app/screens/MainScreens/ExploreScreen/QuizScreen/CustomQuizCreateScreen";
import StoryViewersScreen from "./app/screens/MainScreens/StoryViewersScreen";
import ArchiveScreen from "./app/screens/MainScreens/ArchiveScreen";
import MemberRankingScreen from "./app/screens/MainScreens/MemberRankingScreen";
import PointWalletScreen from "./app/screens/MainScreens/PointWalletScreen";
import WebAppScreen from "./app/screens/MainScreens/WebAppScreen";
import DepositScreen from "./app/screens/MainScreens/PointWalletScreen/DepositScreen";
import WithdrawScreen from "./app/screens/MainScreens/PointWalletScreen/WithdrawScreen";

import SecurityScreen from "./app/screens/MainScreens/SettingsScreen/SecurityScreen";
import TwoFactorScreen from "./app/screens/MainScreens/SettingsScreen/TwoFactorScreen";
import DevicesScreen from "./app/screens/MainScreens/SettingsScreen/DevicesScreen";
import PasskeysScreen from "./app/screens/MainScreens/SettingsScreen/PasskeysScreen";
import TwoFactorChallengeScreen from "./app/screens/TwoFactorChallengeScreen";
import NotificationSettingsScreen from "./app/screens/MainScreens/SettingsScreen/NotificationSettingsScreen";
import BlockedUsersScreen from "./app/screens/MainScreens/SettingsScreen/BlockedUsersScreen";
import ProfileCustomizerScreen from "./app/screens/MainScreens/ProfileCustomizerScreen";
import StudentVerificationScreen from "./app/screens/MainScreens/SettingsScreen/StudentVerificationScreen";
import EmailVerifySuccessScreen from "./app/screens/MainScreens/SettingsScreen/EmailVerifySuccessScreen";
import AppIconScreen from "./app/screens/MainScreens/SettingsScreen/AppIconScreen";

import { useTheme } from "./app/contexts/ThemeContext";
import { useTranslation } from "react-i18next";
import { useShareIntent } from "expo-share-intent";
import { parseYouTubeShare } from "./app/utils/youtubeShare";
import { resolveInAppRoute } from "./app/utils/externalLink";
import { initDevConsole } from "./app/utils/devConsole";
import DevConsoleScreen from "./app/screens/MainScreens/SettingsScreen/DevConsoleScreen";
import ShakeToReport from "./app/components/ShakeToReport";
import {
  checkUpdateAvailable,
  completePendingRollbackIfNeeded,
  isOtaEnabled,
  isStartupCheckEnabled,
  rememberSkippedStartupUpdate,
  shouldPromptAtStartup,
} from "./app/services/ota/otaService";
import UpdatePromptModal from "./app/components/ota/UpdatePromptModal";
import { useGlobalFontsLoaded } from "./app/utils/globalFont";
import * as StoreReview from "expo-store-review";
import { storage } from "./app/global/storage";

// Patches console.log/warn/error as early as possible so nothing logged
// during app startup is missed if dev mode is already enabled from a
// previous session.
initDevConsole();

// A screen drawn as an iOS sheet (a modal, or anything opened on top of one)
// already starts below the status bar, but the safe-area inset still reports
// the notch - every header adding `insets.top` got an empty band above it.
// Inside a sheet the top inset is 0 for everything that reads the context.
const SheetAwareScreen = ({ navigation, route, children }) => {
  const insets = useSafeAreaInsets();
  const inSheet = isIosSheet(navigation, route);
  const value = React.useMemo(() => ({ ...insets, top: 0 }), [insets]);

  if (!inSheet) return children;
  return <SafeAreaInsetsContext.Provider value={value}>{children}</SafeAreaInsetsContext.Provider>;
};

const Stack = createStackNavigator();

// "fade" on iOS breaks glass for as long as the screen is shown. The JS stack
// (@react-navigation/stack, Card.tsx) gives a card whose style has an
// `opacity` - every "fade" card, even after the animation - the prop
// `needsOffscreenAlphaCompositing`, which on iOS draws the whole card as one
// offscreen group. UIKit's glass (iOS 26's system tab bar, the glass header
// buttons) cannot sample what is behind it inside such a group, and once it
// has been drawn while the card faded in it stays empty: after logging in,
// or logging out and in again, the tab bar was bare icons over the feed.
// A cold start was fine because the first screen is not animated. So on iOS
// these screens appear without an animation (and get no opacity style at
// all); Android keeps the fade.
const FADE_ANIMATION = Platform.OS === "ios" ? "none" : "fade";

/**
 * Parse a custom-scheme deep link and return navigation target.
 * Supported formats:
 *   com.fatties.youth://post/<postId>          → PostScreen
 *   com.fatties.youth://post/<postId>-<slug>   → PostScreen
 *   com.fatties.youth://chat/<conversationId>  → ConversationScreen
 *   com.fatties.youth://story/<storyId>        → HomeScreen (storyId param)
 */
const parseDeepLink = (url) => {
  if (!url) return null;

  const routeToStory = (storyId) => {
    if (!storyId) return null;
    return {
      screen: "MainScreens",
      params: {
        screen: "Home",
        params: { openStoryId: storyId },
      },
    };
  };

  const parseSearchParams = (query) => {
    const params = {};
    if (!query) return params;
    const queryString = query.replace(/^\?/, "").split("#")[0];
    queryString.split("&").forEach((pair) => {
      const [key, value] = pair.split("=");
      if (key) params[decodeURIComponent(key)] = decodeURIComponent(value || "");
    });
    return params;
  };

  const normalizeIntentUrl = (urlString) => {
    let normalized = urlString;
    const intentIndex = normalized.indexOf("#Intent");
    if (intentIndex >= 0) {
      normalized = normalized.slice(0, intentIndex);
    }
    return normalized;
  };

  try {
    let scheme = "";
    let host = "";
    let pathSegment = "";
    let query = "";

    const normalizedUrl = normalizeIntentUrl(url);
    console.log("[DeepLink] normalize input", normalizedUrl);

    const customSchemeMatch = normalizedUrl.match(/^([a-zA-Z0-9+.-]+):\/\/([^/?#]+)(?:\/([^?#]*))?(?:\?([^#]*))?$/);

    if (customSchemeMatch) {
      scheme = customSchemeMatch[1];
      const firstSegment = customSchemeMatch[2].split("?")[0];
      const restPath = customSchemeMatch[3] || "";
      const queryPart = customSchemeMatch[4] || "";

      if (scheme === "com.fatties.youth" || scheme === "exp+cbh-youth-online-mobile") {
        if (firstSegment === "post" || firstSegment === "story" || firstSegment === "group" || firstSegment === "quiz" || firstSegment === "game" || firstSegment === "chat") {
          pathSegment = `${firstSegment}/${restPath}`.replace(/^\//, "");
          host = "";
        } else {
          host = firstSegment;
          pathSegment = restPath;
        }
      } else {
        host = firstSegment;
        pathSegment = restPath;
      }

      query = queryPart ? `?${queryPart}` : "";
    } else {
      try {
        const parsedUrl = new URL(normalizedUrl);
        scheme = parsedUrl.protocol.replace(":", "");
        host = parsedUrl.hostname;
        pathSegment = parsedUrl.pathname.replace(/^\//, "");
        query = parsedUrl.search;
      } catch (e) {
        console.warn("[DeepLink] failed to parse URL", normalizedUrl, e);
      }
    }

    if (scheme === "intent") {
      const intentMatch = url.match(/scheme=([^;]+)/);
      if (intentMatch) {
        scheme = intentMatch[1];
      }

      // An Android "intent://" URI puts our own first path segment (post/
      // story/group/quiz/game) where a real URL would put the host, e.g.
      // "intent://quiz/56#Intent;scheme=com.fatties.youth;...;end" parses
      // above as host="quiz", pathSegment="56" - the customSchemeMatch
      // branch above never runs for these since they don't match a plain
      // "scheme://host/path" shape. Re-fold host back into pathSegment the
      // same way that branch does, or every check below that expects
      // pathSegment to start with "quiz/" etc. misses and this silently
      // falls through to the bare-ID story-link branch instead (e.g. a
      // shared quiz link opening the wrong content).
      if (
        (scheme === "com.fatties.youth" || scheme === "exp+cbh-youth-online-mobile") &&
        (host === "post" || host === "story" || host === "group" || host === "quiz" || host === "game" || host === "chat")
      ) {
        pathSegment = `${host}/${pathSegment}`;
        host = "";
      }
    }

    console.log("[DeepLink] parsed fields", { scheme, host, pathSegment, query, original: url });

    const params = parseSearchParams(query);
    const storyIdFromQuery = params.storyId || params.story_id;
    if (storyIdFromQuery) return routeToStory(storyIdFromQuery);
    const sharedQuizId = params.shared || params.quizSetId;
    if (sharedQuizId && (pathSegment === "explore/quiz" || pathSegment === "quiz")) {
      return { screen: "QuizScreen", params: { sharedQuizId } };
    }

    if (scheme === "com.fatties.youth" || scheme === "exp+cbh-youth-online-mobile") {
      if (pathSegment.startsWith("post/")) {
        const postSlug = pathSegment.slice(5).split("?")[0];
        const postId = parseInt(postSlug.split("-")[0], 10);
        if (!isNaN(postId)) {
          return { screen: "PostScreen", params: { postId, item: null } };
        }
        return { screen: "PostScreen", params: { postId: null, item: null, slug: postSlug } };
      }
      if (pathSegment.startsWith("story/")) {
        const storyId = pathSegment.slice(6).split("?")[0];
        return routeToStory(storyId);
      }
      if (pathSegment.startsWith("group/")) {
        const token = pathSegment.slice(6).split("?")[0];
        if (token) return { screen: "GroupJoin", params: { token } };
      }
      if (pathSegment.startsWith("chat/")) {
        const [conversationId, chatQuery = ""] = pathSegment.slice(5).split("?");
        // ?call=audio|video (from the chat bubble's call button): start it on arrival.
        const startCall = /(?:^|&)call=(audio|video)(?:&|$)/.exec(chatQuery)?.[1];
        if (conversationId) {
          return {
            screen: "ConversationScreen",
            params: { conversationId: Number(conversationId) || conversationId, ...(startCall ? { startCall } : null) },
          };
        }
      }
      if (pathSegment.startsWith("quiz/")) {
        const quizSetId = pathSegment.slice(5).split("?")[0];
        if (quizSetId) return { screen: "QuizScreen", params: { sharedQuizId: quizSetId } };
      }
      if (pathSegment.startsWith("game/")) {
        const slug = pathSegment.slice(5).split("?")[0];
        if (slug) return { screen: "GamePlayScreen", params: { slug } };
      }
      if (host === "explore" || pathSegment === "explore") {
        return { screen: "ExploreScreen", params: {} };
      }
      if (host === "wrapped" || pathSegment === "wrapped") {
        return { screen: "WrappedScreen", params: {} };
      }
      if (host === "notifications" || pathSegment === "notifications") {
        return { screen: "MainScreens", params: { screen: "Notifications" } };
      }
      if (pathSegment.startsWith("profile/")) {
        const profileUsername = pathSegment.slice("profile/".length).split(/[/?#]/)[0];
        if (profileUsername) {
          return { screen: "ProfileScreen", params: { username: decodeURIComponent(profileUsername) } };
        }
      }
      if (pathSegment && !pathSegment.includes("/")) {
        const storyId = pathSegment;
        return routeToStory(storyId);
      }
    }

    if ((scheme === "https" || scheme === "http") && (host === "chuyenbienhoa.com" || host === "www.chuyenbienhoa.com")) {
      if (pathSegment.startsWith("email/verify/")) {
        const token = pathSegment.slice("email/verify/".length).split("?")[0];
        if (token) return { screen: "EmailVerifySuccessScreen", params: { token } };
      }
      if (pathSegment.startsWith("post/")) {
        const postId = parseInt(pathSegment.slice(5).split("-")[0], 10);
        if (!isNaN(postId)) return { screen: "PostScreen", params: { postId, item: null } };
      }
      if (pathSegment.startsWith("story/")) {
        const storyId = pathSegment.slice(6).split("?")[0];
        return routeToStory(storyId);
      }
      if (pathSegment.startsWith("explore/quiz") && sharedQuizId) {
        return { screen: "QuizScreen", params: { sharedQuizId } };
      }
      // Universal-link redirect target used by the web "open in app" button
      // (see src/app/open/[type]/[value]/route.js) as well as a bare /group/
      // path in case that's ever shared directly.
      if (pathSegment.startsWith("open/group/") || pathSegment.startsWith("group/")) {
        const token = pathSegment.replace(/^open\//, "").slice(6).split("?")[0];
        if (token) return { screen: "GroupJoin", params: { token } };
      }
      if (pathSegment.startsWith("open/quiz/")) {
        const quizSetId = pathSegment.slice(10).split("?")[0];
        if (quizSetId) return { screen: "QuizScreen", params: { sharedQuizId: quizSetId } };
      }
      if (pathSegment === "wrapped" || pathSegment.startsWith("wrapped?")) {
        return { screen: "WrappedScreen", params: {} };
      }
      if (pathSegment.startsWith("open/game/")) {
        const slug = pathSegment.slice(10).split("?")[0];
        if (slug) return { screen: "GamePlayScreen", params: { slug } };
      }
      const inAppRoute = resolveInAppRoute(normalizedUrl);
      if (inAppRoute?.screen === "ProfileScreen") {
        return { screen: inAppRoute.screen, params: inAppRoute.params };
      }
    }
  } catch (e) {
    console.warn("[DeepLink] parse error:", e);
  }
  return null;
};

// Main App component
const App = ({ skipSplash = false }) => {
  const { theme, isDarkMode } = useTheme();
  useGlobalFontsLoaded();
  // React Navigation was never told the app's theme, so it ran with its
  // default light one whatever the app showed. On iOS 26 the tab bar is the
  // system's and is built from this: in a dark app it came up as a light bar
  // (clear glass, dark icons - nearly invisible), most visibly after signing
  // out and back in, when the whole navigator is built again. Only the dark
  // flag and the colours that belong to the app are set; the rest stays
  // React Navigation's own.
  const navigationTheme = React.useMemo(() => {
    const base = isDarkMode ? DarkTheme : DefaultTheme;
    return {
      ...base,
      dark: isDarkMode,
      colors: {
        ...base.colors,
        primary: theme.primary,
        background: theme.background,
        text: theme.text,
        border: theme.border,
      },
    };
  }, [isDarkMode, theme]);
  const { barStyle, backgroundColor: statusBarColor } = useStatusBar();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { isLoggedIn, isLoading } = useContext(AuthContext);
  const { shareIntent, resetShareIntent } = useShareIntent({
    scheme: "com.fatties.youth",
  });
  // An in-process restart (account switch) skips the branded splash: the
  // native splash already played at launch, replaying the animation would
  // just make switching feel slow.
  const [showSplash, setShowSplash] = useState(!skipSplash);
  // i18n.init() reads the saved language from AsyncStorage asynchronously, so
  // i18n.language is undefined for a brief window after app start. Screens
  // that fetch and format data (e.g. story/post timestamps) as soon as they
  // mount can race ahead of that, causing formatTime to fall back to "vi"
  // (its default when language is unknown) even when the user has English
  // selected. Gating first render on this avoids that race.
  const [i18nReady, setI18nReady] = useState(i18n.isInitialized);
  useEffect(() => {
    if (i18n.isInitialized) {
      setI18nReady(true);
      return;
    }
    const handleInitialized = () => setI18nReady(true);
    i18n.on("initialized", handleInitialized);
    return () => i18n.off("initialized", handleInitialized);
  }, []);
  // null while unknown, then true/false - decides whether a signed-out user
  // lands on LanguageSelectScreen (never picked one) or straight on Welcome.
  const [languageChosen, setLanguageChosen] = useState(null);
  useEffect(() => {
    hasChosenLanguage().then(setLanguageChosen);
  }, []);
  // The language was picked but the app was closed on the next setup screen
  // ("customize your experience"): reopen that screen instead of skipping it
  // (see app/utils/onboarding.js). null while unknown.
  const [settingsPending, setSettingsPending] = useState(null);
  // Read again when the login state flips: the flag is cleared during the
  // session, and a later sign-out must not find the value read at boot.
  useEffect(() => {
    onboardingSettingsPending().then(setSettingsPending);
  }, [isLoggedIn]);
  // Adding/switching an account signs the device out momentarily. That is not
  // a first launch, so it must not drag the person back through language and
  // preference onboarding - any saved account means they've been here before.
  const [hasSavedAccounts, setHasSavedAccounts] = useState(null);
  // Re-read on every isLoggedIn flip, not just at boot: the account that makes
  // this true is saved *during* the session, so a boot-only read is still
  // false at the moment "Add account" signs the device out - which is exactly
  // when this has to be true to skip onboarding.
  useEffect(() => {
    getSavedAccounts().then((list) => setHasSavedAccounts(list.length > 0));
  }, [isLoggedIn]);

  // Background OTA update check at startup
  const [startupUpdateInfo, setStartupUpdateInfo] = useState(null);
  const [showUpdateModal, setShowUpdateModal] = useState(false);

  // If the user triggered a rollback on an older iOS binary whose embedded SQLite row still
  // carried a legacy `<channel>-rollback` header, finish switching into embedded on cold start.
  useEffect(() => {
    completePendingRollbackIfNeeded().catch(() => {});
  }, []);

  useEffect(() => {
    // Only check for updates when splash/loading has finished, the user is logged in,
    // and both OTA updates and startup checking are enabled in settings.
    if (showSplash || isLoading || !isLoggedIn) return;
    if (!isOtaEnabled() || !isStartupCheckEnabled()) return;

    let isMounted = true;
    const checkStartupUpdate = async () => {
      try {
        console.log("[OTA Startup] Running background startup update check...");
        const res = await checkUpdateAvailable();
        if (!isMounted) return;
        console.log(`[OTA Startup] Startup check finished: status="${res.status}", isAvailable=${res.isAvailable}`);
        if (res.updateInfo && !shouldPromptAtStartup(res.updateInfo)) {
          return;
        }
        if (res.isAvailable && res.updateInfo) {
          setStartupUpdateInfo(res.updateInfo);
          setShowUpdateModal(true);
        } else if (res.status === "native_base_outdated" && res.updateInfo) {
          setStartupUpdateInfo({
            ...res.updateInfo,
            isBaseOutdated: true,
            minNativeBuild: res.minNativeRequired,
            currentNativeBuild: res.currentNativeBuild,
          });
          setShowUpdateModal(true);
        }
      } catch (e) {
        console.error("[OTA Startup] Startup OTA check error:", e?.message || e);
      }
    };

    const timer = setTimeout(checkStartupUpdate, 2000);
    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, [showSplash, isLoading, isLoggedIn]);

  // Request an in-app store review on the 2nd app open (and no more after that).
  // We wait until the user is logged in and the splash is gone so the dialog
  // doesn't interrupt onboarding or the loading screen.
  useEffect(() => {
    if (showSplash || isLoading || !isLoggedIn) return;

    const REQUEST_REVIEW_AFTER = 2;
    const STORAGE_KEY_OPENS = "app_open_count";
    const STORAGE_KEY_REVIEWED = "store_review_requested";

    // Don't ask again once we've already triggered the prompt.
    if (storage.getBoolean(STORAGE_KEY_REVIEWED)) return;

    const prev = storage.getNumber(STORAGE_KEY_OPENS) ?? 0;
    const next = prev + 1;
    storage.set(STORAGE_KEY_OPENS, next);

    if (next >= REQUEST_REVIEW_AFTER) {
      StoreReview.isAvailableAsync().then((available) => {
        if (!available) return;
        // Mark before requesting so a crash/race never double-prompts.
        storage.set(STORAGE_KEY_REVIEWED, true);
        // Small delay so the home feed has time to settle before the OS dialog appears.
        setTimeout(() => {
          StoreReview.requestReview().catch(() => {});
        }, 2000);
      });
    }
  // Run once when the app becomes "ready" (logged in, splash gone).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoggedIn, showSplash, isLoading]);

  const navigationRef = useRef(null);
  const pendingDeepLinkQueue = useRef([]);

  // These screens fetch their data once in a mount-only effect keyed off
  // their own local state, not off route.params changes. navigate() to a
  // screen name already in the stack doesn't remount it - it just merges the
  // new params into the existing instance - so e.g. opening a link to post B
  // while post A's PostScreen is still on the stack silently updated params
  // that nothing re-read, and the screen kept showing post A. push() always
  // mounts a fresh instance, so the new target's data actually loads. (Same
  // fix as ProfileScreen's Message button - see ConversationScreen history.)
  // MainScreens/PointWalletScreen aren't in this list: MainScreens is the
  // persistent tab container and its story deep-link effect already re-runs
  // off route.params changes, so re-pushing it would stack a duplicate tab
  // bar on top of itself instead of reusing the singleton.
  const DEEP_LINK_TARGETS_NEEDING_FRESH_SCREEN = ["PostScreen", "ConversationScreen", "ProfileScreen"];

  const navigateToDeepLinkTarget = (target) => {
    if (!target || !navigationRef.current) return;

    // Group invite links aren't a real registered screen - joining is an async API
    // call, so resolve the conversation id first and only then push the thread.
    if (target.screen === "GroupJoin") {
      const { token } = target.params || {};
      if (!token) return;
      joinGroupViaInvite(token)
        .then((res) => {
          const joinedConversationId = res?.data?.conversation_id;
          if (!joinedConversationId || !navigationRef.current) return;
          navigationRef.current.dispatch({
            type: "PUSH",
            payload: { name: "ConversationScreen", params: { conversationId: joinedConversationId } },
          });
        })
        .catch((error) => {
          console.warn("[DeepLink] failed to join group via invite", error?.response?.data || error?.message);
          Toast.show({
            type: "error",
            text1: i18n.t("chatConversation.inviteLinkError", "Không thể tham gia nhóm qua lời mời."),
          });
        });
      return;
    }

    // The container ref only implements the base NavigationHelpers surface
    // (navigate/goBack/reset/dispatch, no `.push`) - `.push` only exists on
    // the `navigation` prop a stack screen receives, which is why calling
    // navigationRef.current.push(...) threw "not a function". Dispatching a
    // stack PUSH action directly (what StackActions.push() builds under the
    // hood) is the container-ref equivalent, with no extra dependency needed.
    if (DEEP_LINK_TARGETS_NEEDING_FRESH_SCREEN.includes(target.screen)) {
      navigationRef.current.dispatch({
        type: "PUSH",
        payload: { name: target.screen, params: target.params },
      });
    } else {
      navigationRef.current.navigate(target.screen, target.params);
    }
  };

  const enqueueDeepLinkTarget = (target) => {
    if (!target) return;
    pendingDeepLinkQueue.current.push(target);
  };

  const flushPendingDeepLinks = () => {
    if (!isLoggedIn || !navigationRef.current) return;

    while (pendingDeepLinkQueue.current.length > 0) {
      const nextTarget = pendingDeepLinkQueue.current.shift();
      if (nextTarget) {
        navigateToDeepLinkTarget(nextTarget);
      }
    }
  };

  // Handle deep links (custom scheme: com.fatties.youth://post/<id> or story/<id>)
  useEffect(() => {
    // App opened from a cold start via deep link
    Linking.getInitialURL().then((url) => {
      if (url) {
        console.log("[DeepLink] getInitialURL", url);
        const target = parseDeepLink(url);
        console.log("[DeepLink] parsed initial target", target);
        if (target) {
          enqueueDeepLinkTarget(target);
          flushPendingDeepLinks();
        }
      }
    });

    // App brought to foreground via deep link while already running
    const subscription = Linking.addEventListener("url", ({ url }) => {
      console.log("[DeepLink] Linking event url", url);
      const target = parseDeepLink(url);
      console.log("[DeepLink] parsed event target", target);
      if (!target) return;

      if (isLoggedIn && navigationRef.current) {
        navigateToDeepLinkTarget(target);
      } else {
        enqueueDeepLinkTarget(target);
      }
    });

    return () => subscription.remove();
  }, [isLoggedIn]);

  // Handle incoming YouTube / YouTube Music shares.
  // expo-share-intent populates shareIntent when the OS delivers a share to
  // our app (Android ACTION_SEND or iOS Share Extension). If the shared text
  // contains a YouTube URL we extract the video ID, build the embed HTML and
  // open CreatePostScreen with it pre-filled.
  useEffect(() => {
    if (!shareIntent || !shareIntent.text) return;
    const text = shareIntent.text;
    const ytShare = parseYouTubeShare(text);
    if (!ytShare) return;

    resetShareIntent();

    const navigate = () => {
      if (!navigationRef.current) return;
      navigationRef.current.navigate("CreatePostScreen", {
        initialContent: ytShare.embedHtml,
        initialTitle: "",
      });
    };

    if (isLoggedIn && navigationRef.current) {
      navigate();
    } else {
      // Wait until the user is logged in and navigation is mounted
      const checkInterval = setInterval(() => {
        if (isLoggedIn && navigationRef.current) {
          clearInterval(checkInterval);
          navigate();
        }
      }, 300);
      setTimeout(() => clearInterval(checkInterval), 30000);
    }
  }, [shareIntent, isLoggedIn]);

  // Navigate (or queue for later) when a push notification is tapped
  useEffect(() => {
    const sub = DeviceEventEmitter.addListener('NAVIGATE_FROM_NOTIFICATION', (target) => {
      console.log('[Push] App.js received NAVIGATE_FROM_NOTIFICATION', {
        target,
        isLoggedIn,
        hasNavigationRef: !!navigationRef.current,
      });
      if (!target) return;
      if (isLoggedIn && navigationRef.current) {
        navigateToDeepLinkTarget(target);
      } else {
        enqueueDeepLinkTarget(target);
      }
    });
    return () => sub.remove();
  }, [isLoggedIn]);

  // Once nav is ready + user is logged in, flush the pending deep links
  const handleNavigationReady = () => {
    flushPendingDeepLinks();
  };

  // Also flush when user logs in after app was already open (e.g. opened link while logged out)
  useEffect(() => {
    if (isLoggedIn) {
      // Small delay to ensure navigator is fully mounted after login
      setTimeout(() => {
        flushPendingDeepLinks();
      }, 500);
    }
  }, [isLoggedIn]);

  const handleSplashFinish = () => {
    setShowSplash(false);
  };

  const effectiveBarStyle = barStyle || (isDarkMode ? "light-content" : "dark-content");
  const effectiveStatusBarColor = statusBarColor || "transparent";

  // handleNavigationStateChange is handed to NavigationContainer, which may
  // cache the callback via its own ref-sync effect and invoke a render-old
  // closure when a navigation event fires in the same tick (observed on
  // Android: onStateChange applied a stale barStyle from before a theme
  // toggle had been picked up). Mutating a ref during render — safe, since it
  // doesn't trigger a re-render or read stale state — guarantees the resync
  // handler always sees the latest computed value regardless of when it's
  // actually invoked.
  const latestStatusBarRef = useRef({ effectiveBarStyle, effectiveStatusBarColor });
  latestStatusBarRef.current = { effectiveBarStyle, effectiveStatusBarColor };

  // Observability only, both platforms: logs whenever the computed status bar
  // value changes so iOS behavior can be compared against Android in Metro
  // logs. Does not call any native StatusBar API — iOS relies entirely on the
  // declarative <StatusBar> below, which historically doesn't suffer the
  // native "drift" that necessitates Android's imperative resync further down.
  useEffect(() => {
    if (__DEV__) {
      console.log("[StatusBar] computed value changed", {
        platform: Platform.OS,
        isDarkMode,
        effectiveBarStyle,
        effectiveStatusBarColor,
      });
    }
  }, [effectiveBarStyle, effectiveStatusBarColor, isDarkMode]);

  // Android only: the declarative <StatusBar> below only re-issues its native
  // call when these computed values actually change. Most screens (e.g.
  // Settings, About) never touch StatusBarContext at all, so navigating
  // between them keeps the same computed value — but the native bar can
  // still visually drift after a screen transition (icons revert to the
  // wrong color and stay stuck until the app restarts). Re-applying on every
  // navigation state change forces Android to resync regardless of whether
  // the JS-computed value changed.
  useEffect(() => {
    if (Platform.OS !== "android") return;
    if (__DEV__) {
      console.log("[StatusBar] App effect resync", { effectiveBarStyle, effectiveStatusBarColor });
    }
    StatusBar.setBarStyle(effectiveBarStyle, true);
    StatusBar.setBackgroundColor(effectiveStatusBarColor, true);
  }, [effectiveBarStyle, effectiveStatusBarColor]);

  const handleNavigationStateChange = () => {
    if (Platform.OS !== "android") return;
    const { effectiveBarStyle: latestBarStyle, effectiveStatusBarColor: latestColor } =
      latestStatusBarRef.current;
    if (__DEV__) {
      console.log("[StatusBar] onStateChange resync", {
        route: navigationRef.current?.getCurrentRoute?.()?.name,
        effectiveBarStyle: latestBarStyle,
        effectiveStatusBarColor: latestColor,
      });
    }
    StatusBar.setBarStyle(latestBarStyle, true);
    StatusBar.setBackgroundColor(latestColor, true);
  };

  if (showSplash || !i18nReady) {
    return <SplashScreen onFinish={handleSplashFinish} />;
  }

  if (isLoading || languageChosen === null || hasSavedAccounts === null || settingsPending === null) {
    return (
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: theme.background }}>
        <LottieView
          source={require("./app/assets/refresh.json")}
          style={{
            width: 70,
            height: 70,
          }}
          loop
          autoPlay
        />
        <Text style={{ color: theme.text }}>{t('home.loading')}</Text>
      </View>
    );
  }

  return (
    <>
      <StatusBar
        barStyle={effectiveBarStyle}
        backgroundColor={effectiveStatusBarColor}
        translucent={true}
        animated={true}
      />
      <NavigationContainer
        theme={navigationTheme}
        ref={navigationRef}
        onReady={handleNavigationReady}
        onStateChange={handleNavigationStateChange}
      >
        <Stack.Navigator
          initialRouteName={
            !isLoggedIn && hasSavedAccounts === false && languageChosen === false
              ? "LanguageSelect"
              : !isLoggedIn && hasSavedAccounts === false && settingsPending
              ? "FirstLaunchSettings"
              : undefined
          }
          screenLayout={(props) => <SheetAwareScreen {...props} />}
          screenOptions={({ navigation, route }) => ({
            headerStyle: {
              backgroundColor: theme.headerBackground,
              elevation: 0,
              shadowOpacity: 0,
              borderBottomWidth: 0,
              shadowOffset: { height: 0, width: 0 },
            },
            headerTitleStyle: {
              color: theme.text,
            },
            headerTintColor: theme.primary,
            headerTitleContainerStyle: {
              paddingVertical: 10,
            },
            // The stack's own header, same reason as SheetAwareScreen.
            ...(isIosSheet(navigation, route) ? { headerStatusBarHeight: 0 } : null),
          })}
        >
          {isLoggedIn ? (
            <>
              <Stack.Screen
                options={{
                  title: "Trang chính",
                  headerShown: false,
                  gestureEnabled: false,
                  animation: FADE_ANIMATION,
                }}
                name="MainScreens"
                component={MainScreens}
              />
              <Stack.Screen
                options={{
                  title: "Tìm kiếm",
                  headerShown: false,
                  gestureEnabled: false,
                  animation: FADE_ANIMATION,
                }}
                name="SearchScreen"
                component={SearchScreen}
              />
              <Stack.Screen
                name="PostScreen"
                options={{
                  title: t('post.details'),
                  headerBackTitleVisible: false,
                  headerTransparent: true,
                  headerLeft: (props) => (
                    <LiquidButton size={40} providerId="PostScreen" onPress={props.onPress} containerStyle={{ marginLeft: Platform.OS === 'ios' ? 0 : 16 }}>
                      <Ionicons name="arrow-back" size={22} color={theme.text} />
                    </LiquidButton>
                  ),
                  headerStyle: {
                    backgroundColor: "transparent",
                    elevation: 0,
                    shadowOpacity: 0,
                    borderBottomWidth: 0,
                    shadowOffset: { height: 0, width: 0 },
                  },
                  headerTitleStyle: {
                    color: theme.text,
                    textShadowColor: isDarkMode ? '#000' : '#FFF',
                    textShadowOffset: { width: 0, height: 1 },
                    textShadowRadius: 4,
                  }
                }}
                component={PostScreen}
              />
              <Stack.Screen
                name="ProfileScreen"
                options={{
                  title: "Trang cá nhân",
                  headerBackButtonDisplayMode: "minimal",
                  headerShown: false,
                }}
                component={ProfileScreen}
              />
              <Stack.Screen
                name="CreatePostScreen"
                options={{
                  title: "Tạo bài viết",
                  headerShown: false,
                  presentation: "modal",
                  gestureResponseDistance: Dimensions.get("window").height,
                }}
                component={CreatePostScreen}
              />
              <Stack.Screen
                name="PostEditScreen"
                options={{
                  title: "Chỉnh sửa bài viết",
                  headerShown: false,
                  presentation: "modal",
                }}
                component={PostEditScreen}
              />
              <Stack.Screen
                name="EditProfileScreen"
                options={{
                  title: "Chỉnh sửa trang cá nhân",
                  headerShown: false,
                  presentation: "modal",
                  gestureEnabled: true,
                  // No custom animation: with one, iOS shows the modal full
                  // screen instead of as a sheet, while SheetAwareScreen still
                  // treats it as a sheet (top inset 0), which put the header
                  // buttons under the status bar. A sheet slides up anyway;
                  // Android, where a modal is not a sheet, keeps the slide.
                  animation: Platform.OS === "android" ? "slide_from_bottom" : "default",
                }}
                component={EditProfileScreen}
              />
              <Stack.Screen
                name="ProfileDetailScreen"
                component={ProfileDetailScreen}
                options={{ headerShown: false }}
              />
              <Stack.Screen
                name="ReportScreen"
                component={ReportNavigator}
                options={{
                  headerShown: false,
                  presentation: "modal",
                }}
              />
              <Stack.Screen
                name="FeedbackScreen"
                component={FeedbackScreen}
                options={{
                  headerShown: false,
                  presentation: "modal",
                  gestureResponseDistance: Dimensions.get("window").height,
                }}
              />
              <Stack.Screen
                name="ConfessionScreen"
                component={ConfessionScreen}
                options={{
                  headerShown: false,
                }}
              />
              <Stack.Screen
                name="WrappedScreen"
                component={WrappedScreen}
                options={{
                  headerShown: false,
                }}
              />
              <Stack.Screen
                name="Settings"
                component={SettingsScreen}
                options={{
                  headerShown: false,
                }}
              />
              <Stack.Screen
                name="AppUpdatesScreen"
                component={AppUpdatesScreen}
                options={{
                  headerShown: false,
                }}
              />
              <Stack.Screen
                name="AboutScreen"
                component={AboutScreen}
                options={{
                  headerShown: false,
                }}
              />
              <Stack.Screen
                name="EasterEggScreen"
                component={EasterEggScreen}
                options={{
                  headerShown: false,
                }}
              />
              <Stack.Screen
                name="DevConsoleScreen"
                component={DevConsoleScreen}
                options={{
                  headerShown: false,
                }}
              />
              <Stack.Screen
                name="TermsOfServiceScreen"
                component={TermsOfServiceScreen}
                options={{
                  headerShown: false,
                }}
              />
              <Stack.Screen
                name="PrivacyPolicyScreen"
                component={PrivacyPolicyScreen}
                options={{
                  headerShown: false,
                }}
              />
              <Stack.Screen
                name="LinkSafetyScreen"
                component={LinkSafetyScreen}
                options={{
                  headerShown: false,
                }}
              />
              <Stack.Screen
                name="SecurityScreen"
                component={SecurityScreen}
                options={{
                  headerShown: false,
                }}
              />
              <Stack.Screen
                name="TwoFactorScreen"
                component={TwoFactorScreen}
                options={{
                  headerShown: false,
                }}
              />
              <Stack.Screen
                name="DevicesScreen"
                component={DevicesScreen}
                options={{
                  headerShown: false,
                }}
              />
              <Stack.Screen
                name="PasskeysScreen"
                component={PasskeysScreen}
                options={{
                  headerShown: false,
                }}
              />
              <Stack.Screen
                name="ProfileCustomizerScreen"
                component={ProfileCustomizerScreen}
                options={{
                  headerShown: false,
                }}
              />
              <Stack.Screen
                name="BlockedUsersScreen"
                component={BlockedUsersScreen}
                options={{
                  headerShown: false,
                }}
              />
              <Stack.Screen
                name="AppIconScreen"
                component={AppIconScreen}
                options={{
                  headerShown: false,
                }}
              />
              <Stack.Screen
                name="StudentVerificationScreen"
                component={StudentVerificationScreen}
                options={{
                  headerShown: false,
                }}
              />
              <Stack.Screen
                name="EmailVerifySuccessScreen"
                component={EmailVerifySuccessScreen}
                options={{
                  headerShown: false,
                  animation: "slide_from_bottom",
                }}
              />
              <Stack.Screen
                name="NotificationSettingsScreen"
                component={NotificationSettingsScreen}
                options={{
                  headerShown: false,
                }}
              />
              <Stack.Screen
                name="SavedPostsScreen"
                component={SavedPostsScreen}
                options={{
                  headerShown: false,
                }}
              />
              <Stack.Screen
                name="ActivityScreen"
                component={ActivityScreen}
                options={{
                  headerShown: false,
                }}
              />
              <Stack.Screen
                name="LikedPostsScreen"
                component={LikedPostsScreen}
                options={{
                  headerShown: false,
                }}
              />
              <Stack.Screen
                name="CreateStory"
                options={{
                  headerShown: false,
                  presentation: "transparentModal",
                  animation: "slide_from_bottom",
                  gestureEnabled: false,
                }}
                component={CreateStoryScreen}
              />
              <Stack.Screen
                name="CategoryScreen"
                component={CategoryScreen}
                options={{ headerShown: false }}
              />
              <Stack.Screen
                name="MemberRankingScreen"
                component={MemberRankingScreen}
                options={{ headerShown: false }}
              />
              <Stack.Screen
                name="PointWalletScreen"
                component={PointWalletScreen}
                options={{ headerShown: false }}
              />
              <Stack.Screen
                name="GiftShopScreen"
                component={WebAppScreen}
                initialParams={{ site: "giftshop" }}
                options={{ headerShown: false }}
              />
              <Stack.Screen
                name="AdminWebScreen"
                component={WebAppScreen}
                initialParams={{ site: "admin" }}
                options={{ headerShown: false }}
              />
              <Stack.Screen
                name="PrintRequestsScreen"
                component={WebAppScreen}
                initialParams={{ site: "print" }}
                options={{ headerShown: false }}
              />
              <Stack.Screen
                name="DepositScreen"
                component={DepositScreen}
                options={{ headerShown: false }}
              />
              <Stack.Screen
                name="WithdrawScreen"
                component={WithdrawScreen}
                options={{ headerShown: false }}
              />
              <Stack.Screen
                name="ConversationScreen"
                component={ConversationScreen}
                options={{ headerShown: false }}
              />
              <Stack.Screen
                name="NewConversationScreen"
                options={{
                  headerShown: false,
                  presentation: "transparentModal",
                  animation: "slide_from_bottom",
                  gestureEnabled: false,
                }}
                component={NewConversationScreen}
              />
              <Stack.Screen
                name="CreateGroupScreen"
                options={{
                  headerShown: false,
                  presentation: "transparentModal",
                  animation: "slide_from_bottom",
                  gestureEnabled: false,
                }}
                component={CreateGroupScreen}
              />
              <Stack.Screen
                name="GroupInfoScreen"
                component={GroupInfoScreen}
                options={{ headerShown: false }}
              />
              <Stack.Screen
                name="MediaGalleryScreen"
                component={MediaGalleryScreen}
                options={{ headerShown: false }}
              />
              <Stack.Screen
                name="AddGroupMembersScreen"
                options={{
                  headerShown: false,
                  presentation: "modal",
                }}
                component={AddGroupMembersScreen}
              />
              <Stack.Screen
                name="ExploreScreen"
                component={ExploreScreen}
                options={{ headerShown: false }}
              />
              <Stack.Screen
                name="ForumScreen"
                component={ForumScreen}
                options={{ headerShown: false }}
              />
              <Stack.Screen
                name="GamesScreen"
                component={GamesScreen}
                options={{ headerShown: false }}
              />
              <Stack.Screen
                name="GamePlayScreen"
                component={GamePlayScreen}
                options={{ headerShown: false }}
              />
              <Stack.Screen
                name="QuizScreen"
                component={QuizScreen}
                options={{ headerShown: false }}
              />
              <Stack.Screen
                name="CustomQuizCreateScreen"
                component={CustomQuizCreateScreen}
                options={{ headerShown: false }}
              />
              <Stack.Screen
                name="UniversityScreen"
                component={UniversityScreen}
                options={{ headerShown: false }}
              />
              <Stack.Screen
                name="ScoreLookupScreen"
                component={ScoreLookupScreen}
                options={{ headerShown: false }}
              />
              <Stack.Screen
                name="ScoreLookupThptScreen"
                component={ScoreLookupThptScreen}
                options={{ headerShown: false }}
              />
              <Stack.Screen
                name="ScoreLookupGrade10Screen"
                component={ScoreLookupGrade10Screen}
                options={{ headerShown: false }}
              />
              <Stack.Screen
                name="TimetableScreen"
                component={TimetableScreen}
                options={{ headerShown: false }}
              />
              <Stack.Screen
                name="TimetableEditScreen"
                component={TimetableEditScreen}
                options={{
                  headerShown: false,
                  presentation: "modal",
                  // Only the top edge drags the sheet down: the editor scrolls and has time pickers.
                  gestureResponseDistance: 80,
                }}
              />
              <Stack.Screen
                name="StudyMaterialScreen"
                component={StudyMaterialScreen}
                options={{ headerShown: false }}
              />
              <Stack.Screen
                name="StudyMaterialDetailScreen"
                component={StudyMaterialDetailScreen}
                options={{ headerShown: false }}
              />
              <Stack.Screen
                name="UploadStudyMaterialScreen"
                component={UploadStudyMaterialScreen}
                options={{ headerShown: false }}
              />
              <Stack.Screen
                name="StoryViewersScreen"
                component={StoryViewersScreen}
                options={{
                  headerShown: false,
                }}
              />
              <Stack.Screen
                name="ArchiveScreen"
                component={ArchiveScreen}
                options={{
                  headerShown: false,
                }}
              />
            </>
          ) : (
            <>
              {/* Welcome is declared FIRST on purpose. React Navigation falls
                  back to the first screen in the list whenever initialRouteName
                  is undefined or resolves before hasSavedAccounts has loaded,
                  so the safe default for an already-onboarded device has to be
                  the one at the top - otherwise a momentary sign-out (Add
                  account / Switch account) drops the person back into language
                  and preference onboarding. */}
              <Stack.Screen
                name="Welcome"
                options={{
                  title: "Chào mừng đến với CYO",
                  headerShown: false,
                  animation: FADE_ANIMATION,
                }}
                component={WelcomeScreen}
              />
              <Stack.Screen
                name="LanguageSelect"
                options={{
                  title: "Chọn ngôn ngữ",
                  headerShown: false,
                  animation: FADE_ANIMATION,
                }}
                component={LanguageSelectScreen}
              />
              <Stack.Screen
                name="FirstLaunchSettings"
                options={{
                  title: "Tuỳ chỉnh trải nghiệm",
                  headerShown: false,
                  animation: FADE_ANIMATION,
                }}
                component={FirstLaunchSettingsScreen}
              />
              <Stack.Screen
                name="Login"
                options={{ title: "Đăng nhập", headerShown: false }}
                component={LoginScreen}
              />
              <Stack.Screen
                name="Signup"
                options={{ title: "Đăng ký", headerShown: false }}
                component={SignupScreen}
              />
              <Stack.Screen
                name="ForgotPassword"
                options={{ title: "Quên mật khẩu", headerShown: false }}
                component={ForgotPasswordScreen}
              />
              <Stack.Screen
                name="TwoFactorChallenge"
                options={{ title: "Xác thực hai lớp", headerShown: false }}
                component={TwoFactorChallengeScreen}
              />
              <Stack.Screen
                name="TermsOfServiceScreen"
                component={TermsOfServiceScreen}
                options={{
                  headerShown: false,
                }}
              />
              <Stack.Screen
                name="PrivacyPolicyScreen"
                component={PrivacyPolicyScreen}
                options={{
                  headerShown: false,
                }}
              />
              <Stack.Screen
                name="LinkSafetyScreen"
                component={LinkSafetyScreen}
                options={{
                  headerShown: false,
                }}
              />
            </>
          )}
        </Stack.Navigator>
      </NavigationContainer>
      {/* Shake the phone -> screenshot + feedback form (toggle in Settings) */}
      <ShakeToReport navigationRef={navigationRef} />
      {/* Posts, stories and attachments going up in the background */}
      <UploadStatusBar />
      {/* A login on another device waiting to be approved here (2FA) */}
      <LoginApprovalPrompt />
      <CustomAlertProvider />
      <UpdatePromptModal
        visible={showUpdateModal}
        updateInfo={startupUpdateInfo}
        onDismiss={() => setShowUpdateModal(false)}
        onLater={(info) => rememberSkippedStartupUpdate(info?.id)}
      />
    </>
  );
};

export default () => {
  // Bumped by AuthContext when the active account changes. Keying the whole
  // provider tree on it throws every context and the navigator away and
  // mounts them again from storage - a cold start without a native reload
  // (see SessionContext for why the native reload was dropped).
  const [sessionKey, setSessionKey] = useState(0);
  const resetSession = useCallback(() => {
    // An upload still running would finish under the new account's token.
    cancelAllUploads();
    setSessionKey((k) => k + 1);
  }, []);

  return (
    <TailwindProvider>
      <GestureHandlerRootView style={{ flex: 1 }}>
        {/* SafeAreaProvider and KeyboardProvider hold native state, not
            per-account state, so they stay outside the keyed subtree and
            are not torn down and recreated on every account switch. */}
        <SafeAreaProvider>
          <KeyboardProvider>
            <SessionResetContext.Provider value={resetSession}>
              <MultiContextProvider key={sessionKey}>
                <App skipSplash={sessionKey > 0} />
              </MultiContextProvider>
            </SessionResetContext.Provider>
          </KeyboardProvider>
        </SafeAreaProvider>
        <AppToast topOffset={60} />
      </GestureHandlerRootView>
    </TailwindProvider>
  );
};

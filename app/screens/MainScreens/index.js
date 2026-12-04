import React, { useState, useEffect, useLayoutEffect, useRef, memo, useCallback, useContext, useMemo } from "react";
import { AccessibilityInfo, Dimensions, I18nManager, View, Platform, StyleSheet, Animated, Easing, DeviceEventEmitter, TouchableWithoutFeedback, TouchableOpacity, Text, useWindowDimensions } from "react-native";
import Sidebar from "../../components/Sidebar";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { useIsFocused } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import HomeScreen from "./HomeScreen";
import SameHeader from "../../components/SameHeader";
import ExploreScreen from "./ExploreScreen";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import ChatScreen from "./ChatScreen";
import NotificationScreen from "./NotificationScreen";
import ProfileScreen from "./ProfileScreen";
import FastImage from "../../components/FastImage";
import { AvatarFrameWrap } from "../../components/profile/AvatarFrame";
import { useOwnProfileTheme } from "../../utils/ownProfileTheme";
import { AuthContext } from "../../contexts/AuthContext";
import { useUnreadCountsContext } from "../../contexts/UnreadCountsContext";
import { useTheme } from "../../contexts/ThemeContext";
import { useTranslation } from "react-i18next";
import { AndroidGlassBackdrop, isIOS26Glass } from "../../components/GlassModules";
import LiquidTabBar from "../../components/LiquidTabBar";
import { markNotificationsSeen } from "../../services/api/Api";
import AccountSwitcherModal from "../../components/AccountSwitcherModal";
import { getNativeTabAvatarIcons } from "../../utils/nativeTabAvatar";
import CbhTabBarLongPress from "../../../modules/cbh-tabbar-longpress";

const TAB_TRANSITION_DURATION = 260;
const TAB_TRANSITION_EASING = Easing.bezier(0.22, 1, 0.36, 1);
const TAB_SLIDE_TRANSITION_SPEC = {
  animation: "timing",
  config: {
    duration: TAB_TRANSITION_DURATION,
    easing: TAB_TRANSITION_EASING,
  },
};
const NATIVE_FALLBACK_OFFSET = 32;
const NATIVE_FALLBACK_DURATION = 220;

const TabTransitionContext = React.createContext(null);

const ScreenWrapper = ({ tabIndex, children }) => {
  const { theme } = useTheme();
  const isFocused = useIsFocused();
  const transitionRef = useContext(TabTransitionContext);
  const wasFocusedRef = useRef(
    transitionRef?.current ? transitionRef.current.currentIndex === tabIndex : isFocused
  );
  const translateX = useRef(new Animated.Value(0)).current;

  useLayoutEffect(() => {
    if (isFocused && !wasFocusedRef.current) {
      const info = transitionRef?.current;
      if (info) {
        const fromIndex = info.currentIndex;
        info.currentIndex = tabIndex;
        if (info.enabled && fromIndex !== tabIndex) {
          const rtlFactor = I18nManager.isRTL ? -1 : 1;
          const dir = (tabIndex > fromIndex ? 1 : -1) * rtlFactor;
          translateX.stopAnimation();
          translateX.setValue(dir * NATIVE_FALLBACK_OFFSET);
          Animated.timing(translateX, {
            toValue: 0,
            duration: NATIVE_FALLBACK_DURATION,
            easing: TAB_TRANSITION_EASING,
            useNativeDriver: true,
          }).start();
        }
      }
    }
    wasFocusedRef.current = isFocused;
  }, [isFocused, tabIndex, transitionRef, translateX]);

  if (transitionRef?.current?.useFallbackWrapper) {
    return (
      <Animated.View style={{ flex: 1, backgroundColor: theme.background, transform: [{ translateX }] }}>
        {children}
      </Animated.View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      {children}
    </View>
  );
};

const Tab = createBottomTabNavigator();

const ANDROID_ICON_MAP = {
  Home: { focused: "home", outline: "home-outline" },
  Explore: { focused: "compass", outline: "compass-outline" },
  Chat: { focused: "chatbubble", outline: "chatbubble-outline" },
  Notifications: { focused: "notifications", outline: "notifications-outline" },
};

const TAB_BAR_HEIGHT = 58;
const TAB_BAR_RADIUS = 29;
const TAB_BAR_INSET = 5;
const TAB_ROUTES = ["Home", "Explore", "Chat", "Notifications", "Profile"];

// Rendered as its own top-level component (not via Tab.Navigator's `tabBar`
// render prop) and driven directly by MainScreens' own `currentRoute` state
// and navigation.
const CustomTabBar = memo(({ activeRouteName, onTabPress, onHomeLongPress, onProfileLongPress, chatUnreadCount, notificationUnreadCount, avatarUrl, username }) => {
  const { isDarkMode } = useTheme();
  const ownTheme = useOwnProfileTheme(username);
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();

  const bottomOffset = insets.bottom > 0 ? insets.bottom + 4 : 16;
  const avatarBg = isDarkMode ? "rgba(22, 22, 26, 0.86)" : "rgba(255, 255, 255, 0.86)";

  // LiquidTabBar draws the glass capsule, the draggable selection pill and
  // the tabs; this only describes each tab's icon. `render` is called for
  // both looks (focused / not) because the bar cross-fades them as the pill
  // passes over - so the icon must not depend on which route is current.
  const items = useMemo(
    () =>
      TAB_ROUTES.map((name) => {
        const icons = ANDROID_ICON_MAP[name];
        return {
          key: name,
          label: t(`navigation.${name.toLowerCase()}`),
          badge:
            name === "Chat" ? chatUnreadCount : name === "Notifications" ? notificationUnreadCount : 0,
          onLongPress:
            name === "Home" ? onHomeLongPress : name === "Profile" ? onProfileLongPress : undefined,
          render: ({ focused, color }) => {
            if (name === "Profile") {
              if (!avatarUrl) {
                return <Ionicons name={focused ? "person" : "person-outline"} size={25} color={color} />;
              }
              return (
                <AvatarFrameWrap theme={ownTheme} size={28} style={{ alignItems: "center", justifyContent: "center" }}>
                  <View
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 14,
                      borderWidth: focused ? 2 : 1,
                      borderColor: focused ? color : isDarkMode ? "rgba(255, 255, 255, 0.25)" : "rgba(0, 0, 0, 0.14)",
                      overflow: "hidden",
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: avatarBg,
                    }}
                  >
                    <FastImage source={{ uri: avatarUrl }} style={{ width: 28, height: 28, borderRadius: 14 }} />
                  </View>
                </AvatarFrameWrap>
              );
            }
            return (
              <Ionicons
                name={focused ? icons?.focused : icons?.outline}
                size={name === "Chat" ? 24 : 25}
                color={color}
              />
            );
          },
        };
      }),
    [t, chatUnreadCount, notificationUnreadCount, onHomeLongPress, onProfileLongPress, avatarUrl, ownTheme, isDarkMode, avatarBg]
  );

  return (
    <View
      pointerEvents="box-none"
      style={{ position: "absolute", bottom: bottomOffset, left: 20, right: 20, zIndex: 99 }}
    >
      <LiquidTabBar
        items={items}
        activeKey={activeRouteName}
        onSelect={onTabPress}
        height={TAB_BAR_HEIGHT}
        radius={TAB_BAR_RADIUS}
        inset={TAB_BAR_INSET}
      />
    </View>
  );
});

// Returns a tabBarIcon function using SF Symbols on iOS and Material Symbols
// on Android — the native tab bar renders these natively, no icon library needed.
const tabIcon = (sfFilled, sfOutline, materialName) => ({ focused }) =>
  Platform.select({
    ios: { type: "sfSymbol", name: focused ? sfFilled : sfOutline },
    android: { type: "materialSymbol", name: materialName },
  });

const HOME_TAB_ICON = tabIcon("house.fill", "house", "home");
const EXPLORE_TAB_ICON = tabIcon("safari.fill", "safari", "explore");
const CHAT_TAB_ICON = tabIcon("bubble.left.fill", "bubble.left", "chat_bubble");
const NOTIFICATIONS_TAB_ICON = tabIcon("bell.fill", "bell", "notifications");
const FALLBACK_PROFILE_TAB_ICON = tabIcon("person.crop.circle.fill", "person.crop.circle", "person");

// Defined outside MainScreens so its identity is stable across re-renders.
// Re-mounting it would remount the entire Tab.Navigator, causing tab-switch lag.
// react-native-liquid-glassmorphism needs no ancestor provider (each
// LiquidGlassView captures its own backdrop), so this is now a passthrough.
const TabWrapper = ({ children }) => children;

export default function MainScreens({ navigation: stackNavigation }) {
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const { theme, isDarkMode, liquidGlassEnabled } = useTheme();
  // On iPhone running iOS 26+ with Liquid Glass enabled, use Apple's real native
  // UITabBar via @react-navigation/bottom-tabs + react-native-screens — the exact
  // same native Liquid Glass bar used by Threads (zero-blur chromatic magnifying
  // loupe, adaptive dark resting capsule, scroll-down minimize, and circular
  // avatar icon). Android, iPad (where UIKit moves the system tab bar to the top),
  // iOS < 26, and Liquid-Glass-off mode keep CustomTabBar (LiquidTabBar).
  const isNativeIos26TabBar = isIOS26Glass && !Platform.isPad && liquidGlassEnabled;
  const isCustomTabBar = !isNativeIos26TabBar;
  const [currentRoute, setCurrentRoute] = useState("Home");
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then((enabled) => {
        if (mounted) setReduceMotion(!!enabled);
      })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.("reduceMotionChanged", (enabled) => {
      setReduceMotion(!!enabled);
    });
    return () => {
      mounted = false;
      sub?.remove?.();
    };
  }, []);

  const hasNativeTabTransition = useMemo(() => {
    try {
      return Boolean(CbhTabBarLongPress?.hasNativeTabTransition?.());
    } catch {
      return false;
    }
  }, []);

  const tabTransitionRef = useRef({
    currentIndex: 0,
    enabled: false,
    useFallbackWrapper: false,
  });
  const shouldUseNativeFallbackSlide = isNativeIos26TabBar && !hasNativeTabTransition && !reduceMotion;
  tabTransitionRef.current.enabled = shouldUseNativeFallbackSlide;
  tabTransitionRef.current.useFallbackWrapper = isNativeIos26TabBar && !hasNativeTabTransition;

  // Transform-only horizontal slide matching Facebook mobile's tab switch:
  // never animate opacity on tab screens because offscreen alpha compositing
  // breaks iOS Liquid Glass header buttons and the native iOS 26 UITabBar.
  const tabSlideSceneInterpolator = useCallback(
    ({ current }) => {
      const rtlFactor = I18nManager.isRTL ? -1 : 1;
      const offset = screenWidth * rtlFactor;
      return {
        sceneStyle: {
          transform: [
            {
              translateX: current.progress.interpolate({
                inputRange: [-1, 0, 1],
                outputRange: [-offset, 0, offset],
              }),
            },
          ],
        },
      };
    },
    [screenWidth]
  );

  // Opens the forum screen from the HomeScreen top-left button
  const openForum = useCallback(() => {
    stackNavigation.navigate("ForumScreen");
  }, [stackNavigation]);

  const { chatUnreadCount, notificationUnreadCount, setNotificationUnreadCount } = useUnreadCountsContext();
  const { username, userInfo, getAvatarUrl } = useContext(AuthContext);
  const [accountSwitcherVisible, setAccountSwitcherVisible] = useState(false);
  const avatarUrl = username && getAvatarUrl ? getAvatarUrl(username) : null;
  const [nativeAvatarIcons, setNativeAvatarIcons] = useState(null);
  const homeScreenScrollTriggerRef = useRef(null);
  const exploreScrollTriggerRef = useRef(null);
  const chatScrollTriggerRef = useRef(null);
  const notificationScrollTriggerRef = useRef(null);
  const profileScrollTriggerRef = useRef(null);
  const { t } = useTranslation();

  useEffect(() => {
    if (!isNativeIos26TabBar || !avatarUrl) {
      setNativeAvatarIcons(null);
      return;
    }
    let cancelled = false;
    getNativeTabAvatarIcons(avatarUrl, isDarkMode).then((icons) => {
      if (!cancelled) setNativeAvatarIcons(icons);
    });
    return () => {
      cancelled = true;
    };
  }, [isNativeIos26TabBar, avatarUrl, isDarkMode]);

  const profileTabIcon = useMemo(() => {
    if (!nativeAvatarIcons) return FALLBACK_PROFILE_TAB_ICON;
    return ({ focused }) => ({
      type: "image",
      source: focused ? nativeAvatarIcons.selected : nativeAvatarIcons.normal,
      tinted: false,
    });
  }, [nativeAvatarIcons]);

  const triggerHomeScrollOrReload = () => {
    if (homeScreenScrollTriggerRef.current) {
      homeScreenScrollTriggerRef.current(Date.now());
    }
  };

  const triggerExploreScrollOrReload = () => {
    if (exploreScrollTriggerRef.current) {
      exploreScrollTriggerRef.current(Date.now());
    }
  };

  const triggerChatScrollOrReload = () => {
    if (chatScrollTriggerRef.current) {
      chatScrollTriggerRef.current(Date.now());
    }
  };

  const triggerNotificationScrollOrReload = () => {
    if (notificationScrollTriggerRef.current) {
      notificationScrollTriggerRef.current(Date.now());
    }
  };

  const triggerProfileScrollOrReload = () => {
    if (profileScrollTriggerRef.current) {
      profileScrollTriggerRef.current(Date.now());
    }
  };

  // Re-tapping the already-active tab scrolls/reloads it instead of
  // navigating (mirrors each Tab.Screen's own `listeners.tabPress` above),
  // since this tab bar is a standalone sibling rather than react-navigation's
  // tabBar render prop and so no longer emits its tabPress events.
  const TAB_RELOAD_TRIGGERS = {
    Home: triggerHomeScrollOrReload,
    Explore: triggerExploreScrollOrReload,
    Chat: triggerChatScrollOrReload,
    Notifications: triggerNotificationScrollOrReload,
    Profile: triggerProfileScrollOrReload,
  };
  // Long-pressing the Home button (tab bar or header logo) opens the
  // feedback form - a quick way to report a bug from anywhere.
  const openFeedback = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    stackNavigation.navigate("FeedbackScreen", { source: "home_long_press" });
  }, [stackNavigation]);

  const lastProfileTapRef = useRef(0);

  const openAccountSwitcher = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setAccountSwitcherVisible(true);
  }, []);

  // Native iOS 26+ UITabBar long-press detector (modules/cbh-tabbar-longpress):
  // attaches a simultaneous UILongPressGestureRecognizer to UITabBar so holding
  // Home (index 0) opens Feedback and holding Profile/Avatar (index 4) opens
  // Account Switcher without blocking taps or Liquid Glass drag-to-scrub.
  // Safe no-op on older binaries via requireOptionalNativeModule.
  useEffect(() => {
    if (!isNativeIos26TabBar || !CbhTabBarLongPress?.addListener) return;
    const subscription = CbhTabBarLongPress.addListener("onTabBarLongPress", (event) => {
      if (event?.index === 0) {
        openFeedback();
      } else if (event?.index === 4) {
        openAccountSwitcher();
      }
    });
    try {
      CbhTabBarLongPress.attach?.();
    } catch {}

    return () => {
      subscription?.remove?.();
      try {
        CbhTabBarLongPress.detach?.();
      } catch {}
    };
  }, [isNativeIos26TabBar, openFeedback, openAccountSwitcher]);

  const handleAndroidTabPress = (routeName) => {
    if (routeName === "Notifications") {
      setNotificationUnreadCount(0);
      markNotificationsSeen().catch(() => {});
    }
    if (routeName === "Profile") {
      const now = Date.now();
      if (now - lastProfileTapRef.current <= 350) {
        lastProfileTapRef.current = 0;
        openAccountSwitcher();
        return;
      }
      lastProfileTapRef.current = now;
    }
    if (currentRoute === routeName) {
      TAB_RELOAD_TRIGGERS[routeName]?.();
    } else {
      stackNavigation.navigate("MainScreens", { screen: routeName });
    }
  };

  // Add navigation state listener to track current route
  useEffect(() => {
    const unsubscribe = stackNavigation.addListener("state", (e) => {
      const bottomTabState = e.data.state?.routes?.[0]?.state;
      if (bottomTabState) {
        const currentRouteName =
          bottomTabState.routes[bottomTabState.index].name;
        setCurrentRoute(currentRouteName);
      }
    });

    return unsubscribe;
  }, [stackNavigation]);

  const setHomeScreenScrollTrigger = useCallback((triggerFn) => {
    homeScreenScrollTriggerRef.current = triggerFn;
  }, []);
  const setExploreScrollTrigger = useCallback((triggerFn) => {
    exploreScrollTriggerRef.current = triggerFn;
  }, []);
  const setChatScrollTrigger = useCallback((triggerFn) => {
    chatScrollTriggerRef.current = triggerFn;
  }, []);
  const setNotificationScrollTrigger = useCallback((triggerFn) => {
    notificationScrollTriggerRef.current = triggerFn;
  }, []);
  const setProfileScrollTrigger = useCallback((triggerFn) => {
    profileScrollTriggerRef.current = triggerFn;
  }, []);

  const renderHomeScreen = useCallback((props) => (
    <ScreenWrapper tabIndex={0}>
      <AndroidGlassBackdrop providerId="Home" style={{ flex: 1 }}>
        <HomeScreen {...props} scrollTriggerRef={setHomeScreenScrollTrigger} />
      </AndroidGlassBackdrop>
    </ScreenWrapper>
  ), [setHomeScreenScrollTrigger]);

  const renderExploreScreen = useCallback((props) => (
    <ScreenWrapper tabIndex={1}>
      <ExploreScreen {...props} isTab={true} scrollTriggerRef={setExploreScrollTrigger} />
    </ScreenWrapper>
  ), [setExploreScrollTrigger]);

  const renderChatScreen = useCallback((props) => (
    <ScreenWrapper tabIndex={2}>
      <ChatScreen {...props} scrollTriggerRef={setChatScrollTrigger} />
    </ScreenWrapper>
  ), [setChatScrollTrigger]);

  const renderNotificationScreen = useCallback((props) => (
    <ScreenWrapper tabIndex={3}>
      <NotificationScreen {...props} scrollTriggerRef={setNotificationScrollTrigger} />
    </ScreenWrapper>
  ), [setNotificationScrollTrigger]);

  const renderProfileScreen = useCallback((props) => (
    <ScreenWrapper tabIndex={4}>
      <AndroidGlassBackdrop providerId="Profile" style={{ flex: 1 }}>
        <Sidebar {...props} isTab scrollTriggerRef={setProfileScrollTrigger} />
      </AndroidGlassBackdrop>
    </ScreenWrapper>
  ), [setProfileScrollTrigger]);

  return (
    <View style={{ flex: 1 }}>
      <TabWrapper>
      <TabTransitionContext.Provider value={tabTransitionRef}>
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <Tab.Navigator
          implementation={isCustomTabBar ? "custom" : "native"}
          // The custom tab bar chrome (Android, iPad, iOS < 26, or Liquid Glass off)
          // is rendered separately below as CustomTabBar. iPhone iOS 26+ with Liquid
          // Glass enabled leaves tabBar undefined so react-navigation renders Apple's
          // real native UITabBar (Threads-style Liquid Glass loupe + scroll-collapse).
          tabBar={isCustomTabBar ? () => null : undefined}
          screenOptions={{
            lazy: true,
            unmountOnBlur: false,
            sceneStyle: { backgroundColor: theme.background },
            ...(isCustomTabBar
              ? reduceMotion
                ? { animation: "none" }
                : {
                    transitionSpec: TAB_SLIDE_TRANSITION_SPEC,
                    sceneStyleInterpolator: tabSlideSceneInterpolator,
                  }
              : null),
            tabBarActiveTintColor: isDarkMode ? "#FFFFFF" : "#000000",
            tabBarInactiveTintColor: isDarkMode ? "#EBEBF5" : "#1C1C1E",
            // iOS 26+ native tab bar minimize: shrinks the bar when scrolling
            // down and expands on scroll up (Threads-style), driven natively
            // by each screen's scroll view.
            tabBarMinimizeBehavior: "onScrollDown",
            headerShadowVisible: false,
            headerTitleAlign: "center",
            headerTitleContainerStyle: {
              marginHorizontal: 0,
              paddingHorizontal: 0,
              width: screenWidth,
              alignItems: "center",
            },
            headerStyle: {
              height: 50 + insets.top,
              backgroundColor: "transparent",
              elevation: 0,
              shadowOpacity: 0,
              borderBottomWidth: 0,
            },
            headerTransparent: true,
          }}
        >
          <Tab.Screen
            name="Home"
            options={{
              title: t("navigation.home"),
              tabBarLabel: "",
              tabBarAccessibilityLabel: t("navigation.home"),
              headerShown: false,
              tabBarIcon: HOME_TAB_ICON,
            }}
            listeners={{
              tabPress: () => {
                // No preventDefault: native tab bars don't support it. Re-tapping
                // the already-active tab doesn't navigate, so just scroll/reload.
                if (currentRoute === "Home") {
                  triggerHomeScrollOrReload();
                }
              },
            }}
          >
            {renderHomeScreen}
          </Tab.Screen>

          <Tab.Screen
            name="Explore"
            options={{
              title: t("navigation.explore", "Khám phá"),
              tabBarLabel: "",
              tabBarAccessibilityLabel: t("navigation.explore", "Khám phá"),
              headerShown: false,
              tabBarIcon: EXPLORE_TAB_ICON,
            }}
            listeners={{
              tabPress: () => {
                if (currentRoute === "Explore") {
                  triggerExploreScrollOrReload();
                }
              },
            }}
          >
            {renderExploreScreen}
          </Tab.Screen>

          <Tab.Screen
            name="Chat"
            options={{
              title: t("navigation.chat"),
              tabBarLabel: "",
              tabBarAccessibilityLabel: t("navigation.chat"),
              headerShown: false,
              tabBarIcon: CHAT_TAB_ICON,
              tabBarBadge: chatUnreadCount > 0 ? chatUnreadCount : undefined,
            }}
            listeners={{
              tabPress: () => {
                if (currentRoute === "Chat") {
                  triggerChatScrollOrReload();
                }
              },
            }}
          >
            {renderChatScreen}
          </Tab.Screen>

          <Tab.Screen
            name="Notifications"
            options={{
              title: t("navigation.notifications"),
              tabBarLabel: "",
              tabBarAccessibilityLabel: t("navigation.notifications"),
              headerShown: false,
              tabBarIcon: NOTIFICATIONS_TAB_ICON,
              tabBarBadge: notificationUnreadCount > 0 ? notificationUnreadCount : undefined,
            }}
            listeners={{
              tabPress: () => {
                setNotificationUnreadCount(0);
                markNotificationsSeen().catch(() => {});
                if (currentRoute === "Notifications") {
                  triggerNotificationScrollOrReload();
                }
              },
            }}
          >
            {renderNotificationScreen}
          </Tab.Screen>

          <Tab.Screen
            name="Profile"
            options={{
              title: t("navigation.profile"),
              tabBarLabel: "",
              tabBarAccessibilityLabel: t("navigation.profile"),
              headerShown: false,
              tabBarIcon: profileTabIcon,
            }}
            listeners={{
              tabPress: () => {
                const now = Date.now();
                if (now - lastProfileTapRef.current <= 350) {
                  lastProfileTapRef.current = 0;
                  openAccountSwitcher();
                  return;
                }
                lastProfileTapRef.current = now;
                if (currentRoute === "Profile") {
                  triggerProfileScrollOrReload();
                }
              },
            }}
          >
            {renderProfileScreen}
          </Tab.Screen>
        </Tab.Navigator>
      </View>
      </TabTransitionContext.Provider>
      </TabWrapper>

      {isCustomTabBar && (
        <CustomTabBar
          activeRouteName={currentRoute}
          chatUnreadCount={chatUnreadCount}
          notificationUnreadCount={notificationUnreadCount}
          onTabPress={handleAndroidTabPress}
          onHomeLongPress={openFeedback}
          onProfileLongPress={openAccountSwitcher}
          avatarUrl={avatarUrl}
          username={username}
        />
      )}

      <AccountSwitcherModal
        visible={accountSwitcherVisible}
        onClose={() => setAccountSwitcherVisible(false)}
        currentUserId={userInfo?.id}
      />
    </View>
  );
}

import React, {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import StoryPlayerHeader, { StoryRoundButton } from "../../../components/StoryOverlays/StoryPlayerHeader";
import {
  View,
  Text,
  ScrollView,
  ActivityIndicator,
  FlatList,
  Image,
  RefreshControl,
  Animated,
  TouchableOpacity,
  Pressable,
  TextInput,
  StyleSheet,
  TouchableWithoutFeedback,
  Keyboard,
  Modal,
  Switch,
  TouchableHighlight,
  Platform,
  AppState,
  Dimensions,
  Alert,
  DeviceEventEmitter,
  StatusBar,
  PanResponder,
} from "react-native";
import { AuthContext } from "../../../contexts/AuthContext";
import { CONTENT_MAX_WIDTH } from "../../../utils/responsive";
import {
  getPersonalizedFeed,
  getLatestFeed,
  getFollowingFeed,
  getNewsFeed,
  getStories,
  incrementPostView,
  resendVerificationEmail,
  reactToStory,
  removeStoryReaction,
  replyToStory,
  getStoryViewers,
  blockUser,
  reportUser,
  deleteStory,
  markStoryAsViewed,
  unfollowUser,
  isRequestCanceled,
} from "../../../services/api/Api";
import { STORY_POSTED_EVENT } from "../../../services/uploadQueue";
import ReportModal from "../../../components/ReportModal";
import StoryViewersSheet from "../../../components/StoryViewersSheet";
import formatTime from "../../../utils/formatTime";
import PostItem from "../../../components/PostItem";
import HomeAdBanner from "../../../components/HomeAdBanner";
import FeedAdCard from "../../../components/ads/FeedAdCard";
import { invalidatePlacementAds, PLACEMENT_FEED_INLINE } from "../../../components/ads/adStore";
import CustomLoading from "../../../components/CustomLoading";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { storage } from "../../../global/storage";
import Ionicons from "react-native-vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import { FeedContext } from "../../../contexts/FeedContext";
import { useStatusBar } from "../../../contexts/StatusBarContext";
import { useTheme } from "../../../contexts/ThemeContext";
import Toast from "react-native-toast-message";
import AppToast from "../../../components/AppToast";
import FastImage from "../../../components/FastImage";
import UserNameRow from "../../../components/profile/UserNameRow";
import { AvatarFrameWrap } from "../../../components/profile/AvatarFrame";
import { getAvatarFrame } from "../../../utils/profileTheme";
import { useOwnProfileTheme } from "../../../utils/ownProfileTheme";
import InstagramStories from "@birdwingo/react-native-instagram-stories";
import { KeyboardStickyView } from "react-native-keyboard-controller";
import ActionSheet from "react-native-actions-sheet";
import { actionSheetProps, useSheetTokens } from "../../../components/SheetShell";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets, SafeAreaView } from "react-native-safe-area-context";
import { useIsFocused } from "@react-navigation/native";
import StoryViewerOverlay from "../../../components/StoryOverlays/StoryViewerOverlay";
import StoryMusicPlayer from "../../../components/StoryOverlays/StoryMusicPlayer";
import {
  parseStoryMusic,
  parseStoryOverlays,
} from "../../../components/StoryOverlays/storyOverlayModel";
import { openExternalLink } from "../../../utils/externalLink";
import * as Haptics from "expo-haptics";

const emojis = ["❤️", "😆", "😮", "😢", "😡", "👍"];

// Map emojis to reaction types
const emojiToReactionType = {
  "👍": "like",
  "❤️": "love",
  "🔥": "like", // Fire doesn't exist in API, use like
  "😆": "haha",
  "😮": "wow",
  "😢": "sad",
  "😡": "angry",
};

const FloatingEmoji = ({ emoji, onComplete }) => {
  const translateY = useRef(new Animated.Value(0)).current;
  const translateX = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const randomX = (Math.random() - 0.5) * 150; // Increased random range for wider spread

    Animated.parallel([
      Animated.timing(translateY, {
        toValue: -300, // Increased travel distance
        duration: 1000,
        useNativeDriver: true,
      }),
      Animated.timing(translateX, {
        toValue: randomX,
        duration: 1000,
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.timing(scale, {
          toValue: 1,
          duration: 100,
          useNativeDriver: true,
        }),
        Animated.timing(scale, {
          toValue: 0,
          duration: 900,
          useNativeDriver: true,
        }),
      ]),
    ]).start(() => {
      onComplete();
    });
  }, []);

  return (
    <Animated.Text
      style={{
        position: "absolute",
        fontSize: 80, // Increased font size
        left: "50%",
        bottom: 200,
        marginLeft: -40, // Half of the emoji's approximate width
        transform: [{ translateY }, { translateX }, { scale }],
      }}
    >
      {emoji}
    </Animated.Text>
  );
};

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get("window");
const MIN_SCALE = 1;
const MAX_SCALE = 4;

const ZoomableStoryImage = ({ uri, style }) => {
  const scale = useRef(new Animated.Value(1)).current;
  const translateX = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(0)).current;

  // Store raw values for calculations
  const scaleValue = useRef(1);
  const lastScale = useRef(1);
  const translateXValue = useRef(0);
  const translateYValue = useRef(0);
  const lastTranslateX = useRef(0);
  const lastTranslateY = useRef(0);

  // Track initial distance for pinch gesture
  const initialDistance = useRef(null);
  const initialMidpoint = useRef({ x: 0, y: 0 });

  const getDistance = (touches) => {
    const [t1, t2] = touches;
    return Math.sqrt(
      Math.pow(t2.pageX - t1.pageX, 2) + Math.pow(t2.pageY - t1.pageY, 2)
    );
  };

  const getMidpoint = (touches) => {
    const [t1, t2] = touches;
    return {
      x: (t1.pageX + t2.pageX) / 2,
      y: (t1.pageY + t2.pageY) / 2,
    };
  };

  const clampTranslate = (tx, ty, currentScale) => {
    const maxX = (SCREEN_WIDTH * (currentScale - 1)) / 2;
    const maxY = (SCREEN_HEIGHT * (currentScale - 1)) / 2;
    return {
      x: Math.max(-maxX, Math.min(maxX, tx)),
      y: Math.max(-maxY, Math.min(maxY, ty)),
    };
  };

  const resetTransform = () => {
    scaleValue.current = 1;
    lastScale.current = 1;
    translateXValue.current = 0;
    translateYValue.current = 0;
    lastTranslateX.current = 0;
    lastTranslateY.current = 0;
    Animated.parallel([
      Animated.spring(scale, { toValue: 1, useNativeDriver: true }),
      Animated.spring(translateX, { toValue: 0, useNativeDriver: true }),
      Animated.spring(translateY, { toValue: 0, useNativeDriver: true }),
    ]).start();
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: (evt) => evt.nativeEvent.touches.length > 1 || scaleValue.current > 1,
      onMoveShouldSetPanResponder: (_, gestureState) => {
        // Capture if zoomed in or if 2 fingers used
        return scaleValue.current > 1 || gestureState.numberActiveTouches > 1;
      },
      onPanResponderGrant: () => {
        lastTranslateX.current = translateXValue.current;
        lastTranslateY.current = translateYValue.current;
        lastScale.current = scaleValue.current;
        initialDistance.current = null;
      },
      onPanResponderMove: (evt, gestureState) => {
        const touches = evt.nativeEvent.touches;

        if (touches.length === 2) {
          // Pinch to zoom
          const dist = getDistance(touches);
          const mid = getMidpoint(touches);

          if (initialDistance.current === null) {
            initialDistance.current = dist;
            initialMidpoint.current = mid;
          }

          const newScale = Math.max(
            MIN_SCALE,
            Math.min(MAX_SCALE, lastScale.current * (dist / initialDistance.current))
          );

          scaleValue.current = newScale;
          scale.setValue(newScale);

          // Pan while pinching (follow midpoint)
          const dx = mid.x - initialMidpoint.current.x;
          const dy = mid.y - initialMidpoint.current.y;
          const clamped = clampTranslate(
            lastTranslateX.current + dx,
            lastTranslateY.current + dy,
            newScale
          );
          translateXValue.current = clamped.x;
          translateYValue.current = clamped.y;
          translateX.setValue(clamped.x);
          translateY.setValue(clamped.y);
        } else if (touches.length === 1 && scaleValue.current > 1) {
          // Pan when zoomed in
          const clamped = clampTranslate(
            lastTranslateX.current + gestureState.dx,
            lastTranslateY.current + gestureState.dy,
            scaleValue.current
          );
          translateXValue.current = clamped.x;
          translateYValue.current = clamped.y;
          translateX.setValue(clamped.x);
          translateY.setValue(clamped.y);
        }
      },
      onPanResponderRelease: () => {
        lastTranslateX.current = translateXValue.current;
        lastTranslateY.current = translateYValue.current;
        lastScale.current = scaleValue.current;
        initialDistance.current = null;

        // Snap back to MIN_SCALE if below threshold
        if (scaleValue.current < MIN_SCALE + 0.1) {
          resetTransform();
        }
      },
      onPanResponderTerminationRequest: () => false,
    })
  ).current;

  return (
    <Animated.Image
      source={{ uri }}
      style={[
        style,
        {
          transform: [
            { scale },
            { translateX },
            { translateY },
          ],
        },
      ]}
      // Contain, so the whole 9:16 frame the author composed stays visible.
      resizeMode="contain"
      {...panResponder.panHandlers}
    />
  );
};

const StoryOptionsModal = ({
  actionSheetRef,
  storyRef,
  setReportModalVisible,
  setIsOptionsSheetOpen,
  currentStoryUserRef,
  currentStory,
  currentStoryRef,
  userStories,
  dismissStoryModal,
  fetchStories,
}) => {
  const { t } = useTranslation();
  const { theme, isDarkMode } = useTheme();
  const { blockUser: blockUserInContext, userInfo } = useContext(AuthContext);
  const isOwnStory = String(currentStoryUserRef.current?.id) === String(userInfo?.id) || String(currentStoryUserRef.current?.uid) === String(userInfo?.id);
  const insets = useSafeAreaInsets();
  const isOpeningReportRef = useRef(false);
  const isOpeningDeleteRef = useRef(false);

  const [isNotificationsEnabled, setIsNotificationsEnabled] = useState(false);

  // When opening the modal for a new user, you might want to reset or set the initial state
  // based on some actual user data. For now, we'll let it maintain local state.

  const sheetTokens = useSheetTokens();
  return (
    <ActionSheet
      ref={actionSheetRef}
      isModal={false}
      {...actionSheetProps(sheetTokens)}
      onClose={() => {
        setIsOptionsSheetOpen(false);
        if (isOpeningReportRef.current || isOpeningDeleteRef.current) {
          isOpeningReportRef.current = false;
          isOpeningDeleteRef.current = false;
          return;
        }
        storyRef.current?.resume?.(); // Resume story timer when sheet closes
      }}
      gestureEnabled={true}
    >
      <View style={{ paddingVertical: 8, paddingBottom: insets.bottom || 20, backgroundColor: theme.cardBackground }}>
        {/* !isOwnStory && (
          <View style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          paddingVertical: 16,
          marginHorizontal: 20,
          borderBottomWidth: 1,
          borderBottomColor: theme.border
        }}>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <View style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              backgroundColor: theme.iconBackground,
              justifyContent: "center",
              alignItems: "center"
            }}>
              <Ionicons
                name="notifications-outline"
                size={23}
                color={theme.subText}
              />
            </View>
            <View style={{ marginLeft: 12 }}>
              <Text style={{ fontSize: 17, color: theme.text }}>{t('home.receiveStory')}</Text>
              <Text style={{ color: theme.subText, fontSize: 13 }}>
                {t('home.turnOnOffStory')}
              </Text>
            </View>
          </View>
          <Switch
            value={isNotificationsEnabled}
            onValueChange={(value) => {
              setIsNotificationsEnabled(value);
              // Delay hiding so user sees the toggle animation
              setTimeout(() => {
                actionSheetRef.current?.hide();
                Toast.show({
                  type: "info",
                  text1: value ? t('home.followNotificationsOn') : t('home.followNotificationsOff'),
                  text2: value
                    ? t('home.receiveNotifications')
                    : t('home.stopNotifications'),
                });
              }, 300);
            }}
            trackColor={{ false: "#767577", true: theme.primary }}
          />
        </View>
        ) */}

        <Pressable
          style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1 })}
          onPress={async () => {
            actionSheetRef.current?.hide();
            try {
              const { Share } = require('react-native');
              await Share.share({
                message: `Check out this story from ${currentStoryUserRef.current?.username || currentStoryUserRef.current?.id} on CBH Youth Online! https://chuyenbienhoa.com/?storyId=${currentStoryRef.current}`,
                url: `https://chuyenbienhoa.com/?storyId=${currentStoryRef.current}`,
              });
            } catch (error) {
              console.error(error.message);
            }
          }}
        >
          <View style={{
            flexDirection: "row",
            alignItems: "center",
            paddingVertical: 16,
            marginHorizontal: 20,
            borderBottomWidth: 1,
            borderBottomColor: theme.border
          }}>
            <View style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              backgroundColor: theme.iconBackground,
              justifyContent: "center",
              alignItems: "center"
            }}>
              <Ionicons name="link-outline" size={23} color={theme.subText} />
            </View>
            <Text style={{ marginLeft: 12, fontSize: 17, color: theme.text }}>
              {t('home.copyLinkShare')}
            </Text>
          </View>
        </Pressable>

        {isOwnStory ? (
          <Pressable
            style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1 })}
            onPress={() => {
              isOpeningDeleteRef.current = true;
              storyRef.current?.pause?.();
              actionSheetRef.current?.hide();
              setTimeout(() => {
                Alert.alert(t('home.deleteStoryTitle') || "Xóa story", t('home.deleteStoryDesc') || "Bạn có chắc muốn xóa story này?", [
                  {
                    text: t('settings.cancel') || "Hủy",
                    style: "cancel",
                    onPress: () => {
                      storyRef.current?.resume?.();
                    },
                  },
                  {
                    text: t('home.deleteStory') || "Xóa", style: "destructive", onPress: async () => {
                      try {
                        const storyIdToDelete = currentStoryRef.current;
                        if (storyIdToDelete) {
                          await deleteStory(storyIdToDelete);
                          dismissStoryModal();
                          fetchStories();
                          Toast.show({
                            type: "success",
                            text1: t('home.deleteStorySuccess') || "Xóa thành công",
                          });
                        }
                      } catch (e) {
                        storyRef.current?.resume?.();
                        Toast.show({
                          type: "error",
                          text1: t('common.error'),
                          text2: e.message,
                        });
                      }
                    }
                  }
                ]);
              }, 300);
            }}
          >
            <View style={{
              flexDirection: "row",
              alignItems: "center",
              paddingVertical: 16,
              marginHorizontal: 20
            }}>
              <View style={{
                width: 40,
                height: 40,
                borderRadius: 20,
                backgroundColor: theme.iconBackground,
                justifyContent: "center",
                alignItems: "center"
              }}>
                <Ionicons name="trash-outline" size={23} color="#ef4444" />
              </View>
              <Text style={{ marginLeft: 12, fontSize: 17, color: "#ef4444" }}>
                {t('home.deleteStory') || "Xóa story"}
              </Text>
            </View>
          </Pressable>
        ) : (
          <>
            <Pressable
              style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1 })}
              onPress={() => {
                isOpeningReportRef.current = true;
                storyRef.current?.pause?.();
                setReportModalVisible(true);
                actionSheetRef.current?.hide();
              }}
            >
              <View style={{
                flexDirection: "row",
                alignItems: "center",
                paddingVertical: 16,
                marginHorizontal: 20,
                borderBottomWidth: 1,
                borderBottomColor: theme.border
              }}>
                <View style={{
                  width: 40,
                  height: 40,
                  borderRadius: 20,
                  backgroundColor: theme.iconBackground,
                  justifyContent: "center",
                  alignItems: "center"
                }}>
                  <Ionicons name="warning-outline" size={23} color={theme.subText} />
                </View>
                <View style={{ marginLeft: 12 }}>
                  <Text style={{ fontSize: 17, color: theme.text }}>{t('home.reportStory')}</Text>
                  <Text style={{ color: theme.subText, fontSize: 13 }}>
                    {t('home.reportStoryDesc')}
                  </Text>
                </View>
                <View style={{ marginLeft: "auto" }}>
                  <Ionicons
                    name="chevron-forward-outline"
                    size={23}
                    color="#D1D1D1"
                  />
                </View>
              </View>
            </Pressable>

            {/* Temporarily hidden unfollow button
            {currentStoryUserRef.current?.isFollowed && (
              <TouchableOpacity
                onPress={async () => {
                  actionSheetRef.current?.hide();
                  try {
                    const userToUnfollow = currentStoryUserRef.current;
                    if (userToUnfollow && userToUnfollow.id) {
                      await unfollowUser(userToUnfollow.id);
                      fetchStories(); // Update the UI if needed
                      Toast.show({
                        type: "success",
                        text1: t('home.unfollowPerson'),
                        text2: t('home.unfollowed'),
                      });
                    }
                  } catch (error) {
                    console.error("Failed to unfollow user from stories:", error);
                    Toast.show({
                      type: "error",
                      text1: t('common.error'),
                      text2: error.message || "Failed to unfollow",
                    });
                  }
                }}
              >
                <View style={{
                  flexDirection: "row",
                  alignItems: "center",
                  paddingVertical: 16,
                  marginHorizontal: 20
                }}>
                  <View style={{
                    width: 40,
                    height: 40,
                    borderRadius: 20,
                    backgroundColor: theme.iconBackground,
                    justifyContent: "center",
                    alignItems: "center"
                  }}>
                    <Ionicons name="close-outline" size={23} color={theme.text} />
                  </View>
                  <Text style={{ marginLeft: 12, fontSize: 17, color: theme.text }}>
                    {t('home.unfollowPerson')}
                  </Text>
                </View>
              </TouchableOpacity>
            )}
            */}

            <Pressable
              style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1 })}
              onPress={() => {
                actionSheetRef.current?.hide();
                Alert.alert(t('home.blockedTitle') || "Chặn người dùng?", t('home.blockedBody') || "Bạn sẽ không thấy tin của người này nữa.", [
                  { text: t('settings.cancel') || "Hủy", style: "cancel" },
                  {
                    text: t('home.blockPerson') || "Chặn", style: "destructive", onPress: async () => {
                      const userToBlockRef = currentStoryUserRef.current;
                      console.log("Blocking user (ref)...", userToBlockRef);

                      try {
                        let userToBlock = userToBlockRef;

                        if (!userToBlock && currentStoryRef.current) {
                          const foundUser = userStories.find(u => u.stories.some(s => s.id === currentStoryRef.current));
                          if (foundUser) {
                            userToBlock = { id: foundUser.uid, username: foundUser.id };
                          }
                        }

                        if (userToBlock) {
                          await blockUser(userToBlock.id || userToBlock.uid);
                          const usernameToBlock = userToBlock.username || userToBlock.id;
                          
                          try {
                            await blockUserInContext(usernameToBlock);
                          } catch (ctxErr) {
                            console.error("Error updating block context:", ctxErr);
                          }

                          dismissStoryModal();
                          setTimeout(() => {
                            Alert.alert(t('home.blockedSuccessTitle') || "Thành công", t('home.blockedSuccessMessage') || "Đã chặn người dùng");
                          }, 500);

                          fetchStories();
                        } else {
                          console.error("No user found to block");
                          Alert.alert(t('home.blockedErrorTitle') || "Lỗi", t('home.blockedErrorMessage') || "Không tìm thấy thông tin");
                        }
                      } catch (e) {
                        console.error("Block error:", e);
                        Alert.alert(t('common.error'), e.message || t('common.unknownError'));
                      }
                    }
                  }
                ]);
              }}
            >
              <View style={{
                flexDirection: "row",
                alignItems: "center",
                paddingVertical: 16,
                marginHorizontal: 20
              }}>
                <View style={{
                  width: 40,
                  height: 40,
                  borderRadius: 20,
                  backgroundColor: theme.iconBackground,
                  justifyContent: "center",
                  alignItems: "center"
                }}>
                  <Ionicons name="ban-outline" size={23} color="#ef4444" />
                </View>
                <Text style={{ marginLeft: 12, fontSize: 17, color: "#ef4444" }}>
                  {t('home.blockPerson')}
                </Text>
              </View>
            </Pressable>
          </>
        )}
      </View>
    </ActionSheet>
  );
};

// One reaction: a glowing round bubble in the emoji's own colour that pops
// (spring scale + tilt) when pressed.
const REACTION_GLOW = {
  "❤️": "#EF4444",
  "😆": "#F59E0B",
  "😮": "#A855F7",
  "😢": "#3B82F6",
  "😡": "#F97316",
  "👍": "#22C55E",
};
const ReactionButton = ({ emoji, onPress }) => {
  const scale = useRef(new Animated.Value(1)).current;
  const color = REACTION_GLOW[emoji] || "#22C55E";
  const pop = () => {
    Animated.sequence([
      Animated.spring(scale, { toValue: 1.35, useNativeDriver: true, speed: 40, bounciness: 14 }),
      Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 20, bounciness: 10 }),
    ]).start();
    onPress();
  };
  return (
    <Pressable onPress={pop} hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}>
      <Animated.View
        style={{
          width: 46,
          height: 46,
          borderRadius: 23,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: color + "33",
          borderWidth: 1,
          borderColor: color + "88",
          transform: [{ scale }],
        }}
      >
        <Text style={{ fontSize: 25 }}>{emoji}</Text>
      </Animated.View>
    </Pressable>
  );
};

const ReplyBar = ({
  storyId,
  userId,
  username,
  navigation,
  viewersCount = 0,
  onDismissStory,
  storyRef,
}) => {
  const { t } = useTranslation();
  const { theme, isDarkMode } = useTheme();
  const { userInfo } = useContext(AuthContext);
  const insets = useSafeAreaInsets();
  const [floatingEmojis, setFloatingEmojis] = useState([]);
  const [replyText, setReplyText] = useState("");
  const [isSending, setIsSending] = useState(false);
  const isOwnStory = String(userId) === String(userInfo?.id);

  const handleEmojiPress = async (emoji) => {
    if (emoji === "add" || !storyId) return;

    const id = Date.now();
    setFloatingEmojis((prev) => [...prev, { id, emoji }]);

    const reactionType = emojiToReactionType[emoji];
    if (reactionType) {
      try {
        await reactToStory(storyId, reactionType);
      } catch (error) {
        console.error("Error reacting to story:", error);
        Toast.show({
          type: "error",
          text1: t('common.error'),
          text2: t('home.reactionError'),
        });
      }
    }
  };

  const handleAnimationComplete = (id) => {
    setFloatingEmojis((prev) => prev.filter((emoji) => emoji.id !== id));
  };

  const handleSendReply = async () => {
    if (!replyText.trim() || !storyId || isSending) return;

    setIsSending(true);
    try {
      const response = await replyToStory(storyId, replyText.trim());
      setReplyText("");
      Toast.show({
        type: "success",
        text1: t('home.replySent'),
        text2: t('home.replySentBody'),
      });

      if (response?.data?.conversation_id && navigation) {
        navigation.navigate("ConversationScreen", {
          conversationId: response.data.conversation_id,
        });
      }
    } catch (error) {
      console.error("Error replying to story:", error);

      let errorMessage = t('home.replySendError');

      if (error.response?.data) {
        if (error.response.data.message) {
          if (typeof error.response.data.message === "string") {
            errorMessage = error.response.data.message;
          } else if (typeof error.response.data.message === "object") {
            const firstError = Object.values(error.response.data.message)[0];
            errorMessage = Array.isArray(firstError)
              ? firstError[0]
              : firstError;
          }
        } else if (error.response.data.error) {
          errorMessage = error.response.data.error;
        }
      } else if (error.message) {
        errorMessage = error.message;
      }

      Toast.show({
        type: "error",
        text1: t('common.error'),
        text2: errorMessage,
        visibilityTime: 4000,
      });
    } finally {
      setIsSending(false);
    }
  };

  const handleViewCountPress = () => {
    if (navigation && storyId) {
      setTimeout(() => {
        DeviceEventEmitter.emit("SHOW_STORY_VIEWERS", { storyId, isOwn: true });
      }, 100);
    }
  };

  if (isOwnStory) {
    return (
      <View style={{ paddingBottom: insets.bottom }}>
        <View style={styles.viewCountBar}>
          <TouchableOpacity
            onPress={handleViewCountPress}
            activeOpacity={0.8}
            style={styles.viewCountButton}
          >
            <LinearGradient colors={["#22C55E", "#15803D"]} style={styles.viewCountIcon}>
              <Ionicons name="eye" size={16} color="#fff" />
            </LinearGradient>
            <Text style={styles.viewCountText}>
              {t('home.views', { count: viewersCount })}
            </Text>
            <Ionicons name="chevron-up" size={16} color="rgba(255,255,255,0.8)" />
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <KeyboardStickyView style={{ flex: 1 }}>
      {floatingEmojis.map(({ id, emoji }) => (
        <FloatingEmoji
          key={id}
          emoji={emoji}
          onComplete={() => handleAnimationComplete(id)}
        />
      ))}
      <View style={{ paddingBottom: insets.bottom }}>
        <View style={styles.emojiPill}>
          {emojis.map((emoji) => (
            <ReactionButton key={emoji} emoji={emoji} onPress={() => handleEmojiPress(emoji)} />
          ))}
        </View>
        <View style={styles.replyBar}>
          <View style={styles.replyLeadIcon}>
            <Ionicons name="chatbubble-ellipses" size={18} color="#4ADE80" />
          </View>
          <TextInput
            placeholder={t('home.storyReplyPlaceholder', 'Chia sẻ cảm nghĩ của bạn...')}
            placeholderTextColor="rgba(255, 255, 255, 0.65)"
            style={styles.input}
            value={replyText}
            onChangeText={setReplyText}
            onFocus={() => storyRef.current?.pause?.()}
            onBlur={() => storyRef.current?.resume?.()}
            onSubmitEditing={handleSendReply}
            editable={!isSending}
          />
          <TouchableOpacity
            onPress={handleSendReply}
            disabled={!replyText.trim() || isSending}
            accessibilityRole="button"
            activeOpacity={0.85}
          >
            <LinearGradient
              colors={replyText.trim() ? ["#22C55E", "#15803D"] : ["rgba(255,255,255,0.2)", "rgba(255,255,255,0.12)"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.sendButton}
            >
              {isSending ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Ionicons name="paper-plane" size={18} color="#fff" />
              )}
            </LinearGradient>
          </TouchableOpacity>
        </View>
      </View>
    </KeyboardStickyView>
  );
};

// Darkens/lightens a #rrggbb color by `percent` (negative darkens). Kept at
// module scope so FeedModeChip's gradient below can use it without pulling
// in HomeScreen's own local shadeHex (defined inside the component).
const shadeHexColor = (hex, percent) => {
  const num = parseInt(hex.replace("#", ""), 16);
  const amt = Math.round(2.55 * percent);
  const clamp = (v) => Math.max(0, Math.min(255, v));
  const r = clamp((num >> 16) + amt);
  const g = clamp(((num >> 8) & 0x00ff) + amt);
  const b = clamp((num & 0x0000ff) + amt);
  return `#${(0x1000000 + r * 0x10000 + g * 0x100 + b).toString(16).slice(1)}`;
};

// Animated pill used by the feed-mode toggle (Dành cho bạn / Mới nhất /
// Đang theo dõi): the active chip crossfades in a gradient fill + white
// label, and every chip gives a small spring "press" bounce for tactile
// feedback - plain instant style swaps felt flat next to the rest of the
// app's other animated UI.
const FeedModeChip = ({ mode, label, icon, active, onPress, theme, isDarkMode }) => {
  const activeAnim = useRef(new Animated.Value(active ? 1 : 0)).current;
  const pressScale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.spring(activeAnim, {
      toValue: active ? 1 : 0,
      useNativeDriver: false, // driving backgroundColor/opacity, not transform
      friction: 8,
      tension: 80,
    }).start();
  }, [active]);

  const inactiveBg = isDarkMode ? theme.cardBackground : "#fff";
  const textColor = activeAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [isDarkMode ? "#CCC" : "#374151", "#fff"],
  });
  const borderWidth = activeAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 0],
  });
  const gradientOpacity = activeAnim;

  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => {
        Animated.spring(pressScale, { toValue: 0.93, useNativeDriver: true, speed: 60, bounciness: 6 }).start();
      }}
      onPressOut={() => {
        Animated.spring(pressScale, { toValue: 1, useNativeDriver: true, speed: 20, bounciness: 10 }).start();
      }}
    >
      <Animated.View
        style={{
          transform: [{ scale: pressScale }],
          borderRadius: 24,
          overflow: "hidden",
        }}
      >
        <Animated.View
          style={{
            flexDirection: "row",
            alignItems: "center",
            paddingVertical: 9,
            paddingHorizontal: 16,
            gap: 6,
            borderRadius: 24,
            backgroundColor: inactiveBg,
            borderWidth,
            borderColor: isDarkMode ? "#3a3a3a" : "#E2E2E2",
          }}
        >
          <Animated.View
            pointerEvents="none"
            style={[StyleSheet.absoluteFillObject, { opacity: gradientOpacity }]}
          >
            <LinearGradient
              colors={[theme.primary, shadeHexColor(theme.primary, -18)]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFillObject}
            />
          </Animated.View>
          <Ionicons
            name={active ? icon : `${icon}-outline`}
            size={16}
            color={active ? "#fff" : (isDarkMode ? "#AAA" : "#6B7280")}
          />
          <Animated.Text style={{ fontSize: 14, fontWeight: active ? "700" : "500", color: textColor }}>
            {label}
          </Animated.Text>
        </Animated.View>
      </Animated.View>
    </Pressable>
  );
};

// One object for the feed list: FlatList must not be given a new
// viewabilityConfig on every render.
const FEED_VIEWABILITY_CONFIG = { itemVisiblePercentThreshold: 50 };

// Shown after the time on the author's own story while it is held by
// moderation (nobody else is sent a held story).
const heldStorySuffix = (story, t) =>
  story?.moderation_status === "pending"
    ? ` · ${t("story.pendingBadge")}`
    : story?.moderation_status === "rejected"
      ? ` · ${t("story.rejectedBadge")}`
      : "";

const HomeScreen = ({ navigation, route, scrollTriggerRef }) => {
  const { t } = useTranslation();
  const [refreshing, setRefreshing] = React.useState(false);
  // Side inset of the story viewer's centred name/date: the width of the
  // header's icon cluster, measured (see renderStoryHeader).
  const [storyHeaderInset, setStoryHeaderInset] = React.useState(44);
  const refreshIndicatorOpacity = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(refreshIndicatorOpacity, {
      toValue: refreshing ? 1 : 0,
      duration: 200,
      useNativeDriver: true,
    }).start();
  }, [refreshing]);
  const [hasMore, setHasMoreState] = React.useState(true);
  const [currentPage, setCurrentPageState] = React.useState(2);
  const [latestPage, setLatestPageState] = React.useState(1);
  const [followingPage, setFollowingPageState] = React.useState(1);
  const [newsPage, setNewsPageState] = React.useState(1);
  const [loadingMoreState, setLoadingMoreState] = React.useState(false);
  const [loadMoreError, setLoadMoreError] = React.useState(false);
  const hasMoreRef = useRef(true);
  const currentPageRef = useRef(2);
  const latestPageRef = useRef(1);
  const followingPageRef = useRef(1);
  const newsPageRef = useRef(1);
  const feedAbortRef = useRef(null);
  const paginationAbortRef = useRef(null);
  const storiesAbortRef = useRef(null);

  const setHasMore = useCallback((val) => {
    const next = typeof val === "function" ? val(hasMoreRef.current) : val;
    hasMoreRef.current = next;
    setHasMoreState(next);
  }, []);
  const setCurrentPage = useCallback((val) => {
    const next = typeof val === "function" ? val(currentPageRef.current) : val;
    currentPageRef.current = next;
    setCurrentPageState(next);
  }, []);
  const setLatestPage = useCallback((val) => {
    const next = typeof val === "function" ? val(latestPageRef.current) : val;
    latestPageRef.current = next;
    setLatestPageState(next);
  }, []);
  const setFollowingPage = useCallback((val) => {
    const next = typeof val === "function" ? val(followingPageRef.current) : val;
    followingPageRef.current = next;
    setFollowingPageState(next);
  }, []);
  const setNewsPage = useCallback((val) => {
    const next = typeof val === "function" ? val(newsPageRef.current) : val;
    newsPageRef.current = next;
    setNewsPageState(next);
  }, []);
  const deliveredIdsRef = useRef(new Set());
  const viewedPosts = useRef(new Set());
  const [activePostId, setActivePostId] = React.useState(null);
  const isFocused = useIsFocused();
  const flatListRef = React.useRef(null);
  // feedMode lives in the context so it survives this screen being mounted
  // again (see FeedContext).
  const { feed, setFeed, feedMode, setFeedMode } = useContext(FeedContext);
  // Bumped by every full load of a tab: an answer that arrives after the
  // user moved to another tab is dropped instead of replacing its posts.
  const feedLoadIdRef = useRef(0);
  const storyRef = useRef(null);
  const actionSheetRef = useRef(null);
  const [userStories, setUserStories] = useState([]);
  const [adRefreshKey, setAdRefreshKey] = useState(0);
  const [visibleAdIds, setVisibleAdIds] = useState({});
  const visibleAdIdsRef = useRef(new Set());
  const [currentStory, setCurrentStory] = useState(null);
  const currentStoryRef = useRef(null);
  useEffect(() => {
    currentStoryRef.current = currentStory;
  }, [currentStory]);
  const [currentStoryUser, setCurrentStoryUser] = useState(null);
  const [reportModalVisible, setReportModalVisible] = useState(false);
  const [isOptionsSheetOpen, setIsOptionsSheetOpen] = useState(false);
  const [isViewersSheetOpen, setIsViewersSheetOpen] = useState(false);
  const [isStoryVisible, setIsStoryVisible] = useState(false);
  const {
    username,
    isLoggedIn,
    emailVerifiedAt,
    userInfo,
    updateEmailVerificationStatus,
    refreshUserInfo,
    blockedUsers,
    blockUser: blockUserInContext,
    getAvatarUrl,
  } = useContext(AuthContext);
  const ownTheme = useOwnProfileTheme(username);
  const { updateStatusBar } = useStatusBar();
  const { theme, isDarkMode, autoplayVideos } = useTheme();
  const insets = useSafeAreaInsets();
  // The status bar follows the theme by itself (App.js) whenever the
  // StatusBarContext holds nothing; the context is only for real overrides,
  // such as the black story viewer below. Home used to write the THEME's
  // style into it on focus, and App.js re-applies the context after every
  // navigation: once the theme changed, or the story viewer had restored an
  // old snapshot, that stored value was stale and every screen without a
  // style of its own (Settings after coming back from About...) got the
  // wrong icons on Android until Home was focused again. So on focus Home
  // now only clears what another tab may have left.
  useEffect(() => {
    const unsubscribe = navigation.addListener("focus", () => {
      if (!isStoryVisible) {
        updateStatusBar(null, null);
      }
    });
    return unsubscribe;
  }, [navigation, isStoryVisible, updateStatusBar]);

  // Open feedback form with haptic feedback
  const openFeedback = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    navigation.navigate("FeedbackScreen", { source: "home_logo_long_press" });
  }, [navigation]);

  // Open forum screen with haptic feedback
  const openForum = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    navigation.navigate("ForumScreen");
  }, [navigation]);

  // Open search screen with haptic feedback
  const openSearch = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    navigation.navigate("SearchScreen");
  }, [navigation]);

  const [verificationModalVisible, setVerificationModalVisible] =
    useState(false);
  const [resendingVerification, setResendingVerification] = useState(false);
  const scrollPositionRef = useRef(0);
  const lastScrollYRef = useRef(0);
  const lastHomeScrollEmitRef = useRef(0);
  const isScrollingRef = useRef(false);
  const isProcessingRef = useRef(false);
  const lastTriggerTimeRef = useRef(0);
  const [scrollEnabled, setScrollEnabled] = useState(true);
  const [clientMuted, setClientMuted] = useState({});

  const toggleClientMute = (storyId) => {
    setClientMuted((prev) => ({
      ...prev,
      [storyId]: !prev[storyId],
    }));
  };

  useEffect(() => {
    const subscription = DeviceEventEmitter.addListener(
      "SET_FEED_SCROLL_ENABLED",
      (enabled) => {
        setScrollEnabled(enabled);
      }
    );
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    const openSub = DeviceEventEmitter.addListener("STORY_VIEWERS_SHEET_OPENED", () => {
      setIsViewersSheetOpen(true);
      if (isStoryVisible) {
        storyRef.current?.pause?.();
      }
    });
    const closeSub = DeviceEventEmitter.addListener("STORY_VIEWERS_SHEET_CLOSED", () => {
      setIsViewersSheetOpen(false);
      if (isStoryVisible) {
        storyRef.current?.resume?.();
      }
    });
    return () => {
      openSub.remove();
      closeSub.remove();
    };
  }, [isStoryVisible]);

  const wasLoggedInRef = useRef(isLoggedIn);
  React.useEffect(() => {
    const signedOut = wasLoggedInRef.current && !isLoggedIn;
    wasLoggedInRef.current = isLoggedIn;
    // Only on the sign-out itself: on mount this would send a guest back to
    // "For you" while the tab kept in FeedContext is being loaded.
    if (signedOut) {
      // Reset feed state when the user signs out
      setFeed(null);
      setRefreshing(false);
      setHasMore(true);
      setCurrentPage(2);
      setFeedMode("personalized");
      setLatestPage(1);
      deliveredIdsRef.current = new Set();
      viewedPosts.current = new Set();
    }
  }, [isLoggedIn]);

  // Add effect to handle refresh trigger from story creation
  useEffect(() => {
    if (route.params?.refresh) {
      fetchStories();
    }
  }, [route.params?.refresh]);

  // Stories are posted in the background (services/uploadQueue), after the
  // editor has closed: reload the row when one has gone up.
  const [storyPostedAt, setStoryPostedAt] = useState(0);
  useEffect(() => {
    const subscription = DeviceEventEmitter.addListener(STORY_POSTED_EVENT, () =>
      setStoryPostedAt(Date.now())
    );
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    if (storyPostedAt) {
      fetchStories();
    }
  }, [storyPostedAt]);

  // Handle story highlighting from notifications
  useEffect(() => {
    if (!route.params?.highlightStoryId || userStories.length === 0) return;

    const storyToHighlight = String(route.params.highlightStoryId);
    const userWithStory = userStories.find((user) =>
      user.stories.some((story) => String(story.storyId ?? story.id) === storyToHighlight)
    );

    if (!userWithStory) return;

    // Once: the param would otherwise still be there the next time the story
    // row reloads, and the story would pop up again after it was closed.
    navigation.setParams({ highlightStoryId: undefined });

    // No cleanup that cancels this: clearing the param above re-runs the
    // effect, and a cleanup would cancel the open it has just scheduled.
    setTimeout(() => {
      storyRef.current?.show?.(userWithStory.id);
    }, 500);
  }, [route.params?.highlightStoryId, userStories]);

  // Handle deep link: com.fatties.youth://story/<storyId>
  // App.js passes openStoryId param when user taps a story share link
  useEffect(() => {
    if (!route.params?.openStoryId || userStories.length === 0) return;

    const targetId = String(route.params.openStoryId);

    // Find which user owns this story (story.id is numeric, compare as string)
    const userWithStory = userStories.find((user) =>
      user.stories.some((story) => String(story.storyId ?? story.id) === targetId)
    );

    // Handled (or the story is gone): drop the param. It used to stay in the
    // route, so each reload of the story row - which happens on its own -
    // opened the story again after the user had closed it.
    navigation.setParams({ openStoryId: undefined });

    if (userWithStory) {
      // Small delay to let the screen finish mounting before opening viewer
      setTimeout(() => {
        storyRef.current?.show(userWithStory.id); // user.id = username string
      }, 600);
    }
  }, [route.params?.openStoryId, userStories]);

  const currentStoryUserRef = useRef(null); // Ref to hold fresh user object for callbacks

  const updateCurrentStoryUser = (user) => {
    setCurrentStoryUser(user);
    currentStoryUserRef.current = user;
  };

  const handleFetchFeed = async (page = 1) => {
    const loadId = ++feedLoadIdRef.current;
    feedAbortRef.current?.abort();
    paginationAbortRef.current?.abort();
    loadingMoreRef.current = false;
    setLoadingMoreState(false);
    setLoadMoreError(false);
    const controller = new AbortController();
    feedAbortRef.current = controller;

    try {
      if (page === 1) {
        const cachedStr = storage.getString("cached_feed");
        if (cachedStr) {
          try {
            const parsed = JSON.parse(cachedStr);
            if (Array.isArray(parsed) && parsed.length > 0) {
              setFeed((prev) => prev ? prev : parsed);
            }
          } catch(e) {}
        }
        setRefreshing(true);
      }

      const response = await getPersonalizedFeed(page, { signal: controller.signal });
      if (controller.signal.aborted || loadId !== feedLoadIdRef.current) return;
      const posts = response?.data?.data;
      const validPosts = Array.isArray(posts) ? posts : [];
      setFeed(validPosts);
      validPosts.forEach((post) => post?.id != null && deliveredIdsRef.current.add(post.id));

      if (page === 1 && validPosts.length > 0) {
        storage.set("cached_feed", JSON.stringify(validPosts));
      }
    } catch (error) {
      if (isRequestCanceled(error) || controller.signal.aborted || loadId !== feedLoadIdRef.current) return;
      console.log("Error fetching newsfeed:", error);
      setFeed((prev) => prev ?? []);
      Toast.show({
        type: "error",
        text1: t('common.error'),
        text2: t('home.loadingError'),
        autoHide: true,
        visibilityTime: 5000,
        topOffset: 60,
      });
    } finally {
      if (page === 1 && !controller.signal.aborted) {
        setTimeout(() => {
          setRefreshing(false);
        }, 600);
      }
    }
  };

  // First page of a tab other than "For you" (which is handleFetchFeed).
  const loadModeFeed = (mode) => {
    const loadId = ++feedLoadIdRef.current;
    feedAbortRef.current?.abort();
    paginationAbortRef.current?.abort();
    loadingMoreRef.current = false;
    setLoadingMoreState(false);
    setLoadMoreError(false);
    const controller = new AbortController();
    feedAbortRef.current = controller;

    deliveredIdsRef.current = new Set();
    setHasMore(true);
    if (mode === "latest") {
      setLatestPage(2);
    } else if (mode === "youth-news") {
      setNewsPage(2);
    } else {
      setFollowingPage(2);
    }
    const request =
      mode === "latest"
        ? getLatestFeed(1, { signal: controller.signal })
        : mode === "youth-news"
        ? getNewsFeed(1, { signal: controller.signal })
        : getFollowingFeed(1, { signal: controller.signal });
    request
      .then((response) => {
        if (controller.signal.aborted || loadId !== feedLoadIdRef.current) return;
        // An API older than the youth-news tab ignores the mode and answers
        // with the ordinary feed: show nothing rather than the wrong posts.
        const posts =
          mode === "youth-news" && response?.data?.mode !== "youth-news" ? [] : response?.data?.data;
        const validPosts = Array.isArray(posts) ? posts : [];
        validPosts.forEach((p) => p?.id != null && deliveredIdsRef.current.add(p.id));
        setFeed(validPosts);
        if (validPosts.length === 0) setHasMore(false);
      })
      .catch((error) => {
        if (isRequestCanceled(error) || controller.signal.aborted || loadId !== feedLoadIdRef.current) return;
        setFeed([]);
      });
  };

  // On mount: the tab kept in FeedContext, which is not "For you" when this
  // screen is mounted again after the stack was reset.
  React.useEffect(() => {
    if (feedMode === "personalized") {
      handleFetchFeed();
    } else {
      loadModeFeed(feedMode);
    }
    return () => {
      feedAbortRef.current?.abort();
      paginationAbortRef.current?.abort();
      storiesAbortRef.current?.abort();
      loadingMoreRef.current = false;
    };
  }, []);

  // Manual tab switch: reset feed state and reload from the chosen mode.
  const switchFeedMode = React.useCallback((mode) => {
    if (mode === feedMode) return;
    feedAbortRef.current?.abort();
    paginationAbortRef.current?.abort();
    loadingMoreRef.current = false;
    setLoadingMoreState(false);
    setLoadMoreError(false);
    setFeed(null);
    setHasMore(true);
    deliveredIdsRef.current = new Set();
    setFeedMode(mode);
    if (mode === "personalized") {
      setCurrentPage(2);
      handleFetchFeed(1);
    } else {
      loadModeFeed(mode);
    }
  }, [feedMode, setCurrentPage, setFeed, setFeedMode, setHasMore]);

  // One load-more at a time, and keep paging until something new shows up:
  // a page whose posts were all delivered already used to add nothing, so the
  // list did not grow, FlatList never fired onEndReached again and the footer
  // spinner stayed forever.
  const loadingMoreRef = React.useRef(false);
  const MAX_EMPTY_PAGES = 5;

  const loadMorePages = useCallback(async (fetchPage, startPage, advancePage, loadId, signal) => {
    let page = startPage;
    for (let i = 0; i < MAX_EMPTY_PAGES; i++) {
      if (signal?.aborted || loadId !== feedLoadIdRef.current) return;
      const response = await fetchPage(page, { signal });
      if (signal?.aborted || loadId !== feedLoadIdRef.current) return;
      const newPosts = response?.data?.data;
      if (!Array.isArray(newPosts) || newPosts.length === 0) {
        setHasMore(false);
        return;
      }
      page += 1;
      advancePage(page);
      const freshPosts = newPosts.filter((post) => post?.id == null || !deliveredIdsRef.current.has(post.id));
      freshPosts.forEach((post) => post?.id != null && deliveredIdsRef.current.add(post.id));
      if (freshPosts.length > 0) {
        setFeed((prevData) => {
          if (!Array.isArray(prevData)) return freshPosts;
          const existingIds = new Set(prevData.map((p) => p?.id).filter(Boolean));
          const deduped = freshPosts.filter((p) => p?.id == null || !existingIds.has(p.id));
          return [...prevData, ...deduped];
        });
        return;
      }
    }
  }, [setFeed, setHasMore]);

  const onEndReached = useCallback(() => {
    if (!hasMoreRef.current || loadingMoreRef.current || refreshing) return;

    const loadId = feedLoadIdRef.current;
    paginationAbortRef.current?.abort();
    const controller = new AbortController();
    paginationAbortRef.current = controller;
    loadingMoreRef.current = true;
    setLoadingMoreState(true);
    setLoadMoreError(false);

    if (feedMode === "latest" || feedMode === "following" || feedMode === "youth-news") {
      const [fetchPage, startPage, advancePage] =
        feedMode === "latest"
          ? [getLatestFeed, latestPageRef.current, setLatestPage]
          : feedMode === "youth-news"
          ? [getNewsFeed, newsPageRef.current, setNewsPage]
          : [getFollowingFeed, followingPageRef.current, setFollowingPage];
      loadMorePages(fetchPage, startPage, advancePage, loadId, controller.signal)
        .catch((error) => {
          if (isRequestCanceled(error) || controller.signal.aborted || loadId !== feedLoadIdRef.current) return;
          console.error("Error loading more posts:", error);
          setLoadMoreError(true);
        })
        .finally(() => {
          if (paginationAbortRef.current === controller) {
            loadingMoreRef.current = false;
            setLoadingMoreState(false);
          }
        });
      return;
    }

    const pageToFetch = currentPageRef.current;
    getPersonalizedFeed(pageToFetch, { signal: controller.signal })
      .then(async (response) => {
        if (controller.signal.aborted || loadId !== feedLoadIdRef.current) return;
        const newPosts = response?.data?.data;
        const exhausted = response?.data?.exhausted || !Array.isArray(newPosts) || newPosts.length === 0;

        if (Array.isArray(newPosts) && newPosts.length > 0) {
          const freshPosts = newPosts.filter((post) => post?.id == null || !deliveredIdsRef.current.has(post.id));
          freshPosts.forEach((post) => post?.id != null && deliveredIdsRef.current.add(post.id));
          if (freshPosts.length > 0) {
            setFeed((prevData) => {
              if (!Array.isArray(prevData)) return freshPosts;
              const existingIds = new Set(prevData.map((p) => p?.id).filter(Boolean));
              const deduped = freshPosts.filter((p) => p?.id == null || !existingIds.has(p.id));
              return [...prevData, ...deduped];
            });
          }
          setCurrentPage(pageToFetch + 1);
        }

        if (exhausted) {
          setFeedMode("latest");
          setLatestPage(1);
          setFeed((prevData) => {
            const divider = {
              id: "feed-divider-latest",
              type: "divider",
              label: t("home.feedExhaustedDivider"),
            };
            const list = Array.isArray(prevData) ? prevData : [];
            if (list.some((item) => item?.type === "divider")) return list;
            return [...list, divider];
          });
          // The divider alone does not make the list fire onEndReached again,
          // so start the latest posts here.
          await loadMorePages(getLatestFeed, 1, setLatestPage, loadId, controller.signal);
        }
      })
      .catch((error) => {
        if (isRequestCanceled(error) || controller.signal.aborted || loadId !== feedLoadIdRef.current) return;
        console.error("Error loading more posts:", error);
        setLoadMoreError(true);
      })
      .finally(() => {
        if (paginationAbortRef.current === controller) {
          loadingMoreRef.current = false;
          setLoadingMoreState(false);
        }
      });
  }, [
    feedMode,
    loadMorePages,
    refreshing,
    setCurrentPage,
    setFeed,
    setFeedMode,
    setFollowingPage,
    setLatestPage,
    setNewsPage,
    t,
  ]);

  const ListEndLoader = () => {
    if (loadingMoreState) {
      return (
        <View
          style={{
            marginTop: 20,
            paddingBottom: 16,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <ActivityIndicator size="small" color={theme.primary} />
        </View>
      );
    }
    if (loadMoreError && hasMore) {
      return (
        <TouchableOpacity
          onPress={onEndReached}
          style={{
            marginTop: 16,
            paddingVertical: 12,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text style={{ color: theme.primary, fontWeight: "600", fontSize: 14 }}>
            {t("common.retry", "Chạm để thử lại")}
          </Text>
        </TouchableOpacity>
      );
    }
    return null;
  };

  // One object per real change: a new one on every render made the list
  // re-render all of its rows each time anything on this screen changed.
  const feedExtraData = React.useMemo(
    () => ({ t, theme, isDarkMode, activePostId, isFocused, autoplayVideos, visibleAdIds, adRefreshKey }),
    [t, theme, isDarkMode, activePostId, isFocused, autoplayVideos, visibleAdIds, adRefreshKey]
  );

  const handleExpandPost = (index) => {
    if (flatListRef.current) {
      flatListRef.current.scrollToIndex({
        index,
        animated: false,
      });
    }
  };

  const handleVoteUpdate = (postId, newVotes) => {
    setFeed((prevFeed) =>
      prevFeed
        ? prevFeed.map((post) =>
            post.id === postId ? { ...post, votes: newVotes } : post
          )
        : prevFeed
    );
  };

  const handleSaveUpdate = (postId, savedStatus) => {
    setFeed((prevFeed) =>
      prevFeed
        ? prevFeed.map((post) =>
            post.id === postId ? { ...post, saved: savedStatus } : post
          )
        : prevFeed
    );
  };

  // The row renderer is stable: the handlers it hands to PostItem are read
  // through a ref (PostItem keeps its own stable wrappers), so it only changes
  // with what a row really draws. An inline function here was a new renderItem
  // on every render of this screen, re-rendering every mounted row's cell.
  const feedHandlersRef = useRef({});
  feedHandlersRef.current = { handleExpandPost, handleVoteUpdate, handleSaveUpdate };
  const renderFeedItem = useCallback(
    ({ item, index }) =>
      item.type === "divider" ? (
        <View style={{ paddingVertical: 16, paddingHorizontal: 20, alignItems: "center" }}>
          <Text style={{ color: theme.textSecondary || theme.text, fontSize: 13 }}>
            {item.label}
          </Text>
        </View>
      ) : item.type === "ad" ? (
        <FeedAdCard
          navigation={navigation}
          isVisible={Boolean(visibleAdIds[item.id])}
          refreshKey={adRefreshKey}
          isFocused={isFocused && !isStoryVisible}
        />
      ) : (
        <PostItem
          item={item}
          onExpand={() => feedHandlersRef.current.handleExpandPost(index)}
          onVoteUpdate={(...args) => feedHandlersRef.current.handleVoteUpdate(...args)}
          onSaveUpdate={(...args) => feedHandlersRef.current.handleSaveUpdate(...args)}
          navigation={navigation}
          isActive={autoplayVideos && isFocused && item.id === activePostId}
        />
      ),
    [theme, navigation, autoplayVideos, isFocused, isStoryVisible, activePostId, visibleAdIds, adRefreshKey]
  );

  const handleViewableItemsChanged = useCallback(({ viewableItems }) => {
    if (!viewableItems) return;

    // Facebook-style autoplay: only one post's video plays at a time. Only
    // pick a post that actually contains a video so scrolling past text/image
    // posts does not trigger activePostId state updates and list re-renders.
    let activeItem = null;
    const newlyVisibleAds = [];

    viewableItems.forEach((viewableItem) => {
      if (!viewableItem?.item) return;
      if (viewableItem.item.type === "divider") return;
      if (viewableItem.item.type === "ad") {
        const adId = viewableItem.item.id;
        if (adId && !visibleAdIdsRef.current.has(adId)) {
          visibleAdIdsRef.current.add(adId);
          newlyVisibleAds.push(adId);
        }
        return;
      }
      const item = viewableItem.item;
      const postId = item.id;

      if (postId != null && !viewedPosts.current.has(postId)) {
        viewedPosts.current.add(postId); // Mark as viewed
        increasePostView(postId); // Call API
      }

      if (
        !activeItem &&
        ((Array.isArray(item.video_urls) && item.video_urls.length > 0) ||
          (typeof item.video_urls === "string" && item.video_urls.trim()) ||
          item.video_url ||
          item.video)
      ) {
        activeItem = item;
      }
    });

    if (newlyVisibleAds.length > 0) {
      setVisibleAdIds((prev) => {
        const next = { ...prev };
        newlyVisibleAds.forEach((id) => {
          next[id] = true;
        });
        return next;
      });
    }

    const nextId = activeItem ? activeItem.id : null;
    setActivePostId((prev) => (prev === nextId ? prev : nextId));
  }, []);

  const increasePostView = async (postId) => {
    try {
      await incrementPostView(postId);
    } catch (error) {
      console.error("Failed to increase view:", error);
    }
  };

  const handleStoryOptions = (userId) => {
    // If the library passes the userId here, let's use it to ensure context is set!
    if (userId) {
      console.log("handleStoryOptions called with userId:", userId);
      const user = userStories.find((u) => u.id === userId || u.uid === userId);
      if (user) {
        updateCurrentStoryUser({ id: user.uid, username: user.id });
      }
    } else {
      console.log("handleStoryOptions called without userId, relying on currentStoryUser state");
    }

    storyRef.current?.pause?.(); // Pause the story timer
    setIsOptionsSheetOpen(true);
    actionSheetRef.current?.show();
  };

  const handleStoryShow = (userId) => {
    setIsStoryVisible(true);
    if (Platform.OS === "android") {
      StatusBar.setHidden(false);
      updateStatusBar("light-content", "#000000");
    } else {
      updateStatusBar("light-content", "#000000");
    }
  };

  const handleStoryStart = async (userId, storyId) => {
    // userId here matches the 'id' field in transformed data (which is username based on my transform)
    // Actually, let's verify what userId is passed by the library. It passes the story's user id field.
    // In transform, I set uid: user.id, id: user.username.

    // Find the user and story to set current state
    const user = userStories.find((u) => u.id === userId || u.uid === userId);
    if (user) {
      const story = user.stories.find(s => s.id === storyId);
      if (story) {
        setCurrentStory(story.id); // or story.storyId
        updateCurrentStoryUser({ id: user.uid, username: user.id }); // user.id is username string
      }
    }

    // Mark story as viewed when story starts
    if (storyId) {
      try {
        await markStoryAsViewed(storyId);
      } catch (error) {
        // Silently fail - don't show error to user
        console.error("Failed to mark story as viewed:", error);
      }
    }
  };

  const handleStoryHide = () => {
    setIsStoryVisible(false);
    if (Platform.OS === "android") StatusBar.setHidden(false);
    // Back to the theme's own style (see the focus listener above).
    updateStatusBar(null, null);
    // userStories is only fetched once on mount/blockedUsers change, so the
    // view count shown on the outer story bubble stays stale even though
    // markStoryAsViewed (and any other viewer's view, recorded server-side
    // while you were browsing) already changed it - the in-viewer "views"
    // count is only correct because it does its own fresh fetch. Silently
    // resync after closing so the bubble reflects reality without needing a
    // full pull-to-refresh.
    fetchStories();
  };

  const dismissStoryModal = () => {
    // Method to dismiss story modal
    if (storyRef.current && typeof storyRef.current.hide === "function") {
      storyRef.current.hide();
    }
  };

  /**
   * Swiping up on a story: on your own story it opens the viewers list (the
   * same sheet the "views" pill opens), and on someone else's it follows the
   * story's link sticker, if it has one - exactly what Instagram does.
   */
  const handleStorySwipeUp = (userId, storyId) => {
    const user = userStories.find((item) => item.id === userId || item.uid === userId);
    const story = user?.stories.find(
      (item) => String(item.storyId) === String(storyId) || String(item.id) === String(storyId)
    );

    const isOwnStory =
      String(user?.uid) === String(userInfo?.id) || String(user?.id) === String(userInfo?.username);

    if (isOwnStory) {
      DeviceEventEmitter.emit("SHOW_STORY_VIEWERS", {
        storyId: story?.storyId || storyId,
        isOwn: true,
      });
      return;
    }

    const link = story?.overlays?.items?.find((item) => item.type === "link" && item.url);

    if (link) {
      openStoryLink(link.url);
    }
  };

  /**
   * The story viewer is a native Modal, so anything navigated to while it is
   * up (the link-safety screen included) lands underneath it, invisible.
   * Close the viewer first, then open the link once the modal is gone.
   */
  const openStoryLink = (url) => {
    dismissStoryModal();
    setTimeout(() => openExternalLink(navigation, url, theme), 350);
  };

  /** Soundtrack of the story currently on screen, if it has one. */
  const currentStoryMusic = useMemo(() => {
    if (!currentStory) return null;

    for (const user of userStories) {
      const story = user.stories.find(
        (item) =>
          String(item.storyId) === String(currentStory) || String(item.id) === String(currentStory)
      );

      if (story) return story.music || null;
    }

    return null;
  }, [currentStory, userStories]);

  const [isStoryPaused, setIsStoryPaused] = useState(false);

  useEffect(() => {
    if (!isStoryVisible || !currentStoryMusic) {
      setIsStoryPaused(false);
      return undefined;
    }

    // The library pauses on long-press without telling us, so the music has
    // to follow the progress bar by polling its paused flag.
    const interval = setInterval(() => {
      try {
        setIsStoryPaused(Boolean(storyRef.current?.isPaused?.()));
      } catch (error) {
        // ignore - the modal may already be gone
      }
    }, 300);

    return () => clearInterval(interval);
  }, [isStoryVisible, currentStoryMusic]);

  const handleReportSubmit = async (reason) => {
    try {
      if (!currentStoryUser) return;
      await reportUser({
        reported_user_id: currentStoryUser.id,
        story_id: currentStoryRef.current,
        reason,
      });
      Toast.show({
        type: "success",
        text1: t('home.reportSentTitle'),
        text2: t('home.reportSentBody'),
        topOffset: 60,
      });
    } catch (e) {
      Toast.show({
        type: "error",
        text1: t('common.error'),
        text2: e.response?.data?.message || e.message || t('post.reportError'),
        topOffset: 60,
      });
      throw e;
    }
  };

  const handleBlockUser = () => {
    // Use Alert from React Native (need import, but might rely on Toast or confirming)
    // Since we are in Modal context (ActionSheet), Alert works.
    // But verify Alert is imported? No, it's not imported in snippet.
    // Assuming I'll add Alert to imports if needed, or use a custom Confirmation.
    // For now I'll just use the blockUser API directly with a simple confirmation if possible?
    // Or just call it. But blocking is destructive.
  };

  const fetchStories = async () => {
    storiesAbortRef.current?.abort();
    const controller = new AbortController();
    storiesAbortRef.current = controller;
    try {
      console.log("HomeScreen fetching stories. BlockedUsers:", blockedUsers);
      const response = await getStories({ signal: controller.signal });
      if (controller.signal.aborted) return;
      if (response?.data) {
        console.log("Stories fetched:", response.data.data?.length);
        const formattedStories = transformStoriesData(response);
        setUserStories(formattedStories);

        // Async prefetch story images to speed up story loading
        try {
          const prefetchUrls = [];
          formattedStories.forEach((user) => {
            user.stories?.forEach((story) => {
              if (story.source?.uri) {
                prefetchUrls.push(story.source.uri);
              }
            });
          });
          if (prefetchUrls.length > 0) {
            Promise.all(prefetchUrls.map((uri) => Image.prefetch(uri))).catch((err) =>
              console.log("Error prefetching story images:", err)
            );
          }
        } catch (prefetchErr) {
          console.log("Failed to prefetch stories:", prefetchErr);
        }
      }
    } catch (error) {
      if (isRequestCanceled(error) || controller.signal.aborted) return;
      console.error("Error fetching stories:", error);
    }
  };

  useEffect(() => {
    fetchStories();
  }, [blockedUsers]);

  const resolveStoryMediaUrl = (story) => {
    const candidates = [
      story?.media_url,
      story?.thumbnail_url,
      story?.thumbnail,
      story?.thumb_url,
      story?.preview_url,
      story?.file_url,
      story?.image_url,
      story?.media?.url,
      story?.media?.thumbnail,
      story?.image?.url,
    ];

    for (const candidate of candidates) {
      if (typeof candidate === "string" && candidate.trim()) {
        const normalized = candidate.trim();
        if (/^https?:\/\//i.test(normalized)) {
          return normalized;
        }
        if (normalized.startsWith("/")) {
          return `https://api.chuyenbienhoa.com${normalized}`;
        }
        return `https://api.chuyenbienhoa.com/${normalized.replace(/^\/+/, "")}`;
      }
    }

    return null;
  };

  const shadeHex = (hex, percent) => {
    try {
      let h = hex.replace('#', '').trim();
      if (h.length === 3) {
        h = h.split('').map((c) => c + c).join('');
      }
      const num = parseInt(h, 16);
      let r = (num >> 16) + Math.round(255 * (percent / 100));
      let g = ((num >> 8) & 0x00ff) + Math.round(255 * (percent / 100));
      let b = (num & 0x0000ff) + Math.round(255 * (percent / 100));
      r = Math.max(0, Math.min(255, r));
      g = Math.max(0, Math.min(255, g));
      b = Math.max(0, Math.min(255, b));
      return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
    } catch (e) {
      return hex;
    }
  };

  const getStoryPlaceholderUri = () => {
    return "https://placehold.co/1080x1920/111827/ffffff.png?text=Story";
  };

  // The feed's embedded `story.viewers` array includes the owner's own
  // auto-recorded view, unlike the dedicated /stories/{id}/viewers endpoint
  // used by the viewers-list modal, so it must be excluded here to match.
  const getStoryViewersCount = (story) => {
    if (Array.isArray(story?.viewers) && story.viewers.length > 0) {
      return story.viewers.filter((viewer) => {
        const viewerId = viewer?.id ?? viewer?.user_id;
        if (viewerId != null && userInfo?.id != null) {
          return String(viewerId) !== String(userInfo.id);
        }
        return viewer?.username !== userInfo?.username;
      }).length;
    }
    const rawCount = Number(story?.viewers_count ?? story?.views_count ?? story?.view_count ?? 0);
    return Math.max(0, isNaN(rawCount) ? 0 : rawCount);
  };

  const transformStoriesData = (apiResponse) => {
    if (!apiResponse?.data) return [];

    let users = apiResponse.data.data;
    if (!Array.isArray(users)) return [];

    return users
      .filter((user) => user && Array.isArray(user.stories) && user.stories.length > 0)
      .map((user) => ({
        uid: user.id,
        id: user.username,
        name: user.name,
        isFollowed: user.is_following,
        // Name style + avatar frame of the author (drawn on the tray and viewer)
        profileTheme: user.profile_theme || null,
        avatarSource: {
          uri:
            user.avatar_url ||
            user.profile_picture ||
            `https://api.chuyenbienhoa.com/v1.0/users/${user.username}/avatar`,
        },
        stories: user.stories.map((story) => {
          const mediaUrl = resolveStoryMediaUrl(story);
          const textContent = story.text_content || story.content || story.text || '';
          const storyType = String(story?.type || story?.media_type || "").toLowerCase();
          const isVideoStory = Boolean(mediaUrl) && (
            storyType === "video" ||
            storyType === "mp4" ||
            storyType === "mov" ||
            /\.(mp4|mov|m4v|avi)$/i.test(mediaUrl)
          );
          const shouldRenderAsImage = Boolean(mediaUrl) && !isVideoStory;
          const isTextStory = !mediaUrl && !isVideoStory;

          let gradientColors = ['#1a1a1a'];
          if (story.background_color) {
            try {
              const parsed = JSON.parse(story.background_color);
              if (Array.isArray(parsed) && parsed.length > 0) {
                gradientColors = parsed;
              } else if (typeof parsed === 'string') {
                gradientColors = [parsed];
              }
            } catch {
              gradientColors = [story.background_color] || ['#1a1a1a'];
            }
          }

          // Static thumbnail for the story-row card (not the full-screen
          // viewer): the backend renders a real first-frame image for video
          // stories, and text stories have no media at all - both need a
          // resolved URL distinct from `mediaUrl` (which drives playback).
          const cardThumbnailUri = isVideoStory
            ? resolveStoryMediaUrl({ media_url: story.video_first_frame_url }) || mediaUrl
            : mediaUrl;

          // Editor overlays (text, stickers, mentions, links, music chip) and
          // the story's soundtrack. Photo stories already have their overlays
          // painted into the picture, so those items are only rendered as
          // invisible tap targets - see `flattened` below.
          const overlays = parseStoryOverlays(story.overlays);
          const storyMusic = parseStoryMusic(story.music);

          return {
          id: story.id,
          storyId: story.id, // Store the actual story ID
          userId: user.id, // Store user ID
          username: user.username, // Store username
          source: {
            uri: mediaUrl || getStoryPlaceholderUri(),
          },
          isTextStory,
          cardThumbnailUri,
          previewGradientColors: gradientColors,
          previewText: textContent,
          mediaType: isVideoStory ? "video" : undefined,
          duration: story.duration,
          // A photo with a soundtrack stays up as long as the clip it was
          // posted with; videos keep running for their own length.
          animationDuration:
            !isVideoStory && storyMusic
              ? Math.min(30, Math.max(5, story.duration || 15)) * 1000
              : undefined,
          viewers_count: getStoryViewersCount(story),
          is_muted: story.is_muted || false,
          overlays,
          music: storyMusic,
          renderContent: (() => {
            const colors = gradientColors;
            const text = textContent;

            const overlayLayer = () => (
              <>
                {/* A video keeps its overlays live on top of the playing
                    media; a photo already has them baked in, so the same
                    items are rendered invisibly just to catch taps on the
                    mention/link stickers. */}
                <StoryViewerOverlay
                  overlays={overlays}
                  mediaUri={mediaUrl}
                  isVideo={isVideoStory}
                  viewportWidth={SCREEN_WIDTH}
                  viewportHeight={SCREEN_HEIGHT}
                  interactive
                  onPressMention={(item) => {
                    if (!item.username) return;
                    dismissStoryModal();
                    setTimeout(
                      () => navigation.navigate("ProfileScreen", { username: item.username }),
                      300
                    );
                  }}
                  onPressLink={(item) => {
                    if (!item.url) return;
                    openStoryLink(item.url);
                  }}
                />
              </>
            );

            return () => {
              if (isVideoStory) {
                return overlays ? overlayLayer() : null;
              }

              if (shouldRenderAsImage) {
                return (
                  <>
                    <ZoomableStoryImage
                      uri={mediaUrl}
                      style={{
                        width: SCREEN_WIDTH,
                        height: SCREEN_HEIGHT,
                      }}
                    />
                    {overlayLayer()}
                  </>
                );
              }

              return (
                <LinearGradient
                  colors={colors.length > 1 ? colors : [colors[0] || '#1a1a1a', shadeHex(colors[0] || '#1a1a1a', -12)]}
                  start={{ x: 0.5, y: 0 }}
                  end={{ x: 0.5, y: 1 }}
                  style={{
                    width: SCREEN_WIDTH,
                    height: SCREEN_HEIGHT,
                    justifyContent: 'center',
                    alignItems: 'center',
                    paddingHorizontal: 30,
                  }}
                >
                  <Text style={{
                    color: '#ffffff',
                    fontSize: 24,
                    fontWeight: '600',
                    textAlign: 'center',
                    textShadowColor: 'rgba(0, 0, 0, 0.3)',
                    textShadowOffset: { width: 1, height: 1 },
                    textShadowRadius: 3,
                    includeFontPadding: false,
                  }}>
                    {text}
                  </Text>
                </LinearGradient>
              );
            };
          })(),
          renderFooter: () => (
            <ReplyBar
              storyId={story.id}
              userId={user.id}
              username={user.username}
              navigation={navigation}
              viewersCount={getStoryViewersCount(story)}
              onDismissStory={dismissStoryModal}
              storyRef={storyRef}
            />
          ),
          date: formatTime(story.created_at || story.created_at_human) + heldStorySuffix(story, t),
          moderation_status: story.moderation_status,
          created_at: story.created_at,
          created_at_human: story.created_at_human,
          onStoryItemPress: () => {
            setCurrentStory(story.id);
            setCurrentStoryUser({ id: user.id, username: user.username });
          },
          };
        }),
      }));
  };

  const EmailVerificationAlert = () => {
    if (!isLoggedIn || emailVerifiedAt) {
      return null;
    }

    return (
      <TouchableOpacity
        onPress={() => setVerificationModalVisible(true)}
        style={{
          backgroundColor: isDarkMode ? "#332b00" : "#FFF3CD",
          borderLeftWidth: 4,
          borderLeftColor: "#FFC107",
          padding: 12,
          marginHorizontal: 15,
          marginTop: 10,
          marginBottom: 5,
          borderRadius: 4,
          flexDirection: "row",
          alignItems: "center",
        }}
      >
          <Ionicons name="alert-circle-outline" size={20} color={isDarkMode ? "#FFC107" : "#856404"} />
        <Text
          style={{
            marginLeft: 10,
            color: isDarkMode ? "#FFC107" : "#856404",
            fontSize: 14,
            flex: 1,
          }}
        >
          {t('home.verifyEmail')}
        </Text>
        <Ionicons name="chevron-forward-outline" size={18} color={isDarkMode ? "#FFC107" : "#856404"} />
      </TouchableOpacity>
    );
  };

  const ListHeader = () => {
    const avatarUri = username
      ? getAvatarUrl
        ? getAvatarUrl(username)
        : `https://api.chuyenbienhoa.com/v1.0/users/${username}/avatar`
      : null;

    return (
      <View style={{ paddingTop: insets.top + (Platform.OS === "ios" ? 4 : 8) }}>
        {/* Modern Top Header (Frog Mascot + Title + Sparkle Star + Forum & Search buttons) */}
        <View style={styles.topHeaderRow}>
          <TouchableOpacity
            style={styles.headerLeftGroup}
            activeOpacity={0.75}
            onPress={scrollToTopOrReload}
            onLongPress={openFeedback}
            delayLongPress={450}
            accessibilityRole="button"
            accessibilityLabel={t("navigation.home")}
          >
            <View style={styles.mascotWrapper}>
              <View style={styles.actionLinesWrapper}>
                <View style={[styles.actionLine, styles.actionLine1]} />
                <View style={[styles.actionLine, styles.actionLine2]} />
                <View style={[styles.actionLine, styles.actionLine3]} />
              </View>
              <FastImage
                source={require("../../../assets/logo.png")}
                style={styles.mascotLogo}
                resizeMode="contain"
              />
            </View>
            <View style={styles.titleColumn}>
              <View style={{ flexDirection: "row", alignItems: "center" }}>
                <Text style={[styles.brandTitle, { color: isDarkMode ? "#4ADE80" : "#15803D" }]}>
                  CBH Youth
                </Text>
                <Text style={styles.sparkleStar}>✦</Text>
              </View>
              <Text style={[styles.brandSubtitle, { color: isDarkMode ? "#9CA3AF" : "#6B7280" }]}>
                {t("home.feed", "Bảng tin")}
              </Text>
            </View>
          </TouchableOpacity>

          <View style={styles.headerRightGroup}>
            {/* Forum shortcut button */}
            <TouchableOpacity
              style={[
                styles.headerIconButton,
                {
                  backgroundColor: isDarkMode
                    ? "rgba(34, 197, 94, 0.16)"
                    : "rgba(34, 197, 94, 0.12)",
                },
              ]}
              activeOpacity={0.7}
              onPress={openForum}
              accessibilityRole="button"
              accessibilityLabel={t("navigation.forum", "Diễn đàn")}
            >
              <Ionicons
                name="people-outline"
                size={21}
                color={isDarkMode ? "#4ADE80" : "#15803D"}
              />
            </TouchableOpacity>

            {/* Search shortcut button */}
            <TouchableOpacity
              style={[
                styles.headerIconButton,
                {
                  backgroundColor: isDarkMode
                    ? "rgba(34, 197, 94, 0.16)"
                    : "rgba(34, 197, 94, 0.12)",
                },
              ]}
              activeOpacity={0.7}
              onPress={openSearch}
              accessibilityRole="button"
              accessibilityLabel={t("search.title", "Tìm kiếm")}
            >
              <Ionicons
                name="search-outline"
                size={20}
                color={isDarkMode ? "#4ADE80" : "#15803D"}
              />
            </TouchableOpacity>
          </View>
        </View>

        {EmailVerificationAlert()}

        {/* Sponsored banner carousel right under the home header */}
        <HomeAdBanner
          navigation={navigation}
          refreshKey={adRefreshKey}
          isFocused={isFocused && !isStoryVisible}
        />

        {/* Modern "Bạn đang nghĩ gì?" composer card */}
        <View style={styles.composerCardWrapper}>
          <View
            style={[
              styles.composerCard,
              {
                backgroundColor: isDarkMode ? "#1C1D22" : "#FFFFFF",
                borderColor: isDarkMode ? "#2D3039" : "#E5E7EB",
              },
            ]}
          >
            <View style={styles.composerRow}>
              <TouchableOpacity
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel={t("navigation.profile")}
                onPress={() =>
                  username
                    ? navigation.navigate("ProfileScreen", { username })
                    : navigation.navigate("CreatePostScreen")
                }
              >
                {avatarUri ? (
                  <AvatarFrameWrap theme={ownTheme} size={40}>
                    <View
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: 20,
                        overflow: "hidden",
                      }}
                    >
                      <FastImage
                        source={{ uri: avatarUri }}
                        style={{
                          width: 40,
                          height: 40,
                          borderRadius: 20,
                          borderWidth: StyleSheet.hairlineWidth,
                          borderColor: theme.border,
                        }}
                      />
                    </View>
                  </AvatarFrameWrap>
                ) : (
                  <View
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 20,
                      backgroundColor: theme.iconBackground,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Ionicons name="person-outline" size={20} color={theme.subText} />
                  </View>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel={t("createPost.title")}
                onPress={() => navigation.navigate("CreatePostScreen")}
                style={[
                  styles.composerInputPill,
                  {
                    backgroundColor: isDarkMode ? "#272930" : "#F3F4F6",
                    borderColor: isDarkMode ? "#373A43" : "#E5E7EB",
                  },
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={[styles.composerPlaceholder, { color: theme.subText }]}
                >
                  {t("createPost.placeholderContent")}
                </Text>
                <Ionicons
                  name="create-outline"
                  size={18}
                  color={isDarkMode ? "#4ADE80" : "#16A34A"}
                  style={{ marginLeft: 6 }}
                />
              </TouchableOpacity>
            </View>

            {/* Quick action buttons row (Photo & Story) */}
            <View
              style={[
                styles.composerQuickRow,
                { borderTopColor: isDarkMode ? "#272930" : "#F3F4F6" },
              ]}
            >
              <TouchableOpacity
                style={styles.composerQuickBtn}
                activeOpacity={0.7}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                  Toast.show({
                    type: "info",
                    text1: t("createPost.addMedia", "Ảnh/Video"),
                    text2: t("createPost.openingMediaGallery", "Đang mở thư viện..."),
                    autoHide: true,
                    visibilityTime: 2000,
                    topOffset: 60,
                  });
                  navigation.navigate("CreatePostScreen", { autoPickMedia: true });
                }}
              >
                <View
                  style={[
                    styles.composerQuickIconWrap,
                    { backgroundColor: isDarkMode ? "rgba(34, 197, 94, 0.15)" : "#DCFCE7" },
                  ]}
                >
                  <Ionicons name="images-outline" size={17} color="#22C55E" />
                </View>
                <Text style={[styles.composerQuickLabel, { color: theme.text }]}>
                  {t("createPost.addMedia", "Ảnh/Video")}
                </Text>
              </TouchableOpacity>

              <View
                style={[
                  styles.composerQuickDivider,
                  { backgroundColor: isDarkMode ? "#2E313A" : "#E5E7EB" },
                ]}
              />

              <TouchableOpacity
                style={styles.composerQuickBtn}
                activeOpacity={0.7}
                onPress={() => navigation.navigate("CreateStory")}
              >
                <View
                  style={[
                    styles.composerQuickIconWrap,
                    { backgroundColor: isDarkMode ? "rgba(245, 158, 11, 0.15)" : "#FEF3C7" },
                  ]}
                >
                  <Ionicons name="add-circle-outline" size={18} color="#F59E0B" />
                </View>
                <Text style={[styles.composerQuickLabel, { color: theme.text }]}>
                  {t("home.createStory", "Tạo tin")}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {/* Dành cho bạn / Mới nhất / Đang theo dõi / Tin tức Đoàn feed chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.feedModeScroll}
        >
          {[
            { mode: "personalized", label: t("home.forYou"), icon: "sparkles" },
            { mode: "latest", label: t("home.latest"), icon: "flash" },
            { mode: "following", label: t("home.following"), icon: "people" },
            { mode: "youth-news", label: t("home.youthNews"), icon: "newspaper" },
          ].map(({ mode, label, icon }) => (
            <FeedModeChip
              key={mode}
              mode={mode}
              label={label}
              icon={icon}
              active={feedMode === mode}
              onPress={() => switchFeedMode(mode)}
              theme={theme}
              isDarkMode={isDarkMode}
            />
          ))}
        </ScrollView>

        {/* Modern Stories tray */}
        <View style={styles.storiesSectionWrap}>
          <ScrollView
            style={styles.storiesScrollView}
            contentContainerStyle={styles.storiesContentContainer}
            horizontal
            showsHorizontalScrollIndicator={false}
            scrollEnabled={scrollEnabled}
          >
            {/* Modern Create Story card */}
            <TouchableHighlight
              onPress={() => navigation.navigate("CreateStory")}
              underlayColor={isDarkMode ? "#272930" : "#E5E7EB"}
              style={[
                styles.storyCard,
                {
                  backgroundColor: isDarkMode ? "#1C1D22" : "#FFFFFF",
                  borderColor: isDarkMode ? "#2D3039" : "#E5E7EB",
                },
              ]}
            >
              <View style={{ flex: 1 }}>
                <FastImage
                  source={{
                    uri: `https://api.chuyenbienhoa.com/v1.0/users/${username}/avatar`,
                  }}
                  style={styles.createStoryAvatar}
                />
                <View
                  style={[
                    styles.createStoryBottomArea,
                    { backgroundColor: isDarkMode ? "#1C1D22" : "#FFFFFF" },
                  ]}
                >
                  <Text
                    style={[styles.createStoryLabel, { color: theme.text }]}
                    numberOfLines={1}
                  >
                    {t("home.createStory")}
                  </Text>
                </View>
                <View
                  style={[
                    styles.createStoryAddBadge,
                    {
                      backgroundColor: isDarkMode ? "#1C1D22" : "#FFFFFF",
                      borderColor: isDarkMode ? "#1C1D22" : "#FFFFFF",
                    },
                  ]}
                >
                  <LinearGradient
                    colors={["#22C55E", "#16A34A"]}
                    style={styles.createStoryAddGradient}
                  >
                    <Ionicons name="add" size={22} color="#FFFFFF" />
                  </LinearGradient>
                </View>
              </View>
            </TouchableHighlight>

            {/* Friend stories list */}
            {filteredStories.map((user) => (
              <TouchableHighlight
                key={user.id}
                onPress={() => storyRef.current?.show(user.id)}
                underlayColor="rgba(0,0,0,0.2)"
                style={[
                  styles.storyCard,
                  {
                    backgroundColor: isDarkMode ? "#1C1D22" : "#FFFFFF",
                    borderColor: isDarkMode ? "#2D3039" : "#E5E7EB",
                  },
                ]}
              >
                <View style={{ flex: 1 }}>
                  {/* Story Preview */}
                  {user.stories[0].isTextStory ? (
                    <LinearGradient
                      colors={
                        user.stories[0].previewGradientColors.length > 1
                          ? user.stories[0].previewGradientColors
                          : [
                              user.stories[0].previewGradientColors[0],
                              shadeHex(user.stories[0].previewGradientColors[0], -12),
                            ]
                      }
                      start={{ x: 0.5, y: 0 }}
                      end={{ x: 0.5, y: 1 }}
                      style={styles.storyTextPreviewWrap}
                    >
                      <Text
                        numberOfLines={4}
                        style={{
                          color: "#fff",
                          fontWeight: "700",
                          textAlign: "center",
                          fontSize: 13,
                        }}
                      >
                        {user.stories[0].previewText}
                      </Text>
                    </LinearGradient>
                  ) : (
                    <Image
                      source={{ uri: user.stories[0].cardThumbnailUri }}
                      style={styles.storyImagePreview}
                    />
                  )}

                  {/* Avatar ring with optional profile frame */}
                  <View style={styles.storyAvatarWrap}>
                    {getAvatarFrame(user.profileTheme) ? (
                      <View style={{ margin: 3 }}>
                        <AvatarFrameWrap theme={user.profileTheme} size={28}>
                          <View
                            style={{
                              width: 28,
                              height: 28,
                              borderRadius: 14,
                              overflow: "hidden",
                            }}
                          >
                            <FastImage
                              source={{ uri: user.avatarSource.uri }}
                              style={{ width: 28, height: 28 }}
                            />
                          </View>
                        </AvatarFrameWrap>
                      </View>
                    ) : (
                      <View
                        style={[
                          styles.storyAvatarBorder,
                          { borderColor: theme.primary },
                        ]}
                      >
                        <View
                          style={{
                            width: 26,
                            height: 26,
                            borderRadius: 13,
                            overflow: "hidden",
                          }}
                        >
                          <FastImage
                            source={{ uri: user.avatarSource.uri }}
                            style={{ width: 26, height: 26 }}
                          />
                        </View>
                      </View>
                    )}
                  </View>

                  {/* Gradient overlay + author name */}
                  <View style={styles.storyBottomOverlay}>
                    <LinearGradient
                      colors={["rgba(0,0,0,0.85)", "transparent"]}
                      start={{ x: 0.5, y: 1 }}
                      end={{ x: 0.5, y: 0 }}
                      style={StyleSheet.absoluteFillObject}
                    />
                    <UserNameRow
                      name={user.name}
                      theme={user.profileTheme}
                      maxLines={2}
                      containerStyle={{ padding: 6 }}
                      style={{
                        fontSize: 12.5,
                        fontWeight: "600",
                        color: "#fff",
                        textShadowColor: "rgba(0, 0, 0, 0.8)",
                        textShadowOffset: { width: 0, height: 0 },
                        textShadowRadius: 2,
                      }}
                    />
                  </View>
                </View>
              </TouchableHighlight>
            ))}
          </ScrollView>
        </View>
      </View>
    );
  };

  const handleScroll = (event) => {
    // Track scroll position
    const offsetY = event.nativeEvent.contentOffset.y;
    scrollPositionRef.current = Math.max(0, offsetY); // Ensure non-negative
    isScrollingRef.current = false;
    // The only listener (SameHeader) fades its logo over the first 50px, so
    // once past 80px both before and now there is nothing new to tell it.
    if (offsetY < 80 || lastHomeScrollEmitRef.current < 80) {
      DeviceEventEmitter.emit("HOME_SCROLL", offsetY);
    }
    lastHomeScrollEmitRef.current = offsetY;

    lastScrollYRef.current = offsetY;

    // If scrolled to top during manual scroll, reset processing flag
    if (offsetY <= 10 && isProcessingRef.current && !refreshing) {
      isProcessingRef.current = false;
    }
  };

  const handleScrollBeginDrag = () => {
    isScrollingRef.current = true;
  };

  const handleRefresh = React.useCallback(() => {
    // Prevent multiple refresh calls - use ref for immediate check
    if (isProcessingRef.current) {
      return;
    }

    isProcessingRef.current = true;
    setRefreshing(true);

    // Don't manually scroll - let RefreshControl handle it naturally
    // This prevents content from being pushed down

    fetchStories();
    invalidatePlacementAds(PLACEMENT_FEED_INLINE);
    setAdRefreshKey((k) => k + 1);

    // Refresh user info to update email verification status
    if (isLoggedIn && refreshUserInfo) {
      refreshUserInfo();
    }

    const finishRefresh = () => {
      setTimeout(() => {
        setRefreshing(false);
        isProcessingRef.current = false;
        // Reset scroll position after refresh completes
        scrollPositionRef.current = 0;
      }, 1000);
    };

    if (feed == null) {
      // Cold start / previously empty or errored feed: full load for the active tab.
      if (feedMode === "latest" || feedMode === "following" || feedMode === "youth-news") {
        deliveredIdsRef.current = new Set();
        const fetchPage1 =
          feedMode === "latest" ? getLatestFeed(1) : feedMode === "youth-news" ? getNewsFeed(1) : getFollowingFeed(1);
        fetchPage1
          .then((response) => {
            const posts = response?.data?.data;
            const validPosts = Array.isArray(posts) ? posts : [];
            setFeed(validPosts);
            validPosts.forEach((p) => p?.id != null && deliveredIdsRef.current.add(p.id));
            if (feedMode === "latest") {
              setLatestPage(2);
            } else if (feedMode === "youth-news") {
              setNewsPage(2);
            } else {
              setFollowingPage(2);
            }
          })
          .catch((error) => {
            console.log("Error fetching feed on refresh:", error);
            setFeed((prev) => prev ?? []);
          })
          .finally(finishRefresh);
      } else {
        handleFetchFeed().finally(finishRefresh);
      }
      return;
    }

    // Load the next page of unseen ranked posts and prepend them so they
    // appear immediately at the top after the user pulls down.
    const loadNextPage = feedMode === "latest"
      ? getLatestFeed(latestPage)
      : feedMode === "following"
        ? getFollowingFeed(followingPage)
        : feedMode === "youth-news"
          ? getNewsFeed(newsPage)
          : getPersonalizedFeed(currentPage);

    loadNextPage
      .then((response) => {
        const newPosts = response?.data?.data;
        const exhausted = response?.data?.exhausted ||
          !Array.isArray(newPosts) || newPosts.length === 0;

        if (Array.isArray(newPosts) && newPosts.length > 0) {
          const fresh = newPosts.filter(
            (p) => p?.id == null || !deliveredIdsRef.current.has(p.id)
          );
          fresh.forEach((p) => p?.id != null && deliveredIdsRef.current.add(p.id));

          if (fresh.length > 0) {
            setFeed((prev) => [...fresh, ...(Array.isArray(prev) ? prev : [])]);
          }

          if (feedMode === "latest") {
            setLatestPage((p) => p + 1);
          } else if (feedMode === "following") {
            setFollowingPage((p) => p + 1);
          } else if (feedMode === "youth-news") {
            setNewsPage((p) => p + 1);
          } else {
            setCurrentPage((p) => p + 1);
          }
        }

        if (feedMode === "personalized" && exhausted) {
          setFeedMode("latest");
          setLatestPage(1);
        }
      })
      .catch((error) => {
        console.log("Error loading next feed page on refresh:", error);
      })
      .finally(finishRefresh);
  }, [isLoggedIn, refreshUserInfo, feed, feedMode, currentPage, latestPage, followingPage, newsPage]);

  // Function to scroll to top or reload
  const scrollToTopOrReload = React.useCallback(() => {
    // Debounce: prevent rapid clicks (minimum 300ms between triggers)
    const now = Date.now();
    if (now - lastTriggerTimeRef.current < 300) {
      return;
    }
    lastTriggerTimeRef.current = now;

    // If already processing (refreshing or scrolling), ignore - use ref for immediate check
    if (isProcessingRef.current) {
      return;
    }

    const isAtTop = scrollPositionRef.current <= 10; // Consider 10px threshold for "at top"

    if (isAtTop) {
      // Already at top, trigger refresh (like pull-to-refresh)
      // This will set isProcessingRef to true, preventing multiple calls
      handleRefresh();
    } else {
      // Scroll to top first, then user can click again to refresh
      // Use a ref to track if we're scrolling to top
      const wasScrollingToTop = isProcessingRef.current;
      isProcessingRef.current = true;

      if (flatListRef.current) {
        flatListRef.current.scrollToOffset({
          offset: 0,
          animated: true,
        });
        // Reset processing flag after scroll animation completes
        // This allows the next click to trigger refresh
        setTimeout(() => {
          scrollPositionRef.current = 0;
          isProcessingRef.current = false;
        }, 600); // Slightly longer to ensure scroll completes
      } else {
        isProcessingRef.current = false;
      }
    }
  }, [handleRefresh]);

  // Expose scroll/reload function via ref callback
  React.useEffect(() => {
    if (scrollTriggerRef) {
      scrollTriggerRef(scrollToTopOrReload);
    }
  }, [scrollTriggerRef, scrollToTopOrReload]);

  // Refresh user info when app comes to foreground
  React.useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextAppState) => {
      if (nextAppState === "active" && isLoggedIn && refreshUserInfo) {
        // App has come to the foreground, refresh user info to update email verification status
        refreshUserInfo();
      }
    });

    return () => {
      subscription?.remove();
    };
  }, [isLoggedIn, refreshUserInfo]);

  const handleResendVerification = async () => {
    setResendingVerification(true);
    try {
      await resendVerificationEmail();
      Toast.show({
        type: "success",
        text1: t('home.resendVerificationSuccess'),
        text2:
          t('home.resendVerificationSuccessBody'),
        autoHide: true,
        visibilityTime: 5000,
        topOffset: 60,
      });
      setVerificationModalVisible(false);
    } catch (error) {
      Toast.show({
        type: "error",
        text1: t('common.error'),
        text2:
          error.message ||
          t('home.resendVerificationError'),
        autoHide: true,
        visibilityTime: 5000,
        topOffset: 60,
      });
    } finally {
      setResendingVerification(false);
    }
  };

  const ResendVerificationModal = () => {
    return (
      <Modal
        visible={verificationModalVisible}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setVerificationModalVisible(false)}
      >
        <TouchableWithoutFeedback
          onPress={() => setVerificationModalVisible(false)}
        >
          <View
            style={{
              flex: 1,
              backgroundColor: "rgba(0, 0, 0, 0.5)",
              justifyContent: "center",
              alignItems: "center",
            }}
          >
            <TouchableWithoutFeedback>
              <View
                style={{
                  backgroundColor: theme.cardBackground,
                  borderRadius: 12,
                  padding: 20,
                  width: "85%",
                  maxWidth: 400,
                }}
              >
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    marginBottom: 15,
                  }}
                >
                  <View
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 20,
                      backgroundColor: "#FFF3CD",
                      justifyContent: "center",
                      alignItems: "center",
                      marginRight: 12,
                    }}
                  >
                    <Ionicons name="mail-outline" size={24} color="#FFC107" />
                  </View>
                  <Text
                    style={{
                      fontSize: 20,
                      fontWeight: "bold",
                      color: theme.text,
                      flex: 1,
                    }}
                  >
                    {t('home.verifyEmail')}
                  </Text>
                  <TouchableOpacity
                    onPress={() => setVerificationModalVisible(false)}
                    style={{ padding: 5 }}
                  >
                    <Ionicons name="close" size={24} color={theme.subText} />
                  </TouchableOpacity>
                </View>

                <Text
                  style={{
                    fontSize: 15,
                    color: theme.subText,
                    marginBottom: 15,
                    lineHeight: 22,
                  }}
                >
                  {t('home.useFullFeatures')}
                </Text>

                {userInfo?.email && (
                  <View
                    style={{
                      backgroundColor: isDarkMode ? "#1f2937" : "#F5F5F5",
                      padding: 12,
                      borderRadius: 8,
                      marginBottom: 15,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 13,
                        color: theme.subText,
                        marginBottom: 4,
                      }}
                    >
                      {t('home.yourEmail')}:
                    </Text>
                    <Text
                      style={{
                        fontSize: 15,
                        color: theme.text,
                        fontWeight: "500",
                      }}
                    >
                      {userInfo.email}
                    </Text>
                  </View>
                )}

                <TouchableOpacity
                  onPress={handleResendVerification}
                  disabled={resendingVerification}
                  style={{
                    backgroundColor: resendingVerification ? "#CCC" : theme.primary,
                    paddingVertical: 12,
                    paddingHorizontal: 20,
                    borderRadius: 8,
                    alignItems: "center",
                    marginBottom: 10,
                  }}
                >
                  {resendingVerification ? (
                    <ActivityIndicator color="white" />
                  ) : (
                    <Text
                      style={{
                        color: "white",
                        fontSize: 16,
                        fontWeight: "600",
                      }}
                    >
                      {t('home.resendVerificationEmail')}
                    </Text>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => setVerificationModalVisible(false)}
                  disabled={resendingVerification}
                  style={{
                    paddingVertical: 12,
                    alignItems: "center",
                  }}
                >
                  <Text
                    style={{
                      color: theme.subText,
                      fontSize: 15,
                    }}
                  >
                    {t('common.close')}
                  </Text>
                </TouchableOpacity>
              </View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>
    );
  };



  const filteredFeed = useMemo(() => {
    if (feed === null) return null;
    // Guard against non-array feed values from unexpected server responses
    const safeFeed = Array.isArray(feed) ? feed : [];
    if (blockedUsers && blockedUsers.length > 0) {
      const blocked = new Set(blockedUsers);
      return safeFeed.filter((post) => !blocked.has(post.user?.username));
    }
    return safeFeed;
  }, [feed, blockedUsers]);

  // Interleave an in-feed sponsored slot after every 5th real post.
  const feedWithAds = useMemo(() => {
    if (filteredFeed === null) return null;
    const out = [];
    let realPostCount = 0;
    let adSlotIndex = 0;
    for (let i = 0; i < filteredFeed.length; i++) {
      const item = filteredFeed[i];
      out.push(item);
      if (item?.type !== "divider") {
        realPostCount += 1;
        if (realPostCount % 5 === 0) {
          adSlotIndex += 1;
          out.push({ type: "ad", id: `feed-ad-${adSlotIndex}` });
        }
      }
    }
    return out;
  }, [filteredFeed]);

  const filteredStories = useMemo(() => {
    if (!userStories) return [];
    const filtered = blockedUsers && blockedUsers.length > 0
      ? userStories.filter((user) => !blockedUsers.includes(user.id))
      : userStories;

    return filtered.map((user) => ({
      ...user,
      stories: user.stories.map((story) => ({
        ...story,
        date: formatTime(story.created_at || story.created_at_human || "") + heldStorySuffix(story, t),
        renderFooter: () => (
          <ReplyBar
            storyId={story.storyId}
            userId={story.userId}
            username={story.username}
            navigation={navigation}
            viewersCount={story.viewers_count || 0}
            onDismissStory={dismissStoryModal}
            storyRef={storyRef}
          />
        ),
      })),
    }));
  }, [userStories, blockedUsers, t, navigation]);



  return filteredFeed == null ? (
    <ScrollView
      contentContainerStyle={{
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: theme.background,
        flexGrow: 1,
      }}
      alwaysBounceVertical
      bounces
      overScrollMode="always"
      refreshControl={
        <RefreshControl
          tintColor="transparent"
          colors={["transparent"]}
          progressBackgroundColor="transparent"
          style={{ backgroundColor: "transparent" }}
          progressViewOffset={-1000}
          refreshing={refreshing}
          onRefresh={() => {
            if (!isProcessingRef.current) {
              handleRefresh();
            }
          }}
        />
      }
    >
      <ActivityIndicator size="large" color={theme.primary} />
      <Text style={{ marginTop: 15, color: theme.text }}>{t('home.loadingFeed')}</Text>
    </ScrollView>
  ) : (
    <>
      <View style={{ backgroundColor: theme.background, flex: 1 }}>
        {/* Soft Ambient Light-Green Glow at Top */}
        <LinearGradient
          colors={
            isDarkMode
              ? ["rgba(20, 83, 45, 0.45)", "rgba(15, 23, 42, 0)"]
              : ["#E8F8EA", "rgba(240, 253, 244, 0.4)", "transparent"]
          }
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={[styles.ambientGlow, { height: insets.top + 140 }]}
          pointerEvents="none"
        />

        <Animated.View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: insets.top + 54,
            left: 0,
            right: 0,
            alignItems: "center",
            zIndex: 10,
            opacity: refreshIndicatorOpacity,
            transform: [
              {
                translateY: refreshIndicatorOpacity.interpolate({
                  inputRange: [0, 1],
                  outputRange: [-16, 0],
                }),
              },
            ],
          }}
        >
          <CustomLoading size={44} showBackdrop />
        </Animated.View>
        <FlatList
          // Capped and centered so posts read as a normal-width column
          // instead of stretching edge-to-edge on a tablet or unfolded
          // foldable - phones never reach this width, so nothing changes
          // for them.
          style={{ width: "100%", maxWidth: CONTENT_MAX_WIDTH, alignSelf: "center" }}
          onScroll={handleScroll}
          onScrollBeginDrag={handleScrollBeginDrag}
          scrollEventThrottle={16}
          ref={flatListRef}
          showsVerticalScrollIndicator={false}
          data={feedWithAds}
          extraData={feedExtraData}
          keyExtractor={(item, index) =>
            item.type === "divider"
              ? "caught-up-divider"
              : item.type === "ad"
                ? item.id
                : `post-${item.id ?? index}`
          }
          // One screen mounted above and below the visible one: posts are
          // tall, and everything outside is unmounted (its measured height
          // is kept, so scrolling back up lands in the same place).
          initialNumToRender={4}
          maxToRenderPerBatch={4}
          windowSize={3}
          updateCellsBatchingPeriod={50}
          removeClippedSubviews={Platform.OS === 'android'}
          contentContainerStyle={{
            paddingTop: 0,
            paddingBottom: 110 + insets.bottom,
            backgroundColor: "transparent",
          }}
          renderItem={renderFeedItem}
          onEndReached={onEndReached}
          onEndReachedThreshold={0.2}
          onViewableItemsChanged={handleViewableItemsChanged}
          viewabilityConfig={FEED_VIEWABILITY_CONFIG}
          refreshControl={
            <RefreshControl
              tintColor="transparent"
              colors={["transparent"]}
              progressBackgroundColor="transparent"
              style={{ backgroundColor: "transparent" }}
              progressViewOffset={-1000}
              refreshing={refreshing}
              onRefresh={() => {
                // When user pulls to refresh, also prevent multiple calls
                if (!isProcessingRef.current) {
                  handleRefresh();
                }
              }}
            />
          }
          // Elements, not the functions: both are redefined on every render,
          // and FlatList renders a function as a component - a new type each
          // time, so the whole header (tabs, story tray) was unmounted and
          // mounted again on every state change of this screen.
          ListFooterComponent={ListEndLoader()}
          ListHeaderComponent={ListHeader()}
        />

        <InstagramStories
          key={filteredStories.map(u => u.stories.length).join('-')}
          ref={storyRef}
          stories={filteredStories}
          hideAvatarList={true}
          showName={true}
          statusBarTranslucent={false}
          // The library puts the progress bars 44pt and the header 60pt from
          // the top on iOS - fine under a 20pt status bar, inside the island
          // on newer phones. Both follow the real inset instead (same 16pt
          // between them). On Android its container already starts below the
          // status bar, so its own 16 / 32 stay.
          progressContainerStyle={{ top: Platform.OS === "ios" ? insets.top + 8 : 16 }}
          headerContainerStyle={{ top: Platform.OS === "ios" ? insets.top + 24 : 32 }}
          backgroundColor="#000000"
          mediaContainerStyle={{ backgroundColor: "#000000" }}
          imageProps={{ resizeMode: "contain" }}
          imageStyles={StyleSheet.absoluteFillObject}
          videoProps={{
            // Contain: the editor previews video letterboxed inside the 9:16
            // canvas too, so this is exactly the framing the author saw, and
            // the overlays keep lining up with it.
            resizeMode: "contain",
            repeat: false,
            muted: Boolean(currentStory && (clientMuted[currentStory] || (() => {
              try {
                const user = userStories.find((u) => u.stories.some((s) => s.storyId === currentStory || s.id === currentStory));
                if (!user) return false;
                const story = user.stories.find((s) => String(s.storyId) === String(currentStory) || String(s.id) === String(currentStory));
                return story?.is_muted;
              } catch (e) {
                return false;
              }
            })())),
            style: {
              width: SCREEN_WIDTH,
              height: SCREEN_HEIGHT,
              backgroundColor: '#000000',
            },
          }}
          textStyle={{
            color: "#fff",
            textShadowColor: "rgba(0, 0, 0, 0.8)",
            textShadowOffset: { width: 0, height: 0 },
            textShadowRadius: 1.5,
            fontWeight: "600",
          }}
          renderCustomContent={(story) => {
            // Video stories used to skip this entirely; they now come through
            // as well so their overlays (text, stickers, mentions, links) can
            // be drawn on top of the playing video.
            if (story.renderContent) {
              return story.renderContent();
            }
            return null;
          }}
          imageOverlayView={
            // Subtle scrim behind the footer (emoji reactions/comment bar) so
            // it stays legible over bright story content - pointerEvents
            // "none" so taps still reach the image/video below for story
            // navigation.
            <View style={StyleSheet.absoluteFillObject} pointerEvents="none">
              <LinearGradient
                colors={["rgba(0,0,0,0.5)", "rgba(0,0,0,0)"]}
                style={{ position: "absolute", top: 0, left: 0, right: 0, height: 150 }}
              />
              <LinearGradient
                colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.45)"]}
                style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: 140 }}
              />
            </View>
          }
          progressColor="rgba(255,255,255,0.35)"
          progressActiveColor="#22C55E"
          closeIconColor="#c4c4c4"
          modalAnimationDuration={300}
          storyAnimationDuration={300}
          storyAvatarSize={30}
          renderStoryHeader={({ avatarSource, name, date, onClose, onMore, userId }) => (
            <StoryPlayerHeader
              avatarSource={avatarSource}
              name={name}
              date={date}
              profileTheme={userStories.find((u) => u.id === userId || u.uid === userId)?.profileTheme}
              onMore={onMore}
              onClose={onClose}
              onAvatarPress={() => {
                if (!userId) return;
                const user = userStories.find((u) => u.id === userId || u.uid === userId);
                if (user) updateCurrentStoryUser({ id: user.uid, username: user.id });
                const username = userId;
                dismissStoryModal();
                setTimeout(() => navigation.navigate("ProfileScreen", { username }), 300);
              }}
              muteButton={(() => {
                try {
                  const u = userStories.find((u) => u.stories.some((s) => String(s.storyId) === String(currentStory) || String(s.id) === String(currentStory)));
                  if (!u) return null;
                  const st = u.stories.find((s) => String(s.storyId) === String(currentStory) || String(s.id) === String(currentStory));
                  if (st && (st.mediaType === 'video' || st.media_type === 'video')) {
                    const isServerMuted = Boolean(st?.is_muted);
                    const isAudioMuted = Boolean(currentStory && (clientMuted[currentStory] || isServerMuted));
                    return (
                      <StoryRoundButton
                        icon={isAudioMuted ? "volume-mute" : "volume-high"}
                        disabled={isServerMuted}
                        onPress={() => { if (!isServerMuted) toggleClientMute(currentStory); }}
                      />
                    );
                  }
                } catch (e) { return null; }
                return null;
              })()}
            />
          )}
          onStoryHeaderPress={(userId) => {
            console.log("Global Story Header Pressed for:", userId);
          }}
          onMore={handleStoryOptions}
          onShow={handleStoryShow}
          onHide={handleStoryHide}
          onStoryStart={handleStoryStart}
          onSwipeUp={handleStorySwipeUp}
          onStoryItemPress={(item, index) => {
            // item is the story object, find the actual story ID
            const user = userStories.find((u) =>
              u.stories.some((s) => s.id === item.id)
            );
            if (user) {
              const story = user.stories.find((s) => s.id === item.id);
              if (story) {
                setCurrentStory(story.storyId);
                setCurrentStoryUser({ id: user.uid, username: user.id });
              }
            }
          }}
          toast={<AppToast topOffset={60} />}
          footerComponent={
            // react-native-gesture-handler v2 requires a GestureHandlerRootView
            // ancestor for its PanGestureHandlers to receive touches at all -
            // the one in App.js only covers the app's normal view tree, not
            // this InstagramStories footer, which React Native's native
            // <Modal> renders into a separate native surface/window on iOS.
            // Without a GestureHandlerRootView inside that surface, the
            // ActionSheet's internal PanGestureHandler (mounted regardless of
            // gestureEnabled) grabs the responder and never releases it,
            // which is what actually caused "viewers sheet shows nothing,
            // then app is frozen after closing the story" on iOS.
            //
            // On Android, GestureHandlerRootView's native ViewGroup always
            // calls onInterceptTouchEvent regardless of the RN pointerEvents
            // prop - "none"/"box-none" are a JS-side override that its
            // native touch dispatch ignores, so leaving this absoluteFill
            // for the whole story-viewing session was swallowing every tap
            // on the story's own header/body buttons on Android, even with
            // pointerEvents="none". Android's native hit-testing IS bounds-
            // based though, so collapsing this view to 0x0 while no sheet is
            // open means there's no area left for it to ever intercept, and
            // we only expand it back to absoluteFill while a sheet actually
            // needs to render/receive touches.
            <GestureHandlerRootView
              style={
                reportModalVisible || isOptionsSheetOpen || isViewersSheetOpen
                  ? StyleSheet.absoluteFill
                  : { position: "absolute", width: 0, height: 0 }
              }
              pointerEvents={reportModalVisible || isOptionsSheetOpen || isViewersSheetOpen ? "box-none" : "none"}
            >
              <ReportModal
                visible={reportModalVisible}
                onClose={() => {
                  setReportModalVisible(false);
                  if (isStoryVisible) {
                    storyRef.current?.resume?.();
                  }
                }}
                onSubmit={handleReportSubmit}
              />
              <StoryOptionsModal
                actionSheetRef={actionSheetRef}
                storyRef={storyRef}
                setReportModalVisible={setReportModalVisible}
                setIsOptionsSheetOpen={setIsOptionsSheetOpen}
                currentStoryUserRef={currentStoryUserRef}
                currentStory={currentStory}
                currentStoryRef={currentStoryRef}
                userStories={userStories}
                dismissStoryModal={dismissStoryModal}
                fetchStories={fetchStories}
              />
              {/* StoryViewersSheet must live inside footerComponent (inside
                  the InstagramStories modal's view tree) so its ActionSheet
                  (isModal=false) renders as an overlay within the same native
                  UIModal. Placing it outside and using isModal=true caused iOS
                  to silently reject the second native modal presentation,
                  breaking the modal chain and freezing the screen on close. */}
              <StoryViewersSheet />
            </GestureHandlerRootView>
          }
        />
        <StoryMusicPlayer
          music={currentStoryMusic}
          paused={!isStoryVisible || isStoryPaused}
        />
        {ResendVerificationModal()}
      </View>
    </>
  );
};

const styles = StyleSheet.create({
  ambientGlow: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 0,
  },
  topHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 10,
    zIndex: 10,
  },
  headerLeftGroup: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
  },
  mascotWrapper: {
    position: "relative",
    width: 44,
    height: 44,
    marginRight: 10,
    justifyContent: "center",
    alignItems: "center",
  },
  mascotLogo: {
    width: 40,
    height: 40,
  },
  actionLinesWrapper: {
    position: "absolute",
    top: -7,
    left: 11,
    width: 22,
    height: 14,
  },
  actionLine: {
    position: "absolute",
    width: 2.5,
    height: 6,
    borderRadius: 1.5,
    backgroundColor: "#EAB308",
  },
  actionLine1: {
    top: 6,
    left: 1,
    transform: [{ rotate: "-40deg" }],
  },
  actionLine2: {
    top: 0,
    left: 8,
    transform: [{ rotate: "0deg" }],
  },
  actionLine3: {
    top: 5,
    left: 15,
    transform: [{ rotate: "35deg" }],
  },
  titleColumn: {
    justifyContent: "center",
  },
  brandTitle: {
    fontSize: 24,
    fontWeight: "800",
    letterSpacing: -0.3,
  },
  sparkleStar: {
    fontSize: 16,
    color: "#EAB308",
    marginLeft: 4,
    marginTop: -8,
  },
  brandSubtitle: {
    fontSize: 12.5,
    fontWeight: "500",
    marginTop: 1,
  },
  headerRightGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  headerIconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  composerCardWrapper: {
    paddingHorizontal: 15,
    paddingTop: 8,
    paddingBottom: 6,
  },
  composerCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 12,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  composerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  composerInputPill: {
    flex: 1,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  composerPlaceholder: {
    fontSize: 14,
    flex: 1,
  },
  composerQuickRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  composerQuickBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 4,
  },
  composerQuickIconWrap: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  composerQuickLabel: {
    fontSize: 13,
    fontWeight: "600",
  },
  composerQuickDivider: {
    width: 1,
    height: 20,
  },
  feedModeScroll: {
    paddingHorizontal: 15,
    paddingTop: 8,
    paddingBottom: 8,
    gap: 8,
  },
  storiesSectionWrap: {
    paddingVertical: 8,
  },
  storiesScrollView: {
    paddingVertical: 2,
  },
  storiesContentContainer: {
    paddingHorizontal: 15,
    gap: 10,
  },
  storyCard: {
    position: "relative",
    width: 100,
    height: 160,
    borderRadius: 18,
    overflow: "hidden",
    borderWidth: 1,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 2,
  },
  createStoryAvatar: {
    width: 100,
    height: 112,
  },
  createStoryBottomArea: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    height: 48,
    paddingTop: 20,
    paddingBottom: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  createStoryLabel: {
    fontSize: 12.5,
    fontWeight: "600",
    textAlign: "center",
    paddingHorizontal: 4,
  },
  createStoryAddBadge: {
    position: "absolute",
    bottom: 30,
    left: 32,
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
    overflow: "hidden",
  },
  createStoryAddGradient: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  storyTextPreviewWrap: {
    width: 100,
    height: 160,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 8,
  },
  storyImagePreview: {
    width: 100,
    height: 160,
  },
  storyAvatarWrap: {
    position: "absolute",
    top: 8,
    left: 8,
  },
  storyAvatarBorder: {
    borderRadius: 100,
    padding: 2,
    borderWidth: 2,
  },
  storyBottomOverlay: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    minHeight: 68,
    justifyContent: "flex-end",
  },
  replyBar: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: 12,
    marginBottom: 8,
    paddingLeft: 6,
    paddingRight: 6,
    height: 52,
    borderRadius: 26,
    backgroundColor: "rgba(0,0,0,0.45)",
    borderWidth: 1.5,
    borderColor: "rgba(74,222,128,0.55)",
  },
  emojiPill: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 12,
    borderRadius: 999,
    backgroundColor: "rgba(0,0,0,0.4)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.14)",
    gap: 8,
  },
  replyLeadIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    marginLeft: 2,
    backgroundColor: "rgba(34,197,94,0.2)",
    alignItems: "center",
    justifyContent: "center",
  },
  sendButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  viewCountIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  input: {
    flex: 1,
    height: 44,
    paddingHorizontal: 16,
    color: "#ffffff",
    fontSize: 15,
  },
  viewCountBar: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    alignItems: "center",
  },
  viewCountButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 8,
    paddingLeft: 8,
    paddingRight: 14,
    borderRadius: 999,
    backgroundColor: "rgba(0,0,0,0.45)",
    borderWidth: 1.5,
    borderColor: "rgba(74,222,128,0.55)",
  },
  viewCountText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "700",
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
    justifyContent: "center",
    alignItems: "center",
  },
  modalContent: {
    paddingVertical: 10,
  },
});

export default HomeScreen;
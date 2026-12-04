import React, {
  useState,
  useEffect,
  useCallback,
  useRef,
  useContext,
} from "react";
import FloatingScreenHeader from "../../../components/FloatingScreenHeader";
import {
  View,
  Text,
  StyleSheet,
  Image,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Animated,
  Modal,
  Pressable,
  Share,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { TIER_ICONS } from "../../../components/profile/TierIcon";
import { useFocusEffect, useNavigation, useIsFocused } from "@react-navigation/native";
import CustomLoading from "../../../components/CustomLoading";
import { AuthContext } from "../../../contexts/AuthContext";
import {
  followUser,
  getProfile,
  getUserPosts,
  getUserLikedPosts,
  unfollowUser,
  blockUser,
  reportUser,
  getConversations,
  isRequestCanceled,
} from "../../../services/api/Api";
import PostItem from "../../../components/PostItem";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FeedContext } from "../../../contexts/FeedContext";
import FastImage from "../../../components/FastImage";
import ReportModal from "../../../components/ReportModal";
import LiquidButtonGroup from "../../../components/LiquidButtonGroup";
import { AndroidGlassBackdrop } from "../../../components/GlassModules";
import { ACCENT, tint } from "../../../components/settings/SettingsUI";
import { Alert, ActionSheetIOS, Platform } from "react-native";
import { useTheme } from "../../../contexts/ThemeContext";
import { useTranslation } from "react-i18next";
import UserNameRow from "../../../components/profile/UserNameRow";
import StyledUsername from "../../../components/profile/StyledUsername";
import AvatarFrame, { AvatarFrameWrap } from "../../../components/profile/AvatarFrame";
import ProfileEffect from "../../../components/profile/ProfileEffect";
import ProfileFrame from "../../../components/profile/ProfileFrame";
import { ThemedBanner, ThemedSurface } from "../../../components/profile/ProfilePreviewCard";
import {
  PhotoGridRow,
  ProfilePhotoViewer,
  photoRows,
  useProfilePhotos,
} from "../../../components/profile/ProfilePhotoGallery";
import ImageViewing from "react-native-image-viewing";
import {
  ProfileVideoViewer,
  VideoGridRow,
  videoRows,
  useProfileVideos,
} from "../../../components/profile/ProfileVideoGallery";

const LIKED_SORT_OPTIONS = [
  { value: "newest", labelKey: "profile.sortNewest" },
  { value: "oldest", labelKey: "profile.sortOldest" },
  { value: "most_liked", labelKey: "profile.sortMostLiked" },
  { value: "least_liked", labelKey: "profile.sortLeastLiked" },
];

// FeedContext holds ONE list of profile posts for every ProfileScreen that
// is mounted (a profile opened from another profile shares it). This is the
// instance whose posts are in it right now - see fetchUserData.
let profilePostsOwner = null;

const postHasVideo = (item) =>
  Boolean(
    (Array.isArray(item?.video_urls) && item.video_urls.length > 0) ||
      (typeof item?.video_urls === "string" && item.video_urls.trim()) ||
      item?.video_url ||
      item?.video
  );

// 950 -> "950", 1_100 -> "1.1K", 5_890_797 -> "5.8M": a stat always fits its tile.
const compactCount = (value) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return value ?? 0;
  const abs = Math.abs(n);
  for (const [size, unit] of [[1e9, "B"], [1e6, "M"], [1e3, "K"]]) {
    if (abs >= size) {
      const v = n / size;
      return `${v >= 100 ? Math.floor(v) : Math.floor(v * 10) / 10}${unit}`;
    }
  }
  return String(n);
};

const ProfileScreen = ({ route, navigation, isTab = false, scrollTriggerRef }) => {
  const instanceToken = useRef({}).current;
  const flatListRef = useRef(null);
  const scrollPositionRef = useRef(0);
  const lastTriggerTimeRef = useRef(0);
  const { theme, isDarkMode, autoplayVideos } = useTheme();
  const isFocused = useIsFocused();
  // Facebook-style autoplay: only one post's video should ever be playing
  // at once. Only update activePostId when a post that actually contains a
  // video enters/leaves viewability — avoids re-rendering ProfileScreen on
  // every text/image post scrolled past.
  const [activePostId, setActivePostId] = useState(null);
  const handleViewableItemsChanged = useRef(({ viewableItems }) => {
    const activeItem = viewableItems?.find(
      (v) => v?.item && v.item.id != null && postHasVideo(v.item)
    )?.item;
    const nextId = activeItem ? activeItem.id : null;
    setActivePostId((prev) => (prev === nextId ? prev : nextId));
  }).current;
  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 50 }).current;
  const [loading, setLoading] = useState(true);
  const [messagePressLoading, setMessagePressLoading] = useState(false);
  const [userData, setUserData] = useState(null);
  // Discord-style profile theme (null = default look) - see ProfileCustomizerScreen.
  const profileTheme = userData?.profile?.theme || null;
  const tabColor = profileTheme?.primary_color || theme.primary;
  // True when the API says this profile doesn't exist - which is also what
  // it answers for someone blocked in either direction.
  const [notFound, setNotFound] = useState(false);
  const {
    username,
    profileName,
    blockUser: blockUserInContext,
    getAvatarUrl,
    getCoverUrl,
    syncMediaVersions,
  } = React.useContext(AuthContext);
  const userId = route?.params?.username || username; // Default to current user if no ID passed
  const [refreshing, setRefreshing] = React.useState(false);
  const insets = useSafeAreaInsets();
  // The floating header is always 64 + the status bar tall.
  const headerHeight = 64 + insets.top;
  const { recentPostsProfile, setRecentPostsProfile } = useContext(FeedContext);
  const recentPostsRef = useRef(recentPostsProfile);
  recentPostsRef.current = recentPostsProfile;
  const isCurrentUser = userId === username;
  const [activeTab, setActiveTab] = useState("posts");
  // Photo gallery (as on the web profile): a view of the Posts tab, fetched
  // the first time it is opened.
  const photoGallery = useProfilePhotos(userId, activeTab === "photos");
  const [photoViewer, setPhotoViewer] = useState({ visible: false, index: 0 });
  const videoGallery = useProfileVideos(userId, activeTab === "videos");
  const [videoViewer, setVideoViewer] = useState({ visible: false, index: 0 });
  const [postsPage, setPostsPage] = useState(1);
  const [postsHasMore, setPostsHasMore] = useState(true);
  const [loadingMorePosts, setLoadingMorePosts] = useState(false);
  const [postsLoadMoreError, setPostsLoadMoreError] = useState(false);
  // "Likes" tab: the posts that add up to the profile's like total.
  const [likedPosts, setLikedPosts] = useState([]);
  const [likedSort, setLikedSort] = useState("newest");
  const [likedPage, setLikedPage] = useState(1);
  const [likedHasMore, setLikedHasMore] = useState(false);
  const [loadingLiked, setLoadingLiked] = useState(false);
  const [likedLoadMoreError, setLikedLoadMoreError] = useState(false);
  const [likedTotal, setLikedTotal] = useState(0);
  const [likedTotalLikes, setLikedTotalLikes] = useState(0);
  const loadingMorePostsRef = useRef(false);
  const loadingLikedRef = useRef(false);
  const postsPageRef = useRef(1);
  const likedPageRef = useRef(1);
  const postsHasMoreRef = useRef(true);
  const likedHasMoreRef = useRef(false);
  const profileAbortRef = useRef(null);
  const postsAbortRef = useRef(null);
  const likedAbortRef = useRef(null);
  const [followed, setFollowed] = useState(false);
  const [reportModalVisible, setReportModalVisible] = useState(false);
  const [showMilestonesModal, setShowMilestonesModal] = useState(false);
  const [avatarViewerVisible, setAvatarViewerVisible] = useState(false);
  const { t } = useTranslation();
  // One object per real change: a new one on every render made the list
  // re-render all of its rows each time anything on this screen changed.
  const listExtraData = React.useMemo(() => ({ activePostId, isFocused, autoplayVideos }), [activePostId, isFocused, autoplayVideos]);
  const scrollY = useRef(new Animated.Value(0)).current;

  // Scroll-driven header: title START visible at top, fade OUT quickly as user begins scrolling
  // Background is always transparent to let the page color show through
  const headerBgOpacity = scrollY.interpolate({
    inputRange: [0, 10, 60],
    outputRange: [0, 0, 0],
    extrapolate: "clamp",
  });
  // The header stays see-through for the glass buttons, but the strip behind
  // the status bar fills in once content scrolls under it - otherwise the
  // profile's text runs into the clock and battery icons (iOS).
  const statusBarBgOpacity = scrollY.interpolate({
    inputRange: [0, 20],
    outputRange: [0, 1],
    extrapolate: "clamp",
  });
  const headerTitleOpacity = scrollY.interpolate({
    inputRange: [0, 10, 50],
    outputRange: [1, 1, 0],
    extrapolate: "clamp",
  });

  useFocusEffect(
    React.useCallback(() => {
      // Fetch updated data for the profile when the screen comes into focus.
      // The pages of posts already loaded are kept (see fetchUserData).
      fetchUserData(userId, { keepLoadedPosts: true });
      return () => {
        if (profileAbortRef.current) profileAbortRef.current.abort();
      };
    }, [userId])
  );

  useEffect(() => {
    return () => {
      if (profileAbortRef.current) profileAbortRef.current.abort();
      if (postsAbortRef.current) postsAbortRef.current.abort();
      if (likedAbortRef.current) likedAbortRef.current.abort();
    };
  }, []);

  useEffect(() => {
    if (userData?.followers) {
      const isFollowed = userData.followers.some(
        (follower) => follower.username === username
      );
      setFollowed(!isFollowed);
    }
  }, [userData?.followers, username]);

  const handleFollowUserOnTab = async (user) => {
    try {
      if (user.isFollowed) {
        // Unfollow the user
        await unfollowUser(user.username); // Call the API to unfollow
        // not fetch here, cause we want to show the unfollowed state. the followers field should have isFollowed = false
        setUserData((prevData) => {
          const updatedData = {
            ...prevData,
            following: prevData.following.map((following) =>
              following.username === user.username
                ? { ...following, isFollowed: false }
                : following
            ),
            followers: prevData.followers.map((follower) =>
              follower.username === user.username
                ? { ...follower, isFollowed: false }
                : follower
            ),
          };

          // Update stats only if this is the current user's profile
          if (isCurrentUser) {
            updatedData.stats = {
              ...prevData.stats,
              following: prevData.stats.following - 1, // Decrement count
            };
          }

          return updatedData;
        });
      } else {
        // Follow the user
        await followUser(user.username); // Call the API to follow
        fetchUserData(userId); // Refresh user data
      }
    } catch (error) {
      console.error(
        "Error toggling follow state:",
        error.response?.data || error.message
      );
    }
  };

  const handleFollow = async (userId) => {
    try {
      if (!followed) {
        // Unfollow the user
        await unfollowUser(userId); // Call the API to unfollow
        setFollowed(false);

        // Remove the current user from the followers list and decrement followers count
        setUserData((prevData) => ({
          ...prevData,
          followers: prevData.followers.filter(
            (follower) => follower.username !== username
          ),
          stats: {
            ...prevData.stats,
            followers: prevData.stats.followers - 1, // Decrement followers count
          },
        }));
      } else {
        // Follow the user
        await followUser(userId); // Call the API to follow
        setFollowed(true);

        // Add the current user to the followers list and increment followers count
        setUserData((prevData) => ({
          ...prevData,
          followers: [
            ...prevData.followers,
            {
              username: username,
              profile_name: profileName, // Replace with the current user's profile name
              profile_picture: getAvatarUrl(username), // Replace with the current user's profile picture
            },
          ],
          stats: {
            ...prevData.stats,
            followers: prevData.stats.followers + 1, // Increment followers count
          },
        }));
      }
    } catch (error) {
      // console.error("Error toggling follow state:", error);
    }
  };

  // The Message button always used to push a brand-new conversation
  // (isNewConversation: true), even when a conversation with this user
  // already existed - ConversationScreen then skips loading any history for
  // isNewConversation screens, so it looked like the chat was empty/broken
  // until the user backed out and reopened the same conversation from the
  // Chat tab, where the existing history loaded normally. Look up any
  // existing private conversation with this user first and open that
  // instead of always starting a new one.
  const handleMessagePress = async () => {
    if (messagePressLoading) return;
    setMessagePressLoading(true);
    try {
      const response = await getConversations();
      const existingConversation = (response?.data || []).find(
        (conv) =>
          conv.type === "private" &&
          conv.participants?.some(
            (participant) => participant.id === userData?.id
          )
      );

      if (existingConversation) {
        navigation.push("ConversationScreen", {
          conversation: existingConversation,
          conversationId: existingConversation.id,
        });
        return;
      }
    } catch (error) {
      console.log(
        "[ProfileScreen] Error checking for existing conversation:",
        error?.response?.data || error?.message
      );
      // Fall through to starting a new conversation below.
    } finally {
      setMessagePressLoading(false);
    }

    navigation.push("ConversationScreen", {
      isNewConversation: true,
      selectedUser: {
        id: userData?.id,
        profile_name: userData?.profile?.profile_name,
        avatar_url: userData?.profile?.profile_picture,
        username: userData?.username,
      },
    });
  };

  useFocusEffect(
    useCallback(() => {
      if (route.params?.post) {
        console.log("Post updated:", route.params.post);

        const replaceUpdated = (prevPosts) =>
          (prevPosts || []).map((post) =>
            post.id === route.params.postId ? route.params.post : post
          );
        setRecentPostsProfile(replaceUpdated);
        setLikedPosts(replaceUpdated);

        // Clear the parameters to avoid re-triggering
        navigation.setParams({ post: null, postId: null });
      }
    }, [route.params?.post, route.params?.postId])
  );



  const confirmBlock = () => {
    Alert.alert(
      t('home.blockPerson'),
      t('profile.blockConfirm', { username: userData.profile.profile_name }),
      [
        { text: t('profile.cancel'), style: "cancel" },
        {
          text: t('profile.blockAction'),
          style: "destructive",
          onPress: async () => {
            try {
              await blockUser(userData.id);
              await blockUserInContext(userData.username);
              Alert.alert(t('profile.blockSuccessTitle'), t('profile.blockSuccessMessage'), [
                { text: t('common.ok'), onPress: () => navigation.goBack() }
              ]);
            } catch (e) {
              const errorMessage = e.response?.data?.message || e.message || t('profile.blockError');
              Alert.alert(t('profile.errorTitle'), errorMessage);
            }
          }
        }
      ]
    );
  };

  const showOptions = () => {
    // Was previously mislabeled t('home.reportStory') ("Report story"),
    // copy-pasted from the story viewer's report action - this menu reports
    // the profile's user (reportUser() below), not a story.
    const options = [t('profile.reportTitle'), t('home.blockPerson'), t('settings.cancel')];
    const destructiveButtonIndex = 1;
    const cancelButtonIndex = 2;

    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          options,
          cancelButtonIndex,
          destructiveButtonIndex,
          userInterfaceStyle: isDarkMode ? "dark" : "light",
        },
        (buttonIndex) => {
          if (buttonIndex === 0) setReportModalVisible(true);
          else if (buttonIndex === 1) confirmBlock();
        }
      );
    } else {
      Alert.alert(
        t('profile.optionsTitle'),
        null,
        [
          { text: t('profile.reportTitle'), onPress: () => setReportModalVisible(true) },
          { text: t('home.blockPerson'), onPress: confirmBlock, style: "destructive" },
          { text: t('settings.cancel'), style: "cancel" },
        ]
      );
    }
  };

  const handleReportSubmit = async (reason) => {
    try {
      await reportUser({ reported_user_id: userData.id, reason });
      Alert.alert(t('post.reportSuccessTitle'), t('post.reportSuccessBody'));
    } catch (e) {
      const errorMessage = e.response?.data?.message || e.message || t('post.reportError');
      Alert.alert(t('profile.errorTitle'), errorMessage);
    }
  };

  const handleShareProfile = useCallback(async () => {
    const targetUsername = userData?.username || userId;
    if (!targetUsername) return;
    const profileUrl = `https://chuyenbienhoa.com/${encodeURIComponent(targetUsername)}`;
    const displayName = userData?.profile?.profile_name || targetUsername;
    const message = t("profile.shareMessage", {
      name: displayName,
      username: targetUsername,
    });
    try {
      if (Platform.OS === "ios") {
        await Share.share({
          message,
          url: profileUrl,
          title: displayName,
        });
      } else {
        await Share.share({
          message: `${message}\n${profileUrl}`,
          title: displayName,
        });
      }
    } catch (error) {
      console.warn("[ProfileScreen] Error sharing profile:", error?.message || error);
    }
  }, [userData?.username, userData?.profile?.profile_name, userId, t]);

  const handleRefresh = useCallback(() => {
    setRefreshing(true);

    if (activeTab === "likes") {
      fetchLikedPosts(1, likedSort);
    }
    if (activeTab === "photos") {
      photoGallery.reload();
    }
    if (activeTab === "videos") {
      videoGallery.reload();
    }

    fetchUserData(userId).finally(() => {
      setTimeout(() => {
        setRefreshing(false);
      }, 1000);
    });
  }, [activeTab, likedSort, photoGallery, videoGallery, userId]);

  const scrollToTopOrReload = useCallback(() => {
    const now = Date.now();
    if (now - lastTriggerTimeRef.current < 300) return;
    lastTriggerTimeRef.current = now;

    if (scrollPositionRef.current <= 10) {
      handleRefresh();
    } else {
      flatListRef.current?.scrollToOffset({ offset: 0, animated: true });
      scrollPositionRef.current = 0;
    }
  }, [handleRefresh]);

  useEffect(() => {
    if (scrollTriggerRef) {
      scrollTriggerRef(scrollToTopOrReload);
    }
  }, [scrollTriggerRef, scrollToTopOrReload]);

  // Fetch user data from API
  // keepLoadedPosts (the refetch on focus): the first page is merged into the
  // posts already on screen instead of replacing them. Replacing cut a list
  // of several loaded pages back to its first 10 posts every time the screen
  // got focus again (back from a post, a profile, the editor...), so the
  // reader was thrown back up to posts they had already passed.
  const fetchUserData = async (userId, { keepLoadedPosts = false } = {}) => {
    if (profileAbortRef.current) {
      profileAbortRef.current.abort();
    }
    const controller = new AbortController();
    profileAbortRef.current = controller;

    try {
      const response = await getProfile(userId, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setUserData(response.data);
      if (isCurrentUser) {
        syncMediaVersions({
          avatarUrl: response.data?.profile?.profile_picture,
          coverUrl: response.data?.profile?.cover_photo_url,
        });
      }
      setNotFound(false);
      // Check if the current user is in the followers list
      const isFollowed = response.data.followers.some(
        (follower) => follower.username === username
      );
      setFollowed(!isFollowed);
    } catch (error) {
      if (isRequestCanceled(error) || controller.signal.aborted) return;
      if (error?.response?.status === 404) {
        setNotFound(true);
        setLoading(false);
        return;
      }
      console.error("Error fetching user data:", error);
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }

    // getProfile()'s recent_posts is capped to 5 as a preview - fetch the
    // real, fully-paginated list separately so older posts beyond those 5
    // actually show up on the profile's Posts tab.
    try {
      const postsResponse = await getUserPosts(userId, 1, 10, { signal: controller.signal });
      if (controller.signal.aborted) return;
      const visiblePosts = (postsResponse.data?.data || []).filter(
        (post) => isCurrentUser ? true : (!post.anonymous && !post.is_anonymous)
      );
      const more = Boolean(postsResponse.data?.has_more);
      // Only when the list in the context is still this screen's: another
      // profile opened on top of this one has put its own posts there.
      if (keepLoadedPosts && profilePostsOwner === instanceToken) {
        const freshIds = new Set(visiblePosts.map((post) => post.id));
        setRecentPostsProfile((prev) =>
          Array.isArray(prev) && prev.length > visiblePosts.length
            ? [...visiblePosts, ...prev.filter((post) => !freshIds.has(post.id))]
            : visiblePosts
        );
        // Page and "has more" still describe the pages that were kept;
        // with nothing beyond the first page they are that page's.
        if ((recentPostsRef.current?.length || 0) <= visiblePosts.length) {
          postsPageRef.current = 1;
          postsHasMoreRef.current = more;
          setPostsPage(1);
          setPostsHasMore(more);
        }
        return;
      }
      profilePostsOwner = instanceToken;
      setRecentPostsProfile(visiblePosts);
      postsPageRef.current = 1;
      postsHasMoreRef.current = more;
      setPostsPage(1);
      setPostsHasMore(more);
      setPostsLoadMoreError(false);
    } catch (error) {
      if (isRequestCanceled(error) || controller.signal.aborted) return;
      console.error("Error fetching user posts:", error);
    }
  };

  // The "Likes" tab is fetched on demand (first open / sort change) rather
  // than with the profile, since most visits never open it.
  const fetchLikedPosts = useCallback(async (page = 1, sort = likedSort) => {
    if (page > 1 && loadingLikedRef.current) return;
    if (likedAbortRef.current) {
      likedAbortRef.current.abort();
    }
    const controller = new AbortController();
    likedAbortRef.current = controller;

    loadingLikedRef.current = true;
    setLoadingLiked(true);
    setLikedLoadMoreError(false);
    try {
      const response = await getUserLikedPosts(userId, page, 10, sort, {
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      const items = response.data?.data || [];
      const more = Boolean(response.data?.has_more);
      setLikedPosts((prev) => {
        if (page === 1) return items;
        const existingIds = new Set((prev || []).map((p) => p.id));
        return [...(prev || []), ...items.filter((p) => !existingIds.has(p.id))];
      });
      likedPageRef.current = page;
      likedHasMoreRef.current = more;
      setLikedPage(page);
      setLikedHasMore(more);
      setLikedTotal(response.data?.total || 0);
      setLikedTotalLikes(response.data?.total_likes || 0);
    } catch (error) {
      if (isRequestCanceled(error) || controller.signal.aborted) return;
      if (page > 1) {
        setLikedLoadMoreError(true);
      }
      console.error("Error fetching liked posts:", error);
    } finally {
      if (!controller.signal.aborted) {
        loadingLikedRef.current = false;
        setLoadingLiked(false);
      }
    }
  }, [userId, likedSort]);

  useEffect(() => {
    if (activeTab !== "likes") return;
    fetchLikedPosts(1, likedSort);
  }, [activeTab, likedSort, userId, fetchLikedPosts]);

  const loadMoreLikedPosts = useCallback(() => {
    if (loadingLikedRef.current || !likedHasMoreRef.current) return;
    fetchLikedPosts(likedPageRef.current + 1, likedSort);
  }, [fetchLikedPosts, likedSort]);

  const loadMoreProfilePosts = useCallback(async () => {
    if (loadingMorePostsRef.current || !postsHasMoreRef.current) return;
    if (postsAbortRef.current) {
      postsAbortRef.current.abort();
    }
    const controller = new AbortController();
    postsAbortRef.current = controller;

    loadingMorePostsRef.current = true;
    setLoadingMorePosts(true);
    setPostsLoadMoreError(false);
    try {
      const nextPage = postsPageRef.current + 1;
      const postsResponse = await getUserPosts(userId, nextPage, 10, {
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      const visiblePosts = (postsResponse.data?.data || []).filter(
        (post) => isCurrentUser ? true : (!post.anonymous && !post.is_anonymous)
      );
      const more = Boolean(postsResponse.data?.has_more);
      setRecentPostsProfile((prev) => {
        const existingIds = new Set((prev || []).map((p) => p.id));
        return [...(prev || []), ...visiblePosts.filter((p) => !existingIds.has(p.id))];
      });
      postsPageRef.current = nextPage;
      postsHasMoreRef.current = more;
      setPostsPage(nextPage);
      setPostsHasMore(more);
    } catch (error) {
      if (isRequestCanceled(error) || controller.signal.aborted) return;
      setPostsLoadMoreError(true);
      console.error("Error loading more posts:", error);
    } finally {
      if (!controller.signal.aborted) {
        loadingMorePostsRef.current = false;
        setLoadingMorePosts(false);
      }
    }
  }, [userId, isCurrentUser, setRecentPostsProfile]);

  const handleEndReached = useCallback(() => {
    if (activeTab === "posts") {
      if (!postsLoadMoreError) loadMoreProfilePosts();
    } else if (activeTab === "likes") {
      if (!likedLoadMoreError) loadMoreLikedPosts();
    } else if (activeTab === "photos") {
      if (!photoGallery.loadMoreError) photoGallery.loadMore();
    } else if (activeTab === "videos") {
      if (!videoGallery.loadMoreError) videoGallery.loadMore();
    }
  }, [
    activeTab,
    postsLoadMoreError,
    loadMoreProfilePosts,
    likedLoadMoreError,
    loadMoreLikedPosts,
    photoGallery,
    videoGallery,
  ]);

    // Pre-stamp is_owner on current user's posts once via useMemo so renderListItem
  // never creates a fresh `{ ...item, is_owner: true }` object on every render
  // (which previously defeated React.memo on PostItem during scrolling).
  const normalizedRecentPosts = React.useMemo(() => {
    if (!recentPostsProfile) return [];
    if (!isCurrentUser) return recentPostsProfile;
    return recentPostsProfile.map((p) => (p.is_owner === true ? p : { ...p, is_owner: true }));
  }, [recentPostsProfile, isCurrentUser]);

  const normalizedLikedPosts = React.useMemo(() => {
    if (!likedPosts) return [];
    if (!isCurrentUser) return likedPosts;
    return likedPosts.map((p) => (p.is_owner === true ? p : { ...p, is_owner: true }));
  }, [likedPosts, isCurrentUser]);

  if (loading) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: theme.background, paddingTop: insets.top }]}>
        <CustomLoading />
      </View>
    );
  }

  if (notFound || !userData) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: theme.background, paddingTop: insets.top }]}>
        {!isTab && (
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={{ position: "absolute", top: insets.top + 8, left: 12, padding: 8 }}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons name="chevron-back" size={26} color={theme.text} />
          </TouchableOpacity>
        )}
        <Ionicons name="person-circle-outline" size={72} color={theme.subText} />
        <Text style={{ color: theme.text, fontSize: 18, fontWeight: "600", marginTop: 12 }}>
          {t("profile.notFoundTitle")}
        </Text>
        <Text style={{ color: theme.subText, marginTop: 6, textAlign: "center", paddingHorizontal: 32 }}>
          {t("profile.notFoundMessage")}
        </Text>
      </View>
    );
  }

  // A post can be on screen in both the Posts tab and the Likes tab, so
  // vote/save changes are patched into both lists.
  const handleVoteUpdate = (postId, newVotes) => {
    const applyVotes = (prevPosts) =>
      (prevPosts || []).map((post) =>
        post.id === postId
          ? {
              ...post,
              votes: newVotes,
              likes_count: (newVotes || []).filter((v) => v.vote_value === 1).length,
            }
          : post
      );
    setRecentPostsProfile(applyVotes);
    setLikedPosts(applyVotes);
  };

  const handleSaveUpdate = (postId, savedStatus) => {
    const applySaved = (prevPosts) =>
      (prevPosts || []).map((post) =>
        post.id === postId ? { ...post, saved: savedStatus } : post
      );
    setRecentPostsProfile(applySaved);
    setLikedPosts(applySaved);
  };

  // Render user connection item
  const renderUserItem = (user) => (
    <TouchableOpacity
      key={user.id}
      style={[styles.userItem, { borderBottomColor: theme.border }]}
      onPress={() => {
        navigation.push("ProfileScreen", {
          username: user.username,
        });
      }}
    >
      <AvatarFrameWrap theme={user.profile_theme} size={50}>
        <FastImage source={{ uri: user.profile_picture }} style={styles.userAvatar} />
      </AvatarFrameWrap>
      <View style={styles.userInfo}>
        <UserNameRow
          name={user.profile_name}
          theme={user.profile_theme}
          verified={!!user.verified}
          verifiedColor={theme.primary}
          style={[styles.userName, { color: theme.text }]}
        />
        <StyledUsername
          theme={user.profile_theme}
          username={user.username}
          style={[styles.userUsername, { color: theme.subText }]}
          numberOfLines={1}
        />
      </View>
      {/* if is current user then hide the follow btn */}
      {user.username !== username && (
        <TouchableOpacity
          style={[
            styles.followButton,
            user.isFollowed
              ? { backgroundColor: isDarkMode ? "#374151" : "#E5E7EB" }
              : { backgroundColor: theme.primary },
          ]}
          onPress={() => handleFollowUserOnTab(user)}
        >
          <Text
            style={[
              styles.followButtonText,
              user.isFollowed ? { color: theme.text } : { color: "#FFF" },
            ]}
          >
            {user.isFollowed ? t('follow.following') : t('follow.followAction')}
          </Text>
        </TouchableOpacity>
      )}
    </TouchableOpacity>
  );

  // Render content based on active tab
  // The Posts/Following/Followers tabs used to render as one giant .map()
  // inside a single always-mounted ScrollView - every post (images, videos,
  // vote/comment UI) stayed mounted at once with nothing ever unmounted or
  // virtualized, which is the "profile screen is too laggy" root cause for
  // any profile with more than a handful of posts. Below drives a real
  // FlatList instead: whichever tab is active supplies `data`/`renderItem`/
  // `ListEmptyComponent`, and everything above the list (cover, avatar, bio,
  // tab switcher) moves into `ListHeaderComponent` so it scrolls together
  // with virtualized rows instead of the old flat list of JSX children.
  const listData =
    activeTab === "posts"
      ? normalizedRecentPosts
      : activeTab === "photos"
      ? photoRows(
          photoGallery.photos,
          // Placeholders from the moment the tab opens until the first answer.
          photoGallery.loading || (!photoGallery.loaded && !photoGallery.error)
        )
      : activeTab === "videos"
      ? videoRows(
          videoGallery.videos,
          videoGallery.loading || (!videoGallery.loaded && !videoGallery.error)
        )
      : activeTab === "likes"
      ? normalizedLikedPosts
      : activeTab === "following"
      ? userData?.following || []
      : userData?.followers || [];

  const isPostTab = activeTab === "posts" || activeTab === "likes";

  const listKeyExtractor = (item) =>
    isPostTab
      ? `post-${item.id}`
      : activeTab === "photos" || activeTab === "videos"
      ? String(item.id)
      : `user-${item.id}`;

  const renderListItem = ({ item }) => {
    if (activeTab === "photos") {
      return (
        <PhotoGridRow row={item} onPress={(index) => setPhotoViewer({ visible: true, index })} />
      );
    }
    if (activeTab === "videos") {
      return (
        <VideoGridRow row={item} onPress={(index) => setVideoViewer({ visible: true, index })} />
      );
    }
    if (isPostTab) {
      return (
        <PostItem
          item={item}
          navigation={navigation}
          onVoteUpdate={handleVoteUpdate}
          onSaveUpdate={handleSaveUpdate}
          screenName={"ProfileScreen"}
          isActive={autoplayVideos && isFocused && item.id === activePostId}
        />
      );
    }
    return renderUserItem(item);
  };

  const emptyStateTextKey =
    activeTab === "posts"
      ? "profile.emptyPosts"
      : activeTab === "likes"
      ? "profile.emptyLikes"
      : activeTab === "following"
      ? "profile.emptyFollowing"
      : "profile.emptyFollowers";

  const renderListEmpty = () => (
    activeTab === "photos" ? (
      photoGallery.error ? (
        <View style={{ alignItems: "center", paddingHorizontal: 16 }}>
          <Text style={{ textAlign: "center", color: theme.subText, marginTop: 24 }}>
            {t("profile.photosError")}
          </Text>
          <TouchableOpacity
            onPress={photoGallery.reload}
            activeOpacity={0.7}
            accessibilityRole="button"
            style={{ marginTop: 12, borderWidth: 1, borderColor: theme.primary, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8 }}
          >
            <Text style={{ color: theme.primary, fontWeight: "700" }}>{t("profile.photosRetry")}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={{ alignItems: "center", marginTop: 20, paddingHorizontal: 16 }}>
          <Ionicons name="images-outline" size={50} color={theme.subText} />
          <Text style={{ textAlign: "center", color: theme.subText, marginTop: 10 }}>
            {t("profile.emptyPhotos")}
          </Text>
        </View>
      )
    ) : activeTab === "videos" ? (
      videoGallery.error ? (
        <View style={{ alignItems: "center", paddingHorizontal: 16 }}>
          <Text style={{ textAlign: "center", color: theme.subText, marginTop: 24 }}>
            {t("profile.videosError")}
          </Text>
          <TouchableOpacity
            onPress={videoGallery.reload}
            activeOpacity={0.7}
            accessibilityRole="button"
            style={{ marginTop: 12, borderWidth: 1, borderColor: theme.primary, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8 }}
          >
            <Text style={{ color: theme.primary, fontWeight: "700" }}>{t("profile.videosRetry")}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={{ alignItems: "center", marginTop: 20, paddingHorizontal: 16 }}>
          <Ionicons name="videocam-outline" size={50} color={theme.subText} />
          <Text style={{ textAlign: "center", color: theme.subText, marginTop: 10 }}>
            {t("profile.emptyVideos")}
          </Text>
        </View>
      )
    ) :
    activeTab === "likes" && loadingLiked ? null :
    <View>
      <Image
        source={require("../../../assets/sad_frog.png")}
        style={{ height: 90, width: 90, alignSelf: "center", marginTop: 20 }}
      />
      <Text style={{ textAlign: "center", fontWeight: "300", color: theme.subText, marginTop: 8 }}>
        {t(emptyStateTextKey)}
      </Text>
    </View>
  );

  const renderListFooter = () => (
    <>
      {activeTab === "photos" && photoGallery.hasMore && (
        <TouchableOpacity
          onPress={photoGallery.loadMore}
          disabled={photoGallery.loadingMore}
          style={{ alignItems: "center", paddingVertical: 16 }}
        >
          {photoGallery.loadingMore ? (
            <ActivityIndicator color={theme.primary} />
          ) : (
            <Text style={{ color: theme.primary, fontWeight: "600" }}>
              {t('profile.loadMorePhotos')}
            </Text>
          )}
        </TouchableOpacity>
      )}
      {activeTab === "videos" && videoGallery.hasMore && (
        <TouchableOpacity
          onPress={videoGallery.loadMore}
          disabled={videoGallery.loadingMore}
          style={{ alignItems: "center", paddingVertical: 16 }}
        >
          {videoGallery.loadingMore ? (
            <ActivityIndicator color={theme.primary} />
          ) : (
            <Text style={{ color: theme.primary, fontWeight: "600" }}>
              {t('profile.loadMoreVideos')}
            </Text>
          )}
        </TouchableOpacity>
      )}
      {activeTab === "likes" && (likedHasMore || (loadingLiked && likedPosts.length === 0)) && (
        <TouchableOpacity
          onPress={loadMoreLikedPosts}
          disabled={loadingLiked}
          style={{ alignItems: "center", paddingVertical: 16 }}
        >
          {loadingLiked ? (
            <ActivityIndicator color={theme.primary} />
          ) : (
            <Text style={{ color: theme.primary, fontWeight: "600" }}>
              {t('profile.loadMorePosts')}
            </Text>
          )}
        </TouchableOpacity>
      )}
      {activeTab === "posts" && postsHasMore && (
        <TouchableOpacity
          onPress={loadMoreProfilePosts}
          disabled={loadingMorePosts}
          style={{ alignItems: "center", paddingVertical: 16 }}
        >
          {loadingMorePosts ? (
            <ActivityIndicator color={theme.primary} />
          ) : (
            <Text style={{ color: theme.primary, fontWeight: "600" }}>
              {t('profile.loadMorePosts')}
            </Text>
          )}
        </TouchableOpacity>
      )}

      {isCurrentUser && (
        <View style={[styles.section, { borderTopColor: theme.border }]}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>{t('profile.yourActivity')}</Text>
          <TouchableOpacity
            onPress={() => navigation.navigate("SavedPostsScreen")}
            style={[styles.option, { borderBottomColor: theme.border }]}
          >
            <Ionicons name="bookmark-outline" size={22} color={theme.text} />
            <Text style={[styles.optionText, { color: theme.text }]}>{t('profile.savedPosts')}</Text>
            <Ionicons
              name="chevron-forward"
              size={22}
              color={theme.subText}
              style={styles.optionArrow}
            />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => navigation.navigate("LikedPostsScreen")}
            style={[styles.option, { borderBottomColor: theme.border }]}
          >
            <Ionicons name="heart-outline" size={22} color={theme.text} />
            <Text style={[styles.optionText, { color: theme.text }]}>{t('profile.likedPosts')}</Text>
            <Ionicons
              name="chevron-forward"
              size={22}
              color={theme.subText}
              style={styles.optionArrow}
            />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => navigation.navigate("ActivityScreen")}
            style={[styles.option, { borderBottomColor: theme.border }]}
          >
            <Ionicons name="time-outline" size={22} color={theme.text} />
            <Text style={[styles.optionText, { color: theme.text }]}>{t('profile.activityHistory')}</Text>
            <Ionicons
              name="chevron-forward"
              size={22}
              color={theme.subText}
              style={styles.optionArrow}
            />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() =>
              navigation.navigate("ArchiveScreen", { username: username })
            }
            style={[styles.option, { borderBottomColor: theme.border }]}
          >
            <Ionicons name="archive-outline" size={22} color={theme.text} />
            <Text style={[styles.optionText, { color: theme.text }]}>{t('profile.archive')}</Text>
            <Ionicons
              name="chevron-forward"
              size={22}
              color={theme.subText}
              style={styles.optionArrow}
            />
          </TouchableOpacity>
        </View>
      )}
    </>
  );

  const renderListHeader = () => (
    <>
          {/* Cover: the photo, or (without one) the profile theme's banner
              color / gradient. Profile effect + frame play over it. */}
          <View
            style={{
              height: 170,
              borderRadius: 22,
              margin: 16,
              overflow: "hidden",
              backgroundColor: isDarkMode ? "#374151" : "#d1d1d1",
            }}
          >
            <ThemedBanner
              theme={profileTheme}
              coverUrl={
                userData?.profile?.cover_photo_url
                  ? isCurrentUser
                    ? getCoverUrl(userId, userData.profile.cover_photo_url)
                    : userData.profile.cover_photo_url
                  : null
              }
              style={StyleSheet.absoluteFill}
              fallbackColor={isDarkMode ? "#374151" : "#d1d1d1"}
            />
            <ProfileEffect theme={profileTheme} />
            <ProfileFrame theme={profileTheme} radius={22} />
          </View>

          {/* Avatar row: avatar overlaps cover, name beside it */}
          <View style={{ paddingHorizontal: 16, marginTop: -40 }}>
            <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 12 }}>
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => setAvatarViewerVisible(true)}
                style={{ position: "relative", backgroundColor: theme.background, borderRadius: 999 }}
              >
                <FastImage
                  source={{
                    uri: isCurrentUser
                      ? getAvatarUrl(userId, userData?.profile?.profile_picture)
                      : userData?.profile?.profile_picture,
                  }}
                  style={[styles.avatar, { borderColor: theme.background }]}
                />
                <AvatarFrame theme={profileTheme} size={120} />
                {/* Online status */}
                {userData?.stats?.is_online ? (
                  <View style={{ backgroundColor: theme.background, borderRadius: 999, width: 20, height: 20, position: "absolute", bottom: 4, right: 4, justifyContent: "center", alignItems: "center" }}>
                    <View style={{ width: 14, height: 14, backgroundColor: "#16a34a", borderRadius: 999 }}></View>
                  </View>
                ) : null}
              </TouchableOpacity>
              <View style={{ paddingTop: 46, alignSelf: "flex-start", flex: 1 }}>
                {/* Up to two lines, badges inline after the last word; a
                    longer name ends in "…". Starts below the cover, so a
                    second line pushes the username down, not up. */}
                <UserNameRow
                  name={userData?.profile?.profile_name}
                  theme={profileTheme}
                  tier={userData?.member_tier}
                  role={
                    userData?.is_ai || userData?.profile?.is_ai
                      ? "ai"
                      : userData?.role || userData?.profile?.role || null
                  }
                  variant="full"
                  maxLines={2}
                  verified={!!userData?.profile?.verified}
                  verifiedSize={23}
                  verifiedColor={theme.primary}
                  style={[styles.name, { color: theme.text, marginTop: 0 }]}
                />
                <StyledUsername
                  theme={profileTheme}
                  username={userData?.username}
                  variant="full"
                  style={[styles.username, { color: theme.subText }]}
                  numberOfLines={1}
                />
              </View>
            </View>
          </View>

          <View style={{ marginTop: 12, paddingHorizontal: 16 }}>
            {isCurrentUser ? (
              <View style={{ flexDirection: "row", gap: 8 }}>
                <TouchableOpacity
                  onPress={() => navigation.navigate("EditProfileScreen")}
                  style={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: theme.primary, height: 46, borderRadius: 999 }}
                >
                  <Ionicons name="create-outline" size={18} color="#FFFFFF" />
                  <Text style={{ textAlign: "center", fontWeight: "700", color: "#FFFFFF" }}>
                    {t('follow.editProfile')}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => navigation.navigate("ProfileCustomizerScreen")}
                  accessibilityLabel={t("profileTheme.title", "Giao diện hồ sơ")}
                  style={{ width: 46, height: 46, borderRadius: 999, backgroundColor: tint(ACCENT.profileTheme, isDarkMode), alignItems: "center", justifyContent: "center" }}
                >
                  <Ionicons name="color-palette" size={20} color={ACCENT.profileTheme} />
                </TouchableOpacity>
              </View>
            ) : (
              <View style={{ flexDirection: "row", gap: 8 }}>
                {followed ? (
                  <TouchableOpacity
                    onPress={() => handleFollow(userId)}
                    style={{ backgroundColor: theme.primary, height: 44, borderRadius: 999, justifyContent: "center", alignItems: "center", flexDirection: "row", flex: 1 }}
                  >
                    <Ionicons name="add-circle-outline" size={20} color={"white"} />
                    <Text style={{ textAlign: "center", fontWeight: "600", marginLeft: 4, color: "white" }}>
                      {t('follow.followAction')}
                    </Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    onPress={() => handleFollow(userId)}
                    style={{ backgroundColor: "transparent", height: 44, borderWidth: 1.5, borderColor: theme.primary, borderRadius: 999, justifyContent: "center", alignItems: "center", flex: 1 }}
                  >
                    <Text style={{ textAlign: "center", fontWeight: "600", color: theme.primary }}>
                      {t('follow.following')}
                    </Text>
                  </TouchableOpacity>
                )}

                <TouchableOpacity
                  onPress={handleMessagePress}
                  disabled={messagePressLoading}
                  style={{ backgroundColor: isDarkMode ? "#374151" : "#f3f4f6", height: 44, borderRadius: 999, justifyContent: "center", alignItems: "center", flexDirection: "row", flex: 1 }}
                >
                  {messagePressLoading ? (
                    <ActivityIndicator size="small" color={theme.text} />
                  ) : (
                    <>
                      <Ionicons
                        name="chatbubble-ellipses-outline"
                        size={20}
                        color={theme.text}
                      />
                      <Text style={{ textAlign: "center", fontWeight: "600", marginLeft: 4, color: theme.text }}>
                        {t('follow.message')}
                      </Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            )}
          </View>

          <View style={{ marginHorizontal: 16, marginTop: 14, backgroundColor: theme.surface, padding: 16, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, borderColor: isDarkMode ? "#282B34" : "#E2E8F0" }}>
            <ThemedSurface theme={profileTheme} radius={18} />
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Ionicons name="person-circle-outline" size={16} color={ACCENT.profile} style={{ marginRight: 6 }} />
              <Text style={{ fontWeight: "700", fontSize: 13, letterSpacing: 0.5, textTransform: "uppercase", color: isDarkMode ? "#9CA3AF" : "#6B7280" }}>{t('profile.title')}</Text>
            </View>
            {userData?.profile?.bio && (
              <Text style={{ color: theme.text, fontSize: 14, lineHeight: 20, marginTop: 10 }}>
                {userData?.profile?.bio}
              </Text>
            )}
            <View style={{ gap: 10, marginTop: 14 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <View style={{ width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: tint("#8B5CF6", isDarkMode) }}>
                  <Ionicons name="school-outline" size={16} color="#8B5CF6" />
                </View>
                <Text style={{ fontSize: 14, fontWeight: "500", color: theme.text, flex: 1 }}>
                  {userData?.profile?.class_name ? t('profile.classPrefix', { className: userData.profile.class_name }) : t('profile.classFallback')}
                </Text>
              </View>
              {userData?.profile?.location && (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <View style={{ width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: tint("#EF4444", isDarkMode) }}>
                    <Ionicons name="location-outline" size={16} color="#EF4444" />
                  </View>
                  <Text style={{ fontSize: 14, fontWeight: "500", color: theme.text, flex: 1 }}>{userData?.profile?.location}</Text>
                </View>
              )}
              {userData?.profile?.birthday && (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <View style={{ width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: tint("#EC4899", isDarkMode) }}>
                    <Ionicons name="gift-outline" size={16} color="#EC4899" />
                  </View>
                  <Text style={{ fontSize: 14, fontWeight: "500", color: theme.text, flex: 1 }}>
                    {t('profile.birthdayPrefix')} {userData?.profile?.birthday}
                  </Text>
                </View>
              )}
              {userData?.profile?.joined_at && (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <View style={{ width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: tint("#14B8A6", isDarkMode) }}>
                    <Ionicons name="calendar-outline" size={16} color="#14B8A6" />
                  </View>
                  <Text style={{ fontSize: 14, fontWeight: "500", color: theme.text, flex: 1 }}>
                    {t('profile.joinedPrefix')} {userData?.profile?.joined_at}
                  </Text>
                </View>
              )}
            </View>
            <TouchableOpacity
              style={{ alignSelf: "flex-end", flexDirection: "row", alignItems: "center", marginTop: 14, paddingVertical: 6, paddingLeft: 12, paddingRight: 8, borderRadius: 999, backgroundColor: tint(ACCENT.profile, isDarkMode) }}
              onPress={() =>
                navigation.navigate("ProfileDetailScreen", {
                  username: userData?.username,
                })
              }
            >
              <Text style={{ color: ACCENT.profile, fontWeight: "700", fontSize: 13 }}>{t('profile.viewDetail')}</Text>
              <Ionicons name="chevron-forward" size={14} color={ACCENT.profile} />
            </TouchableOpacity>
          </View>

          <View style={{ height: 18 }} />

          {/* User stats and tabs */}
          <View style={{ marginHorizontal: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 6, gap: 2, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, borderColor: isDarkMode ? "#282B34" : "#E2E8F0", backgroundColor: theme.surface }}>
            <TouchableOpacity
              style={[
                { flex: 1, gap: 2, justifyContent: "center", alignItems: "center", paddingHorizontal: 4, paddingVertical: 8, borderRadius: 14, borderWidth: 1.2, borderColor: "transparent" },
                (activeTab === "posts" || activeTab === "photos" || activeTab === "videos") && { backgroundColor: isDarkMode ? "#1e2e1c" : "#C7F0C2", borderColor: tabColor }
              ]}
              onPress={() => setActiveTab("posts")}
            >
              <Text style={{ fontWeight: "600", fontSize: 11, color: theme.text }}>{t('profile.postsTab')}</Text>
              <Text style={{ fontWeight: "800", fontSize: 18, color: theme.text }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                {compactCount(userData?.stats?.posts)}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                { flex: 1, gap: 2, justifyContent: "center", alignItems: "center", paddingHorizontal: 4, paddingVertical: 8, borderRadius: 14, borderWidth: 1.2, borderColor: "transparent" },
                activeTab === "following" && { backgroundColor: isDarkMode ? "#1e2e1c" : "#C7F0C2", borderColor: tabColor }
              ]}
              onPress={() => setActiveTab("following")}
            >
              <Text style={{ fontWeight: "600", fontSize: 11, color: theme.text }}>{t('profile.followingTab')}</Text>
              <Text style={{ fontWeight: "800", fontSize: 18, color: theme.text }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                {compactCount(userData?.stats?.following)}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                { flex: 1, gap: 2, justifyContent: "center", alignItems: "center", paddingHorizontal: 4, paddingVertical: 8, borderRadius: 14, borderWidth: 1.2, borderColor: "transparent" },
                activeTab === "followers" && { backgroundColor: isDarkMode ? "#1e2e1c" : "#C7F0C2", borderColor: tabColor }
              ]}
              onPress={() => setActiveTab("followers")}
            >
              <Text style={{ fontWeight: "600", fontSize: 11, color: theme.text }}>{t('profile.followersTab')}</Text>
              <Text style={{ fontWeight: "800", fontSize: 18, color: theme.text }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                {compactCount(userData?.stats?.followers)}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                { flex: 1, gap: 2, justifyContent: "center", alignItems: "center", paddingHorizontal: 4, paddingVertical: 8, borderRadius: 14, borderWidth: 1.2, borderColor: "transparent" },
                activeTab === "likes" && { backgroundColor: isDarkMode ? "#1e2e1c" : "#C7F0C2", borderColor: tabColor }
              ]}
              onPress={() => setActiveTab("likes")}
            >
              <Text style={{ fontWeight: "600", fontSize: 11, color: theme.text }}>{t('profile.likesTab')}</Text>
              <Text style={{ fontWeight: "800", fontSize: 18, color: theme.text }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                {compactCount(userData?.stats?.total_likes_count)}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={{ flex: 1, gap: 2, justifyContent: "center", alignItems: "center", paddingHorizontal: 4, paddingVertical: 8, borderRadius: 14, borderWidth: 1.2, borderColor: "transparent" }}
              onPress={() => setShowMilestonesModal(true)}
            >
              <Text style={{ fontWeight: "600", fontSize: 11, color: theme.text }}>{t('profile.pointsTab')}</Text>
              <Text style={{ fontWeight: "800", fontSize: 18, color: theme.text }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                {compactCount(userData?.stats?.activity_points)}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Posts tab: the posts themselves, or every photo/video in them. */}
          {(activeTab === "posts" || activeTab === "photos" || activeTab === "videos") && (
            <View
              style={{
                marginTop: 16,
                marginBottom: activeTab === "photos" || activeTab === "videos" ? 12 : 0,
                alignSelf: "center",
                flexDirection: "row",
                backgroundColor: theme.iconBackground,
                borderRadius: 999,
                padding: 3,
              }}
            >
              {[
                { value: "posts", label: t("profile.postsTab") },
                {
                  value: "photos",
                  label:
                    photoGallery.loaded && photoGallery.total > 0
                      ? t("profile.photosTabCount", { total: photoGallery.total })
                      : t("profile.photosTab"),
                },
                {
                  value: "videos",
                  label:
                    videoGallery.loaded && videoGallery.total > 0
                      ? t("profile.videosTabCount", { total: videoGallery.total })
                      : t("profile.videosTab"),
                },
              ].map((segment) => {
                const selected = activeTab === segment.value;
                return (
                  <TouchableOpacity
                    key={segment.value}
                    onPress={() => setActiveTab(segment.value)}
                    activeOpacity={0.7}
                    accessibilityRole="tab"
                    accessibilityState={{ selected }}
                    style={{
                      paddingVertical: 6,
                      paddingHorizontal: 16,
                      borderRadius: 999,
                      backgroundColor: selected ? theme.background : "transparent",
                    }}
                  >
                    <Text
                      numberOfLines={1}
                      style={{ fontSize: 13, fontWeight: "600", color: selected ? theme.text : theme.subText }}
                    >
                      {segment.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}

          {activeTab === "likes" && (
            <View style={{ marginTop: 16, marginHorizontal: 16, gap: 10 }}>
              <Text style={{ color: theme.subText, fontSize: 13 }}>
                {t('profile.likesSummary', { posts: likedTotal, likes: likedTotalLikes })}
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 8 }}
              >
                {LIKED_SORT_OPTIONS.map((option) => {
                  const selected = likedSort === option.value;
                  return (
                    <TouchableOpacity
                      key={option.value}
                      onPress={() => setLikedSort(option.value)}
                      style={{
                        paddingHorizontal: 12,
                        paddingVertical: 6,
                        borderRadius: 999,
                        borderWidth: 1,
                        borderColor: selected ? theme.primary : theme.border,
                        backgroundColor: selected ? theme.primary : "transparent",
                      }}
                    >
                      <Text style={{ fontSize: 13, fontWeight: "600", color: selected ? "#fff" : theme.text }}>
                        {t(option.labelKey)}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          )}

          <View
            style={{
              borderTopColor: isDarkMode ? "#111827" : "#ECECEC",
              borderTopWidth: 10,
              marginTop: 20,
            }}
          />
    </>
  );

  return (
    <>
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        
        <FloatingScreenHeader
          hideBack={isTab}
          title={isCurrentUser ? t('profile.title') : userData?.profile?.profile_name}
          onBack={() => navigation.goBack()}
          scrollY={scrollY}
          right={
            <LiquidButtonGroup
              size={44}
              actions={
                isCurrentUser
                  ? [
                      {
                        key: "share",
                        onPress: handleShareProfile,
                        accessibilityLabel: t("profile.shareProfile"),
                        icon: <Ionicons name="share-outline" size={22} color={theme.text} />,
                      },
                      {
                        key: "settings",
                        onPress: () => navigation.navigate("Settings"),
                        accessibilityLabel: t("settings.title"),
                        icon: <Ionicons name="settings-outline" size={22} color={theme.text} />,
                      },
                    ]
                  : [
                      {
                        key: "share",
                        onPress: handleShareProfile,
                        accessibilityLabel: t("profile.shareProfile"),
                        icon: <Ionicons name="share-outline" size={22} color={theme.text} />,
                      },
                      {
                        key: "options",
                        onPress: showOptions,
                        accessibilityLabel: t("profile.optionsTitle"),
                        icon: <Ionicons name="ellipsis-vertical" size={22} color={theme.text} />,
                      },
                    ]
              }
            />
          }
        />

        <Modal
          visible={showMilestonesModal}
          transparent
          animationType="slide"
          onRequestClose={() => setShowMilestonesModal(false)}
        >
          <Pressable
            style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" }}
            onPress={() => setShowMilestonesModal(false)}
          >
            <Pressable
              style={{ backgroundColor: isDarkMode ? "#1c1c1e" : "#fff", borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: 36 }}
              onPress={() => {}}
            >
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                <Text style={{ fontWeight: "700", fontSize: 16, color: theme.text }}>Điểm thành tích</Text>
                <TouchableOpacity onPress={() => setShowMilestonesModal(false)}>
                  <Ionicons name="close" size={22} color={theme.subText} />
                </TouchableOpacity>
              </View>
              {(() => {
                const TIERS = [
                  { id: "trainee", name: "Tập sự", min_points: 50, color: "#6b7280" },
                  { id: "active", name: "Tích cực", min_points: 150, color: "#3b82f6" },
                  { id: "distinguished", name: "Tiêu biểu", min_points: 500, color: "#eab308" },
                  { id: "veteran", name: "Kỳ cựu", min_points: 1000, color: "#a855f7" },
                  { id: "premium", name: "Cao cấp", min_points: 1500, color: "#f43f5e" },
                  { id: "pro", name: "Pro", min_points: 2000, color: "#f97316" },
                  { id: "pro_plus", name: "Pro Plus", min_points: 2250, color: "#db2777" },
                ];
                // The API sends an array of {id, name, min_points, achieved_at}
                // (achieved_at already formatted as d/m/Y), not an id-keyed map.
                const raw = userData?.points_milestones;
                const list = Array.isArray(raw) ? raw : Object.values(raw || {});
                const milestones = Object.fromEntries(list.filter(Boolean).map((m) => [m.id, m]));
                const points = Number(userData?.stats?.activity_points) || 0;
                return TIERS.map((base) => {
                  const m = milestones[base.id];
                  const tier = { ...base, name: t(`memberTiers.${base.id}`, m?.name ?? base.name), min_points: m?.min_points ?? base.min_points };
                  const achieved = !!m?.achieved_at || points >= tier.min_points;
                  return (
                    <View key={tier.id} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: isDarkMode ? "#2a2a2a" : "#f0f0f0", opacity: achieved ? 1 : 0.4 }}>
                      <View style={{ width: 52, alignItems: "center" }}>
                        <Text style={{ fontWeight: "800", fontSize: 13, color: tier.color }}>{tier.min_points}</Text>
                        <Text style={{ fontSize: 10, color: tier.color }}>điểm</Text>
                      </View>
                      <View style={{ flex: 1, marginLeft: 10, marginRight: 8 }}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                          <MaterialCommunityIcons name={TIER_ICONS[tier.id] || "medal"} size={16} color={tier.color} />
                          <Text style={{ fontWeight: "700", fontSize: 14, color: theme.text, flexShrink: 1 }}>{tier.name}</Text>
                        </View>
                        {/* What the tier unlocks. */}
                        <Text style={{ fontSize: 12, color: theme.subText, marginTop: 2 }}>
                          {t(`memberTierPerks.${tier.id}`)}
                        </Text>
                      </View>
                      <Text style={{ fontSize: 12, color: theme.subText }}>
                        {m?.achieved_at || (achieved ? "Đã đạt" : "Chưa đạt")}
                      </Text>
                    </View>
                  );
                });
              })()}
            </Pressable>
          </Pressable>
        </Modal>

        <ProfilePhotoViewer
          photos={photoGallery.photos}
          index={photoViewer.index}
          visible={photoViewer.visible}
          onClose={() => setPhotoViewer((current) => ({ ...current, visible: false }))}
          onOpenPost={(photo) => {
            setPhotoViewer((current) => ({ ...current, visible: false }));
            navigation.push("PostScreen", { postId: photo.post_id });
          }}
        />

        <ProfileVideoViewer
          videos={videoGallery.videos}
          index={videoViewer.index}
          visible={videoViewer.visible}
          onClose={() => setVideoViewer((current) => ({ ...current, visible: false }))}
          onOpenPost={(video) => {
            setVideoViewer((current) => ({ ...current, visible: false }));
            navigation.push("PostScreen", { postId: video.post_id });
          }}
        />

        <ReportModal
          visible={reportModalVisible}
          onClose={() => setReportModalVisible(false)}
          onSubmit={handleReportSubmit}
        />
        <ImageViewing
          images={[
            {
              uri: isCurrentUser
                ? getAvatarUrl(userId, userData?.profile?.profile_picture)
                : userData?.profile?.profile_picture,
            },
          ]}
          imageIndex={0}
          visible={avatarViewerVisible}
          onRequestClose={() => setAvatarViewerVisible(false)}
          swipeToCloseEnabled={true}
          doubleTapToZoomEnabled={true}
        />
        <CustomLoading
          size={50}
          style={{
            position: "absolute",
            zIndex: -1,
            alignSelf: "center",
            top: headerHeight + 10,
          }}
        />
        <AndroidGlassBackdrop providerId="ProfileScreen" style={{ flex: 1 }}>
        <Animated.FlatList
          ref={flatListRef}
          data={listData}
          keyExtractor={listKeyExtractor}
          renderItem={renderListItem}
          onEndReached={handleEndReached}
          onEndReachedThreshold={0.4}
          initialNumToRender={6}
          maxToRenderPerBatch={6}
          windowSize={5}
          updateCellsBatchingPeriod={50}
          removeClippedSubviews={Platform.OS === "android"}
          getItemLayout={
            activeTab === "following" || activeTab === "followers"
              ? (_data, index) => ({
                  length: 75,
                  offset: 75 * index,
                  index,
                })
              : undefined
          }
          // Elements too, for the same reason: as functions the footer (the
          // "load more" button and the activity section) was unmounted and
          // mounted again on every render - and the list re-renders each
          // time another post becomes the visible one while scrolling. Near
          // the end of the list that made the content shorter for a moment,
          // and the scroll position jumped back up.
          ListEmptyComponent={renderListEmpty()}
          ListFooterComponent={renderListFooter()}
          // Pass the header as an element, not the function: FlatList renders
          // a function as `<ListHeaderComponent />`, and renderListHeader is
          // a new function every render - so every re-render (useIsFocused
          // flipping on push/pop, the focus refetch, onLayout...) unmounted
          // and remounted the whole header. That restarted the profile
          // effect, re-created the Skia frame/avatar-ring canvases (blank
          // until re-measured) and re-faded the cover image - the "effects
          // flicker when entering/leaving the profile" bug.
          ListHeaderComponent={renderListHeader()}
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={16}
          onScroll={Animated.event(
            [{ nativeEvent: { contentOffset: { y: scrollY } } }],
            {
              useNativeDriver: false,
              listener: (event) => {
                scrollPositionRef.current = Math.max(0, event.nativeEvent.contentOffset.y);
              },
            }
          )}
          contentContainerStyle={{
            paddingTop: headerHeight > 0 ? headerHeight : 56 + insets.top,
            paddingBottom: isTab ? insets.bottom + 84 : insets.bottom + 16,
          }}
          refreshControl={
            <RefreshControl
              tintColor="transparent"
              colors={["transparent"]}
              progressBackgroundColor="transparent"
              style={{ backgroundColor: "transparent" }}
              progressViewOffset={headerHeight > 0 ? headerHeight : 56 + insets.top}
              refreshing={refreshing}
              onRefresh={handleRefresh}
            />
          }
          onViewableItemsChanged={handleViewableItemsChanged}
          viewabilityConfig={viewabilityConfig}
          extraData={listExtraData}
        />
        </AndroidGlassBackdrop>
      </View>
    </>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    position: "relative",
  },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: "600",
    maxWidth: "85%",
  },
  profileHeader: {
    alignItems: "center",
    paddingVertical: 20,
  },
  avatar: {
    width: 120,
    height: 120,
    borderRadius: 60,
    borderWidth: 6,
  },
  name: {
    fontSize: 22,
    fontWeight: "bold",
    marginTop: 10,
  },
  username: {
    fontSize: 16,
    marginTop: 4,
  },
  bio: {
    fontSize: 14,
    marginTop: 10,
    textAlign: "center",
    paddingHorizontal: 20,
  },
  statsContainer: {
    flexDirection: "row",
    justifyContent: "space-around",
    paddingVertical: 20,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    marginHorizontal: 16,
    marginTop: 100,
  },
  statItem: {
    alignItems: "center",
  },
  statNumber: {
    fontSize: 18,
    fontWeight: "bold",
  },
  statLabel: {
    fontSize: 14,
    marginTop: 4,
  },
  editProfileButton: {
    marginHorizontal: 16,
    marginTop: 20,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: "center",
  },
  editProfileText: {
    fontWeight: "600",
  },
  section: {
    marginTop: 25,
    paddingHorizontal: 16,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "600",
    marginBottom: 15,
  },
  option: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  optionText: {
    fontSize: 16,
    marginLeft: 12,
    flex: 1,
  },
  optionArrow: {
    marginLeft: "auto",
  },
  logoutButton: {
    marginHorizontal: 16,
    marginVertical: 30,
    paddingVertical: 12,
    backgroundColor: "#ff3b30",
    borderRadius: 8,
    alignItems: "center",
  },
  logoutText: {
    fontWeight: "600",
    color: "#fff",
  },
  userItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
  },
  userAvatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
  },
  userInfo: {
    flex: 1,
    marginLeft: 12,
  },
  userName: {
    fontSize: 16,
    fontWeight: "600",
  },
  userUsername: {
    fontSize: 14,
  },
  followButton: {
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 16,
  },
  followButtonText: {
    fontWeight: "600",
    fontSize: 12,
  },
  emptyMessage: {
    textAlign: "center",
    marginTop: 40,
    marginBottom: 40,
    fontSize: 16,
  },
});

export default ProfileScreen;

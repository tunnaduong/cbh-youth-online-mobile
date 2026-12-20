import React, {
  useContext,
  useState,
  useRef,
  useLayoutEffect,
  useEffect,
} from "react";
import HomeStyleHeader, { HeaderIconButton } from "../../../components/HomeStyleHeader";
import * as ImagePicker from "expo-image-picker";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import {
  View,
  ScrollView,
  FlatList,
  TouchableOpacity,
  Alert,
  Text,
  Pressable,
  ActionSheetIOS,
  KeyboardAvoidingView,
  Animated,
  RefreshControl,
  ActivityIndicator,
  Platform,
  Keyboard,
  Dimensions,
} from "react-native";
import { useIsFocused } from "@react-navigation/native";
import Ionicons from "react-native-vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import {
  useSafeAreaInsets,
  SafeAreaView,
} from "react-native-safe-area-context";
import { AuthContext } from "../../../contexts/AuthContext";
import {
  commentPost,
  commentPostWithImages,
  getPostDetail,
  incrementPostView,
  voteComment,
  updateComment,
  deleteComment,
  getMentionSuggestions,
  reportUser,
  isRequestCanceled,
} from "../../../services/api/Api";
import ReportModal from "../../../components/ReportModal";
import Toast from "react-native-toast-message";
import { apiErrorMessage } from "../../../utils/apiMessage";
import RedditCommentComposer from "../../../components/CommentComposer";
import { downloadGifToCache } from "../../../services/gifSearch";
import FastImage from "../../../components/FastImage";
import MentionText from "../../../components/MentionText";
import RenderHTML, { HTMLContentModel, HTMLElementModel, TNodeChildrenRenderer } from "react-native-render-html";
import { linkifyMentionsInHtml } from "../../../utils/mentionRender";
import { useMentionInput } from "../../../components/MentionSuggestions";
import { getCommentAiCommands, useSlashCommandInput } from "../../../components/SlashCommandSuggestions";
import LiquidButton from "../../../components/LiquidButton";
import { AndroidGlassBackdrop } from "../../../components/GlassModules";
import CustomLoading from "../../../components/CustomLoading";
import { FeedActionsContext } from "../../../contexts/FeedContext";
import PostItem, { customHTMLElementModels, YouTubeIframeRenderer } from "../../../components/PostItem";
import PostCommentAd from "../../../components/ads/PostCommentAd";
import { invalidatePlacementAds, PLACEMENT_POST_COMMENTS } from "../../../components/ads/adStore";
import { tableRenderers } from "../../../components/MarkdownTable";
import UserNameRow from "../../../components/profile/UserNameRow";
import { AvatarFrameWrap } from "../../../components/profile/AvatarFrame";
import { useTheme } from "../../../contexts/ThemeContext";
import { useResponsiveLayout, CONTENT_MAX_WIDTH } from "../../../utils/responsive";
import { useTranslation } from "react-i18next";
import formatTime from "../../../utils/formatTime";
import { KeyboardStickyView } from "react-native-keyboard-controller";
import { trackAndroidKeyboardResize } from "../../../utils/keyboardResize";
import CommentVotesModal from "../../../components/CommentVotesModal";
import ImageView from "react-native-image-viewing";
import LinkPreviewCard from "../../../components/LinkPreviewCard";
import { findPreviewableUrlInHtml, findPreviewableUrl } from "../../../utils/linkPreview";
import { openExternalLink } from "../../../utils/externalLink";

const commentHTMLElementModels = {
  ...customHTMLElementModels,
  spoiler: HTMLElementModel.fromCustomModel({
    tagName: "spoiler",
    contentModel: HTMLContentModel.mixed,
  }),
};

// Normalize both API-rendered `<span class="spoiler">...</span>` and any
// raw `||...||` text (outside code/pre tags) into `<spoiler>` for RenderHTML.
const formatSpoilersInHtml = (html) => {
  if (!html || typeof html !== "string") return "";
  const withSpanConverted = html.replace(
    /<span\s+class=["']spoiler["'][^>]*>(.*?)<\/span>/gis,
    "<spoiler>$1</spoiler>",
  );
  return withSpanConverted.replace(
    /(<(?:pre|code)\b[^>]*>.*?<\/(?:pre|code)>)|\|\|([^|\n<]+?)\|\|/gis,
    (match, codeBlock, inner) => {
      if (codeBlock) return codeBlock;
      return `<spoiler>${inner}</spoiler>`;
    },
  );
};

const SpoilerText = ({ tnode, isDarkMode, theme }) => {
  const [revealed, setRevealed] = useState(false);
  return (
    <Text
      onPress={() => setRevealed((v) => !v)}
      style={{
        backgroundColor: revealed
          ? isDarkMode
            ? "rgba(255,255,255,0.12)"
            : "rgba(0,0,0,0.08)"
          : isDarkMode
          ? "#3A3A3C"
          : "#262626",
        color: revealed ? theme.text : "transparent",
        borderRadius: 4,
        overflow: "hidden",
      }}
    >
      {" "}
      <TNodeChildrenRenderer tnode={tnode} />
      {" "}
    </Text>
  );
};

const Comment = React.memo(React.forwardRef(
  ({ comment, level = 0, border = false, commentRefs,
     highlightedCommentId, isDarkMode, theme, t, username,
     navigation, focusCommentInput, handleCommentVote,
     setCommentVotesModal, setImageViewer, handleLongPressComment }, ref) => {
    // Called before the early return below so hook order stays stable
    // regardless of whether this render bails out.
    const { contentWidth } = useResponsiveLayout();

    if (!comment || !comment.id) return null;

    const votes = comment.votes ?? [];
    const author = comment.author ?? {};
    const authorTheme = comment.is_anonymous ? null : author.profile_theme;
    const content = comment.content ?? "";
    const contentHtml = comment.comment ?? "";
    const validMentions = Array.isArray(comment.mentions)
      ? new Set(comment.mentions.map((m) => m.username.toLowerCase()))
      : null;
    const replies = comment.replies ?? [];
    const isHighlighted = String(highlightedCommentId) === String(comment.id);

    const sharedProps = {
      commentRefs, highlightedCommentId, isDarkMode, theme, t, username,
      navigation, focusCommentInput, handleCommentVote,
      setCommentVotesModal, setImageViewer, handleLongPressComment,
    };

    return (
      <View
        ref={ref}
        style={{
          marginLeft: level * 20,
          backgroundColor: isHighlighted
            ? isDarkMode ? "rgba(99,179,237,0.18)" : "rgba(66,153,225,0.12)"
            : "transparent",
          borderRadius: isHighlighted ? 10 : 0,
        }}
      >
        <Pressable onLongPress={() => handleLongPressComment(comment.id)} delayLongPress={500}>
          <View
            style={[
              { paddingVertical: 10, flexDirection: "row", gap: 10 },
              border && { borderLeftWidth: 3, borderLeftColor: theme.border, paddingLeft: 10 },
            ]}
          >
            <Pressable
              onPress={() => author.username && !comment.is_anonymous && navigation.navigate("ProfileScreen", { username: author.username })}
              disabled={!author.username || !!comment.is_anonymous}
            >
              <AvatarFrameWrap theme={authorTheme} size={42}>
                <View style={{ backgroundColor: theme.background, width: 42, height: 42, borderRadius: 21, overflow: "hidden", borderWidth: 1, borderColor: theme.border, alignItems: "center", justifyContent: "center" }}>
                  {comment.is_anonymous ? (
                    <View style={{ width: "100%", height: "100%", backgroundColor: theme.iconBackground, alignItems: "center", justifyContent: "center" }}>
                      <Text style={{ color: theme.text, fontWeight: "bold", fontSize: 20 }}>?</Text>
                    </View>
                  ) : author.username ? (
                    <FastImage
                      source={{
                        uri:
                          author.avatar_url ||
                          author.avatar ||
                          `https://api.chuyenbienhoa.com/v1.0/users/${author.username}/avatar`,
                      }}
                      style={{ width: 40, height: 40, borderRadius: 30 }}
                    />
                  ) : null}
                </View>
              </AvatarFrameWrap>
            </Pressable>
            <View style={{ flexShrink: 1 }}>
              <Pressable
                onPress={() => author.username && !comment.is_anonymous && navigation.navigate("ProfileScreen", { username: author.username })}
                disabled={!author.username || !!comment.is_anonymous}
              >
                <UserNameRow
                  name={comment.is_anonymous ? t("post.anonymousUser") : author.profile_name || author.username || ""}
                  theme={authorTheme}
                  verified={!!author.verified && !comment.is_anonymous}
                  verifiedSize={15}
                  verifiedColor={theme.primary}
                  style={{ fontWeight: "bold", color: theme.primary }}
                >
                  {comment.moderation_status === "pending" && (
                    <Text style={{ color: theme.warning || "#b7791f", fontSize: 11, fontWeight: "600", flexShrink: 0 }}>
                      {" · "}{t("post.pendingModerationLabel")}
                    </Text>
                  )}
                </UserNameRow>
              </Pressable>
              {comment.target_author && (
                <Text style={{ fontSize: 12, color: theme.subText, marginBottom: 2 }}>
                  {"↩ "}
                  <Text
                    style={{ fontWeight: "600", color: theme.primary }}
                    onPress={() => navigation.navigate("ProfileScreen", { username: comment.target_author.username })}
                  >
                    {comment.target_author.profile_name || comment.target_author.username}
                  </Text>
                </Text>
              )}
              {comment.deleted_parent_username && (
                <View style={{ marginVertical: 8, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: theme.iconBackground, borderRadius: 8, borderWidth: 1, borderColor: theme.border }}>
                  <Text style={{ fontSize: 12, color: theme.subText }}>
                    {t("post.replyDeletedPrefix")}{" "}
                    <Text style={{ fontWeight: "600", color: theme.text }}>{author.profile_name || author.username || t("post.anonymous")}</Text>{" "}
                    {t("post.replyDeletedSuffix")}
                  </Text>
                </View>
              )}
              {!!contentHtml ? (
                <View style={{ flexShrink: 1 }}>
                  <RenderHTML
                    contentWidth={contentWidth - 90 - level * 20}
                    source={{
                      html: formatSpoilersInHtml(
                        linkifyMentionsInHtml(contentHtml, validMentions, { allowBroadcastMention: true, enableAiCommands: true }),
                      ),
                    }}
                    customHTMLElementModels={commentHTMLElementModels}
                    renderers={{
                      iframe: YouTubeIframeRenderer,
                      ...tableRenderers,
                      spoiler: ({ tnode }) => (
                        <SpoilerText tnode={tnode} isDarkMode={isDarkMode} theme={theme} />
                      ),
                    }}
                    renderersProps={{
                      a: {
                        onPress: (event, href) => {
                          if (!href) return;
                          // Mention hrefs are relative (/username) — resolve against our domain
                          // so resolveInAppRoute can navigate to ProfileScreen instead of a browser.
                          const resolved = href.startsWith("/") && !href.startsWith("//")
                            ? "https://chuyenbienhoa.com" + href
                            : href;
                          openExternalLink(navigation, resolved, theme);
                        },
                      },
                    }}
                    baseStyle={{ fontSize: 14, color: theme.text }}
                    classesStyles={{
                      "mention-tag": { color: "#22c55e", fontWeight: "600" },
                      "ai-command-tag": { color: isDarkMode ? "#93c5fd" : "#1d4ed8", fontWeight: "700" },
                    }}
                    tagsStyles={{
                      h1: { fontSize: 20, fontWeight: "bold", marginVertical: 8, color: theme.text },
                      h2: { fontSize: 17, fontWeight: "bold", marginTop: 10, marginBottom: 6, color: theme.text },
                      h3: { fontSize: 15, fontWeight: "bold", marginTop: 8, marginBottom: 4, color: theme.text },
                      h4: { fontSize: 14, fontWeight: "600", marginTop: 6, marginBottom: 4, color: theme.text },
                      h5: { fontSize: 13, fontWeight: "600", marginTop: 6, marginBottom: 4, color: theme.text },
                      h6: { fontSize: 12, fontWeight: "600", marginTop: 6, marginBottom: 4, color: theme.subText },
                      p: { marginBottom: 0, marginTop: 0, color: theme.text },
                      strong: { fontWeight: "bold", color: theme.text },
                      em: { fontStyle: "italic", color: theme.text },
                      del: { textDecorationLine: "line-through", color: theme.subText },
                      s: { textDecorationLine: "line-through", color: theme.subText },
                      br: { marginBottom: 0 },
                      a: { color: theme.primary, textDecorationLine: "underline" },
                      blockquote: {
                        backgroundColor: isDarkMode ? "#2C2C2C" : "#f7f7f8",
                        borderLeftWidth: 3,
                        borderLeftColor: theme.primary,
                        marginVertical: 6,
                        paddingHorizontal: 12,
                        paddingVertical: 6,
                        fontStyle: "italic",
                        borderRadius: 4,
                      },
                      hr: {
                        borderTopWidth: 1,
                        borderTopColor: theme.border,
                        marginVertical: 10,
                        backgroundColor: "transparent",
                        height: 1,
                      },
                      code: {
                        fontFamily: Platform.OS === "ios" ? "Courier" : "monospace",
                        backgroundColor: isDarkMode ? "#2C2C2C" : "#f0f0f0",
                        color: "#d63384",
                        borderRadius: 4,
                        paddingHorizontal: 4,
                      },
                      pre: {
                        backgroundColor: isDarkMode ? "#2C2C2C" : "#f7f7f8",
                        borderRadius: 6,
                        padding: 10,
                        marginVertical: 6,
                      },
                      ul: { marginVertical: 4 },
                      ol: { marginVertical: 4 },
                      li: { marginBottom: 2, color: theme.text },
                    }}
                  />
                </View>
              ) : (
                !!content && (
                  <MentionText
                    style={{ flexShrink: 1, color: theme.text }}
                    mentions={comment.mentions}
                    enableAiCommands
                    onMentionPress={(u) => navigation.navigate("ProfileScreen", { username: u })}
                  >
                    {String(content)}
                  </MentionText>
                )
              )}
              {comment.image_urls?.length > 0 && (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: content ? 6 : 0 }}>
                  {comment.image_urls.map((url, idx) => {
                    const isGif = /\.gif(\?|$)/i.test(url);
                    const isSingle = comment.image_urls.length === 1;
                    return (
                      <TouchableOpacity
                        key={idx}
                        activeOpacity={0.85}
                        onPress={() => setImageViewer({ visible: true, images: comment.image_urls.map((u) => ({ uri: u })), index: idx })}
                        style={{ position: "relative" }}
                      >
                        <FastImage
                          source={{ uri: isGif ? url : (comment.image_thumbnail_urls?.[idx] || url) }}
                          style={{
                            width: isSingle ? (isGif ? 220 : 200) : 96,
                            height: isSingle ? (isGif ? 165 : 200) : 96,
                            borderRadius: 10,
                          }}
                          resizeMode="cover"
                        />
                        {isGif ? (
                          <View
                            style={{
                              position: "absolute",
                              left: 6,
                              bottom: 6,
                              paddingHorizontal: 6,
                              paddingVertical: 2,
                              borderRadius: 6,
                              backgroundColor: "rgba(0,0,0,0.68)",
                            }}
                          >
                            <Text style={{ color: "#fff", fontSize: 10, fontWeight: "800", letterSpacing: 0.3 }}>
                              GIF
                            </Text>
                          </View>
                        ) : null}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}
              {!comment.image_urls?.length && (() => {
                const previewUrl = contentHtml
                  ? findPreviewableUrlInHtml(contentHtml)
                  : findPreviewableUrl(content);
                return previewUrl ? (
                  <LinkPreviewCard url={previewUrl} style={{ marginTop: 6 }} />
                ) : null;
              })()}
              <View className="flex-row items-center mt-1">
                <Text style={{ fontSize: 12, color: "gray" }}>
                  {comment.created_at ? formatTime(comment.created_at) : ""}
                  {comment.is_edited ? ` (${t("post.edited")})` : ""} ·
                </Text>
                <TouchableOpacity
                  onPress={() =>
                    focusCommentInput(
                      comment.id,
                      comment.is_anonymous ? t("post.anonymousUser") : author.profile_name || author.username || "",
                      {
                        id: comment.id,
                        name: comment.is_anonymous ? t("post.anonymousUser") : author.profile_name || author.username || "",
                        username: comment.is_anonymous ? null : author.username || null,
                        isAnonymous: !!comment.is_anonymous,
                        content: typeof comment.content === "string" ? comment.content : "",
                      },
                    )
                  }
                >
                  <Text style={{ color: theme.subText, fontWeight: "bold", fontSize: 12 }}>{" "}{t("post.reply")}</Text>
                </TouchableOpacity>
              </View>
            </View>
            <View className="flex-1 items-end shrink-0">
              <View>
                <TouchableOpacity onPress={() => handleCommentVote(comment.id, 1)}>
                  <Ionicons name="arrow-up-outline" size={18} color={votes.some((v) => v.username === username && v.vote_value === 1) ? "#22c55e" : theme.subText} />
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setCommentVotesModal({ visible: true, commentId: comment.id, commentPreview: typeof comment.content === "string" ? comment.content : "" })} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} style={{ alignItems: "center", paddingVertical: 4 }}>
                  <Text style={[{ fontSize: 14, fontWeight: "600" }, votes.some((v) => v.username === username && v.vote_value === 1) ? { color: "#22c55e" } : votes.some((v) => v.username === username && v.vote_value === -1) ? { color: "#ef4444" } : { color: theme.subText }, { textAlign: "center" }]}>
                    {votes.reduce((acc, v) => acc + (v.vote_value || 0), 0)}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => handleCommentVote(comment.id, -1)}>
                  <Ionicons name="arrow-down-outline" size={18} color={votes.some((v) => v.username === username && v.vote_value === -1) ? "#ef4444" : theme.subText} />
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Pressable>
        {replies.length > 0 && (
          <View style={{ marginTop: 10 }}>
            {replies.map((reply) => (
              <Comment
                key={reply.id}
                comment={reply}
                level={level + 1}
                border={true}
                ref={(r) => (commentRefs.current[reply.id] = r)}
                {...sharedProps}
              />
            ))}
          </View>
        )}
      </View>
    );
  },
));

const PostScreen = ({ route, navigation }) => {
  const { theme, isDarkMode, autoplayVideos } = useTheme();
  const { item, postId, screenName, highlightCommentId } = route.params; // Destructure item from route.params
  const { username, profileName, userInfo } = useContext(AuthContext);
  const [votes, setVotes] = useState(item?.votes ?? []); // Local vote state
  const [isSaved, setIsSaved] = useState(
    item?.saved ?? item?.is_saved ?? false,
  );
  const [post, setPost] = useState(item ?? null);
  const [comments, setComments] = useState([]); // Local comment state
  // Mirrors `comments` for callbacks below that need the latest comment tree
  // without taking it as a dependency - lets handleCommentVote/
  // focusCommentInput/handleLongPressComment stay referentially stable
  // (via useCallback) across renders where the comments themselves didn't
  // change, which React.memo(Comment) below relies on to avoid re-rendering
  // the entire (potentially deep) comment tree on every unrelated PostScreen
  // state change (scroll, keyboard, post-level votes, etc).
  const commentsRef = useRef(comments);
  useEffect(() => {
    commentsRef.current = comments;
  }, [comments]);
  const [commentText, setCommentText] = useState("");
  const latestCommentRef = React.useRef("");
  const [isAnonymousComment, setIsAnonymousComment] = useState(false);
  const [parentId, setParentId] = useState(null);
  const [replyingTo, setReplyingTo] = useState(null);
  const [replyTarget, setReplyTarget] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [editingCommentId, setEditingCommentId] = useState(null);
  // Comment being reported (its ReportModal is open while this is set).
  const [reportCommentId, setReportCommentId] = useState(null);
  const [editingCommentText, setEditingCommentText] = useState("");
  const [selectedCommentImages, setSelectedCommentImages] = useState([]);
  const commentInputRef = useRef(null);
  const scrollViewRef = useRef(null);
  const commentRefs = useRef({});
  const [highlightedCommentId, setHighlightedCommentId] = useState(null);
  const { setFeed, setRecentPostsProfile } = useContext(FeedActionsContext);
  const [commentVotesModal, setCommentVotesModal] = useState({ visible: false, commentId: null, commentPreview: "" });
  const [imageViewer, setImageViewer] = useState({ visible: false, images: [], index: 0 });
  const insets = useSafeAreaInsets();
  const headerHeight = 50 + insets.top;
  const { t } = useTranslation();
  const [refreshing, setRefreshing] = useState(false);
  const [loadingPost, setLoadingPost] = useState(false);

  const { mentionProps: commentMentionProps, suggestions: commentSuggestions, onSelectMention: onSelectCommentMention, loading: commentSuggestionsLoading } = useMentionInput({
    value: commentText,
    // Tapping a mention suggestion updates `commentText` through here, not
    // through CommentBar's onChangeText below - without also updating
    // latestCommentRef here, onSubmit's `latestCommentRef.current ||
    // commentText` would keep using the stale pre-mention-insert text (e.g.
    // "@tunna" instead of "@tunnaduong ") since the ref wins when truthy.
    onChange: (text) => {
      latestCommentRef.current = text;
      setCommentText(text);
    },
    fetchSuggestions: getMentionSuggestions,
  });

  const { mentionProps: editMentionProps, suggestions: editSuggestions, onSelectMention: onSelectEditMention, loading: editSuggestionsLoading } = useMentionInput({
    value: editingCommentText,
    onChange: setEditingCommentText,
    fetchSuggestions: getMentionSuggestions,
  });

  const activeSuggestions = editingCommentId ? editSuggestions : commentSuggestions;
  const activeSuggestionsLoading = editingCommentId ? editSuggestionsLoading : commentSuggestionsLoading;
  const onSelectActiveMention = editingCommentId ? onSelectEditMention : onSelectCommentMention;

  const commentAiCommands = React.useMemo(() => getCommentAiCommands(t), [t]);
  const {
    slashProps: commentSlashProps,
    suggestions: commentSlashSuggestions,
    onSelectCommand: onSelectCommentSlash,
  } = useSlashCommandInput({
    value: commentText,
    onChange: (text) => {
      latestCommentRef.current = text;
      setCommentText(text);
    },
    commands: commentAiCommands,
  });
  const {
    slashProps: editSlashProps,
    suggestions: editSlashSuggestions,
    onSelectCommand: onSelectEditSlash,
  } = useSlashCommandInput({
    value: editingCommentText,
    onChange: setEditingCommentText,
    commands: commentAiCommands,
  });

  const activeSlashSuggestions = editingCommentId ? editSlashSuggestions : commentSlashSuggestions;
  const onSelectActiveSlashCommand = editingCommentId ? onSelectEditSlash : onSelectCommentSlash;

  const [keyboardHeight, setKeyboardHeight] = useState(0);
  useEffect(() => {
    const showEvent = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const show = Keyboard.addListener(showEvent, (e) => setKeyboardHeight(e.endCoordinates.height));
    const hide = Keyboard.addListener(hideEvent, () => setKeyboardHeight(0));
    // Android says nothing when an open keyboard changes height.
    const offResize = trackAndroidKeyboardResize(setKeyboardHeight);
    return () => { show.remove(); hide.remove(); offResize(); };
  }, []);

  const scrollY = useRef(new Animated.Value(0)).current;
  const isFocused = useIsFocused();
  const [commentAdVisible, setCommentAdVisible] = useState(false);
  const [commentAdRefreshKey, setCommentAdRefreshKey] = useState(0);
  const commentAdYRef = useRef(null);
  const lastScrollYRef = useRef(0);

  useEffect(() => {
    if (commentAdVisible) return undefined;
    const listenerId = scrollY.addListener(({ value }) => {
      lastScrollYRef.current = value;
      const adY = commentAdYRef.current;
      if (adY !== null && value + Dimensions.get("window").height + 80 >= adY) {
        setCommentAdVisible(true);
      }
    });
    return () => {
      scrollY.removeListener(listenerId);
    };
  }, [scrollY, commentAdVisible]);

  const handleCommentAdLayout = React.useCallback((e) => {
    const y = e?.nativeEvent?.layout?.y;
    if (typeof y !== "number") return;
    commentAdYRef.current = y;
    if (lastScrollYRef.current + Dimensions.get("window").height + 80 >= y) {
      setCommentAdVisible(true);
    }
  }, []);

  const headerBgOpacity = scrollY.interpolate({
    inputRange: [0, 10, 60],
    outputRange: [0, 0, 0],
    extrapolate: "clamp",
  });
  const headerTitleOpacity = scrollY.interpolate({
    inputRange: [0, 10, 50],
    outputRange: [1, 1, 0],
    extrapolate: "clamp",
  });

  React.useLayoutEffect(() => {
    navigation.setOptions({ headerShown: false });
  }, [navigation]);

  React.useEffect(() => {
    fetchData();
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  useEffect(() => {
    if (post?.id) {
      incrementPostView(post.id);
    }
  }, [post?.id]);

  // The "…" menu is PostItem's own (see its optionsOpenerRef): one menu for
  // the feed, profile, archive and this page, so an option added or changed
  // there shows up everywhere.
  const postOptionsRef = useRef(null);
  const abortControllerRef = useRef(null);

  const fetchData = async () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      setLoadingPost(true);
      const response = await getPostDetail(postId, { signal: controller.signal }); // Fetch post data from API
      if (controller.signal.aborted) return;
      const { post: topic, comments } = response.data;

      if (!item && !post) {
        setPost(topic); // Set the post data in state
        setVotes(topic?.votes ?? []); // Set the votes in state
        setIsSaved(topic?.is_saved ?? false); // Set the saved status in state
      }
      setPost(topic); // Update post state
      setVotes(topic?.votes ?? []); // Update votes state
      setIsSaved(topic?.is_saved ?? false); // Update saved status
      setComments(comments ?? []);

      if (highlightCommentId) {
        setHighlightedCommentId(highlightCommentId);
      }
    } catch (error) {
      if (isRequestCanceled(error) || controller.signal.aborted) return;
      console.error("Error fetching data:", error);
    } finally {
      if (!controller.signal.aborted) {
        setLoadingPost(false);
      }
    }
  };

  // Notification navigation can reuse an existing PostScreen, or the comment
  // rows can mount after the post request resolves. Retry after the comments
  // render so the target ref exists before measuring its position.
  useEffect(() => {
    if (!highlightCommentId || comments.length === 0) return undefined;

    setHighlightedCommentId(highlightCommentId);
    let attempts = 0;
    let highlightTimeout;
    const interval = setInterval(() => {
      attempts += 1;
      if (scrollToComment(highlightCommentId) || attempts >= 12) {
        clearInterval(interval);
        highlightTimeout = setTimeout(() => setHighlightedCommentId(null), 2500);
      }
    }, 150);

    return () => {
      clearInterval(interval);
      if (highlightTimeout) clearTimeout(highlightTimeout);
    };
  }, [comments, highlightCommentId]);
  // Mirror for stable callbacks (see commentsRef above) that need to trigger
  // a refetch without taking fetchData itself as a dependency.
  const fetchDataRef = useRef(fetchData);
  useEffect(() => {
    fetchDataRef.current = fetchData;
  });

  const onRefresh = () => {
    setRefreshing(true);
    invalidatePlacementAds(PLACEMENT_POST_COMMENTS);
    setCommentAdRefreshKey((k) => k + 1);
    fetchData().finally(() => {
      setTimeout(() => {
        setRefreshing(false);
      }, 1000);
    });
  };

  const focusCommentInput = React.useCallback((id, name, targetInfo = null) => {
    const level = getCommentLevel(commentsRef.current, id);

    if (level >= 3) {
      // Trả lời cấp 4+ thì gán lại parentId là cấp 2
      const parentCommentId = findParentIdForReply(commentsRef.current, id);
      setParentId(parentCommentId ?? id); // fallback nếu không tìm được
    } else {
      setParentId(id);
    }

    setEditingCommentId(null);
    setEditingCommentText("");
    setReplyingTo(name);
    setReplyTarget(
      targetInfo || {
        id,
        name,
        username: null,
        isAnonymous: false,
        content: "",
      },
    );

    if (commentInputRef.current) {
      commentInputRef.current.focus();
    }

    setTimeout(() => {
      scrollToComment(id);
    }, 100);
  }, []);

  const getCommentLevel = (comments, id, currentLevel = 1) => {
    for (const comment of comments) {
      if (comment.id === id) return currentLevel;
      if (comment.replies?.length > 0) {
        const level = getCommentLevel(comment.replies, id, currentLevel + 1);
        if (level !== null) return level;
      }
    }
    return null;
  };

  const scrollToComment = (id) => {
    if (commentRefs.current[id]) {
      // FlatList's ref isn't a host node itself (unlike ScrollView) -
      // getScrollableNode() gets the underlying native scroll view that
      // measureLayout needs to measure against.
      const scrollNode = scrollViewRef.current?.getScrollableNode?.() ?? scrollViewRef.current;
      commentRefs.current[id].measureLayout(
        scrollNode,
        (x, y) => {
          scrollViewRef.current?.scrollToOffset({ offset: y, animated: true });
        },
        () => console.log("Error measuring layout"),
      );
      return true;
    }
    return false;
  };

  const handleVote = React.useCallback(async (newVotes) => {
    // Update UI instantly
    setVotes(newVotes);

    // Update the FeedContext
    setFeed((prevFeed) =>
      prevFeed.map((post) =>
        post.id === postId ? { ...post, votes: newVotes } : post,
      ),
    );

    if (screenName)
      setRecentPostsProfile((prevFeed) =>
        prevFeed.map((post) =>
          post.id === postId ? { ...post, votes: newVotes } : post,
        ),
      );

    setPost((prevPost) => ({
      ...prevPost,
      votes: newVotes,
    }));
  }, [postId, screenName, setFeed, setRecentPostsProfile]);

  const handleSavePost = React.useCallback(async (newSavedStatus) => {
    setIsSaved(newSavedStatus); // Update UI instantly

    // Update the FeedContext
    setFeed((prevFeed) =>
      prevFeed.map((post) =>
        post.id === postId ? { ...post, saved: newSavedStatus } : post,
      ),
    );

    if (screenName)
      setRecentPostsProfile((prevPosts) =>
        prevPosts.map((post) =>
          post.id === postId ? { ...post, saved: newSavedStatus } : post,
        ),
      );

    setPost((prevPost) => ({
      ...prevPost,
      saved: newSavedStatus,
    }));
  }, [postId, screenName, setFeed, setRecentPostsProfile]);

  const listHeaderComponent = React.useMemo(
    () =>
      post ? (
        <>
          <PostItem
            navigation={navigation}
            item={post}
            single={true}
            votes={votes}
            saved={isSaved}
            onVote={handleVote}
            onSave={handleSavePost}
            screenName={screenName}
            isActive={autoplayVideos}
            optionsOpenerRef={postOptionsRef}
          />
          {/* Sponsored content ad before comments - mounts WebView lazily on scroll */}
          <View onLayout={handleCommentAdLayout}>
            <PostCommentAd
              navigation={navigation}
              isVisible={commentAdVisible}
              isFocused={isFocused}
              refreshKey={commentAdRefreshKey}
            />
          </View>
          {/* comment section */}
          <View style={{ paddingHorizontal: 15 }}>
            <Text
              style={{
                fontWeight: "bold",
                fontSize: 20,
                marginVertical: 16,
                color: theme.text,
              }}
            >
              {t("post.commentsTitle")}
            </Text>
          </View>
        </>
      ) : null,
    [
      post,
      navigation,
      votes,
      isSaved,
      handleVote,
      handleSavePost,
      screenName,
      autoplayVideos,
      theme.text,
      t,
      handleCommentAdLayout,
      commentAdVisible,
      isFocused,
      commentAdRefreshKey,
    ]
  );

  const findParentIdForReply = (comments, targetId, currentParentId = null) => {
    for (const comment of comments) {
      if (comment.id === targetId) {
        // Return the parent ID if the target comment is found
        return currentParentId;
      }
      if (comment.replies?.length > 0) {
        // Recursively search in the replies
        const parentId = findParentIdForReply(
          comment.replies,
          targetId,
          comment.id,
        );
        if (parentId !== null) {
          return parentId;
        }
      }
    }
    return null; // Return null if the target comment is not found
  };

  const MAX_COMMENT_IMAGES = 10;

  const launchCommentImagePicker = async (source) => {
    const remaining = MAX_COMMENT_IMAGES - selectedCommentImages.length;
    if (remaining <= 0) return;
    try {
      let result;
      if (source === "camera") {
        const { status } = await ImagePicker.requestCameraPermissionsAsync();
        if (status !== "granted") {
          Alert.alert(t("common.error"), t("chatConversation.cameraPermissionDenied", "Không có quyền truy cập camera."));
          return;
        }
        result = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.85 });
      } else {
        result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ["images"],
          quality: 0.85,
          allowsMultipleSelection: true,
          selectionLimit: remaining,
        });
      }
      if (!result.canceled && result.assets?.length > 0) {
        const normalized = await Promise.all(
          result.assets.map(async (asset) => {
            try {
              const r = await manipulateAsync(asset.uri, [], { compress: 0.85, format: SaveFormat.JPEG });
              return r.uri;
            } catch (_) {
              return asset.uri;
            }
          })
        );
        setSelectedCommentImages((prev) => [...prev, ...normalized].slice(0, MAX_COMMENT_IMAGES));
      }
    } catch (e) {
      console.error("Error picking comment image:", e);
    }
  };

  // Images the keyboard (stickers, GIFs) or the paste menu put into the input:
  // shown as a preview in the bar, sent with the comment. PNG / GIF / WebP stay
  // as they are (transparent stickers, animation); the rest is re-encoded.
  const handlePasteCommentImages = async (images) => {
    if (editingCommentId) return;
    const room = MAX_COMMENT_IMAGES - selectedCommentImages.length;
    if (room <= 0) return;
    const uris = await Promise.all(
      images.slice(0, room).map(async (file) => {
        if (/^image\/(png|gif|webp)$/i.test(file.type || "")) return file.uri;
        try {
          const r = await manipulateAsync(file.uri, [], { compress: 0.85, format: SaveFormat.JPEG });
          return r.uri;
        } catch (_) {
          return file.uri;
        }
      })
    );
    setSelectedCommentImages((prev) => [...prev, ...uris].slice(0, MAX_COMMENT_IMAGES));
  };

  const pickCommentImage = () => {
    const takePhoto = t("chatConversation.takePhoto", "Chụp ảnh");
    const chooseLibrary = t("chatConversation.chooseFromLibrary", "Chọn từ thư viện");
    const cancel = t("common.cancel", "Hủy");
    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        { options: [cancel, takePhoto, chooseLibrary], cancelButtonIndex: 0 },
        (idx) => {
          if (idx === 1) launchCommentImagePicker("camera");
          else if (idx === 2) launchCommentImagePicker("library");
        },
      );
    } else {
      Alert.alert(t("chatConversation.attachMedia", "Đính kèm ảnh"), null, [
        { text: takePhoto, onPress: () => launchCommentImagePicker("camera") },
        { text: chooseLibrary, onPress: () => launchCommentImagePicker("library") },
        { text: cancel, style: "cancel" },
      ]);
    }
  };

  const handleSelectCommentGif = React.useCallback((gif) => {
    if (!gif?.url || editingCommentId) return;
    setSelectedCommentImages((prev) => {
      if (prev.length >= MAX_COMMENT_IMAGES) return prev;
      return [
        ...prev,
        {
          id: gif.id || String(Date.now()),
          uri: gif.url,
          previewUri: gif.preview_url || gif.url,
          downloadUrl: gif.url,
          isGif: true,
        },
      ].slice(0, MAX_COMMENT_IMAGES);
    });
  }, [editingCommentId]);

  const onSubmit = async () => {
    // Handle editing comment
    if (editingCommentId) {
      await handleUpdateComment();
      return;
    }

    // Handle new comment or reply
    const rawText = latestCommentRef.current || commentText;
    const trimmedText = rawText.trim();
    if ((!trimmedText && selectedCommentImages.length === 0) || isSubmitting) return;

    let replyingToId = parentId;

    setIsSubmitting(true);
    try {
      const params = {
        comment: trimmedText || undefined,
        topic_id: post.id,
        replying_to: replyingToId,
        is_anonymous: isAnonymousComment,
      };
      // Download any selected GIPHY GIFs to local cache so they upload cleanly as image/gif.
      const resolvedMediaUris =
        selectedCommentImages.length > 0
          ? await Promise.all(
              selectedCommentImages.map(async (item) => {
                if (typeof item === "string") return item;
                if (item?.isGif && item?.downloadUrl) {
                  return downloadGifToCache(item.downloadUrl, item.id);
                }
                return item?.uri;
              }),
            )
          : [];
      const uploadUris = resolvedMediaUris.filter(Boolean);

      // Send comment to API
      const resp = uploadUris.length > 0
        ? await commentPostWithImages(post.id, params, uploadUris)
        : await commentPost(post.id, params);

      // Reset input state
      latestCommentRef.current = "";
      setCommentText("");
      setSelectedCommentImages([]);
      setIsAnonymousComment(false);
      setParentId(null);
      setReplyingTo(null);
      setReplyTarget(null);

      const response = await getPostDetail(postId);
      if (response.data) {
        setTimeout(() => {
          scrollToComment(resp.data.id);
        }, 100);
        const updatedPostData = response.data.post;
        setPost(updatedPostData);
        setVotes(updatedPostData?.votes ?? []);
        setIsSaved(updatedPostData?.is_saved ?? false);
        setComments(response.data.comments ?? []);

        // IMPORTANT: Update FeedContext
        setFeed((prevFeed) =>
          prevFeed.map((feedItem) =>
            feedItem.id === postId
              ? {
                  ...feedItem,
                  comments:
                    roundToNearestFive(
                      response.data.comments
                        ? response.data.comments.length
                        : parseInt(
                            updatedPostData.comments?.replace(/\D/g, ""),
                            10,
                          ) || 0,
                    ) + "+",
                }
              : feedItem,
          ),
        );

        if (screenName) {
          setRecentPostsProfile((prevFeed) =>
            prevFeed.map((feedItem) =>
              feedItem.id === postId
                ? {
                    ...feedItem,
                    comments:
                      roundToNearestFive(
                        response.data.comments
                          ? response.data.comments.length
                          : parseInt(
                              updatedPostData.comments?.replace(/\D/g, ""),
                              10,
                            ) || 0,
                      ) + "+",
                  }
                : feedItem,
            ),
          );
        }
      }
      // AI moderation may hold the comment for a human reviewer. It stays
      // visible to its author, so say why it isn't showing for anyone else.
      if (resp.data?.moderation?.status === "pending") {
        Alert.alert(
          t("post.pendingModerationTitle"),
          resp.data.moderation.message || t("post.pendingModerationBody"),
        );
      }
    } catch (error) {
      console.error("Error submitting comment:", error);
      // A 422 from AI moderation carries the rejection reason - surfacing it
      // matters here, since the comment silently never appears otherwise.
      Alert.alert(
        t("profile.errorTitle"),
        error.response?.data?.message || t("post.commentError"),
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  // Define this outside the onSubmit function
  const roundToNearestFive = (count) => {
    if (count <= 5) {
      // If count is 5 or less, return exact count with leading zero
      return count.toString().padStart(2, "0");
    } else {
      // Round DOWN to the nearest multiple of 5 for counts above 5
      // For example: 6-10 → "05+", 11-15 → "10+", 16-20 → "15+"
      const rounded = Math.floor(count / 5) * 5;
      return rounded.toString().padStart(2, "0");
    }
  };

  const handleCommentVote = React.useCallback(async (commentId, voteValue) => {
    // Tapping the arrow you already chose removes the vote. The API removes a
    // comment vote only for vote_value 0 - sending the same value again kept
    // the vote on the server while the screen showed it gone (back on refresh).
    const current = findCommentById(commentsRef.current, commentId);
    const alreadyVoted = (current?.votes ?? []).some(
      (vote) => vote.username === username && vote.vote_value === voteValue,
    );
    try {
      // Optimistically update the UI
      setComments((prevComments) => {
        // Helper function to update votes recursively
        const updateVotesRecursively = (comments) => {
          return comments.map((comment) => {
            // If this is the target comment, update its votes
            if (comment.id === commentId) {
              const votes = comment.votes ?? [];
              const existingVote = votes.find(
                (vote) => vote.username === username,
              );

              let newVotes = [...votes];

              if (existingVote) {
                if (existingVote.vote_value === voteValue) {
                  // User is undoing their vote
                  newVotes = votes.filter((vote) => vote.username !== username);
                } else {
                  // User is changing their vote
                  newVotes = votes.map((vote) =>
                    vote.username === username
                      ? { ...vote, vote_value: voteValue }
                      : vote,
                  );
                }
              } else {
                // User is voting for the first time
                newVotes = [...votes, { username, vote_value: voteValue }];
              }

              return { ...comment, votes: newVotes };
            }

            // If this comment has replies, recursively check them
            if (comment.replies && comment.replies.length > 0) {
              return {
                ...comment,
                replies: updateVotesRecursively(comment.replies),
              };
            }

            // If neither condition matches, return the comment unchanged
            return comment;
          });
        };

        // Start the recursive update from the top level
        return updateVotesRecursively(prevComments);
      });

      // Call the API to update the vote
      await voteComment(commentId, {
        vote_value: alreadyVoted ? 0 : voteValue,
      });

      // If the API call is successful, the optimistic update is correct
    } catch (error) {
      console.error("Error voting on comment:", error);
      // If the API call fails, revert the optimistic update
      // You might want to show an error message to the user as well
      fetchDataRef.current(); // Re-fetch the data to revert the changes
    }
  }, [username]);

  const handleVoteReply = (commentId, replyId, voteValue) => {
    setComments((prevComments) =>
      prevComments.map((comment) => {
        if (comment.id === commentId) {
          // Found the parent comment, now update the specific reply
          const replies = comment.replies ?? [];
          return {
            ...comment,
            replies: replies.map((reply) => {
              if (reply.id === replyId) {
                // Apply the same voting logic to the reply
                const votes = reply.votes ?? [];
                const existingVote = votes.find(
                  (vote) => vote.username === username,
                );

                let newVotes = [...votes];

                if (existingVote) {
                  if (existingVote.vote_value === voteValue) {
                    // User is undoing their vote
                    newVotes = votes.filter(
                      (vote) => vote.username !== username,
                    );
                  } else {
                    // User is changing their vote
                    newVotes = votes.map((vote) =>
                      vote.username === username
                        ? { ...vote, vote_value: voteValue }
                        : vote,
                    );
                  }
                } else {
                  // User is voting for the first time
                  newVotes = [...votes, { username, vote_value: voteValue }];
                }

                return { ...reply, votes: newVotes };
              }
              return reply;
            }),
          };
        }
        return comment;
      }),
    );
  };

  const findCommentById = (comments, targetId) => {
    for (const comment of comments) {
      if (comment.id === targetId) {
        return comment;
      }
      if (comment.replies?.length > 0) {
        const found = findCommentById(comment.replies, targetId);
        if (found) return found;
      }
    }
    return null;
  };

  const handleLongPressComment = React.useCallback((commentId) => {
    const comment = findCommentById(commentsRef.current, commentId);
    if (!comment) return;

    const isCommentOwner = comment.author?.username === username;
    // Someone else's comment (anonymous ones included - the API finds the
    // author from the comment id) can only be reported.
    if (!isCommentOwner) {
      if (Platform.OS === "ios") {
        ActionSheetIOS.showActionSheetWithOptions(
          {
            options: [t("settings.cancel"), t("post.reportComment")],
            destructiveButtonIndex: 1,
            cancelButtonIndex: 0,
          },
          (buttonIndex) => {
            if (buttonIndex === 1) setReportCommentId(commentId);
          },
        );
      } else {
        Alert.alert(
          t("post.optionsTitle"),
          t("post.selectAction"),
          [
            { text: t("settings.cancel"), style: "cancel" },
            {
              text: t("post.reportComment"),
              style: "destructive",
              onPress: () => setReportCommentId(commentId),
            },
          ],
          { cancelable: true },
        );
      }
      return;
    }

    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          options: [
            t("settings.cancel"),
            t("post.editComment"),
            t("post.deleteComment"),
          ],
          destructiveButtonIndex: 2,
          cancelButtonIndex: 0,
        },
        (buttonIndex) => {
          if (buttonIndex === 1) {
            // Edit comment
            setEditingCommentId(commentId);
            setEditingCommentText(comment.content || "");
            setIsAnonymousComment(!!comment.is_anonymous);
            setParentId(null);
            setReplyingTo(null);
            setReplyTarget(null);
            if (commentInputRef.current) {
              commentInputRef.current.focus();
            }
          } else if (buttonIndex === 2) {
            // Delete comment
            handleDeleteCommentRef.current(commentId);
          }
        },
      );
    } else {
      Alert.alert(
        t("post.optionsTitle"),
        t("post.selectAction"),
        [
          {
            text: t("settings.cancel"),
            style: "cancel",
          },
          {
            text: t("post.editComment"),
            onPress: () => {
              setEditingCommentId(commentId);
              setEditingCommentText(comment.content || "");
              setIsAnonymousComment(!!comment.is_anonymous);
              setParentId(null);
              setReplyingTo(null);
              setReplyTarget(null);
              if (commentInputRef.current) {
                commentInputRef.current.focus();
              }
            },
          },
          {
            text: t("post.deleteComment"),
            style: "destructive",
            onPress: () => handleDeleteCommentRef.current(commentId),
          },
        ],
        { cancelable: true },
      );
    }
  }, [username, t]);

  const handleReportCommentSubmit = async (reason) => {
    try {
      await reportUser({ comment_id: reportCommentId, reason });
      Toast.show({
        type: "success",
        text1: t("post.reportSuccessTitle"),
        text2: t("post.reportCommentSuccess"),
      });
    } catch (e) {
      // An Alert, not a toast: ReportModal stays open on failure and a
      // toast would be drawn behind it.
      Alert.alert(t("common.error"), apiErrorMessage(e, t("post.reportError")));
      // Keeps ReportModal open so the reason can be sent again.
      throw e;
    }
  };

  const handleDeleteComment = async (commentId) => {
    Alert.alert(t("post.deleteComment"), t("post.deleteCommentConfirm"), [
      {
        text: t("settings.cancel"),
        style: "cancel",
      },
      {
        text: t("post.deleteAction"),
        style: "destructive",
        onPress: async () => {
          try {
            await deleteComment(commentId);
            // Refresh comments
            const response = await getPostDetail(postId);
            if (response.data) {
              setComments(response.data.comments ?? []);
              const updatedPostData = response.data.post;
              setPost(updatedPostData);

              // Update FeedContext
              setFeed((prevFeed) =>
                prevFeed.map((feedItem) =>
                  feedItem.id === postId
                    ? {
                        ...feedItem,
                        comments:
                          roundToNearestFive(
                            response.data.comments
                              ? response.data.comments.length
                              : parseInt(
                                  updatedPostData.comments?.replace(/\D/g, ""),
                                  10,
                                ) || 0,
                          ) + "+",
                      }
                    : feedItem,
                ),
              );

              if (screenName) {
                setRecentPostsProfile((prevFeed) =>
                  prevFeed.map((feedItem) =>
                    feedItem.id === postId
                      ? {
                          ...feedItem,
                          comments:
                            roundToNearestFive(
                              response.data.comments
                                ? response.data.comments.length
                                : parseInt(
                                    updatedPostData.comments?.replace(
                                      /\D/g,
                                      "",
                                    ),
                                    10,
                                  ) || 0,
                            ) + "+",
                        }
                      : feedItem,
                  ),
                );
              }
            }
          } catch (error) {
            console.error("Error deleting comment:", error);
            Alert.alert(t("profile.errorTitle"), t("post.deleteCommentError"));
          }
        },
      },
    ]);
  };
  const handleDeleteCommentRef = useRef(handleDeleteComment);
  useEffect(() => {
    handleDeleteCommentRef.current = handleDeleteComment;
  });

  const handleUpdateComment = async () => {
    if (!editingCommentText.trim() || isSubmitting || !editingCommentId) return;

    setIsSubmitting(true);
    try {
      await updateComment(editingCommentId, {
        comment: editingCommentText.trim(),
        is_anonymous: isAnonymousComment,
      });

      // Reset editing state
      setEditingCommentId(null);
      setEditingCommentText("");
      setIsAnonymousComment(false);

      // Refresh comments
      const response = await getPostDetail(postId);
      if (response.data) {
        setComments(response.data.comments ?? []);
        const updatedPostData = response.data.post;
        setPost(updatedPostData);

        // Update FeedContext
        setFeed((prevFeed) =>
          prevFeed.map((feedItem) =>
            feedItem.id === postId
              ? {
                  ...feedItem,
                  comments:
                    roundToNearestFive(
                      response.data.comments
                        ? response.data.comments.length
                        : parseInt(
                            updatedPostData.comments?.replace(/\D/g, ""),
                            10,
                          ) || 0,
                    ) + "+",
                }
              : feedItem,
          ),
        );

        if (screenName) {
          setRecentPostsProfile((prevFeed) =>
            prevFeed.map((feedItem) =>
              feedItem.id === postId
                ? {
                    ...feedItem,
                    comments:
                      roundToNearestFive(
                        response.data.comments
                          ? response.data.comments.length
                          : parseInt(
                              updatedPostData.comments?.replace(/\D/g, ""),
                              10,
                            ) || 0,
                      ) + "+",
                  }
                : feedItem,
            ),
          );
        }
      }
    } catch (error) {
      console.error("Error updating comment:", error);
      Alert.alert(t("profile.errorTitle"), t("post.editCommentError"));
    } finally {
      setIsSubmitting(false);
    }
  };


  // Froggy loading animation
  const bounceValue = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (post == null) {
      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(bounceValue, {
            toValue: -20,
            duration: 300,
            useNativeDriver: true,
          }),
          Animated.timing(bounceValue, {
            toValue: 0,
            duration: 300,
            useNativeDriver: true,
          }),
        ]),
      );
      loop.start();
      // It kept ticking for as long as the screen lived, long after the
      // loader it animates was gone.
      return () => loop.stop();
    }
    return undefined;
  }, [post]);

  if (loadingPost) {
    return (
      <View
        style={{
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: theme.background,
          flex: 1,
        }}
      >
        <CustomLoading size={90} />
      </View>
    );
  }

  return post == null ? (
    <View
      style={{
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: theme.background,
        flex: 1,
      }}
    >
      <CustomLoading size={90} />
    </View>
  ) : (
    <>
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <LinearGradient
          colors={
            isDarkMode
              ? ["rgba(20, 83, 45, 0.40)", "rgba(15, 23, 42, 0)"]
              : ["#E8F8EA", "rgba(240, 253, 244, 0.35)", "transparent"]
          }
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={{ position: "absolute", top: 0, left: 0, right: 0, height: insets.top + 140, zIndex: 0 }}
          pointerEvents="none"
        />

        {refreshing && (
          <View
            style={{
              position: "absolute",
              top: 15,
              left: 0,
              right: 0,
              alignItems: "center",
              justifyContent: "center",
              zIndex: 1000,
            }}
          >
            <CustomLoading size={44} showBackdrop />
          </View>
        )}
        <AndroidGlassBackdrop providerId="PostScreen" style={{ flex: 1 }}>
        <Animated.FlatList
          // Capped and centered - see the same treatment on the feed's
          // FlatList in HomeScreen/index.js.
          style={{ width: "100%", maxWidth: CONTENT_MAX_WIDTH, alignSelf: "center" }}
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={16}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          onScroll={Animated.event(
            // headerBgOpacity/headerTitleOpacity/LiquidButton's own scrollY
            // interpolations only ever drive `opacity`, so this can run
            // fully on the native/UI thread instead of dispatching a scroll
            // event to JS on every frame.
            [{ nativeEvent: { contentOffset: { y: scrollY } } }],
            { useNativeDriver: true },
          )}
          contentContainerStyle={{
            paddingTop: 0,
            // KeyboardStickyView (below) floats the comment input above the
            // keyboard independently via its own reanimated tracking, but
            // this FlatList's own bottom padding still needs to grow while
            // the keyboard is open so the last comment doesn't end up
            // hidden behind the now-taller floating input bar.
            paddingBottom: (keyboardHeight || insets.bottom),
            backgroundColor: theme.background,
            flexGrow: 1,
          }}
          ref={scrollViewRef}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor="transparent"
              colors={["transparent"]}
              progressBackgroundColor="transparent"
              style={{ backgroundColor: "transparent" }}
            />
          }
          // Windowing is the actual perf win over the old plain ScrollView -
          // only comments near the viewport stay mounted. initialNumToRender
          // is generous so scrollToComment's measureLayout (used for
          // scroll-to-highlighted-comment deep links) can usually find its
          // target already mounted without needing to scroll first.
          initialNumToRender={15}
          maxToRenderPerBatch={10}
          windowSize={7}
          updateCellsBatchingPeriod={50}
          removeClippedSubviews={Platform.OS === "android"}
          data={comments}
          keyExtractor={(comment) => String(comment.id)}
          ListHeaderComponent={
            <>
              {/* Same top header as the forum: tinted back button, big green
                  title with the sparkle, round options button. It scrolls
                  away with the post. */}
              <View style={{ paddingTop: insets.top + (Platform.OS === "ios" ? 4 : 8) }}>
                <HomeStyleHeader
                  title={t("post.details")}
                  onBack={() => navigation.goBack()}
                  right={
                    <HeaderIconButton
                      icon="ellipsis-horizontal"
                      label={t("post.optionsTitle")}
                      onPress={() => postOptionsRef.current?.()}
                    />
                  }
                />
              </View>
              {listHeaderComponent}
            </>
          }
          ListEmptyComponent={
            <View style={{ paddingHorizontal: 15 }}>
              <Text style={{ color: theme.subText }}>
                {t("post.noComments")}
              </Text>
            </View>
          }
          renderItem={({ item: comment }) => (
            <View style={{ paddingHorizontal: 15 }}>
              <Comment
                comment={comment}
                ref={(ref) => (commentRefs.current[comment.id] = ref)}
                commentRefs={commentRefs}
                highlightedCommentId={highlightedCommentId}
                isDarkMode={isDarkMode}
                theme={theme}
                t={t}
                username={username}
                navigation={navigation}
                focusCommentInput={focusCommentInput}
                handleCommentVote={handleCommentVote}
                setCommentVotesModal={setCommentVotesModal}
                setImageViewer={setImageViewer}
                handleLongPressComment={handleLongPressComment}
              />
            </View>
          )}
          ListFooterComponent={
            // Combines the original 16px block spacing (after the last
            // comment/empty-state text) with the 50px spacer that used to
            // sit below it, before the floating comment input, plus an extra
            // 10px of breathing room below the last comment.
            <View style={{ height: 60, marginTop: 16, backgroundColor: "transparent" }} />
          }
        />
        </AndroidGlassBackdrop>
        <ReportModal
          visible={reportCommentId !== null}
          title={t("post.reportComment")}
          onClose={() => setReportCommentId(null)}
          onSubmit={handleReportCommentSubmit}
        />
        <CommentVotesModal
          visible={commentVotesModal.visible}
          commentId={commentVotesModal.commentId}
          commentPreview={commentVotesModal.commentPreview}
          navigation={navigation}
          onClose={() => setCommentVotesModal({ visible: false, commentId: null, commentPreview: "" })}
        />
        <ImageView
          images={imageViewer.images}
          imageIndex={imageViewer.index}
          visible={imageViewer.visible}
          onRequestClose={() => setImageViewer({ visible: false, images: [], index: 0 })}
          HeaderComponent={() => (
            <View style={{ paddingTop: insets.top + 8, paddingRight: 12, alignItems: "flex-end" }}>
              <TouchableOpacity
                onPress={() => setImageViewer({ visible: false, images: [], index: 0 })}
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 22,
                  backgroundColor: "#00000077",
                  alignItems: "center",
                  justifyContent: "center",
                }}
                hitSlop={{ top: 16, left: 16, bottom: 16, right: 16 }}
              >
                <Ionicons name="close" size={22} color="#fff" />
              </TouchableOpacity>
            </View>
          )}
        />

        {Platform.OS === "android" || Platform.OS === "ios" ? (
          <KeyboardStickyView
            style={{
              position: "absolute",
              bottom: 0,
              left: 0,
              right: 0,
              backgroundColor: "transparent",
              zIndex: 25,
              paddingBottom: insets.bottom,
            }}
            // Aligns the composer/GIF tray flush with the top edge of the
            // keyboard when open (absorbing `paddingBottom: insets.bottom`
            // behind the keyboard) while staying above the home indicator when closed.
            offset={{ opened: insets.bottom }}
          >
            <RedditCommentComposer
              ref={commentInputRef}
              post={post}
              replyTarget={replyTarget}
              editingCommentId={editingCommentId}
              onClearContext={() => {
                setParentId(null);
                setReplyingTo(null);
                setReplyTarget(null);
                setEditingCommentId(null);
                setEditingCommentText("");
                latestCommentRef.current = "";
                setCommentText("");
                setSelectedCommentImages([]);
                setIsAnonymousComment(false);
              }}
              value={editingCommentId ? editingCommentText : commentText}
              onChangeText={(text) => {
                if (!editingCommentId) latestCommentRef.current = text;
                (editingCommentId ? editMentionProps.onChangeText : commentMentionProps.onChangeText)(text);
                (editingCommentId ? editSlashProps.onChangeText : commentSlashProps.onChangeText)(text);
              }}
              placeholderText={t("post.joinConversation")}
              onSubmit={onSubmit}
              isSubmitting={isSubmitting}
              disabled={
                editingCommentId
                  ? !editingCommentText.trim()
                  : !commentText.trim() && selectedCommentImages.length === 0
              }
              isAnonymous={isAnonymousComment}
              onToggleAnonymous={() => setIsAnonymousComment(!isAnonymousComment)}
              anonymousDisabled={!!editingCommentId}
              onPickImage={!editingCommentId ? pickCommentImage : undefined}
              onPasteImages={!editingCommentId ? handlePasteCommentImages : undefined}
              selectedMedia={!editingCommentId ? selectedCommentImages : []}
              onSelectGif={!editingCommentId ? handleSelectCommentGif : undefined}
              onClearMedia={
                !editingCommentId
                  ? (index) => setSelectedCommentImages((prev) => prev.filter((_, i) => i !== index))
                  : undefined
              }
              mentionSuggestions={activeSuggestions}
              mentionSuggestionsLoading={activeSuggestionsLoading}
              onSelectMention={onSelectActiveMention}
              slashSuggestions={activeSlashSuggestions}
              onSelectSlashCommand={onSelectActiveSlashCommand}
              keyboardHeight={keyboardHeight}
              maxMediaCount={MAX_COMMENT_IMAGES}
            />
          </KeyboardStickyView>
        ) : (
          <View
            style={{
              position: "absolute",
              bottom: 0,
              left: 0,
              right: 0,
              backgroundColor: "transparent",
              zIndex: 25,
              paddingBottom: insets.bottom,
            }}
          >
            <RedditCommentComposer
              ref={commentInputRef}
              post={post}
              replyTarget={replyTarget}
              editingCommentId={editingCommentId}
              onClearContext={() => {
                setParentId(null);
                setReplyingTo(null);
                setReplyTarget(null);
                setEditingCommentId(null);
                setEditingCommentText("");
                latestCommentRef.current = "";
                setCommentText("");
                setSelectedCommentImages([]);
                setIsAnonymousComment(false);
              }}
              value={editingCommentId ? editingCommentText : commentText}
              onChangeText={(text) => {
                if (!editingCommentId) latestCommentRef.current = text;
                (editingCommentId ? editMentionProps.onChangeText : commentMentionProps.onChangeText)(text);
                (editingCommentId ? editSlashProps.onChangeText : commentSlashProps.onChangeText)(text);
              }}
              placeholderText={t("post.joinConversation")}
              onSubmit={onSubmit}
              isSubmitting={isSubmitting}
              disabled={
                editingCommentId
                  ? !editingCommentText.trim()
                  : !commentText.trim() && selectedCommentImages.length === 0
              }
              isAnonymous={isAnonymousComment}
              onToggleAnonymous={() => setIsAnonymousComment(!isAnonymousComment)}
              anonymousDisabled={!!editingCommentId}
              onPickImage={!editingCommentId ? pickCommentImage : undefined}
              onPasteImages={!editingCommentId ? handlePasteCommentImages : undefined}
              selectedMedia={!editingCommentId ? selectedCommentImages : []}
              onSelectGif={!editingCommentId ? handleSelectCommentGif : undefined}
              onClearMedia={
                !editingCommentId
                  ? (index) => setSelectedCommentImages((prev) => prev.filter((_, i) => i !== index))
                  : undefined
              }
              mentionSuggestions={activeSuggestions}
              mentionSuggestionsLoading={activeSuggestionsLoading}
              onSelectMention={onSelectActiveMention}
              slashSuggestions={activeSlashSuggestions}
              onSelectSlashCommand={onSelectActiveSlashCommand}
              keyboardHeight={keyboardHeight}
              maxMediaCount={MAX_COMMENT_IMAGES}
            />
          </View>
        )}
      </View>
    </>
  );
};

export default PostScreen;

import React, {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  BackHandler,
  Dimensions,
  Keyboard,
  LayoutAnimation,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  UIManager,
  View,
} from "react-native";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { MarkdownTextInput } from "@expensify/react-native-live-markdown";
import { useTheme } from "../../contexts/ThemeContext";
import {
  LiquidGlassView,
  isIOS26Glass,
  glassTint,
  flatSurface,
  androidGlassPerfProps,
} from "../GlassModules";
import FastImage from "../FastImage";
import MentionSuggestions from "../MentionSuggestions";
import SlashCommandSuggestions from "../SlashCommandSuggestions";
import { PasteInputComponent, imageFilesFromPaste } from "../../utils/pastedImages";
import {
  continueListOnEnter,
  insertAtCursor,
  insertLink,
  toggleInlineCode,
  toggleLinePrefix,
  wrapSelection,
} from "../../utils/markdownEdit";
import { commentMarkdownParser } from "./commentMarkdownParser";
import FormatToolbar from "./FormatToolbar";
import GifPickerTray from "./GifPickerTray";

const isIOS = Platform.OS === "ios";
const isAndroid = Platform.OS === "android";

if (isAndroid && UIManager.setLayoutAnimationEnabledExperimental) {
  try {
    UIManager.setLayoutAnimationEnabledExperimental(true);
  } catch (_) {}
}

const CARD_RADIUS = 26;
const IDLE_RADIUS = 26;
const MAX_COMPACT_INPUT_HEIGHT = 112;
const BASE_COMPACT_INPUT_HEIGHT = isAndroid ? 38 : 34;

const stripHtml = (html) => {
  if (!html || typeof html !== "string") return "";
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
};

const normalizeMediaItem = (item, index) => {
  if (typeof item === "string") {
    return {
      key: `${item}_${index}`,
      previewUri: item,
      isGif: /\.gif(\?|$)/i.test(item),
    };
  }
  return {
    key: String(item.id || item.previewUri || item.uri || index),
    previewUri: item.previewUri || item.uri,
    isGif: Boolean(item.isGif || /\.gif(\?|$)/i.test(item.uri || "")),
  };
};

/**
 * Reddit iOS 26-inspired floating Liquid Glass comment composer.
 *
 * - iOS 26+: renders Apple's native `UIGlassEffect` (`variant="regular"`) through
 *   `GlassModules.LiquidGlassView` (`react-native-liquid-glassmorphism`).
 * - iOS < 26: `GlassModules` renders `BlurGlassView` (native `UIBlurEffect` + sheen + rim).
 * - Android: falls back to `react-native-liquid-glassmorphism`'s AGSL shader
 *   (`variant="clear"` + `androidGlassPerfProps` via `GlassModules`), plus a subtle
 *   scrim so typed text stays crisp over scrolling comments.
 */
const RedditCommentComposer = React.forwardRef(
  (
    {
      post,
      replyTarget,
      editingCommentId,
      onClearContext,
      value = "",
      onChangeText,
      onKeyPress,
      placeholderText,
      onSubmit,
      disabled = false,
      isSubmitting = false,
      isAnonymous = false,
      onToggleAnonymous,
      anonymousDisabled = false,
      onPickImage,
      onPasteImages,
      selectedMedia = [],
      onSelectGif,
      onClearMedia,
      mentionSuggestions = [],
      mentionSuggestionsLoading = false,
      onSelectMention,
      slashSuggestions = [],
      onSelectSlashCommand,
      keyboardHeight = 0,
      maxMediaCount = 10,
    },
    ref,
  ) => {
    const { theme, isDarkMode, liquidGlassEnabled } = useTheme();
    const { t } = useTranslation();
    const insets = useSafeAreaInsets();

    const inputRef = useRef(null);
    const valueRef = useRef(value);
    const selectionRef = useRef({ start: value.length, end: value.length });
    const selectionTimerRef = useRef(null);

    const [isFocused, setIsFocused] = useState(false);
    const [isExpanded, setIsExpanded] = useState(false);
    const [showFullPost, setShowFullPost] = useState(false);
    const [formatMode, setFormatMode] = useState(false);
    const [gifTrayOpen, setGifTrayOpen] = useState(false);
    const [linkDraft, setLinkDraft] = useState(null); // { label, url } | null
    const [forcedSelection, setForcedSelection] = useState(undefined);
    const [measuredHeight, setMeasuredHeight] = useState(BASE_COMPACT_INPUT_HEIGHT);

    useEffect(() => {
      valueRef.current = value;
      if (!value) {
        setMeasuredHeight(BASE_COMPACT_INPUT_HEIGHT);
      }
    }, [value]);

    useEffect(() => {
      return () => clearTimeout(selectionTimerRef.current);
    }, []);

    // Collapse GIF tray automatically when entering edit mode (updates are text-only).
    useEffect(() => {
      if (editingCommentId && gifTrayOpen) {
        setGifTrayOpen(false);
      }
    }, [editingCommentId, gifTrayOpen]);

    // Hardware back on Android collapses expanded card or GIF tray first.
    useEffect(() => {
      if (!isAndroid || (!isExpanded && !gifTrayOpen && !linkDraft)) return undefined;
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        if (linkDraft) {
          setLinkDraft(null);
          return true;
        }
        if (gifTrayOpen) {
          setGifTrayOpen(false);
          return true;
        }
        if (isExpanded) {
          LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
          setIsExpanded(false);
          setShowFullPost(false);
          return true;
        }
        return false;
      });
      return () => sub.remove();
    }, [isExpanded, gifTrayOpen, linkDraft]);

    useImperativeHandle(ref, () => ({
      focus: () => {
        setGifTrayOpen(false);
        setIsFocused(true);
        // Defer one frame when transitioning from idle pill so the input is mounted.
        requestAnimationFrame(() => {
          inputRef.current?.focus?.();
        });
      },
      blur: () => {
        inputRef.current?.blur?.();
      },
      collapse: () => {
        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
        setIsExpanded(false);
        setShowFullPost(false);
        setGifTrayOpen(false);
        setFormatMode(false);
        setLinkDraft(null);
      },
    }));

    const isActive =
      isFocused ||
      isExpanded ||
      gifTrayOpen ||
      formatMode ||
      !!linkDraft ||
      !!replyTarget ||
      !!editingCommentId ||
      value.length > 0 ||
      selectedMedia.length > 0;

    const animateLayout = useCallback(() => {
      LayoutAnimation.configureNext({
        duration: 210,
        create: { type: LayoutAnimation.Types.easeInEaseOut, property: LayoutAnimation.Properties.opacity },
        update: { type: LayoutAnimation.Types.spring, springDamping: 0.86 },
        delete: { type: LayoutAnimation.Types.easeInEaseOut, property: LayoutAnimation.Properties.opacity },
      });
    }, []);

    const toggleExpanded = useCallback(() => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      animateLayout();
      setIsExpanded((prev) => {
        if (prev) setShowFullPost(false);
        return !prev;
      });
    }, [animateLayout]);

    const commitText = useCallback(
      (nextText, nextSelection) => {
        valueRef.current = nextText;
        selectionRef.current = nextSelection;
        onChangeText?.(nextText);
        setForcedSelection(nextSelection);
        clearTimeout(selectionTimerRef.current);
        selectionTimerRef.current = setTimeout(() => setForcedSelection(undefined), 150);
      },
      [onChangeText],
    );

    const handleTextChange = useCallback(
      (nextText) => {
        const continued = continueListOnEnter(valueRef.current, nextText);
        if (continued) {
          commitText(continued.text, { start: continued.caret, end: continued.caret });
          return;
        }
        valueRef.current = nextText;
        onChangeText?.(nextText);
      },
      [commitText, onChangeText],
    );

    const handleFormatAction = useCallback(
      (actionKey) => {
        const state = { text: valueRef.current, ...selectionRef.current };

        if (actionKey === "link") {
          const selected = state.text.slice(state.start, state.end).trim();
          const isUrl = /^https?:\/\/\S+$/i.test(selected);
          setLinkDraft({
            label: isUrl ? "" : selected,
            url: isUrl ? selected : "",
          });
          return;
        }

        let next = state;
        switch (actionKey) {
          case "bold":
            next = wrapSelection(state, "**");
            break;
          case "italic":
            next = wrapSelection(state, "_");
            break;
          case "strikethrough":
            next = wrapSelection(state, "~~");
            break;
          case "heading":
            next = toggleLinePrefix(state, "heading");
            break;
          case "spoiler":
            next = wrapSelection(state, "||");
            break;
          case "quote":
            next = toggleLinePrefix(state, "quote");
            break;
          case "code":
            next = toggleInlineCode(state);
            break;
          case "bulletList":
            next = toggleLinePrefix(state, "bullet");
            break;
          default:
            return;
        }

        commitText(next.text, { start: next.start, end: next.end });
        inputRef.current?.focus?.();
      },
      [commitText],
    );

    const handleInsertLinkConfirm = useCallback(() => {
      if (!linkDraft) return;
      const rawUrl = linkDraft.url.trim();
      const rawLabel = linkDraft.label.trim();
      if (!rawUrl) {
        const next = insertLink({ text: valueRef.current, ...selectionRef.current });
        commitText(next.text, { start: next.start, end: next.end });
        setLinkDraft(null);
        inputRef.current?.focus?.();
        return;
      }
      const url = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
      const label = rawLabel || url;
      const next = insertAtCursor(
        { text: valueRef.current, ...selectionRef.current },
        `[${label}](${url})`,
      );
      commitText(next.text, { start: next.start, end: next.end });
      setLinkDraft(null);
      inputRef.current?.focus?.();
    }, [commitText, linkDraft]);

    const handleToggleGifTray = useCallback(() => {
      if (editingCommentId) return;
      Haptics.selectionAsync().catch(() => {});
      animateLayout();
      setLinkDraft(null);
      setGifTrayOpen((prev) => {
        const opening = !prev;
        if (opening) {
          setFormatMode(false);
        } else {
          requestAnimationFrame(() => inputRef.current?.focus?.());
        }
        return opening;
      });
    }, [animateLayout, editingCommentId]);

    const handleGifSelected = useCallback(
      (gif) => {
        onSelectGif?.(gif);
        animateLayout();
        setGifTrayOpen(false);
        requestAnimationFrame(() => inputRef.current?.focus?.());
      },
      [animateLayout, onSelectGif],
    );

    const handleSendPress = useCallback(() => {
      if (disabled || isSubmitting) return;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      setFormatMode(false);
      setGifTrayOpen(false);
      setLinkDraft(null);
      setIsExpanded(false);
      setShowFullPost(false);
      if (isAndroid && inputRef.current) {
        inputRef.current.blur();
        setTimeout(() => onSubmit?.(), 100);
      } else {
        onSubmit?.();
      }
    }, [disabled, isSubmitting, onSubmit]);

    const handleActivateFromIdle = useCallback(
      (mode = "text") => {
        animateLayout();
        setIsFocused(true);
        if (mode === "gif" && !editingCommentId) {
          setGifTrayOpen(true);
        } else if (mode === "image" && !editingCommentId) {
          onPickImage?.();
        } else {
          requestAnimationFrame(() => inputRef.current?.focus?.());
        }
      },
      [animateLayout, editingCommentId, onPickImage],
    );

    const markdownStyle = useMemo(
      () => ({
        syntax: { color: theme.subText },
        bold: { fontWeight: "700", color: theme.text },
        italic: { fontStyle: "italic", color: theme.text },
        strikethrough: { textDecorationLine: "line-through", color: theme.subText },
        h1: { fontSize: 18, fontWeight: "700", color: theme.text },
        blockquote: {
          borderColor: theme.primary,
          borderWidth: 3,
          marginLeft: 2,
          paddingLeft: 8,
        },
        code: {
          fontFamily: isIOS ? "Menlo" : "monospace",
          fontSize: 13,
          color: isDarkMode ? "#F472B6" : "#BE185D",
          backgroundColor: isDarkMode ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.06)",
        },
        pre: {
          fontFamily: isIOS ? "Menlo" : "monospace",
          fontSize: 13,
          color: theme.text,
          backgroundColor: isDarkMode ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.05)",
        },
        link: { color: theme.primary },
        mentionHere: {
          color: isDarkMode ? "#93c5fd" : "#1d4ed8",
          fontWeight: "700",
          backgroundColor: "transparent",
        },
        mentionUser: { color: "#22c55e", fontWeight: "700", backgroundColor: "transparent" },
        // Used by commentMarkdownParser for ||spoiler|| spans.
        mentionReport: {
          color: theme.text,
          backgroundColor: isDarkMode ? "rgba(255,255,255,0.16)" : "rgba(0,0,0,0.10)",
          borderRadius: 4,
        },
      }),
      [isDarkMode, theme.primary, theme.subText, theme.text],
    );

    const normalizedMedia = useMemo(
      () => (selectedMedia || []).map(normalizeMediaItem),
      [selectedMedia],
    );

    const postAuthorName = post?.anonymous
      ? t("post.anonymousUser")
      : post?.author?.profile_name || post?.author?.username || "";
    const postAuthorAvatar =
      !post?.anonymous && post?.author?.username
        ? `https://api.chuyenbienhoa.com/v1.0/users/${post.author.username}/avatar`
        : null;
    const postThumbnail =
      post?.image_thumbnail_urls?.[0] || post?.image_urls?.[0] || null;
    const postPlainBody = useMemo(
      () => stripHtml(post?.content || post?.description || ""),
      [post?.content, post?.description],
    );

    const replyAvatar =
      replyTarget && !replyTarget.isAnonymous && replyTarget.username
        ? `https://api.chuyenbienhoa.com/v1.0/users/${replyTarget.username}/avatar`
        : null;

    const useGlass = !!LiquidGlassView;
    const useNativeIos26Glass = isIOS26Glass && useGlass && liquidGlassEnabled;
    const GlassContainer = useGlass ? LiquidGlassView : View;
    const glassProps = useGlass
      ? {
          // iOS 26+ uses native UIGlassEffectStyleRegular + interactive touch
          // stretch/bounce on the floating pill and compact card.
          // Android is forced to "clear" + androidGlassPerfProps inside GlassModules.
          variant: isIOS ? "regular" : "clear",
          interactive: isIOS26Glass && !isExpanded,
          tintColor: glassTint(isDarkMode),
          borderRadius: isActive ? CARD_RADIUS : IDLE_RADIUS,
          ...androidGlassPerfProps,
        }
      : {};

    const dividerColor = isDarkMode ? "rgba(255,255,255,0.14)" : "rgba(0,0,0,0.10)";
    const androidGlassScrim =
      isAndroid && liquidGlassEnabled
        ? isDarkMode
          ? "rgba(22, 22, 26, 0.56)"
          : "rgba(255, 255, 255, 0.62)"
        : "transparent";

    const fallbackBg = useGlass
      ? "transparent"
      : flatSurface(isDarkMode);

    const windowHeight = Dimensions.get("window").height;
    const gifTrayHeight = gifTrayOpen ? 190 : 0;
    const expandedCardHeight = Math.max(
      270,
      windowHeight -
        insets.top -
        (keyboardHeight > 0 ? keyboardHeight : insets.bottom) -
        gifTrayHeight -
        24,
    );

    const canAttachMore = !editingCommentId && normalizedMedia.length < maxMediaCount;

    const sendButton = (
      <TouchableOpacity
        onPress={handleSendPress}
        disabled={disabled || isSubmitting}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel={t("chatConversation.send")}
        style={[
          styles.sendBtn,
          {
            backgroundColor:
              disabled || isSubmitting
                ? isDarkMode
                  ? "rgba(255,255,255,0.10)"
                  : "rgba(0,0,0,0.06)"
                : theme.primary,
          },
        ]}
      >
        {isSubmitting ? (
          <ActivityIndicator size="small" color="#FFFFFF" />
        ) : (
          <Ionicons
            name="paper-plane"
            size={17}
            color={disabled ? theme.placeholder : "#FFFFFF"}
            style={{ marginLeft: 1 }}
          />
        )}
      </TouchableOpacity>
    );

    const cardShadowStyle = isIOS
      ? {
          shadowColor: "#000",
          shadowOffset: { width: 0, height: isExpanded ? 10 : 5 },
          shadowOpacity: isDarkMode ? 0.42 : 0.13,
          shadowRadius: isExpanded ? 24 : 16,
        }
      : { elevation: 0, shadowOpacity: 0 };

    const cardBorderColor = isDarkMode
      ? "rgba(255,255,255,0.16)"
      : "rgba(0,0,0,0.08)";

    // ---- Idle collapsed floating pill (before tapping to comment) ----
    if (!isActive) {
      return (
        <View style={styles.idleOuter}>
          <View style={[styles.shadowWrap, cardShadowStyle, { borderRadius: IDLE_RADIUS }]}>
            <GlassContainer
              {...glassProps}
              style={[
                styles.idlePill,
                {
                  borderRadius: IDLE_RADIUS,
                  backgroundColor: fallbackBg,
                  borderWidth: useNativeIos26Glass ? 0 : StyleSheet.hairlineWidth,
                  borderColor: cardBorderColor,
                  overflow: useNativeIos26Glass ? "visible" : "hidden",
                },
              ]}
            >
              <View style={[styles.idleInner, { backgroundColor: androidGlassScrim }]}>
                <Pressable
                  onPress={() => handleActivateFromIdle("text")}
                  style={styles.idleTextArea}
                  accessibilityRole="button"
                  accessibilityLabel={placeholderText || t("post.joinConversation")}
                >
                  <Text
                    style={[styles.idlePlaceholder, { color: theme.subText }]}
                    numberOfLines={1}
                  >
                    {placeholderText || t("post.joinConversation")}
                  </Text>
                </Pressable>

                <View style={styles.idleActions}>
                  <TouchableOpacity
                    onPress={() => handleActivateFromIdle("gif")}
                    hitSlop={6}
                    style={styles.idleIconBtn}
                    accessibilityRole="button"
                    accessibilityLabel={t("post.gifButton")}
                  >
                    <Text style={[styles.gifTextIcon, { color: theme.text }]}>GIF</Text>
                  </TouchableOpacity>
                  {onPickImage ? (
                    <TouchableOpacity
                      onPress={() => handleActivateFromIdle("image")}
                      hitSlop={6}
                      style={styles.idleIconBtn}
                      accessibilityRole="button"
                      accessibilityLabel={t("post.addImage")}
                    >
                      <Ionicons name="image-outline" size={21} color={theme.text} />
                    </TouchableOpacity>
                  ) : null}
                </View>
              </View>
            </GlassContainer>
          </View>
        </View>
      );
    }

    // ---- Active Reddit-style floating Liquid Glass card (Compact or Expanded) ----
    return (
      <View style={styles.activeRoot} pointerEvents="box-none">
        {/* Subtle scrim behind expanded composer card */}
        {isExpanded ? (
          <Pressable
            onPress={() => {
              Keyboard.dismiss();
              toggleExpanded();
            }}
            style={[
              styles.expandedBackdrop,
              {
                height: windowHeight,
                backgroundColor: isDarkMode ? "rgba(0,0,0,0.45)" : "rgba(0,0,0,0.14)",
              },
            ]}
          />
        ) : null}

        {/* Mention & slash command suggestions float directly above the composer card */}
        {(mentionSuggestions.length > 0 || mentionSuggestionsLoading) && (
          <View style={styles.mentionWrap}>
            <MentionSuggestions
              suggestions={mentionSuggestions}
              onSelect={onSelectMention}
              loading={mentionSuggestionsLoading}
            />
          </View>
        )}
        {slashSuggestions.length > 0 && (
          <View style={styles.mentionWrap}>
            <SlashCommandSuggestions
              suggestions={slashSuggestions}
              onSelect={onSelectSlashCommand}
            />
          </View>
        )}

        <View
          style={[
            styles.cardOuter,
            { marginBottom: gifTrayOpen ? 8 : 8 },
          ]}
        >
          <View
            style={[
              styles.shadowWrap,
              cardShadowStyle,
              { borderRadius: CARD_RADIUS },
              isExpanded && { height: expandedCardHeight },
            ]}
          >
            <GlassContainer
              {...glassProps}
              style={[
                styles.cardGlass,
                {
                  borderRadius: CARD_RADIUS,
                  backgroundColor: fallbackBg,
                  borderWidth: useNativeIos26Glass ? 0 : StyleSheet.hairlineWidth,
                  borderColor: cardBorderColor,
                  overflow: useNativeIos26Glass && !isExpanded ? "visible" : "hidden",
                },
                isExpanded && { flex: 1 },
              ]}
            >
              <View
                style={[
                  styles.cardInner,
                  { backgroundColor: androidGlassScrim },
                  isExpanded && { flex: 1 },
                ]}
              >
                {/* Top grabber handle (tap to toggle expanded/compact) */}
                <Pressable
                  onPress={toggleExpanded}
                  hitSlop={{ top: 8, bottom: 8, left: 40, right: 40 }}
                  accessibilityRole="button"
                  accessibilityLabel={
                    isExpanded ? t("post.collapseComposer") : t("post.expandComposer")
                  }
                  style={styles.grabberRow}
                >
                  <View
                    style={[
                      styles.grabberPill,
                      {
                        backgroundColor: isDarkMode
                          ? "rgba(255,255,255,0.26)"
                          : "rgba(0,0,0,0.18)",
                      },
                    ]}
                  />
                </Pressable>

                {/* Header: Expanded rich context (IMG_1674) vs Compact one-line context (IMG_1673/1675/1676) */}
                {isExpanded ? (
                  <View style={styles.expandedHeader}>
                    <View style={styles.expandedAuthorRow}>
                      <View style={styles.expandedAuthorLeft}>
                        {replyTarget ? (
                          <>
                            <View
                              style={[
                                styles.expandedAvatar,
                                { backgroundColor: theme.iconBackground, borderColor: theme.border },
                              ]}
                            >
                              {replyAvatar ? (
                                <FastImage
                                  source={{ uri: replyAvatar }}
                                  style={styles.expandedAvatarImg}
                                />
                              ) : (
                                <Text style={[styles.avatarFallbackText, { color: theme.text }]}>
                                  {replyTarget.isAnonymous ? "?" : (replyTarget.name?.[0] || "?").toUpperCase()}
                                </Text>
                              )}
                            </View>
                            <View style={{ flex: 1, minWidth: 0 }}>
                              <Text style={[styles.expandedAuthorName, { color: theme.text }]} numberOfLines={1}>
                                {replyTarget.name}
                              </Text>
                              <Text style={[styles.expandedSubLabel, { color: theme.subText }]} numberOfLines={1}>
                                {t("post.replyingToPrefix")}
                              </Text>
                            </View>
                          </>
                        ) : (
                          <>
                            <View
                              style={[
                                styles.expandedAvatar,
                                { backgroundColor: theme.iconBackground, borderColor: theme.border },
                              ]}
                            >
                              {postAuthorAvatar ? (
                                <FastImage
                                  source={{ uri: postAuthorAvatar }}
                                  style={styles.expandedAvatarImg}
                                />
                              ) : (
                                <Text style={[styles.avatarFallbackText, { color: theme.text }]}>
                                  {post?.anonymous ? "?" : (postAuthorName?.[0] || "?").toUpperCase()}
                                </Text>
                              )}
                            </View>
                            <Text
                              style={[styles.expandedAuthorName, { color: theme.text }]}
                              numberOfLines={1}
                            >
                              {editingCommentId ? t("post.editingComment") : postAuthorName}
                            </Text>
                          </>
                        )}
                      </View>

                      <View style={styles.headerRightActions}>
                        {(replyTarget || editingCommentId) && onClearContext ? (
                          <TouchableOpacity
                            onPress={onClearContext}
                            hitSlop={8}
                            style={styles.headerIconBtn}
                            accessibilityRole="button"
                            accessibilityLabel={t("common.cancel")}
                          >
                            <Ionicons name="close" size={19} color={theme.subText} />
                          </TouchableOpacity>
                        ) : null}
                        <TouchableOpacity
                          onPress={toggleExpanded}
                          hitSlop={8}
                          style={styles.headerIconBtn}
                          accessibilityRole="button"
                          accessibilityLabel={t("post.collapseComposer")}
                        >
                          <MaterialCommunityIcons
                            name="arrow-collapse"
                            size={20}
                            color={theme.text}
                          />
                        </TouchableOpacity>
                      </View>
                    </View>

                    {/* Post title + optional thumbnail OR replied comment preview */}
                    {replyTarget ? (
                      replyTarget.content ? (
                        <ScrollView
                          style={styles.replyQuoteScroll}
                          showsVerticalScrollIndicator={false}
                          nestedScrollEnabled
                        >
                          <Text style={[styles.replyQuoteText, { color: theme.text }]}>
                            {replyTarget.content}
                          </Text>
                        </ScrollView>
                      ) : null
                    ) : (
                      <View style={styles.expandedPostSummary}>
                        <Text
                          style={[styles.expandedPostTitle, { color: theme.text }]}
                          numberOfLines={showFullPost ? undefined : 3}
                        >
                          {post?.title || postPlainBody || t("post.details")}
                        </Text>
                        {postThumbnail ? (
                          <View style={styles.expandedThumbWrap}>
                            <FastImage
                              source={{ uri: postThumbnail }}
                              style={styles.expandedThumb}
                              resizeMode="cover"
                            />
                            {post?.image_urls?.length > 1 ? (
                              <View style={styles.thumbCountBadge}>
                                <Ionicons name="images" size={11} color="#fff" />
                              </View>
                            ) : null}
                          </View>
                        ) : null}
                      </View>
                    )}

                    {/* Expandable full post body when toggled */}
                    {!replyTarget && showFullPost && postPlainBody ? (
                      <ScrollView
                        style={styles.fullPostBodyScroll}
                        showsVerticalScrollIndicator={false}
                        nestedScrollEnabled
                      >
                        <Text style={[styles.fullPostBodyText, { color: theme.text }]}>
                          {postPlainBody}
                        </Text>
                      </ScrollView>
                    ) : null}

                    {/* Divider with centered "Hiển thị toàn bộ bài viết" pill (IMG_1674) */}
                    <View style={styles.expandedDividerRow}>
                      <View style={[styles.dividerLine, { backgroundColor: dividerColor }]} />
                      {!replyTarget && postPlainBody ? (
                        <>
                          <TouchableOpacity
                            onPress={() => {
                              animateLayout();
                              setShowFullPost((v) => !v);
                            }}
                            activeOpacity={0.7}
                            style={styles.showFullPostBtn}
                          >
                            <Text style={[styles.showFullPostText, { color: theme.subText }]}>
                              {showFullPost
                                ? t("post.hideFullPost")
                                : t("post.showFullPost")}
                            </Text>
                          </TouchableOpacity>
                          <View style={[styles.dividerLine, { backgroundColor: dividerColor }]} />
                        </>
                      ) : null}
                    </View>
                  </View>
                ) : (
                  /* Compact single-line context header (IMG_1673, IMG_1675, IMG_1676) */
                  <View style={styles.compactHeader}>
                    <View style={styles.compactHeaderLeft}>
                      {editingCommentId ? (
                        <>
                          <Ionicons
                            name="create-outline"
                            size={15}
                            color={theme.primary}
                            style={{ marginRight: 5 }}
                          />
                          <Text
                            style={[styles.contextPrefix, { color: theme.text, fontWeight: "600" }]}
                            numberOfLines={1}
                          >
                            {t("post.editingComment")}
                          </Text>
                        </>
                      ) : replyTarget ? (
                        <>
                          <Text style={[styles.contextPrefix, { color: theme.subText }]}>
                            {t("post.replyingToPrefix")}
                          </Text>
                          <View
                            style={[
                              styles.miniAvatar,
                              { backgroundColor: theme.iconBackground, borderColor: theme.border },
                            ]}
                          >
                            {replyAvatar ? (
                              <FastImage
                                source={{ uri: replyAvatar }}
                                style={styles.miniAvatarImg}
                              />
                            ) : (
                              <Text style={[styles.miniAvatarFallback, { color: theme.text }]}>
                                {replyTarget.isAnonymous ? "?" : (replyTarget.name?.[0] || "?").toUpperCase()}
                              </Text>
                            )}
                          </View>
                          <Text
                            style={[styles.contextTarget, { color: theme.text }]}
                            numberOfLines={1}
                          >
                            {replyTarget.name}
                          </Text>
                        </>
                      ) : (
                        <>
                          <Text style={[styles.contextPrefix, { color: theme.subText }]}>
                            {t("post.commentingOnPrefix")}
                          </Text>
                          <Text
                            style={[styles.contextTarget, { color: theme.text }]}
                            numberOfLines={1}
                          >
                            {post?.title || postPlainBody || t("post.details")}
                          </Text>
                        </>
                      )}
                    </View>

                    <View style={styles.headerRightActions}>
                      {(replyTarget || editingCommentId) && onClearContext ? (
                        <TouchableOpacity
                          onPress={onClearContext}
                          hitSlop={8}
                          style={styles.headerIconBtn}
                          accessibilityRole="button"
                          accessibilityLabel={t("common.cancel")}
                        >
                          <Ionicons name="close" size={18} color={theme.subText} />
                        </TouchableOpacity>
                      ) : null}
                      <TouchableOpacity
                        onPress={toggleExpanded}
                        hitSlop={8}
                        style={styles.headerIconBtn}
                        accessibilityRole="button"
                        accessibilityLabel={t("post.expandComposer")}
                      >
                        <MaterialCommunityIcons
                          name="arrow-expand"
                          size={19}
                          color={theme.text}
                        />
                      </TouchableOpacity>
                    </View>
                  </View>
                )}

                {/* Selected media (photos & GIFs) preview strip */}
                {normalizedMedia.length > 0 ? (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    keyboardShouldPersistTaps="always"
                    contentContainerStyle={styles.mediaStripContent}
                    style={styles.mediaStrip}
                  >
                    {normalizedMedia.map((media, index) => (
                      <View key={media.key} style={styles.mediaThumbWrap}>
                        <FastImage
                          source={{ uri: media.previewUri }}
                          style={[styles.mediaThumb, { borderColor: theme.border }]}
                          resizeMode="cover"
                        />
                        {media.isGif ? (
                          <View style={styles.gifCornerBadge}>
                            <Text style={styles.gifCornerText}>GIF</Text>
                          </View>
                        ) : null}
                        {onClearMedia ? (
                          <TouchableOpacity
                            onPress={() => onClearMedia(index)}
                            hitSlop={6}
                            accessibilityRole="button"
                            accessibilityLabel={t("createPost.removeAttachment")}
                            style={styles.mediaRemoveBtn}
                          >
                            <Ionicons name="close" size={12} color="#fff" />
                          </TouchableOpacity>
                        ) : null}
                      </View>
                    ))}
                  </ScrollView>
                ) : null}

                {/* Inline Link insertion bar when user taps Link in Aa toolbar */}
                {linkDraft ? (
                  <View
                    style={[
                      styles.linkBox,
                      {
                        backgroundColor: isDarkMode
                          ? "rgba(255,255,255,0.07)"
                          : "rgba(0,0,0,0.04)",
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <View style={styles.linkInputsRow}>
                      <TextInput
                        value={linkDraft.label}
                        onChangeText={(label) => setLinkDraft((prev) => ({ ...prev, label }))}
                        placeholder={t("post.linkLabelPlaceholder")}
                        placeholderTextColor={theme.subText}
                        style={[
                          styles.linkInput,
                          { color: theme.text, borderColor: theme.border },
                        ]}
                      />
                      <TextInput
                        value={linkDraft.url}
                        onChangeText={(url) => setLinkDraft((prev) => ({ ...prev, url }))}
                        placeholder="https://..."
                        placeholderTextColor={theme.subText}
                        autoCapitalize="none"
                        autoCorrect={false}
                        keyboardType="url"
                        autoFocus
                        onSubmitEditing={handleInsertLinkConfirm}
                        style={[
                          styles.linkInput,
                          { color: theme.text, borderColor: theme.border },
                        ]}
                      />
                    </View>
                    <View style={styles.linkActionsRow}>
                      <TouchableOpacity
                        onPress={() => {
                          setLinkDraft(null);
                          inputRef.current?.focus?.();
                        }}
                        style={styles.linkCancelBtn}
                      >
                        <Text style={[styles.linkCancelText, { color: theme.subText }]}>
                          {t("common.cancel")}
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={handleInsertLinkConfirm}
                        style={[styles.linkInsertBtn, { backgroundColor: theme.primary }]}
                      >
                        <Text style={styles.linkInsertText}>{t("post.insertLink")}</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ) : null}

                {/* Live Markdown TextInput */}
                <View style={[styles.inputWrap, isExpanded && { flex: 1 }]}>
                  <MarkdownTextInput
                    ref={inputRef}
                    value={value}
                    onChangeText={handleTextChange}
                    onKeyPress={onKeyPress}
                    parser={commentMarkdownParser}
                    markdownStyle={markdownStyle}
                    placeholder={placeholderText || t("post.joinConversation")}
                    placeholderTextColor={theme.subText}
                    multiline
                    textAlignVertical={isExpanded ? "top" : "center"}
                    cursorColor={theme.primary}
                    selectionColor={theme.primary}
                    selection={forcedSelection}
                    onSelectionChange={(e) => {
                      const sel = e?.nativeEvent?.selection;
                      if (sel) selectionRef.current = sel;
                    }}
                    onFocus={() => {
                      setIsFocused(true);
                      if (gifTrayOpen) {
                        animateLayout();
                        setGifTrayOpen(false);
                      }
                    }}
                    onBlur={() => setIsFocused(false)}
                    onPaste={
                      PasteInputComponent && onPasteImages && !editingCommentId
                        ? (error, files) => {
                            const images = imageFilesFromPaste(error, files);
                            if (images.length > 0) onPasteImages(images);
                          }
                        : undefined
                    }
                    onContentSizeChange={(e) => {
                      const h = e?.nativeEvent?.contentSize?.height;
                      if (typeof h === "number") setMeasuredHeight(h);
                    }}
                    style={[
                      styles.textInput,
                      { color: theme.text },
                      isExpanded
                        ? { flex: 1, minHeight: 100 }
                        : {
                            height: Math.min(
                              MAX_COMPACT_INPUT_HEIGHT,
                              Math.max(BASE_COMPACT_INPUT_HEIGHT, measuredHeight),
                            ),
                          },
                    ]}
                  />
                </View>

                {/* Bottom Action Toolbar: Normal (GIF | Image | Aa | Anon | Send) or FormatToolbar */}
                <View style={styles.toolbarRow}>
                  {formatMode ? (
                    <FormatToolbar
                      onAction={handleFormatAction}
                      onClose={() => {
                        setLinkDraft(null);
                        setFormatMode(false);
                      }}
                    />
                  ) : (
                    <View style={styles.mainActionsLeft}>
                      {!editingCommentId ? (
                        <Pressable
                          onPress={handleToggleGifTray}
                          focusable={false}
                          hitSlop={6}
                          accessibilityRole="button"
                          accessibilityLabel={t("post.gifButton")}
                          accessibilityState={{ selected: gifTrayOpen }}
                          style={({ pressed }) => [
                            styles.toolBtn,
                            gifTrayOpen && {
                              backgroundColor: isDarkMode
                                ? "rgba(76, 175, 80, 0.22)"
                                : "rgba(49, 149, 39, 0.14)",
                            },
                            pressed && { opacity: 0.7 },
                          ]}
                        >
                          <Text
                            style={[
                              styles.gifTextIcon,
                              { color: gifTrayOpen ? theme.primary : theme.text },
                            ]}
                          >
                            GIF
                          </Text>
                        </Pressable>
                      ) : null}

                      {!editingCommentId && onPickImage ? (
                        <Pressable
                          onPress={() => {
                            if (!canAttachMore) return;
                            Haptics.selectionAsync().catch(() => {});
                            setGifTrayOpen(false);
                            onPickImage();
                          }}
                          focusable={false}
                          hitSlop={6}
                          disabled={!canAttachMore}
                          accessibilityRole="button"
                          accessibilityLabel={t("post.addImage")}
                          style={({ pressed }) => [
                            styles.toolBtn,
                            !canAttachMore && { opacity: 0.4 },
                            pressed && { opacity: 0.7 },
                          ]}
                        >
                          <Ionicons
                            name={normalizedMedia.length > 0 ? "image" : "image-outline"}
                            size={22}
                            color={normalizedMedia.length > 0 ? theme.primary : theme.text}
                          />
                        </Pressable>
                      ) : null}

                      {!editingCommentId ? (
                        <View style={[styles.toolDivider, { backgroundColor: dividerColor }]} />
                      ) : null}

                      <Pressable
                        onPress={() => {
                          Haptics.selectionAsync().catch(() => {});
                          setGifTrayOpen(false);
                          setFormatMode(true);
                          inputRef.current?.focus?.();
                        }}
                        focusable={false}
                        hitSlop={6}
                        accessibilityRole="button"
                        accessibilityLabel={t("post.textFormatting")}
                        style={({ pressed }) => [
                          styles.toolBtn,
                          pressed && { opacity: 0.7 },
                        ]}
                      >
                        <Text style={[styles.aaTextIcon, { color: theme.text }]}>Aa</Text>
                      </Pressable>

                      {onToggleAnonymous ? (
                        <Pressable
                          onPress={() => {
                            if (anonymousDisabled) return;
                            Haptics.selectionAsync().catch(() => {});
                            onToggleAnonymous();
                          }}
                          focusable={false}
                          hitSlop={6}
                          disabled={anonymousDisabled}
                          accessibilityRole="button"
                          accessibilityLabel={t("post.anonymous")}
                          accessibilityState={{ selected: isAnonymous }}
                          style={({ pressed }) => [
                            styles.toolBtn,
                            isAnonymous && {
                              backgroundColor: isDarkMode
                                ? "rgba(76, 175, 80, 0.22)"
                                : "rgba(49, 149, 39, 0.14)",
                            },
                            anonymousDisabled && { opacity: 0.4 },
                            pressed && { opacity: 0.7 },
                          ]}
                        >
                          <Ionicons
                            name={isAnonymous ? "glasses" : "glasses-outline"}
                            size={21}
                            color={isAnonymous ? theme.primary : theme.text}
                          />
                        </Pressable>
                      ) : null}
                    </View>
                  )}

                  <View style={[styles.toolDivider, { backgroundColor: dividerColor }]} />
                  {sendButton}
                </View>
              </View>
            </GlassContainer>
          </View>
        </View>

        {/* Inline GIPHY Picker Tray directly below the glass card (IMG_1676) */}
        {gifTrayOpen ? (
          <GifPickerTray
            onSelectGif={handleGifSelected}
            onClose={() => {
              animateLayout();
              setGifTrayOpen(false);
              requestAnimationFrame(() => inputRef.current?.focus?.());
            }}
          />
        ) : null}
      </View>
    );
  },
);

const styles = StyleSheet.create({
  idleOuter: {
    paddingHorizontal: 14,
    paddingBottom: 6,
    paddingTop: 4,
    width: "100%",
  },
  shadowWrap: {
    width: "100%",
  },
  idlePill: {
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  idleInner: {
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: 18,
    paddingRight: 10,
    minHeight: 48,
  },
  idleTextArea: {
    flex: 1,
    paddingVertical: 12,
    justifyContent: "center",
  },
  idlePlaceholder: {
    fontSize: 15,
  },
  idleActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  idleIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  activeRoot: {
    width: "100%",
  },
  expandedBackdrop: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
  },
  mentionWrap: {
    marginBottom: 6,
  },
  cardOuter: {
    paddingHorizontal: 12,
    width: "100%",
  },
  cardGlass: {
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  cardInner: {
    width: "100%",
  },
  grabberRow: {
    alignItems: "center",
    paddingTop: 7,
    paddingBottom: 3,
  },
  grabberPill: {
    width: 36,
    height: 4,
    borderRadius: 2,
  },
  compactHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingLeft: 16,
    paddingRight: 12,
    paddingTop: 2,
    paddingBottom: 4,
  },
  compactHeaderLeft: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    minWidth: 0,
    marginRight: 8,
  },
  contextPrefix: {
    fontSize: 13,
    marginRight: 5,
    flexShrink: 0,
  },
  contextTarget: {
    fontSize: 13.5,
    fontWeight: "700",
    flexShrink: 1,
    minWidth: 0,
  },
  miniAvatar: {
    width: 19,
    height: 19,
    borderRadius: 9.5,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 5,
    flexShrink: 0,
  },
  miniAvatarImg: {
    width: 19,
    height: 19,
  },
  miniAvatarFallback: {
    fontSize: 10,
    fontWeight: "700",
  },
  headerRightActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    flexShrink: 0,
  },
  headerIconBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  expandedHeader: {
    paddingHorizontal: 16,
    paddingTop: 4,
  },
  expandedAuthorRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  expandedAuthorLeft: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minWidth: 0,
    marginRight: 8,
  },
  expandedAvatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    justifyContent: "center",
  },
  expandedAvatarImg: {
    width: 34,
    height: 34,
  },
  avatarFallbackText: {
    fontSize: 14,
    fontWeight: "700",
  },
  expandedAuthorName: {
    fontSize: 15,
    fontWeight: "700",
    flexShrink: 1,
  },
  expandedSubLabel: {
    fontSize: 12,
  },
  expandedPostSummary: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    marginBottom: 8,
  },
  expandedPostTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: "700",
    lineHeight: 24,
  },
  expandedThumbWrap: {
    width: 68,
    height: 68,
    borderRadius: 10,
    overflow: "hidden",
    position: "relative",
  },
  expandedThumb: {
    width: 68,
    height: 68,
  },
  thumbCountBadge: {
    position: "absolute",
    right: 4,
    bottom: 4,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "rgba(0,0,0,0.65)",
    alignItems: "center",
    justifyContent: "center",
  },
  replyQuoteScroll: {
    maxHeight: 96,
    marginBottom: 8,
  },
  replyQuoteText: {
    fontSize: 14,
    lineHeight: 20,
  },
  fullPostBodyScroll: {
    maxHeight: 150,
    marginBottom: 8,
  },
  fullPostBodyText: {
    fontSize: 14,
    lineHeight: 20,
  },
  expandedDividerRow: {
    flexDirection: "row",
    alignItems: "center",
    marginVertical: 4,
  },
  dividerLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
  },
  showFullPostBtn: {
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  showFullPostText: {
    fontSize: 12.5,
    fontWeight: "600",
  },
  mediaStrip: {
    maxHeight: 78,
    marginTop: 4,
  },
  mediaStripContent: {
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 2,
    gap: 8,
  },
  mediaThumbWrap: {
    position: "relative",
  },
  mediaThumb: {
    width: 62,
    height: 62,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  gifCornerBadge: {
    position: "absolute",
    left: 4,
    bottom: 4,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 5,
    backgroundColor: "rgba(0,0,0,0.7)",
  },
  gifCornerText: {
    color: "#fff",
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 0.3,
  },
  mediaRemoveBtn: {
    position: "absolute",
    top: -5,
    right: -5,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "rgba(0,0,0,0.72)",
    alignItems: "center",
    justifyContent: "center",
  },
  linkBox: {
    marginHorizontal: 14,
    marginTop: 6,
    padding: 10,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  linkInputsRow: {
    gap: 6,
  },
  linkInput: {
    height: 36,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    paddingHorizontal: 10,
    fontSize: 13.5,
  },
  linkActionsRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: 8,
  },
  linkCancelBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  linkCancelText: {
    fontSize: 13,
    fontWeight: "600",
  },
  linkInsertBtn: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
  },
  linkInsertText: {
    color: "#fff",
    fontSize: 13,
    fontWeight: "700",
  },
  inputWrap: {
    paddingHorizontal: 16,
    paddingTop: 2,
    paddingBottom: 4,
  },
  textInput: {
    fontSize: 15.5,
    lineHeight: 21,
    paddingTop: isAndroid ? 6 : 4,
    paddingBottom: isAndroid ? 6 : 4,
    paddingHorizontal: 0,
  },
  toolbarRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: 10,
    paddingRight: 10,
    paddingTop: 4,
    paddingBottom: 10,
  },
  mainActionsLeft: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  toolBtn: {
    minWidth: 38,
    height: 36,
    paddingHorizontal: 6,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  gifTextIcon: {
    fontSize: 13,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
  aaTextIcon: {
    fontSize: 17,
    fontWeight: "600",
    letterSpacing: -0.3,
  },
  toolDivider: {
    width: StyleSheet.hairlineWidth,
    height: 20,
    marginHorizontal: 6,
  },
  sendBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
});

export default RedditCommentComposer;

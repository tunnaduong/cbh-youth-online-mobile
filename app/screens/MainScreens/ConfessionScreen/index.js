import React, { useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Dimensions,
  KeyboardAvoidingView,
  LayoutAnimation,
  PixelRatio,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  UIManager,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Application from "expo-application";
import * as ImagePicker from "expo-image-picker";
import Toast from "react-native-toast-message";
import { useTranslation } from "react-i18next";
import FloatingScreenHeader from "../../../components/FloatingScreenHeader";
import BannerWatermark from "../../../components/BannerWatermark";
import LiquidButton from "../../../components/LiquidButton";
import SortableImageStrip, { arrayMove } from "../../../components/SortableImageStrip";
import { AndroidGlassBackdrop } from "../../../components/GlassModules";
import { tint } from "../../../components/settings/SettingsUI";
import { useTheme } from "../../../contexts/ThemeContext";
import { useStatusBarStyle } from "../../../hooks/useStatusBarUpdate";
import { submitConfession } from "../../../services/api/Api";
import { getRunningUpdateInfo } from "../../../services/ota/otaService";
import { apiErrorMessage } from "../../../utils/apiMessage";
import { getDeviceModel, getDeviceName } from "../../../utils/deviceInfo";
import { openInAppBrowser } from "../../../utils/externalLink";

if (Platform.OS === "android" && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

const FACEBOOK_PAGE_URL = "https://facebook.com/cbhyouthonline";
const MAX_IMAGES = 4;
const MIN_LENGTH = 15;
const MAX_LENGTH = 5000;
const URL_PATTERN = /(?:https?:\/\/|www\.)\S+/i;

const ROSE = "#E11D48";
const AMBER = "#F59E0B";

const CATEGORIES = [
  { value: "confession", icon: "chatbox-ellipses", color: "#22C55E", labelKey: "confession.catConfession" },
  { value: "crush", icon: "heart", color: "#EC4899", labelKey: "confession.catCrush" },
  { value: "study", icon: "book", color: "#3B82F6", labelKey: "confession.catStudy" },
  { value: "question", icon: "help-circle", color: "#06B6D4", labelKey: "confession.catQuestion" },
  { value: "memory", icon: "camera", color: "#8B5CF6", labelKey: "confession.catMemory" },
  { value: "other", icon: "sparkles", color: "#64748B", labelKey: "confession.catOther" },
];

const RULE_KEYS = ["confession.rule1", "confession.rule2", "confession.rule3"];

function mimeFromUri(uri) {
  const clean = String(uri || "").split("?")[0];
  const rawExt = (clean.split(".").pop() || "jpg").toLowerCase();
  if (rawExt === "png") return { ext: "png", mime: "image/png" };
  if (rawExt === "webp") return { ext: "webp", mime: "image/webp" };
  if (rawExt === "gif") return { ext: "gif", mime: "image/gif" };
  return { ext: "jpg", mime: "image/jpeg" };
}

function collectMobileConfessionDevicePayload() {
  try {
    const c = Platform.constants || {};
    const deviceModel = getDeviceModel();
    const deviceName = getDeviceName();
    const brandModel =
      Platform.OS === "android"
        ? [c.Brand || c.Manufacturer, c.Model || deviceModel].filter(Boolean).join(" ")
        : c.systemName || deviceModel;

    let otaInfo = null;
    let otaLabel = "embedded";
    try {
      const running = getRunningUpdateInfo();
      otaInfo = {
        is_ota_active: Boolean(running?.isOtaActive),
        active_build: running?.activeBuildNumber || null,
        channel: running?.activeChannel || running?.channel || null,
        update_id: running?.updateId || null,
        runtime_version: running?.runtimeVersion || null,
      };
      if (running?.isOtaActive && running?.activeBuildNumber) {
        otaLabel = `Build ${running.activeBuildNumber} (${running.activeChannel || "ota"})`;
      }
    } catch {}

    const win = Dimensions.get("window");
    const scr = Dimensions.get("screen");
    let timezone = null;
    let locale = null;
    try {
      const resolved = Intl.DateTimeFormat().resolvedOptions();
      timezone = resolved?.timeZone || null;
      locale = resolved?.locale || null;
    } catch {}

    const appVersion = Application.nativeApplicationVersion || null;
    const nativeBuild = Application.nativeBuildVersion || null;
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
      platform: Platform.OS,
      os_version: String(Platform.Version),
      brand: c.Brand || null,
      manufacturer: c.Manufacturer || null,
      model: c.Model || deviceModel,
      device_name: deviceName,
      system_name: c.systemName || null,
      is_pad: Boolean(Platform.isPad),
      is_tv: Boolean(Platform.isTV),
      app_version: appVersion,
      native_build: nativeBuild,
      application_id: Application.applicationId || null,
      ota: otaInfo,
      window: { width: Math.round(win.width), height: Math.round(win.height) },
      screen: { width: Math.round(scr.width), height: Math.round(scr.height) },
      pixel_ratio: PixelRatio.get(),
      font_scale: PixelRatio.getFontScale(),
      timezone,
      locale,
    };

    return { deviceInfo, clientMeta };
  } catch {
    return { deviceInfo: `${Platform.OS} ${Platform.Version}`, clientMeta: { platform: Platform.OS } };
  }
}

export default function ConfessionScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const scrollY = useRef(new Animated.Value(0)).current;
  const scrollRef = useRef(null);
  const { theme, isDarkMode } = useTheme();
  const { t } = useTranslation();

  useStatusBarStyle(isDarkMode ? "light-content" : "dark-content", "transparent");

  const [agreement, setAgreement] = useState(null); // null | "agree" | "disagree"
  const [category, setCategory] = useState("confession");
  const [content, setContent] = useState("");
  const [authorAlias, setAuthorAlias] = useState("");
  const [images, setImages] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [isDraggingImage, setIsDraggingImage] = useState(false);

  const isAgreed = agreement === "agree";
  const hasLinkWarning = URL_PATTERN.test(content);
  const inputBg = isDarkMode ? "#2A2A2A" : "#F3F4F6";
  const cardBorder = isDarkMode ? "#282B34" : theme.border;
  const selectedBg = isDarkMode ? "#1f3320" : "#EEF7ED";

  const handleBack = () => {
    if (submitted || (!content.trim() && images.length === 0 && !authorAlias.trim())) {
      navigation.goBack();
      return;
    }
    Alert.alert(t("confession.discardTitle"), t("confession.discardMessage"), [
      { text: t("confession.keepEditing"), style: "cancel" },
      { text: t("confession.discard"), style: "destructive", onPress: () => navigation.goBack() },
    ]);
  };

  const selectAgreement = (value) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setAgreement(value);
  };

  const pickImages = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsMultipleSelection: true,
        selectionLimit: MAX_IMAGES - images.length,
        quality: 0.75,
      });
      if (!result.canceled && result.assets?.length) {
        setImages((prev) => [...prev, ...result.assets.map((a) => a.uri)].slice(0, MAX_IMAGES));
      }
    } catch {
      Toast.show({ type: "error", text1: t("common.error"), text2: t("confession.imagePickError") });
    }
  };

  const handleSubmit = async () => {
    if (!isAgreed) {
      Toast.show({ type: "error", text1: t("confession.mustAgreeToast") });
      return;
    }

    const trimmed = content.trim();
    if (trimmed.length < MIN_LENGTH) {
      Toast.show({
        type: "error",
        text1: t("confession.tooShort", { min: MIN_LENGTH }),
      });
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("agreed_rules", "1");
      formData.append("category", category);
      formData.append("content", trimmed);
      formData.append("platform", Platform.OS === "ios" ? "ios" : "android");
      const { deviceInfo, clientMeta } = collectMobileConfessionDevicePayload();
      if (deviceInfo) {
        formData.append("device_info", deviceInfo);
      }
      if (clientMeta) {
        formData.append("client_meta", JSON.stringify(clientMeta));
      }
      if (authorAlias.trim()) {
        formData.append("author_alias", authorAlias.trim());
      }
      images.forEach((uri, idx) => {
        const { ext, mime } = mimeFromUri(uri);
        formData.append("images[]", {
          uri,
          name: `cfs_${Date.now()}_${idx}.${ext}`,
          type: mime,
        });
      });

      await submitConfession(formData);
      Toast.show({
        type: "success",
        text1: t("confession.successToast"),
        text2: t("confession.successToastDesc"),
      });
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      setSubmitted(true);
      scrollRef.current?.scrollTo?.({ y: 0, animated: true });
    } catch (err) {
      const text2 =
        err?.response?.status === 429
          ? t("confession.rateLimited")
          : apiErrorMessage(err, t("confession.submitError"));
      Toast.show({
        type: "error",
        text1: t("common.error"),
        text2,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendAnother = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setContent("");
    setAuthorAlias("");
    setImages([]);
    setCategory("confession");
    setSubmitted(false);
  };

  const openFacebookPage = () => {
    openInAppBrowser(FACEBOOK_PAGE_URL, theme);
  };

  const canSubmit = isAgreed && content.trim().length >= MIN_LENGTH && !submitting;

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <FloatingScreenHeader
        title={t("confession.title")}
        onBack={handleBack}
        scrollY={scrollY}
        right={
          !submitted && isAgreed ? (
            <LiquidButton
              size={44}
              scrollY={scrollY}
              onPress={handleSubmit}
              disabled={!canSubmit}
              accessibilityLabel={t("confession.submit")}
              style={styles.headerActionButton}
            >
              {submitting ? (
                <ActivityIndicator size="small" color={theme.primary} />
              ) : (
                <Text
                  style={[
                    styles.headerAction,
                    { color: canSubmit ? theme.primary : theme.subText },
                  ]}
                >
                  {t("confession.sendShort")}
                </Text>
              )}
            </LiquidButton>
          ) : null
        }
      />

      <AndroidGlassBackdrop style={{ flex: 1 }}>
        <LinearGradient
          colors={
            isDarkMode
              ? ["rgba(20, 83, 45, 0.40)", "rgba(15, 23, 42, 0)"]
              : ["#E8F8EA", "rgba(240, 253, 244, 0.35)", "transparent"]
          }
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: insets.top + 140,
            zIndex: 0,
          }}
          pointerEvents="none"
        />

        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <Animated.ScrollView
            ref={scrollRef}
            scrollEnabled={!isDraggingImage}
            scrollEventThrottle={16}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            onScroll={Animated.event(
              [{ nativeEvent: { contentOffset: { y: scrollY } } }],
              { useNativeDriver: false }
            )}
            contentContainerStyle={{
              padding: 16,
              paddingTop: 64 + insets.top,
              paddingBottom: insets.bottom + 32,
            }}
          >
            {submitted ? (
              <View
                style={[
                  styles.card,
                  styles.successCard,
                  { backgroundColor: theme.surface, borderColor: cardBorder },
                ]}
              >
                <View style={[styles.successIconWrap, { backgroundColor: selectedBg }]}>
                  <Ionicons name="checkmark-circle" size={44} color={theme.primary} />
                </View>
                <Text style={[styles.successTitle, { color: theme.text }]}>
                  {t("confession.successTitle")}
                </Text>
                <Text style={[styles.successBody, { color: theme.subText }]}>
                  {t("confession.successBody")}
                </Text>

                <TouchableOpacity
                  onPress={handleSendAnother}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  style={[styles.primaryButton, { backgroundColor: theme.primary, width: "100%" }]}
                >
                  <Text style={styles.primaryButtonText}>{t("confession.sendAnother")}</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={openFacebookPage}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  style={[
                    styles.outlineButton,
                    { borderColor: cardBorder, backgroundColor: theme.background, width: "100%" },
                  ]}
                >
                  <Ionicons name="logo-facebook" size={18} color="#1877F2" />
                  <Text style={[styles.outlineButtonText, { color: theme.text }]}>
                    {t("confession.openFanpage")}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => navigation.goBack()}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  style={styles.textLinkButton}
                >
                  <Text style={[styles.textLinkLabel, { color: theme.primary }]}>
                    {t("confession.backDone")}
                  </Text>
                </TouchableOpacity>
              </View>
            ) : (
              <>
                {/* Hero Banner */}
                <LinearGradient
                  colors={isDarkMode ? ["#2B121B", "#1A1217"] : ["#FFF1F2", "#FFE4E6"]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={[
                    styles.heroCard,
                    { borderColor: isDarkMode ? "#4A1D2D" : "#FECDD3" },
                  ]}
                >
                  <BannerWatermark icon="heart-outline" color={ROSE} size={126} />
                  <View style={[styles.heroIcon, { backgroundColor: tint(ROSE, isDarkMode) }]}>
                    <Ionicons name="mail" size={26} color={ROSE} />
                  </View>
                  <View style={{ flex: 1, zIndex: 1, marginLeft: 14 }}>
                    <View style={styles.heroBadgeRow}>
                      <View
                        style={[
                          styles.anonBadge,
                          { backgroundColor: isDarkMode ? "rgba(76, 175, 80, 0.22)" : "#E3F8E0" },
                        ]}
                      >
                        <Ionicons name="lock-closed" size={12} color={theme.primary} />
                        <Text style={[styles.anonBadgeText, { color: theme.primary }]}>
                          {t("confession.anonymousBadge")}
                        </Text>
                      </View>
                    </View>
                    <Text
                      style={[
                        styles.heroTitle,
                        { color: isDarkMode ? "#F9FAFB" : "#1F2937" },
                      ]}
                    >
                      {t("confession.heroTitle")}
                    </Text>
                    <Text
                      style={[
                        styles.heroSubtitle,
                        { color: isDarkMode ? "#D1D5DB" : "#4B5563" },
                      ]}
                    >
                      {t("confession.heroSubtitle")}
                    </Text>
                    <TouchableOpacity
                      onPress={openFacebookPage}
                      activeOpacity={0.7}
                      accessibilityRole="button"
                      style={[
                        styles.fanpageChip,
                        {
                          backgroundColor: isDarkMode ? "rgba(255,255,255,0.08)" : "#FFFFFF",
                          borderColor: isDarkMode ? "rgba(255,255,255,0.14)" : "#E5E7EB",
                        },
                      ]}
                    >
                      <Ionicons name="logo-facebook" size={14} color="#1877F2" />
                      <Text
                        style={[styles.fanpageChipText, { color: theme.text }]}
                        numberOfLines={1}
                      >
                        {t("confession.fanpageChip")}
                      </Text>
                      <Ionicons name="open-outline" size={13} color={theme.subText} />
                    </TouchableOpacity>
                  </View>
                </LinearGradient>

                {/* Rules Card */}
                <View
                  style={[
                    styles.card,
                    { backgroundColor: theme.surface, borderColor: cardBorder },
                  ]}
                >
                  <View style={styles.cardHeaderRow}>
                    <Ionicons name="shield-checkmark-outline" size={18} color={theme.primary} />
                    <Text style={[styles.cardTitle, { color: theme.text }]}>
                      {t("confession.rulesTitle")}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.rulesBox,
                      { backgroundColor: theme.background, borderColor: cardBorder },
                    ]}
                  >
                    {RULE_KEYS.map((key, idx) => (
                      <View
                        key={key}
                        style={[styles.ruleRow, idx > 0 && { marginTop: 10 }]}
                      >
                        <View style={[styles.ruleNum, { backgroundColor: theme.primary }]}>
                          <Text style={styles.ruleNumText}>{idx + 1}</Text>
                        </View>
                        <Text style={[styles.ruleText, { color: theme.text }]}>
                          {t(key)}
                        </Text>
                      </View>
                    ))}
                  </View>

                  <Text style={styles.requiredHint}>{t("confession.requiredHint")}</Text>
                </View>

                {/* Rule Agreement Gate */}
                <View
                  style={[
                    styles.card,
                    { backgroundColor: theme.surface, borderColor: cardBorder },
                  ]}
                >
                  <Text style={[styles.questionTitle, { color: theme.text }]}>
                    {t("confession.agreeQuestion")}{" "}
                    <Text style={{ color: "#FF3B30" }}>*</Text>
                  </Text>

                  <View style={styles.radioStack}>
                    {[
                      {
                        value: "agree",
                        labelKey: "confession.agree",
                        hintKey: "confession.agreeHint",
                      },
                      {
                        value: "disagree",
                        labelKey: "confession.disagree",
                        hintKey: "confession.disagreeHint",
                      },
                    ].map((opt) => {
                      const active = agreement === opt.value;
                      const activeColor = opt.value === "agree" ? theme.primary : "#FF3B30";
                      const activeBg =
                        opt.value === "agree"
                          ? selectedBg
                          : isDarkMode
                            ? "rgba(255, 59, 48, 0.14)"
                            : "#FEF2F2";

                      return (
                        <TouchableOpacity
                          key={opt.value}
                          onPress={() => selectAgreement(opt.value)}
                          activeOpacity={0.7}
                          accessibilityRole="radio"
                          accessibilityState={{ checked: active }}
                          style={[
                            styles.radioCard,
                            {
                              borderColor: active ? activeColor : cardBorder,
                              borderWidth: active ? 1.5 : StyleSheet.hairlineWidth,
                              backgroundColor: active ? activeBg : theme.background,
                            },
                          ]}
                        >
                          <Ionicons
                            name={active ? "radio-button-on" : "radio-button-off"}
                            size={22}
                            color={active ? activeColor : theme.subText}
                          />
                          <View style={{ flex: 1, marginLeft: 10 }}>
                            <Text style={[styles.radioLabel, { color: theme.text }]}>
                              {t(opt.labelKey)}
                            </Text>
                            <Text style={[styles.radioHint, { color: theme.subText }]}>
                              {t(opt.hintKey)}
                            </Text>
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  {agreement === "disagree" && (
                    <View
                      style={[
                        styles.warningBanner,
                        {
                          backgroundColor: isDarkMode ? "rgba(245, 158, 11, 0.14)" : "#FFFBEB",
                          borderColor: isDarkMode ? "rgba(245, 158, 11, 0.35)" : "#FDE68A",
                        },
                      ]}
                    >
                      <Ionicons name="warning-outline" size={18} color={AMBER} />
                      <Text
                        style={[
                          styles.warningText,
                          { color: isDarkMode ? "#FCD34D" : "#92400E" },
                        ]}
                      >
                        {t("confession.disagreeNotice")}
                      </Text>
                    </View>
                  )}
                </View>

                {/* Confession Form (unlocked after agreeing) */}
                {isAgreed && (
                  <>
                    {/* Category */}
                    <View
                      style={[
                        styles.card,
                        { backgroundColor: theme.surface, borderColor: cardBorder },
                      ]}
                    >
                      <Text style={[styles.sectionHeading, { color: theme.text }]}>
                        {t("confession.categoryLabel")}
                      </Text>
                      <Text style={[styles.sectionSub, { color: theme.subText }]}>
                        {t("confession.categoryHint")}
                      </Text>
                      <View style={styles.chipWrap}>
                        {CATEGORIES.map((cat) => {
                          const active = category === cat.value;
                          return (
                            <TouchableOpacity
                              key={cat.value}
                              onPress={() => setCategory(cat.value)}
                              activeOpacity={0.7}
                              accessibilityRole="button"
                              accessibilityState={{ selected: active }}
                              style={[
                                styles.catChip,
                                {
                                  backgroundColor: active
                                    ? tint(cat.color, isDarkMode)
                                    : theme.iconBackground,
                                  borderColor: active ? cat.color : "transparent",
                                  borderWidth: 1.5,
                                },
                              ]}
                            >
                              <Ionicons
                                name={cat.icon}
                                size={15}
                                color={active ? cat.color : theme.subText}
                              />
                              <Text
                                style={[
                                  styles.catChipText,
                                  { color: active ? theme.text : theme.subText },
                                ]}
                              >
                                {t(cat.labelKey)}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    </View>

                    {/* Content + Optional Images */}
                    <View
                      style={[
                        styles.card,
                        { backgroundColor: theme.surface, borderColor: cardBorder },
                      ]}
                    >
                      <Text style={[styles.sectionHeading, { color: theme.text }]}>
                        {t("confession.contentLabel")}{" "}
                        <Text style={{ color: "#FF3B30" }}>*</Text>
                      </Text>
                      <TextInput
                        value={content}
                        onChangeText={setContent}
                        placeholder={t("confession.contentPlaceholder")}
                        placeholderTextColor={theme.subText}
                        multiline
                        maxLength={MAX_LENGTH}
                        textAlignVertical="top"
                        style={[
                          styles.textArea,
                          { backgroundColor: inputBg, color: theme.text },
                        ]}
                      />
                      <Text style={[styles.counter, { color: theme.subText }]}>
                        {content.length}/{MAX_LENGTH}
                      </Text>

                      {hasLinkWarning && (
                        <View
                          style={[
                            styles.warningBanner,
                            {
                              marginTop: 8,
                              backgroundColor: isDarkMode ? "rgba(245, 158, 11, 0.14)" : "#FFFBEB",
                              borderColor: isDarkMode ? "rgba(245, 158, 11, 0.35)" : "#FDE68A",
                            },
                          ]}
                        >
                          <Ionicons name="link-outline" size={18} color={AMBER} />
                          <Text
                            style={[
                              styles.warningText,
                              { color: isDarkMode ? "#FCD34D" : "#92400E" },
                            ]}
                          >
                            {t("confession.linkWarning")}
                          </Text>
                        </View>
                      )}

                      <View
                        style={[
                          styles.divider,
                          { backgroundColor: cardBorder },
                        ]}
                      />

                      <Text style={[styles.sectionHeading, { color: theme.text }]}>
                        {t("confession.imagesLabel", { max: MAX_IMAGES })}
                      </Text>
                      <Text style={[styles.sectionSub, { color: theme.subText }]}>
                        {t("confession.imagesHint")}
                      </Text>

                      <SortableImageStrip
                        images={images}
                        onReorder={(fromIndex, toIndex) =>
                          setImages((prev) => arrayMove(prev, fromIndex, toIndex))
                        }
                        onRemove={(idx) =>
                          setImages((prev) => prev.filter((_, i) => i !== idx))
                        }
                        onDragStateChange={setIsDraggingImage}
                        disabled={submitting}
                        tileSize={76}
                        gap={8}
                        borderRadius={14}
                        contentContainerStyle={{ paddingHorizontal: 0 }}
                        hintStyle={{ paddingHorizontal: 0 }}
                        hintText={t("createPost.dragToReorderImages")}
                        trailingContent={
                          !submitting && images.length < MAX_IMAGES ? (
                            <TouchableOpacity
                              onPress={pickImages}
                              style={[styles.addImage, { borderColor: theme.border }]}
                              activeOpacity={0.7}
                              accessibilityRole="button"
                              accessibilityLabel={t("confession.addImage")}
                            >
                              <Ionicons name="image-outline" size={22} color={theme.subText} />
                              <Text
                                style={{
                                  color: theme.subText,
                                  fontSize: 11,
                                  marginTop: 4,
                                  fontWeight: "600",
                                }}
                              >
                                {t("confession.addImage")}
                              </Text>
                            </TouchableOpacity>
                          ) : null
                        }
                      />
                    </View>

                    {/* Optional Alias */}
                    <View
                      style={[
                        styles.card,
                        { backgroundColor: theme.surface, borderColor: cardBorder },
                      ]}
                    >
                      <Text style={[styles.sectionHeading, { color: theme.text }]}>
                        {t("confession.aliasLabel")}
                      </Text>
                      <TextInput
                        value={authorAlias}
                        onChangeText={setAuthorAlias}
                        placeholder={t("confession.aliasPlaceholder")}
                        placeholderTextColor={theme.subText}
                        maxLength={120}
                        style={[
                          styles.input,
                          { backgroundColor: inputBg, color: theme.text },
                        ]}
                      />
                      <Text style={[styles.aliasHint, { color: theme.subText }]}>
                        {t("confession.aliasHint")}
                      </Text>
                    </View>

                    {/* Privacy note + Submit */}
                    <View style={styles.privacyNoteRow}>
                      <Ionicons name="shield-checkmark" size={16} color={theme.primary} />
                      <Text style={[styles.privacyNoteText, { color: theme.subText }]}>
                        {t("confession.privacyNote")}
                      </Text>
                    </View>

                    <TouchableOpacity
                      onPress={handleSubmit}
                      disabled={!canSubmit}
                      activeOpacity={0.85}
                      accessibilityRole="button"
                      style={[
                        styles.primaryButton,
                        {
                          backgroundColor: theme.primary,
                          opacity: canSubmit ? 1 : 0.6,
                        },
                      ]}
                    >
                      {submitting ? (
                        <ActivityIndicator color="#fff" size="small" />
                      ) : (
                        <View style={styles.submitInner}>
                          <Ionicons name="send" size={17} color="#fff" />
                          <Text style={styles.primaryButtonText}>
                            {t("confession.submit")}
                          </Text>
                        </View>
                      )}
                    </TouchableOpacity>
                  </>
                )}
              </>
            )}
          </Animated.ScrollView>
        </KeyboardAvoidingView>
      </AndroidGlassBackdrop>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  headerActionButton: { width: "auto", minWidth: 64, paddingHorizontal: 14 },
  headerAction: { fontSize: 15, fontWeight: "700" },
  heroCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    marginBottom: 14,
    overflow: "hidden",
  },
  heroIcon: {
    width: 50,
    height: 50,
    borderRadius: 25,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 1,
    marginTop: 2,
  },
  heroBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 6,
  },
  anonBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
  },
  anonBadgeText: { fontSize: 11, fontWeight: "700" },
  heroTitle: { fontSize: 19, fontWeight: "800", marginBottom: 4 },
  heroSubtitle: { fontSize: 13, lineHeight: 19 },
  fanpageChip: {
    marginTop: 10,
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  fanpageChipText: { fontSize: 12, fontWeight: "600", flexShrink: 1 },
  card: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    marginBottom: 14,
  },
  cardHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 12,
  },
  cardTitle: { fontSize: 16, fontWeight: "700", flex: 1 },
  rulesBox: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
  },
  ruleRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  ruleNum: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  ruleNumText: { color: "#fff", fontSize: 11, fontWeight: "700" },
  ruleText: { flex: 1, fontSize: 13, lineHeight: 19 },
  requiredHint: {
    marginTop: 10,
    fontSize: 12,
    color: "#FF3B30",
  },
  questionTitle: { fontSize: 16, fontWeight: "700", marginBottom: 12 },
  radioStack: { gap: 10 },
  radioCard: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 14,
    padding: 13,
  },
  radioLabel: { fontSize: 15, fontWeight: "600" },
  radioHint: { fontSize: 12, marginTop: 2 },
  warningBanner: {
    marginTop: 12,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
  },
  warningText: { flex: 1, fontSize: 12.5, lineHeight: 18 },
  sectionHeading: { fontSize: 15, fontWeight: "700", marginBottom: 4 },
  sectionSub: { fontSize: 12.5, lineHeight: 18, marginBottom: 12 },
  chipWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  catChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  catChipText: { fontSize: 13, fontWeight: "600" },
  textArea: {
    marginTop: 6,
    minHeight: 140,
    borderRadius: 12,
    padding: 14,
    fontSize: 15,
    lineHeight: 22,
  },
  counter: { fontSize: 11, textAlign: "right", marginTop: 4 },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 16,
  },
  addImage: {
    width: 76,
    height: 76,
    borderRadius: 14,
    borderWidth: 1.5,
    borderStyle: "dashed",
    alignItems: "center",
    justifyContent: "center",
  },
  input: {
    marginTop: 6,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === "ios" ? 13 : 10,
    fontSize: 15,
  },
  aliasHint: { fontSize: 12, lineHeight: 17, marginTop: 8 },
  privacyNoteRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 4,
    marginBottom: 14,
  },
  privacyNoteText: { flex: 1, fontSize: 12.5, lineHeight: 17 },
  primaryButton: {
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  submitInner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  primaryButtonText: { color: "#fff", fontSize: 15, fontWeight: "700" },
  outlineButton: {
    marginTop: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 13,
    paddingHorizontal: 16,
  },
  outlineButtonText: { fontSize: 15, fontWeight: "600" },
  textLinkButton: { padding: 12, marginTop: 4 },
  textLinkLabel: { fontSize: 14, fontWeight: "600" },
  successCard: {
    alignItems: "center",
    paddingVertical: 28,
    paddingHorizontal: 20,
  },
  successIconWrap: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  successTitle: {
    fontSize: 20,
    fontWeight: "700",
    textAlign: "center",
    marginBottom: 8,
  },
  successBody: {
    fontSize: 14,
    lineHeight: 21,
    textAlign: "center",
    marginBottom: 22,
  },
});

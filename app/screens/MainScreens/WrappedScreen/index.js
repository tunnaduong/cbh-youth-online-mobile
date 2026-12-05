import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  useWindowDimensions,
  Platform,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Defs, RadialGradient, Stop, Rect } from "react-native-svg";
import { captureRef } from "react-native-view-shot";
import * as Sharing from "expo-sharing";
import * as MediaLibrary from "expo-media-library";
import * as FileSystem from "expo-file-system/legacy";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import Toast from "react-native-toast-message";
import { useTranslation } from "react-i18next";
import { getWrappedStats, isRequestCanceled } from "../../../services/api/Api";
import { getWrappedYear, isWrappedSeason } from "../../../utils/wrappedSeason";
import { useStatusBarStyle } from "../../../hooks/useStatusBarUpdate";
import WrappedCard from "./WrappedCard";
import { buildWrappedSlides, SLIDE_GLOW_COLORS } from "./wrappedUtils";

const STORY_DURATION_MS = 7000;
const WRAPPED_WEB_URL = "https://cbh.onl/wrapped";

export default function WrappedScreen({ navigation, route }) {
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const { t } = useTranslation();
  useStatusBarStyle("light-content", "#07070A");

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [mode, setMode] = useState("community");
  const [slideIndex, setSlideIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [viewMode, setViewMode] = useState("story"); // "story" | "grid"
  const [sharing, setSharing] = useState(false);
  const [saving, setSaving] = useState(false);

  const cardRef = useRef(null);
  const abortControllerRef = useRef(null);
  const hasAutoPickedMode = useRef(false);

  const { cardWidth, cardHeight, controlsWidth } = useMemo(() => {
    const availW = Math.min(screenWidth - 28, 420);
    const availH = Math.max(360, screenHeight - insets.top - insets.bottom - 184);
    const w = Math.floor(Math.min(availW, (availH * 9) / 16));
    const clampedW = Math.max(210, w);
    const clampedH = Math.round((clampedW * 16) / 9);
    return {
      cardWidth: clampedW,
      cardHeight: clampedH,
      controlsWidth: Math.max(clampedW, Math.min(screenWidth - 28, 380)),
    };
  }, [screenWidth, screenHeight, insets.top, insets.bottom]);

  const { gridCardWidth, gridCardHeight } = useMemo(() => {
    const gw = Math.floor((Math.min(screenWidth, 540) - 44) / 2);
    return {
      gridCardWidth: gw,
      gridCardHeight: Math.round((gw * 16) / 9),
    };
  }, [screenWidth]);

  const requestedYear = Number(route?.params?.year);
  const wrappedYear = Number.isFinite(requestedYear) && requestedYear >= 2024 ? requestedYear : getWrappedYear();
  const isAvailable = isWrappedSeason() || (Number.isFinite(requestedYear) && requestedYear >= 2024);

  const loadWrapped = useCallback(async () => {
    if (!isAvailable) {
      setLoading(false);
      return;
    }
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setLoading(true);
    setError(null);
    try {
      const res = await getWrappedStats(wrappedYear, { signal: controller.signal });
      if (controller.signal.aborted) return;

      const payload = res?.data;
      setData(payload);

      if (!hasAutoPickedMode.current) {
        hasAutoPickedMode.current = true;
        if (payload?.authenticated && payload?.personal?.has_activity) {
          setMode("personal");
        } else {
          setMode("community");
        }
      }
    } catch (err) {
      if (isRequestCanceled(err) || controller.signal.aborted) return;
      console.warn("[WrappedScreen] fetch failed:", err?.message || err);
      setError(
        t("wrapped.loadError", {
          year: wrappedYear,
          defaultValue: `Không thể tải dữ liệu CBH Wrapped ${wrappedYear}. Vui lòng thử lại.`,
        })
      );
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [t]);

  useEffect(() => {
    loadWrapped();
    return () => {
      abortControllerRef.current?.abort();
    };
  }, [loadWrapped]);

  const slides = useMemo(() => buildWrappedSlides(data, mode, t), [data, mode, t]);
  const activeSlide = slides[slideIndex] || slides[0] || null;

  const handleModeChange = (nextMode) => {
    if (nextMode === mode) return;
    Haptics.selectionAsync().catch(() => {});
    setMode(nextMode);
    setSlideIndex(0);
    setPaused(false);
  };

  const goNext = useCallback(() => {
    if (slides.length === 0) return;
    Haptics.selectionAsync().catch(() => {});
    setSlideIndex((prev) => (prev + 1) % slides.length);
  }, [slides.length]);

  const goPrev = useCallback(() => {
    if (slides.length === 0) return;
    Haptics.selectionAsync().catch(() => {});
    setSlideIndex((prev) => (prev - 1 + slides.length) % slides.length);
  }, [slides.length]);

  useEffect(() => {
    if (
      loading ||
      error ||
      viewMode !== "story" ||
      paused ||
      sharing ||
      saving ||
      slides.length <= 1
    ) {
      return;
    }

    const timer = setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % slides.length);
    }, STORY_DURATION_MS);

    return () => clearInterval(timer);
  }, [loading, error, viewMode, paused, sharing, saving, slides.length]);

  const captureCardPng = async () => {
    if (!cardRef.current) {
      throw new Error("CARD_NOT_READY");
    }
    return captureRef(cardRef, {
      format: "png",
      quality: 1,
      result: "tmpfile",
      width: 1080,
      height: 1920,
    });
  };

  const handleShareScreenshot = async () => {
    if (!activeSlide || sharing || saving) return;
    setPaused(true);
    setSharing(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});

    let capturedUri = null;
    try {
      const available = await Sharing.isAvailableAsync();
      if (!available) {
        Toast.show({
          type: "error",
          text1: t("wrapped.shareUnavailable", {
            defaultValue: "Thiết bị này không hỗ trợ chia sẻ tệp.",
          }),
        });
        return;
      }

      capturedUri = await captureCardPng();
      await Sharing.shareAsync(capturedUri, {
        mimeType: "image/png",
        UTI: "public.png",
        dialogTitle: t("wrapped.shareDialogTitle", {
          year: wrappedYear,
          defaultValue: `Chia sẻ CBH Wrapped ${wrappedYear} lên Facebook, Instagram...`,
        }),
      });
    } catch (err) {
      console.warn("[WrappedScreen] share failed:", err?.message || err);
      Toast.show({
        type: "error",
        text1: t("wrapped.shareError", {
          defaultValue: "Không thể chia sẻ ảnh thẻ lúc này.",
        }),
      });
    } finally {
      setSharing(false);
      if (capturedUri && Platform.OS !== "web") {
        FileSystem.deleteAsync(capturedUri, { idempotent: true }).catch(() => {});
      }
    }
  };

  const handleSaveToGallery = async () => {
    if (!activeSlide || saving || sharing) return;
    setPaused(true);
    setSaving(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});

    let capturedUri = null;
    try {
      const { status } = await MediaLibrary.requestPermissionsAsync(true);
      if (status !== "granted") {
        Toast.show({
          type: "error",
          text1: t("wrapped.permissionDenied", {
            defaultValue: "Vui lòng cấp quyền lưu ảnh vào Thư viện.",
          }),
        });
        return;
      }

      capturedUri = await captureCardPng();
      const asset = await MediaLibrary.createAssetAsync(capturedUri);

      try {
        const albumName = "CBH Online";
        const existingAlbum = await MediaLibrary.getAlbumAsync(albumName);
        if (existingAlbum) {
          await MediaLibrary.addAssetsToAlbumAsync([asset], existingAlbum, false);
        } else {
          await MediaLibrary.createAlbumAsync(albumName, asset, false);
        }
      } catch {
        // Asset is already saved in the library even if album grouping fails
      }

      Toast.show({
        type: "success",
        text1: t("wrapped.savedSuccess", {
          year: wrappedYear,
          defaultValue: `Đã lưu ảnh Wrapped ${wrappedYear} vào thư viện!`,
        }),
      });
    } catch (err) {
      console.warn("[WrappedScreen] save failed:", err?.message || err);
      Toast.show({
        type: "error",
        text1: t("wrapped.saveError", {
          defaultValue: "Không thể lưu ảnh lúc này.",
        }),
      });
    } finally {
      setSaving(false);
      if (capturedUri && Platform.OS !== "web") {
        FileSystem.deleteAsync(capturedUri, { idempotent: true }).catch(() => {});
      }
    }
  };

  const handleCopyLink = async () => {
    try {
      await Clipboard.setStringAsync(WRAPPED_WEB_URL);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      Toast.show({
        type: "success",
        text1: t("wrapped.linkCopied", {
          defaultValue: "Đã sao chép liên kết cbh.onl/wrapped",
        }),
      });
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleOpenPost = useCallback(
    (postId) => {
      if (!postId) return;
      setPaused(true);
      navigation.push("PostScreen", { postId, item: null });
    },
    [navigation]
  );

  const glowColor = activeSlide
    ? SLIDE_GLOW_COLORS[activeSlide.theme] || "#2563EB"
    : "#2563EB";

  const hasPersonal = Boolean(data?.authenticated && data?.personal);
  const glowHeight = Math.round(screenHeight * 0.55);

  return (
    <View
      style={[
        styles.root,
        { paddingTop: insets.top + 8, paddingBottom: Math.max(insets.bottom, 12) },
      ]}
    >
      {/* Smooth Radial Ambient Background Glow (no hard edges) */}
      <View
        pointerEvents="none"
        style={[styles.ambientGlowWrap, { width: screenWidth, height: glowHeight }]}
      >
        <Svg width={screenWidth} height={glowHeight}>
          <Defs>
            <RadialGradient id="screen-ambient-glow" cx="50%" cy="18%" r="72%">
              <Stop offset="0%" stopColor={glowColor} stopOpacity="0.28" />
              <Stop offset="55%" stopColor={glowColor} stopOpacity="0.1" />
              <Stop offset="100%" stopColor="#07070A" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width={screenWidth} height={glowHeight} fill="url(#screen-ambient-glow)" />
        </Svg>
      </View>

      {/* Top Header */}
      <View style={styles.headerRow}>
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => navigation.goBack()}
          style={styles.circleBtn}
          accessibilityLabel={t("common.back", { defaultValue: "Quay lại" })}
        >
          <Ionicons name="close" size={20} color="#FFFFFF" />
        </TouchableOpacity>

        {hasPersonal ? (
          <View style={styles.modePill}>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => handleModeChange("personal")}
              style={[styles.modeTab, mode === "personal" && styles.modeTabActive]}
            >
              <Text
                style={[styles.modeTabText, mode === "personal" && styles.modeTabTextActive]}
              >
                {t("wrapped.personalTab", { defaultValue: "Của tôi" })}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => handleModeChange("community")}
              style={[styles.modeTab, mode === "community" && styles.modeTabActive]}
            >
              <Text
                style={[styles.modeTabText, mode === "community" && styles.modeTabTextActive]}
              >
                {t("wrapped.communityTab", { defaultValue: "Cộng đồng" })}
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.titleChip}>
            <Ionicons name="sparkles" size={14} color="#6EE7B7" />
            <Text style={styles.titleChipText}>CBH Wrapped {wrappedYear}</Text>
          </View>
        )}

        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => setViewMode((v) => (v === "story" ? "grid" : "story"))}
          style={styles.circleBtn}
          accessibilityLabel={t("wrapped.allCards", { defaultValue: "Xem tất cả thẻ" })}
        >
          <Ionicons
            name={viewMode === "story" ? "grid-outline" : "albums-outline"}
            size={18}
            color="#FFFFFF"
          />
        </TouchableOpacity>
      </View>

      {/* Main Content */}
      {!isAvailable ? (
        <View style={styles.centerState}>
          <Ionicons name="sparkles-outline" size={44} color="#6EE7B7" />
          <Text style={styles.errorText}>
            {t("wrapped.offSeason", {
              defaultValue: "CBH Wrapped sẽ mở lại vào tháng 12 hằng năm.",
            })}
          </Text>
          <TouchableOpacity
            style={styles.retryBtn}
            onPress={() => navigation.goBack()}
            activeOpacity={0.8}
          >
            <Text style={styles.retryBtnText}>{t("common.back", { defaultValue: "Quay lại" })}</Text>
          </TouchableOpacity>
        </View>
      ) : loading ? (
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color="#34D399" />
          <Text style={styles.loadingText}>
            {t("wrapped.loading", { year: wrappedYear, defaultValue: `Đang tổng hợp dữ liệu ${wrappedYear}...` })}
          </Text>
        </View>
      ) : error ? (
        <View style={styles.centerState}>
          <Ionicons name="sparkles-outline" size={42} color="#34D399" />
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity activeOpacity={0.85} onPress={loadWrapped} style={styles.retryBtn}>
            <Ionicons name="refresh" size={16} color="#09090B" />
            <Text style={styles.retryBtnText}>
              {t("wrapped.retry", { defaultValue: "Thử lại" })}
            </Text>
          </TouchableOpacity>
        </View>
      ) : viewMode === "grid" ? (
        <ScrollView
          style={{ flex: 1, width: "100%" }}
          contentContainerStyle={styles.gridScroll}
          showsVerticalScrollIndicator={false}
        >
          <Text style={styles.gridTitle}>
            {t("wrapped.allCardsCount", {
              count: slides.length,
              year: wrappedYear,
              defaultValue: `Tất cả ${slides.length} thẻ Wrapped ${wrappedYear}`,
            })}
          </Text>
          <View style={styles.gridWrap}>
            {slides.map((s, idx) => (
              <TouchableOpacity
                key={s.id}
                activeOpacity={0.9}
                onPress={() => {
                  setSlideIndex(idx);
                  setViewMode("story");
                }}
              >
                <WrappedCard slide={s} width={gridCardWidth} height={gridCardHeight} compact />
              </TouchableOpacity>
            ))}
          </View>
        </ScrollView>
      ) : (
        <View style={styles.storyStage}>
          {mode === "personal" && data?.personal && !data.personal.has_activity && (
            <View style={[styles.noticeBar, { maxWidth: controlsWidth }]}>
              <Text numberOfLines={1} style={styles.noticeText}>
                {t("wrapped.noActivityNote", {
                  year: wrappedYear,
                  defaultValue: `Bạn chưa có nhiều hoạt động năm ${wrappedYear}.`,
                })}
              </Text>
              <TouchableOpacity onPress={() => handleModeChange("community")}>
                <Text style={styles.noticeLink}>
                  {t("wrapped.switchToCommunity", { defaultValue: "Xem Cộng đồng" })}
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Story Progress Segments */}
          <View style={[styles.progressRow, { width: controlsWidth }]}>
            {slides.map((s, idx) => (
              <TouchableOpacity
                key={s.id}
                activeOpacity={0.8}
                onPress={() => setSlideIndex(idx)}
                style={styles.progressTrack}
              >
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: idx <= slideIndex ? "100%" : "0%",
                      opacity: idx === slideIndex ? 1 : 0.72,
                    },
                  ]}
                />
              </TouchableOpacity>
            ))}

            <TouchableOpacity
              onPress={() => setPaused((p) => !p)}
              style={styles.pauseBtn}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name={paused ? "play" : "pause"} size={12} color="#FFFFFF" />
            </TouchableOpacity>
          </View>

          {/* 9:16 Poster Card Stage (captured cleanly at 1080x1920 by captureRef) */}
          <View style={{ width: cardWidth, height: cardHeight, position: "relative" }}>
            <WrappedCard
              ref={cardRef}
              slide={activeSlide}
              width={cardWidth}
              height={cardHeight}
              onOpenPost={handleOpenPost}
            />

            {/* Left/Right Tap Zones (leave center post card interactive) */}
            <TouchableOpacity
              activeOpacity={1}
              onPress={goPrev}
              style={styles.tapZoneLeft}
              accessibilityLabel="Previous card"
            />
            <TouchableOpacity
              activeOpacity={1}
              onPress={goNext}
              style={styles.tapZoneRight}
              accessibilityLabel="Next card"
            />
          </View>

          {/* Bottom Share / Save Action Bar */}
          <View style={[styles.actionsWrap, { width: controlsWidth }]}>
            <TouchableOpacity
              activeOpacity={0.9}
              onPress={handleShareScreenshot}
              disabled={sharing || saving}
              style={[styles.primaryShareBtn, (sharing || saving) && { opacity: 0.7 }]}
            >
              {sharing ? (
                <ActivityIndicator size="small" color="#09090B" />
              ) : (
                <Ionicons name="share-social" size={18} color="#09090B" />
              )}
              <Text style={styles.primaryShareText}>
                {sharing
                  ? t("wrapped.sharing", { defaultValue: "Đang tạo ảnh..." })
                  : t("wrapped.shareImage", { defaultValue: "Chia sẻ lên FB / IG" })}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.85}
              onPress={handleSaveToGallery}
              disabled={saving || sharing}
              style={[styles.secondaryBtn, (saving || sharing) && { opacity: 0.7 }]}
            >
              {saving ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Ionicons name="download-outline" size={18} color="#FFFFFF" />
              )}
              <Text style={styles.secondaryBtnText}>
                {t("wrapped.saveImage", { defaultValue: "Lưu ảnh" })}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.85}
              onPress={handleCopyLink}
              style={styles.iconBtn}
              accessibilityLabel={t("wrapped.copyLink", { defaultValue: "Sao chép liên kết" })}
            >
              <Ionicons name="link-outline" size={18} color="#FFFFFF" />
            </TouchableOpacity>
          </View>

          <Text style={styles.hintText}>
            {t("wrapped.tapHint", {
              defaultValue: "Chạm hai bên thẻ để chuyển • Chia sẻ trực tiếp ảnh 9:16 (1080×1920)",
            })}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#07070A",
    alignItems: "center",
    paddingHorizontal: 14,
  },
  ambientGlowWrap: {
    position: "absolute",
    top: 0,
    left: 0,
  },
  headerRow: {
    width: "100%",
    maxWidth: 500,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  circleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(255,255,255,0.1)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.15)",
    alignItems: "center",
    justifyContent: "center",
  },
  modePill: {
    flexDirection: "row",
    backgroundColor: "rgba(255,255,255,0.1)",
    borderRadius: 999,
    padding: 3,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.14)",
  },
  modeTab: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
  },
  modeTabActive: {
    backgroundColor: "#FFFFFF",
  },
  modeTabText: {
    color: "rgba(255,255,255,0.8)",
    fontSize: 13,
    fontWeight: "600",
  },
  modeTabTextActive: {
    color: "#09090B",
  },
  titleChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.1)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.15)",
  },
  titleChipText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
  centerState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
    gap: 12,
  },
  loadingText: {
    color: "rgba(255,255,255,0.78)",
    fontSize: 14,
    fontWeight: "500",
  },
  errorText: {
    color: "rgba(255,255,255,0.85)",
    fontSize: 14,
    textAlign: "center",
    lineHeight: 20,
  },
  retryBtn: {
    marginTop: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
  },
  retryBtnText: {
    color: "#09090B",
    fontSize: 14,
    fontWeight: "700",
  },
  storyStage: {
    flex: 1,
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
  },
  noticeBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    backgroundColor: "rgba(245,158,11,0.14)",
    borderWidth: 1,
    borderColor: "rgba(252,211,77,0.3)",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 7,
    marginBottom: 8,
    width: "100%",
  },
  noticeText: {
    color: "#FEF3C7",
    fontSize: 12,
    flex: 1,
  },
  noticeLink: {
    color: "#FCD34D",
    fontSize: 12,
    fontWeight: "700",
    textDecorationLine: "underline",
  },
  progressRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginBottom: 10,
  },
  progressTrack: {
    flex: 1,
    height: 4,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.22)",
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    backgroundColor: "#FFFFFF",
    borderRadius: 2,
  },
  pauseBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.14)",
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 2,
  },
  tapZoneLeft: {
    position: "absolute",
    top: 0,
    bottom: 110,
    left: 0,
    width: "28%",
  },
  tapZoneRight: {
    position: "absolute",
    top: 0,
    bottom: 110,
    right: 0,
    width: "28%",
  },
  actionsWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 14,
  },
  primaryShareBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    backgroundColor: "#FFFFFF",
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 999,
  },
  primaryShareText: {
    color: "#09090B",
    fontSize: 13,
    fontWeight: "700",
  },
  secondaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "rgba(255,255,255,0.14)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.2)",
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 999,
  },
  secondaryBtnText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "600",
  },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(255,255,255,0.1)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.16)",
    alignItems: "center",
    justifyContent: "center",
  },
  hintText: {
    marginTop: 8,
    color: "rgba(255,255,255,0.5)",
    fontSize: 11,
    textAlign: "center",
  },
  gridScroll: {
    paddingTop: 6,
    paddingBottom: 28,
    alignItems: "center",
  },
  gridTitle: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "800",
    marginBottom: 12,
    alignSelf: "flex-start",
    paddingHorizontal: 4,
  },
  gridWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 12,
    width: "100%",
  },
});

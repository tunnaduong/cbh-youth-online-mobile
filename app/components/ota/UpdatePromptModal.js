import React, { useState, useEffect, useRef } from "react";
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  TouchableWithoutFeedback,
  Animated,
  Alert,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import * as Updates from "expo-updates";
import { useTranslation } from "react-i18next";
import Toast from "react-native-toast-message";
import dayjs from "dayjs";
import { useTheme } from "../../contexts/ThemeContext";
import { downloadAndApplyUpdate, reloadApp, OTA_CHANNELS, getNativeBuildNumber } from "../../services/ota/otaService";
import { MIN_NATIVE_BUILD_REQUIRED } from "../../services/ota/otaConfig";

const STATUS = {
  PROMPT: "prompt",
  DOWNLOADING: "downloading",
  RESTARTING: "restarting",
  BASE_OUTDATED: "base_outdated",
  ERROR: "error",
};

export default function UpdatePromptModal({
  visible,
  updateInfo,
  onDismiss,
  onLater,
}) {
  const { theme, isDarkMode } = useTheme();
  const { t } = useTranslation();

  const [status, setStatus] = useState(STATUS.PROMPT);
  const [errorMessage, setErrorMessage] = useState("");
  const [progressPercent, setProgressPercent] = useState(0);

  const progressAnim = useRef(new Animated.Value(0)).current;
  const progressSimTimer = useRef(null);
  const updatesSubRef = useRef(null);
  const reloadTimerRef = useRef(null);
  const hasTriggeredReloadRef = useRef(false);

  const triggerSafeReload = async () => {
    if (hasTriggeredReloadRef.current) {
      return;
    }
    hasTriggeredReloadRef.current = true;
    if (reloadTimerRef.current) {
      clearTimeout(reloadTimerRef.current);
      reloadTimerRef.current = null;
    }
    try {
      // Close the Modal first and let its fade-out animation/native window unmount
      // completely before tearing down or relaunching the React runtime.
      onDismiss?.();
      await new Promise((r) => setTimeout(r, 450));
      const reloadRes = await reloadApp();
      if (!reloadRes?.reloaded) {
        Alert.alert(
          t("ota.updateCompleteTitle", "Cập nhật hoàn tất!"),
          t("ota.updateCompleteMessage", "Cập nhật hoàn tất! Vui lòng khởi động lại ứng dụng để tiếp tục.")
        );
      }
    } catch (e) {
      console.error("[OTA Modal] reloadApp error:", e?.message || e);
    }
  };

  useEffect(() => {
    if (visible) {
      hasTriggeredReloadRef.current = false;
      if (updateInfo?.isBaseOutdated) {
        setStatus(STATUS.BASE_OUTDATED);
      } else {
        setStatus(STATUS.PROMPT);
      }
      setErrorMessage("");
      setProgressPercent(0);
      progressAnim.setValue(0);
    } else {
      if (progressSimTimer.current) {
        clearInterval(progressSimTimer.current);
        progressSimTimer.current = null;
      }
      if (updatesSubRef.current) {
        updatesSubRef.current.remove?.();
        updatesSubRef.current = null;
      }
      if (reloadTimerRef.current) {
        clearTimeout(reloadTimerRef.current);
        reloadTimerRef.current = null;
      }
    }
  }, [visible, updateInfo, progressAnim]);

  // Clean up timer/listener on unmount
  useEffect(() => {
    return () => {
      if (progressSimTimer.current) {
        clearInterval(progressSimTimer.current);
      }
      if (updatesSubRef.current) {
        updatesSubRef.current.remove?.();
      }
      if (reloadTimerRef.current) {
        clearTimeout(reloadTimerRef.current);
      }
    };
  }, []);

  const startProgressTracking = () => {
    setProgressPercent(10);
    progressAnim.setValue(0.1);

    // Smoothly simulate progress up to 90% while download is occurring
    let currentP = 10;
    progressSimTimer.current = setInterval(() => {
      if (currentP < 88) {
        const step = Math.max(1, Math.floor((90 - currentP) / 6));
        currentP += step;
        setProgressPercent(currentP);
        Animated.timing(progressAnim, {
          toValue: currentP / 100,
          duration: 350,
          useNativeDriver: false,
        }).start();
      }
    }, 400);

    // Also subscribe to native Updates event if supported
    try {
      if (typeof Updates.addUpdatesStateChangeListener === "function") {
        updatesSubRef.current = Updates.addUpdatesStateChangeListener((event) => {
          if (event?.context?.downloadProgress !== undefined) {
            const ratio = Number(event.context.downloadProgress);
            if (!isNaN(ratio) && ratio > 0 && ratio <= 1) {
              const p = Math.round(ratio * 100);
              if (p > currentP) {
                currentP = p;
                setProgressPercent(p);
                Animated.timing(progressAnim, {
                  toValue: ratio,
                  duration: 200,
                  useNativeDriver: false,
                }).start();
              }
            }
          }
        });
      }
    } catch (e) {
      // Listener optional
    }
  };

  const finishProgressTracking = () => {
    if (progressSimTimer.current) {
      clearInterval(progressSimTimer.current);
      progressSimTimer.current = null;
    }
    if (updatesSubRef.current) {
      updatesSubRef.current.remove?.();
      updatesSubRef.current = null;
    }
    setProgressPercent(100);
    Animated.timing(progressAnim, {
      toValue: 1,
      duration: 300,
      useNativeDriver: false,
    }).start();
  };

  const handleUpdateNow = async () => {
    console.log(
      `[OTA Modal] User triggered "Cập nhật ngay" for Build ${updateInfo?.buildNumber || "unknown"} (ID: ${updateInfo?.id || "unknown"}) on channel "${updateInfo?.channel || "default"}"`
    );
    setStatus(STATUS.DOWNLOADING);
    setErrorMessage("");
    startProgressTracking();

    try {
      const channel = updateInfo?.channel;
      const res = await downloadAndApplyUpdate(channel, updateInfo);
      console.log(`[OTA Modal] downloadAndApplyUpdate result: status="${res.status}"`);

      finishProgressTracking();

      if (res.status === "downloaded") {
        setStatus(STATUS.RESTARTING);
        console.log("[OTA Modal] State transitioned to RESTARTING.");

        // Wait briefly so the 100% progress bar finishes and the user sees the
        // restarting state cleanly, without stacking a native Alert over the Modal.
        reloadTimerRef.current = setTimeout(() => {
          triggerSafeReload();
        }, 1200);
      } else if (res.status === "up_to_date") {
        console.log("[OTA Modal] Client is already at latest version. Closing modal cleanly.");
        onDismiss?.();
        Toast.show({
          type: "success",
          text1: t("about.upToDate", "Ứng dụng đang ở bản mới nhất."),
          text2: t("ota.alreadyLatestDesc", "Bạn đã đang sử dụng phiên bản mới nhất."),
        });
      } else {
        console.error(`[OTA Modal] Update download failed with status "${res.status}":`, res.error);
        setStatus(STATUS.ERROR);
        setErrorMessage(res.error || t("ota.updateFailed", "Không thể tải bản cập nhật."));
      }
    } catch (err) {
      finishProgressTracking();
      console.error("[OTA Modal] Unexpected error in handleUpdateNow:", err?.message || err);
      setStatus(STATUS.ERROR);
      setErrorMessage(err?.message || t("ota.updateFailed", "Không thể tải bản cập nhật."));
    }
  };

  const handleClose = () => {
    if (status === STATUS.DOWNLOADING || status === STATUS.RESTARTING) {
      return;
    }
    if (status === STATUS.PROMPT) {
      onLater?.(updateInfo);
    }
    setStatus(STATUS.PROMPT);
    onDismiss?.();
  };

  if (!visible) return null;

  const isPreview = updateInfo?.channel === OTA_CHANNELS.PREVIEW;
  const channelBadgeLabel = isPreview
    ? t("about.channelPreviewShort", "Preview (dhphuc)")
    : t("about.channelProductionShort", "Production (main)");

  const channelBadgeBg = isPreview
    ? isDarkMode ? "rgba(245, 158, 11, 0.2)" : "rgba(245, 158, 11, 0.15)"
    : isDarkMode ? "rgba(59, 130, 246, 0.2)" : "rgba(59, 130, 246, 0.15)";
  const channelBadgeText = isPreview ? "#f59e0b" : "#3b82f6";

  const formattedDate = updateInfo?.createdAt
    ? dayjs(updateInfo.createdAt).format("DD/MM/YYYY HH:mm")
    : null;

  const buildNumberDisplay = updateInfo?.buildNumber
    ? ` · Build ${updateInfo.buildNumber}`
    : "";

  const progressWidthInterpolate = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ["0%", "100%"],
  });

  return (
    <Modal
      transparent
      visible={visible}
      animationType="fade"
      onRequestClose={handleClose}
    >
      <TouchableWithoutFeedback onPress={handleClose}>
        <View style={styles.backdrop}>
          <TouchableWithoutFeedback>
            <View
              style={[
                styles.modalCard,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.border,
                },
              ]}
            >
              {/* Soft Ambient Light-Green Glow in dialog header */}
              <LinearGradient
                colors={
                  isDarkMode
                    ? ["rgba(20, 83, 45, 0.35)", "transparent"]
                    : ["#E8F8EA", "transparent"]
                }
                style={styles.modalGlow}
                pointerEvents="none"
              />

              {/* Header Icon */}
              <View style={styles.headerIconRow}>
                <View
                  style={[
                    styles.iconCircle,
                    {
                      backgroundColor:
                        status === STATUS.ERROR || status === STATUS.BASE_OUTDATED
                          ? isDarkMode ? "rgba(239, 68, 68, 0.2)" : "rgba(239, 68, 68, 0.12)"
                          : theme.iconBackground,
                    },
                  ]}
                >
                  <Ionicons
                    name={
                      status === STATUS.ERROR || status === STATUS.BASE_OUTDATED
                        ? "alert-circle"
                        : status === STATUS.RESTARTING
                        ? "refresh-circle"
                        : "cloud-download"
                    }
                    size={32}
                    color={status === STATUS.ERROR || status === STATUS.BASE_OUTDATED ? "#ef4444" : theme.primary}
                  />
                </View>
              </View>

              {/* Title & Channel badge */}
              <Text style={[styles.title, { color: theme.text }]}>
                {status === STATUS.DOWNLOADING
                  ? t("ota.downloadingTitle", "Đang cập nhật...")
                  : status === STATUS.RESTARTING
                  ? t("ota.reloadingTitle", "Đang khởi động lại...")
                  : status === STATUS.BASE_OUTDATED
                  ? t("ota.baseUpdateRequiredTitle", "Yêu cầu bản cài đặt mới")
                  : status === STATUS.ERROR
                  ? t("ota.updateFailedTitle", "Cập nhật không thành công")
                  : t("ota.updateAvailableTitle", "Có bản cập nhật mới!")}
              </Text>

              <View style={[styles.channelBadge, { backgroundColor: channelBadgeBg }]}>
                <Ionicons
                  name={isPreview ? "git-branch-outline" : "shield-checkmark-outline"}
                  size={14}
                  color={channelBadgeText}
                  style={{ marginRight: 4 }}
                />
                <Text style={[styles.channelBadgeText, { color: channelBadgeText }]}>
                  {channelBadgeLabel}{buildNumberDisplay}
                </Text>
              </View>

              {/* Content Body */}
              {status === STATUS.PROMPT && (
                <>
                  <View style={[styles.infoBox, { backgroundColor: theme.iconBackground, borderColor: theme.border }]}>
                    <Text style={[styles.infoLabel, { color: theme.subText }]}>
                      {t("ota.changelogTitle", "Thông tin bản cập nhật")}:
                    </Text>
                    <Text style={[styles.changelogText, { color: theme.text }]} numberOfLines={4}>
                      {updateInfo?.message || t("ota.defaultUpdateMessage", "Bản cập nhật mới với nhiều cải tiến và sửa lỗi.")}
                    </Text>
                    {formattedDate ? (
                      <Text style={[styles.dateText, { color: theme.subText }]}>
                        {t("ota.publishedAt", "Phát hành lúc")}: {formattedDate}
                      </Text>
                    ) : null}
                  </View>
                  <Text style={[styles.subNotice, { color: theme.subText }]}>
                    {t("ota.smoothUpdateNotice", "Bản cập nhật sẽ được lưu vĩnh viễn và áp dụng ngay cả khi khởi động lại ứng dụng.")}
                  </Text>
                </>
              )}

              {status === STATUS.BASE_OUTDATED && (
                <View style={styles.errorContainer}>
                  <Text style={[styles.errorDesc, { color: theme.subText }]}>
                    {t(
                      "ota.baseUpdateRequiredBuild",
                      "Bản cập nhật yêu cầu phiên bản ứng dụng Build {{min}} trở lên (bạn đang ở Build {{current}}). Vui lòng cài đặt file APK mới để tiếp tục.",
                      {
                        min: updateInfo?.minNativeBuild || MIN_NATIVE_BUILD_REQUIRED,
                        current: updateInfo?.currentNativeBuild || getNativeBuildNumber() || 1018,
                      }
                    )}
                  </Text>
                </View>
              )}

              {status === STATUS.DOWNLOADING && (
                <View style={styles.progressSection}>
                  {/* Colorful animated progress bar */}
                  <View style={styles.progressHeaderRow}>
                    <Text style={[styles.progressStatusText, { color: theme.subText }]}>
                      {t("ota.downloadingTitle", "Đang cập nhật...")}
                    </Text>
                    <View style={[styles.percentagePill, { backgroundColor: isDarkMode ? "rgba(16, 185, 129, 0.2)" : "rgba(16, 185, 129, 0.12)" }]}>
                      <Text style={[styles.percentageText, { color: "#10B981" }]}>
                        {progressPercent}%
                      </Text>
                    </View>
                  </View>

                  <View style={[styles.progressBarTrack, { backgroundColor: theme.iconBackground }]}>
                    <Animated.View style={[styles.progressBarFillWrap, { width: progressWidthInterpolate }]}>
                      <LinearGradient
                        colors={["#10B981", "#06B6D4", "#3B82F6"]}
                        start={{ x: 0, y: 0.5 }}
                        end={{ x: 1, y: 0.5 }}
                        style={styles.progressBarGradient}
                      />
                    </Animated.View>
                  </View>

                  <Text style={[styles.loadingDesc, { color: theme.subText }]}>
                    {t("ota.downloadingDesc", "Đang tải dữ liệu bản cập nhật mới. Vui lòng giữ ứng dụng mở trong giây lát...")}
                  </Text>
                </View>
              )}

              {status === STATUS.RESTARTING && (
                <View style={styles.loadingContainer}>
                  <ActivityIndicator size="large" color={theme.primary} style={{ marginVertical: 16 }} />
                  <Text style={[styles.loadingDesc, { color: theme.subText }]}>
                    {t("ota.reloadingDesc", "Đã tải xong bản cập nhật. Đang khởi động lại ứng dụng...")}
                  </Text>
                </View>
              )}

              {status === STATUS.ERROR && (
                <View style={styles.errorContainer}>
                  <Text style={[styles.errorDesc, { color: theme.subText }]}>
                    {errorMessage || t("ota.genericError", "Đã xảy ra sự cố khi tải bản cập nhật.")}
                  </Text>
                </View>
              )}

              {/* Action Buttons */}
              <View style={styles.buttonRow}>
                {status === STATUS.PROMPT && (
                  <>
                    <TouchableOpacity
                      style={[styles.dismissButton, { borderColor: theme.border }]}
                      onPress={handleClose}
                      activeOpacity={0.7}
                    >
                      <Text style={[styles.dismissButtonText, { color: theme.subText }]}>
                        {t("about.later", "Để sau")}
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.updateButton, { backgroundColor: theme.primary }]}
                      onPress={handleUpdateNow}
                      activeOpacity={0.8}
                    >
                      <Ionicons name="download-outline" size={18} color="#ffffff" style={{ marginRight: 6 }} />
                      <Text style={styles.updateButtonText}>
                        {t("ota.updateNow", "Cập nhật ngay")}
                      </Text>
                    </TouchableOpacity>
                  </>
                )}

                {status === STATUS.BASE_OUTDATED && (
                  <TouchableOpacity
                    style={[styles.updateButton, { backgroundColor: theme.primary, flex: 1 }]}
                    onPress={handleClose}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.updateButtonText}>
                      {t("common.understand", "Đã hiểu")}
                    </Text>
                  </TouchableOpacity>
                )}

                {status === STATUS.RESTARTING && (
                  <TouchableOpacity
                    style={[styles.updateButton, { backgroundColor: theme.primary, flex: 1 }]}
                    onPress={triggerSafeReload}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="refresh-outline" size={18} color="#ffffff" style={{ marginRight: 6 }} />
                    <Text style={styles.updateButtonText}>
                      {t("ota.restartNow", "Khởi động lại ngay")}
                    </Text>
                  </TouchableOpacity>
                )}

                {status === STATUS.ERROR && (
                  <>
                    <TouchableOpacity
                      style={[styles.dismissButton, { borderColor: theme.border }]}
                      onPress={handleClose}
                      activeOpacity={0.7}
                    >
                      <Text style={[styles.dismissButtonText, { color: theme.subText }]}>
                        {t("common.close", "Đóng")}
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.updateButton, { backgroundColor: theme.primary }]}
                      onPress={handleUpdateNow}
                      activeOpacity={0.8}
                    >
                      <Ionicons name="reload-outline" size={18} color="#ffffff" style={{ marginRight: 6 }} />
                      <Text style={styles.updateButtonText}>
                        {t("common.retry", "Thử lại")}
                      </Text>
                    </TouchableOpacity>
                  </>
                )}
              </View>
            </View>
          </TouchableWithoutFeedback>
        </View>
      </TouchableWithoutFeedback>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.55)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
  },
  modalCard: {
    width: "100%",
    maxWidth: 400,
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 24,
    alignItems: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 10,
    overflow: "hidden",
    position: "relative",
  },
  modalGlow: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 120,
  },
  headerIconRow: {
    marginBottom: 12,
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    fontSize: 20,
    lineHeight: 26,
    fontWeight: "700",
    textAlign: "center",
    marginBottom: 8,
  },
  channelBadge: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    marginBottom: 16,
  },
  channelBadgeText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "600",
  },
  infoBox: {
    width: "100%",
    padding: 14,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 12,
  },
  infoLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "600",
    marginBottom: 4,
  },
  changelogText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "500",
    marginBottom: 8,
  },
  dateText: {
    fontSize: 11,
  },
  subNotice: {
    fontSize: 12,
    textAlign: "center",
    lineHeight: 17,
    marginBottom: 20,
  },
  progressSection: {
    width: "100%",
    paddingVertical: 8,
    marginBottom: 12,
  },
  progressHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  progressStatusText: {
    fontSize: 13,
    fontWeight: "600",
  },
  percentagePill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  percentageText: {
    fontSize: 13,
    fontWeight: "700",
  },
  progressBarTrack: {
    width: "100%",
    height: 10,
    borderRadius: 999,
    overflow: "hidden",
    marginBottom: 12,
  },
  progressBarFillWrap: {
    height: "100%",
    borderRadius: 999,
    overflow: "hidden",
  },
  progressBarGradient: {
    flex: 1,
    height: "100%",
  },
  loadingContainer: {
    alignItems: "center",
    paddingVertical: 12,
    width: "100%",
  },
  loadingDesc: {
    fontSize: 13,
    textAlign: "center",
    lineHeight: 18,
    marginTop: 4,
  },
  errorContainer: {
    alignItems: "center",
    paddingVertical: 12,
    width: "100%",
  },
  errorDesc: {
    fontSize: 14,
    textAlign: "center",
    lineHeight: 20,
    marginBottom: 20,
  },
  buttonRow: {
    flexDirection: "row",
    width: "100%",
    gap: 12,
  },
  dismissButton: {
    flex: 1,
    height: 46,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    justifyContent: "center",
  },
  dismissButtonText: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "600",
  },
  updateButton: {
    flex: 1.4,
    height: 46,
    borderRadius: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  updateButtonText: {
    color: "#ffffff",
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "700",
  },
});

import React, { useContext } from "react";
import { View, Text, Modal, StyleSheet, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { AuthContext } from "../../contexts/AuthContext";
import { AvatarFrameWrap } from "../profile/AvatarFrame";
import UserNameRow from "../profile/UserNameRow";
import { PeerAvatar, StatsOverlay, resolvePeer, statusTextOf, useStatsToggle } from "./callUi/shared";

export default function VoiceCallScreen({
  call,
  callStatus,
  callDuration,
  isMuted,
  isSpeakerOn,
  canUpgrade,
  getCallStats,
  onToggleVideo,
  onToggleMute,
  onToggleSpeaker,
  onToggleMinimize,
  onEndCall,
}) {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const { userInfo } = useContext(AuthContext);
  const { showStats, onBadgePress } = useStatsToggle();
  const { peer, displayName, avatarUrl } = resolvePeer(call, userInfo, t);
  const statusText = statusTextOf(callStatus, callDuration, t);

  return (
    <Modal visible transparent animationType="slide" supportedOrientations={["portrait", "landscape"]}>
      <LinearGradient
        colors={["#0c381c", "#072312", "#031209"]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={[styles.container, { paddingTop: insets.top + 20, paddingBottom: insets.bottom + 30 }]}
      >
        <LinearGradient
          colors={["rgba(34, 197, 94, 0.4)", "rgba(34, 197, 94, 0.08)", "transparent"]}
          style={styles.ambientTopGlow}
          pointerEvents="none"
        />
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.headerBtn}
            onPress={onToggleMinimize}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            accessibilityLabel={t("call.minimize")}
          >
            <Ionicons name="chevron-down" size={28} color="#FFFFFF" />
          </TouchableOpacity>
          <Text style={styles.headerBadge} onPress={onBadgePress} suppressHighlighting>
            {t("call.voiceCall")}
          </Text>
          <View style={{ width: 28 }} />
        </View>

        {showStats && <StatsOverlay getCallStats={getCallStats} />}

        <View style={styles.centerSection} pointerEvents="none">
          <View style={styles.avatarWrap}>
            <AvatarFrameWrap size={130} theme={peer.profile_theme}>
              <PeerAvatar uri={avatarUrl} name={displayName} size={130} />
            </AvatarFrameWrap>
          </View>
          <UserNameRow
            name={displayName}
            theme={peer.profile_theme}
            style={styles.callerName}
            containerStyle={{ justifyContent: "center", marginTop: 18 }}
          />
          {peer.username && <Text style={styles.username}>@{peer.username}</Text>}
          <View style={styles.timerBadge}>
            <View style={[styles.statusDot, { backgroundColor: callStatus === "connected" ? "#22C55E" : "#EAB308" }]} />
            <Text style={styles.timerText}>{statusText}</Text>
          </View>
        </View>

        <View style={styles.controlsRow}>
          <TouchableOpacity
            style={[styles.controlBtn, isMuted && styles.controlBtnActive]}
            activeOpacity={0.8}
            onPress={onToggleMute}
            accessibilityLabel={isMuted ? t("call.unmute") : t("call.mute")}
          >
            <Ionicons name={isMuted ? "mic-off" : "mic"} size={26} color={isMuted ? "#EF4444" : "#FFFFFF"} />
            <Text style={styles.controlLabel}>{isMuted ? t("call.unmute") : t("call.mute")}</Text>
          </TouchableOpacity>

          {canUpgrade && (
            <TouchableOpacity
              style={styles.controlBtn}
              activeOpacity={0.8}
              onPress={onToggleVideo}
              accessibilityLabel={t("call.turnOnVideo")}
            >
              <Ionicons name="videocam-outline" size={26} color="#FFFFFF" />
              <Text style={styles.controlLabel} numberOfLines={1}>
                {t("call.turnOnVideo")}
              </Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={[styles.controlBtn, styles.endCallBtn]}
            activeOpacity={0.8}
            onPress={onEndCall}
            accessibilityLabel={t("call.end")}
          >
            <Ionicons name="call" size={32} color="#FFFFFF" style={{ transform: [{ rotate: "135deg" }] }} />
            <Text style={[styles.controlLabel, { color: "#EF4444" }]}>{t("call.end")}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.controlBtn, isSpeakerOn && styles.controlBtnActive]}
            activeOpacity={0.8}
            onPress={onToggleSpeaker}
            accessibilityLabel={isSpeakerOn ? t("call.speakerOn") : t("call.speaker")}
          >
            <Ionicons
              name={isSpeakerOn ? "volume-high" : "volume-medium"}
              size={26}
              color={isSpeakerOn ? "#22C55E" : "#FFFFFF"}
            />
            <Text style={styles.controlLabel}>{isSpeakerOn ? t("call.speakerOn") : t("call.speaker")}</Text>
          </TouchableOpacity>
        </View>
      </LinearGradient>
    </Modal>
  );
}

const styles = StyleSheet.create({
  ambientTopGlow: { position: "absolute", top: 0, left: 0, right: 0, height: 320 },
  container: {
    flex: 1,
    backgroundColor: "#0B130E",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 24,
  },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", width: "100%" },
  headerBtn: { padding: 6 },
  headerBadge: { fontSize: 15, fontWeight: "600", color: "#4ADE80" },
  centerSection: { alignItems: "center" },
  avatarWrap: {
    width: 130,
    height: 130,
    borderRadius: 65,
    overflow: "hidden",
    elevation: 10,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 10,
  },
  callerName: { fontSize: 26, fontWeight: "700", color: "#FFFFFF" },
  username: { fontSize: 15, color: "#9CA3AF", marginTop: 4 },
  timerBadge: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 16,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    paddingVertical: 6,
    paddingHorizontal: 16,
    borderRadius: 20,
  },
  statusDot: { width: 8, height: 8, borderRadius: 4, marginRight: 8 },
  timerText: { fontSize: 15, fontWeight: "600", color: "#E5E7EB" },
  controlsRow: {
    flexDirection: "row",
    justifyContent: "space-around",
    alignItems: "center",
    width: "100%",
    maxWidth: 400,
  },
  controlBtn: {
    alignItems: "center",
    justifyContent: "center",
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: "rgba(255, 255, 255, 0.12)",
  },
  controlBtnActive: { backgroundColor: "rgba(255, 255, 255, 0.28)" },
  endCallBtn: { width: 76, height: 76, borderRadius: 38, backgroundColor: "#EF4444" },
  controlLabel: {
    position: "absolute",
    bottom: -22,
    fontSize: 12,
    fontWeight: "500",
    color: "#D1D5DB",
  },
});

import React, { useContext } from "react";
import { View, Text, StyleSheet, TouchableOpacity, Animated, useWindowDimensions } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { RTCView } from "react-native-webrtc";
import { AuthContext } from "../../contexts/AuthContext";
import { VIDEO_CALL_ENABLED } from "../../services/call/callConfig";
import VoiceCallScreen from "./VoiceCallScreen";
import VideoCallScreen from "./VideoCallScreen";
import {
  EndCallIcon,
  PeerAvatar,
  liveVideoTracks,
  resolvePeer,
  statusTextOf,
  useDraggable,
} from "./callUi/shared";

const TILE_W = 112;
const TILE_H = 160;

/**
 * Picks the call screen: VideoCallScreen or VoiceCallScreen full screen, or a
 * floating tile (video) / pill (voice) while minimised.
 */
export default function ActiveCallModal(props) {
  const {
    visible,
    call,
    callStatus,
    callType = "audio",
    callDuration = 0,
    isMinimized = false,
    isVideoOff = false,
    remoteVideoOff = false,
    localStream = null,
    remoteStream = null,
    localFacing = "user",
    localStreamVersion = 0,
    remoteStreamVersion = 0,
    onToggleMinimize,
    onEndCall,
  } = props;
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const { t } = useTranslation();
  const { userInfo } = useContext(AuthContext);

  const tile = useDraggable({
    width: TILE_W,
    height: TILE_H,
    initial: { x: winW - 16 - TILE_W, y: insets.top + 10 },
    bounds: { left: 16, right: winW - 16, top: insets.top + 10, bottom: winH - insets.bottom - 90 },
    onTap: onToggleMinimize,
  });

  if (!visible || !call) return null;

  // The context's call type wins over the call object (a voice call upgraded
  // to video, or a call object from a push without "type").
  const isVideo = VIDEO_CALL_ENABLED && (callType === "video" || call.type === "video");

  if (!isMinimized) {
    return isVideo ? (
      <VideoCallScreen {...props} />
    ) : (
      <VoiceCallScreen {...props} canUpgrade={VIDEO_CALL_ENABLED && callStatus === "connected"} />
    );
  }

  const { displayName, avatarUrl } = resolvePeer(call, userInfo, t);
  const statusText = statusTextOf(callStatus, callDuration, t);
  const remoteLive = liveVideoTracks(remoteStream).some((tr) => !tr.muted) && !remoteVideoOff;
  const localLive = liveVideoTracks(localStream).length > 0 && !isVideoOff;
  const tileStream = isVideo ? (remoteLive ? remoteStream : localLive ? localStream : null) : null;

  if (tileStream) {
    const isLocal = tileStream === localStream;
    return (
      <Animated.View
        {...tile.panHandlers}
        style={[styles.videoTile, { transform: tile.pos.getTranslateTransform() }]}
        accessibilityRole="button"
        accessibilityLabel={t("call.expand")}
      >
        <RTCView
          key={isLocal ? `l${localStreamVersion}` : `r${remoteStreamVersion}`}
          streamURL={tileStream.toURL()}
          style={StyleSheet.absoluteFillObject}
          objectFit="cover"
          mirror={isLocal && localFacing === "user"}
          zOrder={1}
        />
        <View style={styles.tileFooter} pointerEvents="box-none">
          <Text style={styles.tileTimer}>{statusText}</Text>
          <TouchableOpacity
            style={styles.pillEndBtn}
            onPress={onEndCall}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityLabel={t("call.end")}
          >
            <EndCallIcon />
          </TouchableOpacity>
        </View>
      </Animated.View>
    );
  }

  return (
    <TouchableOpacity
      activeOpacity={0.9}
      onPress={onToggleMinimize}
      style={[styles.floatingPill, { top: insets.top + 10 }]}
      accessibilityLabel={t("call.expand")}
    >
      <LinearGradient
        colors={["#166534", "#0a2916"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFillObject}
      />
      <PeerAvatar uri={avatarUrl} name={displayName} size={32} />
      <View style={styles.pillInfo}>
        <Text style={styles.pillName} numberOfLines={1}>
          {displayName}
        </Text>
        <Text style={styles.pillTimer}>{statusText}</Text>
      </View>
      <TouchableOpacity
        style={styles.pillEndBtn}
        onPress={onEndCall}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        accessibilityLabel={t("call.end")}
      >
        <EndCallIcon />
      </TouchableOpacity>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  videoTile: {
    position: "absolute",
    left: 0,
    top: 0,
    width: TILE_W,
    height: TILE_H,
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: "#111",
    zIndex: 9999,
    elevation: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(74, 222, 128, 0.4)",
  },
  tileFooter: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 8,
    paddingVertical: 6,
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  tileTimer: { fontSize: 11, fontWeight: "600", color: "#FFFFFF" },
  floatingPill: {
    position: "absolute",
    right: 16,
    overflow: "hidden",
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(20, 30, 24, 0.94)",
    borderRadius: 28,
    paddingVertical: 6,
    paddingHorizontal: 10,
    zIndex: 9999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(74, 222, 128, 0.3)",
    elevation: 12,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
  },
  pillInfo: { marginHorizontal: 8, maxWidth: 110 },
  pillName: { fontSize: 13, fontWeight: "600", color: "#FFFFFF" },
  pillTimer: { fontSize: 11, color: "#4ADE80", fontWeight: "500" },
  pillEndBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#EF4444",
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 4,
  },
});

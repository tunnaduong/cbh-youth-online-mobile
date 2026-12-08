import React, { useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  Modal,
  StyleSheet,
  TouchableOpacity,
  Animated,
  Platform,
  PanResponder,
  useWindowDimensions,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { RTCView } from "react-native-webrtc";
import { AuthContext } from "../../contexts/AuthContext";
import FastImage from "../FastImage";
import { AvatarFrameWrap } from "../profile/AvatarFrame";
import UserNameRow from "../profile/UserNameRow";
import { VIDEO_CALL_ENABLED } from "../../services/call/callConfig";

const formatDuration = (seconds) => {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
};

const hasLiveVideo = (stream) =>
  !!stream && stream.getVideoTracks().some((t) => t.readyState !== "ended");

/**
 * A draggable box (self-view PiP, minimised video tile). A tap without a drag
 * calls onTap. It springs back inside the screen when dropped near an edge.
 */
function useDraggable({ width, height, initial, bounds, onTap }) {
  const pos = useRef(new Animated.ValueXY(initial)).current;
  const last = useRef(initial);
  const onTapRef = useRef(onTap);
  onTapRef.current = onTap;
  const boundsRef = useRef(bounds);
  boundsRef.current = bounds;

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) + Math.abs(g.dy) > 4,
        onPanResponderMove: (_, g) => {
          pos.setValue({ x: last.current.x + g.dx, y: last.current.y + g.dy });
        },
        onPanResponderRelease: (_, g) => {
          if (Math.abs(g.dx) + Math.abs(g.dy) < 6) {
            onTapRef.current?.();
            return;
          }
          const b = boundsRef.current;
          const rawX = last.current.x + g.dx;
          const rawY = last.current.y + g.dy;
          // Snap to the nearer side, keep it vertically on screen.
          const x = rawX + width / 2 < (b.left + b.right) / 2 ? b.left : b.right - width;
          const y = Math.min(Math.max(rawY, b.top), b.bottom - height);
          last.current = { x, y };
          Animated.spring(pos, { toValue: { x, y }, useNativeDriver: false, friction: 7 }).start();
        },
      }),
    [pos, width, height]
  );

  return { pos, panHandlers: responder.panHandlers };
}

function StatsOverlay({ getCallStats }) {
  const [stats, setStats] = useState(() => getCallStats?.() || null);
  useEffect(() => {
    const id = setInterval(() => setStats(getCallStats?.() || null), 1000);
    return () => clearInterval(id);
  }, [getCallStats]);
  // Diagnostics only (developer tool): raw WebRTC values, not translated.
  const lines = stats
    ? [
        `pc ${stats.connection} / ice ${stats.ice} / sig ${stats.signaling}`,
        `route ${stats.route || "-"}`,
        `local m= ${stats.local.join(" ")}`,
        `remote m= ${stats.remote.join(" ")}`,
        `cam ${stats.localVideoTracks.join(",") || "none"}  peer ${stats.remoteVideoTracks.join(",") || "none"}`,
        stats.videoOut
          ? `out ${stats.videoOut.codec || "?"} f=${stats.videoOut.frames} ${Math.round(stats.videoOut.bytes / 1024)}KB ${stats.videoOut.limit || ""}`
          : "out -",
        stats.videoIn
          ? `in ${stats.videoIn.codec || "?"} dec=${stats.videoIn.frames} rcv=${stats.videoIn.received} ${Math.round(stats.videoIn.bytes / 1024)}KB`
          : "in -",
      ]
    : ["no stats yet"];
  return (
    <View style={styles.statsBox} pointerEvents="none">
      {lines.map((l, i) => (
        <Text key={i} style={styles.statsText}>
          {l}
        </Text>
      ))}
    </View>
  );
}

const PIP_W = 100;
const PIP_H = 140;
const TILE_W = 112;
const TILE_H = 160;

export default function ActiveCallModal({
  visible,
  call,
  callStatus, // 'calling' | 'connected'
  callType = "audio",
  callDuration = 0,
  isMuted = false,
  isSpeakerOn = false,
  isMinimized = false,
  isVideoOff = false,
  remoteVideoOff = false,
  localStream = null,
  localFacing = "user",
  remoteStream = null,
  localStreamVersion = 0,
  remoteStreamVersion = 0,
  getCallStats,
  onToggleVideo,
  onSwitchCamera,
  onToggleMute,
  onToggleSpeaker,
  onToggleMinimize,
  onEndCall,
}) {
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const { t } = useTranslation();
  const { userInfo } = useContext(AuthContext);
  const [swapped, setSwapped] = useState(false);
  const [showStats, setShowStats] = useState(false);
  const statsTaps = useRef({ n: 0, at: 0 });

  const bounds = {
    left: 16,
    right: winW - 16,
    top: insets.top + 60,
    bottom: winH - insets.bottom - 130,
  };
  const pip = useDraggable({
    width: PIP_W,
    height: PIP_H,
    initial: { x: winW - 16 - PIP_W, y: insets.top + 70 },
    bounds,
    onTap: () => setSwapped((v) => !v),
  });
  const tile = useDraggable({
    width: TILE_W,
    height: TILE_H,
    initial: { x: winW - 16 - TILE_W, y: insets.top + 10 },
    bounds: { left: 16, right: winW - 16, top: insets.top + 10, bottom: winH - insets.bottom - 90 },
    onTap: onToggleMinimize,
  });

  useEffect(() => {
    if (!visible) {
      setSwapped(false);
      setShowStats(false);
    }
  }, [visible]);

  if (!visible || !call) return null;

  // If current logged-in user initiated the call, show the remote receiver/participant
  const isOutgoing =
    (userInfo?.id && (call.caller?.id === userInfo.id || call.caller_id === userInfo.id)) ||
    (userInfo?.username && call.caller?.username === userInfo.username);

  const remotePeer = isOutgoing
    ? (call.receiver || call.participant || {})
    : (call.caller || {});

  const displayName =
    remotePeer.profile_name ||
    remotePeer.name ||
    remotePeer.username ||
    t("call.voiceCall");

  const avatarUrl =
    remotePeer.avatar_url ||
    (remotePeer.username
      ? `https://api.chuyenbienhoa.com/v1.0/users/${remotePeer.username}/avatar`
      : null);
  // The context's call type wins over the call object (a voice call upgraded
  // to video, or a call object from a push without "type").
  const isVideo = VIDEO_CALL_ENABLED && (callType === "video" || call.type === "video");
  const showRemoteVideo = isVideo && hasLiveVideo(remoteStream) && !remoteVideoOff;
  const showLocalVideo = isVideo && hasLiveVideo(localStream) && !isVideoOff;
  const canUpgrade = VIDEO_CALL_ENABLED && !isVideo && callStatus === "connected";

  // While ringing out on video, our own camera fills the screen.
  const bigIsLocal = showLocalVideo && (!showRemoteVideo ? callStatus !== "connected" : swapped);
  const bigStream = bigIsLocal ? localStream : showRemoteVideo ? remoteStream : null;
  const smallStream = bigIsLocal
    ? showRemoteVideo
      ? remoteStream
      : null
    : showLocalVideo
    ? localStream
    : null;
  const keyOf = (stream) =>
    stream === localStream
      ? `l${localStreamVersion}-${stream?.id}`
      : `r${remoteStreamVersion}-${stream?.id}`;
  const mirrorOf = (stream) => stream === localStream && localFacing === "user";

  const statusText =
    callStatus === "connected"
      ? formatDuration(callDuration)
      : callStatus === "ringing" || callStatus === "ringingOutward"
      ? t("call.callingStatus")
      : t("call.connecting");

  const onBadgePress = () => {
    const now = Date.now();
    const s = statsTaps.current;
    s.n = now - s.at < 600 ? s.n + 1 : 1;
    s.at = now;
    if (s.n >= 5) {
      s.n = 0;
      setShowStats((v) => !v);
    }
  };

  // Minimised: a floating video tile on video calls, a pill on voice calls.
  if (isMinimized) {
    const tileStream = showRemoteVideo ? remoteStream : showLocalVideo ? localStream : null;
    if (isVideo && tileStream) {
      return (
        <Animated.View
          {...tile.panHandlers}
          style={[
            styles.videoTile,
            { transform: tile.pos.getTranslateTransform() },
          ]}
          accessibilityRole="button"
          accessibilityLabel={t("call.expand")}
        >
          <RTCView
            key={keyOf(tileStream)}
            streamURL={tileStream.toURL()}
            style={StyleSheet.absoluteFillObject}
            objectFit="cover"
            mirror={mirrorOf(tileStream)}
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
              <Ionicons name="call" size={16} color="#FFFFFF" style={{ transform: [{ rotate: "135deg" }] }} />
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
        <View style={styles.pillAvatar}>
          {avatarUrl ? (
            <FastImage source={{ uri: avatarUrl }} style={styles.pillAvatarImg} />
          ) : (
            <View style={styles.pillAvatarPlaceholder}>
              <Text style={styles.pillInitial}>{displayName[0]?.toUpperCase() || "?"}</Text>
            </View>
          )}
        </View>
        <View style={styles.pillInfo}>
          <Text style={styles.pillName} numberOfLines={1}>
            {displayName}
          </Text>
          <Text style={styles.pillTimer}>
            {statusText}
          </Text>
        </View>
        <TouchableOpacity
          style={styles.pillEndBtn}
          onPress={onEndCall}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityLabel={t("call.end")}
        >
          <Ionicons name="call" size={16} color="#FFFFFF" style={{ transform: [{ rotate: "135deg" }] }} />
        </TouchableOpacity>
      </TouchableOpacity>
    );
  }

  // Full-Screen Active Call Screen
  return (
    <Modal visible={visible} transparent animationType="slide" supportedOrientations={["portrait", "landscape"]}>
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
        {bigStream && (
          <View style={styles.bigVideo} pointerEvents="none">
            <RTCView
              key={keyOf(bigStream)}
              streamURL={bigStream.toURL()}
              style={StyleSheet.absoluteFillObject}
              objectFit="cover"
              mirror={mirrorOf(bigStream)}
              zOrder={0}
            />
          </View>
        )}
        {smallStream && (
          <Animated.View
            {...pip.panHandlers}
            style={[styles.localPip, { transform: pip.pos.getTranslateTransform() }]}
          >
            <RTCView
              key={keyOf(smallStream)}
              streamURL={smallStream.toURL()}
              style={StyleSheet.absoluteFillObject}
              objectFit="cover"
              mirror={mirrorOf(smallStream)}
              zOrder={1}
            />
          </Animated.View>
        )}
        {/* Top bar with Minimize */}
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
            {isVideo ? t("call.videoCall") : t("call.voiceCall")}
          </Text>
          <View style={{ width: 28 }} />
        </View>

        {showStats && <StatsOverlay getCallStats={getCallStats} />}

        {/* Center: Remote Participant Info & Timer */}
        <View
          style={[styles.centerSection, bigStream && !bigIsLocal && { opacity: 0 }]}
          pointerEvents="none"
        >
          <View style={styles.avatarWrap}>
            <AvatarFrameWrap size={130} theme={remotePeer.profile_theme}>
              {avatarUrl ? (
                <FastImage source={{ uri: avatarUrl }} style={styles.avatar} resizeMode="cover" />
              ) : (
                <View style={styles.avatarPlaceholder}>
                  <Text style={styles.avatarInitial}>{displayName[0]?.toUpperCase() || "?"}</Text>
                </View>
              )}
            </AvatarFrameWrap>
          </View>

          <UserNameRow
            name={displayName}
            theme={remotePeer.profile_theme}
            style={styles.callerName}
            containerStyle={{ justifyContent: "center", marginTop: 18 }}
          />
          {remotePeer.username && (
            <Text style={styles.username}>@{remotePeer.username}</Text>
          )}

          <View style={styles.timerBadge}>
            <View style={[styles.statusDot, { backgroundColor: callStatus === "connected" ? "#22C55E" : "#EAB308" }]} />
            <Text style={styles.timerText}>
              {statusText}
            </Text>
          </View>
          {isVideo && remoteVideoOff && callStatus === "connected" && (
            <View style={styles.cameraOffRow}>
              <Ionicons name="videocam-off" size={14} color="#D1D5DB" />
              <Text style={styles.cameraOffText} numberOfLines={2}>
                {t("call.remoteCameraOff", { name: displayName })}
              </Text>
            </View>
          )}
        </View>

        {/* Bottom Control Bar */}
        <View style={styles.controlsRow}>
          {/* Mute Mic */}
          <TouchableOpacity
            style={[styles.controlBtn, isMuted && styles.controlBtnActive]}
            activeOpacity={0.8}
            onPress={onToggleMute}
            accessibilityLabel={isMuted ? t("call.unmute") : t("call.mute")}
          >
            <Ionicons
              name={isMuted ? "mic-off" : "mic"}
              size={26}
              color={isMuted ? "#EF4444" : "#FFFFFF"}
            />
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
              <Text style={styles.controlLabel} numberOfLines={1}>{t("call.turnOnVideo")}</Text>
            </TouchableOpacity>
          )}

          {isVideo && (
            <>
              <TouchableOpacity
                style={[styles.controlBtn, isVideoOff && styles.controlBtnActive]}
                activeOpacity={0.8}
                onPress={onToggleVideo}
                accessibilityLabel={isVideoOff ? t("call.cameraOn") : t("call.cameraOff")}
              >
                <Ionicons
                  name={isVideoOff ? "videocam-off" : "videocam"}
                  size={26}
                  color={isVideoOff ? "#EF4444" : "#FFFFFF"}
                />
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.controlBtn}
                activeOpacity={0.8}
                onPress={onSwitchCamera}
                disabled={!showLocalVideo}
                accessibilityLabel={t("call.switchCamera")}
              >
                <Ionicons
                  name="camera-reverse"
                  size={26}
                  color={showLocalVideo ? "#FFFFFF" : "rgba(255,255,255,0.35)"}
                />
              </TouchableOpacity>
            </>
          )}

          {/* End Call */}
          <TouchableOpacity
            style={[styles.controlBtn, styles.endCallBtn]}
            activeOpacity={0.8}
            onPress={onEndCall}
            accessibilityLabel={t("call.end")}
          >
            <Ionicons name="call" size={32} color="#FFFFFF" style={{ transform: [{ rotate: "135deg" }] }} />
            <Text style={[styles.controlLabel, { color: "#EF4444" }]}>{t("call.end")}</Text>
          </TouchableOpacity>

          {/* Speaker / Loa ngoài */}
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
  ambientTopGlow: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 320,
  },
  container: {
    flex: 1,
    backgroundColor: "#0B130E",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 24,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    width: "100%",
  },
  headerBtn: {
    padding: 6,
  },
  headerBadge: {
    fontSize: 15,
    fontWeight: "600",
    color: "#4ADE80",
  },
  centerSection: {
    alignItems: "center",
  },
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
  avatar: {
    width: 130,
    height: 130,
    borderRadius: 65,
  },
  avatarPlaceholder: {
    width: 130,
    height: 130,
    borderRadius: 65,
    backgroundColor: "#16A34A",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarInitial: {
    fontSize: 52,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  callerName: {
    fontSize: 26,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  username: {
    fontSize: 15,
    color: "#9CA3AF",
    marginTop: 4,
  },
  timerBadge: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 16,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    paddingVertical: 6,
    paddingHorizontal: 16,
    borderRadius: 20,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 8,
  },
  timerText: {
    fontSize: 15,
    fontWeight: "600",
    color: "#E5E7EB",
  },
  controlsRow: {
    flexDirection: "row",
    justifyContent: "space-around",
    alignItems: "center",
    width: "100%",
    maxWidth: 400,
  },
  bigVideo: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#000",
  },
  localPip: {
    position: "absolute",
    left: 0,
    top: 0,
    width: PIP_W,
    height: PIP_H,
    borderRadius: 12,
    overflow: "hidden",
    zIndex: 5,
    backgroundColor: "#111",
  },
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
  tileTimer: {
    fontSize: 11,
    fontWeight: "600",
    color: "#FFFFFF",
  },
  cameraOffRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 12,
    paddingHorizontal: 12,
  },
  cameraOffText: {
    flexShrink: 1,
    fontSize: 13,
    color: "#D1D5DB",
  },
  statsBox: {
    position: "absolute",
    left: 12,
    right: 12,
    top: 110,
    padding: 8,
    borderRadius: 8,
    backgroundColor: "rgba(0,0,0,0.7)",
    zIndex: 20,
  },
  statsText: {
    fontSize: 10,
    lineHeight: 14,
    color: "#A7F3D0",
    fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace",
  },
  controlBtn: {
    alignItems: "center",
    justifyContent: "center",
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: "rgba(255, 255, 255, 0.12)",
  },
  controlBtnActive: {
    backgroundColor: "rgba(255, 255, 255, 0.28)",
  },
  endCallBtn: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: "#EF4444",
  },
  controlLabel: {
    position: "absolute",
    bottom: -22,
    fontSize: 12,
    fontWeight: "500",
    color: "#D1D5DB",
  },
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
  pillAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    overflow: "hidden",
  },
  pillAvatarImg: {
    width: 32,
    height: 32,
  },
  pillAvatarPlaceholder: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#16A34A",
    alignItems: "center",
    justifyContent: "center",
  },
  pillInitial: {
    fontSize: 14,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  pillInfo: {
    marginHorizontal: 8,
    maxWidth: 110,
  },
  pillName: {
    fontSize: 13,
    fontWeight: "600",
    color: "#FFFFFF",
  },
  pillTimer: {
    fontSize: 11,
    color: "#4ADE80",
    fontWeight: "500",
  },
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

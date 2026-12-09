import React, { useContext, useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  Modal,
  StyleSheet,
  TouchableOpacity,
  TouchableWithoutFeedback,
  Animated,
  StatusBar,
  useWindowDimensions,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { RTCView } from "react-native-webrtc";
import { AuthContext } from "../../contexts/AuthContext";
import {
  EndCallIcon,
  PeerAvatar,
  RoundButton,
  StatsOverlay,
  liveVideoTracks,
  resolvePeer,
  statusTextOf,
  useCallMediaState,
  useDraggable,
  useStatsToggle,
} from "./callUi/shared";

const PIP_W = 108;
const PIP_H = 152;
const HIDE_AFTER_MS = 4000;

/**
 * Full-screen video call (FaceTime / Messenger style): the other person's video
 * fills the screen, our camera floats in a draggable corner tile, and the
 * controls fade out while video is playing (tap anywhere to bring them back).
 *
 * A non-transparent Modal with nothing painted behind the RTCView: on Android
 * a SurfaceView under a transparent window / gradient can render invisibly.
 */
export default function VideoCallScreen({
  call,
  callStatus,
  callDuration,
  isMuted,
  isSpeakerOn,
  isVideoOff,
  remoteVideoOff,
  localStream,
  remoteStream,
  localFacing,
  localStreamVersion,
  remoteStreamVersion,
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
  const { showStats, onBadgePress } = useStatsToggle();
  const [swapped, setSwapped] = useState(false);
  const [controlsShown, setControlsShown] = useState(true);
  const fade = useRef(new Animated.Value(1)).current;
  const hideTimer = useRef(null);

  const connected = callStatus === "connected";
  const media = useCallMediaState(getCallStats, connected);
  const { peer, displayName, avatarUrl } = resolvePeer(call, userInfo, t);

  const remoteTracks = liveVideoTracks(remoteStream);
  const remoteUnmuted = remoteTracks.some((tr) => !tr.muted);
  // Frames actually arriving win over a stale "camera off" signal or mute flag.
  const showRemote =
    connected && remoteTracks.length > 0 && (media.flowing || (remoteUnmuted && !remoteVideoOff));
  const showLocal = liveVideoTracks(localStream).length > 0 && !isVideoOff;
  const reconnecting =
    connected && (media.connection === "disconnected" || media.connection === "failed");

  const bigIsLocal = showLocal && (showRemote ? swapped : !connected);
  const bigStream = bigIsLocal ? localStream : showRemote ? remoteStream : null;
  const pipStream = bigIsLocal ? (showRemote ? remoteStream : null) : showLocal ? localStream : null;
  const keyOf = (stream) =>
    stream === localStream ? `l${localStreamVersion}-${stream?.id}` : `r${remoteStreamVersion}-${stream?.id}`;
  const mirrorOf = (stream) => stream === localStream && localFacing === "user";

  const pip = useDraggable({
    width: PIP_W,
    height: PIP_H,
    initial: { x: winW - 16 - PIP_W, y: insets.top + 72 },
    bounds: { left: 16, right: winW - 16, top: insets.top + 64, bottom: winH - insets.bottom - 140 },
    onTap: () => setSwapped((v) => !v),
  });

  const autoHide = connected && showRemote && !showStats;

  const showControls = () => {
    setControlsShown(true);
    Animated.timing(fade, { toValue: 1, duration: 150, useNativeDriver: true }).start();
  };
  const hideControls = () => {
    Animated.timing(fade, { toValue: 0, duration: 250, useNativeDriver: true }).start(() =>
      setControlsShown(false)
    );
  };

  const scheduleHide = () => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = autoHide ? setTimeout(hideControls, HIDE_AFTER_MS) : null;
  };

  useEffect(() => {
    if (!autoHide) showControls();
    scheduleHide();
    return () => hideTimer.current && clearTimeout(hideTimer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoHide]);

  const onBackgroundPress = () => {
    if (controlsShown && autoHide) {
      hideControls();
    } else {
      showControls();
      scheduleHide();
    }
  };

  // Any control press keeps the bar up a little longer.
  const withKeepAlive = (fn) => () => {
    scheduleHide();
    fn?.();
  };

  const statusText = statusTextOf(callStatus, callDuration, t);

  let overlayText = null;
  if (reconnecting) overlayText = t("call.reconnecting");
  else if (!connected) overlayText = statusText;
  else if (!showRemote) overlayText = remoteVideoOff ? t("call.remoteCameraOff", { name: displayName }) : t("call.waitingForVideo");

  return (
    <Modal
      visible
      animationType="fade"
      statusBarTranslucent
      supportedOrientations={["portrait", "landscape"]}
      onRequestClose={onToggleMinimize}
    >
      <StatusBar barStyle="light-content" />
      <View style={styles.root}>
        <TouchableWithoutFeedback onPress={onBackgroundPress}>
          <View style={StyleSheet.absoluteFill}>
            {bigStream ? (
              <RTCView
                key={keyOf(bigStream)}
                streamURL={bigStream.toURL()}
                style={StyleSheet.absoluteFill}
                objectFit="cover"
                mirror={mirrorOf(bigStream)}
                zOrder={0}
              />
            ) : (
              <View style={styles.placeholder}>
                <PeerAvatar uri={avatarUrl} name={displayName} size={120} />
                <Text style={styles.placeholderName} numberOfLines={1}>
                  {displayName}
                </Text>
              </View>
            )}
          </View>
        </TouchableWithoutFeedback>

        {overlayText && (
          <View style={[styles.overlayPill, bigStream ? { top: insets.top + 80 } : { bottom: insets.bottom + 180 }]} pointerEvents="none">
            {reconnecting && <Ionicons name="sync" size={14} color="#FDE68A" />}
            {connected && !showRemote && !reconnecting && remoteVideoOff && (
              <Ionicons name="videocam-off" size={14} color="#E5E7EB" />
            )}
            <Text style={styles.overlayText} numberOfLines={2}>
              {overlayText}
            </Text>
          </View>
        )}

        {pipStream && (
          <Animated.View {...pip.panHandlers} style={[styles.pip, { transform: pip.pos.getTranslateTransform() }]}>
            <RTCView
              key={keyOf(pipStream)}
              streamURL={pipStream.toURL()}
              style={StyleSheet.absoluteFill}
              objectFit="cover"
              mirror={mirrorOf(pipStream)}
              zOrder={1}
            />
          </Animated.View>
        )}

        {showStats && <StatsOverlay getCallStats={getCallStats} top={insets.top + 70} />}

        <Animated.View
          style={[styles.topBar, { paddingTop: insets.top + 8, opacity: fade }]}
          pointerEvents={controlsShown ? "box-none" : "none"}
        >
          <LinearGradient colors={["rgba(0,0,0,0.6)", "transparent"]} style={StyleSheet.absoluteFill} pointerEvents="none" />
          <TouchableOpacity
            onPress={onToggleMinimize}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            accessibilityLabel={t("call.minimize")}
            style={styles.topBtn}
          >
            <Ionicons name="chevron-down" size={28} color="#FFFFFF" />
          </TouchableOpacity>
          <View style={styles.topInfo}>
            <Text style={styles.topName} numberOfLines={1}>
              {displayName}
            </Text>
            <Text style={styles.topStatus} onPress={onBadgePress} suppressHighlighting>
              {connected ? statusText : t("call.videoCall")}
            </Text>
          </View>
          <View style={{ width: 40 }} />
        </Animated.View>

        <Animated.View
          style={[styles.bottomBar, { paddingBottom: insets.bottom + 20, opacity: fade }]}
          pointerEvents={controlsShown ? "box-none" : "none"}
        >
          <LinearGradient colors={["transparent", "rgba(0,0,0,0.7)"]} style={StyleSheet.absoluteFill} pointerEvents="none" />
          <View style={styles.controlsRow}>
            <RoundButton
              icon="camera-reverse"
              label={t("call.switchCamera")}
              disabled={!showLocal}
              onPress={withKeepAlive(onSwitchCamera)}
            />
            <RoundButton
              icon={isVideoOff ? "videocam-off" : "videocam"}
              label={isVideoOff ? t("call.cameraOn") : t("call.cameraOff")}
              active={isVideoOff}
              onPress={withKeepAlive(onToggleVideo)}
            />
            <RoundButton
              icon={isMuted ? "mic-off" : "mic"}
              label={isMuted ? t("call.unmute") : t("call.mute")}
              active={isMuted}
              onPress={withKeepAlive(onToggleMute)}
            />
            <RoundButton
              icon={isSpeakerOn ? "volume-high" : "volume-medium"}
              label={isSpeakerOn ? t("call.speakerOn") : t("call.speaker")}
              onPress={withKeepAlive(onToggleSpeaker)}
            />
            <RoundButton icon={<EndCallIcon size={26} />} label={t("call.end")} danger size={64} onPress={onEndCall} />
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000" },
  placeholder: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#0B130E",
  },
  placeholderName: {
    marginTop: 16,
    fontSize: 22,
    fontWeight: "700",
    color: "#FFFFFF",
    paddingHorizontal: 24,
  },
  overlayPill: {
    position: "absolute",
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    maxWidth: "85%",
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 18,
    backgroundColor: "rgba(0,0,0,0.55)",
  },
  overlayText: { flexShrink: 1, fontSize: 14, fontWeight: "500", color: "#F3F4F6" },
  pip: {
    position: "absolute",
    left: 0,
    top: 0,
    width: PIP_W,
    height: PIP_H,
    borderRadius: 14,
    overflow: "hidden",
    backgroundColor: "#111",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.35)",
    zIndex: 5,
    elevation: 6,
  },
  topBar: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingBottom: 24,
    zIndex: 10,
  },
  topBtn: { width: 40, alignItems: "flex-start" },
  topInfo: { flex: 1, alignItems: "center" },
  topName: { fontSize: 17, fontWeight: "700", color: "#FFFFFF" },
  topStatus: { fontSize: 13, color: "#D1D5DB", marginTop: 2 },
  bottomBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 40,
    zIndex: 10,
  },
  controlsRow: {
    flexDirection: "row",
    justifyContent: "space-evenly",
    alignItems: "center",
    paddingHorizontal: 12,
  },
});

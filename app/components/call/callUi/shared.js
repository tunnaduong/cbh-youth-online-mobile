import React, { useEffect, useMemo, useRef, useState } from "react";
import { Animated, PanResponder, Platform, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import FastImage from "../../FastImage";

export const formatDuration = (seconds) => {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
};

export const liveVideoTracks = (stream) =>
  stream ? stream.getVideoTracks().filter((t) => t.readyState !== "ended") : [];

export const hasLiveVideo = (stream) => liveVideoTracks(stream).length > 0;

export function resolvePeer(call, userInfo, t) {
  const isOutgoing =
    (userInfo?.id && (call.caller?.id === userInfo.id || call.caller_id === userInfo.id)) ||
    (userInfo?.username && call.caller?.username === userInfo.username);
  const peer = isOutgoing ? call.receiver || call.participant || {} : call.caller || {};
  const displayName = peer.profile_name || peer.name || peer.username || t("call.voiceCall");
  const avatarUrl =
    peer.avatar_url ||
    (peer.username ? `https://api.chuyenbienhoa.com/v1.0/users/${peer.username}/avatar` : null);
  return { peer, displayName, avatarUrl };
}

export function statusTextOf(callStatus, callDuration, t) {
  if (callStatus === "connected") return formatDuration(callDuration);
  if (callStatus === "ringing" || callStatus === "ringingOutward") return t("call.callingStatus");
  return t("call.connecting");
}

// Remote video is judged by the media, not by the peer's "camera off" signal
// alone: a lost or reordered video_state must never hide frames that arrive.
// A disabled camera still sends ~1 black frame/s, so require a real frame rate.
const MIN_FPS = 5;
export function useCallMediaState(getCallStats, active) {
  const [state, setState] = useState({ flowing: false, connection: null });
  const last = useRef(null);
  useEffect(() => {
    if (!active) {
      setState({ flowing: false, connection: null });
      last.current = null;
      return;
    }
    const id = setInterval(() => {
      const s = getCallStats?.();
      if (!s?.at) return;
      const frames = s.videoIn?.frames;
      const prev = last.current;
      if (prev && s.at === prev.at) return;
      last.current = { frames, at: s.at };
      let flowing = false;
      if (prev && frames != null && prev.frames != null) {
        flowing = ((frames - prev.frames) * 1000) / (s.at - prev.at) >= MIN_FPS;
      }
      setState((old) =>
        old.flowing === flowing && old.connection === s.connection ? old : { flowing, connection: s.connection }
      );
    }, 1000);
    return () => clearInterval(id);
  }, [getCallStats, active]);
  return state;
}

/** Draggable box that snaps to the nearer side; a tap without drag calls onTap. */
export function useDraggable({ width, height, initial, bounds, onTap }) {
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

export function StatsOverlay({ getCallStats, top = 110 }) {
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
    <View style={[styles.statsBox, { top }]} pointerEvents="none">
      {lines.map((l, i) => (
        <Text key={i} style={styles.statsText}>
          {l}
        </Text>
      ))}
    </View>
  );
}

/** Taps the call badge 5x quickly to toggle the stats overlay. */
export function useStatsToggle() {
  const [showStats, setShowStats] = useState(false);
  const taps = useRef({ n: 0, at: 0 });
  const onBadgePress = () => {
    const now = Date.now();
    const s = taps.current;
    s.n = now - s.at < 600 ? s.n + 1 : 1;
    s.at = now;
    if (s.n >= 5) {
      s.n = 0;
      setShowStats((v) => !v);
    }
  };
  return { showStats, onBadgePress };
}

export function PeerAvatar({ uri, name, size }) {
  const r = size / 2;
  return uri ? (
    <FastImage source={{ uri }} style={{ width: size, height: size, borderRadius: r }} resizeMode="cover" />
  ) : (
    <View style={[styles.avatarPlaceholder, { width: size, height: size, borderRadius: r }]}>
      <Text style={[styles.avatarInitial, { fontSize: size * 0.4 }]}>{name?.[0]?.toUpperCase() || "?"}</Text>
    </View>
  );
}

export function EndCallIcon({ size = 16 }) {
  return <Ionicons name="call" size={size} color="#FFFFFF" style={{ transform: [{ rotate: "135deg" }] }} />;
}

export function RoundButton({ icon, onPress, active, danger, disabled, label, size = 56, iconColor }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.8}
      accessibilityLabel={label}
      style={[
        styles.roundBtn,
        { width: size, height: size, borderRadius: size / 2 },
        active && styles.roundBtnActive,
        danger && styles.roundBtnDanger,
        disabled && { opacity: 0.4 },
      ]}
    >
      {typeof icon === "string" ? (
        <Ionicons name={icon} size={size * 0.45} color={iconColor || (active ? "#111827" : "#FFFFFF")} />
      ) : (
        icon
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  statsBox: {
    position: "absolute",
    left: 12,
    right: 12,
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
  avatarPlaceholder: {
    backgroundColor: "#16A34A",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarInitial: {
    fontWeight: "700",
    color: "#FFFFFF",
  },
  roundBtn: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.18)",
  },
  roundBtnActive: {
    backgroundColor: "#FFFFFF",
  },
  roundBtnDanger: {
    backgroundColor: "#EF4444",
  },
});

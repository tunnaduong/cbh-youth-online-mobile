import React from "react";
import { StyleSheet, Text, View } from "react-native";

/**
 * The role badge that follows a name everywhere a name is shown:
 *   [QTV] (quản trị viên, red), [GV] (giáo viên, blue) and [AI] (the Yoyo
 *   AI account, violet).
 * The API sends `is_admin` / `is_teacher` inside the author's
 * `profile_theme` (see `getStaffBadge`); the profile screen uses `role`.
 * Never green, so it can't be mistaken for the verified tick.
 *
 * A <Text>, so it also works nested inside another <Text> (where padding
 * and radius are ignored, the fill still shows).
 *
 * Props:
 *   kind - "admin" | "teacher" | "ai"
 *   size - the font size of the name it follows (default 14)
 *   boxed - a <View> pill instead of a <Text> (see below)
 *   tone - "solid" (white on red/blue, default) or "soft" (tinted pill with
 *          coloured text, for dense lists such as the notifications screen
 *          where a solid block shouts over the sentence). Boxed only.
 */
const BADGES = {
  admin: { text: "QTV", label: "Quản trị viên", color: "#ef4444", soft: "rgba(239,68,68,0.14)", softBorder: "rgba(239,68,68,0.35)" },
  teacher: { text: "GV", label: "Giáo viên", color: "#3b82f6", soft: "rgba(59,130,246,0.14)", softBorder: "rgba(59,130,246,0.35)" },
  ai: { text: "AI", label: "Trợ lý AI", color: "#8b5cf6", soft: "rgba(139,92,246,0.14)", softBorder: "rgba(139,92,246,0.35)" },
};

const StaffBadge = ({ kind, size = 14, style, boxed = false, tone = "solid" }) => {
  const badge = BADGES[kind];
  if (!badge) return null;

  const fontSize = Math.max(9, Math.round(size * 0.68));

  // `boxed`: a small rounded pill (a <View>), for a badge placed inline in
  // a <Text> where a nested <Text> would lose its padding and radius.
  if (boxed && tone === "soft") {
    // Inline in a <Text> a View sits on the baseline; nudge it down so its
    // middle lines up with the middle of the lowercase letters around it.
    const softFont = Math.max(9, Math.round(size * 0.66));
    const lineHeight = Math.round(softFont * 1.25);
    return (
      <View
        accessibilityLabel={badge.label}
        style={[
          styles.softPill,
          {
            backgroundColor: badge.soft,
            borderColor: badge.softBorder,
            marginLeft: Math.max(3, Math.round(size * 0.22)),
            paddingHorizontal: Math.max(4, Math.round(softFont * 0.5)),
            borderRadius: Math.round((lineHeight + 2) / 2),
            transform: [{ translateY: Math.round(size * 0.2) }],
          },
          style,
        ]}
      >
        <Text
          allowFontScaling={false}
          style={[styles.softText, { color: badge.color, fontSize: softFont, lineHeight }]}
        >
          {badge.text}
        </Text>
      </View>
    );
  }

  if (boxed) {
    return (
      <View
        accessibilityLabel={badge.label}
        style={[
          styles.pill,
          {
            backgroundColor: badge.color,
            marginLeft: Math.max(4, Math.round(size * 0.25)),
            paddingHorizontal: Math.max(4, Math.round(fontSize * 0.45)),
            borderRadius: Math.round(fontSize * 0.4),
            transform: [{ translateY: Math.round(fontSize * 0.15) }],
          },
          style,
        ]}
      >
        <Text allowFontScaling={false} style={[styles.pillText, { fontSize, lineHeight: Math.round(fontSize * 1.3) }]}>
          {badge.text}
        </Text>
      </View>
    );
  }

  return (
    <Text
      accessibilityLabel={badge.label}
      allowFontScaling={false}
      style={[
        styles.badge,
        {
          backgroundColor: badge.color,
          fontSize,
          lineHeight: Math.round(fontSize * 1.25),
          marginLeft: Math.max(3, Math.round(size * 0.25)),
          paddingHorizontal: Math.max(3, Math.round(fontSize * 0.4)),
        },
        style,
      ]}
    >
      {badge.text}
    </Text>
  );
};

const styles = StyleSheet.create({
  pill: { paddingVertical: 1 },
  softPill: { paddingVertical: 1, borderWidth: StyleSheet.hairlineWidth },
  softText: { fontWeight: "700", letterSpacing: 0.5, fontStyle: "normal" },
  pillText: { color: "#fff", fontWeight: "800", letterSpacing: 0.4, fontStyle: "normal" },
  badge: {
    flexShrink: 0,
    color: "#fff",
    fontWeight: "700",
    fontStyle: "normal",
    letterSpacing: 0.3,
    borderRadius: 4,
    overflow: "hidden",
    paddingVertical: 1,
  },
});

export default StaffBadge;

import React from "react";
import { StyleSheet, Text } from "react-native";

/**
 * The role badge that follows a name everywhere a name is shown:
 *   [QTV] (quản trị viên, red) and [GV] (giáo viên, blue).
 * The API sends `is_admin` / `is_teacher` inside the author's
 * `profile_theme` (see `getStaffBadge`); the profile screen uses `role`.
 * Never green, so it can't be mistaken for the verified tick.
 *
 * A <Text>, so it also works nested inside another <Text> (where padding
 * and radius are ignored, the fill still shows).
 *
 * Props:
 *   kind - "admin" | "teacher"
 *   size - the font size of the name it follows (default 14)
 */
const BADGES = {
  admin: { text: "QTV", label: "Quản trị viên", color: "#ef4444" },
  teacher: { text: "GV", label: "Giáo viên", color: "#3b82f6" },
};

const StaffBadge = ({ kind, size = 14, style }) => {
  const badge = BADGES[kind];
  if (!badge) return null;

  const fontSize = Math.max(9, Math.round(size * 0.68));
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

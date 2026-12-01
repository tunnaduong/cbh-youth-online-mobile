import React from "react";
import { StyleSheet, Text } from "react-native";

/**
 * The [QTV] (quản trị viên) badge that follows an admin's name everywhere a
 * name is shown. The API sends `is_admin: true` inside the author's
 * `profile_theme` (see `isAdminTheme`); the profile screen uses `role`.
 *
 * A <Text>, so it also works nested inside another <Text> (where padding
 * and radius are ignored, the red fill still shows).
 */
const AdminBadge = ({ size = 14, style }) => {
  const fontSize = Math.max(9, Math.round(size * 0.68));
  return (
    <Text
      accessibilityLabel="Quản trị viên"
      allowFontScaling={false}
      style={[
        styles.badge,
        {
          fontSize,
          lineHeight: Math.round(fontSize * 1.25),
          marginLeft: Math.max(3, Math.round(size * 0.25)),
          paddingHorizontal: Math.max(3, Math.round(fontSize * 0.4)),
        },
        style,
      ]}
    >
      QTV
    </Text>
  );
};

const styles = StyleSheet.create({
  badge: {
    flexShrink: 0,
    backgroundColor: "#ef4444",
    color: "#fff",
    fontWeight: "700",
    fontStyle: "normal",
    letterSpacing: 0.3,
    borderRadius: 4,
    overflow: "hidden",
    paddingVertical: 1,
  },
});

export default AdminBadge;

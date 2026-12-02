import React from "react";
import { StyleSheet, Text } from "react-native";
import { getNameIcon, getNameIconTier, getStaffBadge, staffBadgeForRole } from "../../utils/profileTheme";
import TierIcon from "./TierIcon";
import StaffBadge from "./StaffBadge";
import { useTheme } from "../../contexts/ThemeContext";

/**
 * The small playful icon a Pro member (2000 points) picked to follow
 * their name. Renders nothing when the user has none.
 *
 * It is an emoji glyph drawn as text, on purpose: it must never be mistaken
 * for the verified badge (a green vector tick), so it has no tint, no circle
 * and no tick shape of its own. (The colour only matters for the rare glyph a
 * device draws as text instead of as an emoji.)
 *
 * Props:
 *   theme - `theme`/`profile_theme` of the user from the API, or null
 *   role  - the account's role, overriding the theme's `is_admin` /
 *           `is_teacher` flags ([QTV] / [GV] badge)
 *   size  - the font size of the name it follows (default 14)
 *   boxedBadge / badgeTone - passed to StaffBadge (`boxed`, `tone`)
 *   style - extra layout style (margins)
 *
 * It is a <Text>, so it can sit in a row next to the name or be nested inside
 * another <Text> (where the margin is ignored - put a space before it).
 */
const NameIcon = ({ theme, tier, role, size = 14, style, boxedBadge = false, badgeTone }) => {
  const { theme: appTheme } = useTheme();
  const glyph = getNameIcon(theme);
  // Admins get a [QTV] and teachers a [GV] badge after the icon. `role`
  // (the profile's) wins over the theme's flags when it is passed.
  // [AI] (Yoyo AI) always wins: the AI account's role is "user".
  const themeBadge = getStaffBadge(theme);
  const staff = themeBadge === "ai" ? "ai" : role !== undefined ? staffBadgeForRole(role) : themeBadge;
  const badge = staff ? <StaffBadge kind={staff} size={size} boxed={boxedBadge} tone={badgeTone} /> : null;

  // No glyph: the icon of a member tier - the one a Pro member picked, or
  // by default the tier the member is in (`tier`: for places where it does
  // not come inside the theme).
  if (!glyph) {
    const tierId = getNameIconTier(theme, tier);
    if (!tierId) return badge;
    return (
      <>
        <TierIcon
          tierId={tierId}
          size={Math.round(size * 0.95)}
          style={[styles.icon, { marginLeft: Math.max(3, Math.round(size * 0.25)) }, style]}
        />
        {badge}
      </>
    );
  }

  return (
    <>
      <Text
        // Decoration: a screen reader should read the name, not "fish".
        accessible={false}
        importantForAccessibility="no"
        style={[
          styles.icon,
          { color: appTheme.text, fontSize: size, marginLeft: Math.max(3, Math.round(size * 0.25)) },
          style,
        ]}
      >
        {glyph}
      </Text>
      {badge}
    </>
  );
};

const styles = StyleSheet.create({
  // Fixed size: in a name row it is the name that gives way, never the icon.
  icon: { flexShrink: 0, fontWeight: "normal" },
});

export default NameIcon;

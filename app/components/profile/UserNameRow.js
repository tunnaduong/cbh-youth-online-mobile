import React, { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import StyledName, { splitGraphemes } from "./StyledName";
import NameIcon from "./NameIcon";
import Verified from "../../assets/Verified";
import { getNameIcon, getNameIconTier } from "../../utils/profileTheme";

/**
 * One line holding a user's name and everything that belongs right after it:
 * their name icon (Pro), the verified tick, then whatever the caller
 * passes as children (date, role chip, "· 2h"...).
 *
 * The rule this component exists for: **the name is the only part that
 * gives way.** It is cut with "…" when the line is too short; the icon, the
 * tick and the trailing content keep their size and never drop to a second
 * line. (Putting the tick inside the name's <Text> - as the app used to -
 * broke with styled names: a name drawn in layers is a <View>, and a long
 * name pushed the tick under itself.)
 *
 * Props:
 *   name           - the display name (string)
 *   theme          - `theme`/`profile_theme` of the user from the API, or null
 *   variant        - StyledName variant: "compact" (lists, default) or "full"
 *   verified       - show the verified tick
 *   verifiedSize   - tick size (default: a little larger than the font)
 *   verifiedColor  - tick colour (pass theme.primary)
 *   showIcon       - false to leave the name icon out (default true)
 *   style          - TEXT style of the name (font size, weight, colour)
 *   containerStyle - layout style of the row (margins, flex)
 *   children       - trailing content; give each piece `flexShrink: 0`
 *   ...rest        - passed to the name (<Text> props such as onPress)
 */
const UserNameRow = React.memo(({
  name,
  theme,
  variant = "compact",
  verified = false,
  verifiedSize,
  verifiedColor,
  showIcon = true,
  // The member's tier (id or { id }) when it is not inside `theme`.
  tier,
  // The account's role; overrides the theme's is_admin / is_teacher flags
  // ([QTV] / [GV] badge).
  role,
  // A number (e.g. 2): the name may take up to that many lines, with the
  // badges inline right after its last word. A name too long for that is
  // shortened with "…" so the badges always stay visible.
  maxLines,
  style,
  containerStyle,
  children,
  ...rest
}) => {
  const fontSize = StyleSheet.flatten(style)?.fontSize || 14;
  const tick = verifiedSize || Math.round(fontSize * 1.1);

  if (maxLines) {
    return (
      <WrappedName
        {...{ name, theme, verified, tick, verifiedColor, showIcon, tier, role, fontSize, style, containerStyle, maxLines, rest }}
      >
        {children}
      </WrappedName>
    );
  }

  return (
    <View style={[styles.row, containerStyle]}>
      <StyledName
        theme={theme}
        variant={variant}
        {...rest}
        style={[style, styles.name]}
        numberOfLines={1}
        ellipsizeMode="tail"
      >
        {name ?? ""}
      </StyledName>
      {showIcon && <NameIcon theme={theme} tier={tier} role={role} size={fontSize} />}
      {verified && (
        <Verified width={tick} height={tick} color={verifiedColor} style={styles.tick} />
      )}
      {children}
    </View>
  );
});

const styles = StyleSheet.create({
  // minWidth 0 + flexShrink let the row itself be squeezed by its parent.
  row: { flexDirection: "row", alignItems: "center", flexShrink: 1, minWidth: 0 },
  // Works for both forms of StyledName: a <Text>, or the <View> of a layered
  // (outline / toon) name, whose own style already shrinks.
  name: { flexShrink: 1, minWidth: 0 },
  inlineTick: { transform: [{ translateY: 3 }] },
  tick: { marginLeft: 4, flexShrink: 0 },
});

/**
 * The name and its badges as one <Text>, so the badges sit right after the
 * last word. When the whole thing needs more than `maxLines` lines, the name
 * is cut shorter (with "…") until it fits - the badges are never cut.
 */
const WrappedName = ({
  name, theme, verified, tick, verifiedColor, showIcon, tier, role,
  fontSize, style, containerStyle, maxLines, rest, children,
}) => {
  const full = name ?? "";
  const [shown, setShown] = useState(full);
  useEffect(() => setShown(full), [full, maxLines, theme?.name_font]);

  const onTextLayout = (e) => {
    const lines = e.nativeEvent.lines || [];
    if (lines.length <= maxLines) return;
    const base = shown.endsWith("…") ? shown.slice(0, -1) : shown;
    const chars = splitGraphemes(base);
    if (chars.length <= 1) return;
    // Drop roughly what spills past the last allowed line, at least a char.
    const overflow = lines.slice(maxLines).reduce((n, l) => n + (l.text?.length || 0), 0);
    const cut = Math.max(1, Math.min(overflow, chars.length - 1));
    const next = chars.slice(0, -cut).join("").trimEnd();
    if (next.length > 0) setShown(next + "…");
  };

  // Nested <Text> (emoji or tier icon) ignores marginLeft inside a parent <Text>.
  const needsIconSpace = showIcon && Boolean(getNameIcon(theme) || getNameIconTier(theme, tier));

  return (
    <View style={containerStyle}>
      <Text style={style} onTextLayout={onTextLayout}>
        <StyledName theme={theme} variant="compact" style={style} {...rest}>
          {shown}
        </StyledName>
        {needsIconSpace ? " " : null}
        {showIcon && <NameIcon theme={theme} tier={tier} role={role} size={fontSize} boxedBadge />}
        {verified && (
          <>
            {" "}
            <Verified width={tick} height={tick} color={verifiedColor} style={styles.inlineTick} />
          </>
        )}
        {children}
      </Text>
    </View>
  );
};

export default UserNameRow;

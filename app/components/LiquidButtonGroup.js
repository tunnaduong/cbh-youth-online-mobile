import React, { useEffect, useState } from "react";
import {
  Pressable,
  View,
  StyleSheet,
} from "react-native";
import { useTheme } from "../contexts/ThemeContext";
import {
  LiquidGlassView,
  isIOS26Glass,
  glassTint,
  androidGlassPerfProps,
} from "./GlassModules";

const SCROLL_GLASS_THRESHOLD = 20;

const LiquidButtonGroup = ({
  actions = [],
  size = 44,
  borderRadius,
  scrollY,
  backgroundColor,
  forceNoGlass = false,
  style,
}) => {
  const { theme, isDarkMode, liquidGlassEnabled } = useTheme();
  const defaultRadius = borderRadius ?? size / 2;
  const usesIos26InteractiveGlass =
    isIOS26Glass && !!LiquidGlassView && liquidGlassEnabled && !forceNoGlass;

  const [showGlass, setShowGlass] = useState(
    !scrollY || scrollY.__getValue?.() > SCROLL_GLASS_THRESHOLD
  );

  useEffect(() => {
    if (!scrollY) {
      setShowGlass(true);
      return undefined;
    }
    setShowGlass(scrollY.__getValue?.() > SCROLL_GLASS_THRESHOLD);
    const id = scrollY.addListener(({ value }) => {
      const next = value > SCROLL_GLASS_THRESHOLD;
      setShowGlass((prev) => (prev === next ? prev : next));
    });
    return () => scrollY.removeListener(id);
  }, [scrollY]);

  if (!Array.isArray(actions) || actions.length === 0) {
    return null;
  }

  const pillStyle = [
    styles.pill,
    {
      height: size,
      borderRadius: defaultRadius,
      overflow: usesIos26InteractiveGlass && showGlass ? "visible" : "hidden",
    },
    style,
  ];

  const renderedActions = actions.map((action, index) => (
    <Pressable
      key={action.key ?? index}
      onPress={action.onPress}
      disabled={action.disabled}
      accessibilityRole="button"
      accessibilityLabel={action.accessibilityLabel}
      hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
      style={({ pressed }) => [
        styles.actionButton,
        { height: size },
        pressed && !action.disabled && styles.actionPressed,
        action.disabled && styles.actionDisabled,
      ]}
    >
      {action.icon}
    </Pressable>
  ));

  if (LiquidGlassView && showGlass && !forceNoGlass) {
    return (
      <LiquidGlassView
        variant={isIOS26Glass ? "regular" : "clear"}
        interactive={isIOS26Glass}
        tintColor={backgroundColor ?? glassTint(isDarkMode)}
        borderRadius={defaultRadius}
        style={[
          pillStyle,
          !liquidGlassEnabled && {
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: theme.border,
          },
        ]}
        {...androidGlassPerfProps}
      >
        {renderedActions}
      </LiquidGlassView>
    );
  }

  const isPlainFallback = !LiquidGlassView || forceNoGlass;

  return (
    <View
      style={[
        pillStyle,
        isPlainFallback
          ? {
              backgroundColor:
                backgroundColor ??
                (isDarkMode ? "rgba(18, 18, 18, 0.85)" : "rgba(255, 255, 255, 0.75)"),
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: theme.border,
            }
          : {
              backgroundColor: "transparent",
            },
      ]}
    >
      {renderedActions}
    </View>
  );
};

const styles = StyleSheet.create({
  pill: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 5,
    gap: 2,
  },
  actionButton: {
    minWidth: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  actionPressed: {
    opacity: 0.55,
  },
  actionDisabled: {
    opacity: 0.4,
  },
});

export default LiquidButtonGroup;

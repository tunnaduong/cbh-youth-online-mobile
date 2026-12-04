import React, { memo, useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Platform, Pressable, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import * as Haptics from "expo-haptics";
import { useTheme } from "../contexts/ThemeContext";
import { LiquidGlassView, isIOS26Glass, androidGlassPerfProps, glassTint } from "./GlassModules";

// ---------------------------------------------------------------------------
// LiquidTabBar - the glass capsule behind the main bottom bar and the chat
// gallery switcher, with an iOS 26-style "liquid" selection pill:
//   - on iOS 26+, the outer bar is a pure untinted native UIGlassEffect
//     (variant="regular", interactive) and pressing, dragging or switching tabs
//     lifts a real native clear UIGlassEffect (variant="clear") lens overlay
//     above the icons so UIKit optically refracts and magnifies them in place;
//   - the pill can be grabbed anywhere on the bar and dragged; it follows the
//     finger, rubber-bands past the ends and springs to the nearest tab;
//   - it stretches along the drag with speed and squashes across it, and grows
//     while held (the lens lifting off the glass);
//   - the icons under it swell and swap to their active look as it passes, and
//     their neighbours are nudged aside, as if the glass displaced them.
// On Android and iOS < 26 the pill stays plain Views (no second per-frame AGSL
// shader on Android). Taps and long-presses still go to the buttons: the pan
// only activates after a horizontal move.
// ---------------------------------------------------------------------------

const SPRING = { damping: 17, stiffness: 230, mass: 0.8 };
const PRESS_SPRING = { damping: 14, stiffness: 260, mass: 0.6 };
const TAP_LIFT_SPRING = { damping: 16, stiffness: 320, mass: 0.5 };

const clamp = (v, lo, hi) => {
  "worklet";
  return Math.min(hi, Math.max(lo, v));
};

// Past either end the pill follows the finger at a third of the distance.
const rubberBand = (v, lo, hi) => {
  "worklet";
  if (v < lo) return lo - (lo - v) * 0.33;
  if (v > hi) return hi + (v - hi) * 0.33;
  return v;
};

const TabItem = memo(
  ({
    item,
    index,
    slot,
    x,
    pressed,
    inactiveColor,
    activeColor,
    badgeBorderColor,
    reduceMotion,
    useNativeIos26Glass,
    onPress,
  }) => {
    const proximity = useAnimatedStyle(() => {
      const d = Math.abs(x.value - index * slot.value);
      const p = slot.value > 0 ? clamp(1 - d / slot.value, 0, 1) : 0;
      return { opacity: 1 - p };
    });
    const activeLayer = useAnimatedStyle(() => {
      const d = Math.abs(x.value - index * slot.value);
      const p = slot.value > 0 ? clamp(1 - d / slot.value, 0, 1) : 0;
      return { opacity: p };
    });
    const wrapper = useAnimatedStyle(() => {
      const signed = index * slot.value - x.value;
      const d = Math.abs(signed);
      const s = slot.value || 1;
      const p = clamp(1 - d / s, 0, 1);
      if (reduceMotion) return { transform: [{ scale: 1 }] };
      // Swell under the lens, nudge neighbours away from it while it is held.
      const swell = 1 + 0.14 * p * pressed.value;
      const near = clamp(1 - d / (s * 1.6), 0, 1) * (1 - p);
      const nudge = Math.sign(signed) * 2.5 * near * pressed.value;
      return { transform: [{ translateX: nudge }, { scale: swell }] };
    });

    const badge = item.badge || 0;
    const content = (
      <Animated.View style={[styles.iconWrap, wrapper]}>
        <Animated.View style={proximity}>
          {item.render({ focused: false, color: inactiveColor })}
        </Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, styles.iconWrap, activeLayer]}>
          {item.render({ focused: true, color: activeColor })}
        </Animated.View>
        {badge > 0 && (
          <View style={[styles.badge, { borderColor: badgeBorderColor }]}>
            <Text style={styles.badgeText}>{badge > 99 ? "99+" : badge}</Text>
          </View>
        )}
      </Animated.View>
    );

    if (useNativeIos26Glass) {
      return (
        <Pressable
          style={styles.button}
          onPress={() => onPress(item.key)}
          onLongPress={item.onLongPress}
          delayLongPress={450}
          accessibilityRole="tab"
          accessibilityState={{ selected: !!item.focused }}
          accessibilityLabel={item.label}
        >
          {content}
        </Pressable>
      );
    }

    return (
      <TouchableOpacity
        style={styles.button}
        onPress={() => onPress(item.key)}
        onLongPress={item.onLongPress}
        delayLongPress={450}
        activeOpacity={0.75}
        accessibilityRole="tab"
        accessibilityState={{ selected: !!item.focused }}
        accessibilityLabel={item.label}
      >
        {content}
      </TouchableOpacity>
    );
  }
);

const LiquidTabBar = ({
  items,
  activeKey,
  onSelect,
  height = 58,
  radius = height / 2,
  inset = 5,
  width,
  style,
}) => {
  const { isDarkMode, liquidGlassEnabled } = useTheme();
  const count = items.length;
  const activeIndex = Math.max(0, items.findIndex((i) => i.key === activeKey));
  const pillHeight = height - inset * 2;
  const pillRadius = Math.round(pillHeight / 2);

  const [track, setTrack] = useState({ w: 0, h: 0 });
  const [reduceMotion, setReduceMotion] = useState(false);
  const [lensActive, setLensActive] = useState(false);
  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then((v) => mounted && setReduceMotion(!!v))
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.("reduceMotionChanged", setReduceMotion);
    return () => {
      mounted = false;
      sub?.remove?.();
    };
  }, []);

  const flatGlass = !!LiquidGlassView && !liquidGlassEnabled;
  const useNativeIos26Glass = isIOS26Glass && !!LiquidGlassView && liquidGlassEnabled;

  const slotPx = count > 0 ? track.w / count : 0;
  const slot = useSharedValue(0);
  const x = useSharedValue(0);
  const pressed = useSharedValue(0);
  const vel = useSharedValue(0);
  const startX = useSharedValue(0);
  const lastIdx = useSharedValue(activeIndex);
  const dragging = useSharedValue(0);
  const grabbed = useSharedValue(0);
  const ios26LensSV = useSharedValue(useNativeIos26Glass ? 1 : 0);
  const measured = useRef(false);
  const prevActiveIndexRef = useRef(activeIndex);
  const skipNextTapLensRef = useRef(-1);

  useEffect(() => {
    ios26LensSV.value = useNativeIos26Glass ? 1 : 0;
    if (!useNativeIos26Glass) {
      setLensActive(false);
    }
  }, [useNativeIos26Glass, ios26LensSV]);

  // On iOS 26+ the clear LiquidGlassView lens renders as an unclipped sibling
  // overlay so it can lift past the bar rim like native UITabBar; on other
  // platforms the clipped bar caps growth to stay inside the inset.
  const maxGrow = useNativeIos26Glass ? 0.2 : Math.min(0.12, (inset - 1) / pillHeight);
  const stretchOn = !reduceMotion;

  const surface = isDarkMode ? "rgba(22, 22, 26, 0.86)" : "rgba(255, 255, 255, 0.86)";
  const border = isDarkMode ? "rgba(255, 255, 255, 0.12)" : "rgba(0, 0, 0, 0.07)";
  const indicatorColor = isDarkMode ? "rgba(255, 255, 255, 0.14)" : "rgba(0, 0, 0, 0.065)";
  const heldFill = isDarkMode ? "rgba(255, 255, 255, 0.16)" : "rgba(255, 255, 255, 0.55)";
  const heldRim = isDarkMode ? "rgba(255, 255, 255, 0.42)" : "rgba(255, 255, 255, 0.95)";
  const activeColor = isDarkMode ? "#FFFFFF" : "#111827";
  const inactiveColor = isDarkMode ? "rgba(255, 255, 255, 0.72)" : "rgba(17, 24, 39, 0.78)";
  // On iOS 26+, leave tintColor undefined so UIGlassEffect renders Apple's pure
  // adaptive Liquid Glass (no dark/white pigment wash muting specular highlights
  // or optical refraction); Appearance.setColorScheme handles dark/light mode.
  const tabGlassTint = useNativeIos26Glass ? undefined : glassTint(isDarkMode);

  const activateLens = useCallback(() => {
    setLensActive(true);
  }, []);
  const deactivateLens = useCallback(() => {
    setLensActive(false);
  }, []);

  // Keep the shared slot width and position in step with layout / navigation.
  useEffect(() => {
    slot.value = slotPx;
    if (slotPx <= 0) return;
    const target = activeIndex * slotPx;
    const indexChanged = prevActiveIndexRef.current !== activeIndex;
    prevActiveIndexRef.current = activeIndex;

    if (!measured.current) {
      measured.current = true;
      x.value = target;
    } else if (skipNextTapLensRef.current === activeIndex) {
      // Drag release already launched the velocity-preserving landing spring.
      skipNextTapLensRef.current = -1;
    } else if (!dragging.value) {
      if (indexChanged && useNativeIos26Glass && !reduceMotion) {
        setLensActive(true);
        pressed.value = withSequence(
          withSpring(0.75, TAP_LIFT_SPRING),
          withSpring(0, PRESS_SPRING, (finished) => {
            "worklet";
            if (finished && !dragging.value && !grabbed.value && ios26LensSV.value) {
              scheduleOnRN(deactivateLens);
            }
          })
        );
      }
      x.value = reduceMotion ? withTiming(target, { duration: 160 }) : withSpring(target, SPRING);
    }
    lastIdx.value = activeIndex;
  }, [
    slotPx,
    activeIndex,
    reduceMotion,
    useNativeIos26Glass,
    slot,
    x,
    pressed,
    dragging,
    grabbed,
    ios26LensSV,
    lastIdx,
    deactivateLens,
  ]);

  const tick = useCallback(() => {
    Haptics.selectionAsync().catch(() => {});
  }, []);
  const grab = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }, []);
  const choose = useCallback(
    (index) => {
      const item = items[index];
      if (item && item.key !== activeKey) {
        skipNextTapLensRef.current = index;
        onSelect(item.key);
      }
    },
    [items, activeKey, onSelect]
  );

  const pan = usePanGesture({
    // Horizontal moves only, so vertical scrolls above the bar and taps on the
    // buttons are untouched.
    activeOffsetX: [-7, 7],
    failOffsetY: [-24, 24],
    onBegin: (e) => {
      "worklet";
      const s = slot.value;
      if (s <= 0) return;
      // Pressing on the pill itself makes the lens "grab" right away.
      if (e.x >= x.value && e.x <= x.value + s) {
        grabbed.value = 1;
        pressed.value = withSpring(1, PRESS_SPRING);
        if (ios26LensSV.value) {
          scheduleOnRN(activateLens);
        }
        scheduleOnRN(grab);
      }
    },
    onActivate: (e) => {
      "worklet";
      const s = slot.value;
      if (s <= 0) return;
      dragging.value = 1;
      grabbed.value = 1;
      if (ios26LensSV.value) {
        scheduleOnRN(activateLens);
      }
      // Dragging from elsewhere on the bar: the pill jumps under the finger.
      const inside = e.x >= x.value && e.x <= x.value + s;
      if (!inside) {
        const target = clamp(e.x - s / 2, 0, s * (count - 1));
        x.value = withSpring(target, SPRING);
        pressed.value = withSpring(1, PRESS_SPRING);
        scheduleOnRN(grab);
        startX.value = target - 0;
      } else {
        startX.value = x.value;
      }
      lastIdx.value = Math.round(startX.value / s);
    },
    onUpdate: (e) => {
      "worklet";
      const s = slot.value;
      if (s <= 0) return;
      const max = s * (count - 1);
      const next = rubberBand(startX.value + e.translationX, 0, max);
      x.value = next;
      vel.value = e.velocityX;
      const idx = clamp(Math.round(next / s), 0, count - 1);
      if (idx !== lastIdx.value) {
        lastIdx.value = idx;
        scheduleOnRN(tick);
      }
    },
    onDeactivate: (e) => {
      "worklet";
      const s = slot.value;
      if (s <= 0) return;
      dragging.value = 0;
      // Land where the flick would carry the pill, not just where it is.
      const projected = x.value + e.velocityX * 0.1;
      const idx = clamp(Math.round(projected / s), 0, count - 1);
      x.value = withSpring(idx * s, { ...SPRING, velocity: e.velocityX });
      vel.value = withTiming(0, { duration: 380 });
      scheduleOnRN(choose, idx);
    },
    onFinalize: () => {
      "worklet";
      if (!grabbed.value) return;
      grabbed.value = 0;
      dragging.value = 0;
      pressed.value = withSpring(0, PRESS_SPRING, (finished) => {
        "worklet";
        if (finished && !dragging.value && !grabbed.value && ios26LensSV.value) {
          scheduleOnRN(deactivateLens);
        }
      });
    },
  });

  const pillStyle = useAnimatedStyle(() => {
    const s = slot.value;
    const absV = Math.abs(vel.value);
    const stretch = stretchOn ? clamp(absV / 3600, 0, 0.24) : 0;
    const grow = stretchOn ? maxGrow * pressed.value : 0;
    const sx = 1 + stretch + grow;
    const sy = 1 - stretch * 0.34 + grow;
    // Offset only by velocity stretch so holding in place expands symmetrically.
    const dir = vel.value >= 0 ? 1 : -1;
    const lead = dir * stretch * s * 0.5;
    const restingOpacity = ios26LensSV.value
      ? interpolate(pressed.value, [0, 0.35], [1, 0], Extrapolation.CLAMP)
      : 1;
    return {
      width: s,
      opacity: s > 0 ? restingOpacity : 0,
      transform: [{ translateX: x.value + lead }, { scaleX: sx }, { scaleY: sy }],
    };
  });

  // Never animate opacity on a UIVisualEffectView (breaks native iOS 26 glass
  // compositing); transform-only motion keeps the clear lens crisp at 120fps.
  const lensStyle = useAnimatedStyle(() => {
    const s = slot.value;
    const absV = Math.abs(vel.value);
    const stretch = stretchOn ? clamp(absV / 3600, 0, 0.24) : 0;
    const grow = stretchOn ? maxGrow * pressed.value : 0;
    const sx = 1 + stretch + grow;
    const sy = 1 - stretch * 0.34 + grow;
    const dir = vel.value >= 0 ? 1 : -1;
    const lead = dir * stretch * s * 0.5;
    return {
      width: s,
      transform: [{ translateX: x.value + lead }, { scaleX: sx }, { scaleY: sy }],
    };
  });

  const heldStyle = useAnimatedStyle(() => ({ opacity: pressed.value }));

  const NavGlassWrapper = LiquidGlassView ?? View;

  return (
    <View style={[styles.root, { height, width }, style]}>
      <NavGlassWrapper
        {...(LiquidGlassView
          ? {
              variant: "regular",
              interactive: true,
              tintColor: tabGlassTint,
              borderRadius: Math.round(radius),
              ...androidGlassPerfProps,
            }
          : {})}
        renderToHardwareTextureAndroid
        style={[
          {
            flex: 1,
            borderRadius: radius,
            paddingHorizontal: inset,
            backgroundColor: LiquidGlassView ? "transparent" : surface,
            borderWidth: useNativeIos26Glass ? 0 : 1,
            borderColor: border,
            flexDirection: "row",
            alignItems: "center",
            elevation: useNativeIos26Glass ? 0 : 10,
            shadowColor: "#000",
            shadowOpacity: useNativeIos26Glass ? 0 : isDarkMode ? 0.32 : 0.12,
            shadowOffset: { width: 0, height: 6 },
            shadowRadius: 16,
            overflow: useNativeIos26Glass ? "visible" : "hidden",
          },
          // Android's elevation shadow is always black and ignores the radius.
          ((Platform.OS === "android" && isDarkMode) || flatGlass) && {
            elevation: 0,
            shadowOpacity: 0,
          },
        ]}
      >
        <GestureDetector gesture={pan}>
          <View
            style={styles.track}
            onLayout={(e) => {
              const { width: w, height: h } = e.nativeEvent.layout;
              if (w !== track.w || h !== track.h) setTrack({ w, h });
            }}
          >
            {slotPx > 0 && (
              <Animated.View
                pointerEvents="none"
                renderToHardwareTextureAndroid
                style={[
                  {
                    position: "absolute",
                    left: 0,
                    top: (track.h - pillHeight) / 2,
                    height: pillHeight,
                    borderRadius: pillHeight / 2,
                    backgroundColor: indicatorColor,
                  },
                  pillStyle,
                ]}
              >
                {!useNativeIos26Glass && (
                  /* Non-iOS-26 held lens fallback: brighter body and a light-catching rim. */
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      StyleSheet.absoluteFill,
                      {
                        borderRadius: pillHeight / 2,
                        backgroundColor: heldFill,
                        borderWidth: 1,
                        borderColor: heldRim,
                      },
                      heldStyle,
                    ]}
                  />
                )}
              </Animated.View>
            )}
            {items.map((item, index) => (
              <TabItem
                key={item.key}
                item={{ ...item, focused: item.key === activeKey }}
                index={index}
                slot={slot}
                x={x}
                pressed={pressed}
                inactiveColor={inactiveColor}
                activeColor={activeColor}
                badgeBorderColor={isDarkMode ? "#1E1E24" : "#FFFFFF"}
                reduceMotion={reduceMotion}
                useNativeIos26Glass={useNativeIos26Glass}
                onPress={onSelect}
              />
            ))}
          </View>
        </GestureDetector>
      </NavGlassWrapper>

      {/* Native iOS 26 clear Liquid Glass magnifying lens overlay: sits above the
          outer regular-glass capsule and tab icons so UIKit optically refracts
          and magnifies them while pressed, dragged, or gliding between tabs. */}
      {useNativeIos26Glass && lensActive && slotPx > 0 && (
        <View pointerEvents="none" style={[styles.lensOverlay, { left: inset, right: inset }]}>
          <Animated.View
            pointerEvents="none"
            style={[
              {
                position: "absolute",
                left: 0,
                top: (track.h - pillHeight) / 2,
                width: slotPx,
                height: pillHeight,
                borderRadius: pillHeight / 2,
              },
              lensStyle,
            ]}
          >
            <LiquidGlassView
              variant="clear"
              interactive
              borderRadius={pillRadius}
              style={styles.lensGlass}
            />
          </Animated.View>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    overflow: "visible",
  },
  track: {
    flex: 1,
    // The bar centres its children, which would shrink the track to its
    // content height and leave the buttons (height: 100%) off-centre.
    alignSelf: "stretch",
    flexDirection: "row",
    alignItems: "center",
  },
  lensOverlay: {
    position: "absolute",
    top: 0,
    bottom: 0,
    overflow: "visible",
  },
  lensGlass: {
    flex: 1,
    width: "100%",
    height: "100%",
    backgroundColor: "transparent",
    overflow: "visible",
  },
  button: {
    flex: 1,
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
  },
  iconWrap: {
    alignItems: "center",
    justifyContent: "center",
  },
  badge: {
    position: "absolute",
    top: -5,
    right: -9,
    backgroundColor: "#FF3B30",
    borderRadius: 9,
    minWidth: 17,
    height: 17,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3.5,
    borderWidth: 1.5,
  },
  badgeText: {
    color: "#FFFFFF",
    fontSize: 9.5,
    fontWeight: "700",
    lineHeight: 12,
  },
});

export default memo(LiquidTabBar);

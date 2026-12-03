import React from "react";
import { Platform, StyleSheet, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useTheme } from "../contexts/ThemeContext";

// ---------------------------------------------------------------------------
// react-native-liquid-glassmorphism - single cross-platform glass component.
// Replaces the old per-platform stack (@callstack/liquid-glass +
// @sbaiahmed1/react-native-blur on iOS, liquid-glass-kit on Android). The
// library handles OS-version tiering internally:
//   iOS 26+   -> native UIGlassEffect
//   iOS 15-25 -> UIBlurEffect frosted fallback (no separate BlurView needed)
//   Android 33+ -> AGSL refraction shader
//   Android 31-32 -> blur + tint (no refraction)
//   Android <31 -> translucent tint only
// so there is no more JS-side OS-version branching for the glass itself -
// every call site just renders <LiquidGlassView>.
//
// It also has no "provider" concept (unlike liquid-glass-kit's
// LiquidGlassProvider/providerId pairing) - each <LiquidGlassView> captures
// its own backdrop independently, so AndroidGlassBackdrop below is kept only
// as a passthrough for the ~30 existing call sites that still wrap screen
// content in it.
// ---------------------------------------------------------------------------
let RealLiquidGlassView = null;
let isGlassAvailable = false;

try {
  const Lib = require("react-native-liquid-glassmorphism");
  RealLiquidGlassView = Lib.LiquidGlassView;
  isGlassAvailable = !!RealLiquidGlassView;
  console.log(`[GlassModules] react-native-liquid-glassmorphism loaded: ${isGlassAvailable} (platform=${Platform.OS})`);
} catch (error) {
  console.warn("Failed to load react-native-liquid-glassmorphism:", error);
  console.log("[GlassModules] react-native-liquid-glassmorphism: NOT available");
}

// ---------------------------------------------------------------------------
// iOS below 26 has no system liquid glass, and the library's fallback there is
// a plain frosted UIBlurEffect. With "Liquid glass effect" on, those versions
// get this instead: an expo-blur system material (Gaussian blur, drawn by the
// OS compositor - no per-frame work in JS), kept light and nearly untinted,
// with a sheen and a bright rim (see BlurGlassView), which is what makes a
// blurred panel read as glass. Nothing in it animates, so scrolling stays
// smooth. iOS 26+ keeps the real UIGlassEffect, Android keeps its shader.
//
// expo-blur is loaded in a try block and its native side is looked up first:
// JS that reaches a build made before the package was added keeps the
// library's fallback instead of crashing on a missing view.
//
// The lookup accepts any of the ways the module can show up. It used to ask
// only for a view named "ExpoBlurView"; a module registers its one view as
// its default view, so that lookup can come back empty on a build that does
// have expo-blur - and then this whole blur glass was silently never used.
// ---------------------------------------------------------------------------
const hasNativeBlur = () => {
  const expo = globalThis.expo;
  if (!expo) return false;
  try {
    if (expo.modules?.ExpoBlur) return true;
  } catch (error) {}
  try {
    if (expo.getViewConfig?.("ExpoBlur")) return true;
  } catch (error) {}
  try {
    if (expo.getViewConfig?.("ExpoBlur", "ExpoBlurView")) return true;
  } catch (error) {}
  return false;
};

const isIOS26Glass =
  Platform.OS === "ios" && parseInt(String(Platform.Version), 10) >= 26;

let BlurView = null;
if (Platform.OS === "ios" && !isIOS26Glass) {
  try {
    if (hasNativeBlur()) {
      BlurView = require("expo-blur").BlurView;
    }
  } catch (error) {
    BlurView = null;
  }
}
console.log(`[GlassModules] blur glass (iOS < 26): ${BlurView ? "on" : "off"}`);

// What makes this read as liquid glass rather than a frosted panel, without
// the refraction only the system can do:
//   - a light blur (low intensity on the thinnest system material), so what
//     is behind stays recognisable instead of turning into a flat fog;
//   - almost no tint over it - the surface is mostly what is behind it;
//   - light caught on the edges: a bright rim on the top / left where light
//     would hit, a faint one on the bottom / right, over a hairline outline;
//   - a soft sheen falling off from the top-left corner.
// All static layers drawn by the compositor - nothing here animates.
const BlurGlassView = ({ variant = "regular", tintColor, style, borderRadius, children }) => {
  const { isDarkMode } = useTheme();
  const flat = StyleSheet.flatten(style) || {};
  const radius = borderRadius ?? flat.borderRadius ?? 0;
  const isClear = variant === "clear";
  // The default glass tint is tuned for real glass; over a blur it would
  // double up with the material's own tint, so it is nearly dropped here. A
  // custom tint (a LiquidButton's own colour) is the surface the caller asked
  // for and is kept.
  const isDefaultTint = tintColor == null || tintColor === glassTint(isDarkMode);
  const overlay = isDefaultTint
    ? isDarkMode
      ? isClear ? "rgba(20, 20, 22, 0.16)" : "rgba(22, 22, 26, 0.32)"
      : isClear ? "rgba(255, 255, 255, 0.10)" : "rgba(255, 255, 255, 0.36)"
    : tintColor;

  return (
    <View
      style={[
        style,
        { overflow: "hidden", backgroundColor: "transparent" },
        borderRadius != null && { borderRadius },
      ]}
    >
      <BlurView
        pointerEvents="none"
        intensity={isClear ? (isDarkMode ? 34 : 38) : (isDarkMode ? 58 : 68)}
        tint={
          isClear
            ? isDarkMode ? "systemUltraThinMaterialDark" : "systemUltraThinMaterialLight"
            : isDarkMode ? "systemChromeMaterialDark" : "systemChromeMaterialLight"
        }
        style={StyleSheet.absoluteFill}
      />
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: overlay }]} />
      {/* Sheen: light from the top-left, gone by the middle. */}
      <LinearGradient
        pointerEvents="none"
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        colors={
          isDarkMode
            ? ["rgba(255,255,255,0.14)", "rgba(255,255,255,0.03)", "rgba(255,255,255,0)", "rgba(255,255,255,0.04)"]
            : ["rgba(255,255,255,0.42)", "rgba(255,255,255,0.10)", "rgba(255,255,255,0)", "rgba(255,255,255,0.12)"]
        }
        locations={[0, 0.3, 0.65, 1]}
        style={StyleSheet.absoluteFill}
      />
      {/* Rim: bright where light lands (top, left), faint opposite. */}
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            borderRadius: radius,
            borderWidth: 1,
            borderTopColor: isDarkMode ? "rgba(255,255,255,0.30)" : "rgba(255,255,255,0.85)",
            borderLeftColor: isDarkMode ? "rgba(255,255,255,0.18)" : "rgba(255,255,255,0.60)",
            borderRightColor: isDarkMode ? "rgba(255,255,255,0.07)" : "rgba(255,255,255,0.28)",
            borderBottomColor: isDarkMode ? "rgba(255,255,255,0.05)" : "rgba(255,255,255,0.22)",
          },
        ]}
      />
      {/* Outline that keeps the shape readable over any background. */}
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            borderRadius: radius,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: isDarkMode ? "rgba(255,255,255,0.10)" : "rgba(0,0,0,0.06)",
          },
        ]}
      />
      {children}
    </View>
  );
};

// Settings' "Liquid glass effect" toggle (default on) reads/writes here, so
// this one component is the only place that needs to know about it - every
// call site across the app just keeps rendering <LiquidGlassView ...> with
// whatever tintColor/style/borderRadius/children it already passes, and
// gets the flat tinted look (the same style Android used before this
// library existed) instead of real glass when the user turns it off,
// without any of those call sites branching on the setting themselves.
// Every call site already passes tintColor as the intended surface color,
// so reusing it as a flat backgroundColor here is a faithful "glass off"
// look, not an approximation cobbled together separately per screen.
// Android only: no edge reflection.
//
// What showed "the content above" inside a glass surface is one specific part
// of the library's shader, named in its source (v1.0.0,
// LiquidGlassmorphismView.kt): the EDGE-REFLECTION BAND - "a lens band at the
// rim that folds the sample back on itself, so content near the edge appears
// mirrored - the inverted echo". It is broad (the outer third of the surface)
// and on a tab bar or a button it mirrors the rows right next to it.
//
// The library has a prop for exactly this: `edgeReflectionStrength`, 0 (off)
// to 1 (default), which "scales ONLY this reflection band - independent of
// thickness - so the upside-down edge echo can be calmed ... without
// flattening the whole lens". So the lens (`thickness`) stays as it was and
// only the mirror is switched off. Spread last on the view, so no call site
// can turn it back on. iOS is not touched (its glass is the system's).
const ANDROID_NO_EDGE_REFLECTION =
  Platform.OS === "android" ? { edgeReflectionStrength: 0 } : null;

// Android always renders the library's "clear" variant (whatever a call site
// asks for); iOS keeps the variant the call site passes. When the library is
// not installed in the build, `LiquidGlassView` below is null and every call
// site uses its own existing fallback.
const ANDROID_CLEAR_VARIANT =
  Platform.OS === "android" ? { variant: "clear" } : null;

const GatedLiquidGlassView = ({
  tintColor,
  style,
  borderRadius,
  children,
  ...rest
}) => {
  const { liquidGlassEnabled, isDarkMode } = useTheme();

  if (liquidGlassEnabled && BlurView) {
    return (
      <BlurGlassView variant={rest.variant} tintColor={tintColor} style={style} borderRadius={borderRadius}>
        {children}
      </BlurGlassView>
    );
  }

  if (liquidGlassEnabled) {
    const flatStyle = StyleSheet.flatten(style);
    const resolvedRadius =
      borderRadius != null ? borderRadius : flatStyle?.borderRadius;
    // On iOS 26+, the shared 0.4-alpha glassTint washes out UIGlassEffect's
    // native optical lensing/highlights; soften the default tint while keeping
    // explicit custom tints (e.g. colored buttons) intact.
    const effectiveTint =
      isIOS26Glass && tintColor === glassTint(isDarkMode)
        ? isDarkMode
          ? "rgba(18, 18, 22, 0.22)"
          : "rgba(255, 255, 255, 0.14)"
        : tintColor;
    // Interactive iOS 26 UIGlassEffect expands/stretches outside its resting
    // bounds on press-and-drag; keep overflow visible so it isn't clipped.
    const effectiveStyle =
      isIOS26Glass && rest.interactive ? [style, { overflow: "visible" }] : style;

    return (
      <RealLiquidGlassView
        tintColor={effectiveTint}
        style={effectiveStyle}
        borderRadius={resolvedRadius != null ? Math.round(resolvedRadius) : undefined}
        {...rest}
        {...ANDROID_CLEAR_VARIANT}
        {...ANDROID_NO_EDGE_REFLECTION}
      >
        {children}
      </RealLiquidGlassView>
    );
  }

  // `borderRadius` is an optional prop: most call sites never pass it and put
  // the radius in `style` instead. Spreading it unconditionally wrote
  // `borderRadius: undefined` *after* `style`, which in RN's style merge
  // overrides the style's own radius and squares the view off - that's what
  // put a hard-cornered box behind the round "+" tab button whenever the
  // Liquid glass setting was turned off. Only override when actually given.
  // Without the blur behind it, glassTint's 0.4 alpha reads as a see-through
  // smear rather than a surface. Swap the default glass tint for a mostly
  // opaque panel (One UI-style frosted surface); custom tints such as a
  // LiquidButton's own backgroundColor are kept as given.
  const fallbackColor =
    tintColor == null || tintColor === glassTint(isDarkMode)
      ? flatSurface(isDarkMode)
      : tintColor;

  // Transparent mode on iOS: a soft blur behind the translucent panel keeps
  // it legible over busy content.
  const softBlur = Platform.OS === "ios" && BlurView && fallbackColor === flatSurface(isDarkMode);

  return (
    <View
      style={[
        style,
        { backgroundColor: fallbackColor },
        softBlur && { overflow: "hidden" },
        borderRadius != null && { borderRadius },
      ]}
    >
      {softBlur ? (
        <BlurView
          pointerEvents="none"
          intensity={isDarkMode ? 36 : 44}
          tint={isDarkMode ? "systemThinMaterialDark" : "systemThinMaterialLight"}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      {children}
    </View>
  );
};

// Only wrap when the native module actually loaded - staying `null`
// otherwise preserves every call site's own existing fallback branch for
// "library unavailable on this device," which is a different case from
// "available but the user turned it off" (handled inside the wrapper
// above) and already has its own bespoke fallback styling per call site.
const LiquidGlassView = isGlassAvailable ? GatedLiquidGlassView : null;

// Passthrough - the new library needs no ancestor provider. Kept so existing
// <AndroidGlassBackdrop providerId="X" style={{flex:1}}> call sites across
// the app keep compiling unchanged; `style` still needs to land on a real
// View (most callers rely on it for flex:1 layout), `providerId` is simply
// unused now.
const AndroidGlassBackdrop = ({ style, children }) => (
  <View style={style}>{children}</View>
);

// "regular" glass with no explicit tintColor renders with the library's own
// default hue, which reads too light/washed-out in dark mode. Every call
// site should pass this so the glass tints dark in dark mode and light in
// light mode instead of always trending white.
const glassTint = (isDarkMode) =>
  isDarkMode ? "rgba(0, 0, 0, 0.4)" : "rgba(255, 255, 255, 0.4)";

// Flat surface used in place of glassTint when the user turns Liquid glass
// off. There is no blur in that mode, so it has to be nearly opaque to read
// as a panel - close to One UI's frosted bars/drawers.
//
// More see-through than before (was 0.9): on iOS a light blur sits behind it
// (see the flat branch of GatedLiquidGlassView) so 0.5 still reads as a
// panel; on Android there is no blur, so it stays a little denser (0.7).
const flatAlpha = () => (Platform.OS === "ios" && BlurView ? 0.5 : 0.7);
const flatSurface = (isDarkMode) =>
  isDarkMode ? `rgba(24, 24, 26, ${flatAlpha()})` : `rgba(250, 250, 252, ${flatAlpha()})`;

// On Android 13+ the library renders its full AGSL refraction shader every
// single frame for every mounted <LiquidGlassView> - capture backdrop -> GPU
// blur -> refraction, regardless of whether anyone is touching it. With
// `intensity`/`thickness` left at their defaults (60 / 1) everywhere, the nav
// pill + FAB alone run two full live shader passes at once, which is the
// main source of the reported Android lag. `intensity` scales the blur
// radius and `thickness` scales the refraction lens depth on Android only
// (both are no-ops on iOS, where the OS manages the real glass material), so
// dialing both down keeps the glass look while cutting the per-frame GPU
// cost. iOS is untouched since its cost is owned by the OS compositor, not us.
//
// Pinned back to 1.0.0 (from 1.2.1) - even after tuning every new-in-1.1.0+
// knob (blurRadius, rim, specular, edgeReflectionStrength all dropped/off),
// 1.2.1 still ran more per-frame shader work than the plain 1.0.0 build did
// at its own defaults. 1.0.0 has intensity, thickness and
// edgeReflectionStrength (checked in its source); blurRadius/rim/specular
// do not exist on this version, so they are not passed.
const androidGlassPerfProps =
  Platform.OS === "android"
    ? { intensity: 7, thickness: 0.4, edgeReflectionStrength: 0 }
    : {};

export {
  LiquidGlassView,
  isGlassAvailable,
  isIOS26Glass,
  AndroidGlassBackdrop,
  glassTint,
  flatSurface,
  androidGlassPerfProps,
};

export default {
  LiquidGlassView,
  isGlassAvailable,
  isIOS26Glass,
  AndroidGlassBackdrop,
  glassTint,
  flatSurface,
  androidGlassPerfProps,
};

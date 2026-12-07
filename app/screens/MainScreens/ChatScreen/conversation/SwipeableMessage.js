import { useCallback, useRef } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";

const SWIPE_THRESHOLD = 55;
const SWIPE_MAX = SWIPE_THRESHOLD + 10;
const SWIPE_ICON_OFFSET = 44;
const SPRING_BACK = { damping: 20, stiffness: 260, mass: 0.6 };

/**
 * Swipe-to-reply wrapper.
 *
 * The whole gesture + animation runs on the UI thread (gesture-handler +
 * reanimated). The previous PanResponder/Animated.setValue version ran every
 * frame on the JS thread, so any work there (ConversationScreen re-rendering
 * after setReplyingTo, socket events, list updates) made the swipe stutter.
 * Only the haptic tick (on crossing the threshold) and the reply itself
 * (on release past the threshold) cross back to JS. The reply - which focuses
 * the composer and brings up the keyboard - waits for the finger to lift, so
 * the keyboard never pops up mid-drag; dragging back under the threshold
 * before letting go cancels it.
 */
const SwipeableMessage = ({ children, onSwipe, disabled = false }) => {
  const translateX = useSharedValue(0);
  const triggered = useSharedValue(false);

  // onSwipe is a new closure on every render; keep the latest in a ref so the
  // gesture config (and the worklets captured in it) stays stable.
  const onSwipeRef = useRef(onSwipe);
  onSwipeRef.current = onSwipe;
  const tick = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }, []);
  const fireSwipe = useCallback(() => {
    onSwipeRef.current?.();
  }, []);

  const pan = usePanGesture({
    enabled: !disabled,
    // Only claim clearly horizontal drags; vertical movement lets the
    // FlatList keep scrolling.
    activeOffsetX: [-12, 12],
    failOffsetY: [-10, 10],
    onActivate: () => {
      "worklet";
      triggered.value = false;
    },
    onUpdate: (e) => {
      "worklet";
      const dx = e.translationX;
      const clamped = dx > 0 ? Math.min(SWIPE_MAX, dx) : Math.max(-SWIPE_MAX, dx);
      translateX.value = clamped;
      const armed = Math.abs(clamped) >= SWIPE_THRESHOLD;
      if (armed && !triggered.value) {
        triggered.value = true;
        scheduleOnRN(tick);
      } else if (!armed && triggered.value) {
        triggered.value = false;
      }
    },
    // Released (not cancelled) while still past the threshold -> reply.
    onDeactivate: (e) => {
      "worklet";
      if (!e.canceled && triggered.value) {
        scheduleOnRN(fireSwipe);
      }
      triggered.value = false;
    },
    // onFinalize also runs when the gesture is cancelled (e.g. the list takes
    // over), so the bubble never gets stuck half-way.
    onFinalize: () => {
      "worklet";
      translateX.value = withSpring(0, SPRING_BACK);
    },
  });

  const contentStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  // Left icon: visible when swiping right (positive translateX)
  const leftIconStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateX.value, [0, SWIPE_THRESHOLD], [0, 1], Extrapolation.CLAMP),
    transform: [
      {
        translateX: interpolate(
          translateX.value,
          [0, SWIPE_MAX],
          [0, SWIPE_ICON_OFFSET + 10],
          Extrapolation.CLAMP
        ),
      },
    ],
  }));

  // Right icon: visible when swiping left (negative translateX)
  const rightIconStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateX.value, [-SWIPE_THRESHOLD, 0], [1, 0], Extrapolation.CLAMP),
    transform: [
      {
        translateX: interpolate(
          translateX.value,
          [-SWIPE_MAX, 0],
          [-(SWIPE_ICON_OFFSET + 10), 0],
          Extrapolation.CLAMP
        ),
      },
    ],
  }));

  return (
    <View style={styles.container}>
      <Animated.View style={[styles.icon, styles.iconLeft, leftIconStyle]} pointerEvents="none">
        <Ionicons name="arrow-undo" size={16} color="#fff" />
      </Animated.View>
      <Animated.View style={[styles.icon, styles.iconRight, rightIconStyle]} pointerEvents="none">
        <Ionicons name="arrow-undo" size={16} color="#fff" />
      </Animated.View>
      <GestureDetector gesture={pan}>
        <Animated.View style={contentStyle}>{children}</Animated.View>
      </GestureDetector>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { overflow: "visible" },
  icon: {
    position: "absolute",
    top: "50%",
    marginTop: -14,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "rgba(0,0,0,0.15)",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 1,
  },
  iconLeft: { left: 4 },
  iconRight: { right: 4 },
});

export { SwipeableMessage };

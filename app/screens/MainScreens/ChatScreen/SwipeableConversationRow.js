import React, { useCallback, useRef } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";

// Messenger-style swipe-left actions on a chat list row: the card slides left
// and uncovers three round buttons (More / Pin / Archive). Like
// SwipeableMessage, the drag and the spring run on the UI thread; only
// "opened" / "closed" cross back to JS.
const ACTION_SIZE = 50;
const ACTION_SLOT = 66;
const ACTIONS_WIDTH = ACTION_SLOT * 3 + 12;
const OPEN_THRESHOLD = ACTIONS_WIDTH * 0.35;
const SPRING = { damping: 22, stiffness: 240, mass: 0.7 };

export const CONVERSATION_ACTION_COLORS = {
  more: "#6B7280",
  pin: "#F59E0B",
  archive: "#8B5CF6",
};

const ActionButton = ({ icon, label, color, onPress, textColor, index, progress }) => {
  // Buttons pop in one after the other as the row opens.
  const style = useAnimatedStyle(() => {
    const start = index * 0.15;
    const p = interpolate(progress.value, [start, start + 0.55], [0, 1], Extrapolation.CLAMP);
    return { opacity: p, transform: [{ scale: 0.6 + 0.4 * p }] };
  });

  return (
    <Animated.View style={[styles.actionSlot, style]}>
      <TouchableOpacity
        activeOpacity={0.75}
        onPress={onPress}
        style={[styles.actionCircle, { backgroundColor: color }]}
        accessibilityRole="button"
        accessibilityLabel={label}
      >
        <Ionicons name={icon} size={22} color="#fff" />
      </TouchableOpacity>
      <Text style={[styles.actionLabel, { color: textColor }]} numberOfLines={1}>
        {label}
      </Text>
    </Animated.View>
  );
};

/**
 * Props:
 * - children: the row card, or ({ guardPress }) => card; wrap the card's
 *   onPress / onLongPress in guardPress so a tap on an open row closes it.
 * - actions: { isPinned, isArchived, onMore, onPin, onArchive }
 * - labels: { more, pin, unpin, archive, unarchive } (already translated)
 * - onWillOpen(close): called when this row opens, so the list can close the
 *   previously open one (only one row open at a time).
 * - onClosed(): called when this row closed.
 */
const SwipeableConversationRow = ({
  children,
  actions,
  labels,
  textColor,
  onWillOpen,
  onClosed,
  disabled = false,
}) => {
  const translateX = useSharedValue(0);
  const startX = useSharedValue(0);
  const isOpenRef = useRef(false);

  const close = useCallback(() => {
    translateX.value = withSpring(0, SPRING);
    if (isOpenRef.current) {
      isOpenRef.current = false;
      onClosed?.();
    }
  }, [onClosed, translateX]);

  // Wraps the row's own onPress / onLongPress: while the row is open a tap
  // just closes it instead of opening the chat.
  const guardPress = useCallback(
    (fn) => (...args) => {
      if (isOpenRef.current) {
        close();
        return;
      }
      fn?.(...args);
    },
    [close]
  );

  const handleOpened = useCallback(() => {
    if (!isOpenRef.current) {
      isOpenRef.current = true;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      onWillOpen?.(close);
    }
  }, [onWillOpen, close]);

  const handleClosed = useCallback(() => {
    if (isOpenRef.current) {
      isOpenRef.current = false;
      onClosed?.();
    }
  }, [onClosed]);

  const pan = usePanGesture({
    enabled: !disabled,
    // Only clearly horizontal drags; vertical movement keeps scrolling the list.
    activeOffsetX: [-14, 14],
    failOffsetY: [-10, 10],
    onActivate: () => {
      "worklet";
      startX.value = translateX.value;
    },
    onUpdate: (e) => {
      "worklet";
      let next = startX.value + e.translationX;
      if (next > 0) next = next * 0.15; // a little rubber band to the right
      if (next < -ACTIONS_WIDTH) {
        // Rubber band past the buttons.
        next = -ACTIONS_WIDTH + (next + ACTIONS_WIDTH) * 0.25;
      }
      translateX.value = next;
    },
    onDeactivate: (e) => {
      "worklet";
      const shouldOpen =
        e.velocityX < -500 || (e.velocityX < 500 && translateX.value < -OPEN_THRESHOLD);
      if (shouldOpen) {
        translateX.value = withSpring(-ACTIONS_WIDTH, SPRING);
        scheduleOnRN(handleOpened);
      } else {
        translateX.value = withSpring(0, SPRING);
        scheduleOnRN(handleClosed);
      }
    },
  });

  const contentStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  // 0 = closed, 1 = fully open.
  const progress = useDerivedValue(() =>
    interpolate(translateX.value, [-ACTIONS_WIDTH, 0], [1, 0], Extrapolation.CLAMP)
  );
  const actionsStyle = useAnimatedStyle(() => ({
    opacity: progress.value > 0.01 ? 1 : 0,
  }));

  const runAndClose = (fn) => () => {
    close();
    fn?.();
  };

  return (
    <View style={styles.container}>
      <Animated.View style={[styles.actions, actionsStyle]} pointerEvents="box-none">
        <ActionButton
          index={0}
          progress={progress}
          icon="ellipsis-horizontal"
          label={labels.more}
          color={CONVERSATION_ACTION_COLORS.more}
          textColor={textColor}
          onPress={runAndClose(actions.onMore)}
        />
        <ActionButton
          index={1}
          progress={progress}
          icon={actions.isPinned ? "pin-outline" : "pin"}
          label={actions.isPinned ? labels.unpin : labels.pin}
          color={CONVERSATION_ACTION_COLORS.pin}
          textColor={textColor}
          onPress={runAndClose(actions.onPin)}
        />
        <ActionButton
          index={2}
          progress={progress}
          icon={actions.isArchived ? "file-tray-full-outline" : "archive"}
          label={actions.isArchived ? labels.unarchive : labels.archive}
          color={CONVERSATION_ACTION_COLORS.archive}
          textColor={textColor}
          onPress={runAndClose(actions.onArchive)}
        />
      </Animated.View>
      <GestureDetector gesture={pan}>
        <Animated.View style={contentStyle}>
          {typeof children === "function" ? children({ guardPress }) : children}
        </Animated.View>
      </GestureDetector>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    justifyContent: "center",
  },
  actions: {
    position: "absolute",
    right: 12,
    top: 0,
    bottom: 10, // the card's marginBottom
    width: ACTIONS_WIDTH - 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
  },
  actionSlot: {
    width: ACTION_SLOT,
    alignItems: "center",
  },
  actionCircle: {
    width: ACTION_SIZE,
    height: ACTION_SIZE,
    borderRadius: ACTION_SIZE / 2,
    alignItems: "center",
    justifyContent: "center",
  },
  actionLabel: {
    marginTop: 4,
    fontSize: 11,
    fontWeight: "600",
    maxWidth: ACTION_SLOT,
  },
});

export default SwipeableConversationRow;

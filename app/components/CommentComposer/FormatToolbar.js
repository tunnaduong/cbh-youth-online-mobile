import React from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useTranslation } from "react-i18next";
import { useTheme } from "../../contexts/ThemeContext";

// Reddit-style formatting actions in the exact order shown in the reference UI:
// Bold, Italic, Strikethrough, Heading (Tt), Spoiler (<!>), Link, plus extra
// Markdown shortcuts (Quote, Inline code, Bullet list) reachable by horizontal scroll.
const FORMAT_ACTIONS = [
  { key: "bold", labelKey: "createPost.toolbar.bold", render: (color) => <Text style={[styles.glyphBold, { color }]}>B</Text> },
  { key: "italic", labelKey: "createPost.toolbar.italic", render: (color) => <Text style={[styles.glyphItalic, { color }]}>i</Text> },
  { key: "strikethrough", labelKey: "createPost.toolbar.strikethrough", icon: "format-strikethrough-variant", size: 22 },
  { key: "heading", labelKey: "createPost.toolbar.heading", icon: "format-size", size: 22 },
  { key: "spoiler", labelKey: "post.toolbarSpoiler", icon: "alert-rhombus-outline", size: 22 },
  { key: "link", labelKey: "createPost.toolbar.link", icon: "link-variant", size: 22 },
  { key: "quote", labelKey: "createPost.toolbar.quote", icon: "format-quote-close", size: 22 },
  { key: "code", labelKey: "createPost.toolbar.code", icon: "code-tags", size: 22 },
  { key: "bulletList", labelKey: "createPost.toolbar.bulletList", icon: "format-list-bulleted", size: 22 },
];

const FormatToolbar = ({ onAction, onClose }) => {
  const { theme, isDarkMode } = useTheme();
  const { t } = useTranslation();

  const pressedBg = isDarkMode ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.07)";
  const dividerColor = isDarkMode ? "rgba(255,255,255,0.16)" : "rgba(0,0,0,0.12)";

  const handlePress = (key) => {
    Haptics.selectionAsync().catch(() => {});
    onAction(key);
  };

  return (
    <View style={styles.row}>
      <Pressable
        onPress={() => {
          Haptics.selectionAsync().catch(() => {});
          onClose();
        }}
        focusable={false}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={t("post.closeFormatting")}
        style={({ pressed }) => [
          styles.closeBtn,
          pressed && { backgroundColor: pressedBg },
        ]}
      >
        <Ionicons name="close" size={22} color={theme.text} />
      </Pressable>

      <View style={[styles.divider, { backgroundColor: dividerColor }]} />

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="always"
        contentContainerStyle={styles.scrollContent}
        style={styles.scroll}
      >
        {FORMAT_ACTIONS.map((item) => (
          <Pressable
            key={item.key}
            onPress={() => handlePress(item.key)}
            focusable={false}
            hitSlop={4}
            accessibilityRole="button"
            accessibilityLabel={t(item.labelKey)}
            style={({ pressed }) => [
              styles.btn,
              pressed && { backgroundColor: pressedBg },
            ]}
          >
            {item.render ? (
              item.render(theme.text)
            ) : (
              <MaterialCommunityIcons
                name={item.icon}
                size={item.size}
                color={theme.text}
              />
            )}
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  row: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    minWidth: 0,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  divider: {
    width: StyleSheet.hairlineWidth,
    height: 20,
    marginHorizontal: 6,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    alignItems: "center",
    paddingRight: 4,
    gap: 4,
  },
  btn: {
    width: 40,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  glyphBold: {
    fontSize: 19,
    fontWeight: "800",
    lineHeight: 22,
  },
  glyphItalic: {
    fontSize: 20,
    fontStyle: "italic",
    fontWeight: "500",
    lineHeight: 22,
  },
});

export default FormatToolbar;

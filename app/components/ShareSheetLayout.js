import React from "react";
import {
  View,
  Text,
  Modal,
  FlatList,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Image,
  StyleSheet,
  Platform,
  KeyboardAvoidingView,
} from "react-native";
import {
  SafeAreaProvider,
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useTranslation } from "react-i18next";
import { useTheme } from "../contexts/ThemeContext";
import FastImage from "./FastImage";
import LiquidButton from "./LiquidButton";
import UserMultiSelectPicker from "./UserMultiSelectPicker";

const GROUP_AVATAR = require("../assets/chat.jpg");

const getConversationDisplay = (conversation) => {
  if (conversation.type === "group") {
    return { name: conversation.name, avatarUrl: null, isGroup: true };
  }
  const participant = conversation.participants?.[0];
  return {
    name: participant?.profile_name || participant?.username || "",
    avatarUrl: participant?.avatar_url || null,
    isGroup: false,
  };
};

/**
 * Shared modern modal shell for SharePostModal and ShareProfileModal,
 * matching the app's Home/Explore/Settings visual system (top green gradient,
 * floating LiquidButton close, pill Send CTA, hairline cards, tinted icons).
 */
const ShareSheetLayout = ({
  visible,
  onClose,
  title,
  onSend,
  sending,
  totalSelected,
  onNativeShare,
  onCopyLink,
  copied = false,
  conversations,
  loading,
  selectedIds,
  onToggleSelect,
  selectedUsers,
  onChangeSelectedUsers,
  note,
  onChangeNote,
}) => {
  const { theme, isDarkMode } = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();

  const cardBg = isDarkMode ? "#1A1E26" : "#FFFFFF";
  const cardBorder = isDarkMode ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.08)";
  const sendDisabled = totalSelected === 0 || sending;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaProvider>
        <SafeAreaView
          style={[styles.container, { backgroundColor: theme.background }]}
          edges={["top", "bottom"]}
        >
          <LinearGradient
            colors={
              isDarkMode
                ? ["rgba(20, 83, 45, 0.35)", "rgba(15, 23, 42, 0)"]
                : ["#E8F8EA", "rgba(240, 253, 244, 0.35)", "transparent"]
            }
            start={{ x: 0.5, y: 0 }}
            end={{ x: 0.5, y: 1 }}
            style={styles.topGradient}
            pointerEvents="none"
          />

          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === "ios" ? "padding" : undefined}
          >
            {/* Header */}
            <View style={styles.header}>
              <LiquidButton
                size={40}
                forceNoGlass
                backgroundColor={isDarkMode ? "rgba(255,255,255,0.09)" : "rgba(0,0,0,0.06)"}
                onPress={onClose}
                accessibilityLabel={t("common.close", "Đóng")}
              >
                <Ionicons name="close" size={22} color={theme.text} />
              </LiquidButton>

              <Text style={[styles.headerTitle, { color: theme.text }]} numberOfLines={1}>
                {title}
              </Text>

              <TouchableOpacity
                onPress={onSend}
                disabled={sendDisabled}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel={t("chatConversation.send", "Gửi")}
                style={[
                  styles.sendPill,
                  {
                    backgroundColor: sendDisabled
                      ? isDarkMode
                        ? "rgba(255,255,255,0.08)"
                        : "rgba(0,0,0,0.06)"
                      : theme.primary,
                  },
                ]}
              >
                {sending ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text
                    style={[
                      styles.sendText,
                      { color: sendDisabled ? theme.placeholder : "#FFFFFF" },
                    ]}
                  >
                    {totalSelected > 0
                      ? `${t("chatConversation.send", "Gửi")} (${totalSelected})`
                      : t("chatConversation.send", "Gửi")}
                  </Text>
                )}
              </TouchableOpacity>
            </View>

            {/* Quick external share & copy link */}
            <View style={styles.externalRow}>
              <TouchableOpacity
                style={[
                  styles.externalCard,
                  { backgroundColor: cardBg, borderColor: cardBorder },
                ]}
                onPress={onNativeShare}
                activeOpacity={0.7}
                accessibilityRole="button"
              >
                <View
                  style={[
                    styles.externalIconWrap,
                    { backgroundColor: isDarkMode ? "rgba(59,130,246,0.18)" : "#EFF6FF" },
                  ]}
                >
                  <Ionicons name="share-outline" size={18} color="#3B82F6" />
                </View>
                <Text style={[styles.externalLabel, { color: theme.text }]} numberOfLines={1}>
                  {t("sharePost.toOtherApps", "Ứng dụng khác")}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.externalCard,
                  { backgroundColor: cardBg, borderColor: cardBorder },
                ]}
                onPress={onCopyLink}
                activeOpacity={0.7}
                accessibilityRole="button"
              >
                <View
                  style={[
                    styles.externalIconWrap,
                    { backgroundColor: isDarkMode ? "rgba(34,197,94,0.18)" : "#ECFDF5" },
                  ]}
                >
                  <Ionicons
                    name={copied ? "checkmark" : "link-outline"}
                    size={18}
                    color={theme.primary}
                  />
                </View>
                <Text
                  style={[
                    styles.externalLabel,
                    { color: copied ? theme.primary : theme.text },
                  ]}
                  numberOfLines={1}
                >
                  {copied
                    ? t("sharePost.copied", "Đã sao chép liên kết")
                    : t("sharePost.copyLink", "Sao chép liên kết")}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Chat recipients card */}
            <View
              style={[
                styles.listCard,
                { backgroundColor: cardBg, borderColor: cardBorder },
              ]}
            >
              <Text style={[styles.sectionLabel, { color: theme.subText }]}>
                {t("sharePost.viaMessage", "Gửi qua tin nhắn")}
              </Text>
              <UserMultiSelectPicker
                selected={selectedUsers}
                onChange={onChangeSelectedUsers}
                placeholder={t("sharePost.searchPeople", "Tìm người để chia sẻ...")}
              />

              {loading ? (
                <View style={styles.loadingContainer}>
                  <ActivityIndicator size="large" color={theme.primary} />
                </View>
              ) : (
                <FlatList
                  data={conversations}
                  keyExtractor={(item) => String(item.id)}
                  keyboardShouldPersistTaps="handled"
                  contentContainerStyle={{ paddingBottom: 8 }}
                  initialNumToRender={12}
                  maxToRenderPerBatch={10}
                  windowSize={5}
                  updateCellsBatchingPeriod={50}
                  removeClippedSubviews={Platform.OS === "android"}
                  getItemLayout={(_, index) => ({
                    length: 62,
                    offset: 62 * index,
                    index,
                  })}
                  renderItem={({ item }) => {
                    const { name, avatarUrl, isGroup } = getConversationDisplay(item);
                    const selected = selectedIds.includes(item.id);
                    return (
                      <TouchableOpacity
                        style={styles.row}
                        activeOpacity={0.7}
                        onPress={() => onToggleSelect(item.id)}
                      >
                        {isGroup ? (
                          <Image source={GROUP_AVATAR} style={styles.avatar} />
                        ) : avatarUrl ? (
                          <FastImage source={{ uri: avatarUrl }} style={styles.avatar} />
                        ) : (
                          <View
                            style={[
                              styles.avatar,
                              styles.avatarFallback,
                              { backgroundColor: theme.border },
                            ]}
                          >
                            <Ionicons name="person" size={18} color={theme.subText} />
                          </View>
                        )}
                        <Text
                          style={[styles.rowName, { color: theme.text }]}
                          numberOfLines={1}
                        >
                          {name}
                        </Text>
                        <Ionicons
                          name={selected ? "checkmark-circle" : "ellipse-outline"}
                          size={22}
                          color={selected ? theme.primary : theme.border}
                        />
                      </TouchableOpacity>
                    );
                  }}
                />
              )}
            </View>

            {/* Note input */}
            <View
              style={[
                styles.noteWrapper,
                { paddingBottom: insets.bottom ? 8 : 12 },
              ]}
            >
              <TextInput
                value={note}
                onChangeText={onChangeNote}
                maxLength={1000}
                placeholder={t("sharePost.notePlaceholder", "Thêm lời nhắn...")}
                placeholderTextColor={theme.placeholder}
                style={[
                  styles.noteInput,
                  {
                    backgroundColor: cardBg,
                    borderColor: cardBorder,
                    color: theme.text,
                  },
                ]}
              />
            </View>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  topGradient: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 180,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
    gap: 10,
  },
  headerTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: "800",
    textAlign: "center",
    letterSpacing: -0.2,
  },
  sendPill: {
    minWidth: 68,
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  sendText: { fontSize: 14, fontWeight: "700" },
  externalRow: {
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  externalCard: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
  },
  externalIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  externalLabel: { fontSize: 14, fontWeight: "600", flexShrink: 1 },
  listCard: {
    flex: 1,
    marginHorizontal: 16,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    paddingTop: 14,
    overflow: "hidden",
  },
  sectionLabel: {
    fontSize: 11.5,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    paddingHorizontal: 16,
    marginBottom: 6,
  },
  loadingContainer: { flex: 1, justifyContent: "center", alignItems: "center" },
  row: {
    height: 62,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
  },
  avatar: { width: 42, height: 42, borderRadius: 21, marginRight: 12 },
  avatarFallback: { justifyContent: "center", alignItems: "center" },
  rowName: { flex: 1, fontSize: 15.5, fontWeight: "600", marginRight: 8 },
  noteWrapper: {
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  noteInput: {
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingVertical: 11,
    fontSize: 15,
  },
});

export default ShareSheetLayout;

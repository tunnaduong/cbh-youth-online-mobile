import React, { useState, useEffect, useRef } from "react";
import {
  View,
  Text,
  Modal,
  FlatList,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Image,
  Share,
  Clipboard,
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
import Toast from "react-native-toast-message";
import { useTranslation } from "react-i18next";
import { useTheme } from "../contexts/ThemeContext";
import FastImage from "./FastImage";
import UserMultiSelectPicker from "./UserMultiSelectPicker";
import {
  getConversations,
  createConversation,
  sendMessage,
  isRequestCanceled,
} from "../services/api/Api";

const GROUP_AVATAR = require("../assets/chat.jpg");

const MAX_TARGETS = 20;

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

const buildProfileUrl = (username) =>
  `https://chuyenbienhoa.com/${encodeURIComponent(username)}`;

/**
 * "Chia sẻ trang cá nhân" modal: send the profile link to friends/groups as a
 * quick chat message, copy the link, or open the OS share sheet for other apps.
 */
const ShareProfileModal = ({ visible, profile, onClose }) => {
  const { theme } = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [conversations, setConversations] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [selectedUsers, setSelectedUsers] = useState([]);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [copied, setCopied] = useState(false);
  const copiedTimerRef = useRef(null);

  const username = profile?.username;
  const displayName = profile?.profileName || username || "";

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) {
        clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!visible) {
      setCopied(false);
      if (copiedTimerRef.current) {
        clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = null;
      }
      return undefined;
    }

    const controller = new AbortController();
    setSelectedIds([]);
    setSelectedUsers([]);
    setNote("");
    setCopied(false);
    setLoading(true);
    getConversations({ signal: controller.signal })
      .then((res) => {
        if (!controller.signal.aborted) setConversations(res.data || []);
      })
      .catch((err) => {
        if (isRequestCanceled(err) || controller.signal.aborted) return;
        Toast.show({
          type: "error",
          text1: t(
            "chatConversation.loadConversationsFailed",
            "Không thể tải danh sách trò chuyện"
          ),
        });
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => {
      controller.abort();
    };
  }, [visible, t]);

  const toggleSelect = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const totalSelected = selectedIds.length + selectedUsers.length;

  const handleSend = async () => {
    if (!username || totalSelected === 0 || sending) return;
    if (totalSelected > MAX_TARGETS) {
      Toast.show({
        type: "error",
        text1: t("sharePost.tooMany", "Chỉ có thể chia sẻ tới tối đa 20 nơi"),
      });
      return;
    }

    setSending(true);
    try {
      const targetConvIds = new Set(selectedIds);
      for (const user of selectedUsers) {
        const existingConv = conversations.find(
          (conv) =>
            conv.type === "private" &&
            conv.participants?.some((p) => p.id === user.id)
        );
        if (existingConv?.id) {
          targetConvIds.add(existingConv.id);
          continue;
        }
        try {
          const createRes = await createConversation(user.id);
          const createdId = createRes?.data?.conversation_id;
          if (createdId) {
            targetConvIds.add(createdId);
          }
        } catch (err) {
          console.warn("[ShareProfileModal] createConversation failed:", err?.message || err);
        }
      }

      const ids = Array.from(targetConvIds).filter(Boolean).slice(0, MAX_TARGETS);
      if (ids.length === 0) {
        Toast.show({
          type: "error",
          text1: t("sharePost.failed", "Chia sẻ thất bại"),
        });
        return;
      }

      const profileUrl = buildProfileUrl(username);
      const trimmedNote = note.trim();
      const content = trimmedNote ? `${trimmedNote}\n${profileUrl}` : profileUrl;

      const results = await Promise.allSettled(
        ids.map((convId) => sendMessage(convId, { content, type: "text" }))
      );
      const sentCount = results.filter((r) => r.status === "fulfilled").length;

      if (sentCount === 0) {
        Toast.show({
          type: "error",
          text1: t("sharePost.failed", "Chia sẻ thất bại"),
        });
        return;
      }

      Toast.show({
        type: "success",
        text1: t("profile.shareSent", "Đã chia sẻ trang cá nhân"),
      });
      onClose?.();
    } catch (e) {
      Toast.show({
        type: "error",
        text1: t("sharePost.failed", "Chia sẻ thất bại"),
      });
    } finally {
      setSending(false);
    }
  };

  const handleNativeShare = async () => {
    if (!username) return;
    const profileUrl = buildProfileUrl(username);
    const message = t("profile.shareMessage", {
      name: displayName,
      username,
    });
    try {
      if (Platform.OS === "ios") {
        await Share.share({
          message,
          url: profileUrl,
          title: displayName,
        });
      } else {
        await Share.share({
          message: `${message}\n${profileUrl}`,
          title: displayName,
        });
      }
    } catch (error) {
      console.warn("[ShareProfileModal] Error sharing:", error?.message || error);
    }
  };

  const handleCopyLink = () => {
    if (!username) return;
    Clipboard.setString(buildProfileUrl(username));
    setCopied(true);
    if (copiedTimerRef.current) {
      clearTimeout(copiedTimerRef.current);
    }
    copiedTimerRef.current = setTimeout(() => {
      setCopied(false);
      copiedTimerRef.current = null;
    }, 2000);
    Toast.show({
      type: "success",
      text1: t("sharePost.copied", "Đã sao chép liên kết"),
    });
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaProvider>
        <SafeAreaView
          style={[styles.container, { backgroundColor: theme.background }]}
          edges={["top", "bottom"]}
        >
          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === "ios" ? "padding" : undefined}
          >
            <View style={[styles.header, { borderBottomColor: theme.border }]}>
              <TouchableOpacity
                onPress={onClose}
                style={styles.headerButton}
                accessibilityRole="button"
                accessibilityLabel={t("common.close", "Đóng")}
              >
                <Ionicons name="close" size={24} color={theme.text} />
              </TouchableOpacity>
              <Text style={[styles.headerTitle, { color: theme.text }]} numberOfLines={1}>
                {t("profile.shareProfile", "Chia sẻ trang cá nhân")}
              </Text>
              <TouchableOpacity
                onPress={handleSend}
                style={styles.headerButton}
                disabled={totalSelected === 0 || sending}
                accessibilityRole="button"
                accessibilityLabel={t("chatConversation.send", "Gửi")}
              >
                {sending ? (
                  <ActivityIndicator size="small" color={theme.primary} />
                ) : (
                  <Text
                    style={[
                      styles.sendText,
                      {
                        color:
                          totalSelected === 0 ? theme.placeholder : theme.primary,
                      },
                    ]}
                  >
                    {t("chatConversation.send", "Gửi")}
                  </Text>
                )}
              </TouchableOpacity>
            </View>

            <View style={[styles.externalRow, { borderBottomColor: theme.border }]}>
              <TouchableOpacity
                style={[styles.externalButton, { backgroundColor: theme.iconBackground }]}
                onPress={handleNativeShare}
                activeOpacity={0.7}
                accessibilityRole="button"
              >
                <Ionicons name="share-outline" size={20} color={theme.text} />
                <Text style={[styles.externalLabel, { color: theme.text }]} numberOfLines={1}>
                  {t("sharePost.toOtherApps", "Ứng dụng khác")}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.externalButton, { backgroundColor: theme.iconBackground }]}
                onPress={handleCopyLink}
                activeOpacity={0.7}
                accessibilityRole="button"
              >
                <Ionicons
                  name={copied ? "checkmark-outline" : "link-outline"}
                  size={20}
                  color={copied ? theme.primary : theme.text}
                />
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

            <View style={styles.searchWrapper}>
              <Text style={[styles.sectionLabel, { color: theme.subText }]}>
                {t("sharePost.viaMessage", "Gửi qua tin nhắn")}
              </Text>
              <UserMultiSelectPicker
                selected={selectedUsers}
                onChange={setSelectedUsers}
                placeholder={t("sharePost.searchPeople", "Tìm người để chia sẻ...")}
              />
            </View>

            {loading ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator size="large" color={theme.primary} />
              </View>
            ) : (
              <FlatList
                data={conversations}
                keyExtractor={(item) => String(item.id)}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{ paddingBottom: 16 }}
                initialNumToRender={12}
                maxToRenderPerBatch={10}
                windowSize={5}
                updateCellsBatchingPeriod={50}
                removeClippedSubviews={Platform.OS === "android"}
                getItemLayout={(_, index) => ({
                  length: 64,
                  offset: 64 * index,
                  index,
                })}
                renderItem={({ item }) => {
                  const { name, avatarUrl, isGroup } = getConversationDisplay(item);
                  const selected = selectedIds.includes(item.id);
                  return (
                    <TouchableOpacity
                      style={styles.row}
                      activeOpacity={0.6}
                      onPress={() => toggleSelect(item.id)}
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
                          <Ionicons name="person" size={20} color={theme.subText} />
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

            <View
              style={[
                styles.noteWrapper,
                { borderTopColor: theme.border, paddingBottom: insets.bottom ? 8 : 12 },
              ]}
            >
              <TextInput
                value={note}
                onChangeText={setNote}
                maxLength={1000}
                placeholder={t("sharePost.notePlaceholder", "Thêm lời nhắn...")}
                placeholderTextColor={theme.placeholder}
                style={[
                  styles.noteInput,
                  {
                    backgroundColor: theme.iconBackground,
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
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerButton: { minWidth: 44 },
  headerTitle: { fontSize: 17, fontWeight: "600", flexShrink: 1, marginHorizontal: 8 },
  sendText: { fontSize: 16, fontWeight: "600", textAlign: "right" },
  externalRow: {
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  externalButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 10,
  },
  externalLabel: { fontSize: 15, fontWeight: "500", flexShrink: 1 },
  sectionLabel: {
    fontSize: 12,
    fontWeight: "600",
    textTransform: "uppercase",
    paddingHorizontal: 16,
    marginBottom: 6,
  },
  searchWrapper: { paddingTop: 12 },
  loadingContainer: { flex: 1, justifyContent: "center", alignItems: "center" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  avatar: { width: 44, height: 44, borderRadius: 22, marginRight: 12 },
  avatarFallback: { justifyContent: "center", alignItems: "center" },
  rowName: { flex: 1, fontSize: 16, fontWeight: "500" },
  noteWrapper: {
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  noteInput: {
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 15,
  },
});

export default ShareProfileModal;

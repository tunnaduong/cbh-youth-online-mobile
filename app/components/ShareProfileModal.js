import React, { useState, useEffect, useRef } from "react";
import { Share, Clipboard, Platform } from "react-native";
import Toast from "react-native-toast-message";
import { useTranslation } from "react-i18next";
import ShareSheetLayout from "./ShareSheetLayout";
import {
  getConversations,
  createConversation,
  sendMessage,
  isRequestCanceled,
} from "../services/api/Api";

const MAX_TARGETS = 20;

const buildProfileUrl = (username) =>
  `https://chuyenbienhoa.com/${encodeURIComponent(username)}`;

/**
 * "Chia sẻ trang cá nhân" modal: send the profile link to friends/groups as a
 * quick chat message, copy the link, or open the OS share sheet for other apps.
 */
const ShareProfileModal = ({ visible, profile, onClose }) => {
  const { t } = useTranslation();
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
    <ShareSheetLayout
      visible={visible}
      onClose={onClose}
      title={t("profile.shareProfile", "Chia sẻ trang cá nhân")}
      onSend={handleSend}
      sending={sending}
      totalSelected={totalSelected}
      onNativeShare={handleNativeShare}
      onCopyLink={handleCopyLink}
      copied={copied}
      conversations={conversations}
      loading={loading}
      selectedIds={selectedIds}
      onToggleSelect={toggleSelect}
      selectedUsers={selectedUsers}
      onChangeSelectedUsers={setSelectedUsers}
      note={note}
      onChangeNote={setNote}
    />
  );
};

export default ShareProfileModal;

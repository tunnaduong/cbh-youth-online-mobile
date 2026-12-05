import React, { useState, useEffect, useRef } from "react";
import { Share, Clipboard } from "react-native";
import Toast from "react-native-toast-message";
import { useTranslation } from "react-i18next";
import ShareSheetLayout from "./ShareSheetLayout";
import { getConversations, sharePostToChat, isRequestCanceled } from "../services/api/Api";
import { generatePostSlug } from "../utils/slugify";

const MAX_TARGETS = 20;

const buildPostUrl = (post) => {
  const author = post?.anonymous ? "anonymous" : post?.author?.username;
  return `https://chuyenbienhoa.com/${author}/posts/${generatePostSlug(
    post?.id,
    post?.title
  )}?source=share`;
};

/**
 * "Chia sẻ bài viết" sheet: send the post to friends as a quick chat message,
 * or hand the link to the OS share intent (iOS/Android) for other apps.
 */
const SharePostModal = ({ visible, post, onClose }) => {
  const { t } = useTranslation();
  const [conversations, setConversations] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  // People found via search who aren't an existing conversation yet.
  const [selectedUsers, setSelectedUsers] = useState([]);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [copied, setCopied] = useState(false);
  const copiedTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!visible) {
      setCopied(false);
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
    if (!post || totalSelected === 0 || sending) return;
    if (totalSelected > MAX_TARGETS) {
      Toast.show({
        type: "error",
        text1: t("sharePost.tooMany", "Chỉ có thể chia sẻ tới tối đa 20 nơi"),
      });
      return;
    }

    setSending(true);
    try {
      const res = await sharePostToChat(post.id, {
        conversationIds: selectedIds,
        userIds: selectedUsers.map((u) => u.id),
        note: note.trim() || null,
      });

      const results = res?.data?.results;
      const failed = Array.isArray(results)
        ? results.filter((r) => r.status !== "sent")
        : [];

      if (Array.isArray(results) && failed.length === results.length) {
        Toast.show({
          type: "error",
          text1: failed[0]?.error || t("sharePost.failed", "Chia sẻ thất bại"),
        });
        return;
      }

      Toast.show({
        type: "success",
        text1: t("sharePost.sent", "Đã chia sẻ bài viết"),
      });
      onClose?.();
    } catch (e) {
      Toast.show({
        type: "error",
        text1:
          e?.response?.data?.message ||
          t("sharePost.failed", "Chia sẻ thất bại"),
      });
    } finally {
      setSending(false);
    }
  };

  // The OS share sheet - "chia sẻ đến ứng dụng khác".
  const handleNativeShare = async () => {
    if (!post) return;
    try {
      await Share.share({ message: buildPostUrl(post) });
    } catch (error) {
      console.error("Error sharing:", error);
    }
  };

  const handleCopyLink = async () => {
    if (!post) return;
    Clipboard.setString(buildPostUrl(post));
    setCopied(true);
    if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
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
      title={t("sharePost.title", "Chia sẻ bài viết")}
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

export default SharePostModal;

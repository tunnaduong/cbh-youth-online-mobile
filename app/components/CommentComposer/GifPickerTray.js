import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useTranslation } from "react-i18next";
import { useTheme } from "../../contexts/ThemeContext";
import { fetchGifs } from "../../services/gifSearch";
import { isRequestCanceled } from "../../services/api/Api";
import FastImage from "../FastImage";
import CustomLoading from "../CustomLoading";

const PAGE_LIMIT = 24;
const TILE_HEIGHT = 122;

const GifPickerTray = ({ onSelectGif, onClose }) => {
  const { theme, isDarkMode } = useTheme();
  const { t, i18n } = useTranslation();

  const [query, setQuery] = useState("");
  const [gifs, setGifs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [errorCode, setErrorCode] = useState(null);

  const abortRef = useRef(null);
  const debounceRef = useRef(null);
  const isFetchingRef = useRef(false);
  const offsetRef = useRef(0);
  const hasMoreRef = useRef(true);
  const activeQueryRef = useRef("");

  const lang = (i18n?.language || "vi").slice(0, 2);

  const loadGifs = useCallback(
    async (searchText, { append = false } = {}) => {
      if (append && (isFetchingRef.current || !hasMoreRef.current)) return;

      if (!append && abortRef.current) {
        abortRef.current.abort();
      }
      const controller = new AbortController();
      abortRef.current = controller;
      isFetchingRef.current = true;

      if (append) {
        setLoadingMore(true);
      } else {
        offsetRef.current = 0;
        hasMoreRef.current = true;
        setLoading(true);
        setErrorCode(null);
      }

      const nextOffset = append ? offsetRef.current : 0;

      try {
        const res = await fetchGifs({
          query: searchText,
          limit: PAGE_LIMIT,
          offset: nextOffset,
          lang,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;

        const batch = Array.isArray(res?.data) ? res.data : [];
        const total = Number(res?.pagination?.total_count ?? 0);
        const newOffset = nextOffset + batch.length;
        offsetRef.current = newOffset;
        hasMoreRef.current = batch.length >= PAGE_LIMIT && (total === 0 || newOffset < total);

        setGifs((prev) => {
          if (!append) return batch;
          const seen = new Set(prev.map((item) => item.id));
          const unique = batch.filter((item) => !seen.has(item.id));
          return [...prev, ...unique];
        });
        setErrorCode(null);
      } catch (err) {
        if (isRequestCanceled(err) || controller.signal.aborted) return;
        const code = err?.response?.data?.code;
        setErrorCode(code === "gif_service_unconfigured" ? "unconfigured" : "failed");
        if (!append) setGifs([]);
      } finally {
        if (!controller.signal.aborted) {
          isFetchingRef.current = false;
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [lang],
  );

  // Initial trending fetch + debounced search when query changes.
  useEffect(() => {
    clearTimeout(debounceRef.current);
    activeQueryRef.current = query;
    const delay = query.trim().length === 0 ? 0 : 280;
    debounceRef.current = setTimeout(() => {
      loadGifs(query, { append: false });
    }, delay);

    return () => {
      clearTimeout(debounceRef.current);
    };
  }, [query, loadGifs]);

  useEffect(() => {
    return () => {
      clearTimeout(debounceRef.current);
      if (abortRef.current) abortRef.current.abort();
    };
  }, []);

  const handleEndReached = useCallback(() => {
    if (!isFetchingRef.current && hasMoreRef.current && gifs.length > 0) {
      loadGifs(activeQueryRef.current, { append: true });
    }
  }, [gifs.length, loadGifs]);

  const handleSelect = useCallback(
    (gif) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      onSelectGif?.(gif);
    },
    [onSelectGif],
  );

  const renderItem = useCallback(
    ({ item }) => {
      const ratio =
        item.width > 0 && item.height > 0
          ? Math.max(0.72, Math.min(1.85, item.width / item.height))
          : 1.25;
      const tileWidth = Math.round(TILE_HEIGHT * ratio);

      return (
        <TouchableOpacity
          activeOpacity={0.82}
          onPress={() => handleSelect(item)}
          accessibilityRole="button"
          accessibilityLabel={item.title || t("post.gifButton")}
          style={[
            styles.tile,
            {
              width: tileWidth,
              height: TILE_HEIGHT,
              backgroundColor: theme.iconBackground,
            },
          ]}
        >
          <FastImage
            source={{ uri: item.preview_url }}
            style={{ width: tileWidth, height: TILE_HEIGHT }}
            resizeMode="cover"
          />
        </TouchableOpacity>
      );
    },
    [handleSelect, t, theme.iconBackground],
  );

  const surfaceBg = theme.background;
  const searchBarBg = isDarkMode ? "#1A1A1D" : "#FFFFFF";

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: surfaceBg,
          borderTopColor: theme.border,
        },
      ]}
    >
      {/* Search row matching Reddit's inline GIPHY bar */}
      <View
        style={[
          styles.searchRow,
          {
            backgroundColor: searchBarBg,
            borderBottomColor: theme.border,
          },
        ]}
      >
        <Ionicons
          name="search"
          size={20}
          color={theme.subText}
          style={styles.searchIcon}
        />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={t("post.searchGifPlaceholder")}
          placeholderTextColor={theme.subText}
          autoFocus
          autoCorrect={false}
          returnKeyType="search"
          style={[styles.searchInput, { color: theme.text }]}
        />
        {query.length > 0 ? (
          <Pressable
            onPress={() => setQuery("")}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t("post.clearSearch")}
            style={styles.clearQueryBtn}
          >
            <Ionicons name="close-circle" size={17} color={theme.subText} />
          </Pressable>
        ) : null}

        <View style={styles.attribution} pointerEvents="none">
          <Text style={[styles.poweredByLabel, { color: theme.subText }]}>
            POWERED BY
          </Text>
          <Text style={[styles.giphyBrand, { color: theme.text }]}>
            GIPHY
          </Text>
        </View>

        <TouchableOpacity
          onPress={onClose}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={t("post.closeGifPicker")}
          style={styles.closeBtn}
        >
          <Ionicons name="close" size={22} color={theme.text} />
        </TouchableOpacity>
      </View>

      {/* Horizontal GIF strip */}
      <View style={styles.strip}>
        {loading ? (
          <View style={styles.centerState}>
            <CustomLoading size={44} />
          </View>
        ) : errorCode ? (
          <View style={styles.centerState}>
            <Text style={[styles.stateText, { color: theme.subText }]} numberOfLines={2}>
              {errorCode === "unconfigured"
                ? t("post.gifServiceUnconfigured")
                : t("post.gifLoadError")}
            </Text>
            <TouchableOpacity
              onPress={() => loadGifs(query, { append: false })}
              style={[styles.retryPill, { borderColor: theme.primary }]}
              activeOpacity={0.75}
            >
              <Text style={[styles.retryText, { color: theme.primary }]}>
                {t("createPost.retry")}
              </Text>
            </TouchableOpacity>
          </View>
        ) : gifs.length === 0 ? (
          <View style={styles.centerState}>
            <Text style={[styles.stateText, { color: theme.subText }]}>
              {t("post.noGifsFound")}
            </Text>
          </View>
        ) : (
          <FlatList
            horizontal
            data={gifs}
            keyExtractor={(item) => String(item.id)}
            renderItem={renderItem}
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="always"
            contentContainerStyle={styles.listContent}
            onEndReached={handleEndReached}
            onEndReachedThreshold={0.45}
            initialNumToRender={8}
            maxToRenderPerBatch={8}
            windowSize={5}
            updateCellsBatchingPeriod={50}
            removeClippedSubviews={Platform.OS === "android"}
            ListFooterComponent={
              loadingMore ? (
                <View style={styles.footerSpinner}>
                  <ActivityIndicator size="small" color={theme.primary} />
                </View>
              ) : null
            }
          />
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: "100%",
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  searchRow: {
    height: 44,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  searchIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 6,
    minWidth: 0,
  },
  clearQueryBtn: {
    paddingHorizontal: 4,
  },
  attribution: {
    flexDirection: "row",
    alignItems: "baseline",
    marginLeft: 8,
    marginRight: 10,
    gap: 4,
  },
  poweredByLabel: {
    fontSize: 8.5,
    fontWeight: "600",
    letterSpacing: 0.4,
  },
  giphyBrand: {
    fontSize: 13,
    fontWeight: "900",
    letterSpacing: 0.4,
  },
  closeBtn: {
    width: 30,
    height: 30,
    alignItems: "center",
    justifyContent: "center",
  },
  strip: {
    height: TILE_HEIGHT + 22,
    justifyContent: "center",
  },
  listContent: {
    paddingHorizontal: 12,
    paddingVertical: 11,
    gap: 8,
    alignItems: "center",
  },
  tile: {
    borderRadius: 12,
    overflow: "hidden",
  },
  centerState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
    gap: 8,
  },
  stateText: {
    fontSize: 13,
    textAlign: "center",
  },
  retryPill: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  retryText: {
    fontSize: 12,
    fontWeight: "700",
  },
  footerSpinner: {
    width: 44,
    height: TILE_HEIGHT,
    alignItems: "center",
    justifyContent: "center",
  },
});

export default GifPickerTray;

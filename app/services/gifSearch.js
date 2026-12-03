/**
 * GIF search & trending service for the comment composer's inline GIF picker.
 *
 * Queries the CBH API proxy (`GET /v1.0/gifs/trending` and `/v1.0/gifs/search`)
 * so the GIPHY API key stays on the server and can be rotated without an app
 * release. If `EXPO_PUBLIC_GIPHY_API_KEY` is provided in a dev build and the
 * server proxy is unavailable (404/503), it falls back to GIPHY directly.
 */
import * as FileSystem from "expo-file-system/legacy";
import { getRequest } from "./api/ApiByAxios";

const DIRECT_GIPHY_KEY = process.env.EXPO_PUBLIC_GIPHY_API_KEY || "";
const DIRECT_GIPHY_BASE = "https://api.giphy.com/v1/gifs";

const mapDirectGiphyItem = (gif) => {
  const images = gif?.images || {};
  const preview =
    images.fixed_height_small || images.fixed_height || images.downsized || null;
  const full =
    images.downsized_medium ||
    images.fixed_height ||
    images.downsized ||
    images.original ||
    null;
  const previewUrl = preview?.url || full?.url;
  const fullUrl = full?.url || previewUrl;
  if (!previewUrl || !fullUrl) return null;

  const width = parseInt(preview?.width || full?.width, 10) || 200;
  const height = parseInt(preview?.height || full?.height, 10) || 150;

  return {
    id: String(gif.id || previewUrl),
    title: String(gif.title || ""),
    preview_url: previewUrl,
    url: fullUrl,
    width,
    height,
  };
};

const fetchDirectGiphy = async (endpoint, params, signal) => {
  const searchParams = new URLSearchParams({
    api_key: DIRECT_GIPHY_KEY,
    rating: "pg-13",
    ...params,
  });
  const res = await fetch(`${DIRECT_GIPHY_BASE}/${endpoint}?${searchParams.toString()}`, {
    signal,
  });
  if (!res.ok) {
    throw new Error(`GIPHY direct request failed (${res.status})`);
  }
  const body = await res.json();
  const data = (Array.isArray(body?.data) ? body.data : [])
    .map(mapDirectGiphyItem)
    .filter(Boolean);
  const pagination = body?.pagination || {};
  return {
    data,
    pagination: {
      offset: Number(pagination.offset ?? params.offset ?? 0),
      count: data.length,
      total_count: Number(pagination.total_count ?? data.length),
    },
    powered_by: "giphy",
  };
};

/**
 * Fetch trending or search GIFs.
 *
 * @param {object} options
 * @param {string} [options.query]
 * @param {number} [options.limit]
 * @param {number} [options.offset]
 * @param {string} [options.lang]
 * @param {AbortSignal} [options.signal]
 */
export const fetchGifs = async ({
  query = "",
  limit = 24,
  offset = 0,
  lang = "vi",
  signal,
} = {}) => {
  const trimmed = String(query || "").trim();
  const isSearch = trimmed.length > 0;
  const path = isSearch ? "/v1.0/gifs/search" : "/v1.0/gifs/trending";
  const params = isSearch
    ? { q: trimmed, limit, offset, lang }
    : { limit, offset, lang };

  try {
    const response = await getRequest(path, { params, signal });
    const payload = response?.data || {};
    return {
      data: Array.isArray(payload.data) ? payload.data : [],
      pagination: payload.pagination || {
        offset,
        count: Array.isArray(payload.data) ? payload.data.length : 0,
        total_count: Array.isArray(payload.data) ? payload.data.length : 0,
      },
      powered_by: payload.powered_by || "giphy",
    };
  } catch (error) {
    const status = error?.response?.status;
    if (DIRECT_GIPHY_KEY && (status === 404 || status === 503)) {
      return fetchDirectGiphy(
        isSearch ? "search" : "trending",
        isSearch
          ? { q: trimmed, limit: String(limit), offset: String(offset), lang }
          : { limit: String(limit), offset: String(offset) },
        signal,
      );
    }
    throw error;
  }
};

/**
 * Download a remote GIF to the local cache directory so it can be uploaded
 * cleanly through `commentPostWithImages` as an `image/gif` multipart file.
 */
export const downloadGifToCache = async (gifUrl, gifId) => {
  if (!gifUrl) throw new Error("Missing GIF URL");
  if (!/^https?:\/\//i.test(gifUrl)) return gifUrl;

  const safeId = String(gifId || Date.now()).replace(/[^a-zA-Z0-9_-]/g, "");
  const dest = `${FileSystem.cacheDirectory}comment_gif_${safeId}.gif`;

  try {
    const info = await FileSystem.getInfoAsync(dest);
    if (info?.exists && info.size > 0) {
      return dest;
    }
  } catch (_) {
    // Proceed to download fresh copy
  }

  const result = await FileSystem.downloadAsync(gifUrl, dest);
  if (result?.status && result.status >= 400) {
    throw new Error(`Failed to download GIF (${result.status})`);
  }
  return result.uri;
};

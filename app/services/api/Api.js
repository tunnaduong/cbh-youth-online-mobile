import * as Api from "./ApiByAxios";
import axiosInstance from "./axiosInstance";
import { getWrappedYear } from "../../utils/wrappedSeason";
import i18n from "../../i18n";
import { getTwoFactorDeviceToken } from "../../utils/deviceInfo";

export const isRequestCanceled = Api.isRequestCanceled;

// Lets a device the user chose to remember skip the two-factor step
const withDeviceToken = async (params) => {
  const deviceToken = await getTwoFactorDeviceToken();
  return deviceToken ? { ...params, device_token: deviceToken } : params;
};

// Authentication
export const loginRequest = async (params) => {
  try {
    const response = await Api.postRequest("/v1.0/login", await withDeviceToken(params));
    return response;
  } catch (error) {
    // console.error("Full error object:", error); // Log the full error object
    if (error.response && error.response.data && error.response.data.error) {
      throw new Error(error.response.data.error);
    } else if (
      error.response &&
      error.response.data &&
      error.response.data.message
    ) {
      throw new Error(error.response.data.message);
    } else {
      throw new Error(
        i18n.t("api.networkError")
      );
    }
  }
};

export const logoutRequest = () => {
  return Api.postRequest("/v1.0/logout");
};

export const signupRequest = (params) => {
  return Api.postRequest("/v1.0/register", params);
};

export const loginWithOAuth = async (params) => {
  try {
    const response = await Api.postRequest("/v1.0/login/oauth", await withDeviceToken(params));
    return response;
  } catch (error) {
    if (error.response && error.response.data && error.response.data.error) {
      throw new Error(error.response.data.error);
    } else if (
      error.response &&
      error.response.data &&
      error.response.data.message
    ) {
      throw new Error(error.response.data.message);
    } else {
      throw new Error(
        i18n.t("api.networkError")
      );
    }
  }
};

export const exchangeOAuthCode = async (params) => {
  try {
    console.log("Api: exchangeOAuthCode - Request params:", {
      code: params.code ? "present" : "missing",
      code_verifier: params.code_verifier ? "present" : "missing",
      provider: params.provider,
      providerType: typeof params.provider,
      providerLength: params.provider?.length,
      fullParams: params,
    });
    const response = await Api.postRequest("/v1.0/oauth/exchange", params);
    console.log("Api: exchangeOAuthCode - Response:", response);
    console.log("Api: exchangeOAuthCode - Response type:", typeof response);
    console.log(
      "Api: exchangeOAuthCode - Response keys:",
      Object.keys(response || {})
    );

    // Handle both direct response and response.data
    if (response && response.data) {
      return response.data;
    }
    return response;
  } catch (error) {
    console.log("Api: exchangeOAuthCode - Error:", error);
    console.log("Api: exchangeOAuthCode - Error response:", error.response);
    if (error.response && error.response.data && error.response.data.error) {
      throw new Error(error.response.data.error);
    } else if (
      error.response &&
      error.response.data &&
      error.response.data.message
    ) {
      throw new Error(error.response.data.message);
    } else {
      throw new Error(
        i18n.t("api.networkError")
      );
    }
  }
};

export const getHomePosts = (page = 1, config = {}) => {
  return Api.getRequest("/v1.0/topics?page=" + page, config);
};

export const getPersonalizedFeed = (page = 1, config = {}) => {
  return Api.getRequest("/v1.0/topics/feed?page=" + page, config);
};

export const getFeedRefreshCheck = (config = {}) => {
  return Api.getRequest("/v1.0/topics/feed/refresh-check", config);
};

export const getLatestFeed = (page = 1, config = {}) => {
  return Api.getRequest("/v1.0/topics/feed?mode=latest&page=" + page, config);
};

// The "Tin tức Đoàn" tab: the youth union news subforum, in the feed's post shape.
export const getNewsFeed = (page = 1, config = {}) => {
  return Api.getRequest("/v1.0/topics/feed?mode=youth-news&page=" + page, config);
};

export const getFollowingFeed = (page = 1, config = {}) => {
  return Api.getRequest("/v1.0/topics/feed?mode=following&page=" + page, config);
};

export const incrementPostView = (id) => {
  return Api.postRequest("/v1.0/topics/" + id + "/views");
};

export const votePost = (id, params) => {
  return Api.postRequest("/v1.0/topics/" + id + "/votes", params);
};

export const getPostVotes = (id, config = {}) => {
  return Api.getRequest("/v1.0/topics/" + id + "/votes", config);
};

export const translateTopic = (id, targetLang = "vi") => {
  return Api.postRequest(`/v1.0/topics/${id}/translate`, { target_lang: targetLang });
};

export const getCommentVotes = (id, config = {}) => {
  return Api.getRequest("/v1.0/comments/" + id + "/votes", config);
};

export const savePost = (id) => {
  return Api.postRequest("/v1.0/user/saved-topics", { topic_id: id });
};

export const unsavePost = (id) => {
  return Api.deleteRequest("/v1.0/user/saved-topics/" + id);
};

// Per-user feed filter ("Ẩn bài viết") - hides the post from this user's
// feed only, it stays public and reachable by link.
export const hidePost = (id) => {
  return Api.postRequest("/v1.0/user/hidden-topics", { topic_id: id });
};

export const unhidePost = (id) => {
  return Api.deleteRequest("/v1.0/user/hidden-topics/" + id);
};

// Archive ("kho lưu trữ") flips the post's own `hidden` column: it disappears
// for everyone else and only the author keeps seeing it, on their profile and
// in the archive screen.
export const archivePost = (id) => {
  return Api.postRequest("/v1.0/topics/" + id + "/archive");
};

export const unarchivePost = (id) => {
  return Api.deleteRequest("/v1.0/topics/" + id + "/archive");
};

export const getArchivedPosts = (page = 1, config = {}) => {
  return Api.getRequest("/v1.0/user/archived-topics?page=" + page, config);
};

export const createPost = (params) => {
  return Api.postRequest("/v1.0/topics", params);
};

export const verifyEmail = (token) => {
  return Api.getRequest("/v1.0/email/verify/" + token);
};

export const resendVerificationEmail = async () => {
  try {
    const response = await Api.postRequest("/v1.0/email/resend-verification");
    return response;
  } catch (error) {
    if (error.response && error.response.data && error.response.data.error) {
      throw new Error(error.response.data.error);
    } else if (
      error.response &&
      error.response.data &&
      error.response.data.message
    ) {
      throw new Error(error.response.data.message);
    } else {
      throw new Error(
        i18n.t("api.networkError")
      );
    }
  }
};

export const forgotPassword = (params) => {
  return Api.postRequest("/v1.0/password/reset", params);
};

export const uploadFile = (formData, config = {}) => {
  return Api.postFormDataRequest("/v1.0/upload", formData, config);
};

// Student (eKYC) verification - unlocks the Gift Shop discount once an admin
// approves the submitted selfie + student card photos.
export const getStudentVerificationStatus = () => {
  return Api.getRequest("/v1.0/student-verification/status");
};

export const submitStudentVerification = (params) => {
  return Api.postRequest("/v1.0/student-verification", params);
};

/**
 * Uploads one eKYC photo and returns its absolute URL.
 *
 * The submit endpoint validates selfie_url/student_card_url as `url`, but
 * /v1.0/upload answers with a root-relative path ("/storage/images/..."), so
 * it has to be resolved against the API origin before being sent back.
 *
 * @param {string} imageUri  Local file uri from expo-image-picker
 * @param {number} userId    Owner of the upload (the endpoint requires `uid`)
 * @param {string} [kind]    Photo label ("selfie" | "card") to keep filenames distinct
 */
export const uploadStudentVerificationPhoto = async (imageUri, userId, kind = "photo") => {
  const isPng = imageUri.toLowerCase().endsWith(".png");
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const formData = new FormData();
  formData.append("file", {
    uri: imageUri,
    type: isPng ? "image/png" : "image/jpeg",
    name: `verification_${kind}_${suffix}.${isPng ? "png" : "jpg"}`,
  });
  formData.append("uid", String(userId));

  const response = await uploadFile(formData);
  const path = response?.data?.path || response?.data?.url || response?.data?.file_url;
  if (!path) return null;
  if (path.startsWith("http")) return path;

  const base = (axiosInstance.defaults.baseURL || "").replace(/\/$/, "");
  return `${base}${path.startsWith("/") ? "" : "/"}${path}`;
};

export const MAX_INLINE_IMAGE_MB = 10;

/**
 * Uploads are served from the API host, but the backend builds the URL from
 * APP_URL (the main site), so keep only the "/storage/..." part and re-host
 * it - same normalisation the web client applies (src/utils/imageUpload.js).
 */
const toApiStorageUrl = (path) => {
  const storagePath = String(path).replace(/^https?:\/\/[^/]+/, "");
  const base = (axiosInstance.defaults.baseURL || "").replace(/\/$/, "");
  return `${base}${storagePath.startsWith("/") ? "" : "/"}${storagePath}`;
};

/**
 * Uploads one image for embedding in a post body (`![image](url)`) and
 * resolves to its public URL. Unlike attachments (cdn_image_id), the image
 * lives wherever the author put it in the text.
 *
 * @param {object} asset   expo-image-picker asset ({ uri, mimeType?, fileName? })
 * @param {number} userId  Owner of the upload (the endpoint requires `uid`)
 */
export const uploadInlineImage = async (asset, userId, config = {}) => {
  const mime = (asset.mimeType || "").toLowerCase();
  const fromUri = (asset.uri.split("?")[0].split(".").pop() || "").toLowerCase();
  // The backend files uploads by file extension, so the name has to carry a
  // real image one (picker assets can come back as "IMG_1234.HEIC" or with a
  // bare content:// uri) - otherwise it lands outside /storage/images and
  // skips the compression job.
  let ext = "jpg";
  if (mime === "image/png" || fromUri === "png") ext = "png";
  else if (mime === "image/gif" || fromUri === "gif") ext = "gif";
  const type = ext === "png" ? "image/png" : ext === "gif" ? "image/gif" : "image/jpeg";

  const formData = new FormData();
  formData.append("file", { uri: asset.uri, type, name: `image-${Date.now()}.${ext}` });
  formData.append("uid", String(userId));

  const response = await uploadFile(formData, config);
  const path = response?.data?.path;
  if (!path) throw new Error("Upload returned no path");
  return toApiStorageUrl(path);
};

/**
 * Server-rendered HTML + resolved @mentions for a post body, exactly as it
 * would display once published - the editor's Preview tab.
 */
export const previewPostMarkdown = (markdown, config = {}) => {
  return Api.postRequest("/v1.0/topics/preview", { markdown }, config);
};

// Study materials / marketplace
export const getStudyMaterials = (params = {}, config = {}) => {
  const query = new URLSearchParams(params).toString();
  return Api.getRequest(`/v1.0/study-materials${query ? `?${query}` : ""}`, config);
};

export const getStudyMaterial = (id, config = {}) => {
  return Api.getRequest(`/v1.0/study-materials/${id}`, config);
};

export const getStudyMaterialCategories = (config = {}) => {
  return Api.getRequest("/v1.0/study-material-categories", config);
};

export const createStudyMaterial = (params) => {
  return Api.postRequest("/v1.0/study-materials", params);
};

export const purchaseMaterial = (id) => {
  return Api.postRequest(`/v1.0/study-materials/${id}/purchase`);
};

export const getMaterialRatings = (id, page = 1, config = {}) => {
  return Api.getRequest(`/v1.0/study-materials/${id}/ratings?page=${page}`, config);
};

export const rateMaterial = (id, params) => {
  return Api.postRequest(`/v1.0/study-materials/${id}/ratings`, params);
};

export const downloadMaterial = (id) => {
  return axiosInstance.get(`/v1.0/study-materials/${id}/download`, {
    responseType: "blob",
    headers: {
      Accept: "application/octet-stream",
    },
  });
};

export const viewMaterial = (id) => {
  return Api.postRequest(`/v1.0/study-materials/${id}/view`);
};

// Gift points to another member. Pass `topic_id` (the post's author gets
// the points - works for anonymous posts too) or `username`.
export const giftPoints = (params) => {
  return Api.postRequest("/v1.0/points/gift", params);
};

// Points wallet
export const getWalletBalance = (config = {}) => {
  return Api.getRequest("/v1.0/wallet/balance", config);
};

export const getWalletTransactions = (params = {}, config = {}) => {
  const isSignalOnly =
    params && typeof params === "object" && ("signal" in params || "headers" in params);
  if (isSignalOnly) {
    return Api.getRequest("/v1.0/wallet/transactions", params);
  }
  const cleanParams = {};
  Object.entries(params || {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && k !== "signal") {
      cleanParams[k] = String(v);
    }
  });
  const query = new URLSearchParams(cleanParams).toString();
  const mergedConfig = params?.signal ? { ...config, signal: params.signal } : config;
  return Api.getRequest(
    `/v1.0/wallet/transactions${query ? `?${query}` : ""}`,
    mergedConfig
  );
};

export const getWithdrawalRequests = (config = {}) => {
  return Api.getRequest("/v1.0/wallet/withdrawal-requests", config);
};

export const createDepositRequest = (params) => {
  return Api.postRequest("/v1.0/wallet/deposit-request", params);
};

export const requestWithdrawal = (params) => {
  return Api.postRequest("/v1.0/wallet/withdrawal-request", params);
};

export const cancelWithdrawalRequest = (id) => {
  return Api.postRequest(`/v1.0/wallet/withdrawal-requests/${id}/cancel`);
};

export const forgotPasswordVerify = async (params) => {
  try {
    console.log("forgotPasswordVerify: Sending request with params:", {
      email: params.email,
      hasToken: !!params.token,
      hasPassword: !!params.password,
      hasPasswordConfirmation: !!params.password_confirmation,
    });
    const response = await Api.postRequest(
      "/v1.0/password/reset/verify",
      params
    );
    console.log("forgotPasswordVerify: Response received:", response);
    return response;
  } catch (error) {
    console.error("forgotPasswordVerify: Error details:", {
      message: error.message,
      response: error.response,
      status: error.response?.status,
      statusText: error.response?.statusText,
      data: error.response?.data,
      config: error.config,
      url: error.config?.url,
      baseURL: error.config?.baseURL,
      fullURL: error.config?.baseURL + error.config?.url,
    });
    throw error;
  }
};

export const getPostDetail = (id, config = {}) => {
  return Api.getRequest("/v1.0/topics/" + id, config);
};

export const commentPost = (id, params) => {
  return Api.postRequest("/v1.0/topics/" + id + "/comments", params);
};

export const commentPostWithImages = (id, params, imageUris) => {
  const formData = new FormData();
  if (params.comment) formData.append("comment", params.comment);
  formData.append("topic_id", String(params.topic_id));
  if (params.replying_to != null) formData.append("replying_to", String(params.replying_to));
  if (params.is_anonymous != null) formData.append("is_anonymous", params.is_anonymous ? "1" : "0");
  (Array.isArray(imageUris) ? imageUris : [imageUris]).forEach((uri, i) => {
    const ext = uri.split(".").pop()?.split("?")[0]?.toLowerCase() || "jpg";
    const mime = ext === "png" ? "image/png" : ext === "gif" ? "image/gif" : ext === "webp" ? "image/webp" : "image/jpeg";
    formData.append("images[]", { uri, name: `comment_image_${i}.${ext}`, type: mime });
  });
  return Api.postFormDataRequest("/v1.0/topics/" + id + "/comments", formData);
};

export const voteComment = (id, params) => {
  return Api.postRequest("/v1.0/comments/" + id + "/votes", params);
};

export const updateComment = (id, params) => {
  return Api.putRequest("/v1.0/comments/" + id, params);
};

export const deleteComment = (id) => {
  return Api.deleteRequest("/v1.0/comments/" + id);
};

export const getForumCategories = (config = {}) => {
  return Api.getRequest("/v1.0/forum/categories", config);
};

export const getCurrentUser = (config = {}) => {
  return Api.getRequest("/v1.0/user", config);
};

export const getCurrentPoints = (config = {}) => {
  return Api.getRequest("/v1.0/user/current-points", config);
};

export const deleteAccount = async (password) => {
  try {
    const response = await Api.postRequest("/v1.0/user/delete-account", {
      password,
      confirm_text: "XÓA TÀI KHOẢN",
    });
    return response;
  } catch (error) {
    if (error.response && error.response.data && error.response.data.error) {
      throw new Error(error.response.data.error);
    } else if (
      error.response &&
      error.response.data &&
      error.response.data.message
    ) {
      throw new Error(error.response.data.message);
    } else {
      throw new Error(
        i18n.t("api.networkError")
      );
    }
  }
};

export const getProfile = (username, config = {}) => {
  return Api.getRequest("/v1.0/users/" + username + "/profile", config);
};

export const getUserPosts = (username, page = 1, perPage = 10, config = {}) => {
  return Api.getRequest(
    "/v1.0/users/" + username + "/posts?page=" + page + "&per_page=" + perPage,
    config
  );
};

// Posts that make up a profile's "likes" total, sortable:
// newest | oldest | most_liked | least_liked
export const getUserLikedPosts = (username, page = 1, perPage = 10, sort = "newest", config = {}) => {
  return Api.getRequest(
    "/v1.0/users/" + username + "/likes?page=" + page + "&per_page=" + perPage + "&sort=" + sort,
    config
  );
};

// Flat photo gallery of a profile (every image of the user's posts), paged:
// { data: [{ id, url, post_id, post_title, post_anonymous, created_at }],
//   total, current_page, per_page, has_more }
export const getUserPhotos = (username, page = 1, perPage = 30, config = {}) => {
  return Api.getRequest(
    "/v1.0/users/" + username + "/photos?page=" + page + "&per_page=" + perPage,
    config
  );
};

// Flat video gallery of a profile (every video of the user's posts), paged:
// { data: [{ id, url, post_id, post_title, post_anonymous, created_at }],
//   total, current_page, per_page, has_more }
export const getUserVideos = (username, page = 1, perPage = 30, config = {}) => {
  return Api.getRequest(
    "/v1.0/users/" + username + "/videos?page=" + page + "&per_page=" + perPage,
    config
  );
};

export const followUser = (username) => {
  return Api.postRequest("/v1.0/users/" + username + "/follow");
};

export const unfollowUser = (username) => {
  return Api.deleteRequest("/v1.0/users/" + username + "/unfollow");
};

export const getSubforums = (config = {}) => {
  return Api.getRequest("/v1.0/forum/subforums", config);
};

// Role-aware subforum list — recommended for Create/Edit post screens
// Returns [{label, value, category}] directly without wrapping
// export const getSubforumsForEdit = () => {
//   return Api.getRequest("/api/forum/subforums");
// };

export const deletePost = (id) => {
  return Api.deleteRequest("/v1.0/topics/" + id);
};

export const getPost = (id, config = {}) => {
  return Api.getRequest("/v1.0/topics/" + id, config);
};

export const updatePost = (id, params) => {
  return Api.putRequest("/v1.0/topics/" + id, params);
};

export const getOnlineStatus = (username, config = {}) => {
  return Api.getRequest("/v1.0/users/" + username + "/online-status", config);
};

export const updateProfile = (username, params) => {
  return Api.putRequest("/v1.0/users/" + username + "/profile", params);
};

export const uploadCoverPhoto = (username, formData) => {
  return Api.postFormDataRequest("/v1.0/users/" + username + "/cover", formData);
};

// Pro Plus: the member's own image as avatar / profile frame.
// formData: kind ("avatar" | "profile") + image.
export const uploadCustomFrame = (username, formData) => {
  return Api.postFormDataRequest("/v1.0/users/" + username + "/custom-frame", formData);
};

export const deleteCustomFrame = (username, kind) => {
  return Api.deleteRequest("/v1.0/users/" + username + "/custom-frame/" + kind);
};

export const changePassword = (params) => {
  return Api.postRequest("/v1.0/password/change", params);
};

// Two-factor authentication
// Login: when /login (or /login/oauth) answers `two_factor_required`, the
// token is only issued after the code is checked here.
export const verifyTwoFactorLogin = (params) => {
  return Api.postRequest("/v1.0/login/two-factor", params);
};

export const resendTwoFactorLoginCode = (params) => {
  return Api.postRequest("/v1.0/login/two-factor/resend", params);
};

// Settings
export const getTwoFactorStatus = () => Api.getRequest("/v1.0/two-factor");
export const setupTwoFactorTotp = (params) => Api.postRequest("/v1.0/two-factor/totp", params);
export const setupTwoFactorEmail = (params) => Api.postRequest("/v1.0/two-factor/email", params);
// Two-factor by approval on a device that is already logged in.
export const setupTwoFactorDevice = (params) => Api.postRequest("/v1.0/two-factor/device", params);
// The device logging in: ask for an approval (shows a number), then poll.
export const startLoginApproval = (params) =>
  Api.postRequest("/v1.0/login/two-factor/approval", params);
export const getLoginApprovalStatus = (params) =>
  Api.postRequest("/v1.0/login/two-factor/approval/status", params);
// A logged-in device: the logins waiting for an answer, and answering one.
export const getLoginApprovals = () => Api.getRequest("/v1.0/two-factor/approvals");
export const respondLoginApproval = (id, params) =>
  Api.postRequest(`/v1.0/two-factor/approvals/${id}`, params);
export const sendTwoFactorEmailCode = () => Api.postRequest("/v1.0/two-factor/email/send");
export const confirmTwoFactor = (params) => Api.postRequest("/v1.0/two-factor/confirm", params);
export const disableTwoFactor = (params) => Api.postRequest("/v1.0/two-factor/disable", params);
export const regenerateTwoFactorRecoveryCodes = (params) =>
  Api.postRequest("/v1.0/two-factor/recovery-codes", params);
export const forgetTwoFactorTrustedDevices = () =>
  Api.deleteRequest("/v1.0/two-factor/trusted-devices");
// skip: true = logins through Google/Facebook/Apple need no second step.
export const setTwoFactorSocialLogin = (skip) =>
  Api.putRequest("/v1.0/two-factor/social-login", { skip });

// Logged-in devices
export const getDeviceSessions = (config = {}) => Api.getRequest("/v1.0/sessions", config);
export const logoutDeviceSession = (id) => Api.deleteRequest(`/v1.0/sessions/${id}`);
// Logs out every device except this one
export const logoutOtherDeviceSessions = () => Api.deleteRequest("/v1.0/sessions");


export const getSavedPosts = (config = {}) => {
  return Api.getRequest("/v1.0/user/saved-topics", config);
};

export const getActivities = (config = {}) => {
  return Api.getRequest("/v1.0/activities", config);
};

export const getMemberRanking = (limit = 8, config = {}) => {
  return Api.getRequest("/v1.0/users/ranking?limit=" + limit, config);
};

export const getLikedPosts = (config = {}) => {
  return Api.getRequest("/v1.0/activities/liked", config);
};

export const getStories = (config = {}) => {
  return Api.getRequest("/v1.0/stories", config);
};

export const createStory = (formData, config = {}) => {
  return Api.postFormDataRequest("/v1.0/stories", formData, config);
};

export const deleteStory = (id) => {
  return Api.deleteRequest("/v1.0/stories/" + id);
};

export const reactToStory = (storyId, reactionType) => {
  return Api.postRequest("/v1.0/stories/" + storyId + "/react", {
    reaction_type: reactionType,
  });
};

export const removeStoryReaction = (storyId) => {
  return Api.deleteRequest("/v1.0/stories/" + storyId + "/react");
};

export const replyToStory = (storyId, content) => {
  return Api.postRequest("/v1.0/stories/" + storyId + "/reply", {
    content: content,
  });
};

export const getStoryViewers = (storyId, config = {}) => {
  return Api.getRequest("/v1.0/stories/" + storyId + "/viewers", config);
};

export const getStoryArchive = (config = {}) => {
  return Api.getRequest("/v1.0/stories/archive", config);
};

export const markStoryAsViewed = (storyId) => {
  return Api.postRequest("/v1.0/stories/" + storyId + "/view", {});
};

export const searchQuery = (query, type = "", config = {}) => {
  return Api.getRequest("/v1.0/search?query=" + query + "&type=" + type, config);
};

export const getSearchSuggestions = (config = {}) => {
  return Api.getRequest("/v1.0/search/suggestions", config);
};

export const getSubforumPosts = (id, config = {}) => {
  return Api.getRequest("/v1.0/forum/subforums/" + id + "/topics", config);
};

export const getConversations = (config = {}) => {
  return Api.getRequest("/v1.0/chat/conversations", config);
};

export const getConversationMessages = (id, page = 1, config = {}) => {
  return Api.getRequest(
    "/v1.0/chat/conversations/" + id + "/messages?page=" + page,
    config
  );
};

export const sendMessage = (id, params) => {
  return Api.postRequest(
    "/v1.0/chat/conversations/" + id + "/messages",
    params
  );
};

export const getConversationMedia = (id, type, page = 1, config = {}) => {
  return Api.getRequest(
    `/v1.0/chat/conversations/${id}/media?type=${type}&page=${page}`,
    config
  );
};

export const searchChatUsername = (query, config = {}) => {
  return Api.getRequest("/v1.0/chat/search/users?username=" + query, config);
};

export const createConversation = (id) => {
  return Api.postRequest("/v1.0/chat/conversations", {
    participant_id: id,
  });
};

// The viewer's own list settings for a conversation (Messenger-style swipe /
// long-press actions). params: { pinned?, archived?, unread?, muted?, mute_minutes? }
export const updateConversationSettings = (id, params) => {
  return Api.putRequest(`/v1.0/chat/conversations/${id}/settings`, params);
};

// "Delete for me": hides the history for the viewer only.
export const deleteConversationForMe = (id) => {
  return Api.deleteRequest(`/v1.0/chat/conversations/${id}`);
};

export const markConversationAsRead = (id) => {
  return Api.postRequest(`/v1.0/chat/conversations/${id}/read`);
};

export const markConversationAsDelivered = (id, messageId = null) => {
  return Api.postRequest(`/v1.0/chat/conversations/${id}/delivered`, messageId ? { message_id: messageId } : {});
};

export const reactToMessage = (messageId, reactionType) => {
  return Api.postRequest(`/v1.0/chat/messages/${messageId}/reactions`, {
    reaction_type: reactionType,
  });
};

export const removeMessageReaction = (messageId) => {
  return Api.deleteRequest(`/v1.0/chat/messages/${messageId}/reactions`);
};

export const recallMessage = (messageId) => {
  return Api.postRequest(`/v1.0/chat/messages/${messageId}/recall`);
}

export const editMessage = (messageId, content) => {
  return Api.putRequest(`/v1.0/chat/messages/${messageId}`, { content });
};

export const forwardMessage = (messageId, { conversationIds, userIds } = {}) => {
  return Api.postRequest(`/v1.0/chat/messages/${messageId}/forward`, {
    conversation_ids: conversationIds || [],
    user_ids: userIds || [],
  });
};

// Share a forum post into conversations as a quick message. The message body is
// built server-side from the topic, so only the target list travels from here.
export const sharePostToChat = (topicId, { conversationIds, userIds, note } = {}) => {
  return Api.postRequest("/v1.0/chat/share/topic", {
    topic_id: topicId,
    conversation_ids: conversationIds || [],
    user_ids: userIds || [],
    note: note || null,
  });
};

// Group chat management
export const createGroupConversation = (name, participantIds) => {
  return Api.postRequest("/v1.0/chat/groups", {
    name,
    participants: participantIds,
  });
};

export const getGroupDetails = (conversationId, config = {}) => {
  return Api.getRequest(`/v1.0/chat/groups/${conversationId}`, config);
};

export const getGroupSeenReceipts = (conversationId, config = {}) => {
  return Api.getRequest(`/v1.0/chat/groups/${conversationId}/seen`, config);
};

export const renameGroupConversation = (conversationId, name) => {
  return Api.putRequest(`/v1.0/chat/groups/${conversationId}`, { name });
};

export const updateGroupPermissions = (conversationId, updates) => {
  return Api.putRequest(`/v1.0/chat/groups/${conversationId}/permissions`, updates);
};

export const addGroupParticipants = (conversationId, participantIds) => {
  return Api.postRequest(`/v1.0/chat/groups/${conversationId}/participants`, {
    participants: participantIds,
  });
};

export const removeGroupParticipant = (conversationId, userId) => {
  return Api.deleteRequest(`/v1.0/chat/groups/${conversationId}/participants/${userId}`);
};

export const leaveGroupConversation = (conversationId) => {
  return Api.postRequest(`/v1.0/chat/groups/${conversationId}/leave`);
};

export const deleteGroupConversation = (conversationId) => {
  return Api.deleteRequest(`/v1.0/chat/groups/${conversationId}`);
};

// imageUri: local file uri from expo-image-picker
export const updateGroupAvatar = (conversationId, imageUri) => {
  const formData = new FormData();
  formData.append("avatar", {
    uri: imageUri,
    type: imageUri.endsWith(".png") ? "image/png" : "image/jpeg",
    name: imageUri.endsWith(".png") ? "group_avatar.png" : "group_avatar.jpg",
  });
  return Api.postFormDataRequest(`/v1.0/chat/groups/${conversationId}/avatar`, formData);
};

export const addGroupDeputy = (conversationId, userId) => {
  return Api.postRequest(`/v1.0/chat/groups/${conversationId}/deputies`, { user_id: userId });
};

export const removeGroupDeputy = (conversationId, userId) => {
  return Api.deleteRequest(`/v1.0/chat/groups/${conversationId}/deputies/${userId}`);
};

export const transferGroupOwnership = (conversationId, userId) => {
  return Api.postRequest(`/v1.0/chat/groups/${conversationId}/transfer-ownership`, { user_id: userId });
};

export const getGroupInviteLink = (conversationId) => {
  return Api.getRequest(`/v1.0/chat/groups/${conversationId}/invite-link`);
};

export const regenerateGroupInviteLink = (conversationId) => {
  return Api.postRequest(`/v1.0/chat/groups/${conversationId}/invite-link/regenerate`);
};

export const getGroupInvitePreview = (token) => {
  return Api.getRequest(`/v1.0/chat/groups/invite/${token}`);
};

export const joinGroupViaInvite = (token) => {
  return Api.postRequest(`/v1.0/chat/groups/invite/${token}/join`);
};

// Chat background (private + group conversations, not the public chat)
export const getConversationBackground = (conversationId, config = {}) => {
  return Api.getRequest(`/v1.0/chat/conversations/${conversationId}/background`, config);
};

// imageUri: local file uri from expo-image-picker
export const uploadConversationBackground = (conversationId, imageUri) => {
  const formData = new FormData();
  formData.append("image", {
    uri: imageUri,
    type: imageUri.endsWith(".png") ? "image/png" : "image/jpeg",
    name: imageUri.endsWith(".png") ? "chat_background.png" : "chat_background.jpg",
  });
  return Api.postFormDataRequest(`/v1.0/chat/conversations/${conversationId}/background`, formData);
};

export const selectConversationBackground = (conversationId, userContentId) => {
  return Api.postRequest(`/v1.0/chat/conversations/${conversationId}/background/select`, {
    user_content_id: userContentId,
  });
};

export const resetConversationBackground = (conversationId) => {
  return Api.deleteRequest(`/v1.0/chat/conversations/${conversationId}/background`);
};

// Search users by partial username/display name (e.g. for "create group" / "add members" pickers)
export const searchUserSuggestions = (query, excludeConversationId, config = {}) => {
  const params = new URLSearchParams({ q: query });
  if (excludeConversationId) params.set("exclude_conversation_id", excludeConversationId);
  return Api.getRequest(`/v1.0/chat/search/user-suggestions?${params.toString()}`, config);
};

// Notifications
export const getNotifications = (page = 1, perPage = 20, config = {}) => {
  return Api.getRequest(`/v1.0/notifications?page=${page}&per_page=${perPage}`, config);
};

export const getUnreadNotificationCount = (config = {}) => {
  return Api.getRequest("/v1.0/notifications/unread-count", config);
};

export const markNotificationAsRead = (id) => {
  return Api.postRequest(`/v1.0/notifications/${id}/read`);
};

export const markAllNotificationsAsRead = () => {
  return Api.postRequest("/v1.0/notifications/read-all");
};

// Opening the notifications tab: clears the bell badge (`unseen_count`)
// without marking anything read.
export const markNotificationsSeen = () => {
  return Api.postRequest("/v1.0/notifications/seen");
};

export const deleteNotification = (id) => {
  return Api.deleteRequest(`/v1.0/notifications/${id}`);
};

// Notification Settings
export const getNotificationSettings = () => {
  return Api.getRequest("/v1.0/notification-settings");
};

export const updateNotificationSettings = (params) => {
  return Api.putRequest("/v1.0/notification-settings", params);
};

// Expo Push Notifications
export const registerExpoPushToken = (params) => {
  return Api.postRequest("/v1.0/notifications/expo/register", params);
};

export const unregisterExpoPushToken = (params) => {
  return Api.deleteRequest("/v1.0/notifications/expo/unregister", params);
};

// iOS VoIP (PushKit) token: lets the API ring calls through CallKit.
export const registerVoipPushToken = (params) => {
  return Api.postRequest("/v1.0/notifications/voip/register", params);
};

export const getExpoPushTokens = () => {
  return Api.getRequest("/v1.0/notifications/expo/tokens");
};

export const reportUser = (params) => {
  return Api.postRequest("/v1.0/reports", params);
};

// Student / class violation report (ReportScreen flow): { type: "student" |
// "class", subject_name, violation_type?, report_date? (YYYY-MM-DD), notes?,
// absences?, cleanliness?, uniform? }
export const submitViolationReport = (params) => {
  return Api.postRequest("/v1.0/violation-reports", params);
};

// In-app feedback (bug reports & suggestions)
export const submitFeedback = (params) => {
  return Api.postRequest("/v1.0/feedback", params);
};

// Anonymous confessions for CBH Youth Online Facebook page (multipart with optional images[])
export const submitConfession = (formData) => {
  return Api.postFormDataRequest("/v1.0/confessions", formData);
};

export const blockUser = (userId) => {
  return Api.postRequest("/v1.0/users/block", { blocked_user_id: userId });
};

export const unblockUser = (userId) => {
  return Api.postRequest("/v1.0/users/unblock", { blocked_user_id: userId });
};

export const getBlockedUsers = (config = {}) => {
  return Api.getRequest("/v1.0/users/blocked", config);
};

export const getMentionSuggestions = (q, config = {}) => {
  return Api.getRequest(`/v1.0/mention-suggestions?q=${encodeURIComponent(q)}`, config);
};

export const getConversationMentionSuggestions = (conversationId, q, config = {}) => {
  return Api.getRequest(`/v1.0/chat/conversations/${conversationId}/mention-suggestions?q=${encodeURIComponent(q)}`, config);
};

// Games
export const getGames = (params = {}, config = {}) => {
  const query = new URLSearchParams(params).toString();
  return Api.getRequest(`/v1.0/games${query ? `?${query}` : ""}`, config);
};

export const getGame = (slug, config = {}) => {
  return Api.getRequest(`/v1.0/games/${slug}`, config);
};

export const getRandomGame = (platform, config = {}) => {
  return Api.getRequest(`/v1.0/games/random${platform ? `?platform=${platform}` : ""}`, config);
};

export const getGameLeaderboard = (period = "week", config = {}) => {
  return Api.getRequest(`/v1.0/games/leaderboard?period=${period}`, config);
};

export const getGameNowPlaying = (config = {}) => {
  return Api.getRequest("/v1.0/games/now-playing", config);
};

// Universities
export const getUniversityOptions = (config = {}) => {
  return Api.getRequest("/v1.0/universities/options", config);
};

export const getUniversities = (params = {}, config = {}) => {
  const query = new URLSearchParams(params).toString();
  return Api.getRequest(`/v1.0/universities${query ? `?${query}` : ""}`, config);
};

export const searchUniversities = (q, autocomplete = false, config = {}) => {
  const query = new URLSearchParams({ q, ...(autocomplete ? { autocomplete: "1" } : {}) }).toString();
  return Api.getRequest(`/v1.0/universities/search?${query}`, config);
};

// Class timetable (one per account, shared with the web; vaolop.app format)
export const getTimetable = (config = {}) => {
  return Api.getRequest("/v1.0/timetable", config);
};

export const saveTimetable = (data) => {
  return Api.putRequest("/v1.0/timetable", { data });
};

export const resetTimetable = () => {
  return Api.deleteRequest("/v1.0/timetable");
};

// AI reads a timetable from text and/or a photo; returns { data, note }
// without saving. The model can take a while on a photo.
export const aiImportTimetable = (formData) => {
  return Api.postFormDataRequest("/v1.0/timetable/ai-import", formData, { timeout: 90000 });
};

// Exam score lookup (API proxies the Sở GD&ĐT sites)
export const getExamScoreConfig = (source, config = {}) => {
  return Api.getRequest(`/v1.0/exam-scores/${source}/config`, config);
};

export const getExamScoreCaptcha = (source, config = {}) => {
  return Api.getRequest(`/v1.0/exam-scores/${source}/captcha`, config);
};

export const searchExamScore = (source, params, config = {}) => {
  return Api.postRequest(`/v1.0/exam-scores/${source}/search`, params, config);
};

export const searchGrade10Score = (sbd, config = {}) => {
  return Api.getRequest(
    `/v1.0/exam-scores/ninh-binh-10/search?sbd=${encodeURIComponent(sbd)}`,
    config
  );
};

// Quiz
export const getQuizTopics = (config = {}) => {
  return Api.getRequest("/v1.0/quiz/topics", config);
};

export const startQuiz = (count, difficulty, topic, grade, customTopic) => {
  return Api.postRequest(
    "/v1.0/quiz/start",
    {
      count,
      difficulty,
      topic,
      grade,
      custom_topic: customTopic,
    },
    // Explicit (rather than relying on the instance-wide default) since
    // this waits on AI generation specifically - keeping it scoped here
    // means it doesn't change the timeout for every other request.
    { timeout: 30000 }
  );
};

export const submitQuiz = (quizSetId, answers) => {
  return Api.postRequest(`/v1.0/quiz/${quizSetId}/submit`, { answers });
};

export const answerQuizQuestion = (quizSetId, id, answer) => {
  return Api.postRequest(`/v1.0/quiz/${quizSetId}/answer`, { id, answer });
};

export const getQuizLeaderboard = (period = "week", config = {}) => {
  return Api.getRequest(`/v1.0/quiz/leaderboard?period=${period}`, config);
};

export const joinQuiz = (quizSetId, config = {}) => {
  return Api.postRequest(`/v1.0/quiz/${quizSetId}/join`, {}, config);
};

export const restartQuiz = (quizSetId) => {
  return Api.postRequest(`/v1.0/quiz/${quizSetId}/restart`, {});
};

// Custom quiz sets - built from user-supplied text/HTML or an uploaded
// document (.docx/.txt/.pdf) instead of AI generation from a topic. Backend
// requires exactly one of content_html or file - see QuizController::custom.
export const createCustomQuiz = (formData) => {
  return Api.postFormDataRequest("/v1.0/quiz/custom", formData);
};

// Managed ad slots (configured in web /admin/ads)
export const getAds = (placement, config = {}) => {
  const qs = placement ? `?placement=${encodeURIComponent(placement)}` : "";
  return Api.getRequest(`/v1.0/ads${qs}`, config);
};

export const trackAd = (id, type) => {
  return Api.postRequest(`/v1.0/ads/${id}/track`, { type });
};

// CBH Wrapped annual stats
export const getWrappedStats = (year = getWrappedYear(), config = {}) => {
  return Api.getRequest(`/v1.0/wrapped?year=${encodeURIComponent(year)}`, config);
};

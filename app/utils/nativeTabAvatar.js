import { PixelRatio, Platform } from "react-native";
import {
  ClipOp,
  FilterMode,
  ImageFormat,
  MipmapMode,
  PaintStyle,
  Skia,
} from "@shopify/react-native-skia";
import * as FileSystem from "expo-file-system/legacy";

const ICON_SIZE_PT = 28;
const memoryCache = new Map();
const inFlight = new Map();

const hashString = (str) => {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
};

const renderCircularAvatarBase64 = (image, px, scale, ringColor, ringWidthPt) => {
  const surface = Skia.Surface.MakeOffscreen(px, px);
  if (!surface) return null;

  const canvas = surface.getCanvas();
  canvas.clear(Skia.Color("transparent"));

  const cx = px / 2;
  const cy = px / 2;
  const ringStroke = ringWidthPt * scale;
  const clipRadius = Math.max(1, cx - ringStroke * 0.5);

  const srcW = image.width();
  const srcH = image.height();
  const side = Math.min(srcW, srcH);
  const srcX = (srcW - side) / 2;
  const srcY = (srcH - side) / 2;

  canvas.save();
  const clipPath = Skia.Path.Make();
  clipPath.addCircle(cx, cy, clipRadius);
  canvas.clipPath(clipPath, ClipOp.Intersect, true);

  const imgPaint = Skia.Paint();
  imgPaint.setAntiAlias(true);
  const dstInset = cx - clipRadius;
  const dstSize = clipRadius * 2;
  canvas.drawImageRectOptions(
    image,
    Skia.XYWHRect(srcX, srcY, side, side),
    Skia.XYWHRect(dstInset, dstInset, dstSize, dstSize),
    FilterMode.Linear,
    MipmapMode.Linear,
    imgPaint
  );
  canvas.restore();

  if (ringStroke > 0 && ringColor) {
    const ringPaint = Skia.Paint();
    ringPaint.setAntiAlias(true);
    ringPaint.setStyle(PaintStyle.Stroke);
    ringPaint.setStrokeWidth(ringStroke);
    ringPaint.setColor(Skia.Color(ringColor));
    canvas.drawCircle(cx, cy, cx - ringStroke / 2, ringPaint);
  }

  surface.flush();
  const snapshot = surface.makeImageSnapshot();
  return snapshot?.encodeToBase64(ImageFormat.PNG, 100) || null;
};

/**
 * Generates retina circular PNG icons (normal + focused) from a remote avatar
 * URL so iOS 26's native UITabBar can display the user's real circular photo
 * with UIImageRenderingModeAlwaysOriginal (Threads style).
 */
export const getNativeTabAvatarIcons = async (avatarUrl, isDarkMode) => {
  if (Platform.OS !== "ios" || !avatarUrl) return null;

  const scale = Math.max(2, Math.min(3, Math.round(PixelRatio.get() || 3)));
  const px = Math.round(ICON_SIZE_PT * scale);
  const key = `${hashString(avatarUrl)}-${isDarkMode ? "d" : "l"}-${scale}`;

  if (memoryCache.has(key)) {
    return memoryCache.get(key);
  }
  if (inFlight.has(key)) {
    return inFlight.get(key);
  }

  const task = (async () => {
    const baseDir = FileSystem.cacheDirectory;
    if (!baseDir) return null;

    const normalPath = `${baseDir}tab-avatar-${key}-n.png`;
    const selectedPath = `${baseDir}tab-avatar-${key}-s.png`;
    const rawPath = `${baseDir}tab-avatar-raw-${key}.tmp`;

    try {
      const [nInfo, sInfo] = await Promise.all([
        FileSystem.getInfoAsync(normalPath),
        FileSystem.getInfoAsync(selectedPath),
      ]);
      if (nInfo.exists && sInfo.exists) {
        const cached = {
          normal: { uri: normalPath, width: ICON_SIZE_PT, height: ICON_SIZE_PT, scale },
          selected: { uri: selectedPath, width: ICON_SIZE_PT, height: ICON_SIZE_PT, scale },
        };
        memoryCache.set(key, cached);
        return cached;
      }

      const downloaded = await FileSystem.downloadAsync(avatarUrl, rawPath);
      if (!downloaded?.uri || (downloaded.status && downloaded.status >= 400)) {
        return null;
      }

      const data = await Skia.Data.fromURI(downloaded.uri);
      const image = data ? Skia.Image.MakeImageFromEncoded(data) : null;
      if (!image) return null;

      const normalRing = isDarkMode ? "rgba(255, 255, 255, 0.25)" : "rgba(0, 0, 0, 0.14)";
      const selectedRing = isDarkMode ? "#FFFFFF" : "#000000";

      const normalB64 = renderCircularAvatarBase64(image, px, scale, normalRing, 0.75);
      const selectedB64 = renderCircularAvatarBase64(image, px, scale, selectedRing, 1.75);
      if (!normalB64 || !selectedB64) return null;

      await Promise.all([
        FileSystem.writeAsStringAsync(normalPath, normalB64, {
          encoding: FileSystem.EncodingType.Base64,
        }),
        FileSystem.writeAsStringAsync(selectedPath, selectedB64, {
          encoding: FileSystem.EncodingType.Base64,
        }),
      ]);

      const result = {
        normal: { uri: normalPath, width: ICON_SIZE_PT, height: ICON_SIZE_PT, scale },
        selected: { uri: selectedPath, width: ICON_SIZE_PT, height: ICON_SIZE_PT, scale },
      };
      memoryCache.set(key, result);
      return result;
    } catch (error) {
      return null;
    } finally {
      FileSystem.deleteAsync(rawPath, { idempotent: true }).catch(() => {});
      inFlight.delete(key);
    }
  })();

  inFlight.set(key, task);
  return task;
};

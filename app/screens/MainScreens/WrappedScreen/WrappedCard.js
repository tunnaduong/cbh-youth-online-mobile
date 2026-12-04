import React, { forwardRef, useEffect, useMemo, useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity, Image as RNImage } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Image as ExpoImage } from "expo-image";
import Svg, { Defs, RadialGradient, Stop, Rect, Circle, Pattern } from "react-native-svg";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { formatExactNumber, formatWrappedNumber } from "./wrappedUtils";

const CYO_LOGO = require("../../../assets/logo.png");

function GrainOverlay({ size, idSuffix }) {
  const dots = useMemo(
    () => [
      { cx: 1.5, cy: 2.0, r: 0.7, o: 0.14 },
      { cx: 5.2, cy: 1.4, r: 0.6, o: 0.1 },
      { cx: 8.4, cy: 3.7, r: 0.8, o: 0.12 },
      { cx: 3.1, cy: 6.5, r: 0.65, o: 0.14 },
      { cx: 7.0, cy: 8.1, r: 0.75, o: 0.1 },
      { cx: 10.6, cy: 6.2, r: 0.6, o: 0.13 },
      { cx: 2.0, cy: 10.4, r: 0.7, o: 0.11 },
      { cx: 9.2, cy: 10.8, r: 0.65, o: 0.12 },
    ],
    []
  );

  return (
    <Svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
    >
      <Defs>
        <Pattern id={`grain-${idSuffix}`} width="12" height="12" patternUnits="userSpaceOnUse">
          {dots.map((d, i) => (
            <Circle key={i} cx={d.cx} cy={d.cy} r={d.r} fill="#FFFFFF" fillOpacity={d.o} />
          ))}
        </Pattern>
      </Defs>
      <Rect x="0" y="0" width={size} height={size} fill={`url(#grain-${idSuffix})`} />
    </Svg>
  );
}

function CardBackdrop({ theme, size, idSuffix }) {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {theme === "intro" && (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: "#09090B" }]}>
          <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
            <Defs>
              <RadialGradient id={`intro-a-${idSuffix}`} cx="20%" cy="14%" r="65%">
                <Stop offset="0%" stopColor="#486CFF" stopOpacity="0.82" />
                <Stop offset="42%" stopColor="#10B981" stopOpacity="0.38" />
                <Stop offset="70%" stopColor="#FACC15" stopOpacity="0.16" />
                <Stop offset="100%" stopColor="#09090B" stopOpacity="0" />
              </RadialGradient>
            </Defs>
            <Rect x="0" y="0" width={size} height={size} fill={`url(#intro-a-${idSuffix})`} />
          </Svg>
        </View>
      )}

      {theme === "messages" && (
        /* IMG_1714 theme: periwinkle/cobalt indigo top bleeding into obsidian */
        <LinearGradient
          colors={["#B9BDF0", "#626EE0", "#2A3070", "#111324", "#0B0C14"]}
          locations={[0, 0.24, 0.52, 0.78, 1]}
          start={{ x: 0.15, y: 0 }}
          end={{ x: 0.7, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      )}

      {theme === "interactions" && (
        /* IMG_1715 theme: dark violet melting into warm sunset coral/peach glow */
        <LinearGradient
          colors={["#15131F", "#252035", "#4D3B63", "#C86D6B", "#F6A183"]}
          locations={[0, 0.26, 0.55, 0.82, 1]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      )}

      {theme === "top-post" && (
        <LinearGradient
          colors={["#0F766E", "#134E4A", "#1E1B4B", "#0A0B12"]}
          locations={[0, 0.34, 0.68, 1]}
          start={{ x: 0.85, y: 0.05 }}
          end={{ x: 0.15, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      )}

      {theme === "rhythm" && (
        <LinearGradient
          colors={["#090A10", "#1E1B4B", "#5B21B6", "#A21CAF"]}
          locations={[0, 0.35, 0.72, 1]}
          start={{ x: 0.8, y: 0.05 }}
          end={{ x: 0.15, y: 0.95 }}
          style={StyleSheet.absoluteFill}
        />
      )}

      {theme === "summary" && (
        /* IMG_1716 theme: deep matte black with iridescent thermal ripple waves top-left */
        <View style={[StyleSheet.absoluteFill, { backgroundColor: "#0B0B0D" }]}>
          <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
            <Defs>
              <RadialGradient id={`sum-glow-${idSuffix}`} cx="24%" cy="18%" r="64%">
                <Stop offset="0%" stopColor="#1D4ED8" stopOpacity="0.95" />
                <Stop offset="26%" stopColor="#65A30D" stopOpacity="0.88" />
                <Stop offset="42%" stopColor="#FBBF24" stopOpacity="0.92" />
                <Stop offset="58%" stopColor="#2563EB" stopOpacity="0.85" />
                <Stop offset="78%" stopColor="#3B82F6" stopOpacity="0.48" />
                <Stop offset="100%" stopColor="#0B0B0D" stopOpacity="0" />
              </RadialGradient>
            </Defs>
            <Rect x="0" y="0" width={size} height={size} fill={`url(#sum-glow-${idSuffix})`} />
            <Circle
              cx={size * 0.24}
              cy={size * 0.18}
              r={size * 0.48}
              stroke="#0B0B0D"
              strokeWidth={size * 0.04}
              strokeOpacity={0.38}
              fill="none"
            />
            <Circle
              cx={size * 0.24}
              cy={size * 0.18}
              r={size * 0.34}
              stroke="#0B0B0D"
              strokeWidth={size * 0.032}
              strokeOpacity={0.32}
              fill="none"
            />
          </Svg>
        </View>
      )}

      <GrainOverlay size={size} idSuffix={idSuffix} />
    </View>
  );
}

function AvatarCircle({ avatarUrl, initials, isCommunity, diameter }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [avatarUrl]);

  if (isCommunity) {
    return (
      <LinearGradient
        colors={["rgba(16,185,129,0.5)", "rgba(14,165,233,0.4)", "rgba(79,70,229,0.5)"]}
        style={[
          styles.avatarRing,
          { width: diameter, height: diameter, borderRadius: diameter / 2 },
        ]}
      >
        <RNImage
          source={CYO_LOGO}
          style={{
            width: diameter * 0.62,
            height: diameter * 0.62,
            tintColor: "#FFFFFF",
          }}
          resizeMode="contain"
        />
      </LinearGradient>
    );
  }

  if (avatarUrl && !failed) {
    return (
      <View
        style={[
          styles.avatarRing,
          { width: diameter, height: diameter, borderRadius: diameter / 2 },
        ]}
      >
        <ExpoImage
          source={{ uri: avatarUrl }}
          style={{ width: diameter, height: diameter, borderRadius: diameter / 2 }}
          contentFit="cover"
          onError={() => setFailed(true)}
        />
      </View>
    );
  }

  return (
    <LinearGradient
      colors={["#10B981", "#0D9488", "#4338CA"]}
      style={[
        styles.avatarRing,
        { width: diameter, height: diameter, borderRadius: diameter / 2 },
      ]}
    >
      <Text style={[styles.initialsText, { fontSize: Math.round(diameter * 0.34) }]}>
        {initials || "CBH"}
      </Text>
    </LinearGradient>
  );
}

const WrappedCard = forwardRef(({ slide, size = 340, compact = false, onOpenPost }, ref) => {
  const { t } = useTranslation();
  if (!slide) return null;

  const scale = size / 360;
  const s = (n) => Math.round(n * scale);
  const idSuffix = `${slide.id}-${compact ? "c" : "m"}`;

  return (
    <View
      ref={ref}
      collapsable={false}
      style={[
        styles.card,
        {
          width: size,
          height: size,
          borderRadius: compact ? 16 : 24,
        },
      ]}
    >
      <CardBackdrop theme={slide.theme} size={size} idSuffix={idSuffix} />

      <View
        style={[
          styles.content,
          {
            paddingHorizontal: s(compact ? 14 : 26),
            paddingTop: s(compact ? 14 : 28),
            paddingBottom: s(compact ? 32 : 52),
          },
        ]}
      >
        {/* Intro slide */}
        {slide.theme === "intro" && (
          <View style={styles.centerBlock}>
            <View style={[styles.eyebrowPill, compact && styles.eyebrowPillCompact]}>
              <Text style={[styles.eyebrowText, { fontSize: s(compact ? 9 : 11) }]}>
                {slide.eyebrow}
              </Text>
            </View>

            <View style={{ marginVertical: s(compact ? 8 : 16) }}>
              <AvatarCircle
                avatarUrl={slide.avatarUrl}
                initials={slide.initials}
                isCommunity={slide.isCommunity}
                diameter={s(compact ? 56 : 92)}
              />
            </View>

            <Text style={[styles.yearDisplay, { fontSize: s(compact ? 30 : 52) }]}>
              {slide.yearText}
            </Text>

            <Text
              numberOfLines={1}
              style={[
                styles.headlineText,
                { fontSize: s(compact ? 13 : 20), marginTop: s(compact ? 4 : 8) },
              ]}
            >
              {slide.headline}
            </Text>
            <Text
              numberOfLines={2}
              style={[styles.subheadlineText, { fontSize: s(compact ? 10 : 13) }]}
            >
              {slide.subheadline}
            </Text>

            {slide.badgeText && !compact && (
              <View style={styles.badgePill}>
                <Ionicons name="sparkles" size={13} color="#A7F3D0" />
                <Text style={styles.badgeText}>{slide.badgeText}</Text>
              </View>
            )}
          </View>
        )}

        {/* Messages & Interactions slides (IMG_1714 & IMG_1715 style) */}
        {(slide.theme === "messages" || slide.theme === "interactions") && (
          <View style={styles.centerBlock}>
            {!compact && (
              <Text style={[styles.eyebrowSimple, { fontSize: s(11), marginBottom: s(12) }]}>
                {slide.eyebrow}
              </Text>
            )}

            <View style={{ gap: s(compact ? 8 : 18), alignItems: "center", width: "100%" }}>
              {(slide.stats || []).map((item, idx) => (
                <View key={idx} style={styles.statRow}>
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    style={[styles.hugeNumber, { fontSize: s(compact ? 24 : 46) }]}
                  >
                    {formatWrappedNumber(item.value)}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[styles.statLabel, { fontSize: s(compact ? 10 : 15) }]}
                  >
                    {item.label}
                  </Text>
                </View>
              ))}
            </View>

            {slide.footnote && !compact && (
              <View style={styles.footnotePill}>
                <Text numberOfLines={2} style={styles.footnoteText}>
                  {slide.footnote}
                </Text>
              </View>
            )}
          </View>
        )}

        {/* Top Post slide */}
        {slide.theme === "top-post" && (
          <View style={styles.centerBlock}>
            <Text
              style={[
                styles.eyebrowSimple,
                { color: "#A7F3D0", fontSize: s(compact ? 8 : 11), marginBottom: s(compact ? 6 : 10) },
              ]}
            >
              {slide.eyebrow}
            </Text>

            {slide.post ? (
              <>
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={[styles.hugeNumber, { fontSize: s(compact ? 28 : 50) }]}
                >
                  {formatWrappedNumber(slide.post.views_count)}
                </Text>
                <Text style={[styles.statLabel, { fontSize: s(compact ? 10 : 15) }]}>
                  {t("wrapped.topPostViewsLabel", { defaultValue: "Lượt xem bài viết nổi bật nhất" })}
                </Text>

                <View
                  style={[
                    styles.glassBox,
                    {
                      marginTop: s(compact ? 8 : 16),
                      padding: s(compact ? 8 : 14),
                      borderRadius: compact ? 12 : 16,
                    },
                  ]}
                >
                  <Text
                    numberOfLines={2}
                    style={[styles.postTitle, { fontSize: s(compact ? 10 : 14) }]}
                  >
                    “{slide.post.title}”
                  </Text>

                  {!compact && (
                    <View style={styles.postMetaRow}>
                      <View style={styles.postMetaLeft}>
                        {slide.post.author?.profile_name ? (
                          <Text numberOfLines={1} style={styles.postAuthor}>
                            {slide.post.author.profile_name}
                          </Text>
                        ) : null}
                        <View style={styles.metricChip}>
                          <Ionicons name="thumbs-up" size={12} color="#6EE7B7" />
                          <Text style={styles.metricText}>
                            {formatExactNumber(slide.post.upvotes_count)}
                          </Text>
                        </View>
                        <View style={styles.metricChip}>
                          <Ionicons name="chatbubble" size={12} color="#7DD3FC" />
                          <Text style={styles.metricText}>
                            {formatExactNumber(slide.post.comments_count)}
                          </Text>
                        </View>
                      </View>

                      {onOpenPost && (
                        <TouchableOpacity
                          activeOpacity={0.85}
                          onPress={() => onOpenPost(slide.post.id)}
                          style={styles.openPostBtn}
                        >
                          <Text style={styles.openPostBtnText}>
                            {t("wrapped.openPost", { defaultValue: "Đọc bài" })}
                          </Text>
                          <Ionicons name="arrow-up-outline" size={12} color="#FFFFFF" style={{ transform: [{ rotate: "45deg" }] }} />
                        </TouchableOpacity>
                      )}
                    </View>
                  )}
                </View>

                {slide.engagedPost && slide.engagedPost.id !== slide.post.id && !compact && (
                  <TouchableOpacity
                    activeOpacity={0.85}
                    disabled={!onOpenPost}
                    onPress={() => onOpenPost?.(slide.engagedPost.id)}
                    style={styles.engagedChip}
                  >
                    <Ionicons name="flame" size={13} color="#FCD34D" />
                    <Text numberOfLines={1} style={styles.engagedChipText}>
                      {t("wrapped.mostDiscussed", {
                        count: formatExactNumber(slide.engagedPost.comments_count),
                        title: slide.engagedPost.title,
                        defaultValue: `Sôi nổi nhất (${formatExactNumber(
                          slide.engagedPost.comments_count
                        )} bình luận): ${slide.engagedPost.title}`,
                      })}
                    </Text>
                  </TouchableOpacity>
                )}
              </>
            ) : (
              <View style={{ gap: s(compact ? 6 : 16), alignItems: "center", width: "100%" }}>
                {(slide.fallbackStats || []).map((item, idx) => (
                  <View key={idx} style={styles.statRow}>
                    <Text style={[styles.hugeNumber, { fontSize: s(compact ? 22 : 42) }]}>
                      {formatWrappedNumber(item.value)}
                    </Text>
                    <Text style={[styles.statLabel, { fontSize: s(compact ? 10 : 14) }]}>
                      {item.label}
                    </Text>
                  </View>
                ))}
              </View>
            )}
          </View>
        )}

        {/* Rhythm & Persona slide */}
        {slide.theme === "rhythm" && (
          <View style={styles.centerBlock}>
            <View style={[styles.eyebrowPill, compact && styles.eyebrowPillCompact]}>
              <Text style={[styles.eyebrowText, { color: "#F5D0FE", fontSize: s(compact ? 8 : 10) }]}>
                {slide.persona?.tag || slide.eyebrow}
              </Text>
            </View>

            <Text
              numberOfLines={2}
              style={[
                styles.personaTitle,
                { fontSize: s(compact ? 14 : 23), marginTop: s(compact ? 6 : 10) },
              ]}
            >
              {slide.persona?.title}
            </Text>

            {!compact && slide.persona?.subtitle && (
              <Text numberOfLines={2} style={styles.personaSub}>
                {slide.persona.subtitle}
              </Text>
            )}

            <View
              style={[
                styles.highlightGrid,
                { marginTop: s(compact ? 8 : 16), gap: s(compact ? 6 : 10) },
              ]}
            >
              {(slide.highlights || []).map((h, idx) => (
                <View
                  key={idx}
                  style={[
                    styles.highlightBox,
                    {
                      padding: s(compact ? 6 : 11),
                      borderRadius: compact ? 10 : 14,
                    },
                  ]}
                >
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    style={[styles.highlightValue, { fontSize: s(compact ? 11 : 17) }]}
                  >
                    {h.valueText}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[styles.highlightLabel, { fontSize: s(compact ? 8 : 11) }]}
                  >
                    {h.label}
                  </Text>
                </View>
              ))}
            </View>

            {slide.partner && !compact && (
              <View style={styles.footnotePill}>
                <Text numberOfLines={1} style={styles.footnoteText}>
                  {t("wrapped.chatBuddy", {
                    name: slide.partner.profile_name,
                    count: formatExactNumber(slide.partner.messages_count),
                    defaultValue: `Cạ cứng chat 2026: ${slide.partner.profile_name} (${formatExactNumber(
                      slide.partner.messages_count
                    )} tin)`,
                  })}
                </Text>
              </View>
            )}
          </View>
        )}

        {/* Summary slide (EXACT IMG_1716 layout) */}
        {slide.theme === "summary" && (
          <View style={styles.centerBlock}>
            <View style={{ marginBottom: s(compact ? 10 : 18) }}>
              <AvatarCircle
                avatarUrl={slide.avatarUrl}
                initials={slide.initials}
                isCommunity={slide.isCommunity}
                diameter={s(compact ? 64 : 132)}
              />
            </View>

            <View style={styles.pairRow}>
              {(slide.topPair || []).map((item, idx) => (
                <View key={idx} style={styles.pairCell}>
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    style={[styles.hugeNumber, { fontSize: s(compact ? 20 : 38) }]}
                  >
                    {formatWrappedNumber(item.value)}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[styles.statLabel, { fontSize: s(compact ? 10 : 14) }]}
                  >
                    {item.label}
                  </Text>
                </View>
              ))}
            </View>

            {slide.bottomStat && (
              <View style={{ marginTop: s(compact ? 10 : 20), alignItems: "center" }}>
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={[styles.hugeNumber, { fontSize: s(compact ? 22 : 42) }]}
                >
                  {`${formatExactNumber(slide.bottomStat.value)} ${slide.bottomStat.unit}`}
                </Text>
                <Text
                  numberOfLines={1}
                  style={[styles.statLabel, { fontSize: s(compact ? 10 : 14), marginTop: 2 }]}
                >
                  {slide.bottomStat.label}
                </Text>
              </View>
            )}
          </View>
        )}
      </View>

      {/* Persistent Corner Branding */}
      <View
        pointerEvents="none"
        style={[
          styles.brandingRow,
          {
            paddingHorizontal: s(compact ? 12 : 20),
            paddingBottom: s(compact ? 10 : 18),
          },
        ]}
      >
        <RNImage
          source={CYO_LOGO}
          style={{
            width: s(compact ? 20 : 34),
            height: s(compact ? 20 : 34),
            tintColor: "#FFFFFF",
            opacity: 0.9,
          }}
          resizeMode="contain"
        />
        <Text style={[styles.brandingUrl, { fontSize: s(compact ? 9 : 13) }]}>
          chuyenbienhoa.com/wrapped
        </Text>
      </View>
    </View>
  );
});

WrappedCard.displayName = "WrappedCard";

const styles = StyleSheet.create({
  card: {
    overflow: "hidden",
    backgroundColor: "#0B0B0D",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
  },
  content: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  centerBlock: {
    flex: 1,
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarRing: {
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.28)",
    backgroundColor: "#18181B",
  },
  initialsText: {
    color: "#FFFFFF",
    fontWeight: "900",
  },
  eyebrowPill: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.1)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.2)",
  },
  eyebrowPillCompact: {
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  eyebrowText: {
    color: "rgba(255,255,255,0.92)",
    fontWeight: "700",
    letterSpacing: 1.6,
    textTransform: "uppercase",
  },
  eyebrowSimple: {
    color: "rgba(255,255,255,0.74)",
    fontWeight: "700",
    letterSpacing: 1.8,
    textTransform: "uppercase",
    textAlign: "center",
  },
  yearDisplay: {
    color: "#FFFFFF",
    fontWeight: "900",
    letterSpacing: -1,
    lineHeight: 56,
  },
  headlineText: {
    color: "#FFFFFF",
    fontWeight: "700",
    textAlign: "center",
  },
  subheadlineText: {
    color: "rgba(255,255,255,0.8)",
    textAlign: "center",
    marginTop: 4,
  },
  badgePill: {
    marginTop: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.1)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.16)",
  },
  badgeText: {
    color: "#A7F3D0",
    fontSize: 12,
    fontWeight: "600",
  },
  statRow: {
    alignItems: "center",
    width: "100%",
  },
  hugeNumber: {
    color: "#FFFFFF",
    fontWeight: "900",
    letterSpacing: -1,
    textAlign: "center",
  },
  statLabel: {
    color: "rgba(255,255,255,0.9)",
    fontWeight: "500",
    textAlign: "center",
    marginTop: 2,
  },
  footnotePill: {
    marginTop: 14,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "rgba(0,0,0,0.3)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    maxWidth: "94%",
  },
  footnoteText: {
    color: "rgba(255,255,255,0.84)",
    fontSize: 11,
    fontWeight: "500",
    textAlign: "center",
  },
  glassBox: {
    width: "96%",
    backgroundColor: "rgba(0,0,0,0.38)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.16)",
  },
  postTitle: {
    color: "#FFFFFF",
    fontWeight: "700",
    lineHeight: 19,
  },
  postMetaRow: {
    marginTop: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  postMetaLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexShrink: 1,
  },
  postAuthor: {
    color: "rgba(255,255,255,0.92)",
    fontSize: 11,
    fontWeight: "600",
    maxWidth: 96,
  },
  metricChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  metricText: {
    color: "rgba(255,255,255,0.85)",
    fontSize: 11,
    fontWeight: "600",
  },
  openPostBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.18)",
  },
  openPostBtnText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "700",
  },
  engagedChip: {
    marginTop: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.1)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.15)",
    maxWidth: "96%",
  },
  engagedChipText: {
    color: "rgba(255,255,255,0.92)",
    fontSize: 11,
    fontWeight: "500",
    flexShrink: 1,
  },
  personaTitle: {
    color: "#FFFFFF",
    fontWeight: "900",
    textAlign: "center",
  },
  personaSub: {
    color: "rgba(255,255,255,0.82)",
    fontSize: 12,
    lineHeight: 17,
    textAlign: "center",
    marginTop: 6,
    paddingHorizontal: 8,
  },
  highlightGrid: {
    width: "96%",
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
  },
  highlightBox: {
    width: "48%",
    backgroundColor: "rgba(255,255,255,0.09)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.14)",
    alignItems: "center",
  },
  highlightValue: {
    color: "#FFFFFF",
    fontWeight: "800",
    textAlign: "center",
  },
  highlightLabel: {
    color: "rgba(255,255,255,0.75)",
    marginTop: 2,
    textAlign: "center",
  },
  pairRow: {
    width: "94%",
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-around",
    gap: 8,
  },
  pairCell: {
    flex: 1,
    alignItems: "center",
  },
  brandingRow: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  brandingUrl: {
    color: "rgba(255,255,255,0.82)",
    fontWeight: "400",
  },
});

export default WrappedCard;

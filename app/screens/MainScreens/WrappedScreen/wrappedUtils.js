import { getWrappedYear } from "../../../utils/wrappedSeason";

export function formatWrappedNumber(rawValue, { compact = true, suffix = "" } = {}) {
  const num = Number(rawValue || 0);
  if (!Number.isFinite(num)) return "0";

  const abs = Math.abs(num);

  if (compact) {
    if (abs >= 1_000_000) {
      const m = num / 1_000_000;
      const formatted = abs >= 10_000_000 ? Math.round(m).toString() : m.toFixed(1).replace(".", ",");
      return `${formatted.endsWith(",0") ? formatted.slice(0, -2) : formatted}M${suffix}`;
    }

    if (abs >= 10_000) {
      const n = num / 1_000;
      const formatted = abs >= 100_000 ? Math.round(n).toString() : n.toFixed(1).replace(".", ",");
      return `${formatted.endsWith(",0") ? formatted.slice(0, -2) : formatted}N${suffix}`;
    }
  }

  return `${Math.round(num).toLocaleString("vi-VN")}${suffix}`;
}

export function formatExactNumber(rawValue) {
  const num = Number(rawValue || 0);
  if (!Number.isFinite(num)) return "0";
  return Math.round(num).toLocaleString("vi-VN");
}

export function formatHourLabel(hour, t) {
  if (hour === null || hour === undefined || Number.isNaN(Number(hour))) {
    return t("wrapped.unknown", { defaultValue: "Chưa rõ" });
  }
  const h = Math.max(0, Math.min(23, Number(hour)));
  return `${String(h).padStart(2, "0")}:00`;
}

export function getInitials(name) {
  if (!name) return "CBH";
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "CBH";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const SLIDE_GLOW_COLORS = {
  intro: "#2563EB",
  messages: "#6366F1",
  interactions: "#E11D48",
  "top-post": "#10B981",
  rhythm: "#A855F7",
  summary: "#3B82F6",
};

export function buildWrappedSlides(data, mode, t) {
  if (!data) return [];

  const year = data.year || getWrappedYear();
  const countdown = data.exam_countdown || {
    days_remaining: 189,
    label: t("wrapped.examCountdownLabel", {
      year: year + 1,
      defaultValue: `Đến kì thi THPTQG ${year + 1}`,
    }),
  };

  if (mode === "personal" && data.personal) {
    const p = data.personal;
    const u = p.user || {};
    const displayName = u.profile_name || u.username || t("wrapped.memberFallback", { defaultValue: "Thành viên CBH" });

    return [
      {
        id: "intro",
        theme: "intro",
        eyebrow: `CBH WRAPPED ${year}`,
        headline: displayName,
        subheadline: u.class_name
          ? `${u.class_name} • ${u.tier?.name || t("wrapped.memberSubtitle", { defaultValue: "Thành viên CBH" })}`
          : u.tier?.name || t("wrapped.memberSubtitleFull", { defaultValue: "Thành viên Chuyên Biên Hòa" }),
        yearText: String(year),
        badgeText: p.has_activity
          ? t("wrapped.daysTogether", {
              count: formatExactNumber(u.days_as_member),
              defaultValue: `${formatExactNumber(u.days_as_member)} ngày đồng hành`,
            })
          : t("wrapped.welcomeBack", { defaultValue: "Chào mừng trở lại CBH" }),
        avatarUrl: u.avatar_url || null,
        initials: getInitials(displayName),
      },
      {
        id: "messages",
        theme: "messages",
        eyebrow: t("wrapped.eyebrowMessages", { defaultValue: "NHẮN TIN & ĐIỂM DANH" }),
        stats: [
          {
            value: p.messages_sent || 0,
            label: t("wrapped.messagesSent", { defaultValue: "Tin nhắn đã gửi" }),
          },
          {
            value: p.message_reactions_given || 0,
            label: t("wrapped.reactionsGiven", { defaultValue: "Lượt thả cảm xúc" }),
          },
          {
            value: p.checkin_days || 0,
            label: t("wrapped.checkinDays", { defaultValue: "Ngày điểm danh" }),
          },
        ],
        footnote: p.top_chat_partner
          ? t("wrapped.topPartnerFootnote", {
              name: p.top_chat_partner.profile_name,
              count: formatExactNumber(p.top_chat_partner.messages_count),
              defaultValue: `Nhắn nhiều nhất với ${p.top_chat_partner.profile_name} (${formatExactNumber(
                p.top_chat_partner.messages_count
              )} tin)`,
            })
          : p.game_minutes > 0
            ? t("wrapped.gameFootnote", {
                minutes: formatExactNumber(p.game_minutes),
                defaultValue: `${formatExactNumber(p.game_minutes)} phút giải trí ở Góc Game`,
              })
            : null,
      },
      {
        id: "interactions",
        theme: "interactions",
        eyebrow: t("wrapped.eyebrowInteractions", { defaultValue: "TƯƠNG TÁC & BÌNH LUẬN" }),
        stats: [
          {
            value: p.total_interactions || 0,
            label: t("wrapped.totalInteractions", { defaultValue: "Tổng lượt tương tác" }),
          },
          {
            value: p.comments_count || 0,
            label: t("wrapped.commentsWritten", { defaultValue: "Bình luận đã viết" }),
          },
          {
            value: p.upvotes_received || 0,
            label: t("wrapped.upvotesReceived", { defaultValue: "Upvote nhận được" }),
          },
        ],
        footnote: t("wrapped.votesAndFollowers", {
          votes: formatExactNumber(p.votes_given || 0),
          followers: formatExactNumber(p.new_followers || 0),
          defaultValue: `Đã thả ${formatExactNumber(p.votes_given || 0)} lượt vote • +${formatExactNumber(
            p.new_followers || 0
          )} người theo dõi mới`,
        }),
      },
      {
        id: "top-post",
        theme: "top-post",
        eyebrow: t("wrapped.eyebrowTopPost", { defaultValue: "BÀI VIẾT NHIỀU VIEW NHẤT" }),
        post: p.top_post || null,
        totalPostViews: p.total_post_views || 0,
        postsCount: p.posts_count || 0,
        fallbackStats: [
          {
            value: p.posts_count || 0,
            label: t("wrapped.postsCreated", { defaultValue: "Bài viết đã đăng" }),
          },
          {
            value: p.points_earned || 0,
            label: t("wrapped.pointsEarned", { year, defaultValue: `Điểm tích lũy ${year}` }),
          },
          {
            value: p.stories_count || 0,
            label: t("wrapped.storiesShared", { defaultValue: "Story đã chia sẻ" }),
          },
        ],
      },
      {
        id: "rhythm",
        theme: "rhythm",
        eyebrow: t("wrapped.eyebrowRhythm", { year, defaultValue: `DANH HIỆU & NHỊP SỐNG ${year}` }),
        persona: p.persona || {
          title: t("wrapped.memberSubtitleFull", { defaultValue: "Thành viên Chuyên Biên Hòa" }),
          subtitle: t("wrapped.defaultPersonaSub", {
            year,
            defaultValue: `Một năm ${year} đáng nhớ trên diễn đàn học sinh CBH.`,
          }),
          tag: `CBH ${year}`,
        },
        highlights: [
          {
            label: t("wrapped.peakMonth", { defaultValue: "Tháng năng suất nhất" }),
            valueText: p.most_active_month
              ? t("wrapped.monthLabel", {
                  month: p.most_active_month.month,
                  defaultValue: `Tháng ${p.most_active_month.month}`,
                })
              : String(year),
          },
          {
            label: t("wrapped.peakHour", { defaultValue: "Khung giờ vàng" }),
            valueText: formatHourLabel(p.most_active_hour, t),
          },
          {
            label: t("wrapped.topRank", { defaultValue: "Xếp hạng tích cực" }),
            valueText: `Top ${p.top_percent || 50}%`,
          },
          {
            label: t("wrapped.longestStreak", { defaultValue: "Chuỗi điểm danh" }),
            valueText: t("wrapped.daysUnit", {
              count: formatExactNumber(p.longest_streak || 0),
              defaultValue: `${formatExactNumber(p.longest_streak || 0)} ngày`,
            }),
          },
        ],
        partner: p.top_chat_partner || null,
      },
      {
        id: "summary",
        theme: "summary",
        eyebrow: t("wrapped.eyebrowSummary", { year, defaultValue: `TỔNG KẾT ${year}` }),
        avatarUrl: u.avatar_url || null,
        initials: getInitials(displayName),
        topPair: [
          {
            value: p.total_interactions || 0,
            label: t("wrapped.shortInteractions", { defaultValue: "Tương tác" }),
          },
          {
            value: p.messages_sent || 0,
            label: t("wrapped.shortMessages", { defaultValue: "Tin nhắn" }),
          },
        ],
        bottomStat: {
          value: countdown.days_remaining,
          unit: t("wrapped.unitDay", { defaultValue: "ngày" }),
          label: countdown.label,
        },
      },
    ];
  }

  const c = data.community || {};

  return [
    {
      id: "intro",
      theme: "intro",
      eyebrow: `CBH WRAPPED ${year}`,
      headline: t("wrapped.communityHeadline", { defaultValue: "Cộng đồng Chuyên Biên Hòa" }),
      subheadline: t("wrapped.communitySubheadline", {
        total: formatExactNumber(c.total_members || 0),
        newMembers: formatExactNumber(c.new_members || 0),
        year,
        defaultValue: `${formatExactNumber(c.total_members || 0)} thành viên • +${formatExactNumber(
          c.new_members || 0
        )} mới năm ${year}`,
      }),
      yearText: String(year),
      badgeText: c.total_visits
        ? t("wrapped.totalVisitsBadge", {
            count: formatWrappedNumber(c.total_visits),
            defaultValue: `${formatWrappedNumber(c.total_visits)} lượt ghé thăm`,
          })
        : t("wrapped.forumName", { defaultValue: "Diễn đàn học sinh CBH" }),
      avatarUrl: null,
      initials: "CBH",
      isCommunity: true,
    },
    {
      id: "messages",
      theme: "messages",
      year,
      eyebrow: t("wrapped.eyebrowCommunityMessages", { year, defaultValue: `NHỊP ĐẬP TRÒ CHUYỆN ${year}` }),
      stats: [
        {
          value: c.total_messages || 0,
          label: t("wrapped.messagesSent", { defaultValue: "Tin nhắn đã gửi" }),
        },
        {
          value: c.total_stories || 0,
          label: t("wrapped.storiesYouth", { defaultValue: "Story thanh xuân" }),
        },
        {
          value: c.total_confessions || 0,
          label: t("wrapped.confessionsSent", { defaultValue: "Confession gửi về" }),
        },
      ],
      footnote: c.total_checkins
        ? t("wrapped.communityCheckins", {
            count: formatExactNumber(c.total_checkins),
            defaultValue: `${formatExactNumber(c.total_checkins)} lượt điểm danh mỗi ngày`,
          })
        : null,
    },
    {
      id: "interactions",
      theme: "interactions",
      eyebrow: t("wrapped.eyebrowInteractions", { defaultValue: "TƯƠNG TÁC & BÌNH LUẬN" }),
      stats: [
        {
          value: c.total_interactions || 0,
          label: t("wrapped.shortInteractions", { defaultValue: "Lượt tương tác" }),
        },
        {
          value: c.total_comments || 0,
          label: t("wrapped.communityComments", { defaultValue: "Bình luận sôi nổi" }),
        },
        {
          value: c.total_views || 0,
          label: t("wrapped.postViews", { defaultValue: "Lượt xem bài viết" }),
        },
      ],
      footnote: t("wrapped.communityPostsVotes", {
        posts: formatExactNumber(c.total_posts || 0),
        votes: formatExactNumber(c.total_votes || 0),
        defaultValue: `${formatExactNumber(c.total_posts || 0)} bài viết mới • ${formatExactNumber(
          c.total_votes || 0
        )} lượt vote`,
      }),
    },
    {
      id: "top-post",
      theme: "top-post",
      year,
      eyebrow: t("wrapped.eyebrowCommunityTopPost", { year, defaultValue: `BÀI VIẾT NHIỀU VIEW NHẤT ${year}` }),
      post: c.top_post || null,
      engagedPost: c.top_engaged_post || null,
      totalPostViews: c.total_views || 0,
      postsCount: c.total_posts || 0,
      isCommunity: true,
      fallbackStats: [
        {
          value: c.total_posts || 0,
          label: t("wrapped.communityPosts", { defaultValue: "Bài viết toàn diễn đàn" }),
        },
        {
          value: c.total_comments || 0,
          label: t("wrapped.communityComments", { defaultValue: "Bình luận đã tạo" }),
        },
        {
          value: c.total_votes || 0,
          label: t("wrapped.communityVotes", { defaultValue: "Lượt bình chọn" }),
        },
      ],
    },
    {
      id: "rhythm",
      theme: "rhythm",
      year,
      eyebrow: t("wrapped.eyebrowCommunityRhythm", { year, defaultValue: `DẤU ẤN CỘNG ĐỒNG ${year}` }),
      isCommunity: true,
      persona: {
        title: c.top_subforum
          ? c.top_subforum.name
          : t("wrapped.communityHome", { defaultValue: "Ngôi nhà chung CBH" }),
        subtitle: c.top_subforum
          ? t("wrapped.topSubforumSubtitle", {
              count: formatExactNumber(c.top_subforum.posts_count),
              defaultValue: `Chuyên mục sôi động nhất năm với ${formatExactNumber(
                c.top_subforum.posts_count
              )} bài viết mới.`,
            })
          : t("wrapped.communityHomeSub", {
              defaultValue: "Nơi lưu giữ mọi khoảnh khắc đáng nhớ của học sinh Chuyên Biên Hòa.",
            }),
        tag: "TOP SUBFORUM",
      },
      highlights: [
        {
          label: t("wrapped.busiestMonth", { defaultValue: "Tháng bùng nổ nhất" }),
          valueText: c.busiest_month
            ? t("wrapped.monthLabel", {
                month: c.busiest_month.month,
                defaultValue: `Tháng ${c.busiest_month.month}`,
              })
            : String(year),
        },
        {
          label: t("wrapped.maxOnline", { defaultValue: "Kỉ lục cùng online" }),
          valueText: t("wrapped.peopleUnit", {
            count: formatExactNumber(c.max_online || 0),
            defaultValue: `${formatExactNumber(c.max_online || 0)} người`,
          }),
        },
        {
          label: t("wrapped.newMembers", { defaultValue: "Thành viên mới" }),
          valueText: `+${formatExactNumber(c.new_members || 0)}`,
        },
        {
          label: t("wrapped.postsInYear", { year, defaultValue: `Bài viết ${year}` }),
          valueText: formatExactNumber(c.total_posts || 0),
        },
      ],
    },
    {
      id: "summary",
      theme: "summary",
      eyebrow: t("wrapped.eyebrowSummary", { year, defaultValue: `TỔNG KẾT ${year}` }),
      avatarUrl: null,
      initials: "CBH",
      isCommunity: true,
      topPair: [
        {
          value: c.total_views || 0,
          label: t("wrapped.shortViews", { defaultValue: "Lượt xem" }),
        },
        {
          value: c.total_messages || 0,
          label: t("wrapped.shortMessages", { defaultValue: "Tin nhắn" }),
        },
      ],
      bottomStat: {
        value: countdown.days_remaining,
        unit: t("wrapped.unitDay", { defaultValue: "ngày" }),
        label: countdown.label,
      },
    },
  ];
}

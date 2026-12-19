"""
aura.qa.leetcode_service
========================
Real-time public LeetCode profile fetcher using LeetCode's official GraphQL API.
Features:
  - Accepts plain username, '@handle', or full profile URL (leetcode.com/u/<handle>/).
  - Strict username validation (prevents SSRF / GraphQL injection).
  - 10-minute in-memory TTL caching via app.core.cache (with optional force_refresh).
  - Graceful error handling when user does not exist or network is offline.
"""

from __future__ import annotations

import json
import re
import urllib.error
import urllib.request
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from app.core.cache import app_cache

_USERNAME_RE = re.compile(r"^[a-zA-Z0-9_-]{1,39}$")
_URL_RE = re.compile(r"leetcode\.com/(?:u/)?([a-zA-Z0-9_-]{1,39})", re.I)

_LEETCODE_GRAPHQL_URL = "https://leetcode.com/graphql"
_CACHE_TTL_SECONDS = 600.0  # 10 minutes

_PROFILE_QUERY = """
query getUserProfile($username: String!) {
  matchedUser(username: $username) {
    username
    profile {
      realName
      ranking
      reputation
      aboutMe
    }
    submitStatsGlobal {
      acSubmissionNum {
        difficulty
        count
        submissions
      }
      totalSubmissionNum {
        difficulty
        count
        submissions
      }
    }
    badges {
      displayName
    }
  }
  userContestRanking(username: $username) {
    rating
    globalRanking
    totalParticipants
    attendedContestsCount
    topPercentage
  }
  recentAcSubmissionList(username: $username, limit: 5) {
    title
    titleSlug
    timestamp
  }
}
"""


def extract_leetcode_username(raw: Optional[str]) -> Optional[str]:
    """Normalize a raw username, @handle, or leetcode.com profile URL."""
    if not raw:
        return None
    s = raw.strip()
    if not s:
        return None
    url_m = _URL_RE.search(s)
    if url_m:
        candidate = url_m.group(1).strip()
    else:
        candidate = s.lstrip("@").strip().strip("/")
    if not _USERNAME_RE.match(candidate):
        return None
    return candidate


def fetch_leetcode_profile(
    raw_username: str,
    *,
    force_refresh: bool = False,
    timeout: float = 8.0,
) -> Dict[str, Any]:
    """Fetch real-time public LeetCode statistics for a username."""
    username = extract_leetcode_username(raw_username)
    if not username:
        return {
            "found": False,
            "username": (raw_username or "").strip(),
            "error": "Invalid LeetCode username format. Use letters, numbers, underscores, or hyphens.",
        }

    cache_key = f"leetcode:user:{username.lower()}"
    if not force_refresh:
        hit, cached = app_cache.get(cache_key)
        if hit:
            return cached

    payload = json.dumps({
        "query": _PROFILE_QUERY,
        "variables": {"username": username},
    }).encode("utf-8")

    req = urllib.request.Request(
        _LEETCODE_GRAPHQL_URL,
        data=payload,
        headers={
            "Content-Type": "application/json",
            "User-Agent": "Mozilla/5.0 (compatible; AMYPOCampus/1.0)",
            "Referer": f"https://leetcode.com/u/{username}/",
        },
        method="POST",
    )

    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            body = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        return {
            "found": False,
            "username": username,
            "error": f"LeetCode API returned HTTP {e.code}. Please try again shortly.",
        }
    except Exception:
        return {
            "found": False,
            "username": username,
            "error": "Unable to reach LeetCode right now (network unavailable or timed out).",
        }

    data = body.get("data") or {}
    matched = data.get("matchedUser")
    if not matched:
        result = {
            "found": False,
            "username": username,
            "error": f"LeetCode user '{username}' was not found.",
        }
        # Short negative cache so typos don't hammer the API
        app_cache.set(cache_key, result, ttl_seconds=60.0)
        return result

    profile = matched.get("profile") or {}
    submit = matched.get("submitStatsGlobal") or {}
    ac_list = submit.get("acSubmissionNum") or []
    tot_list = submit.get("totalSubmissionNum") or []

    ac_map = {item.get("difficulty"): int(item.get("count") or 0) for item in ac_list}
    ac_subs_map = {item.get("difficulty"): int(item.get("submissions") or 0) for item in ac_list}
    tot_subs_map = {item.get("difficulty"): int(item.get("submissions") or 0) for item in tot_list}

    ac_all_subs = ac_subs_map.get("All", 0)
    tot_all_subs = tot_subs_map.get("All", 0)
    acceptance_rate = round((ac_all_subs / tot_all_subs) * 100.0, 1) if tot_all_subs > 0 else 0.0

    contest = data.get("userContestRanking") or {}
    recent_raw = data.get("recentAcSubmissionList") or []
    recent_submissions: List[Dict[str, Any]] = []
    for item in recent_raw[:5]:
        ts_val = item.get("timestamp")
        iso_ts = None
        if ts_val:
            try:
                iso_ts = datetime.fromtimestamp(int(ts_val), tz=timezone.utc).isoformat()
            except Exception:
                iso_ts = None
        slug = item.get("titleSlug") or ""
        recent_submissions.append({
            "title": item.get("title") or "Problem",
            "url": f"https://leetcode.com/problems/{slug}/" if slug else None,
            "submitted_at": iso_ts,
        })

    badges = [b.get("displayName") for b in (matched.get("badges") or []) if b.get("displayName")]

    result = {
        "found": True,
        "username": matched.get("username") or username,
        "real_name": profile.get("realName") or None,
        "profile_url": f"https://leetcode.com/u/{matched.get('username') or username}/",
        "ranking": profile.get("ranking"),
        "reputation": profile.get("reputation") or 0,
        "total_solved": ac_map.get("All", 0),
        "easy_solved": ac_map.get("Easy", 0),
        "medium_solved": ac_map.get("Medium", 0),
        "hard_solved": ac_map.get("Hard", 0),
        "acceptance_rate": acceptance_rate,
        "contest_rating": round(float(contest["rating"]), 1) if contest.get("rating") else None,
        "contest_global_ranking": contest.get("globalRanking"),
        "attended_contests": contest.get("attendedContestsCount") or 0,
        "top_percentage": round(float(contest["topPercentage"]), 2) if contest.get("topPercentage") else None,
        "badges": badges[:6],
        "recent_submissions": recent_submissions,
        "fetched_at": datetime.now(timezone.utc).isoformat(),
    }
    app_cache.set(cache_key, result, ttl_seconds=_CACHE_TTL_SECONDS)
    return result


def format_leetcode_markdown(stats: Dict[str, Any], *, owner_label: Optional[str] = None) -> str:
    """Format live LeetCode stats as crisp readable Markdown for chatbot replies."""
    if not stats.get("found"):
        return f"Unable to fetch live LeetCode data: {stats.get('error', 'Profile not found.')}"

    uname = stats["username"]
    real_name = stats.get("real_name")
    heading = (
        f"**Live LeetCode Stats — {owner_label} (`@{uname}`)**"
        if owner_label
        else f"**Live LeetCode Stats — `{uname}`**" + (f" ({real_name})" if real_name else "")
    )
    lines = [heading + "\n"]
    lines.append(
        f"• **Total Solved:** **{stats['total_solved']}** problems "
        f"(Easy **{stats['easy_solved']}** · Medium **{stats['medium_solved']}** · Hard **{stats['hard_solved']}**)"
    )
    if stats.get("ranking"):
        lines.append(f"• **Global Ranking:** `#{stats['ranking']:,}`")
    if stats.get("acceptance_rate"):
        lines.append(f"• **Acceptance Rate:** **{stats['acceptance_rate']}%**")
    if stats.get("contest_rating"):
        top_part = f" (Top {stats['top_percentage']}%)" if stats.get("top_percentage") else ""
        lines.append(
            f"• **Contest Rating:** **{stats['contest_rating']}** · "
            f"{stats.get('attended_contests', 0)} contests{top_part}"
        )
    if stats.get("badges"):
        lines.append(f"• **Badges:** {', '.join(stats['badges'][:4])}")

    recent = stats.get("recent_submissions") or []
    if recent:
        lines.append("\n**Recent Accepted Submissions:**")
        for sub in recent[:5]:
            lines.append(f"• {sub['title']}")

    lines.append(f"\nProfile: {stats['profile_url']}")
    return "\n".join(lines)

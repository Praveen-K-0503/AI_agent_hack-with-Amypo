"""
aura.core.notifications
=======================
Centralized Resend HTTPS (port 443) email & notification dispatcher.

Automatic trigger rules:
  1. Security Incidents (high/critical) & Global Lockdown -> Admin (ALERT_EMAIL_TO)
  2. Faculty Announcements -> Assigned Students (in-app StudentNotification + email)
  3. Admin Global Broadcasts -> Target audience: students / faculty / all (in-app + email)
"""

from __future__ import annotations

import logging
import threading
import time
from typing import Any, Dict, Iterable, List, Optional

import httpx

from app.core.config import settings

logger = logging.getLogger("aura.notifications")

_RESEND_URL = "https://api.resend.com/emails"
_COOLDOWN_LOCK = threading.Lock()
_LAST_ALERT_AT: Dict[str, float] = {}


def get_email_status() -> Dict[str, Any]:
    """Return non-secret email notification status and trigger policy."""
    return {
        "notifications_enabled": bool(settings.NOTIFICATIONS_ENABLED),
        "email_enabled": bool(settings.EMAIL_ENABLED),
        "provider": "Resend HTTPS API",
        "configured": bool(
            settings.NOTIFICATIONS_ENABLED
            and settings.EMAIL_ENABLED
            and settings.RESEND_API_KEY.strip()
        ),
        "sender": settings.ALERT_EMAIL_FROM,
        "admin_alert_recipient_configured": bool(settings.ALERT_EMAIL_TO.strip()),
        "cooldown_seconds": settings.ALERT_COOLDOWN_SECONDS,
        "triggers": [
            {"event": "High/Critical Security Incident or Lockdown", "recipients": "Admin (ALERT_EMAIL_TO)"},
            {"event": "Faculty Announcement", "recipients": "Assigned Students (In-App + Email)"},
            {"event": "Admin Campus Broadcast", "recipients": "Students / Faculty / All Campus (In-App + Email)"},
        ],
    }


def _valid_emails(emails: Iterable[Optional[str]]) -> List[str]:
    seen = set()
    out: List[str] = []
    for raw in emails:
        e = (raw or "").strip()
        if e and "@" in e and e.lower() not in seen:
            seen.add(e.lower())
            out.append(e)
    return out


def send_email_sync(
    to_emails: List[str],
    subject: str,
    html_body: str,
    text_body: Optional[str] = None,
) -> Dict[str, Any]:
    """Send an email via Resend HTTPS API synchronously and return delivery summary."""
    if not (settings.NOTIFICATIONS_ENABLED and settings.EMAIL_ENABLED):
        return {"sent": False, "reason": "Email notifications are disabled in configuration."}
    api_key = settings.RESEND_API_KEY.strip()
    if not api_key:
        return {"sent": False, "reason": "RESEND_API_KEY is not configured."}

    recipients = _valid_emails(to_emails)
    if not recipients and settings.ALERT_EMAIL_TO.strip():
        recipients = _valid_emails(settings.ALERT_EMAIL_TO.split(","))
    if not recipients:
        return {"sent": False, "reason": "No valid recipient email addresses."}

    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }
    sent_to: List[str] = []
    errors: List[str] = []

    for addr in recipients[:25]:
        payload: Dict[str, Any] = {
            "from": settings.ALERT_EMAIL_FROM,
            "to": [addr],
            "subject": subject,
            "html": html_body,
        }
        if text_body:
            payload["text"] = text_body
        try:
            resp = httpx.post(_RESEND_URL, json=payload, headers=headers, timeout=10.0)
            if 200 <= resp.status_code < 300:
                sent_to.append(addr)
            else:
                errors.append(f"{addr}: HTTP {resp.status_code}")
        except Exception as exc:
            errors.append(f"{addr}: {str(exc)[:80]}")

    # If sandbox sender (onboarding@resend.dev) rejected unverified student emails,
    # also ensure ALERT_EMAIL_TO receives a copy if configured.
    if not sent_to and settings.ALERT_EMAIL_TO.strip():
        fallback_list = _valid_emails(settings.ALERT_EMAIL_TO.split(","))
        for fb in fallback_list:
            if fb in recipients:
                continue
            try:
                resp = httpx.post(
                    _RESEND_URL,
                    json={
                        "from": settings.ALERT_EMAIL_FROM,
                        "to": [fb],
                        "subject": f"[Campus Copy] {subject}",
                        "html": html_body,
                    },
                    headers=headers,
                    timeout=10.0,
                )
                if 200 <= resp.status_code < 300:
                    sent_to.append(fb)
            except Exception:
                pass

    return {
        "sent": len(sent_to) > 0,
        "delivered_to": sent_to,
        "attempted": len(recipients),
        "errors": errors[:5],
    }


def send_email_async(
    to_emails: List[str],
    subject: str,
    html_body: str,
    text_body: Optional[str] = None,
) -> None:
    """Fire-and-forget background email dispatch so API responses remain fast."""
    if not (settings.NOTIFICATIONS_ENABLED and settings.EMAIL_ENABLED and settings.RESEND_API_KEY.strip()):
        return

    def _worker():
        try:
            res = send_email_sync(to_emails, subject, html_body, text_body)
            if not res.get("sent"):
                logger.warning("Background email not delivered: %s", res.get("reason") or res.get("errors"))
        except Exception as exc:
            logger.warning("Background email dispatch failed: %s", exc)

    threading.Thread(target=_worker, name="aura-email-dispatch", daemon=True).start()


def notify_security_alert(
    alert_key: str,
    title: str,
    description: str,
    severity: str = "high",
) -> None:
    """Automatically notify Admin (ALERT_EMAIL_TO) on critical security events with cooldown."""
    if not settings.ALERT_EMAIL_TO.strip():
        return
    now = time.monotonic()
    with _COOLDOWN_LOCK:
        last = _LAST_ALERT_AT.get(alert_key, 0.0)
        if now - last < max(10, settings.ALERT_COOLDOWN_SECONDS):
            return
        _LAST_ALERT_AT[alert_key] = now

    recipients = _valid_emails(settings.ALERT_EMAIL_TO.split(","))
    html = (
        f"<div style='font-family:sans-serif;max-width:560px;padding:16px;border:1px solid #ddd;border-radius:10px;'>"
        f"<h2 style='color:#962626;margin:0 0 8px;'>AMYPO Security Alert ({severity.upper()})</h2>"
        f"<p style='font-size:15px;font-weight:600;margin:0 0 8px;'>{title}</p>"
        f"<p style='font-size:13px;color:#333;line-height:1.5;'>{description}</p>"
        f"<p style='font-size:12px;color:#666;margin-top:14px;'>Review in Governance Console: {settings.APP_PUBLIC_URL}/security</p>"
        f"</div>"
    )
    send_email_async(recipients, f"[AMYPO Security · {severity.upper()}] {title}", html, description)

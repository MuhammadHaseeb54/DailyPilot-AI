"""Email Notification Adapter for DayPilot AI Reminders.

Sends task reminders and accountability check-in prompts to the user's registered
login email (`user.email`). Supports:
- `SmtpEmailNotificationAdapter` (when `EMAIL_PROVIDER_MODE=smtp` with SMTP credentials)
- `MockEmailNotificationAdapter` (local/test adapter that records sent emails without fabricating SMTP)
"""

import smtplib
import uuid
from dataclasses import dataclass
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from typing import Protocol

import httpx

from app.core.config import get_settings
from app.core.logging import get_logger, metrics

logger = get_logger("daypilot.email")


@dataclass
class EmailDispatchResult:
    success: bool
    mode: str
    recipient: str
    provider_message_id: str | None = None
    error: str | None = None


class EmailNotificationAdapter(Protocol):
    def send(
        self, *, to_email: str, subject: str, text_body: str, html_body: str | None = None
    ) -> EmailDispatchResult: ...


class MockEmailNotificationAdapter:
    """In-memory mockable email adapter for local development & automated tests."""

    def __init__(self) -> None:
        self.sent_emails: list[dict] = []
        self.simulate_failure: bool = False
        self.failure_message: str = "Simulated SMTP connection error"

    def reset(self) -> None:
        self.sent_emails.clear()
        self.simulate_failure = False

    def send(
        self, *, to_email: str, subject: str, text_body: str, html_body: str | None = None
    ) -> EmailDispatchResult:
        if self.simulate_failure:
            metrics.notifications_failed += 1
            return EmailDispatchResult(
                success=False,
                mode="mock",
                recipient=to_email,
                error=self.failure_message,
            )
        msg_id = f"mock-email-{len(self.sent_emails) + 1}-{uuid.uuid4().hex[:6]}"
        self.sent_emails.append(
            {
                "id": msg_id,
                "to": to_email,
                "subject": subject,
                "text_body": text_body,
                "html_body": html_body,
            }
        )
        metrics.notifications_sent += 1
        logger.info(
            "Mock email reminder dispatched",
            extra={"extra_fields": {"recipient": to_email, "subject": subject, "mode": "mock"}},
        )
        return EmailDispatchResult(
            success=True,
            mode="mock",
            recipient=to_email,
            provider_message_id=msg_id,
        )


class SmtpEmailNotificationAdapter:
    """Production SMTP email sender (compatible with Gmail App Password, Outlook, Resend SMTP, etc.)."""

    def send(
        self, *, to_email: str, subject: str, text_body: str, html_body: str | None = None
    ) -> EmailDispatchResult:
        settings = get_settings()
        if (
            not settings.SMTP_USERNAME
            or not settings.SMTP_PASSWORD
            or "APP_PASSWORD" in settings.SMTP_PASSWORD.upper()
            or "YOUR-16-CHAR" in settings.SMTP_PASSWORD.upper()
        ):
            metrics.notifications_failed += 1
            return EmailDispatchResult(
                success=False,
                mode="smtp",
                recipient=to_email,
                error=(
                    "Real Gmail App Password not set yet. Open .env, replace SMTP_PASSWORD with a "
                    "16-character Google App Password (https://myaccount.google.com/apppasswords), "
                    "and restart the backend."
                ),
            )

        from_addr = settings.SMTP_FROM_EMAIL or settings.SMTP_USERNAME
        msg = MIMEMultipart("alternative")
        msg["Subject"] = subject
        msg["From"] = f"{settings.SMTP_FROM_NAME} <{from_addr}>"
        msg["To"] = to_email
        msg_id = f"<daypilot-{uuid.uuid4().hex}@daypilot.ai>"
        msg["Message-ID"] = msg_id

        msg.attach(MIMEText(text_body, "plain", "utf-8"))
        if html_body:
            msg.attach(MIMEText(html_body, "html", "utf-8"))

        try:
            smtp_password = settings.SMTP_PASSWORD.replace(" ", "")
            if settings.SMTP_PORT == 465:
                with smtplib.SMTP_SSL(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as server:
                    server.login(settings.SMTP_USERNAME, smtp_password)
                    server.sendmail(from_addr, [to_email], msg.as_string())
            else:
                with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as server:
                    if settings.SMTP_USE_TLS:
                        server.starttls()
                    server.login(settings.SMTP_USERNAME, smtp_password)
                    server.sendmail(from_addr, [to_email], msg.as_string())
            metrics.notifications_sent += 1
            logger.info(
                "SMTP email reminder sent",
                extra={"extra_fields": {"recipient": to_email, "subject": subject, "mode": "smtp"}},
            )
            return EmailDispatchResult(
                success=True,
                mode="smtp",
                recipient=to_email,
                provider_message_id=msg_id,
            )
        except Exception as exc:
            metrics.notifications_failed += 1
            logger.warning(
                "SMTP email delivery failed",
                extra={"extra_fields": {"recipient": to_email, "error": str(exc)}},
            )
            return EmailDispatchResult(
                success=False,
                mode="smtp",
                recipient=to_email,
                error=str(exc),
            )


class BrevoApiEmailAdapter:
    """Brevo Transactional Email HTTPS API adapter (port 443 — bypasses SMTP firewalls)."""

    ENDPOINT = "https://api.brevo.com/v3/smtp/email"

    def send(
        self, *, to_email: str, subject: str, text_body: str, html_body: str | None = None
    ) -> EmailDispatchResult:
        settings = get_settings()
        if not settings.BREVO_API_KEY:
            return EmailDispatchResult(
                success=False,
                mode="brevo",
                recipient=to_email,
                error="BREVO_API_KEY is not set in .env.",
            )
        from_addr = settings.SMTP_FROM_EMAIL or settings.SMTP_USERNAME or to_email
        try:
            with httpx.Client(timeout=15.0) as client:
                resp = client.post(
                    self.ENDPOINT,
                    headers={
                        "api-key": settings.BREVO_API_KEY,
                        "Content-Type": "application/json",
                        "Accept": "application/json",
                    },
                    json={
                        "sender": {"name": settings.SMTP_FROM_NAME, "email": from_addr},
                        "to": [{"email": to_email}],
                        "subject": subject,
                        "textContent": text_body,
                        "htmlContent": html_body or f"<p>{text_body}</p>",
                    },
                )
            if resp.status_code >= 400:
                metrics.notifications_failed += 1
                return EmailDispatchResult(
                    success=False,
                    mode="brevo",
                    recipient=to_email,
                    error=f"Brevo API HTTP {resp.status_code}: {resp.text[:200]}",
                )
            metrics.notifications_sent += 1
            data = resp.json()
            return EmailDispatchResult(
                success=True,
                mode="brevo",
                recipient=to_email,
                provider_message_id=data.get("messageId", "brevo-ok"),
            )
        except Exception as exc:
            metrics.notifications_failed += 1
            return EmailDispatchResult(success=False, mode="brevo", recipient=to_email, error=str(exc))


class ResendApiEmailAdapter:
    """Resend HTTPS Email API adapter (port 443 — bypasses SMTP firewalls)."""

    ENDPOINT = "https://api.resend.com/emails"

    def send(
        self, *, to_email: str, subject: str, text_body: str, html_body: str | None = None
    ) -> EmailDispatchResult:
        settings = get_settings()
        if not settings.RESEND_API_KEY:
            return EmailDispatchResult(
                success=False,
                mode="resend",
                recipient=to_email,
                error="RESEND_API_KEY is not set in .env.",
            )
        from_addr = settings.SMTP_FROM_EMAIL or "onboarding@resend.dev"
        try:
            with httpx.Client(timeout=15.0) as client:
                resp = client.post(
                    self.ENDPOINT,
                    headers={
                        "Authorization": f"Bearer {settings.RESEND_API_KEY}",
                        "Content-Type": "application/json",
                    },
                    json={
                        "from": f"{settings.SMTP_FROM_NAME} <{from_addr}>",
                        "to": [to_email],
                        "subject": subject,
                        "text": text_body,
                        "html": html_body or f"<p>{text_body}</p>",
                    },
                )
            if resp.status_code >= 400:
                metrics.notifications_failed += 1
                return EmailDispatchResult(
                    success=False,
                    mode="resend",
                    recipient=to_email,
                    error=f"Resend API HTTP {resp.status_code}: {resp.text[:200]}",
                )
            metrics.notifications_sent += 1
            data = resp.json()
            return EmailDispatchResult(
                success=True,
                mode="resend",
                recipient=to_email,
                provider_message_id=data.get("id", "resend-ok"),
            )
        except Exception as exc:
            metrics.notifications_failed += 1
            return EmailDispatchResult(success=False, mode="resend", recipient=to_email, error=str(exc))


mock_email_adapter = MockEmailNotificationAdapter()
_smtp_email_adapter = SmtpEmailNotificationAdapter()
_brevo_email_adapter = BrevoApiEmailAdapter()
_resend_email_adapter = ResendApiEmailAdapter()


def get_email_adapter() -> EmailNotificationAdapter:
    settings = get_settings()
    if settings.EMAIL_PROVIDER_MODE == "smtp":
        return _smtp_email_adapter
    if settings.EMAIL_PROVIDER_MODE == "brevo":
        return _brevo_email_adapter
    if settings.EMAIL_PROVIDER_MODE == "resend":
        return _resend_email_adapter
    return mock_email_adapter


def build_reminder_email_html(
    *,
    display_name: str,
    task_title: str,
    scheduled_window: str,
    reminder_type: str,
) -> str:
    heading = (
        "Time for your Task Check-in!"
        if reminder_type == "followup_checkin"
        else "Upcoming Task Reminder"
    )
    prompt = (
        "Your scheduled task window has wrapped up. Open DayPilot AI to confirm whether you completed it or reschedule."
        if reminder_type == "followup_checkin"
        else "Your scheduled focus session is starting soon. Open DayPilot AI to stay on track!"
    )
    return f"""
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background:#F5F2FF; padding:24px;">
      <div style="max-width:520px; margin:0 auto; background:#FFFFFF; border-radius:20px; overflow:hidden; border:1px solid #E6DFFC;">
        <div style="background:linear-gradient(135deg,#8B5CF6,#3B82F6); padding:20px 24px; color:#FFFFFF;">
          <div style="font-size:12px; font-weight:800; letter-spacing:1px; opacity:0.9;">DAYPILOT AI</div>
          <h2 style="margin:6px 0 0; font-size:20px;">{heading}</h2>
        </div>
        <div style="padding:24px; color:#1B163A;">
          <p style="margin:0 0 12px; font-size:15px;">Hi <strong>{display_name}</strong>,</p>
          <p style="margin:0 0 16px; font-size:14px; color:#5A557A; line-height:1.5;">{prompt}</p>
          <div style="background:#F4F0FF; border-left:4px solid #7C5CFF; border-radius:12px; padding:14px 16px; margin-bottom:16px;">
            <div style="font-size:16px; font-weight:800; color:#1B163A;">{task_title}</div>
            <div style="font-size:13px; color:#5B3CE6; margin-top:4px; font-weight:700;">{scheduled_window}</div>
          </div>
          <p style="margin:0; font-size:12px; color:#8782A6;">
            Sent to your DayPilot AI login email. You can adjust email reminders or quiet hours anytime in Profile → Reminders &amp; Privacy.
          </p>
        </div>
      </div>
    </div>
    """

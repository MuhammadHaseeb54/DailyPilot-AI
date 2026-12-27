from dataclasses import dataclass
from typing import Protocol

import httpx

from app.core.config import get_settings
from app.core.logging import get_logger, metrics

logger = get_logger("daypilot.push")


@dataclass
class PushDispatchResult:
    success: bool
    provider_message_id: str | None = None
    error: str | None = None


class PushNotificationAdapter(Protocol):
    def send(self, *, to_token: str | None, title: str, body: str, data: dict) -> PushDispatchResult: ...


class MockPushNotificationAdapter:
    """Mockable local/test push notification adapter. Records dispatches and supports failure simulation."""

    def __init__(self) -> None:
        self.sent_messages: list[dict] = []
        self.simulate_failure: bool = False
        self.failure_message: str = "Simulated push provider timeout"

    def reset(self) -> None:
        self.sent_messages.clear()
        self.simulate_failure = False

    def send(self, *, to_token: str | None, title: str, body: str, data: dict) -> PushDispatchResult:
        if self.simulate_failure:
            metrics.notifications_failed += 1
            return PushDispatchResult(success=False, error=self.failure_message)

        msg_id = f"mock-push-{len(self.sent_messages) + 1}"
        self.sent_messages.append(
            {
                "id": msg_id,
                "to": to_token or "mock-device-token",
                "title": title,
                "body": body,
                "data": data,
            }
        )
        metrics.notifications_sent += 1
        return PushDispatchResult(success=True, provider_message_id=msg_id)


class ExpoPushNotificationAdapter:
    """Production Expo Push API adapter (https://exp.host/--/api/v2/push/send)."""

    ENDPOINT = "https://exp.host/--/api/v2/push/send"

    def send(self, *, to_token: str | None, title: str, body: str, data: dict) -> PushDispatchResult:
        if not to_token:
            metrics.notifications_failed += 1
            return PushDispatchResult(success=False, error="User has no registered Expo push token.")

        settings = get_settings()
        headers = {"Accept": "application/json", "Content-Type": "application/json"}
        if settings.EXPO_PUSH_ACCESS_TOKEN:
            headers["Authorization"] = f"Bearer {settings.EXPO_PUSH_ACCESS_TOKEN}"

        payload = {
            "to": to_token,
            "title": title,
            "body": body,
            "data": data,
            "sound": "default",
        }
        try:
            with httpx.Client(timeout=10.0) as client:
                resp = client.post(self.ENDPOINT, json=payload, headers=headers)
            if resp.status_code >= 400:
                metrics.notifications_failed += 1
                return PushDispatchResult(
                    success=False, error=f"Expo push HTTP {resp.status_code}: {resp.text[:200]}"
                )
            body_json = resp.json()
            ticket = body_json.get("data", {})
            if isinstance(ticket, dict) and ticket.get("status") == "error":
                metrics.notifications_failed += 1
                return PushDispatchResult(success=False, error=ticket.get("message", "Expo push error"))
            metrics.notifications_sent += 1
            return PushDispatchResult(
                success=True,
                provider_message_id=ticket.get("id") if isinstance(ticket, dict) else "expo-ok",
            )
        except Exception as exc:
            metrics.notifications_failed += 1
            logger.warning(
                "Expo push delivery failed",
                extra={"extra_fields": {"error": str(exc)}},
            )
            return PushDispatchResult(success=False, error=str(exc))


mock_push_adapter = MockPushNotificationAdapter()
_expo_push_adapter = ExpoPushNotificationAdapter()


def get_push_adapter() -> PushNotificationAdapter:
    settings = get_settings()
    if settings.PUSH_PROVIDER_MODE == "expo":
        return _expo_push_adapter
    return mock_push_adapter

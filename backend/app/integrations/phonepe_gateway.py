"""PhonePe Standard Checkout API client."""

import logging
import threading
import time
from typing import Any, Dict, Optional
from urllib.parse import quote, urlparse

import requests

from app.core.config import settings
from app.core.exceptions import PaymentGatewayUnavailableException

logger = logging.getLogger(__name__)


class PhonePeGatewayClient:
    def __init__(self, config=settings):
        self.config = config
        self._access_token: Optional[str] = None
        self._token_expires_at = 0
        self._token_lock = threading.Lock()

    def _base_url(self) -> str:
        if self.config.PHONEPE_ENV == "PRODUCTION":
            return "https://api.phonepe.com/apis/pg"
        return "https://api-preprod.phonepe.com/apis/pg-sandbox"

    def _authorization_url(self) -> str:
        if self.config.PHONEPE_ENV == "PRODUCTION":
            return "https://api.phonepe.com/apis/identity-manager/v1/oauth/token"
        return f"{self._base_url()}/v1/oauth/token"

    def _require_configuration(self) -> None:
        if not all(
            (
                self.config.PHONEPE_CLIENT_ID,
                self.config.PHONEPE_CLIENT_SECRET,
                self.config.PHONEPE_CLIENT_VERSION,
                self.config.PHONEPE_REDIRECT_URL,
            )
        ):
            raise PaymentGatewayUnavailableException(
                "PhonePe Standard Checkout credentials and redirect URL are not configured."
            )

    @staticmethod
    def _decode_response(response: requests.Response, category: str) -> Dict[str, Any]:
        if not 200 <= response.status_code < 300:
            logger.warning(
                "PhonePe request failed category=%s http_status=%s",
                category,
                response.status_code,
            )
            raise PaymentGatewayUnavailableException()
        try:
            payload = response.json()
        except ValueError as exc:
            logger.warning("PhonePe request failed category=%s response=invalid_json", category)
            raise PaymentGatewayUnavailableException() from exc
        if not isinstance(payload, dict):
            logger.warning("PhonePe request failed category=%s response=invalid_shape", category)
            raise PaymentGatewayUnavailableException()
        return payload

    def _get_access_token(self) -> str:
        self._require_configuration()
        now = int(time.time())
        if self._access_token and self._token_expires_at > now + 30:
            return self._access_token

        with self._token_lock:
            now = int(time.time())
            if self._access_token and self._token_expires_at > now + 30:
                return self._access_token

            try:
                response = requests.post(
                    self._authorization_url(),
                    data={
                        "client_id": self.config.PHONEPE_CLIENT_ID,
                        "client_version": self.config.PHONEPE_CLIENT_VERSION,
                        "client_secret": self.config.PHONEPE_CLIENT_SECRET,
                        "grant_type": "client_credentials",
                    },
                    headers={"Content-Type": "application/x-www-form-urlencoded"},
                    timeout=10,
                )
            except requests.RequestException as exc:
                logger.warning("PhonePe request failed category=authorization_transport")
                raise PaymentGatewayUnavailableException() from exc

            payload = self._decode_response(response, "authorization")
            token = payload.get("access_token")
            expires_at = payload.get("expires_at")
            if not isinstance(token, str) or not token or not isinstance(expires_at, int):
                logger.warning("PhonePe request failed category=authorization_response")
                raise PaymentGatewayUnavailableException()
            if expires_at <= now:
                logger.warning("PhonePe request failed category=authorization_expired")
                raise PaymentGatewayUnavailableException()

            self._access_token = token
            self._token_expires_at = expires_at
            return token

    def _request(
        self,
        method: str,
        url: str,
        category: str,
        *,
        json_body: Optional[Dict[str, Any]] = None,
        params: Optional[Dict[str, str]] = None,
    ) -> Dict[str, Any]:
        token = self._get_access_token()
        try:
            response = requests.request(
                method,
                url,
                json=json_body,
                params=params,
                headers={
                    "Authorization": f"O-Bearer {token}",
                    "Content-Type": "application/json",
                },
                timeout=10,
            )
        except requests.RequestException as exc:
            logger.warning("PhonePe request failed category=%s_transport", category)
            raise PaymentGatewayUnavailableException() from exc
        return self._decode_response(response, category)

    def create_checkout(
        self,
        merchant_order_id: str,
        amount_paise: int,
        redirect_url: str,
        customer_phone: Optional[str] = None,
    ) -> Dict[str, Any]:
        self._require_configuration()
        payment_flow: Dict[str, Any] = {
            "type": "PG_CHECKOUT",
            "merchantUrls": {"redirectUrl": redirect_url},
        }
        request_body: Dict[str, Any] = {
            "merchantOrderId": merchant_order_id,
            "amount": amount_paise,
            "expireAfter": 1200,
            "paymentFlow": payment_flow,
        }
        if customer_phone:
            request_body["prefillUserLoginDetails"] = {
                "phoneNumber": customer_phone
            }

        payload = self._request(
            "POST",
            f"{self._base_url()}/checkout/v2/pay",
            "create_payment",
            json_body=request_body,
        )
        redirect = payload.get("redirectUrl")
        parsed_redirect = urlparse(redirect) if isinstance(redirect, str) else None
        if (
            payload.get("state") != "PENDING"
            or not parsed_redirect
            or parsed_redirect.scheme != "https"
            or not parsed_redirect.hostname
            or not (
                parsed_redirect.hostname == "phonepe.com"
                or parsed_redirect.hostname.endswith(".phonepe.com")
            )
        ):
            logger.warning("PhonePe request failed category=create_payment_response")
            raise PaymentGatewayUnavailableException()
        return payload

    def get_order_status(self, merchant_order_id: str) -> Dict[str, Any]:
        safe_order_id = quote(merchant_order_id, safe="_-")
        return self._request(
            "GET",
            f"{self._base_url()}/checkout/v2/order/{safe_order_id}/status",
            "order_status",
            params={"details": "false"},
        )


phonepe_gateway = PhonePeGatewayClient()

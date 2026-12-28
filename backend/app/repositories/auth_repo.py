"""
PostgreSQL Repository for Users, Sessions, Roles, Audit Logs, and Email OTPs.
"""

import hmac
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy import desc, or_
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import digest_token
from app.database.session import db_session_scope
from app.models.auth import AuditLog, AuthOtp, Role, User, UserSession


class AuthRepository:
    """Manages canonical user records, active sessions, RBAC role catalog, audit logs, and OTPs."""

    def _user_to_dict(self, user: User) -> Dict[str, Any]:
        return {
            "id": user.id,
            "firebase_uid": user.firebase_uid,
            "email": user.email,
            "email_verified": bool(user.email_verified),
            "display_name": user.display_name,
            "phone": user.phone,
            "is_super_admin": bool(user.is_super_admin),
            "is_active": bool(user.is_active),
            "last_login_at": user.last_login_at.isoformat() if user.last_login_at else None,
            "created_at": user.created_at.isoformat() if user.created_at else None,
        }

    def _session_to_dict(self, sess: UserSession) -> Dict[str, Any]:
        return {
            "id": sess.id,
            "user_id": sess.user_id,
            "firebase_uid": sess.firebase_uid,
            "active_restaurant_id": sess.active_restaurant_id,
            "expires_at": sess.expires_at.isoformat() if sess.expires_at else None,
            "revoked_at": sess.revoked_at.isoformat() if sess.revoked_at else None,
            "is_active": bool(sess.is_active),
        }

    def upsert_user(
        self,
        firebase_uid: str,
        email: str,
        email_verified: bool = False,
        display_name: Optional[str] = None,
        is_super_admin: Optional[bool] = None,
        db: Optional[Session] = None,
    ) -> Dict[str, Any]:
        clean_uid = firebase_uid.strip()
        clean_email = email.strip().lower()
        now = datetime.now(timezone.utc)

        def _op(session: Session) -> Dict[str, Any]:
            user = (
                session.query(User)
                .filter(User.firebase_uid == clean_uid)
                .first()
            )
            if not user:
                user = (
                    session.query(User)
                    .filter(User.email == clean_email)
                    .first()
                )
            if user:
                # Only link a new UID onto an existing email row if the new identity is verified
                if user.firebase_uid != clean_uid and email_verified:
                    user.firebase_uid = clean_uid
                user.email = clean_email
                user.email_verified = bool(user.email_verified or email_verified)
                if display_name:
                    user.display_name = display_name.strip()
                if is_super_admin is not None:
                    user.is_super_admin = bool(is_super_admin)
                user.last_login_at = now
                user.is_active = True
            else:
                user = User(
                    firebase_uid=clean_uid,
                    email=clean_email,
                    email_verified=bool(email_verified),
                    display_name=display_name.strip() if display_name else None,
                    is_super_admin=bool(is_super_admin) if is_super_admin is not None else False,
                    is_active=True,
                    last_login_at=now,
                )
                session.add(user)
            session.flush()
            return self._user_to_dict(user)

        if db is not None:
            return _op(db)
        with db_session_scope() as session:
            return _op(session)

    def get_user_by_uid(self, firebase_uid: str, db: Optional[Session] = None) -> Optional[Dict[str, Any]]:
        def _op(session: Session) -> Optional[Dict[str, Any]]:
            user = (
                session.query(User)
                .filter(User.firebase_uid == firebase_uid, User.is_deleted.is_(False))
                .first()
            )
            return self._user_to_dict(user) if user else None

        if db is not None:
            return _op(db)
        with db_session_scope() as session:
            return _op(session)

    def get_user_by_email(self, email: str, db: Optional[Session] = None) -> Optional[Dict[str, Any]]:
        clean_email = email.strip().lower()

        def _op(session: Session) -> Optional[Dict[str, Any]]:
            user = (
                session.query(User)
                .filter(User.email == clean_email, User.is_deleted.is_(False))
                .first()
            )
            return self._user_to_dict(user) if user else None

        if db is not None:
            return _op(db)
        with db_session_scope() as session:
            return _op(session)

    def create_session(
        self,
        user_id: str,
        firebase_uid: str,
        raw_token: str,
        active_restaurant_id: Optional[str] = None,
        ip_address: Optional[str] = None,
        user_agent: Optional[str] = None,
        db: Optional[Session] = None,
    ) -> Dict[str, Any]:
        token_hash = digest_token(raw_token)
        expires_at = datetime.now(timezone.utc) + timedelta(hours=settings.SESSION_TTL_HOURS)

        def _op(session: Session) -> Dict[str, Any]:
            sess = UserSession(
                user_id=user_id,
                firebase_uid=firebase_uid,
                token_hash=token_hash,
                active_restaurant_id=active_restaurant_id,
                ip_address=ip_address,
                user_agent=(user_agent or "")[:250] or None,
                expires_at=expires_at,
                is_active=True,
            )
            session.add(sess)
            session.flush()
            return self._session_to_dict(sess)

        if db is not None:
            return _op(db)
        with db_session_scope() as session:
            return _op(session)

    def is_token_revoked(self, raw_token: str, db: Optional[Session] = None) -> bool:
        """
        Fail closed: a token is rejected when its session is missing,
        inactive, revoked, or expired.
        """
        if not raw_token:
            return True

        token_hash = digest_token(raw_token)

        def _op(session: Session) -> bool:
            record = (
                session.query(UserSession)
                .filter(UserSession.token_hash == token_hash)
                .order_by(desc(UserSession.created_at))
                .first()
            )

            if record is None:
                return True

            if not record.is_active or record.revoked_at is not None:
                return True

            if record.expires_at is None:
                return True

            expires_at = record.expires_at
            if expires_at.tzinfo is None:
                expires_at = expires_at.replace(tzinfo=timezone.utc)

            return expires_at <= datetime.now(timezone.utc)

        if db is not None:
            return _op(db)

        with db_session_scope() as session:
            return _op(session)

    def revoke_session(
        self,
        session_id: Optional[str] = None,
        raw_token: Optional[str] = None,
        firebase_uid: Optional[str] = None,
        db: Optional[Session] = None,
    ) -> int:
        now = datetime.now(timezone.utc)

        def _op(session: Session) -> int:
            q = session.query(UserSession).filter(UserSession.is_active.is_(True))
            if session_id:
                q = q.filter(UserSession.id == session_id)
            elif raw_token:
                q = q.filter(UserSession.token_hash == digest_token(raw_token))
            elif firebase_uid:
                q = q.filter(UserSession.firebase_uid == firebase_uid)
            else:
                return 0

            rows = q.all()
            for row in rows:
                row.is_active = False
                row.revoked_at = now
            session.flush()
            return len(rows)

        if db is not None:
            return _op(db)
        with db_session_scope() as session:
            return _op(session)

    def list_roles(self, db: Optional[Session] = None) -> List[Dict[str, Any]]:
        def _op(session: Session) -> List[Dict[str, Any]]:
            roles = session.query(Role).filter(Role.is_deleted.is_(False)).all()
            return [
                {"id": r.id, "code": r.code, "name": r.name, "description": r.description}
                for r in roles
            ]

        if db is not None:
            return _op(db)
        with db_session_scope() as session:
            return _op(session)

    def list_audit_logs(
        self,
        restaurant_id: Optional[str] = None,
        limit: int = 100,
        db: Optional[Session] = None,
    ) -> List[Dict[str, Any]]:
        def _op(session: Session) -> List[Dict[str, Any]]:
            q = session.query(AuditLog).filter(AuditLog.is_deleted.is_(False))
            if restaurant_id:
                q = q.filter(AuditLog.restaurant_id == restaurant_id)
            rows = q.order_by(desc(AuditLog.created_at)).limit(max(1, min(limit, 500))).all()
            return [
                {
                    "id": row.id,
                    "actor_uid": row.actor_uid,
                    "actor_email": row.actor_email,
                    "restaurant_id": row.restaurant_id,
                    "action": row.action,
                    "target_type": row.target_type,
                    "target_id": row.target_id,
                    "ip_address": row.ip_address,
                    "metadata_json": row.metadata_json,
                    "created_at": row.created_at.isoformat() if row.created_at else None,
                }
                for row in rows
            ]

        if db is not None:
            return _op(db)
        with db_session_scope() as session:
            return _op(session)

    # ------------------------------------------------------------------
    # Email OTP persistence helpers
    # ------------------------------------------------------------------

    def can_issue_otp(
        self,
        email: str,
        cooldown_seconds: int = 60,
        db: Optional[Session] = None,
    ) -> bool:
        clean_email = email.strip().lower()
        cutoff = datetime.now(timezone.utc) - timedelta(seconds=cooldown_seconds)

        def _op(session: Session) -> bool:
            latest = (
                session.query(AuthOtp)
                .filter(
                    AuthOtp.email == clean_email,
                    AuthOtp.is_deleted.is_(False),
                    AuthOtp.consumed_at.is_(None),
                )
                .order_by(desc(AuthOtp.created_at))
                .first()
            )
            if not latest or not latest.created_at:
                return True
            created_at = latest.created_at
            if created_at.tzinfo is None:
                created_at = created_at.replace(tzinfo=timezone.utc)
            return created_at <= cutoff

        if db is not None:
            return _op(db)
        with db_session_scope() as session:
            return _op(session)

    def invalidate_otps(self, email: str, db: Optional[Session] = None) -> int:
        clean_email = email.strip().lower()
        now = datetime.now(timezone.utc)

        def _op(session: Session) -> int:
            rows = (
                session.query(AuthOtp)
                .filter(
                    AuthOtp.email == clean_email,
                    AuthOtp.consumed_at.is_(None),
                    AuthOtp.is_deleted.is_(False),
                )
                .all()
            )
            for row in rows:
                row.consumed_at = now
            session.flush()
            return len(rows)

        if db is not None:
            return _op(db)
        with db_session_scope() as session:
            return _op(session)

    def create_otp(
        self,
        email: str,
        code: str,
        ttl_seconds: int = 600,
        max_attempts: int = 5,
        db: Optional[Session] = None,
    ) -> Dict[str, Any]:
        clean_email = email.strip().lower()
        code_hash = digest_token(f"{clean_email}:{code.strip()}")
        expires_at = datetime.now(timezone.utc) + timedelta(seconds=ttl_seconds)

        def _op(session: Session) -> Dict[str, Any]:
            otp = AuthOtp(
                email=clean_email,
                code_hash=code_hash,
                expires_at=expires_at,
                attempts=0,
                max_attempts=max_attempts,
            )
            session.add(otp)
            session.flush()
            return {
                "id": otp.id,
                "email": otp.email,
                "expires_at": otp.expires_at.isoformat(),
            }

        if db is not None:
            return _op(db)
        with db_session_scope() as session:
            return _op(session)

    def verify_otp(
        self,
        email: str,
        code: str,
        db: Optional[Session] = None,
    ) -> Tuple[bool, str]:
        clean_email = email.strip().lower()
        now = datetime.now(timezone.utc)
        expected_hash = digest_token(f"{clean_email}:{code.strip()}")

        def _op(session: Session) -> Tuple[bool, str]:
            otp = (
                session.query(AuthOtp)
                .filter(
                    AuthOtp.email == clean_email,
                    AuthOtp.consumed_at.is_(None),
                    AuthOtp.is_deleted.is_(False),
                )
                .order_by(desc(AuthOtp.created_at))
                .first()
            )
            if not otp:
                return False, "not_found"

            expires_at = otp.expires_at
            if expires_at.tzinfo is None:
                expires_at = expires_at.replace(tzinfo=timezone.utc)
            if expires_at <= now:
                otp.consumed_at = now
                session.flush()
                return False, "expired"

            if otp.attempts >= otp.max_attempts:
                otp.consumed_at = now
                session.flush()
                return False, "max_attempts_exceeded"

            if not hmac.compare_digest(otp.code_hash, expected_hash):
                otp.attempts = int(otp.attempts) + 1
                if otp.attempts >= otp.max_attempts:
                    otp.consumed_at = now
                session.flush()
                return False, "mismatch"

            otp.consumed_at = now
            session.flush()
            return True, "ok"

        if db is not None:
            return _op(db)
        with db_session_scope() as session:
            return _op(session)


auth_repository = AuthRepository()

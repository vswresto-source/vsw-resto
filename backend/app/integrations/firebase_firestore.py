"""Firebase Admin Firestore client for the configured named database."""

from typing import Optional

from firebase_admin import firestore

from app.core.config import settings
from app.integrations.firebase_auth import initialize_firebase


def get_firestore_client(database_id: Optional[str] = None):
    configured_database_id = database_id or settings.FIREBASE_FIRESTORE_DATABASE_ID
    if not configured_database_id:
        return None

    return firestore.client(
        app=initialize_firebase(),
        database_id=configured_database_id,
    )

# Credential cleanup — WastePay

No live integration secrets, default administrator passwords or private signing keys belong in this repository.

- Supply database, authentication, WhatsApp, Duitku, Google and other integration secrets through private deployment environment variables or an encrypted tenant credential store.
- Newly initialized WhatsApp settings have no API key or preconfigured legacy device/group values. Existing database rows are not modified by this cleanup.
- Administrator provisioning requires explicit private environment values and refuses cross-tenant account reassignment.
- Android release signing requires ANDROID_KEYSTORE_PATH, ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS and ANDROID_KEY_PASSWORD. GitHub Actions additionally uses ANDROID_KEYSTORE_BASE64 to restore the key temporarily. Preserve application IDs and verify signing-certificate compatibility before releasing updates.
- Removing tracked files does not remove historical Git objects, tags, forks, release assets or clones. Rotate/revoke the exposed credentials at their providers; arrange a safe history cleanup separately. Do not rotate the encryption key without a migration of encrypted data.
- Review the production environment before deploying. Do not copy old secrets from Git history into new settings.

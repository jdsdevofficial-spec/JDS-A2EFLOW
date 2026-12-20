# API key profiles

A2E Flow can keep multiple named API key profiles in browser storage. Open **API token** in the top bar, add profiles with a label, API endpoint, and key, then select a profile from a model node's **Inspector → API key for this node** control. The selected key is used for that node's submission and task polling; other nodes keep their own profile or use the default token.

## Where keys are stored

- **Device-saved profiles** are kept in this browser's local storage.
- **Session-only profiles** are kept in session storage and are not included in database backups.
- Workflow data stores only a profile ID. API key values are not written into workflow JSON, exports, run history, or logs. If a workflow is opened on another device, assign an available profile there.
- Signing out or changing accounts clears the browser's local workspace, including local profiles.

## Local JSON backup and restore

In **API token → Named API key profiles**, choose **Export local JSON** to download device-saved profiles or **Import JSON** to merge a previous export into this browser. Matching profile IDs are updated, unrelated profiles remain, and imported profiles go into device storage. Session-only keys are excluded. The JSON contains plaintext API keys: keep it private and delete it when it is no longer needed. Importing a custom API endpoint does not approve that host; acknowledge it separately before sending a key there.

## Optional database backup

The account backup is opt-in and encrypted in the browser before it is sent to Supabase. It includes device-saved profiles only. The database stores an AES-GCM ciphertext envelope; PBKDF2-SHA-256 derives the encryption key from a passphrase of at least 12 characters. The passphrase is never uploaded or stored by A2E Flow. You must remember it to unlock the backup on another browser; it cannot be reset by the app.

To enable it:

1. Run `supabase/schema.sql` in the Supabase SQL editor. This creates the user-scoped `credential_vault` table with row-level security.
2. Sign in to A2E Flow and open **API token**.
3. Enter a vault passphrase and choose **Save encrypted backup**. On another browser, enter the same passphrase and choose **Unlock & restore**.

Use **Save encrypted backup** again after adding, editing, or removing profiles; database backups are explicit snapshots, not automatic sync. Existing workflows and cloud saves remain usable if the table is not installed.

Only add custom API endpoints you trust. Custom hosts still require explicit approval before a profile's key can be sent there.

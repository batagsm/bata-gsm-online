# Admin authentication setup

## What changed

The storefront now grants the Admin UI only when Firebase Authentication returns the trusted custom claim `admin: true`.

The frontend no longer treats the word `admin` in an email address as proof of administrator access. A successful email/password sign-in alone is not sufficient.

## Required one-time administrator setup

A trusted operator must assign the custom claim from a secure server or local administrative environment using the Firebase Admin SDK. Never put a service-account private key or Admin SDK credentials in browser code, this repository, Netlify public environment variables, or a client-side application.

Example (run only in a trusted, private Node.js administrative environment after initializing the Firebase Admin SDK securely):

```js
import { getAuth } from 'firebase-admin/auth';

// Replace with the verified Firebase Authentication UID of the intended admin.
const adminUid = 'REPLACE_WITH_VERIFIED_ADMIN_UID';

await getAuth().setCustomUserClaims(adminUid, { admin: true });
console.log('Admin claim assigned. The user must sign in again to refresh the ID token.');
```

Before assigning the claim, independently verify the UID and the person's authority to administer this marketplace. Do not identify an administrator by email substring.

To revoke access:

```js
await getAuth().setCustomUserClaims(adminUid, { admin: false });
```

The user must refresh their Firebase ID token or sign in again for the updated claim to take effect.

## Important remaining security work

This change protects the Admin UI gate only. It is **not a substitute for Firestore Security Rules**. The repository currently has no checked-in `firestore.rules` or `firebase.json` at its root, and the app currently writes public product reviews directly into product documents. Do not deploy guessed Firestore rules: first move public reviews to a dedicated collection or design narrowly validated review-write rules, then add and test rules that require `request.auth.token.admin == true` for product and settings administration.

Also review the analytics write path and any Firebase Storage configuration before declaring the backend secure. Test rules in the Firebase Emulator Suite before deploying them.

## Verification checklist

- [ ] Intended administrator has the `admin: true` custom claim assigned by a trusted Admin SDK environment.
- [ ] Ordinary email/password accounts without the claim are denied the Admin UI.
- [ ] Accounts with an email containing the word `admin` but no claim are denied.
- [ ] Firestore Security Rules enforce authorization independently of the UI.
- [ ] Firestore rules are tested in the Emulator Suite before deployment.

## Firestore rules added in this branch

A draft `firestore.rules` file now preserves the existing product/settings paths while tightening review updates: an authenticated session can append exactly one bounded, validated review per update, but cannot replace or edit existing reviews. It also allows only the five analytics event names currently emitted by the storefront, requires the server timestamp, and makes analytics write-only. All other paths remain denied.

These rules have **not** been deployed or emulator-tested. Before publishing them, install the Firebase CLI and run the Firestore Emulator Suite against the actual project. Verify product reads, admin product create/update/delete with a real `admin: true` custom claim, review append and rejected review replacement, settings access, analytics create, and denied analytics reads. Add Firebase App Check and appropriate abuse monitoring before treating anonymous public submissions as abuse-resistant.

The repository does not currently contain a `firebase.json`, so this rules file is a reviewed source artifact only; Netlify will not deploy it automatically.

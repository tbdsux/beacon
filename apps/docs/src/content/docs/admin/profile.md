---
title: Profile and security
description: Change your name, email and password, add passkeys, turn on two-factor sign-in, and manage sessions.
---

**Profile** in the sidebar is where every user manages their own account.

![The Profile page with profile and password cards, two-factor authentication turned off, and the active sessions list.](../../../assets/screenshots/account.png)

## Profile and password

Change your name and the email you sign in with. Changing your password signs out every other
session.

## Passkeys

A passkey signs you in with your fingerprint, face or device PIN, with no password or two-factor
code. Name the passkey, enter your current password and click **Add passkey**, then follow your
browser's prompt. Passkeys saved in a password manager or synced by your phone show as
**Synced**.

To sign in, click **Sign in with a passkey** on the sign-in page. **Remove** stops a passkey from
working here; delete it from your device or password manager too.

Passkeys belong to the hostname in `APP_URL`, so they stop working if Beacon moves to another
domain.

## Two-factor authentication

Click **Set up two-factor** and scan the QR code with an authenticator app (1Password, Google
Authenticator, Authy and so on), then enter a code to confirm. From then on, signing in asks for
a code after your password.

Beacon also gives you backup codes. Save them somewhere safe: each works once, in place of an
app code, and they're shown only once. Turning two-factor off invalidates them.

## Active sessions

Every device signed in to your account is listed with its browser, IP and last activity.
**Revoke** signs out a device you don't recognize.

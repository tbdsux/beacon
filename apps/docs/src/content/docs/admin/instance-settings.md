---
title: Instance settings
description: Settings that apply to the whole Beacon instance. Superadmins only.
---

**Settings** under Administration holds instance-wide settings. Only superadmins see it. It has
four tabs.

## General

The **Instance name**, shown at the top of the sidebar and in emails.

## Tracking

![The Tracking tab with the script file name, the event path, and a switch to keep accepting the previous names.](../../../assets/screenshots/settings-tracking.png)

Rename the tracker script (default `s.js`) or the event path (default `e`) if an ad blocker
starts listing them. Ingest applies the change within seconds. Update the snippet on your sites
afterwards.

**Keep accepting the previous names** keeps old snippets working after a rename until you turn
it off.

## Privacy & retention

![The Privacy & retention tab with visitor ID rotation and the number of days to keep raw events.](../../../assets/screenshots/settings-privacy.png)

- **Visitor ID rotation:** **Monthly** counts unique visitors per month. **Daily** is stricter
  and counts returning visitors again each day. See
  [How visitors are counted](/tracking/privacy/#how-visitors-are-counted).
- **Delete raw events after:** days to keep events, or `0` to keep them forever. The worker
  deletes older events every night.

## Email

![The Email tab with SMTP host, port, security, username, password and from address.](../../../assets/screenshots/settings-email.png)

Email digests, email alerts and emailed [invites](/admin/users/#inviting-a-user) need an SMTP
server; webhooks and invite links work without one. Any SMTP server
works. For Resend, click **Fill in Resend** and use your API key as the password. Leave the host
empty to turn email off.

**Send test email** sends a message to you with the saved settings. The SMTP password is
encrypted with `AUTH_SECRET` before it's stored.

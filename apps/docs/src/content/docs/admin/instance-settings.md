---
title: Instance settings
description: Settings that apply to the whole Beacon instance. Superadmins only.
---

**Settings** under Administration holds instance-wide settings. Only superadmins see it. It has
five tabs.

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
  deletes older events every night, and imported and Search Console days with them.

## Email

![The Email tab with SMTP host, port, security, username, password and from address.](../../../assets/screenshots/settings-email.png)

Email digests, email alerts and emailed [invites](/admin/users/#inviting-a-user) need an SMTP
server; webhooks and invite links work without one. Any SMTP server
works. For Resend, click **Fill in Resend** and use your API key as the password. Leave the host
empty to turn email off.

**Send test email** sends a message to you with the saved settings. The SMTP password is
encrypted with `AUTH_SECRET` before it's stored.

## Google

Beacon connects to Google to [import from Google Analytics 4](/dashboard/imports/) and to show
[Search Console keywords](/dashboard/search-console/). It only reads, and never uses Google to
sign anyone in. Because you host Beacon yourself, you also bring your own OAuth client:

1. In the [Google Cloud console](https://console.cloud.google.com/), create a project or pick one.
2. Under **APIs & Services → Library**, enable the **Google Analytics Data API**, the **Google
   Analytics Admin API** and the **Google Search Console API**. For only one of the two features,
   enable only its APIs.
3. Open **Google Auth Platform** and register the app: a name, an email address and the audience.
   Choose **Internal** if everyone who connects belongs to your Google Cloud organization,
   otherwise **External**.
4. For an external app, open **Audience** and publish it (**In production**). While it is in
   **Testing**, only the test users you list can connect, and Google ends every connection after
   seven days.
5. Under **Clients**, create a client of type **Web application**. As the authorized redirect URI,
   add exactly the address shown on Beacon's **Google** tab.
6. Copy the client ID and the client secret into the **Google** tab and save. Google shows the
   secret only once.

Google accepts only `https://` redirect URIs with a domain name, except for `localhost`, so
[`APP_URL`](/reference/environment/#required) must be the HTTPS address of your Beacon.

Unless Google has verified your app, it can warn people that the app is unverified before they
allow access, and it caps such an app at 100 new users. That's the expected state for a private
instance: the warning is about your own app.

Everyone who can manage a website can then connect it from its **Settings** tab. The client secret
and each website's token are encrypted with `AUTH_SECRET` before they're stored, and never reach
the browser. Leave the client ID empty to turn Google off. After a change of client, every website
has to connect again.

---
title: Users and roles
description: Add people to Beacon and choose which websites they can see.
---

**Users** (under Administration) lists every account on the instance. Superadmins and admins
can open it.

![The Users page with three users and their roles, and every user's API keys below.](../../../assets/screenshots/users.png)

## Roles

Each user has one instance role:

| Role           | Can                                                                                                                               |
| :------------- | :-------------------------------------------------------------------------------------------------------------------------------- |
| **Superadmin** | Everything: every website, instance [settings](/admin/instance-settings/) and [System](/admin/system/). The setup account is one. |
| **Admin**      | Create websites and manage users. Manage the websites they created or were given.                                                 |
| **Viewer**     | See only the websites shared with them.                                                                                           |

## Website access

Admins and viewers see only the websites they created or were given. Click **Website access**
on a user's row to set their access to each website:

- **Viewer:** sees the website's analytics.
- **Admin:** also edits its settings, goals, funnels, annotations and alerts.

## Inviting a user

Click **Invite user** to let someone create their own account. Choose their role and, if you like,
an email address and the websites they can see. Beacon then shows a link to send them. They open
it, enter their name and a password, and are signed in.

- **With an email address,** the account gets that address and they can't change it while
  accepting. If [email is set up](/admin/instance-settings/#email), Beacon also emails them the
  link. If the email can't be sent, Beacon says so and the link still works.
- **Without one,** anyone who has the link can use it and enters their own address. Send it only
  to the person you mean.

A link works once and expires after 7 days. Beacon shows it only when you create it, since it keeps
just a hash.

**Pending invites** lists the ones nobody has accepted yet. **New link** replaces an invite's link
with a new one for another 7 days, and emails it again if the invite has an address. **Revoke**
stops the link at once. Admins can do this for the invites they made, superadmins for all of them.

You can give only what you could give an existing user: only a superadmin can invite a superadmin,
and you can add only websites you manage. Beacon checks this again when the invite is accepted. If
you're no longer an admin by then, the link doesn't work; websites you no longer manage are left
out. Deleting your account deletes your invites too.

## Adding a user

To create the account yourself, click **Add user** and enter a name, an email, a role and an initial
password. Share the password with them securely; they can change it under
[Profile](/admin/profile/).

There's no public sign-up page. Every account comes from an invite or is created here, apart from
the first one at [setup](/getting-started/first-run/).

## API keys

Below the users, admins see every user's [API keys](/admin/api-keys/) and can revoke any of
them. A revoked key stops working immediately.

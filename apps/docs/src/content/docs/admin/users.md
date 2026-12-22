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

## Adding a user

Click **Add user** and enter a name, an email, a role and an initial password. Share the
password with them securely; they can change it under [Profile](/admin/profile/).

There's no sign-up page. Every account is created here, apart from the first one at
[setup](/getting-started/first-run/).

## API keys

Below the users, admins see every user's [API keys](/admin/api-keys/) and can revoke any of
them. A revoked key stops working immediately.

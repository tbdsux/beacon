import { relations } from "drizzle-orm";
import { alertRules } from "./alert-rules";
import { annotations } from "./annotations";
import { apiKeys } from "./api-keys";
import { funnels } from "./funnels";
import { goals } from "./goals";
import { imports } from "./imports";
import { invites } from "./invites";
import { passkeys } from "./passkeys";
import { searchConsoleLinks } from "./search-console-links";
import { sessions } from "./sessions";
import { users } from "./users";
import { websiteMembers } from "./website-members";
import { websites } from "./websites";

export const usersRelations = relations(users, ({ many }) => ({
  sessions: many(sessions),
  websites: many(websites),
  memberships: many(websiteMembers),
  apiKeys: many(apiKeys),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, { fields: [sessions.userId], references: [users.id] }),
}));

export const passkeysRelations = relations(passkeys, ({ one }) => ({
  user: one(users, { fields: [passkeys.userId], references: [users.id] }),
}));

export const websitesRelations = relations(websites, ({ one, many }) => ({
  owner: one(users, { fields: [websites.ownerId], references: [users.id] }),
  members: many(websiteMembers),
  annotations: many(annotations),
  funnels: many(funnels),
  alertRules: many(alertRules),
  apiKeys: many(apiKeys),
  goals: many(goals),
}));

export const websiteMembersRelations = relations(websiteMembers, ({ one }) => ({
  website: one(websites, {
    fields: [websiteMembers.websiteId],
    references: [websites.id],
  }),
  user: one(users, { fields: [websiteMembers.userId], references: [users.id] }),
}));

export const apiKeysRelations = relations(apiKeys, ({ one }) => ({
  user: one(users, { fields: [apiKeys.userId], references: [users.id] }),
  website: one(websites, {
    fields: [apiKeys.websiteId],
    references: [websites.id],
  }),
}));

export const annotationsRelations = relations(annotations, ({ one }) => ({
  website: one(websites, {
    fields: [annotations.websiteId],
    references: [websites.id],
  }),
  creator: one(users, {
    fields: [annotations.createdBy],
    references: [users.id],
  }),
}));

export const funnelsRelations = relations(funnels, ({ one }) => ({
  website: one(websites, {
    fields: [funnels.websiteId],
    references: [websites.id],
  }),
}));

export const alertRulesRelations = relations(alertRules, ({ one }) => ({
  website: one(websites, {
    fields: [alertRules.websiteId],
    references: [websites.id],
  }),
  goal: one(goals, { fields: [alertRules.goalId], references: [goals.id] }),
}));

export const goalsRelations = relations(goals, ({ one }) => ({
  website: one(websites, {
    fields: [goals.websiteId],
    references: [websites.id],
  }),
}));

export const invitesRelations = relations(invites, ({ one }) => ({
  inviter: one(users, { fields: [invites.invitedBy], references: [users.id] }),
}));

export const importsRelations = relations(imports, ({ one }) => ({
  website: one(websites, {
    fields: [imports.websiteId],
    references: [websites.id],
  }),
}));

export const searchConsoleLinksRelations = relations(
  searchConsoleLinks,
  ({ one }) => ({
    website: one(websites, {
      fields: [searchConsoleLinks.websiteId],
      references: [websites.id],
    }),
  }),
);

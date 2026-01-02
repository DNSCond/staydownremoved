import { type TriggerContext } from "@devvit/public-api";
import { type ModAction } from '@devvit/protos';

/**
 * true if the user is suspected to be admin, false if not
 * @param event devvit event
 * @param context devvit context
 * @returns true if the user is suspected to be admin, false if not
 */
export async function checkModAction(event: ModAction, context: TriggerContext): Promise<boolean> {
  const action = event.action;
  if (!action) {
    throw new Error('Missing `action` from ModActionTrigger event');
  }

  const moderator = event.moderator;
  if (!moderator || !moderator.name) {
    throw new Error('Missing `moderator` from ModActionTrigger event');
  }
  const moderatorName = moderator.name;

  const subreddit = event.subreddit;
  if (!subreddit || !subreddit.name) {
    throw new Error('Missing `subreddit` from ModActionTrigger event');
  }
  // const subredditName = subreddit.name;

  // Update cached modlist on modlist change
  if (
    action == "acceptmoderatorinvite" || action == "addmoderator" ||
    action == "removemoderator" || action == "reordermoderators"
  ) {
    console.log(`Updating cached modlist on ${action} by ${moderatorName}`);
    await cacheModerators(context);
  }
  const moderators = await getCachedModerators(context), isMod = moderatorName != "reddit"
    && (moderators.includes(moderatorName) || moderatorName == "AutoModerator"),
    isDeleted = moderatorName == "[deleted]";
  // , isOwnAction = moderatorName == event.targetUser!.name
  if (isDeleted) return false; if (isMod) return false;
  if ((await context.reddit.getUserById(moderator.id))?.isAdmin) return true;
  if (!/^[a-z0-9\\-_]{3,22}$/i.test(moderatorName)) return true;
  return false;
}

/**
 * Cache subreddit modlist
 * @param context A TriggerContext object
 */
export async function cacheModerators(context: TriggerContext) {
  const subreddit = await context.reddit.getCurrentSubreddit();
  const moderators: string[] = [];
  try {
    for await (const moderator of subreddit.getModerators({ pageSize: 500 })) {
      moderators.push(moderator.username);
    }
  } catch (err) {
    throw new Error(`Error fetching modlist for r/${subreddit.name}: ${err}`);
  }

  if (!moderators.length) {
    throw new Error(`Fetched modlist for r/${subreddit.name} is empty, skipping cache update`);
  }
  const string = moderators.toString();
  // Write string representation of array to Redis
  await context.redis.set("mods", string)
    .then(() => console.log(`Wrote ${moderators.length} moderators to Redis`))
    .catch((e) => console.error('Error writing moderators to Redis', e));
  return string;
}

/**
 * Get cached subreddit modlist
 * @param context A TriggerContext object
 * @returns A promise that resolves to an array of moderator usernames
 */
async function getCachedModerators(context: TriggerContext): Promise<string[]> {
  const moderators = await context.redis.get("mods");
  return moderators?.split(/,/g) ?? new Array; // Parse string representation of array
}

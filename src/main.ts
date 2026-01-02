// Visit developers.reddit.com/docs to learn Devvit!

import { Devvit } from '@devvit/public-api';
import { normalize_newlines } from 'anthelpers';
import { Datetime_global, nullStyle } from 'datetime_global/dist/Datetime_global.js';
import { checkModAction } from './admin-tattler.js';

// lets pretend this user is an admin because i have not a real admin.
// change to null when uploading (devvit upload).
const pretendAdmin = null; //'Vast_Attention595';

Devvit.configure({ redditAPI: true });
Devvit.addSettings([
  {
    type: 'string',
    name: 'Timezone',
    label: 'Timezone?', defaultValue: "UTC",
    helpText: 'specify 1 iana timezone, some examples (Europe/Berlin, Asia/Tokyo, America/New_York)',
    onValidate({ value }) {
      try {
        new Datetime_global(Date.now(), value);
      } catch (e) {
        return String(e);
      }
    },
  },
]);

Devvit.addTrigger({
  event: 'ModAction', // Listen for modlog events
  async onEvent(event, context) {
    const { reddit, settings } = context;
    const dtg = (new Datetime_global(event.actionedAt ?? new Date)), tz: string = await settings.get('Timezone') ?? 'UTC';
    if (!(await checkModAction(event, context)) && pretendAdmin !== event.moderator?.name) return;
    if (event.moderator && event.subreddit) {
      let type, createdAt, url;
      switch (event.action) {
        case 'approvecomment':
          if (event.targetComment) {
            const comment = await reddit.getCommentById(event.targetComment.id);
            comment.remove(); type = 'Comment';
            ({ createdAt, url } = comment);
          }
          break;
        case 'approvelink':
          if (event.targetPost) {
            // post is called link
            const link = await reddit.getPostById(event.targetPost.id);
            link.remove(); type = 'Post';
            ({ createdAt, url } = link);
          }
          break;
        default:
          return;
      }
      createdAt = new Datetime_global(createdAt, tz);
      const subredditId = event.subreddit?.id, raw = { raw: type, },
        subject = `Someone out of the mod list attempted to approve a ${type}, please investigate`,
        bodyMarkdown = normalize_newlines(dtg.toTimezone(tz).templateFormat`${{ raw: subject }}

the approval occured at ${nullStyle}, the ${raw} was created at ${createdAt}.

[the ${raw} in question](${{ raw: url }})`);
      await reddit.modMail.createModNotification({
        subject, bodyMarkdown, subredditId,
      });
    }
  }
});

export default Devvit;

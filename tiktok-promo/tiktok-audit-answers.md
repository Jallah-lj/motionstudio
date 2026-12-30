# TikTok audit answers

Form: https://developers.tiktok.com/application/content-posting-api
TikTok approved the Direct Post review on December 29, 2026.

## 1. General Information
**Full Name:** Jallah Lawuobah Lawee
**Organization name:** MotionStudio
**Organization website:** https://motionstudio-9dz.pages.dev/
**Describe your organization's work as it relates to TikTok:**

MotionStudio is a video and motion graphics editor that runs in the browser and is open to everyone. People edit clips, add text, effects and music, and export a finished video. With TikTok's Content Posting API they can post that video to their own TikTok account, or send it there as a draft, without saving it and uploading it again. Each user connects their own account with Login Kit, and every post is started by the user.

**TikTok representative email address:** leave empty

## 2. API client information
**App ID:** 7724416429327435783
**Goal of the application and how the Content Posting API helps:**

MotionStudio lets anyone make a finished short video in the browser: edit clips, add text, effects, transitions and music, and export. Many of these videos are made for TikTok. Today they can send a video to TikTok as a draft, then must open the TikTok app to finish and post it.

With Direct Post they finish in one place. After exporting, the user connects their own TikTok account, sees the account name and a preview, writes a caption, chooses who can see the video from the options TikTok returns, sets Comment, Duet and Stitch, declares commercial content if needed, and presses "Post to TikTok". Nothing is chosen for them and nothing is posted without that press. MotionStudio adds no watermark, logo or text to the video. Users can also send the video to TikTok as a draft.

This helps creators post original videos more easily and at full quality.

**Users who publish to TikTok each day:** Less than 100
**How you determined the estimate:**

Direct Post is new in MotionStudio, so there is no usage history yet. MotionStudio is a new application. Its TikTok connection went live on December 28, 2026 for drafts, and Direct Post was approved and turned on on December 29, 2026. We estimate that 80 or more people a day will post at first, within the limit of 100, and will ask for a higher limit if real use grows beyond that.

## 3. Supporting documents
**Screen recordings:**
1. motionstudio-tiktok-direct-post-demo.mp4 (TikTok's permission page, the post screen, and what happens after posting)
2. motionstudio-tiktok-disclosure-demo.mp4 (commercial content disclosure and its labels)

**API response data fields saved in the database:**

None. MotionStudio does not save any TikTok API response data in a database. access_token, refresh_token, the token expiry time (from expires_in), whether video.publish was granted (from scope) and display_name are kept only in the user's own browser, in an encrypted, HttpOnly cookie that expires after 180 days and is deleted when the user presses Disconnect. creator_info fields (nickname, username, privacy options, interaction settings and maximum video length) are requested each time the post screen opens and are not stored. Videos pass through our server to TikTok and no copy is kept.

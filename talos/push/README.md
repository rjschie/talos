# iPhone push notifications

Talos can alert you on your iPhone when an agent needs you and you're away
from your computers. Tap the notification to open the thread on the right
machine.

Push is optional. You can pair machines, use Talos remotely, and get desktop
notifications without an invite or a push server. The hosted push service
is invite-only for the official Talos iPhone app. You don't need a separate
account. If your machine already has push configured, you can keep using it
without an invite.

## Set up your iPhone

1. Open **Settings → Notifications** in Talos on your iPhone.
2. Paste the full invite link or the code into **Invite code or link**.
3. Tap **Redeem invite** and allow notifications when iOS asks.
4. Under **Environments**, check which machines can send alerts to this phone.
   You can turn each one on or off without unpairing it.

Keep the link private. Opening it in a browser shows the code without using
it. An unused invite expires after seven days. Each invite covers one iPhone
and up to 32 machines. If you replace your phone, ask the person who invited
you to revoke the old invite and issue a new one.

## Choose what reaches your phone

| Setting                      | Default | What it does                                                                                                                                                          |
| ---------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Auto-enroll new machines     | On      | Enables push for paired machines when you redeem your invite and for machines you pair later. Turn it off to choose new machines individually.                        |
| Only when a thread needs you | On      | Alerts you about questions, approval requests, and failures. Turn it off to hear about finished turns too. You can also enable completion alerts for a single thread. |
| Show thread titles           | Off     | Replaces "A thread has an update." with the thread title and what happened. Both may appear on your lock screen.                                                      |

## When will I get an alert?

Suppose an agent asks a question while you're using a browser on your
laptop. Talos can show a desktop banner right away. Your phone stays quiet
while the laptop is active and set to notify you about that question.

The machine running the thread waits 10 seconds before considering a phone
alert. It checks again every 10 seconds for up to five minutes.

- **You switch computers.** Any active Talos desktop connected to that
  machine can keep the phone quiet, even if Talos is in the background.
  Talos checks whether desktop alerts are enabled for that event. It can't
  tell whether the operating system actually showed the banner.
- **You turn desktop alerts off.** You can still get a phone alert while
  using another app. If you're actively using Talos itself, the phone waits.
- **You step away.** Locking a computer or leaving it idle for two minutes
  takes it out of consideration. Once all desktops are away, the next check
  can send the alert. You may still see a desktop banner on a lock screen.
- **You open the thread on any device.** That counts as read, even if you
  don't answer. Talos skips the pending phone alert and asks connected
  desktops to clear their notifications. Windows may keep a copy in
  Notification Center.

If the question was answered or the thread moved on, Talos skips the old
alert. After five minutes it stops trying, so walking away later won't
trigger a backlog.

While Talos is open on your iPhone, it hides incoming banners even if
you're reading a different thread. Bringing the app to the foreground
clears delivered Talos notifications on that phone.

## What leaves my machines?

Your connected desktops report activity to the machine running the thread.
That machine decides when to send a push. The push service doesn't need
your desktop activity or conversation history.

For invited phones, the Talos push service runs on Cloudflare. It stores
your Apple push token, the IDs of enabled machines, hashed credentials,
and usage counters. Enabling a machine gives it permission to send alerts
to this phone. Revoking the invite removes that permission from every
machine on the invite.

Alerts travel through Cloudflare and Apple with IDs that let Talos open
the correct thread. They don't include message text. If you turn on
**Show thread titles**, the title and event type also pass through both
services. The Talos push service doesn't store titles.

## If alerts don't arrive

- Check **Settings → Notifications → Talos** on your iPhone and make sure
  **Allow Notifications** is on. Then check the machine's switch in Talos.
- If Talos asks for an update, update the machine running the thread.
  If it was offline during setup, reconnect and reopen Talos on your phone.
- If your invite expired, was already used on another phone, or was
  revoked, ask the person who invited you for a new one.
- If you're testing, leave the thread unread and the iPhone app in the
  background. Lock every connected desktop and allow time for the next check.

The invitation service limits alerts to 10 per machine per minute, 30 per
phone per minute, and 5,000 across the service per UTC day. Alerts over
those limits can be dropped.

# Account

[Admin design](README.md) · Proposed for review · Account · `/account`

The avatar leads to the signed-in identity and Google access. Recovery and version information sit below everyday tasks. A failed connection names the affected service.

![Account — The avatar leads to the signed-in identity and Google access](images/account.png)

## What I need to do

- I can check the account and build I am using, refresh my access, test Drive, reconnect Google or sign out. I can distinguish app sign-in from permission to select photos.
- If Photos access expires during a repair, I can reconnect and return to that same image. If access is unknown I see **Untested**. A successful Drive test by itself cannot prove that Photos works.
- I can inspect local data and pending changes. If I deliberately clear this browser’s cache, I first see what will be lost locally and that rebuilding history can take a long time. Normal sign-in and reconnect never ask me to do this.
- After sign-out I see the sign-in screen and can no longer search or view the previous account’s data.

## Screen review

Check recognized identity, unknown permissions, failed access, canceled consent and return to the source page. Confirm that canceling cache recovery leaves the session in place. No credential values belong on the screen or in screenshots.

[Sign in](welcome.md) · [Loading history](loading.md) · [Photos](photos.md)

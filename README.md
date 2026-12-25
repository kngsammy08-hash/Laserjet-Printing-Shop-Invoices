# LaserJet Invoices

## Put it on your phone (free)
1. Create an account at github.com, then a new **public** repository, e.g. `laserjet-invoices`.
2. Unzip this download. In the repository choose **Add file > Upload files** and upload everything inside the `laserjet` folder, keeping the `assets` and `vendor` folders. A computer is easiest for this.
3. Repository **Settings > Pages > Deploy from a branch > main / (root) > Save**.
4. After a few minutes open `https://YOURNAME.github.io/laserjet-invoices/` in Chrome on your phone, then menu > **Add to Home screen**.

## Turn on Google Drive sync
1. Go to console.cloud.google.com, create a project, and enable **Google Drive API**.
2. Open **Google Auth Platform**: fill in the app name and your email, choose **External**, and add your Gmail as a test user.
3. Under **Data access** add the scope `.../auth/drive.appdata`.
4. Under **Clients** create a **Web application** client. Authorised JavaScript origin: `https://YOURNAME.github.io` (no path).
5. Copy the Client ID into `config.js` on GitHub and commit.
6. Open the app, tap **Sync** and sign in.

The data is kept in a hidden app folder in your Drive, so you will not see it among your files.

## Daily use
- Tap **Sync** after recording. It is not automatic.
- **New phone:** open the same address, add it to the Home screen, tap **Sync** before recording anything.
- Save a backup file from Settings now and then.
- Wrong entry? Open the customer and **Void** it, then record it again.

# Setup for Paint Tasks

This guide is for the sheet owner. You do not need to write code. A helper can do the clicking with you.

The app reads one Google Sheet named Paint Tasks. Each house is a tab. The app can change only three things on a task row: the percent done, the done date, and the notes. It also adds a line to a History tab.

Do not put PINs, the sheet link, or the web app link into email, chat, or the public project files.

## What you need

- The Paint Tasks Google Sheet, opened in a browser on a computer
- About 20 minutes
- A 4-digit PIN for each person who will use the app (you pick these; do not reuse bank PINs)

## 1. Open Apps Script from the sheet

1. Open the Paint Tasks sheet.
2. In the top menu, click **Extensions**.
3. Click **Apps Script**.
4. A new tab opens. That is the script editor for this sheet.

## 2. Put the app code in the script editor

You can paste, or a helper can push with clasp.

### Paste (simplest)

1. In the script editor, delete any starter code in the file named `Code.gs` or `Code.js`.
2. Open the project file `apps-script/Code.js` from this app.
3. Copy all of it.
4. Paste it into the script editor file.
5. Click the file named `appsscript.json` in the script editor. If you do not see it, click the gear icon, then check **Show "appsscript.json" manifest file in editor**.
6. Replace the contents of `appsscript.json` with the contents of `apps-script/appsscript.json` from this app.
7. Click the save icon.

### clasp (optional, for a helper)

1. Install clasp on the helper's computer.
2. Copy `apps-script/.clasp.json.example` to `apps-script/.clasp.json`.
3. Put the Script ID from the script editor settings into that file. Do not commit `.clasp.json`.
4. From the `apps-script` folder, run `clasp push`.

## 3. Set each person's PIN

1. In the script editor, click the gear icon (**Project Settings**).
2. Scroll to **Script Properties**.
3. Click **Add script property**.
4. Property name: `PINS`
5. Value: a list of PIN and name pairs. Use this shape, with each person's own 4-digit PIN and the name they will type in the app:

```
{"PIN_ONE":"Painter A","PIN_TWO":"Painter B"}
```

Replace `PIN_ONE` and `PIN_TWO` with the PINs you chose. Keep the quotes, colons, commas, and braces exactly as shown.
6. Click **Save script properties**.

To remove someone, delete their PIN from that list and save. They will have to sign in again, and their old PIN will stop working.

To sign one person out of every phone without changing their PIN, follow the revoke steps in the README.

## 4. Deploy the web app

1. In the script editor, click **Deploy**.
2. Click **New deployment**.
3. Click the gear next to **Select type** and choose **Web app**.
4. Description: `Paint Tasks`.
5. **Execute as:** Me.
6. **Who has access:** Anyone.
7. Click **Deploy**.
8. Approve the permissions Google asks for. The script needs to read and update this sheet.
9. Copy the web app URL. Keep it private until the phone app is built.

If you change the script later, use **Deploy** → **Manage deployments** → edit the existing deployment → **New version** → **Deploy**. The URL stays the same.

## 5. Give the URL to whoever builds the phone page

The phone page is a static site. The builder sets two values when they publish it:

- the folder path for the site
- the web app URL from step 4

Those values are not stored in the public project files.

## 6. Try it on a phone

1. Open the phone page in Safari.
2. Type your name the same way it appears in the PIN list.
3. Tap your 4-digit PIN, then **Go**.
4. Tap a house, tap a task, tap a percent.

If the sheet was edited while the phone was open, the app asks you to refresh.

## What the script is allowed to change

On a house tab, only these cells on a task row:

- `% done`
- `Done date`
- `Notes`

Plus new rows on the `History` tab (the script creates that tab if it is missing).

It does not change Summary, How this works, _Lists, formatting, or the Who / Paint / Deadline columns. It does not add or delete task rows.

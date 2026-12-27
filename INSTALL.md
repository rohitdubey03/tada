# tada: install and set up

tada is a Chrome extension that finds jobs. It searches LinkedIn, about 210 company career pages (Greenhouse, Ashby, Lever, Workable), Arbeitnow (Europe, with its visa sponsorship filter), Relocate.me (roles with relocation help), the monthly Hacker News "Who is hiring" thread, Himalayas, Remotive, Remote OK, Jobicy, We Work Remotely, Working Nomads, Workable's job search and Remote Rocketship. LinkedIn can be turned off in Settings → Sources; the rest always run, and a site that keeps failing is skipped for that run. It runs at 12:00 and 20:00 every day while Chrome is open. Each role gets a score with a reason for every point, plus a status you can track. Results live in the extension's dashboard. You can also sync them to a Google Sheet.

Works on Windows, Mac and Linux, in Chrome or any Chromium browser (Edge, Brave).

## 1. Install (2 minutes, everyone)

1. Unzip `tada-extension.zip` into a folder you'll keep, for example `Documents\tada`. Don't delete it later: Chrome loads the extension from this folder.
2. In Chrome, go to `chrome://extensions`.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and choose the unzipped folder (the one that contains `manifest.json`).
5. Pin it: click the puzzle icon in the toolbar, then the pin next to **tada**.

You'll see a starter profile called "My search" already set up. Click the icon, then **Run now**. The first run looks back 7 days and takes about 20–30 minutes, because LinkedIn requests are spaced 3 seconds apart. You can close the popup; it keeps going in the background and sends a notification when it's done. Click **Open dashboard** to see roles as they come in.

To stop a run, click **Stop** in the popup or on the dashboard. Roles found so far stay, and the next run searches the time the stopped run didn't finish.

To update later, unzip the new version over the same folder, then click the reload arrow on the tada card in `chrome://extensions`. Your data stays.

## How statuses change

Every role starts as **New**. Two changes happen on their own:

- **Clicked**: opening a role from the dashboard (its title, by left-click, middle-click or right-click → new tab, or a LinkedIn/Greenhouse button in its details) moves it from New to Clicked.
- **Applied**: when a job site shows its "thank you for applying" page, or LinkedIn shows "Your application was sent", the role moves to Applied and you get a notification with an **Undo** button. This works on Greenhouse, Lever, Ashby, Workable, Workday, SmartRecruiters, iCIMS, BambooHR, Recruitee, Personio, Teamtailor and LinkedIn. It recognises the role best when you open it from the dashboard first. To do this, the extension reads pages on those sites (it never changes them). Turn it off in Settings → Automatic status.

- **Interview, assessment, offer, rejected**: turn on Settings → Automatic status → **Track replies from Gmail** and tada updates these from your inbox, with a notification and **Undo**. Anything it isn't sure about waits in an "emails to check" card on the dashboard. It checks unread mail every 15 minutes while Chrome is open and reads what's on screen while Gmail is open. Email never leaves your browser: tada keeps the sender and one sentence per job email, and it can't send, delete or change mail. It's off until you turn it on, and Chrome asks for your permission.

You can always set a status yourself from the status pill on the dashboard or the Status column in the Google Sheet.

## Getting more out of it

- **Fill with tada**: add your details in Settings → Applicant details and upload your resume. On Greenhouse, Lever, Ashby, Workable, SmartRecruiters, BambooHR, Recruitee, Personio and Teamtailor application pages, a "Fill with tada" button fills the form and attaches your resume. Sponsorship and work-permit questions are answered from the job's country. Green fields are filled; yellow ones need you. The button also appears when the form only shows up after you click Apply, and inside forms embedded on a company's own careers page. On any other site (Workday, a custom careers page), open the tada popup and press **Fill this page**. tada never submits. If you just updated tada, reload any application tab that was already open. tada never presses Submit. Workday isn't supported yet.
- **Shortlist fast**: press **Shortlist** on a role, or × to hide it. Every choice has an Undo. **Review** shows one role at a time: → shortlists, ← passes, ↓ leaves it for later. Filter the list down to 30 or fewer and **Shortlist all** takes the lot. On a job's own page, use the box in the corner, the tada popup, or `Alt+S` to shortlist and `Alt+X` to pass (change these at `chrome://extensions/shortcuts`).
- **Apply to your shortlist**: press **Apply** in the bar at the bottom of the dashboard, untick what you don't want and start. Each form opens already filled, with your resume. You check it and press Submit; tada marks the role as applied and opens the next one. It stops at your daily limit (Settings → Applying) and unticks companies you applied to recently. tada never presses Submit. LinkedIn Easy Apply roles are yours to do by hand.
- **Saved answers**: when you answer a question tada doesn't know, it offers to save the answer for later forms. Edit or remove them in Settings → Applying. ID numbers, date of birth, health, diversity, criminal record and visa questions are never saved.
- **Visa sponsors**: tada downloads the UK, Netherlands and US official sponsor registers about once a week. Roles in those countries from listed companies get a "visa sponsor" tag and points. A match means the company sponsors visas, not that the role will.
- **Insights tab**: reply and interview rates by kind of title, source, country and how fast you applied; how quickly companies reply; and which skills would open up more of your matches.
- **Posted today** view, and run notifications that say how many new roles were posted in the last day.
- **Daily digest on your phone**: Settings → Phone digest, on WhatsApp, Telegram or both. WhatsApp goes through CallMeBot, a free service for personal notifications: you message it once from your phone, it sends you a key, and you paste the key and your number into tada. Telegram uses a bot you create with @BotFather (2 minutes). You get one message a day with new strong matches, watchlist roles and follow-ups.

- **Triage with the keyboard** on the dashboard: `j`/`k` move, `Enter` opens details, `o` opens the listing, `s` shortlist, `a` applied, `x` not for me, `z` undo, `f` followed up, `w` watch the company, `/` search.
- **First run**: a new install opens a short welcome: your role (or your resume), where you'd work, then live results and a hands-on tour. Replay the tour with **Show me around** at the bottom of the dashboard. If you already use tada, nothing changes.
- **Straight to the employer**: LinkedIn roles you apply for on the company's site take you to the company's own page. If tada already knows the address, the role links there. If not, the role opens LinkedIn for a moment, tada reads the address from the Apply button, sends you on and remembers it. You need to be signed in to LinkedIn for that second case. Roles tagged **Easy Apply** stay on LinkedIn. Turn it off in Settings → Automatic status.
- **Visa roles**: a tab on the dashboard with open roles in the UK and Netherlands whose employers match the official sponsor registers. It opens on roles that fit your search keywords; **Similar too** adds the same kind of work, and **All** shows everything. **Save** adds one to your roles. The list is rebuilt a few times a day and is the same for everyone; tada only downloads it.
- **Visa check**: open a role abroad to see “Can you get a visa for this?”: whether the employer is on the official sponsor list, what the ad says, and whether the pay reaches the visa limit (UK, Germany, Netherlands). Set your age in Settings → Visa check for the lower limits. The limits are the 2027 ones where published, checked on 23 December 2026. It's guidance, not legal advice.
- **Your best route** (Insights): which country, or remote, gets you replies. It needs 30 applications that have had two weeks for an answer. A Country or Location column in your tracker counts too.
- **Closed roles**: when a role disappears from a company's own Greenhouse, Lever or Ashby board, tada marks it closed and hides it. For roles listed only on LinkedIn, it re-checks up to 20 per run. Roles you shortlisted or applied to stay visible with a “closed” label. Roles found only on other job sites can't be checked. “N closed, hidden” above the list shows them all.
- **Company logos**: the dashboard shows each company's logo when a job source includes one (LinkedIn, Remotive, Himalayas, Remote OK, Jobicy, Workable). Once a logo is seen, every role at that company uses it, including roles from company career pages. Otherwise you get a coloured initial. Logos load from those sites' image servers.
- **Watchlist**: open any role and press Watch this company (or add it in Settings → Watchlist). When a run finds a matching role there you get a notification straight away, whatever its score.
- **Roles like this**: paste a job description you loved in Settings → Roles like this, or press **More like this** (or `l`) on any role. tada keeps its skills and key phrases, can add a search profile for that kind of title, and gives similar roles up to 3 points, with the shared skills and phrases shown as the reason. Roles you shortlist or apply to count as liked too (up to 2 points; you can turn this off). They all show in the **Like your picks** view. It compares words only, so a role that describes the same work in very different words can be missed.
- **Follow-up reminders**: a role that stays at Applied for 7 days gets a "follow up" tag, shows in the Follow up view, and you get one notification a day. Click **Followed up** to reset it. Change the number of days in Settings → Automatic status.
- **Learning from past applications**: if your tracker has a Status column (Interview, Assessment, Rejected and so on), tada works out which companies and kinds of titles got you replies. It adds points for those, takes a point off for companies and title types that never replied, and shows the breakdown in Settings → Past applications.
- **Resume fit**: add your resume in Settings → Resume to see a fit % and the missing skills on each role.

## 2. Make it yours (Settings)

- **Where you live** (first section): tada guesses your country from your computer's time zone. Check it and add your city. It decides which remote roles count as open to you, and treats jobs in your own country as local (no visa needed, no penalty for the local language or work-permit wording).

Open **Settings** from the popup:

- **Search profiles**: role keywords, titles to skip, locations, work mode, seniority, salary floor, boost words, and which sources to search. Add as many profiles as you like (another role, another person). Copy the starter and edit it rather than starting blank.
- **Locations**: countries or cities, plus `Remote worldwide`, `Remote India` or `Remote Europe` for remote searches.
- **Past applications**: upload your application tracker (Excel or CSV with a Company column and a Role, Title or Position column). Roles you've applied to are skipped.
- **Schedule**: run times and time zone. If the computer was off at a run time, one catch-up run starts when Chrome opens.
- **Company boards**: add a company by its board slug (the part of the careers URL after `boards.greenhouse.io/`, `jobs.ashbyhq.com/`, `jobs.lever.co/` or `apply.workable.com/`). Click **Check all boards** once in a while; remove the ones that report errors.
- **Backup**: download everything to one file, and restore it on another computer.

About LinkedIn: the extension reads LinkedIn's public job pages without signing in. LinkedIn's terms don't allow automated access, and too many requests can get your network blocked for a while. Keep the delay at 3 seconds or more. You can turn LinkedIn off in Settings, and the extension stops LinkedIn for the rest of a run after 3 errors in a row.

## 3. Google Sheet (optional)

Everything above works without this. The sheet adds a shared, phone-friendly view, with Status and Notes edits syncing both ways after each run.

Google requires the extension's owner to register it once. Takes about 10 minutes:

1. Go to https://console.cloud.google.com, create a project called "tada".
2. **APIs & Services → Library**: enable **Google Sheets API**.
3. **APIs & Services → OAuth consent screen** (Google Auth Platform → Branding/Audience):
   - User type **External**, app name "tada", your email as support and developer contact.
   - Scopes: add `.../auth/drive.file` (lets the extension see only the sheets it creates).
   - Publishing status: leave it in **Testing**.
   - **Test users**: add the Google account email of each person who will use the sheet (yourself, each friend). Up to 100. Anyone not on this list gets "access blocked".
4. **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Application type **Chrome Extension**.
   - Item ID: `gncpoefckeoinffceodjomcgpnpgdmgk` (this ID is fixed by the extension's key, so it's the same on every computer).
   - Copy the client ID it shows (ends in `.apps.googleusercontent.com`).
5. Open `manifest.json` in the extension folder, replace `REPLACE_WITH_CLIENT_ID.apps.googleusercontent.com` with that client ID, save, and reload the extension in `chrome://extensions`. Send the edited folder (or just `manifest.json`) to the others.

Then each person: Settings → **Connect Google Sheet**. Chrome asks which Google account to use (Chrome must be signed in to a Google account) and shows a warning that the app isn't verified, which is expected in Testing mode: click **Continue**. A sheet called "tada results" appears in their Drive.

In Testing mode Google expires the sign-in every 7 days. If sync stops with a sign-in error, click **Sync now** in Settings and sign in again.

## If something goes wrong

- **No roles after a run**: open the dashboard's **Runs** tab. Each source shows how many listings it saw and any errors. If everything was filtered out, lower the min score or tick "show flagged".
- **"LinkedIn was too busy" or "sent an unreadable page"**: LinkedIn refuses a request now and then. tada tries each one again, up to three times, and the next run covers whatever is left. If you see many of these in every run, raise the LinkedIn delay to 5 seconds in Settings.
- **Runs not happening on schedule**: Chrome has to be running. On Windows, Chrome → Settings → System → "Continue running background apps when Google Chrome is closed" keeps it going after you close the window.

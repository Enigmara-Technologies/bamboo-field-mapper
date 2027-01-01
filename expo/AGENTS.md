# BST Field: releasing

- Android releases are built by `.github/workflows/android-release.yml` (manual run), signed with the key pinned in `expo/release-cert.sha256`; `android.versionCode` in `expo/app.json` is at least `versionCodeFor(version)` and `android.package` never changes. Why: phones accept an update only with the same key, package and a rising version code.

# BST Field: BST accounts

- Team sign-up (`team.ts`, `teamApi.ts`, `TeamRegister.tsx`) uses the BST project's `team-invitations` function with the admin's 64-character invitation token and shows BST's helper terms from `helper_terms_config`; farmer sign-up (`invite.ts`) shows the terms `field-invite` sends. Why: the two groups agree to different operators' terms.
- Badge and file vault (`account.ts`, `badge.ts`, `vault.ts`) go through `authed`/`helperPass` in `helperSession.ts` and keep nothing on the phone; vault deletes go through `ConfirmDelete`. Why: private data on shared phones.
- Printing is `printing.ts` (`printing.web.ts` in the browser build); new native modules stay behind `native.ts`. Why: a build without the module must show a message, not close.
- Never write a regular expression like `/[-:T]/` in app code: Tailwind reads `[a:b]` as a class and the native build fails. Why: it broke the build once.
- Helper incentive estimates are pure functions in `helper.ts` (`estimate`, `dashboardEstimate`): registered clumps times the server's rate, never a rate made up on the phone, always shown through `EstimateCard`/`EstimateBadge` with the approval and payment notes; recorded amounts stay exactly as the server sends them. Helper screens refresh through `useHelperFresh`. Why: user requirement; the estimate is the helpers' main encouragement.
- Everyone lands on the main menu (`RoleHome`, contents per role in `homeTiles` in `release.ts`); every page with a title bar renders `MenuAction`, and the recording screen has its own Menu button. Why: user requirement; people must always find the way back.
- Sign-in (`FarmerSheet`) asks for BST ID and name only and never for a role; a farmer's "who helped you" question is asked where land tools open (`RoleHome`, guard in `app/walk.tsx`). Why: one sign-in for every role.
- Registration answers for tribe and land are choices, not typed text (`MINDORO_TRIBES`, `whoMissing`, `registerBody` in `invite.ts`). Why: user requirement; clean data for BST.

# BST Field: BST admins

- Admin pages (`app/admin*.tsx`, `AdminParts.tsx`) render only inside `AdminGate`: the back office's own answer to `field-admin?view=me` for the signed-in account (`checkAdmin` in `helperSession.ts`), never a BST ID or a role kept on the phone. Answers live in screen state only (`useAdminLoad`, `useAdminPages`) and drop on sign-out, another person or a 403. Rules are pure functions in `admin.ts`. Why: private network data on shared phones.
- Admin phone alerts are `adminPush.ts` (`adminPush.web.ts` in the browser): permission is asked only after an admin taps Enable; the token is the native FCM one, kept in protected storage, removed when the account leaves (`setLeaveHook`), never logged. `expo/google-services.json` is added to the build by `app.config.js`; the Firebase service-account file never goes into this project. Why: BST's server sends through Firebase directly, and only opted-in admins may be reached.

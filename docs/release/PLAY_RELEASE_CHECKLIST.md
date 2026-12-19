# Google Play release checklist: Puzzle Fun! (kids app)

Status of each item: DONE (in this branch), TODO (Amit), or BLOCKER (must fix before a release build).
**[GUESS]** marks assumptions to confirm.

## 1. Blockers found in the code

- **BLOCKER: Expo package versions don't match.** `expo` is SDK 54, but `react-native` 0.79.5,
  `expo-router` 5.1 and most `expo-*` modules are SDK 53 versions. EAS builds will fail or crash.
  Fix: in `frontend/`, run `npx expo install --fix`, then `npx expo-doctor`, and test the app.
  SDK 54 targets Android 16 (API 36), which Google Play requires for new apps since 31 Aug 2026.
- **BLOCKER: production backend URL.** The app reads `EXPO_PUBLIC_BACKEND_URL`. Put the real HTTPS
  URL in `frontend/eas.json` (`production.env`). Without it, scores, packs and Learn content fail.
- **TODO: Family groups and COPPA (PR 2).** Groups store the child's first name with a player ID on
  the server and show it to other group members. Put the Parent Dashboard behind the parent gate, suggest
  nicknames on the welcome screen, add a "delete this group" option for parents, and consider getting
  legal advice on whether a formal parental consent step is needed.
- **TODO: Parent gate.** The Parent Dashboard (asks for a parent email) and "My Pictures" (opens the
  photo picker) are reachable by a child with one tap. Add a simple grown-up check (for example
  "hold for 3 seconds" or "type the number nine as digits") in front of them. Families Policy
  expects this for parent-only areas, links out of the app, and purchases.

## 2. Android release config (DONE in this branch)

- `frontend/app.json`
  - App name "Puzzle Fun!", slug `puzzle-fun-kids`, scheme `puzzlefun`.
  - `android.package`: `com.kids.puzzlefun` (chosen by Amit). It can never change after the
    first upload; if Play says it is already taken, pick another before the first upload.
  - `versionCode` 1; EAS auto-increments it on production builds.
  - Light mode only, new icon, adaptive icon and splash (the old splash image path pointed to a missing file).
  - Blocked permissions: storage/media, camera, microphone and `AD_ID`. Android uses the system photo
    picker for "My Pictures", which needs no permission (Play's photo/video permissions policy).
- `frontend/app/child/puzzle-gallery.tsx`: skips the photo permission prompt on Android, since the
  picker doesn't need it (and the permission is now blocked).
- `frontend/eas.json`: `development`, `preview` (APK for testing on phones) and `production`
  (AAB for Play) profiles, plus `submit` to the internal track as a draft.

### Build and upload
```bash
cd frontend
npm i -g eas-cli && eas login
eas init                                   # links the project to your Expo account
eas build -p android --profile preview     # APK to install on your own phone
eas build -p android --profile production  # AAB for Google Play
```
First upload: upload the AAB by hand in Play Console (Internal testing) and let Google create the
upload key ("Play App Signing"). After that, `eas submit -p android` can upload for you with a Google
service account key.

## 3. Play Console account and testing

- [ ] Developer account (one-time $25). A personal account needs identity verification.
- [ ] New **personal** accounts must run a **closed test with at least 12 testers for 14 days in a row**
      before they can apply for production. Plan this early (friends, school parents). An organisation
      account (needs a D-U-N-S number) skips this.
- [ ] Internal testing track first, then closed, then production.

## 4. Families Policy (target audience = children only)

- [ ] App content > Target audience: **5 and under, 6-8** **[GUESS]**. Do not tick 13+ unless you add a neutral age screen.
- [ ] No Android advertising ID or other device identifiers sent anywhere (AD_ID is blocked: DONE).
- [ ] No location, contacts, or precise device data collected (checked: the app collects none).
- [ ] Only use SDKs that are allowed in Families apps. Today the app uses Firebase JS SDK (analytics
      only runs on web), AsyncStorage and Expo modules: OK.
- [ ] Privacy policy URL in Play Console and a link inside the app (Parent area or welcome screen).
- [ ] Content is suitable for children: puzzle pictures, flags and facts reviewed by a grown-up.
- [ ] No chat or open text sharing. The child name is used on device only.
- [ ] Teacher Approved (optional, later).

## 5. Child-safe ads (only if you decide to show ads)

AdMob is not installed yet. If you add it:
- Use only SDKs on the **Families Self-Certified Ads SDK** list. Google AdMob is on it.
- Install `react-native-google-mobile-ads` (needs a development build, not Expo Go) and add its
  plugin with your AdMob Android app ID in `app.json`.
- Before the first ad request, set:
  ```ts
  mobileAds().setRequestConfiguration({
    maxAdContentRating: MaxAdContentRating.G,
    tagForChildDirectedTreatment: true,
    tagForUnderAgeOfConsent: true,
  });
  ```
  and request only non-personalised ads (`requestNonPersonalizedAdsOnly: true`).
- In the AdMob console: mark the app as "child-directed", turn off personalised ads, and block
  sensitive categories.
- Ad placement rules for kids: no ads during a puzzle, nothing that looks like game content, an easy
  close button, no rewarded ads that pressure kids. An interstitial after every 3rd completed puzzle
  is a reasonable start **[GUESS]**.
- Play Console > App content > Ads: answer "Yes, my app contains ads".
- Keep `AD_ID` blocked: child-directed AdMob doesn't need it.

Recommendation: launch v1 **without ads**. It makes review faster, and the closed test is a good time
to see whether kids come back before adding monetisation.

## 6. Data safety form (Play Console > App content)

Answers for the app as it is today **[check again if anything changes]**:
- Does the app collect or share user data? **Yes** (anonymous scores and usage events go to your server).
- Encrypted in transit? **Yes**, as long as the backend URL is HTTPS.
- Can users request deletion? **Yes** (by email, see privacy policy).
- Data types collected:
  - App activity > App interactions (puzzle events): collected, not shared, purpose Analytics and App functionality.
  - App activity > Other actions (scores): collected, not shared, purpose App functionality.
  - Device or other IDs: **No** (the random session ID lives only in app storage; declare it under
    App interactions, not as a device ID **[GUESS, re-read Google's definition before submitting]**).
  - Photos: **No** (they stay on the device, and on-device processing is not "collected").
  - Personal info > Name: **Yes** (child's first name or nickname, only for players in a family group; PR 2). Not shared with third parties, purpose App functionality, optional.
  - Personal info > Email address: **Yes** (parent email when creating a family group; PR 2). Not shared, purpose App functionality / Account management, optional.
  - App activity > Other actions also covers group game stats (level, stars, streak).
  - Shown to other group members on the leaderboard: that is in-app visibility, not "sharing" with a third party in Data safety terms **[GUESS, re-check Google's definitions]**.
- If you add AdMob: also declare what Google's SDK collects (see AdMob's data disclosure page).

## 7. Store listing

See `store-listing/README.md` for name, descriptions, category, and graphics.
Still TODO: phone and tablet screenshots, support email, privacy policy URL.

## 8. Other app content forms
- [ ] Content rating (IARC questionnaire): expect Everyone / PEGI 3.
- [ ] Government apps: No. Financial features: No. Health: No. News: No.
- [ ] App access: no login needed.
- [ ] Ads declaration (see section 5).

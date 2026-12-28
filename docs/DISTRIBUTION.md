# Distribution

Groki (formerly Grok Voice) is free on
[GitHub Releases](https://github.com/Gabo-Tech/grok-voice-android/releases/latest)
and at [groki.gabo.rocks](https://groki.gabo.rocks/). This page lists the
other places that take a free, open source Android app, the files each one
needs, and the steps that only the account owner can do.

Checked on 28 December 2026.

## What is ready

| Asset | Path | Notes |
| --- | --- | --- |
| Signed APK | `Groki-X.Y.Z.apk` on the latest GitHub release | arm64-v8a, Android 8 (API 26) and newer. Signed with the sideload key, certificate SHA-256 `fd400ffe61c9b18654bc40f567275e5a6e13bab8d311355f389f6e46458aafe9`. The in-app update check matches this file name (and the older `GrokVoice-X.Y.Z.apk`), so do not rename the APK asset without updating `src-tauri/src/updates.rs`. The first release after the ID change (0.1.80) has application ID `rocks.gabo.groki`; v0.1.79 and older use `ai.grokvoice.app`. |
| App icon | `fastlane/metadata/android/en-US/images/icon.png` | 1024 × 1024 PNG. Use the same file at 512 × 512 if a store asks for that size. |
| Feature graphic | `fastlane/metadata/android/en-US/images/featureGraphic.png` | 1024 × 500 PNG. Made for the name Groki. |
| Phone screenshots | `fastlane/metadata/android/en-US/images/phoneScreenshots/1.png` to `4.png` | 390 × 844. **Regenerate screenshot 2 from the renamed build.** It still reads "or ask Grok to remember something" in the Notes empty state. |
| Title, short description, full description | `fastlane/metadata/android/en-US/title.txt`, `short_description.txt`, `full_description.txt` | Short description is limited to 80 characters. The rename set the title to `Groki` and updated the full description, but both the short description (`Hey Grok voice assistant for Android, offline or with your own key`, checked by the release workflow) and the wake word "Hey Grok" still name Grok. |
| What's new | `fastlane/metadata/android/en-US/changelogs/<versionCode>.txt` | 1079 is 0.1.79 and 1080 is 0.1.80. Keep it under 500 characters. |
| Privacy policy | https://groki.gabo.rocks/privacy.html | Source: `docs/privacy.html`. Live after this pull request merges and the docs site deploys. Check that the URL returns HTTP 200 before you submit it to a store. |
| Source code | https://github.com/Gabo-Tech/grok-voice-android | MIT license. |
| Website | https://groki.gabo.rocks/ | |

## Decide before the first store upload

1. **The application ID.** The ID changed from `ai.grokvoice.app`
   to `rocks.gabo.groki`. The old ID matched another company's domain
   `grokvoice.app` (its "Grok Voice 3.0" speech service), and the
   [F-Droid inclusion policy](https://f-droid.org/en/docs/Inclusion_Policy/)
   says: "Any application with a duplicate android application ID matching
   another domain name will receive automatic rejection." `gabo.rocks` hosts
   this project's site, so `rocks.gabo.groki` is clean. Android treats the new
   ID as a new app: existing sideload installs do not update in place, so users
   install the new APK once. Changing the ID also moves the app's data folder
   for new installs; a backup file restores notes and settings.
2. **Finish the rename in the build.** Done on `main`: launcher label, app copy,
   listing title and full description, docs, and the APK asset name say Groki.
   Still open: the wake word and several Android strings say "Hey Grok", the
   Fastlane short description still says
   `Hey Grok voice assistant for Android, offline or with your own key`, and
   phone screenshot 2 still shows "ask Grok". A store rejects a listing whose
   name does not match what the device shows.
3. **Trademark.** "Grok" is a SpaceX Super Intelligence (xAI) mark. Its
   [brand guidelines](https://x.ai/legal/brand-guidelines) say not to use it in
   an app title for a product not made by them. Groki does not contain the mark
   as a word mark, but keep the listing text clear that the app is independent
   and not made by xAI. The optional xAI cloud voice may still be named as one.
4. **Android developer verification.** From 30 September 2026, certified Android
   phones in Brazil, Indonesia, Singapore, and Thailand check that the app's
   developer is verified. The check is planned worldwide in 2027. A developer
   must register the package name with Google, even for apps outside Google
   Play. See [Android developer verification](https://developer.android.com/developer-verification).
5. **Store terms.** Each store makes the account owner accept its developer
   agreement and verify an email address (some also a phone number, ID, or bank
   document). That is the account owner's step.

## Free stores

| Store | Cost | Account | Status |
| --- | --- | --- | --- |
| Obtainium and other APK updaters | None | None | Already works. Users add the GitHub Releases URL. |
| F-Droid | None | GitLab account (connected) | Fork created: [gaby19971029/fdroiddata](https://gitlab.com/gaby19971029/fdroiddata). Recipe is ready for `rocks.gabo.groki` in [FDROID.md](FDROID.md); the merge request waits for the first release with the new application ID. |
| Uptodown | None | Account at [uptodown.dev](https://uptodown.dev/) (Google sign-in or organization name, email, password; confirm by email) | Developer account `Gabo Tech` exists (email confirmed). No app uploaded yet. |
| APKPure | None | Account at [developer.apkpure.com](https://developer.apkpure.com/) | Developer account `Gabo Tech` exists (email verified). No app uploaded yet. Wants a privacy policy URL. |
| Huawei AppGallery | None | HUAWEI ID with verified developer identity (ID document plus bank document) | Open. |
| Samsung Galaxy Store | None | Samsung account, then Seller Portal at [seller.samsungapps.com](https://seller.samsungapps.com/) | Open. No sign-up or yearly fee. |

### F-Droid

The fork is ready at [gaby19971029/fdroiddata](https://gitlab.com/gaby19971029/fdroiddata). The merge request is not open: no release with the new application ID `rocks.gabo.groki` exists yet, and the wake word and short description still say "Hey Grok" (item 2).

1. After the Groki release with the new ID exists, add `metadata/rocks.gabo.groki.yml` and `srclibs/sherpa-onnx.yml` on a branch of the fork, with `commit`, version, and `CurrentVersion` from that release. The recipe, the fields to change, and the policy notes are in [FDROID.md](FDROID.md).
2. Open the merge request against `fdroid/fdroiddata` `master`: title `New app: Groki`, label `New App`, template filled. F-Droid CI lints and builds it there.
3. The recipe is not yet tested on their server. The 6-month rule is a risk: the repo is public only since 3 November 2026.
4. After merge, `UpdateCheckMode: Tags` builds each new `v*` tag.

### Uptodown

1. Sign in at [uptodown.dev](https://uptodown.dev/) with the `Gabo Tech` developer account.
2. **Apps → Add new app**. Choose Android and upload the signed APK, or paste
   its direct download URL.
3. Fill the listing from the Fastlane files. Category: Tools or Productivity.
4. Submit for review.

### APKPure

1. Sign in at [developer.apkpure.com](https://developer.apkpure.com/) with the `Gabo Tech` developer account.
2. Create the app and upload the signed APK.
3. Fill: type, category, icon, content rating, privacy policy URL
   (https://groki.gabo.rocks/privacy.html), short and full description,
   screenshots, feature graphic, and What's new.
4. Submit. APKPure reviews each APK by hand.

### Huawei AppGallery

1. Sign in with the HUAWEI ID, open AppGallery Connect, and finish identity
   verification as an individual developer. It takes 1–2 working days and needs
   an ID document plus a bank document.
2. **My apps → New app**. Category: App, not Game. This choice cannot change
   later.
3. Upload the APK. The package name must equal the app ID in the listing.
4. Set countries, free price, privacy policy URL, screenshots, icon, and the
   description. Add the privacy policy URL; it is required outside mainland
   China.
5. Submit for review. AppGallery rejects names that reuse another app's
   trademark or an existing app's name.

### Samsung Galaxy Store

1. Sign in at [seller.samsungapps.com](https://seller.samsungapps.com/) with the
   Samsung account and complete seller registration.
2. **Add app → Galaxy Store**. Upload the APK (or an AAB).
3. Fill the binary, country and price (Free), and listing tabs. Attach the
   privacy policy URL and the screenshots. Say that the app does not use Google
   Mobile Services.
4. Submit. Samsung reviews every new app.

## Paid or closed

| Store | Status |
| --- | --- |
| Google Play | US$25 one-time fee. A new personal account must also run a closed test with 12 testers for 14 days. Play wants an AAB, not an APK. |
| Aptoide | Free only for free apps that are already on Google Play. Any other app needs a paid subscription, including the ownership review. |
| Amazon Appstore | Closed. Amazon stopped taking new Android phone apps on 20 February 2025 and shut the Android store on 20 August 2025. It stays on Fire tablets and Fire TV. |
| IzzyOnDroid | Likely refused. Its policy rejects apps that integrate LLM services or were written with LLM tools, and it usually caps an APK at 30 MB. |

## Copy-paste answers for store forms

- **App name:** Groki
- **Category:** Tools (Productivity is also accepted in most stores)
- **Price:** Free. No ads. No in-app purchases.
- **Content rating:** Everyone / PEGI 3. The app has no violence, gambling,
  adult content, or user-generated content feed.
- **Data collected by the developer:** None. Data stays on the device. Optional
  cloud voice sends speech only when the user adds their own key and chooses it.
  Point to the privacy policy.
- **Account required:** No.
- **Ads:** No.
- **Minimum Android:** 8.0 (API 26), arm64-v8a.
- **Support:** https://github.com/Gabo-Tech/grok-voice-android/issues
- **Website:** https://groki.gabo.rocks/
- **Privacy policy:** https://groki.gabo.rocks/privacy.html
- **Source code:** https://github.com/Gabo-Tech/grok-voice-android

## After the first listing

- Upload each new `Groki-X.Y.Z.apk` to every store. The signing key does not change, so updates install over the old app that has the same application ID. The first release with `rocks.gabo.groki` is a new app ID: tell sideload users to install it once over the old app or after removing it, and to keep a backup file.
- Update `fastlane/metadata/android/en-US/changelogs/<versionCode>.txt` in the
  release commit; F-Droid and the Fastlane-based stores read it.
- Keep the feature graphic and screenshots free of the old name.

# BST Field: releasing

- Android releases are built by `.github/workflows/android-release.yml` (manual run), signed with the key pinned in `expo/release-cert.sha256`; `android.versionCode` in `expo/app.json` is at least `versionCodeFor(version)` and `android.package` never changes. Why: phones accept an update only with the same key, package and a rising version code.

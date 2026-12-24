# LABRINTH for Android

A small Android app that opens the live LABRINTH site full screen (a Trusted Web Activity). It uses the phone's browser engine, so pages, login and data are the same as on the web, and web changes show up in the app without a new APK. It needs an internet connection.

## Build

Needs JDK 17 or newer and the Android SDK (`ANDROID_HOME` set).

1. Put `labrinth-release.jks` and `keystore.properties` in this folder. Both are ignored by git. Keep them private and backed up: updates must be signed with the same key.
2. Run `./gradlew assembleRelease`.
3. The APK is at `app/build/outputs/apk/release/app-release.apk`.

For each new release, raise `versionCode` and `versionName` in `app/build.gradle`.

## Changing the domain

Set `webHost` in `gradle.properties` and rebuild. The new domain must also serve `/.well-known/assetlinks.json`.

## If a browser address bar shows at the top

The phone could not match the app to the site. Check that `https://<webHost>/.well-known/assetlinks.json` opens without a login and holds the SHA-256 fingerprint of the signing key. If the app is published on Google Play, add the Play app signing fingerprint to that file as well.

# Rewind Android attribution record

The owner authorized distribution of the approved [Rewind branding](assets/branding/README.md) with Rewind. Keep the project's MIT license for first-party code and preserve component terms. No new license applies to the logo, demo music or promotional assets. The historical enclosure and click were replaced with independently generated materials in the current source. A replacement does not retroactively establish provenance for older binaries.

## Reproducing the current materials

The [material generator](tools/generate-materials.cjs) creates the satin texture and click without external samples. Run `node tools/generate-materials.cjs --check` with Node 24 to compare their bytes. Omit the flag to regenerate them.

Run `node tools/export-attributions.cjs` at the project root. For v1.3.0 the current supplement is `.expo/attributions/Rewind-v1.3.0-NOTICES.txt`. The release workflow attaches it as **Rewind-NOTICES.txt** next to the APK and checksum. Until promotion use the [source notices](src/legal/THIRD_PARTY_NOTICES.js) for this candidate. Older downloads have different contents.

## Runtime evidence

Scope is the local arm64 release variant reviewed for Beyond the Wheel. The [offline notices](src/legal/THIRD_PARTY_NOTICES.js) contain 62 entries. All 141 external Gradle artifact records (138 distinct coordinates) from the release classpath are represented, including pre-shrink dependencies. Both production exports and the locally built Android arm64 APK contain all 62 complete notice bodies. Open Settings → Third-party notices to read them. Some notices cover code present in upstream source releases that may have been optimized away.

The table accounts for the 23 shared libraries. Names omit the lib prefix and .so suffix.

| Libraries | Attribution and basis |
| --- | --- |
| appmodules, reactnative, jsi, react_codegen_rngesturehandler_codegen, react_codegen_safeareacontext, gesturehandler, reanimated, worklets | App glue and MIT upstream RN 0.88.2, Gesture Handler, Safe Area, Reanimated and Worklets. [Native version catalog](https://github.com/facebook/react-native/blob/v0.88.2/packages/react-native/gradle/libs.versions.toml) and package licenses. Include Boost 1.83, double-conversion 1.1.6, fast_float 8.0.0, gflags 2.2.0, glog 0.3.5, fmt 12.1.0, Folly 2024.11.18.00 and Yoga notices. |
| fbjni | fbjni 0.7.0, Apache 2.0. Preserve the common license and applicable notices. |
| hermestooling, hermesvm | [Hermes 260318099.0.5](https://github.com/facebook/hermes/tree/hermes-v260318099.0.5/external), MIT. Included tagged LLVH and support attribution, Regex libc++ terms, AsmJit, ICU declaration notices, ZIP dedication, Lucent dtoa, Dragonbox Boost option and fast_float MIT. No inference that every upstream tool or benchmark ships. |
| c++_shared | Packaged ELF build ID 6783a7f3a0d9c67c55a74cadc441ed55aaa493da matches NDK 27.1.12297006 arm64 libc++. Copied the C++ section of the installed LLVM toolchain NOTICE including LLVM exceptions and legacy terms. Whole files differ, so this is a build-ID match. |
| expo-modules-core, expo-modules-jsi, expo-modules-v2, expo-modules-worklets, expo-sqlite | Expo and modules-v2 MIT entries. APK contains SQLite 3.53.3, matching the installed expo-sqlite amalgamation and its public-domain dedication. No SQLCipher build was selected. |
| gifimage, imagepipeline, native-filters, native-imagetranscoder, static-webp | [Fresco 3.7.0 pins](https://github.com/facebook/fresco/blob/v3.7.0/gradle.properties) and native makefiles. MIT, GIFLIB 5.2.1 COPYING, libpng 1.6.37, WebP 1.3.2 BSD and PATENTS, libjpeg-turbo 2.1.5.1 license and IJG README. JPEG version also occurs in the binary. Retain the Independent JPEG Group acknowledgment in recipient documentation. |
| zstd-kmp | Square 0.4.0 Apache 2.0. [Android CMake](https://github.com/square/okio-zstd/blob/parent-0.4.0/zstd-kmp/src/androidMain/CMakeLists.txt) links [Zstandard revision 1dbc2e0](https://github.com/facebook/zstd/blob/1dbc2e09084e843f6c0dcc2d0791610015c50979/LICENSE) statically. Included its BSD terms. The separate desktop JNI header directory is absent from Android include paths. |

## Distribution actions

- Retain upstream copyright, licenses, applicable NOTICE files and modification statements. Include the offline entries with the installed application and source. Keep Apache Commons Codec and IO notices. This software is based in part on the work of the Independent JPEG Group.
- OkHttp 4.12.0 includes MPL 2.0 Public Suffix List data. The [source list](https://raw.githubusercontent.com/square/okhttp/parent-4.12.0/okhttp/src/test/resources/okhttp3/internal/publicsuffix/public_suffix_list.dat) is available at no charge under [MPL 2.0](https://www.mozilla.org/en-US/MPL/2.0/). Keep recipients informed of this source location and keep a matching copy available if the link changes. The APK gzip resource matched OkHttp byte for byte. Sorting the editable source into 9,499 normal and 8 exception rules reproduced both decoded blocks. Source SHA-256 e8b273972eb5a70e888bd3e7d7c5b9b04e600a59d69def9136a74d70ae6fcdd3.
- Before promoting any APK, compare its actual bundle, every ABI and dependency change against the inventory. Preserve this source link and the MPL text in recipient notices. Make any modified covered source available under the same license. Keep the [phone and package checks](docs/release-1.3.0.md) with the candidate.

## Earlier releases — provisional only

The export tool also prepares **unverified** drafts for v1.0.0, v1.1.0, v1.2.0 and v1.2.1 from the corresponding public dependency pins. They omit the current native inventory. Do not attach these drafts to releases.

The four published APKs matched their GitHub SHA-256 digests. Each used the same signing certificate, included 23 shared libraries per ABI across four ABIs and contained the same OkHttp suffix resource as the current build. The v1.0.0 download reports Android version name 0.1.0. The other version names match their tags. These checks do not establish complete native component or license equivalence.

The old enclosure and click lack documented redistribution rights. Resolve their provenance and verify each historical binary, including native versions and applicable notices, before distributing corrections. Consider withdrawal of affected downloads if rights cannot be established. No historical asset is relicensed by this record.

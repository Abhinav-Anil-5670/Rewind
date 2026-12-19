# Contributing to Rewind

Feedback is welcome, especially from people using Rewind on different Android devices. The project has no open-source license yet. Public visibility does not grant unrestricted permission to modify or redistribute the software. Please discuss proposed code contributions and agree on permission and terms with the maintainer before starting work or opening a pull request.

## Start with an issue

[Search existing issues](https://github.com/Abhinav-Anil-5670/Rewind/issues) first. If you find the same problem, add the device, version and steps that helped you reproduce it. Otherwise, [choose a bug report or feature request](https://github.com/Abhinav-Anil-5670/Rewind/issues/new/choose).

- For bugs, include the app version, Android build, device, installation source and the shortest reliable reproduction. Describe what happened and what you expected.
- For ideas, describe the listening situation and how you would use the feature. Mention how it might work with the wheel alone. Suggestions help set priorities but do not guarantee implementation.
- Issues are public. Use fictional track names and generated audio when reproducing a problem. Remove account names, file paths, notifications, artwork, lyrics and identifiers from examples, screenshots and logs. Never post private media, credentials or signing files.

## Working on an agreed change

Follow the [development guide](docs/development.md) for Node 24, `npm ci`, local startup, native builds and optional lyrics configuration. No access to the release project or its signing keys is needed.

1. Keep the change focused on the agreed issue. Follow the existing JavaScript style, two-space indentation, single quotes and named functions. Reuse the current screen, store and module boundaries. Avoid incidental formatting and dependency churn.
2. Add a regression test for a bug. Use synthetic data and deterministic network or player responses. For database changes, test upgrades with existing data as well as new libraries.
3. Run `npm run lint` and `npm test`. For interface changes, try wheel-only and touch navigation, all three finishes and larger text on a compact screen.
4. For Kotlin, Swift, module registration or native dependency changes, rebuild the affected platform. Check autolinking and test on an installed build. State which devices and scenarios you could verify. Expo Go cannot exercise custom native modules.
5. Link the issue, explain the user-visible effect and list tests, remaining gaps and regression risks. Include sanitized before-and-after images for visual changes. Review the staged diff for private data, generated projects, builds and local environment files.

Keep release credentials, application identifiers and workflow changes out of unrelated pull requests.

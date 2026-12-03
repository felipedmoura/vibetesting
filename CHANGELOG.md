# Changelog

All notable changes to this project are documented in this file. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project adheres to
[Semantic Versioning](https://semver.org/).

## [0.2.0](https://github.com/felipedmoura/vibetesting/compare/v0.1.0...v0.2.0) (2026-12-03)


### Features

* add assertion steps with expected and found values ([149f216](https://github.com/felipedmoura/vibetesting/commit/149f21604c478edf9f2dcdb0ee416b30f45e3b6b))
* **ai:** add Anthropic, OpenAI-compatible and Ollama adapters and draft review ([42bd6fe](https://github.com/felipedmoura/vibetesting/commit/42bd6fec62bda980315db969f534606d7bf275d9))
* **ai:** add provider interface, DSL reference, draft validation and repair loop ([eb0f8d4](https://github.com/felipedmoura/vibetesting/commit/eb0f8d465036ab987bc4d363995e38589d3a3ab7))
* archive projects, environments and recordings ([1829cd4](https://github.com/felipedmoura/vibetesting/commit/1829cd44220e473d7a5aecccd117e7ded3e95413))
* breadcrumbs, search, filters, tooltips, archive controls and tabs ([4881647](https://github.com/felipedmoura/vibetesting/commit/4881647b9dcc527ab1eeb9aa0c4bd59e47834efa))
* **contracts:** add RPC protocol, enums and validated schemas ([48225b5](https://github.com/felipedmoura/vibetesting/commit/48225b523f4067475b783939cadebdb48edfac75))
* **desktop:** add AI test builder panel and AI settings ([05d9432](https://github.com/felipedmoura/vibetesting/commit/05d94328082fecce1bfc97c67a8d45d240c5f8d9))
* **desktop:** add React UI for projects, environments, variables, browser and settings in en/pt/es/fr ([08a19d7](https://github.com/felipedmoura/vibetesting/commit/08a19d7ac587a204dbd3419988d7664592b1da0c))
* **desktop:** add recordings screen with recorder, workflow list and runs ([e11f264](https://github.com/felipedmoura/vibetesting/commit/e11f2645ba84af4a6cd24877609bbeb9a39ef323))
* **desktop:** add step editor for recorded workflows ([a09e77e](https://github.com/felipedmoura/vibetesting/commit/a09e77e4083c49040837c6bebd6ab7611c9f3f1f))
* **desktop:** add Tauri shell with engine supervisor, IPC allowlist and keychain secrets ([4f63fa6](https://github.com/felipedmoura/vibetesting/commit/4f63fa6a4cb98f4b5bfef24651b05a7accc0f681))
* **desktop:** auto-read form fields with identifiers, save variables from steps, fragile tooltip ([4e4f4c3](https://github.com/felipedmoura/vibetesting/commit/4e4f4c3b565c9c9a4adf0862b0fb6206ecec316c))
* **desktop:** cache and prefetch page reads, create missing variables while reviewing a recording ([e568929](https://github.com/felipedmoura/vibetesting/commit/e5689290c3d7a3c6054ca195435faea08ac0abb4))
* **desktop:** choose navigation restriction when creating a project ([ef69eb3](https://github.com/felipedmoura/vibetesting/commit/ef69eb3330cf5067dd8b8e0020b376cd69ed7b82))
* **desktop:** drag and drop step ordering and hand-written locators in the step editor ([531ae4a](https://github.com/felipedmoura/vibetesting/commit/531ae4afa0aebf0f9091dbcbcd634de882cca751))
* **desktop:** edit-environment shortcut in the blocked navigation notice ([87b5904](https://github.com/felipedmoura/vibetesting/commit/87b59046d7d24ab9ee77be1c142d8b19f16dc8b7))
* **desktop:** form masks, limits, tips and run-history filters ([53da597](https://github.com/felipedmoura/vibetesting/commit/53da597d4014cc075e552ce874aacd48cd075e2d))
* **desktop:** match typed values with environment variables ([dc44e7b](https://github.com/felipedmoura/vibetesting/commit/dc44e7bbe8ae3a977c02815a79affa067135f48c))
* **desktop:** show the page screenshot with numbered frames over each form field ([a039d4b](https://github.com/felipedmoura/vibetesting/commit/a039d4bfeab2e8800954cd5db76f5fdd26becb7b))
* **engine:** add AI settings, draft generation and page listing ([724c737](https://github.com/felipedmoura/vibetesting/commit/724c737a7d1f403d509b4fb21f69c28b72c323d5))
* **engine:** add JSON-RPC sidecar with project, environment, settings and browser services ([1b20afc](https://github.com/felipedmoura/vibetesting/commit/1b20afca10ca7a6d2d4780bc1b2e0e52ec3f8b1c))
* **engine:** add recorder service with semantic locator capture ([29b13a1](https://github.com/felipedmoura/vibetesting/commit/29b13a18340eba2fa3757f8666add21d9f6fe732))
* **engine:** add workflow runs with secrets fetched from the shell ([b846381](https://github.com/felipedmoura/vibetesting/commit/b846381cb14bcc7fcb14bce91530d1d18f0352fc))
* **engine:** add workflow service and workflows RPC methods ([ee85f1b](https://github.com/felipedmoura/vibetesting/commit/ee85f1ba5f8f21c0aca47f881819159f75051086))
* **execution:** add step executor and workflow runner ([0d4d961](https://github.com/felipedmoura/vibetesting/commit/0d4d961c47f10bb4c0b5a9479a44e37ddeaae3cb))
* explain blocked navigation and let it be turned off per environment ([35539fb](https://github.com/felipedmoura/vibetesting/commit/35539fb7cfbf105874ba4c1d2c855d4d91cbba4c))
* export a workflow as a Playwright test ([53a8875](https://github.com/felipedmoura/vibetesting/commit/53a887558c38ee1354856c859cd7bb20c32ff43f))
* folder tree, drag and drop and move-to control for recordings ([14b4337](https://github.com/felipedmoura/vibetesting/commit/14b43374396dc6492f7a60b8cb8be6ac879ab8b6))
* follow tabs opened by the page (switchTab step) and fix popups hanging behind the navigation guard ([ab56746](https://github.com/felipedmoura/vibetesting/commit/ab56746ad180896d4ae58b7672c04f0b6c58515f))
* keep a screenshot of each recorded step ([db6a60e](https://github.com/felipedmoura/vibetesting/commit/db6a60e69df46a63fcc29faf664701e945eb241e))
* keep the last reading of every page and refresh it on each run ([c59632c](https://github.com/felipedmoura/vibetesting/commit/c59632c6afac0138d6d0fe215c25ff9465994f00))
* nested folders for recordings (engine) ([14ad94e](https://github.com/felipedmoura/vibetesting/commit/14ad94e584c791e62e1abc581cbb05cf8adc436e))
* read a page's form fields and attach variables to them ([e2192e9](https://github.com/felipedmoura/vibetesting/commit/e2192e9d68bf4ef5a564b3545ba0a407a8b36717))
* record and replay actions inside iframes ([4561091](https://github.com/felipedmoura/vibetesting/commit/4561091f8261421e161eb9b42bac395a7ea59cf6))
* record network requests per run, add a failed-request check and HTML reports ([84fa2f4](https://github.com/felipedmoura/vibetesting/commit/84fa2f475c9d369b0a3200df41557a719f9bcc4f))
* run a workflow once per row of a dataset ([99c1348](https://github.com/felipedmoura/vibetesting/commit/99c134865768b00c721f886d2e741efc7dca745f))
* run workflows from a terminal for CI ([cda2a8f](https://github.com/felipedmoura/vibetesting/commit/cda2a8f47f9785797f00bab71ccaed6a18ff7a32))
* step graph view with a list alternative ([5d04167](https://github.com/felipedmoura/vibetesting/commit/5d0416714d8096766c018e40b324bfc386e868b5))
* **storage:** add node:sqlite database, migrations and repositories ([a1a3755](https://github.com/felipedmoura/vibetesting/commit/a1a375591fb9ef972c5b81b460d122eb96063311))
* **storage:** add workflow, version and run persistence ([611b158](https://github.com/felipedmoura/vibetesting/commit/611b158f43e6e62e2e48564824bd691a463a7467))
* **workflow-schema:** add workflow DSL v1 schemas ([022acee](https://github.com/felipedmoura/vibetesting/commit/022acee46182829296948a9f37a5a6a8dbcf664d))


### Bug Fixes

* **desktop:** close the session from the environment card and show readable shortcuts ([694f748](https://github.com/felipedmoura/vibetesting/commit/694f748e36c47a872a66b24760ef2c8f1ffa89f4))
* **desktop:** keep the blocked navigation notice until dismissed or a new session starts ([2cf3ddd](https://github.com/felipedmoura/vibetesting/commit/2cf3dddcfbdf3f9d0b5593ae39195b423efe88c5))
* **desktop:** load React Flow under the frozen Object.prototype ([1eed4ea](https://github.com/felipedmoura/vibetesting/commit/1eed4ea7526570ddb49da8ca56a82e847aca6644))
* **desktop:** share the in-flight page read so StrictMode does not trigger browser busy ([3109256](https://github.com/felipedmoura/vibetesting/commit/31092569de29a73a36fbe762d6d8222cde72a6a5))
* **desktop:** show ARIA roles and assertion outcomes in the interface language ([4bb770b](https://github.com/felipedmoura/vibetesting/commit/4bb770b134242a8e6ea7aaa91a796f1ed7968fee))
* **engine:** add missing browser:install script ([9f7c633](https://github.com/felipedmoura/vibetesting/commit/9f7c633b7675ec989fef6024ac2d72d086257396))
* **engine:** do not record the browser error page as a step ([129e291](https://github.com/felipedmoura/vibetesting/commit/129e2917e8c68b5d66d503ead5da745d793acbe7))
* **engine:** remove run screenshots when their workflow, environment or project is deleted ([b57bea8](https://github.com/felipedmoura/vibetesting/commit/b57bea842bfd95c72cb20613827cdc039eb54034))

## [Unreleased]

### Added

- Desktop app built with Tauri 2, React 19 and a Node engine sidecar over stdio JSON-RPC.
- Projects, environments, variables and secrets stored in the OS keychain.
- Dedicated, isolated Chromium with a per-environment navigation allowlist.
- Recorder with semantic locators, editable workflows and replay.
- AI Test Builder with OpenAI-compatible, Anthropic and local providers.
- Assertions, network capture, screenshots and downloadable HTML reports.
- Data-driven runs over datasets and workflow folders.
- Playwright export and a terminal runner for CI.
- Interface in English, Portuguese, Spanish and French.

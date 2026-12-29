<h1 align="center">Build a resume with GResume</h1>

<p align="center">An open-source resume builder and job tracker. Keep a copy of the resume you sent with each application.</p>

<p align="center">
  <strong><a href="https://www.506resume.cc/workspace">Try GResume</a></strong> ·
  <strong><a href="#self-host-with-supabase">Self-host</a></strong> ·
  <a href="https://www.506resume.cc/resume-writing">Guide</a>
</p>

<p align="center">
  <a href="https://www.506resume.cc/workspace"><img src="./docs/assets/readme/hero.svg" alt="One base resume branches into job-specific copies, fixed links and an interview tracker" width="500"></a>
</p>

<p align="center">
  <sub>
    <strong>English</strong> ·
    <a href="./README.md">简体中文</a>
  </sub>
</p>

## Quick start

In the [workspace](https://www.506resume.cc/workspace), choose **从示例开始** (Start from an example). Replace the first project with your own and export a PDF. You can do this without an account. The app and linked guides are in Chinese.

## What you can do with GResume

[Edit](#preview-page-breaks) · [Check](#check-your-resume-against-a-job-description) · [Tailor](#tailor-a-copy-for-each-job) · [AI](#rewrite-a-project-description-with-ai) · [Share](#get-feedback-and-share-a-fixed-version) · [Track](#track-applications-and-interviews)

### Preview page breaks

Paste an old resume or import a PDF or DOCX file with extractable text. Switch from two columns to one and see which lines move to the next page. Export a PDF or a Word-compatible `.doc` file. [Browse templates](https://www.506resume.cc/resume-templates) · [See examples](https://www.506resume.cc/resume-examples)

<p align="center">
  <picture>
    <source media="(max-width: 600px)" srcset="./docs/assets/readme/screenshots/editor-mobile.webp">
    <img src="./docs/assets/readme/screenshots/editor.webp" alt="Live preview of a front-end internship resume in the illustrated sticker template" width="520">
  </picture>
</p>

### Check your resume against a job description

A job asks for “automated testing.” Your resume says you wrote a script that submits an empty form and checks the error messages. The keyword checker flags the missing phrase. Read the highlighted sentence to see whether you left out a skill or described it in different words. [Compare keywords](https://www.506resume.cc/jd-match) · [Check dates and contact details](https://www.506resume.cc/resume-checker)

<p align="center">
  <picture>
    <source media="(max-width: 600px)" srcset="./docs/assets/readme/screenshots/jd-match-mobile.webp">
    <img src="./docs/assets/readme/screenshots/jd-match.webp" alt="The checker finds React and component library but misses automated testing in the sample resume" width="520">
  </picture>
</p>

### Tailor a copy for each job

For a front-end role, describe how you built a signup form. For a testing role, explain how you reproduced a bug in that same form. Sign in, choose **按岗位改写** (Tailor to a job) and paste the job description. Edit the new copy without changing the original. You can compare and restore earlier versions.

<p align="center">
  <picture>
    <source media="(max-width: 600px)" srcset="./docs/assets/readme/screenshots/dashboard-mobile.webp">
    <img src="./docs/assets/readme/screenshots/dashboard.webp" alt="The workspace lists separate local resumes for a front-end internship and a developer role" width="520">
  </picture>
</p>

### Rewrite a project description with AI

What changed when you “improved the signup form”? In this example, the applicant explains that the form now shows errors under each field and jumps to the first invalid entry. Sign in to give the assistant your resume, a job description or project notes from your career profile. Review the proposed edits before the assistant applies them.

<p align="center">
  <picture>
    <source media="(max-width: 600px)" srcset="./docs/assets/readme/screenshots/assistant-workspace-mobile.webp">
    <img src="./docs/assets/readme/screenshots/assistant-workspace.webp" alt="An applicant explains how a campus event registration form handles errors in a sample chat" width="520">
  </picture>
</p>

### Get feedback and share a fixed version

Sign in and choose **请人审阅** (Request feedback) so a friend can comment on specific passages. You can also invite them to edit with you. A review link can follow your latest cloud save. For a recruiter, choose **正式投递** (Job application) to pin the link to one version. Later edits stay out of that link.

<p align="center">
  <picture>
    <source media="(max-width: 600px)" srcset="./docs/assets/readme/screenshots/share-mobile.webp">
    <img src="./docs/assets/readme/screenshots/share.webp" alt="Creating a fixed application link with controls for contact details and comments" width="520">
  </picture>
</p>

### Track applications and interviews

- Sign in and record when and where you applied in **求职跟进** (Job tracker). Attach a saved version or upload the file you sent. Exporting a resume or creating a link won’t log an application.
- Before an interview, open the job to review the resume you attached. Afterward, record the feedback and the date of the next round.

## Self-host with Supabase

Use Node.js 24 and pnpm 10.33.3. Start Docker and make sure ports `5173`, `54321` and `54322` are free. Keep local development services off the public internet. The project dependencies include the Supabase CLI.

For a **new installation**, start with a fresh clone. The repository has no default backend.

```bash
git clone https://github.com/506-FETL/resume.git
cd resume
pnpm install --frozen-lockfile
```

For frontend-only work, use `pnpm --filter granular-resume install --frozen-lockfile` instead. Local Office previews need the full install because `server/experience-file-view` manages the rendering engine and Chinese fonts separately.

If your Supabase project already has the templates installed, skip `pnpm self-host`. Copy [`.env.example`](./.env.example) to `.env.local`, enter your project URL and publishable key, then run the development server command below.

For a fresh local database, leave the environment file to `pnpm self-host`. It starts Supabase locally, applies the migrations and installs two templates. It verifies that the app can read both templates before writing `.env.local`. It stops if the file already contains different settings.

```bash
pnpm self-host
pnpm dev --host 127.0.0.1
```

Open [My resumes](http://127.0.0.1:5173/resume). Choose **创建简历** (Create resume), then **新建空白简历** (Blank resume). Try **简约单栏** (Single column) or **青色标题** (Teal headings). Local editing, saving and export work without a model API key. Accounts, sharing and AI require additional setup.

[Self-hosting guide](./docs/self-hosting.md) · [Verify offline editing and export](./docs/self-hosting.md#核对实际结果) · [Use your own Supabase project](./docs/self-hosting.md#在自管的空项目发布基础模板)

## Community and support

Report bugs or suggest features in [GitHub Issues](https://github.com/506-FETL/resume/issues). Include steps to reproduce the problem. Replace real resumes and contact details with sample data.

[Version history](CHANGELOG.md) · [Releases](https://github.com/506-FETL/resume/releases) · [Changelog](https://www.506resume.cc/changelog) · [GResume](https://www.506resume.cc/) · [Template gallery](https://www.506resume.cc/resume-templates)

<p align="center">
  <a href="https://www.506resume.cc/"><img src="./docs/assets/readme/gresume.png" alt="GResume" width="64"></a>
</p>

## Contributing

Read the [architecture overview](./docs/architecture.md) and [testing guide](./tests/README.md). Run `pnpm check` to check formatting and types, run unit tests and build for production. In your [pull request](https://github.com/506-FETL/resume/pulls), describe what changed and how you tested it. Include screenshots for UI changes.

[![React, TypeScript, Vite, Tailwind CSS, Tiptap, Zustand and Supabase](./docs/assets/readme/tech-badges.svg)](./docs/architecture.md)

<details>
<summary><strong>Architecture and workflow</strong> · Local editing, cloud sync and job-specific copies</summary>

The browser handles editing, pagination and export. Guest resumes live in IndexedDB. For signed-in users, Supabase provides cloud sync, version history and real-time collaboration. Each job-specific copy is stored separately from the original.

[![How the browser, IndexedDB, Supabase and the model proxy interact](./docs/assets/readme/architecture.svg)](./docs/assets/readme/architecture.svg)

[![Draft a resume, tailor a copy, share a fixed version and track the application](./docs/assets/readme/workflow.svg)](./docs/assets/readme/workflow.svg)

</details>

<details>
<summary><strong>Templates and pagination</strong> · Versioning, rendering and PDF export</summary>

Content and layout are stored separately. Existing resumes keep their template version when a new one ships. Preview and PDF export share pagination rules. The editor checks the layout again before printing.

[![Choose a layout and sample, then replace the sample content with your own](./docs/assets/readme/template-journey.svg)](./docs/assets/readme/template-journey.svg)

[![How new resumes, existing resumes and shared snapshots resolve template versions](./docs/assets/readme/template-release.svg)](./docs/assets/readme/template-release.svg)

[![How the renderer combines template definitions, assets and resume content](./docs/assets/readme/template-architecture.svg)](./docs/assets/readme/template-architecture.svg)

[![Measure line and image boundaries, wait for fonts and verify A4 page breaks](./docs/assets/readme/deterministic-a4-pagination.svg)](./docs/assets/readme/deterministic-a4-pagination.svg)

[Template maintenance guide](./docs/resume-template-maintenance.md) · [PDF tests across ten templates](./docs/resume-pdf-comparison.md)

</details>

<details>
<summary><strong>AI, sharing and collaboration</strong> · Edit approval, fixed versions and comments</summary>

The assistant validates fields and shows a diff before applying edits. During collaboration, Automerge merges form fields and Yjs merges rich text. Comments retain the selected passage and nearby text so the editor can locate them again after a revision.

[![How the assistant calls tools, requests approval and accounts for AI usage](./docs/assets/readme/agent-control-plane.svg)](./docs/assets/readme/agent-control-plane.svg)

[![How a selected job and an approved edit lead to a fixed share link](./docs/assets/readme/product-sequence.svg)](./docs/assets/readme/product-sequence.svg)

[![How Automerge and Yjs merge and sync concurrent edits](./docs/assets/readme/dual-crdt-collaboration.svg)](./docs/assets/readme/dual-crdt-collaboration.svg)

[![How comments follow revisions and missed events are recovered on reconnect](./docs/assets/readme/comment-anchoring-recovery.svg)](./docs/assets/readme/comment-anchoring-recovery.svg)

</details>

## Data and privacy

Guest resumes stay in the current browser. Before clearing site data, download a JSON backup from **我的简历** (My resumes) or sign in and sync to the cloud. Restore a backup with **导入旧简历** (Import resume). Both free checkers process your text in the browser.

Using the AI assistant, tailoring a resume to a job or selecting **使用在线辅助识别** (Online import assistance) sends relevant content to a model. Some actions use AI credits.

## License

[MIT](./LICENSE) © [506-FETL](https://github.com/506-FETL) · [Third-party licenses](./public/licenses/)

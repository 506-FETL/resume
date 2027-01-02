<div align="center">
  <a href="https://www.506resume.cc/">
    <picture>
      <source media="(max-width: 600px)" srcset="./docs/assets/readme/banner-en-mobile.webp" />
      <img src="./docs/assets/readme/banner-en.webp" width="100%" alt="GResume · From first draft to interview day" />
    </picture>
  </a>

  <h1>Your job search in one place</h1>

  <p>GResume is an open-source resume platform. Edit with a friend, share your resume with employers, and track your applications.</p>
  <p>
    <a href="https://www.506resume.cc/resume"><strong>Try it</strong></a>
    ·
    <a href="https://www.506resume.cc/resume-templates"><strong>Templates</strong></a>
    ·
    <a href="./docs/self-hosting.md"><strong>Self-host</strong></a>
    ·
    <a href="./README.md">中文</a>
  </p>
</div>

<picture>
  <source media="(max-width: 600px)" srcset="./docs/assets/readme/job-tracker-mobile.webp" />
  <img src="./docs/assets/readme/job-tracker.webp" width="100%" alt="Applications grouped by company and role, with the current stage and upcoming tasks" />
</picture>

**Where did you apply, and what’s next?** Sign in to [track applications](https://www.506resume.cc/tracker) by company and role. See upcoming interviews in the list or switch to the board to see where each application stands. Open a role to keep editing, share your resume, or pull up the copy you sent.

## One project, two resumes

Take the campus event signup form below. For a **front-end role**, you might explain how the form preserved people’s answers and took them straight to the first error. For a **test engineering role**, you might lead with the Playwright tests for duplicate submissions and lost connections.

Keep the project in your [career profile](https://www.506resume.cc/experience) for future applications. Paste a job description and AI can tailor a separate copy of your resume. Check the A4 preview as you edit. Your original stays intact.

<picture>
  <source media="(max-width: 600px)" srcset="./docs/assets/readme/project-editor-mobile.webp" />
  <img src="./docs/assets/readme/project-editor.webp" width="100%" alt="Editing the project description and responsibilities for a resume entry" />
</picture>

## Edit together in real time

You can revise a project description while a friend works on the wording of your summary. See each other’s cursors in rich text fields, or invite someone to comment on a passage without editing the draft.

- **A review link** shows the latest version you’ve saved to the cloud. Friends can use the same link for every round of feedback.
- **An application link** stays pinned to the version you choose. The recruiter won’t see later edits. If they ask for an attachment, export a PDF or Word-compatible file (`.doc`).

<picture>
  <source media="(max-width: 600px)" srcset="./docs/assets/readme/sharing-options-mobile.webp" />
  <img src="./docs/assets/readme/sharing-options.webp" width="100%" alt="A recruiter link pinned to version 3, with contact details and comments configured separately" />
</picture>

## Revisit the resume you sent

Today’s second interview is a chance to talk about that signup form. **You sent V3, but you’re editing V4.** Compare the two to see which details made it into the application and which ones you’ll want to explain in person.

When you log an application, attach the saved version or upload the PDF or DOCX you sent. The record also keeps the job description you entered, even if the listing disappears.

<picture>
  <source media="(max-width: 600px)" srcset="./docs/assets/readme/version-history-mobile.webp" />
  <img src="./docs/assets/readme/version-history.webp" width="100%" alt="The timeline shows V3, the resume sent to the employer, and V4, a draft for the second interview" />
</picture>

## Templates

[Start without an account](https://www.506resume.cc/resume). Open a [sample resume](https://www.506resume.cc/resume-examples), import a text-based PDF or DOCX, or pick a template below. Switch layouts without retyping your work. The web app is in Simplified Chinese.

<p align="center">
  <a href="https://www.506resume.cc/resume-templates/default"><img src="./docs/assets/readme/templates/default.webp" width="142" alt="Default" title="Default" /></a>
  <a href="https://www.506resume.cc/resume-templates/classic-ribbon"><img src="./docs/assets/readme/templates/classic-ribbon.webp" width="142" alt="Classic Ribbon" title="Classic Ribbon" /></a>
  <a href="https://www.506resume.cc/resume-templates/navy-sidebar"><img src="./docs/assets/readme/templates/navy-sidebar.webp" width="142" alt="Navy Sidebar" title="Navy Sidebar" /></a>
  <a href="https://www.506resume.cc/resume-templates/sky-cards"><img src="./docs/assets/readme/templates/sky-cards.webp" width="142" alt="Sky Cards" title="Sky Cards" /></a>
  <a href="https://www.506resume.cc/resume-templates/playful-stickers"><img src="./docs/assets/readme/templates/playful-stickers.webp" width="142" alt="Stickers" title="Stickers" /></a>
  <a href="https://www.506resume.cc/resume-templates/nature-green"><img src="./docs/assets/readme/templates/nature-green.webp" width="142" alt="Nature Green" title="Nature Green" /></a>
  <a href="https://www.506resume.cc/resume-templates/teal-timeline"><img src="./docs/assets/readme/templates/teal-timeline.webp" width="142" alt="Teal Timeline" title="Teal Timeline" /></a>
  <a href="https://www.506resume.cc/resume-templates/indigo-masthead"><img src="./docs/assets/readme/templates/indigo-masthead.webp" width="142" alt="Indigo Masthead" title="Indigo Masthead" /></a>
  <a href="https://www.506resume.cc/resume-templates/color-block-timeline"><img src="./docs/assets/readme/templates/color-block-timeline.webp" width="142" alt="Color Blocks" title="Color Blocks" /></a>
  <a href="https://www.506resume.cc/resume-templates/square-date-rail"><img src="./docs/assets/readme/templates/square-date-rail.webp" width="142" alt="Date Rail" title="Date Rail" /></a>
</p>

Guest drafts stay in this browser. Export a JSON backup before clearing site data or switching devices. Sign in for cloud sync, collaboration, role-specific copies, and the job tracker. Online AI features use your account’s quota.

[Browse all templates](https://www.506resume.cc/resume-templates) · [Writing guide](https://www.506resume.cc/resume-writing) · [Resume checker](https://www.506resume.cc/resume-checker) · [Job keyword match](https://www.506resume.cc/jd-match)

## Quick Start

Use Node.js 24 and pnpm 10.33.3 with Docker running.

```bash
git clone https://github.com/506-FETL/resume.git
cd resume
pnpm install --frozen-lockfile
pnpm self-host
pnpm dev
```

Open [localhost:5173/resume](http://localhost:5173/resume) to create and export your first resume. `pnpm self-host` starts a local Supabase stack, applies migrations, seeds two templates, and writes `.env.local`.

For online sharing, live collaboration, application attachments, and AI, follow the [self-hosting guide](./docs/self-hosting.md) to configure the additional services.

## Development

<p>
  <a href="https://github.com/506-FETL/resume/releases"><img src="https://img.shields.io/github/v/release/506-FETL/resume?style=flat-square&color=2563eb" alt="GitHub Release" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/github/license/506-FETL/resume?style=flat-square&color=555" alt="MIT License" /></a>
  <a href="https://github.com/506-FETL/resume/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/506-FETL/resume/ci.yml?branch=main&style=flat-square&label=CI" alt="CI" /></a>
</p>

GResume uses React, TypeScript, and Tiptap. Automerge merges changes to the resume document. Yjs handles rich text and remote cursors. Both use private Supabase Realtime channels.

[Architecture](./docs/architecture.md) · [Template development](./docs/resume-template-maintenance.md) · [Testing](./tests/README.md) · [Changelog](./CHANGELOG.md)

[Report an issue](https://github.com/506-FETL/resume/issues) with a sample resume and remove personal details and private links. For a pull request, read the [contribution guidelines](./AGENTS.md), run `pnpm check`, and include screenshots for UI changes.

## License

GResume is released under the [MIT License](./LICENSE). Fonts and icons have [separate licenses](./public/licenses/README.md).

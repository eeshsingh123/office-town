<div align="center">
  <img src="media/icon.svg" width="96" height="96" alt="Office Town icon">
  <h1>Office Town</h1>
  <p>Describe a task and a team of AI agents gets it done, on the AI subscriptions you already have.</p>

  <a href="https://github.com/eeshsingh123/office-town/releases"><img src="https://img.shields.io/github/v/release/eeshsingh123/office-town?color=b07a45&label=release" alt="Latest release"></a>
  <img src="https://img.shields.io/badge/platform-Windows%2C%20macOS%2C%20Linux-5c564e" alt="Windows, macOS and Linux">

  <p><strong>Early access, expect frequent updates and improvements.</strong></p>
  <p>
    <a href="#install">Download</a> &nbsp;&nbsp;
    <a href="https://eeshsingh123.github.io/office-town/">Website</a> &nbsp;&nbsp;
    <a href="https://github.com/eeshsingh123/office-town/releases">What's new</a> &nbsp;&nbsp;
    <a href="https://github.com/eeshsingh123/office-town/discussions">Discussions</a>
  </p>
</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="media/office-dark.png">
  <img src="media/office-light.png" alt="Describe a task. A team of AI agents gets it done. Below it, the Office page with a chief and three departments at work">
</picture>

## What it is

- **A team for any task.** You say what you want done. A chief plans it and hands the parts to departments, each with a lead and a few workers.
- **Describe a team, get a department.** Say what the team should do. The app drafts its people, instructions and models, and you change anything before it joins the office.
- **Mix providers in one team.** A lead on Claude Code can hand work to workers on OpenCode or Codex. You pick the model for each job, free ones included.
- **You always know what's going on.** Every agent shows what it's working on, which step it's on, and what it's waiting for.
- **You make the calls that matter.** Plans, new departments and risky steps wait for your yes in Needs you.
- **Your apps and files.** Sign in to GitHub, Notion, Linear and others once, and agents on every provider can use them. Add files to the Library, and agents find them when a task needs them.
- **Work that runs by itself.** Set a task to run on a schedule, or when something happens, and get the result.
- **It runs on your computer.** No account and no server of ours. No terminal windows either: the app drives each provider's own tool and shows the work as it happens.

## Works with

<kbd><a href="https://claude.com/claude-code">Claude Code</a></kbd>
<kbd><a href="https://developers.openai.com/codex/cli">Codex</a></kbd>
<kbd><a href="https://opencode.ai">OpenCode</a></kbd>
<kbd><a href="https://github.com/github/copilot-cli">GitHub Copilot</a></kbd>
<kbd><a href="https://docs.grok.com/build">Grok Build</a></kbd>
<kbd><a href="https://dev.meta.ai/docs/muse-code">Muse</a></kbd>

OpenCode has free models, so you can try Office Town without paying for anything.

## How it works

You decide how big your team is. Use one assistant, a department, or a whole company of departments, and change it whenever you like.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="media/how-assistant-dark.svg">
  <img src="media/how-assistant-light.svg" alt="You give a task to one assistant, which does it and shows each step">
</picture>

**Just an assistant.** For quick jobs, one agent does the work and you watch every step.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="media/how-department-dark.svg">
  <img src="media/how-department-light.svg" alt="You give a task to a department; its lead splits it among workers on different providers">
</picture>

**A department.** A lead shares the work out to its workers, checks what they send back and gives you the result. Pick any provider and model for each of them.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="media/how-chief-dark.svg">
  <img src="media/how-chief-light.svg" alt="A chief plans a big task and gives each part to a department, each with a lead and workers; decisions come back to you in Needs you">
</picture>

**A chief with departments.** For big jobs, a chief plans the task and hands each part to the right department. You still make the calls that matter in Needs you.

## A look inside

<table>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="media/look-agent-dark.png">
        <img src="media/look-agent-light.png" width="100%" alt="An agent's side panel on the office floor: what it is working on, its last steps and the model it runs on">
      </picture>
      Click anyone on the floor to see what they're working on, their last steps and the model they run on.
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="media/look-plan-dark.png">
        <img src="media/look-plan-light.png" width="100%" alt="A chief's plan in Needs you: each part names its department and what it waits on, with Approve, Send back and Decline below">
      </picture>
      A chief's plan waits in Needs you. Change any part, then approve it or send it back.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="media/look-result-dark.png">
        <img src="media/look-result-light.png" width="100%" alt="A paper-boat browser game open in the app's viewer">
      </picture>
      Results open in the app. Low-cost models built and playtested this game.
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="media/look-feed-dark.png">
        <img src="media/look-feed-light.png" width="100%" alt="Feed with progress updates from a bakery launch: research findings with a chart, then the finished launch kit">
      </picture>
      Each department posts a short update to Feed when its part is done.
    </td>
  </tr>
</table>

## What you need

- Windows, a Mac with Apple silicon on macOS 13 or later, or Linux.
- At least one of the providers above. If you have none, the app offers to install one the first time you open it. OpenCode's free models need no account.
- A paid plan is optional. If you already pay for Claude, ChatGPT or another plan, your agents use it.

## Install

Download the newest version for your system:

| System | Download |
|---|---|
| Windows | [Office-Town-Setup.exe](https://github.com/eeshsingh123/office-town/releases/latest/download/Office-Town-Setup.exe) |
| macOS 13 or later, Apple silicon | [Office-Town-arm64.dmg](https://github.com/eeshsingh123/office-town/releases/latest/download/Office-Town-arm64.dmg) |
| Linux | [Office-Town.AppImage](https://github.com/eeshsingh123/office-town/releases/latest/download/Office-Town.AppImage) |

Each release's notes and checksums are on the [Releases page](https://github.com/eeshsingh123/office-town/releases).

### Opening it the first time

The builds aren't signed yet, so your system warns you the first time you open one.

- **Windows:** on the "Windows protected your PC" screen, click More info, then Run anyway.
- **macOS:** open the app once and close the warning. Then go to System Settings → Privacy & Security, scroll down and click Open Anyway within the hour.
- **Linux:** make the file executable with `chmod +x Office-Town*.AppImage`, then run it.

Windows and Linux update themselves. On a Mac, the app tells you when a new version is out and you download it from the Releases page.

## Your data

Your tasks, teams and files stay in a folder on your computer. Office Town has no account, no analytics and no server, and it sends nothing to us. It goes online for two things: it checks GitHub for a new version every few hours, and your agents talk to the providers you signed in to and the apps you connect, under their own terms.

## Questions

**Is it free?**
Yes, Office Town is free to download and use. Your agents run on your own provider plans, and OpenCode's free models cost nothing.

**Does my code leave my computer?**
Only the way it would if you used those tools yourself: each agent sends its work to the provider it runs on.

**Why doesn't it support Gemini CLI?**
People who used Google's AI tools through other apps have had their access suspended for breaking Google's terms. We won't put your account at risk, so Office Town leaves Google's tools out.

**What can agents do on my computer?**
They work in the folders you give each department. You choose how much each department may do on its own, and anything beyond that waits for your yes.

**Which computers does it run on?**
Windows, Macs with Apple silicon on macOS 13 or later, and Linux. Intel Macs aren't supported.

**Something broke. Where do I tell you?**
[Open an issue](https://github.com/eeshsingh123/office-town/issues/new/choose) with what happened and your app version (Settings → Storage and About).

## Ideas and feedback

Office Town is made by one person, and bug reports and ideas help a lot: [open an issue](https://github.com/eeshsingh123/office-town/issues/new/choose) or start a [Discussion](https://github.com/eeshsingh123/office-town/discussions). Report security problems privately, as [SECURITY.md](SECURITY.md) explains.

This repository holds the installers, release notes and issues. The app's source code is not public.

## License

Free to use, under [these terms](LICENSE). Copyright (c) 2026 [Eesh Singh](https://github.com/eeshsingh123). Product names and logos belong to their owners.

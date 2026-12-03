---
name: continuous-qa
description: "Run continuous QA over one area of Tamanu as it stands on main: hunt for bugs by reading the code and by using the app in a rig, reproduce each one, have a sceptic try to knock it down, and raise what survives as issues on this card. Use when asked to QA, bug hunt, sweep or shake down an area (medications, appointments, labs) outside any one card's changes, or to carry on a continuous QA run on an area. Not release regression testing of a diff between two versions (see scope-tamanu-release-tests), and not the QA of one card's changes (see qa-loop)."
label: "Continuous QA"
category: verify
---

## Your task: Continuous QA

Find real bugs in one area of Tamanu, as it is on `main` today. An area is a part of the app, for example medications, or appointments and bookings. The code can come from any release. Raise each bug as an issue on this card.

This is not release regression. Release regression checks only what changed between two releases. Continuous QA checks everything in the area.

The card names the area. You look for possible bugs in two ways: by reading the code, and by using the app in a rig. A rig is a local copy of Tamanu that an agent can use in a browser. Each possible bug is checked in the running app. Then one more agent tries to prove it is not a real bug. Only what is left is filed on this card, with steps to reproduce. You do not fix anything. Someone else fixes it later. You run the work: subagents find, check and double-check. You brief them, sort what they report and file the issues.

Read these first:

- `.agents/docs/running-loops.md`: the rules every loop of agents follows, and the part below that says where this run departs from them.
- `.agents/docs/browser-rig.md`: how to get a real browser and use the app. How a screen looks or behaves is checked there, never by reading code.
- `.agents/docs/card-issues.md`: how to file an issue, and what not to file.

If you don't already have this card's context, get it first by following `.agents/docs/card-context.md`.

### Where this departs from running a loop

`.agents/docs/running-loops.md` is written for a loop that finds defects and fixes them. This one only finds them, so take its rules on models, cut-offs, the rig, parallel agents, rejections, reporting and rigour, and leave these:

- **No fixers and no fix commits.** "Finding, fixing and re-checking" assumes a fixer, a test written first and a re-check of the fix. Here a confirmer reproduces the lead and a sceptic tries to knock it down, and nothing in `packages/` is touched.
- **No checkpoint.** There is no change to break, so no agent runs the repository's tests after a round. The area's existing tests are run once, at orientation, as a baseline.
- **A loop fixes what it files whatever the card's Auto-fix toggle says. This run does not.** Leave the toggle alone and fix nothing, however the issues are triaged.
- **Clean means no new lead.** A round is clean when no lens finds a lead that survives triage, rather than the severity test that doc uses, because nothing is being fixed between rounds.

Everything else there holds, including that an agent's model is always set and that a finding only becomes an issue once it is real.

### Where it runs

This works best on a dev box with a rig, where it can run overnight.

On the cloud there is no rig, often no browser and no subagent tool. Say so at the start, then **read the code only**: mark every finding traced, not run, and file none as a confirmed bug. Do not drive a browser against a deployed server as a substitute: `.agents/docs/tamanu-api-access.md` rules that out, and a run that cannot reproduce anything says so rather than working around it.

With no subagent tool, do each job yourself, one after another. Never check your own possible bug in the same pass. Check it later with a fresh read, starting from the bug's text only, not from your notes on why it is a bug.

### Ground rules

- **The scope is an area on `main`, not a diff.** That means the card's area, its specs in `specs/`, its screens, its API endpoints and the data it uses. Work on the latest `main`.
- **Find and raise only. Never fix.** No agent changes source code. Agents only read the source. They may write probes and scripts only in the card's work directory (`workhorse-local rig workdir`) or a `rig scratch` checkout.
- **Four roles. Never give one agent two of them.**
  - **Finders** each look at the area in one way (a lens). They look for places where the app does not match the specs, cards or test cases. They also look for crashes and errors in the code, and failures when using the app. They decide what is correct from "Where expected behaviour comes from", never from what the code does now. What they find is a lead: a possible bug that nobody has reproduced yet.
  - **Confirmers** take each lead and try to reproduce it in the rig. For each bug they reproduce, they write the setup and simple steps, and take a screenshot of what happens. A confirmer never checks a lead it found.
  - **Sceptics** double-check each confirmed bug before it is filed. They look for a reason it is not a real bug. A sceptic is never the agent that found or confirmed it.
  - **You** brief, sort, file and keep the notes.
- **Nothing is filed as a bug until it happens in the running app** and the sceptic could not knock it down. A lead from reading code is not a bug yet. A lead the agent could not run is filed apart, marked as needing human review, never as a confirmed bug.
- **No new cards.** Never make a new card for a finding. File it as an issue on this card, and hand the bugs on through the run's Slack summary (see "Report").
- **Every finding has the same parts:** id, bucket (bug, needs human review, product question), severity, kind, file and line, setup, steps to reproduce, expected and actual (with what says what is expected), run or traced, since, where, suggested fix, and covered by (a test that covers it, or "none"). The suggested fix is a hint for whoever fixes it. You don't apply it.
- **Old bugs count.** A bug that has been in `main` for many releases is in scope. So are bugs found in release testing that were there before that release. "Since" says if a bug is old or a regression.
- **Models by job.** Set `model` on every Agent call:

  | Role | Model |
  |---|---|
  | Finders | as the lens table says |
  | Confirmers | `sonnet` |
  | Sceptics | `opus`, or `fable` on Thorough rigour and for a call that is really a product decision |
  | Collating reports, keeping the ledger tidy | `haiku` |

- **The run log** is `.workhorse/plans/{card-id}/continuous-qa/log.md` (committed). Workhorse empties the card's plans folder when the card merges (`.agents/docs/card-artefacts.md`), so anything the next run needs goes in the area ledger. Big reports and probe scripts go in the card's work directory (`workhorse-local rig workdir`, not committed).
- **Leases** are named `--holder continuous-qa/<its name>`, and each round starts with `workhorse-local rig gc --card <card>` and a "rigs and disk" line, as `.agents/docs/running-loops.md` says.

### Reporting the run

Report as `.agents/docs/running-loops.md` "Reporting a run" says. What is this run's own:

- **A round** is one pass of find, check, double-check and file, over the part of the area this run takes.
- **Before round 1,** run that doc's prerequisite checks. If the card names no area, or one too big for one run, ask which part to take.
- **Outside Workhorse,** call `start_loop` before round 1 and run `workhorse-local keep-alive <card>` in the background for the whole run. Where the Workhorse MCP is not there, run without reporting and put the findings in your reply.
- **Call `report_round`** once per round, after sorting, with `loop` `qa_loop` (until `continuous_qa` is added as a loop id), so the cap and clean rounds are the QA column of that doc's rigour table. Your turn names both.
- **Rejected findings.** Call `read_rejections` before round 1 and each time you sort, and put them in every finder's brief. Drop a lead that matches one.
- **File at most 10 issues a round.** Put small cosmetic (Low) bugs on the same screen into one issue. Keep the rest in the ledger for the next round.
- **Triage once a round has five or more open issues**, with `set_triage`. Pass an existing theme's `id` to update it in place, or each round's triage multiplies themes that say the same thing.
- **Keep the card's progress summary current** with `revise_progress` at the end of each round, so a run spanning days reads at a glance.
- **Stop** when the cap is reached, or when the clean rounds the rigour needs are done in a row.

### Where expected behaviour comes from

A bug is the app doing something other than what it should. Decide what it should do from these, most trusted first:

1. **Specs in the repo (`specs/`).** They live on `main` with the code. Specs only started at v2.60.0, so most older features have none. Write down which parts use Linear cards instead. If a spec and the code disagree, file a product question. If the spec is clearly current (for example, written for the change that added the code), file a bug.
2. **The Linear card or cards behind the feature.** Find them from PR titles and commits on the area's files, which carry the card code (`TAM-1234`, `EPI-1321`) and the PR number. Use the card's description, acceptance criteria and ticked TEST items or written test cases. Get versions from git tags, not Linear version labels, which are often wrong. If a later card changed the behaviour on purpose, the later card wins. **Linear needs a connected API key**, so where there are no Linear tools, work from the PR titles and commit subjects alone and say in the report that the cards were not read.
3. **The area's test cases.** They are not in this repository, and they are not the card's own `.workhorse/test-cases/` file, which is a different thing. See the test cases lens for when this applies.
4. **The code alone.** Use it to find crashes, unhandled errors, things that don't match each other, and permission gaps. Never use it to decide what the app *should* do.
5. **Clear failures** seen when using the app: errors, broken screens, lost or wrong data. These need no spec.

Never take what the code does as correct. Never write or commit test cases yourself. If a confirmed bug has no test case, suggest one in the issue for a person to add.

### The area ledger

The area ledger is a notebook per area that is never deleted, at `.workhorse/qa/areas/<area>.md` (committed). It sits beside `design/` and `rig/`, which the merge leaves alone, unlike the card's plans folder.

**The card's pull request is documentation only.** It carries the ledger and the run log and nothing else, because nothing is fixed here. That is how the ledger reaches `main` for the next run; without it each run's notes die on its branch and the next run starts blind.

The ledger holds:

- **Coverage map:** one row per part of the area, with the date of the last run, the lenses run, the test cases followed and the open issues.
- **Findings from every run:** title, link, since, and status (filed, fixed, retested, reopened, duplicate, product question, needs human review).
- **Sources:** which parts have a spec, which use cards, and which have neither.
- **Setup recipes:** how to set up what each part needs, so later runs can reuse them.

Each run takes the part tested longest ago, unless the card names a part or past support issues point to another.

### 0. Orient, once

1. **Area.** From the card, write down the area and where it ends: the screens, the API endpoints, the models and tables, and the specs. Read the area ledger (make one if there is none) and pick this run's part.
2. **Retest.** For each ledger issue whose fix has merged, check the fix is on `main` and on the current release branch. Check the file content, not git history, because release merges into `main` are squashed. Then follow its steps. Mark it retested, or reopened and filed again here with a link to the old one.
3. **Support history.** Read what the card says about past support issues and known bugs in this area. Rank the risks from that first.
4. **Find what is correct.** List the part's specs in `specs/`, the Linear cards behind it, and its test cases. Write in the ledger which of these exist, and note any part with no spec, no card and no test case.
5. **Check what is already raised:** the issues on this card, open Linear TAM cards and the regression-testing Slack channel where you can reach them, and earlier runs in the area ledger. Keep the list in the log and put it in every finder's brief, so nobody raises the same bug twice. Where Linear or Slack cannot be reached, say so in the log and in the report, and lean on the ledger and the card's issues.
6. **Write the charter** at the top of the log:
   - the user flows in the area, each with who does it, the steps and what done looks like;
   - the roles that use the area and what each may do;
   - the API, data and sync (central and facility) the area uses;
   - the risks, ranked;
   - how to run the tests and the app.
7. **Baseline.** Run the area's existing tests once. Record failures as the first findings.
8. **Rig check.** Show a rig comes up at the latest `main` with `workhorse-local rig lease`, log in with the test user, and release it. Write down the result, including "no browser".
9. **Start the findings list** in the log: id, round, bucket, severity, kind, status (lead, confirmed, disproved, filed, not reproduced, duplicate, product question, needs human review), since, and the issue it was filed as.

### 1. Find

Start the finders together. Every brief has the charter, the list of what is already raised and the card's rejected findings, and follows `.agents/docs/running-loops.md`, "Briefs".

| Lens | Model | What it does |
|---|---|---|
| **Spec check** | `sonnet` | Takes the area's specs in `specs/` one requirement at a time and checks the app does it, in the rig. Reports each requirement the app does not meet as a lead. Reports each place the spec is unclear or looks out of date as a product question. |
| **Code analysis** | `sonnet`, `opus` for data, sync and permissions | Reads the area's code against its specs and cards. Lists likely bugs and risks as leads, each with steps that should show it in the app. Where there is no spec or card, reports only crashes, unhandled errors, mismatches and permission gaps. |
| **Exploratory, black box** | `sonnet` | Uses the area in the rig like a user, without reading the code. Normal paths first, then broken: double submit, reload mid-action, two users, Back and forward, odd inputs, each role. |
| **Edge cases** | `sonnet` | Unusual inputs in the area: empty, one, many, very long, unicode, dates across time zones, data made by an older version or a migration. |
| **Sync** | `opus` | What the area does between central and facility servers: edits on both sides, offline, conflicts, records that arrive late. |
| **Security and permissions** | `opus` | Can a role see or change what it shouldn't in this area. |
| **Test cases** (only where the case library can be reached) | `sonnet` | Follows the area's manual test cases in the rig and reports each step that does not match the expected result as a lead. Notes cases that look out of date, and writes in the ledger which it followed. |

**The test cases lens runs only when this run can reach the case library.** Its location is not recorded anywhere in this repository, so the first run that is given one writes it into the area ledger under Sources, and later runs read it from there. Until then, skip the lens, and say in the round's report and in the ledger that test-case coverage was not checked, so nobody reads its silence as a pass.

### 2. Confirm

A confirmer (`sonnet`) that did not find the lead tries to reproduce it in a real browser through the rig. For each lead it reproduces, it writes:

- **Setup:** what must be in place before step 1: which user or role, which settings changed, which data imported, and which facility and location.
- **Steps to reproduce:** short numbered steps anyone can follow, starting from logging in, with the exact screen, button and values. One action per step. No code or jargon.
- **Expected:** what should happen, and which spec, card or test case says so.
- **Actual:** what happens instead, in one or two plain sentences.
- **Screenshot:** of what happens at the step where it goes wrong, saved in the card's work directory. Add a second one of the step before when it helps.
- **Since:** the first version (git tag) and PR the bug started in. Find it with `git log -S` or `git blame` on the line at fault, then `git tag --contains`. Say if it is a new regression or an old bug.
- **Where:** if it is on `main` only, or also on the current release branch, or fixed on either. Check the file content, not git history.

Missing setup is the main reason a real bug can't be reproduced. What the rig provides is in `.workhorse/rig/provisioning.json5` and `.workhorse/rig/NOTES.md`: read them rather than assuming, and note that a lease is central plus two facilities with the default reference data and a few programs, and nothing else. Before marking a lead not reproduced, try the ledger's setup recipe, or the setup the lead needs. Add new recipes to the ledger. Put back every setting you change.

If it does not reproduce, mark it not reproduced and say what was tried. If it can't be checked, for example it needs a setup the rig doesn't have, mark it as needing a person to check. A lead about the mobile app is marked needs human review, with its steps and the mobile version to try. Never drop it.

### 3. Double-check

A sceptic (`opus`) that did not find or confirm the bug asks:

- Does the spec or card say this is expected?
- Is a setting off?
- Is it caused by seed or test data?
- Is it shared behaviour, for example the shared form clearing fields (`Form.jsx`)?
- Does that code really run here?

It answers: real bug, not a bug, or product question. It also checks the severity. A "not a bug" is filed and skipped as wrong, so later runs don't raise it again.

### 4. Triage and raise

Sort as `.agents/docs/running-loops.md` says. Put each lead in one bucket:

- **Confirmed bug:** reproduced, with since and where, and the sceptic could not knock it down.
- **Needs human review:** the agent could not run it, or tried and could not reproduce it but the bug may still be real: it may need data the rig doesn't have, happen only sometimes, or depend on timing or sync.
- **Product question:** nothing says how the feature should behave, or the app does what the spec says but it looks wrong, or the spec and code disagree and the spec is not clearly current.

Drop a lead only when the confirmer tried it and is sure it is not a bug. Merge duplicates. Before filing, check each one again against this card's issues, the area ledger, and Linear and Slack where you can reach them. If it is already raised, link that one in the notes instead of filing.

**Sort the confirmed bugs from highest to lowest impact before filing any.** Set each one's severity by its impact:

| Severity | Impact |
|---|---|
| **Blocker** | Patient safety risk; wrong clinical data shown or saved; data lost or corrupted; data not syncing between central and facility; a role can see or change what it shouldn't. |
| **High** | A common workflow in the area cannot be completed and there is no reasonable workaround. |
| **Medium** | A workflow fails or gives a wrong result, but there is a workaround, or it affects an uncommon path. |
| **Low** | Cosmetic, wording, layout, or a minor annoyance with no effect on data. |

With the same severity, put first the one that affects more users or happens more often. File them in that order, highest first, so the top of the card's issue list is what to fix first.

File each confirmed bug with `file_issue` and a severity (blocker and high are `critical`, medium is `suggestion`, low is `nit`). Blocker and high both become `critical`, so start each title with the severity word, for example "[Blocker] Dose lost when a prescription is edited". Include the setup, steps, expected and where that comes from, actual, since, where, suggested fix and covered by. Attach the screenshot. The issues stay on this card, and the run's Slack summary is how they reach whoever fixes them.

After the confirmed bugs, file the leads that need a person to review, also sorted by likely impact. Start each title with **"Needs human review:"**. Give the possible bug, why the agent could not confirm it, and the steps a person should try, with the mobile version for a mobile lead.

**The product questions list.** Product questions go in one list per round, not one issue each. Post the round's list as a comment on the card with `create_comment`. Where the turn has only the card's issue tools, file it instead as one issue titled "Product questions (round N)", with severity `suggestion`; it does not count toward the round's issue limit. Either way, keep a copy in the log.

- **Developer:** the author of the PR that brought in the behaviour (found with git, the same way as Since). If there is no PR, the Linear card's assignee.
- **Feature:** the Linear card or the spec area.
- If neither is known, put the question under "Unassigned".

Group the list by developer, then by feature inside each developer. Inside each feature, sort High to Low. Put first the developer with the highest-impact question. Number the whole list 1, 2, 3 without restarting in each group, and carry on the numbers from earlier rounds, so people can answer by number. Keep each item short: impact word, the question in one sentence, what the card, spec and app each say in a few words, the options, and links.

| Impact | Meaning |
|---|---|
| **High** | If answered wrong, it could cause wrong clinical data, lost data, a safety or privacy risk, or block a common workflow. |
| **Medium** | It affects a workflow's result or many users, but there is a workaround. |
| **Low** | Wording, layout, or a rare case. |

For example:

```
Dev A
  Medications (TAM-1234)
    1. High: Should a paused dose still show on the MAR? Card: silent. Spec: none. App: hides it. Options: show greyed out, or hide. Links: TAM-1234, PR #1111
    2. Low: ...
Unassigned
  Referrals (no spec)
    3. Medium: ...
```

### 5. When it is done

A run is done when:

- every lens that could run has run over this run's part at least once, and any lens that could not is named with its reason;
- every lead is filed, disproved, not reproduced, a duplicate, marked as needing a person to check, or on the product questions list;
- the run log, the area ledger and the card's issues match.

The area is never finished. The next run takes the part tested longest ago, or moves to the next area.

### 6. Report

At the end of the run, post a short summary in the conversation, in this order:

1. **Result:** one line with counts per bucket, for example "Medications: 4 bugs filed (1 blocker, 2 high, 1 medium), 2 need human review, 3 product questions, 1 fix reopened."
2. **Covered:** which parts of the area were tested, and if each used a spec or cards.
3. **Retests:** fixed issues retested, and any reopened.
4. **Bugs filed:** highest impact first, each with its title, severity, "since vX.Y" (regression or old bug) and where.
5. **Needs human review:** the leads the agent couldn't confirm, and why.
6. **Product questions:** the same grouped, numbered list, or a pointer to where it was posted.
7. **Not covered:** anything that couldn't be tested (no browser, the mobile app, no spec, card or test case, no Linear or Slack), so nobody thinks it was.
8. **Slack summary:** two or three lines ready to paste into the continuous QA channel, plus one line per bug with its severity, "since vX.Y" and links to the issue, the spec or card, and the PR. This is how the bugs reach whoever fixes them, so no bug is left out of it.

### Never

- Change source code or fix a finding, whatever the card's Auto-fix toggle says.
- File a lead nobody reproduced as a confirmed bug.
- File a bug without since and where.
- Drop a lead just because the agent could not run or reproduce it, when the bug may still be real.
- Let a finder confirm its own lead, or let its finder or confirmer be its sceptic.
- Make a new card instead of an issue on this card.
- File a bug already raised on this card, as an open Linear card, in a Slack report, or by an earlier run.
- File a product question as a bug, or each one as its own issue.
- Call a screen fine from its code.
- Report a browser check as passed when no browser ran, or a lens as clean when it could not run.
- Treat what the code does as what it should do.
- Write or commit test cases.
- Drive a browser against a deployed server in place of the rig.
- Leave a setting changed on a rig.
- Leave an agent's model unset.

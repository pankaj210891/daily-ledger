# QA tester agent

This repository includes a project-scoped Codex agent at `.codex/agents/qa-tester.toml`. It tests Daily Ledger through the visible app, prioritizes realistic household workflows, and returns verified bugs separately from enhancement ideas. It does not modify application code.

## Use it

Start a new Codex session with this repository open, then ask Codex to delegate a user-level QA pass to `qa_tester`. Name the feature or workflow and provide:

- The target URL or instructions for launching the local app.
- A dedicated QA account and the environment where that account is safe to use.
- Any feature-specific scenarios or acceptance expectations.

Example: “Have `qa_tester` test the delivery workflow on the local app using the QA household. Check normal, skipped, corrected, partial, and overdelivery entries on desktop and mobile, then report bugs and enhancement ideas.”

The agent asks before writing test data to production, does not trigger real vendor messages or payments, and marks inaccessible or untested areas as blocked. Project custom agents are loaded by Codex for trusted projects in new sessions; if it is not listed yet, reopen the project in a new session.

## Report quality

Bug findings need observed behavior, exact reproduction steps, expected and actual results, impact, and sanitized evidence. Suggestions belong in the enhancement section unless they violate documented behavior. The agent labels an issue unverified when it cannot reproduce or confirm the expected result.

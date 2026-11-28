# Code reviewer agent

This repository includes a project-scoped Codex agent at `.codex/agents/code-reviewer.toml`. It reviews changes for concrete correctness, security, data integrity, and regression issues. It does not edit application code.

## Use it

In a new Codex session with this repository open, ask Codex to delegate a review to `code_reviewer`. Specify the target and base, for example:

> Have `code_reviewer` review the current branch against `develop`. Focus on changes that could affect household isolation, delivery totals, or expense payments.

You can also name a commit, pull request, or specific diff. The reviewer returns actionable findings first with priorities and exact file/line references, then notes scope that could not be verified. Project custom agents load for trusted projects in new sessions; reopen the project if `code_reviewer` is not listed yet.

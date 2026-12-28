# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## Claude Code 里规则怎样加载

- 上面的 `AGENTS.md` 随会话整份加载；`.claude/rules/transactions-and-locks.md` 不带 `paths`，也随会话加载。
- 其余规则在你用 Read / Edit / Write（或单文件的 `cat`、`head`）碰到匹配的文件时自动加载。`sed -i`、管道与串联命令、Grep 不触发：用它们改文件之前，先 Read 清单里对应的规则。
- 新建文件、或只是在规划改动时，规则可能还没加载，同样先去读。
- 约定写进规则文件，不写进这份文件。
